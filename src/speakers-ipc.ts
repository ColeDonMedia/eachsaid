// Main-process side of speaker names. The page decodes a call's audio, sends
// the other side's channel in pieces, then asks for the labels. The page only
// ever names a call by its folder name; callDir() refuses anything else.
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  utilityProcess,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { callDir } from './call-library';
import { bundledSpeakerModels } from './model-path';
import { labelCall, WORK_FILE } from './speaker-run';
import { MAX_CALL_SECONDS, SPEAKER_SAMPLE_RATE } from './speaker-diarize';
import {
  clearSpeakers,
  readSpokenTranscript,
  renameSpeaker,
  readSpeakers,
} from './speaker-store';
import { voiceNumbers, type SpeakerSegment } from './speaker-labels';
import { readAppSettings, saveAppSettings } from './app-settings';
import { readTranscript } from './transcript-store';
import {
  forgetAllVoices,
  forgetVoice,
  readVoices,
  voicesUnreadable,
  rememberVoice,
  suggestName,
  type Cipher,
} from './voice-store';

// Two bytes per sample: the limit on how much audio is accepted for one call.
const MAX_BYTES = MAX_CALL_SECONDS * SPEAKER_SAMPLE_RATE * 2;

export function setupSpeakers(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
  currentCallDir: () => string | null,
): void {
  const trusted = (
    event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent,
  ) => isOwnPage(event.senderFrame?.url ?? '');
  let busy: string | null = null; // folder name of the call being labelled
  let received = 0;
  // Voiceprints of the calls labelled since the app started, by call and then
  // "Speaker N". Held in memory only; nothing is written until asked.
  const prints = new Map<string, Map<number, number[]>>();
  const settings = () => path.join(app.getPath('userData'), 'settings.json');
  const voiceFile = () => path.join(app.getPath('userData'), 'voices.bin');
  const cipher: Cipher = {
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (bytes) => safeStorage.decryptString(bytes),
  };
  const remembering = () =>
    readAppSettings(settings()).rememberVoices &&
    safeStorage.isEncryptionAvailable();
  const voiceStatus = () => ({
    enabled: remembering(),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    names: readVoices(voiceFile(), cipher)
      .map((v) => v.name)
      .sort((a, b) => a.localeCompare(b)),
    unreadable:
      safeStorage.isEncryptionAvailable() &&
      voicesUnreadable(voiceFile(), cipher),
  });
  // A system popup the page cannot answer for the person.
  const confirmed = async (
    event: Electron.IpcMainInvokeEvent,
    message: string,
    detail: string,
    action: string,
  ) => {
    const options = {
      type: 'warning' as const,
      title: message,
      message,
      detail,
      buttons: ['Cancel', action],
      defaultId: 0,
      cancelId: 0,
    };
    const win = BrowserWindow.fromWebContents(event.sender);
    const picked = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options);
    return picked.response === 1;
  };

  const workFileFor = (id: unknown) => {
    if (typeof id !== 'string') return null;
    const dir = callDir(callsRoot, id);
    if (!dir || dir === currentCallDir()) return null; // never a call still recording
    return { dir, file: path.join(dir, WORK_FILE) };
  };

  ipcMain.handle('speakers:begin', (event, id: unknown) => {
    if (!trusted(event)) return 'failed';
    const target = workFileFor(id);
    if (!target) return 'failed';
    if (currentCallDir()) return 'recording'; // it needs the memory and CPU
    if (busy) return 'busy';
    const models = bundledSpeakerModels();
    if (!fs.existsSync(models.segmentation) || !fs.existsSync(models.embedding))
      return 'no-model';
    try {
      fs.writeFileSync(target.file, Buffer.alloc(0));
    } catch {
      return 'failed';
    }
    busy = id as string;
    received = 0;
    return 'ok';
  });

  ipcMain.handle('speakers:chunk', (event, id: unknown, bytes: unknown) => {
    if (!trusted(event) || busy !== id || !(bytes instanceof ArrayBuffer))
      return false;
    const target = workFileFor(id);
    if (!target || received + bytes.byteLength > MAX_BYTES) return false;
    try {
      fs.appendFileSync(target.file, Buffer.from(bytes));
      received += bytes.byteLength;
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('speakers:finish', async (event, id: unknown) => {
    if (!trusted(event) || busy !== id)
      return { status: 'failed', speakers: 0 };
    const target = workFileFor(id);
    if (!target) {
      busy = null;
      return { status: 'failed', speakers: 0 };
    }
    try {
      const models = bundledSpeakerModels();
      const wantPrints = remembering();
      let found: SpeakerSegment[] = [];
      let byVoice: Record<string, number[]> = {};
      const result = await labelCall(
        target.dir,
        (workFile) =>
          new Promise<SpeakerSegment[]>((resolve, reject) => {
            const worker = utilityProcess.fork(
              path.join(__dirname, 'diarize-worker.cjs'),
            );
            worker.on(
              'message',
              (m: {
                type: string;
                segments?: SpeakerSegment[];
                prints?: Record<string, number[]>;
                error?: string;
              }) => {
                worker.kill();
                if (m.type === 'done') {
                  found = m.segments ?? [];
                  byVoice = m.prints ?? {};
                  resolve(found);
                } else reject(new Error(m.error ?? 'failed'));
              },
            );
            worker.on('exit', () => reject(new Error('worker stopped')));
            worker.postMessage({
              type: 'start',
              workFile,
              segmentationModel: models.segmentation,
              embeddingModel: models.embedding,
              wantPrints,
            });
          }),
      );
      prints.delete(id as string);
      const suggestions: { speaker: number; name: string }[] = [];
      if (result.status === 'done' && wantPrints) {
        const mine = new Map<number, number[]>();
        const voices = readVoices(voiceFile(), cipher);
        const lines = readTranscript(target.dir).lines;
        for (const [voice, speaker] of voiceNumbers(lines, found)) {
          const print = byVoice[String(voice)];
          if (!print) continue;
          mine.set(speaker, print);
          const name = suggestName(voices, print);
          if (name) suggestions.push({ speaker, name });
        }
        prints.set(id as string, mine);
      }
      return { ...result, suggestions };
    } finally {
      busy = null;
    }
  });

  // Called when the person leaves a half-sent call: drop the working file.
  ipcMain.handle('speakers:abort', (event, id: unknown) => {
    if (!trusted(event) || busy !== id) return false;
    const target = workFileFor(id);
    if (target) fs.rmSync(target.file, { force: true });
    busy = null;
    return true;
  });

  ipcMain.handle(
    'speakers:rename',
    (event, id: unknown, speaker: unknown, name: unknown) => {
      if (
        !trusted(event) ||
        typeof name !== 'string' ||
        !Number.isInteger(speaker)
      )
        return null;
      const target = workFileFor(id);
      if (!target) return null;
      if (renameSpeaker(target.dir, speaker as number, name) !== 'saved')
        return null;
      return readSpokenTranscript(target.dir);
    },
  );

  ipcMain.handle('voices:status', (event) =>
    trusted(event) ? voiceStatus() : null,
  );

  ipcMain.handle('voices:enable', (event, on: unknown) => {
    if (!trusted(event)) return null;
    saveAppSettings(settings(), { rememberVoices: on === true });
    if (on !== true) prints.clear();
    return voiceStatus();
  });

  // Speaker numbers whose voice can still be remembered in this call.
  ipcMain.handle('voices:ready', (event, id: unknown) =>
    trusted(event) && remembering() && typeof id === 'string'
      ? [...(prints.get(id)?.keys() ?? [])]
      : [],
  );

  ipcMain.handle(
    'voices:remember',
    async (event, id: unknown, speaker: unknown) => {
      if (!trusted(event) || !remembering()) return 'failed';
      const target = workFileFor(id);
      const print = prints.get(id as string)?.get(speaker as number);
      if (!target || !print) return 'no-voice';
      const name = readSpeakers(target.dir)?.names[String(speaker)];
      if (!name) return 'no-name';
      const ok = await confirmed(
        event,
        `Remember ${name}'s voice?`,
        "A voiceprint is biometric data. Some places require the person's written permission before you keep it, so ask them first. It stays on this PC, encrypted, until you choose Forget in Settings. Deleting a call does not delete it.",
        'Remember this voice',
      );
      if (!ok) return 'cancelled';
      return rememberVoice(voiceFile(), cipher, name, print)
        ? 'saved'
        : 'failed';
    },
  );

  // name: a person to forget, or null for everyone.
  ipcMain.handle('voices:forget', async (event, name: unknown) => {
    if (!trusted(event)) return null;
    if (name !== null && typeof name !== 'string') return voiceStatus();
    const ok = await confirmed(
      event,
      name === null ? 'Forget all voices?' : `Forget ${name}'s voice?`,
      'The voiceprint is deleted and cannot be recovered. Saved calls and the names in them stay as they are.',
      name === null ? 'Forget all voices' : 'Forget this voice',
    );
    if (!ok) return voiceStatus();
    if (name === null) forgetAllVoices(voiceFile());
    else if (!forgetVoice(voiceFile(), cipher, name))
      return { ...voiceStatus(), failed: true };
    return voiceStatus();
  });

  ipcMain.handle('speakers:clear', (event, id: unknown) => {
    if (!trusted(event)) return null;
    const target = workFileFor(id);
    if (!target || !clearSpeakers(target.dir)) return null;
    return readSpokenTranscript(target.dir);
  });

  ipcMain.handle('speakers:read', (event, id: unknown) => {
    if (!trusted(event)) return null;
    const target = workFileFor(id);
    return target ? readSpokenTranscript(target.dir) : null;
  });
}
