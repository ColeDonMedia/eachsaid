// Main-process side of summaries made on this PC. The engine ships with the
// app; the model file is one the person picks, so nothing is downloaded. The
// page only names a call by its folder; the transcript is read here. The engine
// is started without a shell, told to stay offline, and opens no port.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAppSettings, saveAppSettings } from './app-settings';
import { callDir } from './call-library';
import { keyLineNumbers, REPLY_SCHEMA } from './local-summary';
import { runSummary, type Engine } from './local-summary-run';
import { bundledEngine } from './model-path';
import { isModelFile } from './model-file';
import { settingsFile } from './settings-ipc';
import { readTranscript } from './transcript-store';

export const engineFor =
  (model: string): Engine =>
  (promptFile) => {
    const child = spawn(
      bundledEngine(),
      [
        '-m',
        model,
        '-f',
        promptFile,
        '--json-schema',
        REPLY_SCHEMA,
        '-c',
        '8192',
        '-n',
        '900',
        '--temp',
        '0',
        '-t',
        String(Math.min(8, os.availableParallelism())),
        // No --log-disable: it hides the answer too. Messages go to stderr,
        // which is thrown away, and no log file is asked for.
        '-no-cnv',
        '--no-display-prompt',
        '--offline',
      ],
      { windowsHide: true, cwd: path.dirname(promptFile) },
    );
    // Slower than the rest of the computer, so typing and calls stay smooth.
    if (child.pid) {
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // The process already ended; its exit is reported below.
      }
    }
    const done = new Promise<string>((resolve, reject) => {
      let out = '';
      // Without this a letter split between two chunks is garbled.
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (d) => (out += d));
      child.stderr.resume();
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new Error(`engine exit ${code}`)),
      );
    });
    return { done, stop: () => child.kill() };
  };

export function setupLocalSummary(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
  currentCallDir: () => string | null,
): void {
  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');
  const promptFile = () =>
    path.join(app.getPath('userData'), 'summary-prompt.txt');
  // Left behind only if the app was killed in the middle of a summary.
  fs.rmSync(promptFile(), { force: true });

  let job: { id: string; control: AbortController } | null = null;
  app.on('before-quit', () => {
    job?.control.abort();
    fs.rmSync(promptFile(), { force: true });
  });

  const status = () => {
    const model = readAppSettings(settingsFile()).summaryModel;
    return {
      engine: fs.existsSync(bundledEngine()),
      modelName: model ? path.basename(model) : null,
      modelFound: model !== null && isModelFile(model),
      running: job?.id ?? null,
    };
  };

  ipcMain.handle('summary:status', (event) =>
    trusted(event) ? status() : null,
  );

  ipcMain.handle('summary:chooseModel', async (event) => {
    if (!trusted(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: 'Choose the summary model file',
      properties: ['openFile'] as 'openFile'[],
      filters: [{ name: 'Model files', extensions: ['gguf'] }],
    };
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    const file = picked.filePaths[0];
    if (picked.canceled || !file) return { ...status(), result: 'cancelled' };
    if (!isModelFile(file)) return { ...status(), result: 'not-a-model' };
    saveAppSettings(settingsFile(), { summaryModel: file });
    return { ...status(), result: 'saved' };
  });

  ipcMain.handle('summary:forgetModel', (event) => {
    if (!trusted(event)) return null;
    saveAppSettings(settingsFile(), { summaryModel: null });
    return status();
  });

  ipcMain.handle('summary:cancel', (event) => {
    if (trusted(event)) job?.control.abort();
  });

  ipcMain.handle('summary:run', async (event, id: unknown, mode: unknown) => {
    if (!trusted(event) || typeof id !== 'string') return { result: 'failed' };
    if (job) return { result: 'busy' };
    if (currentCallDir()) return { result: 'recording' };
    const model = readAppSettings(settingsFile()).summaryModel;
    if (!model || !isModelFile(model) || !fs.existsSync(bundledEngine()))
      return { result: 'no-model' };
    const dir = callDir(callsRoot, id);
    if (!dir) return { result: 'not-found' };
    const { lines } = readTranscript(dir);
    if (!lines.length) return { result: 'empty' };
    const numbers =
      mode === 'all' ? lines.map((_, i) => i + 1) : keyLineNumbers(lines);
    if (!numbers.length) return { result: 'no-key-lines' };
    job = { id, control: new AbortController() };
    try {
      return await runSummary({
        lines,
        numbers,
        promptFile: promptFile(),
        engine: engineFor(model),
        recording: () => currentCallDir() !== null,
        signal: job.control.signal,
        progress: (part, of) => {
          if (!event.sender.isDestroyed())
            event.sender.send('summary:progress', { id, part, of });
        },
      });
    } finally {
      job = null;
    }
  });
}
