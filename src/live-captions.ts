// Main-process side of live captions: keeps the speech worker loaded, passes the
// page's audio to it during a recording and the captions back.
// Only the app's own page may use these channels.
import { BrowserWindow, ipcMain, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { bundledModelDir, bundledPunctDir } from './model-path';
import { appendFinal, appendPin, appendRevision } from './transcript-store';
import os from 'node:os';
import { readAppSettings } from './app-settings';
import { findBetterModel } from './better-model';
import { LineFixer, type FixWorker } from './live-fix';
import { settingsFile } from './settings-ipc';
import type { CaptionMessage } from './caption-board';
import { correct } from './corrections';
import { WarmWorker, type WorkerLike } from './warm-worker';

export function setupCaptions(
  isOwnPage: (url: string) => boolean,
  // Folder of the call being recorded; finished captions are saved there.
  currentCallDir: () => string | null = () => null,
): {
  stopAll: () => void;
  // The call ended without the page saying so.
  stopCall: () => void;
} {
  const trusted = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
  ) => isOwnPage(event.senderFrame?.url ?? '');
  const tell = (channel: string, payload: unknown) =>
    BrowserWindow.getAllWindows().forEach((w) =>
      w.webContents.send(channel, payload),
    );

  // Optional: the bigger model re-hears each finished line.
  const fixer = new LineFixer((m) => {
    const revised = m as CaptionMessage;
    tell('captions:message', { ...revised, text: correct(revised.text) });
    const dir = currentCallDir();
    if (!dir) return;
    try {
      appendRevision(dir, revised);
    } catch {
      // Same rule as captions.
    }
  });
  const startFixer = () => {
    const { fixCaptions, betterModel } = readAppSettings(settingsFile());
    const modelDir =
      fixCaptions && betterModel ? findBetterModel(betterModel) : null;
    if (!modelDir) return fixer.stop();
    fixer.start(() => {
      const worker = utilityProcess.fork(
        path.join(__dirname, 'live-fix-worker.cjs'),
      );
      // Behind the call and the live captions when the PC is busy.
      worker.once('spawn', () => {
        if (!worker.pid) return;
        try {
          os.setPriority(
            worker.pid,
            os.constants.priority.PRIORITY_BELOW_NORMAL,
          );
        } catch {
          // The worker already ended.
        }
      });
      worker.postMessage({
        type: 'start',
        modelDir,
        threads: Math.max(1, Math.min(2, os.availableParallelism() - 1)),
      });
      return worker as unknown as FixWorker;
    });
  };

  const speech = new WarmWorker(
    () => {
      const worker = utilityProcess.fork(
        path.join(__dirname, 'asr-live-worker.cjs'),
      );
      worker.postMessage({
        type: 'start',
        modelDir: bundledModelDir(),
        punctDir: bundledPunctDir(),
      });
      return worker as unknown as WorkerLike;
    },
    (m) => {
      if (m.type === 'caption') {
        const caption = m.caption as CaptionMessage;
        // Shown with the owner's corrections; saved as it was heard.
        tell('captions:message', { ...caption, text: correct(caption.text) });
        const dir = currentCallDir();
        if (dir) {
          try {
            appendFinal(dir, caption);
          } catch {
            // A full disk must not stop live captions; the audio has its own failure path.
          }
        }
        if (caption.type === 'final') fixer.line(caption);
      } else if (m.type === 'error')
        tell('captions:error', m.error ?? 'unknown');
    },
  );
  // Loaded now, so captions are ready as soon as a recording starts.
  speech.warm();

  ipcMain.handle('captions:start', (event) => {
    if (!trusted(event)) return false;
    tell('captions:reset', null);
    speech.start();
    startFixer();
    return true;
  });

  ipcMain.on(
    'captions:audio',
    (event, side: string, samples: ArrayBuffer, atSec?: number) => {
      if (!trusted(event)) return;
      if (side !== 'you' && side !== 'others') return;
      // Proof harness: CT_TAP_DUMP names a file that gets the raw audio of the
      // other side, so a check can see what the speech workers were given.
      if (side === 'others' && process.env.CT_TAP_DUMP) {
        fs.appendFileSync(process.env.CT_TAP_DUMP, Buffer.from(samples));
      }
      speech.send({ type: 'audio', side, samples, atSec });
      fixer.send({ type: 'audio', side, samples, atSec });
    },
  );

  // A line pinned in the subtitle bar is marked in the saved transcript.
  ipcMain.on('captions:pinned', (event, line: unknown) => {
    if (!trusted(event)) return;
    const l = line as { side?: unknown; startSec?: unknown } | null;
    if (!l || (l.side !== 'you' && l.side !== 'others')) return;
    if (typeof l.startSec !== 'number' || !Number.isFinite(l.startSec)) return;
    const dir = currentCallDir();
    if (!dir) return;
    try {
      appendPin(dir, { side: l.side, startSec: l.startSec });
    } catch {
      // Same rule as captions: a full disk must not interrupt the call.
    }
  });

  // Answers once the last spoken words are saved, so the call can be closed.
  ipcMain.handle('captions:stop', async (event) => {
    if (!trusted(event)) return;
    if (await speech.finish(3000)) fixer.stop();
  });

  return {
    stopCall: () => {
      speech.stop();
      fixer.stop();
    },
    stopAll: () => {
      speech.quit();
      fixer.stop();
    },
  };
}
