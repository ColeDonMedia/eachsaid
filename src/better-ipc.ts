// Main-process side of "Improve this transcript". Off until the person points
// at the model folder; nothing is downloaded. The page decodes the
// saved call and sends each side's raw audio; a worker turns it into text.
import { app, BrowserWindow, dialog, ipcMain, utilityProcess } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAppSettings, saveAppSettings } from './app-settings';
import { differingFiles, findBetterModel } from './better-model';
import {
  hasOriginal,
  restoreOriginal,
  saveBetterTranscript,
  watchWorker,
  type BetterWorker,
} from './better-run';
import { callDir } from './call-library';
import { settingsFile } from './settings-ipc';
import { MAX_CALL_SECONDS } from './speaker-diarize';

const MAX_BYTES = MAX_CALL_SECONDS * 16000 * 2;
const SIDES = ['you', 'others'] as const;

export function setupBetter(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
  currentCallDir: () => string | null,
): void {
  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');
  // Temporary audio, outside the call's folder so it is never mistaken for
  // part of the call.
  const workFile = (side: string) =>
    path.join(app.getPath('userData'), `better-${side}.pcm`);
  const removeWork = () =>
    SIDES.forEach((s) => fs.rmSync(workFile(s), { force: true }));
  removeWork(); // left behind only if the app was killed mid-run

  let job: {
    id: string;
    control: AbortController;
    received: Record<string, number>;
    running: boolean;
  } | null = null;
  const drop = () => {
    job = null;
    removeWork();
  };
  app.on('before-quit', () => {
    job?.control.abort();
    removeWork();
  });

  const model = () => {
    const saved = readAppSettings(settingsFile()).betterModel;
    return { saved, found: saved ? findBetterModel(saved) : null };
  };
  const status = () => {
    const { saved, found } = model();
    return {
      folderName: saved ? path.basename(saved) : null,
      modelFound: found !== null,
      running: job?.id ?? null,
      fixCaptions: readAppSettings(settingsFile()).fixCaptions,
    };
  };
  const target = (id: unknown) => {
    if (typeof id !== 'string') return null;
    const dir = callDir(callsRoot, id);
    return dir && dir !== currentCallDir() ? dir : null;
  };
  const ask = async (
    event: Electron.IpcMainInvokeEvent,
    message: string,
    detail: string,
    action: string,
  ) => {
    const options = {
      type: 'question' as const,
      title: message,
      message,
      detail,
      buttons: ['Cancel', action],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    };
    const win = BrowserWindow.fromWebContents(event.sender);
    const answer = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options);
    return answer.response === 1;
  };

  ipcMain.handle('better:status', (event, id: unknown) => {
    if (!trusted(event)) return null;
    const dir = target(id);
    return { ...status(), hasOriginal: dir !== null && hasOriginal(dir) };
  });

  ipcMain.handle('better:chooseModel', async (event) => {
    if (!trusted(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: 'Choose tokens.txt in the folder with the model files',
      properties: ['openFile'] as 'openFile'[],
      filters: [{ name: 'Speech model', extensions: ['txt', 'onnx'] }],
    };
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    const file = picked.filePaths[0];
    if (picked.canceled || !file) return { ...status(), result: 'cancelled' };
    if (job) return { ...status(), result: 'busy' };
    const found = findBetterModel(path.dirname(file));
    if (!found) return { ...status(), result: 'not-a-model' };
    saveAppSettings(settingsFile(), { betterModel: found });
    // A warning only: a newer release of the model has different files.
    const different = await differingFiles(found).catch(() => ['unreadable']);
    return {
      ...status(),
      result: different.length ? 'saved-untested' : 'saved',
    };
  });

  ipcMain.handle('better:forgetModel', (event) => {
    if (!trusted(event)) return null;
    saveAppSettings(settingsFile(), {
      betterModel: null,
      fixCaptions: false,
    });
    return status();
  });

  // Takes effect from the next recording.
  ipcMain.handle('better:setFixCaptions', (event, on: unknown) => {
    if (!trusted(event)) return null;
    saveAppSettings(settingsFile(), { fixCaptions: on === true });
    return status();
  });

  ipcMain.handle('better:begin', async (event, id: unknown) => {
    if (!trusted(event) || !target(id)) return 'failed';
    if (currentCallDir()) return 'recording';
    if (job) return 'busy';
    if (!model().found) return 'no-model';
    const agreed = await ask(
      event,
      'Improve this transcript?',
      'The bigger speech model listens to the recording again, on this PC. A long call takes several minutes. The new text replaces this transcript, and pinned questions move to the matching new lines. Voice names are removed, so name the voices again afterwards. The original is kept and you can bring it back.',
      'Improve transcript',
    );
    if (!agreed) return 'cancelled';
    if (job) return 'busy';
    try {
      SIDES.forEach((s) => fs.writeFileSync(workFile(s), Buffer.alloc(0)));
    } catch {
      return 'failed';
    }
    job = {
      id: id as string,
      control: new AbortController(),
      received: { you: 0, others: 0 },
      running: false,
    };
    return 'ok';
  });

  ipcMain.handle(
    'better:chunk',
    (event, id: unknown, side: unknown, bytes: unknown) => {
      if (
        !trusted(event) ||
        !job ||
        job.id !== id ||
        job.running ||
        (side !== 'you' && side !== 'others') ||
        !(bytes instanceof ArrayBuffer) ||
        job.received[side] + bytes.byteLength > MAX_BYTES
      )
        return false;
      try {
        fs.appendFileSync(workFile(side), Buffer.from(bytes));
        job.received[side] += bytes.byteLength;
        return true;
      } catch {
        return false;
      }
    },
  );

  ipcMain.handle('better:finish', async (event, id: unknown) => {
    const current = job;
    if (!trusted(event) || !current || current.id !== id || current.running)
      return { result: 'failed' };
    const dir = target(id);
    const found = model().found;
    if (!dir || !found || current.control.signal.aborted) {
      drop();
      return {
        result: current.control.signal.aborted ? 'cancelled' : 'failed',
      };
    }
    current.running = true;
    try {
      const worker = utilityProcess.fork(
        path.join(__dirname, 'better-worker.cjs'),
      );
      const watched = watchWorker(worker as unknown as BetterWorker, {
        recording: () => currentCallDir() !== null,
        signal: current.control.signal,
        progress: (done, of) => {
          if (!event.sender.isDestroyed())
            event.sender.send('better:progress', { id, done, of });
        },
      });
      // Slower than the rest of the computer, so typing and calls stay smooth.
      worker.once('spawn', () => {
        if (!worker.pid) return;
        try {
          os.setPriority(
            worker.pid,
            os.constants.priority.PRIORITY_BELOW_NORMAL,
          );
        } catch {
          // The worker already ended; that is reported by its exit.
        }
      });
      worker.postMessage({
        type: 'start',
        modelDir: found,
        files: { you: workFile('you'), others: workFile('others') },
        threads: Math.max(1, Math.min(4, os.availableParallelism() - 1)),
      });
      const answer = await watched;
      if (answer.result !== 'ok') return { result: answer.result };
      // The call may have been deleted or be recording again by now.
      if (!target(id)) return { result: 'failed' };
      return saveBetterTranscript(dir, answer.lines)
        ? { result: 'saved', lines: answer.lines.length }
        : { result: 'nothing' };
    } catch {
      return { result: 'failed' };
    } finally {
      drop();
    }
  });

  ipcMain.handle('better:cancel', (event, id: unknown) => {
    if (!trusted(event) || !job || job.id !== id) return false;
    job.control.abort();
    if (!job.running) drop();
    return true;
  });

  ipcMain.handle('better:restore', async (event, id: unknown) => {
    const dir = trusted(event) && !job ? target(id) : null;
    if (!dir || !hasOriginal(dir)) return 'failed';
    const agreed = await ask(
      event,
      'Bring back the original transcript?',
      'The improved text is removed, along with pins and voice names added since. You can improve the transcript again at any time.',
      'Bring back original',
    );
    if (!agreed) return 'cancelled';
    try {
      return restoreOriginal(dir) ? 'ok' : 'failed';
    } catch {
      return 'failed';
    }
  });
}
