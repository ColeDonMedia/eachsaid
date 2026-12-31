// Main-process side of the optional cloud transcription. Off by default. Its
// own switch and its own encrypted key file, separate from the summary's, so
// turning one on never turns on the other. The page decodes a saved call,
// sends one short piece of one side's audio at a time, and main uploads it
// with the key (decrypted only for that request, never logged or sent back to
// the page). The page only ever names a call by its folder name.
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  safeStorage,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { callDir } from './call-library';
import {
  linesFromPieces,
  MAX_AUDIO_SEC,
  PIECE_SEC,
  type TranscribedPiece,
} from './cloud-transcribe';
import { saveCloudTranscript, uploadPiece } from './cloud-transcribe-run';

const dataFile = (name: string) => path.join(app.getPath('userData'), name);
const FLAG = 'cloud-stt.json';
const KEY = 'cloud-stt-key.bin';
const MAX_PIECE_BYTES = 24 * 1024 * 1024; // the service takes 25 MB
const MAX_PIECES = Math.ceil((MAX_AUDIO_SEC / PIECE_SEC) * 2 * 1.5);

const readEnabled = (): boolean => {
  try {
    return JSON.parse(fs.readFileSync(dataFile(FLAG), 'utf8')).enabled === true;
  } catch {
    return false;
  }
};
const hasKey = () => fs.existsSync(dataFile(KEY));

let uploadActive = false;
// The network guard (in cloud-ipc.ts) asks this: the audio address is open
// only while one piece is being sent.
export const isAudioUploadActive = () => uploadActive;

let job: { id: string; pieces: TranscribedPiece[] } | null = null;
let sending: AbortController | null = null;

// Forgets the upload and cuts off the piece on its way.
export function stopCloudUpload(id?: string): void {
  if (id !== undefined && job?.id !== id) return;
  job = null;
  sending?.abort();
}

export function setupCloudStt(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
  currentCallDir: () => string | null,
): void {
  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');
  const status = () => ({
    enabled: readEnabled() && hasKey(),
    hasKey: hasKey(),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
  });
  ipcMain.handle('stt:status', (event) => (trusted(event) ? status() : null));

  // key: a string stores it, null removes it (and turns the feature off),
  // undefined leaves it as it is.
  ipcMain.handle('stt:save', (event, enabled: unknown, key: unknown) => {
    if (!trusted(event)) return null;
    if (typeof key === 'string' && key.trim()) {
      if (!safeStorage.isEncryptionAvailable())
        return { result: 'no-encryption', ...status() };
      fs.writeFileSync(
        dataFile(KEY),
        safeStorage.encryptString(key.trim().slice(0, 500)),
      );
    } else if (key === null) {
      fs.rmSync(dataFile(KEY), { force: true });
    }
    fs.writeFileSync(
      dataFile(FLAG),
      JSON.stringify({ enabled: enabled === true && hasKey() }),
    );
    if (!status().enabled) stopCloudUpload();
    return { result: 'saved', ...status() };
  });

  const target = (id: unknown) => {
    if (typeof id !== 'string') return null;
    const dir = callDir(callsRoot, id);
    return dir && dir !== currentCallDir() ? dir : null; // never a call still recording
  };

  // The question is a system popup the page cannot click for itself, like the
  // one for deleting a call. Cancel is the default answer.
  ipcMain.handle('stt:begin', async (event, id: unknown) => {
    if (!trusted(event) || !target(id)) return 'failed';
    if (!status().enabled) return 'off';
    if (job) return 'busy';
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      type: 'warning' as const,
      title: "Send this call's audio to OpenAI?",
      message: "Send this call's audio to OpenAI?",
      detail:
        "The recording of both sides is uploaded over the internet to your own OpenAI account, using your key, and turned into text there. The new text replaces this call's transcript. Pinned questions and voice names are removed from it. The transcript made on this PC is kept as a backup file in the call's folder.",
      buttons: ['Cancel', 'Send audio'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    };
    const answer = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options);
    if (answer.response !== 1) return 'cancelled';
    // The popup can stay up for a long time, so ask again.
    if (!status().enabled) return 'off';
    if (!target(id)) return 'failed';
    if (job) return 'busy';
    job = { id: id as string, pieces: [] };
    return 'ok';
  });

  ipcMain.handle(
    'stt:piece',
    async (
      event,
      id: unknown,
      side: unknown,
      startSec: unknown,
      endSec: unknown,
      bytes: unknown,
    ) => {
      // Said first: switching off has already dropped the upload.
      if (trusted(event) && !status().enabled) {
        stopCloudUpload();
        return { result: 'off' };
      }
      if (
        !trusted(event) ||
        !job ||
        job.id !== id ||
        (side !== 'you' && side !== 'others') ||
        typeof startSec !== 'number' ||
        typeof endSec !== 'number' ||
        !(bytes instanceof ArrayBuffer) ||
        bytes.byteLength > MAX_PIECE_BYTES ||
        job.pieces.length >= MAX_PIECES
      )
        return { result: 'failed' };
      // Each piece is a new send, so the call must still be there.
      if (!target(id)) {
        stopCloudUpload();
        return { result: 'failed' };
      }
      let apiKey: string;
      try {
        apiKey = safeStorage.decryptString(fs.readFileSync(dataFile(KEY)));
      } catch {
        return { result: 'no-key' };
      }
      const mine = job;
      sending = new AbortController();
      uploadActive = true;
      let answer;
      try {
        answer = await uploadPiece(
          net.fetch as unknown as typeof fetch,
          apiKey,
          new Uint8Array(bytes),
          sending.signal,
        );
      } finally {
        uploadActive = false;
        sending = null;
      }
      if (job !== mine) return { result: status().enabled ? 'stopped' : 'off' };
      if (answer.result === 'ok')
        mine.pieces.push({ side, startSec, endSec, text: answer.text });
      return { result: answer.result };
    },
  );

  ipcMain.handle('stt:finish', (event, id: unknown) => {
    if (!trusted(event) || !job || job.id !== id) return { result: 'failed' };
    const dir = target(id);
    const lines = linesFromPieces(job.pieces);
    job = null;
    if (!dir) return { result: 'failed' };
    try {
      return saveCloudTranscript(dir, lines)
        ? { result: 'saved', lines: lines.length }
        : { result: 'nothing' };
    } catch {
      return { result: 'failed' };
    }
  });

  ipcMain.handle('stt:abort', (event, id: unknown) => {
    if (trusted(event) && typeof id === 'string') stopCloudUpload(id);
    return true;
  });
}
