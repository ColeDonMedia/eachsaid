// Main-process side of the Settings section: the page can read the saved
// choices, pick a microphone and pick or reset the calls folder. A new calls
// folder is used from the next start of the app (the folder is read once at
// launch), and the page says so.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { deleteOldCalls } from './call-library';
import {
  formatCorrections,
  parseCorrections,
  setCorrections,
} from './corrections';
import {
  BAR_SIZES,
  BAR_THEMES,
  defaultCallsFolder,
  folderChange,
  nextCallsFolder,
  purgeDays,
  autoDeleteCountable,
  readAppSettings,
  restartNeeded,
  saveAppSettings,
  usableCallsFolder,
} from './app-settings';

export const AUTO_DELETE_CHOICES = [30, 90, 180, 365];

export const settingsFile = () =>
  path.join(app.getPath('userData'), 'settings.json');

// At start: removes calls older than the chosen number of days (if any).
export function purgeOldCalls(
  callsRoot: string,
  currentCallDir: () => string | null,
): void {
  const days = purgeDays(
    readAppSettings(settingsFile()),
    callsRoot,
    defaultCallsFolder(app.getPath('home')),
    process.env.CT_CALLS_DIR,
  );
  if (days) deleteOldCalls(callsRoot, days, new Date(), currentCallDir());
}

export function setupSettings(
  isOwnPage: (url: string) => boolean,
  activeFolder: string,
  currentCallDir: () => string | null,
  protectMainWindow: (hide: boolean) => void,
): void {
  setCorrections(readAppSettings(settingsFile()).corrections);
  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');
  const defaultFolder = defaultCallsFolder(app.getPath('home'));
  const snapshot = () => {
    const saved = readAppSettings(settingsFile());
    return {
      micDeviceId: saved.micDeviceId,
      barSize: saved.barSize,
      barTheme: saved.barTheme,
      autoDeleteDays: saved.autoDeleteDays,
      corrections: formatCorrections(saved.corrections),
      hideFromSharing: saved.hideFromSharing,
      clearerPlayback: saved.clearerPlayback,
      savedFolder: saved.callsFolder,
      activeFolder,
      defaultFolder,
      // The folder in use is read at launch, so a change waits for a restart.
      restartNeeded: restartNeeded(
        saved.callsFolder,
        activeFolder,
        defaultFolder,
        process.env.CT_CALLS_DIR !== undefined,
      ),
    };
  };

  const saveFolder = (next: string | null) =>
    saveAppSettings(
      settingsFile(),
      folderChange(
        readAppSettings(settingsFile()).callsFolder,
        next,
        defaultFolder,
      ),
    );

  ipcMain.handle('settings:get', (event) =>
    trusted(event) ? snapshot() : null,
  );

  ipcMain.handle('settings:setMic', (event, id: unknown) => {
    if (!trusted(event)) return null;
    saveAppSettings(settingsFile(), {
      micDeviceId:
        typeof id === 'string' && id !== '' ? id.slice(0, 500) : null,
    });
    return snapshot();
  });

  // Only the main window: the captions window stays hidden whatever this says.
  ipcMain.handle('settings:setHideFromSharing', (event, hide: unknown) => {
    if (!trusted(event) || typeof hide !== 'boolean') return null;
    saveAppSettings(settingsFile(), { hideFromSharing: hide });
    protectMainWindow(hide);
    return snapshot();
  });

  ipcMain.handle('settings:setClearerPlayback', (event, on: unknown) => {
    if (!trusted(event) || typeof on !== 'boolean') return null;
    saveAppSettings(settingsFile(), { clearerPlayback: on });
    return snapshot();
  });

  // Words the speech engine gets wrong, one "heard = written" per line.
  ipcMain.handle('settings:setCorrections', (event, typed: unknown) => {
    if (!trusted(event) || typeof typed !== 'string') return null;
    const corrections = parseCorrections(typed.slice(0, 20_000));
    saveAppSettings(settingsFile(), { corrections });
    setCorrections(corrections);
    return snapshot();
  });

  // The subtitle bar's size and colours. Every open window hears about a
  // change at once, so the bar updates while it is on screen.
  ipcMain.handle(
    'settings:setBarLook',
    (event, size: unknown, theme: unknown) => {
      if (!trusted(event)) return null;
      const patch = {
        barSize: BAR_SIZES.find((s) => s === size),
        barTheme: BAR_THEMES.find((s) => s === theme),
      };
      if (!patch.barSize || !patch.barTheme) return snapshot();
      saveAppSettings(settingsFile(), patch);
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('bar:look', patch);
      }
      return snapshot();
    },
  );

  // Delete-old-calls: only the listed choices are accepted. It runs when the
  // app starts, never while a call is being recorded.
  ipcMain.handle('settings:setAutoDelete', async (event, days: unknown) => {
    if (!trusted(event)) return null;
    const ok =
      days === null ||
      (typeof days === 'number' && AUTO_DELETE_CHOICES.includes(days));
    if (!ok) return snapshot();
    // Turning it on asks first, in a system popup, naming how many calls the
    // next start would delete. Cancelling leaves the old choice in place.
    if (typeof days === 'number') {
      const chosen = readAppSettings(settingsFile()).callsFolder;
      if (!autoDeleteCountable(chosen, process.env.CT_CALLS_DIR))
        return { ...snapshot(), result: 'unavailable' };
      // Counted in the folder the next start will clean, which may not be the
      // one in use now.
      const due = deleteOldCalls(
        nextCallsFolder(
          readAppSettings(settingsFile()).callsFolder,
          defaultFolder,
          process.env.CT_CALLS_DIR,
        ),
        days,
        new Date(),
        currentCallDir(),
        true,
      );
      const win = BrowserWindow.fromWebContents(event.sender);
      const options = {
        type: 'warning' as const,
        title: 'Delete old calls automatically?',
        message: `Delete calls older than ${days} days each time the app starts?`,
        detail:
          `${due === 0 ? 'No saved call is that old yet.' : `${due} saved call${due === 1 ? ' is' : 's are'} that old and would be deleted the next time the app starts.`} ` +
          'Their audio and transcripts are removed and cannot be recovered. You can turn this off in Settings.',
        buttons: ['Cancel', 'Delete old calls automatically'],
        defaultId: 0,
        cancelId: 0,
      };
      const picked = win
        ? await dialog.showMessageBox(win, options)
        : await dialog.showMessageBox(options);
      if (picked.response !== 1) return { ...snapshot(), result: 'cancelled' };
    }
    saveAppSettings(settingsFile(), { autoDeleteDays: days as number | null });
    return { ...snapshot(), result: 'saved' };
  });

  ipcMain.handle('settings:chooseFolder', async (event) => {
    if (!trusted(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: 'Choose where calls are saved',
      properties: ['openDirectory', 'createDirectory'] as (
        | 'openDirectory'
        | 'createDirectory'
      )[],
    };
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    const folder = picked.filePaths[0];
    if (picked.canceled || !folder)
      return { ...snapshot(), result: 'cancelled' };
    if (!usableCallsFolder(folder)) {
      return { ...snapshot(), result: 'unusable' };
    }
    saveFolder(folder);
    return { ...snapshot(), result: 'saved' };
  });

  ipcMain.handle('settings:resetFolder', (event) => {
    if (!trusted(event)) return null;
    saveFolder(null);
    return snapshot();
  });
}
