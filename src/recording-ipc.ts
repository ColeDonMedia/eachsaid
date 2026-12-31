// Main-process side of recording: connects the window's buttons to the
// recording session, allows microphone and system-sound capture for the app's
// own page only, and repairs calls cut off by a crash at start-up.
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  session,
} from 'electron';
import path from 'node:path';
import { recoverCalls } from './call-store';
import {
  defaultCallsFolder,
  readAppSettings,
  usableCallsFolder,
} from './app-settings';
import { RecordingSession } from './recording-session';

export type RecordingState = {
  consentNeeded: boolean;
  active: boolean;
  recoveredCalls: number;
  callsFolder: string;
};

export type RecordingIpc = {
  // Finish any recording in progress (window closed, app quitting).
  finishOnQuit: () => void;
  // Folder of the call being recorded now, or null.
  currentCallDir: () => string | null;
  callsRoot: string;
  // Whether a call is being recorded, and ending it when the page is gone
  // (reloaded or crashed) and can no longer press Stop.
  isRecording: () => boolean;
  interrupt: () => void;
  // True when a start would first ask for consent (the window must be seen).
  needsAttention: () => boolean;
};

export function setupRecording(
  isOwnPage: (url: string) => boolean,
  // Told when a call starts and ends being recorded.
  onLive: (on: boolean) => void = () => {},
): RecordingIpc {
  // CT_CALLS_DIR lets automated checks record somewhere throwaway.
  // Order: the test override, the folder chosen in Settings (if still usable),
  // then the default under the home folder.
  const chosen = readAppSettings(
    path.join(app.getPath('userData'), 'settings.json'),
  ).callsFolder;
  const callsRoot =
    process.env.CT_CALLS_DIR ??
    (usableCallsFolder(chosen) ? chosen : null) ??
    defaultCallsFolder(app.getPath('home'));
  const recording = new RecordingSession({
    callsRoot,
    settingsFile: path.join(app.getPath('userData'), 'settings.json'),
    now: () => new Date(),
    // The app stopped the call itself (disk full...): tell the window.
    onFailure: (reason) => {
      onLive(false);
      BrowserWindow.getAllWindows().forEach((w) =>
        w.webContents.send('recording:failed', reason),
      );
    },
  });
  const recoveredCalls = recoverCalls(callsRoot).length;

  const trusted = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
  ) => isOwnPage(event.senderFrame?.url ?? '');

  ipcMain.handle('recording:state', (event): RecordingState | null =>
    trusted(event)
      ? {
          consentNeeded: recording.consentNeeded(),
          active: recording.active,
          recoveredCalls,
          callsFolder: callsRoot,
        }
      : null,
  );
  ipcMain.handle('recording:consent', (event) => {
    if (trusted(event)) recording.acknowledgeConsent();
  });
  ipcMain.handle('recording:start', async (event) => {
    if (!trusted(event)) return { ok: false, reason: 'untrusted' };
    const result = await recording.start();
    if (result.ok) onLive(true);
    return result;
  });
  ipcMain.on('recording:chunk', (event, bytes: unknown) => {
    if (!trusted(event)) return;
    recording.chunk(
      bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes,
    );
  });
  // A microphone or sound device vanished: keep what was saved and say why.
  ipcMain.on('recording:device-lost', (event) => {
    if (trusted(event)) recording.stopWithReason('device-lost');
  });
  ipcMain.handle('recording:mark', (event) =>
    trusted(event) ? recording.mark() : null,
  );
  ipcMain.handle('recording:stop', async (event) => {
    if (!trusted(event)) return { ok: false };
    const result = await recording.stop();
    onLive(false);
    return result;
  });

  const ses = session.defaultSession;
  // Only the app's own page may use the microphone and system sound (the
  // sound capture is asked for as "display-capture"); everything else is refused.
  ses.setPermissionRequestHandler((webContents, permission, callback) =>
    callback(
      (permission === 'media' || permission === 'display-capture') &&
        isOwnPage(webContents.getURL()),
    ),
  );
  // The same rule for silent permission checks, such as listing microphones.
  ses.setPermissionCheckHandler(
    (webContents, permission, _origin, details) =>
      permission === 'media' &&
      isOwnPage(webContents?.getURL() ?? details.requestingUrl ?? ''),
  );
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!isOwnPage(request.frame?.url ?? '')) {
      callback({});
      return;
    }
    // "loopback" captures everything the PC is playing; no window is shared.
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    callback({ video: sources[0], audio: 'loopback' });
  });

  return {
    finishOnQuit: () => void recording.stop(),
    currentCallDir: () => recording.dir,
    isRecording: () => recording.active,
    interrupt: () => {
      if (!recording.active) return;
      recording.stop();
      onLive(false);
    },
    callsRoot,
    needsAttention: () => !recording.active && recording.consentNeeded(),
  };
}
