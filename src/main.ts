import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  globalShortcut,
  ipcMain,
  Menu,
  screen,
  session,
} from 'electron';
import { registerShortcuts } from './shortcuts';
import fs from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { setupRecording } from './recording-ipc';
import { runSpike, spikeRequested } from './spike';
import { setupCaptions } from './live-captions';
import { setupLibrary } from './library-ipc';
import { setupSpeakers } from './speakers-ipc';
import { setupLocalSummary } from './local-summary-ipc';
import { setupCloud } from './cloud-ipc';
import { setupBetter } from './better-ipc';
import { setupCloudStt } from './cloud-stt-ipc';
import { purgeOldCalls, settingsFile, setupSettings } from './settings-ipc';
import { readAppSettings } from './app-settings';
import { BAR_OPTIONS, captionBounds, SubtitleBar } from './subtitle-bar';
import { isOwnPage } from './own-page';
import { closeGuard } from './close-guard';
import { MENU } from './app-menu';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}
// One copy only: a second one would treat the live call as cut off and could
// delete it. The second launch just brings the first window forward.
const second = !started && !app.requestSingleInstanceLock();
if (second) app.quit();

// The same page serves both windows; the bar one is marked with #bar.
const pageFor = (win: BrowserWindow, hash: string) => {
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    return win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL + hash);
  }
  return win.loadFile(
    path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    { hash: hash.replace('#', '') },
  );
};

// Kept so the pin shortcut can reach the bar page.
let barWindow: BrowserWindow | undefined;
let appWindow: BrowserWindow | undefined;

// Where the captions were dragged to, kept between runs.
const placeFile = () =>
  path.join(app.getPath('userData'), 'caption-position.json');
const savedPlace = (): { x: number; y: number } | null => {
  try {
    const p = JSON.parse(fs.readFileSync(placeFile(), 'utf8'));
    return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null;
  } catch {
    return null;
  }
};
const savePlace = (win: BrowserWindow) => {
  const [x, y] = win.getPosition();
  try {
    fs.writeFileSync(placeFile(), JSON.stringify({ x, y }));
  } catch {
    // Not remembering the place is harmless.
  }
};
// The caption box sits against whichever edge of the screen it is nearer.
const tellAnchor = (win: BrowserWindow) => {
  const b = win.getBounds();
  const area = screen.getDisplayMatching(b).workArea;
  const top = b.y + b.height / 2 < area.y + area.height / 2;
  win.webContents.send('bar:anchor', top ? 'top' : 'bottom');
};
const placeCaptions = (win: BrowserWindow) => {
  const pointer = screen.getCursorScreenPoint();
  win.setBounds(
    captionBounds(
      screen.getAllDisplays().map((d) => d.workArea),
      screen.getDisplayNearestPoint(pointer).workArea,
      savedPlace(),
    ),
  );
  tellAnchor(win);
};

const makeBarWindow = () => {
  const win = new BrowserWindow({
    ...BAR_OPTIONS,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      // Spell-check may download a dictionary; the app goes online for nothing.
      spellcheck: false,
    },
  });
  void pageFor(win, '#bar');
  barWindow = win;
  return {
    destroy: () => win.destroy(),
    setContentProtection: (on: boolean) => win.setContentProtection(on),
    setAlwaysOnTop: (on: boolean, level?: string) =>
      win.setAlwaysOnTop(on, level as 'screen-saver'),
    show: () => {
      placeCaptions(win);
      win.showInactive();
      // Clicks go through to the video; the page asks for them over its own
      // box. In this order: on Windows, turning click-through on first drops
      // the hiding from screen sharing (D-007), so it is set again after.
      win.setIgnoreMouseEvents(true, { forward: true });
      win.setContentProtection(false);
      win.setContentProtection(true);
      win.webContents.send('bar:shown');
    },
    hide: () => win.hide(),
    isVisible: () => win.isVisible(),
    onClose: (h: (e: { preventDefault(): void }) => void) => win.on('close', h),
  };
};

