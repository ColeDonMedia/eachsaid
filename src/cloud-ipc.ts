// Main-process side of the optional cloud analysis. Off by default. The key is
// stored encrypted by Windows (safeStorage) in its own file, is decrypted only
// for the one request, and is never logged or sent to the page. The page only
// sends a call's folder name; the transcript is read here. A network guard
// blocks every internet request the app makes except that one call.
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  safeStorage,
  session,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { callDir } from './call-library';
import {
  allowRequest,
  buildRequest,
  CLOUD_MODEL,
  MAX_CLOUD_LINES,
  needsCloudConsent,
  parseReply,
} from './cloud-analysis';
import { allowAudioRequest } from './cloud-transcribe';
import { isAudioUploadActive } from './cloud-stt-ipc';
import { readTranscript } from './transcript-store';

const dataFile = (name: string) => path.join(app.getPath('userData'), name);
const FLAG = 'cloud.json';
const KEY = 'cloud-key.bin';

const readEnabled = (): boolean => {
  try {
    return JSON.parse(fs.readFileSync(dataFile(FLAG), 'utf8')).enabled === true;
  } catch {
    return false;
  }
};
const writeEnabled = (enabled: boolean) =>
  fs.writeFileSync(dataFile(FLAG), JSON.stringify({ enabled }));
const hasKey = () => fs.existsSync(dataFile(KEY));

let cloudCallActive = false;

export function setupCloud(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
): void {
  // Nothing in the app may reach the internet, except the summary call and the
  // audio upload, each only while its own request is running.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({
      cancel:
        !allowRequest(details.url, cloudCallActive, app.isPackaged) &&
        !allowAudioRequest(details.url, isAudioUploadActive()),
    });
  });

  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');
  const status = () => ({
    enabled: readEnabled() && hasKey(),
    hasKey: hasKey(),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
  });

  ipcMain.handle('cloud:status', (event) => (trusted(event) ? status() : null));

  // key: a string stores it, null removes it (and turns the feature off),
  // undefined leaves it as it is.
  ipcMain.handle(
    'cloud:save',
    async (event, enabled: unknown, key: unknown) => {
      if (!trusted(event)) return null;
      const typed = typeof key === 'string' && key.trim() !== '';
      const willBeOn =
        enabled === true && (typed || (key !== null && hasKey()));
      // Asked before anything is written, so Cancel changes nothing.
      if (needsCloudConsent(status().enabled, willBeOn, key)) {
        const win = BrowserWindow.fromWebContents(event.sender);
        const options = {
          type: 'warning' as const,
          title: 'Turn on cloud analysis?',
          message: 'Let call transcripts be sent to Anthropic?',
          detail:
            "When you ask for a cloud analysis of a call, that call's written transcript is sent over the internet to your own Anthropic account, using your key. Audio is not sent.",
          buttons: ['Cancel', 'Turn on cloud analysis'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        };
        const picked = win
          ? await dialog.showMessageBox(win, options)
          : await dialog.showMessageBox(options);
        if (picked.response !== 1) return { result: 'cancelled', ...status() };
      }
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
      writeEnabled(enabled === true && hasKey());
      return { result: 'saved', ...status() };
    },
  );

  ipcMain.handle('cloud:run', async (event, id: unknown) => {
    if (!trusted(event) || typeof id !== 'string') return { result: 'failed' };
    if (!status().enabled) return { result: 'off' };
    const dir = callDir(callsRoot, id);
    if (!dir) return { result: 'not-found' };
    const { lines } = readTranscript(dir);
    if (!lines.length) return { result: 'empty' };
    if (lines.length > MAX_CLOUD_LINES) return { result: 'too-long' };
    let apiKey: string;
    try {
      apiKey = safeStorage.decryptString(fs.readFileSync(dataFile(KEY)));
    } catch {
      return { result: 'no-key' };
    }
    const request = buildRequest(lines, CLOUD_MODEL);
    cloudCallActive = true;
    try {
      const response = await net.fetch(request.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: request.body,
        signal: AbortSignal.timeout(90_000),
      });
      if (response.status === 401 || response.status === 403)
        return { result: 'key-rejected' };
      if (!response.ok) return { result: 'failed' };
      const reply = (await response.json()) as {
        content?: { type?: string; text?: string }[];
      };
      const text = (reply.content ?? [])
        .map((c) => (c.type === 'text' ? (c.text ?? '') : ''))
        .join('');
      const parsed = parseReply(text, lines);
      return parsed ? { result: 'ok', data: parsed } : { result: 'unreadable' };
    } catch {
      return { result: 'offline' };
    } finally {
      cloudCallActive = false;
    }
  });
}