const createWindow = () => {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    // So a dark app doesn't flash white while it loads.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141312' : '#fafaf9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      spellcheck: false,
    },
  });

  appWindow = mainWindow;
  // Before anything is drawn, so a call already being shared never sees it.
  mainWindow.setContentProtection(
    readAppSettings(settingsFile()).hideFromSharing,
  );
  mainWindow.on('closed', () => (appWindow = undefined));

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
};

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Leaving now: no start-up clean-up may touch the other copy's calls.
  if (started || second) return;
  app.on('second-instance', () => {
    appWindow?.restore();
    appWindow?.focus();
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(MENU));
  // Off for the whole session, so no dictionary is ever fetched.
  session.defaultSession.setSpellCheckerEnabled(false);
  if (spikeRequested()) {
    runSpike();
    return;
  }
  const indexFile = path.join(
    __dirname,
    `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`,
  );
  const ownPage = (url: string) =>
    isOwnPage(url, indexFile, MAIN_WINDOW_VITE_DEV_SERVER_URL);
  // No window may leave the app's page or open another. Set before any exists.
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (!ownPage(url)) event.preventDefault();
    });
  });
  const bar = new SubtitleBar(makeBarWindow);
  const recording = setupRecording(ownPage, (on) => bar.setRecording(on));
  // Quitting during a recording still saves what was captured.
  app.on('before-quit', recording.finishOnQuit);
  setupSettings(
    ownPage,
    recording.callsRoot,
    recording.currentCallDir,
    (hide) => appWindow?.setContentProtection(hide),
  );
  setupCloud(recording.callsRoot, ownPage);
  setupCloudStt(recording.callsRoot, ownPage, recording.currentCallDir);
  purgeOldCalls(recording.callsRoot, recording.currentCallDir);
  setupLibrary(recording.callsRoot, ownPage, recording.currentCallDir);
  setupSpeakers(recording.callsRoot, ownPage, recording.currentCallDir);
  setupLocalSummary(recording.callsRoot, ownPage, recording.currentCallDir);
  setupBetter(recording.callsRoot, ownPage, recording.currentCallDir);
  const captions = setupCaptions(ownPage, recording.currentCallDir);
  app.on('before-quit', captions.stopAll);
  createWindow();
  const main = appWindow;
  if (main) {
    // A reload or a crashed page can't press Stop, so the call is saved here.
    const pageGone = () => {
      if (!recording.isRecording()) return;
      recording.interrupt();
      captions.stopCall();
    };
    main.webContents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) pageGone();
    });
    main.webContents.on('render-process-gone', () => {
      const wasRecording = recording.isRecording();
      pageGone();
      if (main.isDestroyed()) return;
      main.webContents.reload();
      // The reloaded page looks idle, so say the recording ended.
      if (wasRecording)
        void dialog.showMessageBox(main, {
          type: 'warning',
          message: 'Recording stopped.',
          detail:
            'EachSaid had a problem. What was recorded is saved. Start recording again to capture the rest of the call.',
        });
    });
    // Windows is shutting down or signing out: save, never stand in the way.
    main.on('session-end', () => recording.finishOnQuit());
    main.on(
      'close',
      closeGuard({
        isRecording: recording.isRecording,
        ask: async () =>
          (
            await dialog.showMessageBox(main, {
              type: 'question',
              message: 'A call is being recorded.',
              detail: 'Closing EachSaid stops the recording and saves it.',
              buttons: ['Keep recording', 'Stop and close'],
              defaultId: 0,
              cancelId: 0,
            })
          ).response === 1,
        // The page's own Stop, so the last words are saved too.
        stopThenClose: () => {
          // The call may have ended while the question was up.
          if (recording.isRecording()) void press('toggle');
          const giveUp = Date.now() + 10_000;
          const wait = setInterval(() => {
            if (recording.isRecording() && Date.now() < giveUp) return;
            clearInterval(wait);
            recording.finishOnQuit();
            if (!main.isDestroyed()) main.close();
          }, 200);
        },
      }),
    );
  }
  bar.load();
  appWindow?.on('closed', () => bar.destroy());
  app.on('before-quit', () => bar.destroy());
  // Messages from the captions page only.
  const fromBar = (event: Electron.IpcMainEvent) =>
    ownPage(event.senderFrame?.url ?? '') &&
    barWindow !== undefined &&
    !barWindow.isDestroyed() &&
    event.sender === barWindow.webContents;
  ipcMain.on('bar:hover', (event, over: unknown) => {
    if (fromBar(event))
      barWindow?.setIgnoreMouseEvents(over !== true, { forward: true });
  });
  ipcMain.on('bar:move', (event, dx: unknown, dy: unknown) => {
    if (!fromBar(event) || !barWindow) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const b = barWindow.getBounds();
    barWindow.setBounds({
      ...b,
      x: b.x + Math.round(dx as number),
      y: b.y + Math.round(dy as number),
    });
  });
  ipcMain.on('bar:moved', (event) => {
    if (!fromBar(event) || !barWindow) return;
    savePlace(barWindow);
    tellAnchor(barWindow);
  });
  ipcMain.on('bar:place', (event, where: unknown) => {
    if (!fromBar(event) || !barWindow) return;
    const b = barWindow.getBounds();
    const area = screen.getDisplayMatching(b).workArea;
    const bottom = captionBounds([area], area);
    barWindow.setBounds({ ...bottom, y: where === 'top' ? area.y : bottom.y });
    savePlace(barWindow);
    tellAnchor(barWindow);
  });
  ipcMain.handle('bar:toggle', (event) => {
    if (!ownPage(event.senderFrame?.url ?? '')) return false;
    bar.toggle();
    return bar.isShown();
  });
  // Start or stop recording, and mark a moment, without leaving the call.
  // Each presses the window's own button, as a click would (Windows only lets
  // sound capture start from a user action, and a busy button ignores it).
  const press = (id: string) =>
    appWindow?.webContents.executeJavaScript(
      `{const b = document.getElementById('${id}'); if (b && !b.hidden) b.click();}`,
      true,
    );
  const problem = registerShortcuts(
    (keys, run) => globalShortcut.register(keys, run),
    [
      {
        // Works while another program (the call) has the keyboard.
        keys: 'CommandOrControl+Alt+P',
        run: () => barWindow?.webContents.send('bar:pin-newest'),
      },
      {
        // Ctrl+Alt+B: bring the bar forward with the keyboard so Tab reaches
        // its Pin and Unpin buttons (it otherwise never takes focus from the
        // call). Windows decides whether another program may take the
        // keyboard, so this is a best effort; Ctrl+Alt+P needs no focus.
        keys: 'CommandOrControl+Alt+B',
        run: () => {
          if (!bar.isShown()) bar.toggle();
          barWindow?.focus();
        },
      },
      {
        keys: 'CommandOrControl+Alt+R',
        run: () => {
          // The first ever recording asks for consent, so show the window.
          if (recording.needsAttention()) {
            appWindow?.restore();
            appWindow?.focus();
          }
          void press('toggle');
        },
      },
      { keys: 'CommandOrControl+Alt+M', run: () => void press('mark') },
      { keys: 'CommandOrControl+Alt+S', run: () => bar.toggle() },
    ],
  );
  if (problem) {
    appWindow?.webContents.once('did-finish-load', () => {
      void appWindow?.webContents.executeJavaScript(
        `{const p = document.getElementById('shortcut-problem'); p.textContent = ${JSON.stringify(problem)}; p.hidden = false;}`,
      );
    });
  }
  app.on('will-quit', () => globalShortcut.unregisterAll());

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.
