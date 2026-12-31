// Preload: the only bridge between the window and the main process.
// Exposes named functions only, never ipcRenderer itself.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('recorder', {
  state: () => ipcRenderer.invoke('recording:state'),
  acknowledgeConsent: () => ipcRenderer.invoke('recording:consent'),
  start: () => ipcRenderer.invoke('recording:start'),
  sendChunk: (bytes: ArrayBuffer) => ipcRenderer.send('recording:chunk', bytes),
  stop: () => ipcRenderer.invoke('recording:stop'),
  mark: () => ipcRenderer.invoke('recording:mark'),
  deviceLost: () => ipcRenderer.send('recording:device-lost'),
  onFailed: (callback: (reason: string) => void) =>
    ipcRenderer.on('recording:failed', (_event, reason: string) =>
      callback(reason),
    ),
});

// Live captions: audio goes to the speech workers, caption lines come back.
contextBridge.exposeInMainWorld('captions', {
  start: () => ipcRenderer.invoke('captions:start'),
  stop: () => ipcRenderer.invoke('captions:stop'),
  sendAudio: (side: 'you' | 'others', samples: ArrayBuffer, atSec: number) =>
    ipcRenderer.send('captions:audio', side, samples, atSec),
  onMessage: (callback: (message: unknown) => void) =>
    ipcRenderer.on('captions:message', (_event, message) => callback(message)),
  onReset: (callback: () => void) =>
    ipcRenderer.on('captions:reset', () => callback()),
  onError: (callback: (error: string) => void) =>
    ipcRenderer.on('captions:error', (_event, error: string) =>
      callback(error),
    ),
});

// Settings: microphone and calls folder.
contextBridge.exposeInMainWorld('settings', {
  get: () => ipcRenderer.invoke('settings:get'),
  setMic: (id: string | null) => ipcRenderer.invoke('settings:setMic', id),
  setBarLook: (size: string, theme: string) =>
    ipcRenderer.invoke('settings:setBarLook', size, theme),
  setAutoDelete: (days: number | null) =>
    ipcRenderer.invoke('settings:setAutoDelete', days),
  chooseFolder: () => ipcRenderer.invoke('settings:chooseFolder'),
  setHideFromSharing: (hide: boolean) =>
    ipcRenderer.invoke('settings:setHideFromSharing', hide),
  setClearerPlayback: (on: boolean) =>
    ipcRenderer.invoke('settings:setClearerPlayback', on),
  setCorrections: (typed: string) =>
    ipcRenderer.invoke('settings:setCorrections', typed),
  resetFolder: () => ipcRenderer.invoke('settings:resetFolder'),
});

// Past calls: list, search and open one. Only a call's folder name is sent.
contextBridge.exposeInMainWorld('analysis', {
  status: () => ipcRenderer.invoke('cloud:status'),
  save: (enabled: boolean, key?: string | null) =>
    ipcRenderer.invoke('cloud:save', enabled, key),
  run: (id: string) => ipcRenderer.invoke('cloud:run', id),
});

// Summaries by a model on this PC. Only a call's folder name is sent.
contextBridge.exposeInMainWorld('localSummary', {
  status: () => ipcRenderer.invoke('summary:status'),
  chooseModel: () => ipcRenderer.invoke('summary:chooseModel'),
  forgetModel: () => ipcRenderer.invoke('summary:forgetModel'),
  run: (id: string, mode: 'key' | 'all') =>
    ipcRenderer.invoke('summary:run', id, mode),
  cancel: () => ipcRenderer.invoke('summary:cancel'),
  onProgress: (cb: (p: { id: string; part: number; of: number }) => void) => {
    ipcRenderer.on('summary:progress', (_e, p) => cb(p));
  },
});

// A second, more accurate pass over a saved call, on this PC.
contextBridge.exposeInMainWorld('better', {
  status: (id: string | null) => ipcRenderer.invoke('better:status', id),
  chooseModel: () => ipcRenderer.invoke('better:chooseModel'),
  forgetModel: () => ipcRenderer.invoke('better:forgetModel'),
  setFixCaptions: (on: boolean) =>
    ipcRenderer.invoke('better:setFixCaptions', on),
  begin: (id: string) => ipcRenderer.invoke('better:begin', id),
  chunk: (id: string, side: 'you' | 'others', bytes: ArrayBuffer) =>
    ipcRenderer.invoke('better:chunk', id, side, bytes),
  finish: (id: string) => ipcRenderer.invoke('better:finish', id),
  cancel: (id: string) => ipcRenderer.invoke('better:cancel', id),
  restore: (id: string) => ipcRenderer.invoke('better:restore', id),
  onProgress: (cb: (p: { id: string; done: number; of: number }) => void) => {
    ipcRenderer.on('better:progress', (_e, p) => cb(p));
  },
});

// Optional cloud transcription: audio goes to the owner's own OpenAI account,
// only after a button press and a confirmation.
contextBridge.exposeInMainWorld('stt', {
  status: () => ipcRenderer.invoke('stt:status'),
  save: (enabled: boolean, key?: string | null) =>
    ipcRenderer.invoke('stt:save', enabled, key),
  begin: (id: string) => ipcRenderer.invoke('stt:begin', id),
  piece: (
    id: string,
    side: string,
    startSec: number,
    endSec: number,
    bytes: ArrayBuffer,
  ) => ipcRenderer.invoke('stt:piece', id, side, startSec, endSec, bytes),
  finish: (id: string) => ipcRenderer.invoke('stt:finish', id),
  abort: (id: string) => ipcRenderer.invoke('stt:abort', id),
});

contextBridge.exposeInMainWorld('library', {
  list: (offset: number) => ipcRenderer.invoke('library:list', offset),
  search: (query: string) => ipcRenderer.invoke('library:search', query),
  open: (id: string) => ipcRenderer.invoke('library:open', id),
  exportCall: (id: string, format: 'srt' | 'vtt' | 'txt' | 'md') =>
    ipcRenderer.invoke('library:export', id, format),
  copyCall: (id: string) => ipcRenderer.invoke('library:copy', id),
  deleteCall: (id: string) => ipcRenderer.invoke('library:delete', id),
});

// Speaker names: send a call's other-side audio, get labels, rename them.
contextBridge.exposeInMainWorld('speakers', {
  begin: (id: string) => ipcRenderer.invoke('speakers:begin', id),
  chunk: (id: string, bytes: ArrayBuffer) =>
    ipcRenderer.invoke('speakers:chunk', id, bytes),
  finish: (id: string) => ipcRenderer.invoke('speakers:finish', id),
  abort: (id: string) => ipcRenderer.invoke('speakers:abort', id),
  rename: (id: string, speaker: number, name: string) =>
    ipcRenderer.invoke('speakers:rename', id, speaker, name),
  clear: (id: string) => ipcRenderer.invoke('speakers:clear', id),
  read: (id: string) => ipcRenderer.invoke('speakers:read', id),
  voices: () => ipcRenderer.invoke('voices:status'),
  enableVoices: (on: boolean) => ipcRenderer.invoke('voices:enable', on),
  readyVoices: (id: string) => ipcRenderer.invoke('voices:ready', id),
  rememberVoice: (id: string, speaker: number) =>
    ipcRenderer.invoke('voices:remember', id, speaker),
  forgetVoice: (name: string | null) =>
    ipcRenderer.invoke('voices:forget', name),
});

// Subtitle bar: the main window can show or hide it.
contextBridge.exposeInMainWorld('subtitleBar', {
  toggle: () => ipcRenderer.invoke('bar:toggle'),
  // Size and colours chosen in Settings, now and whenever they change.
  getLook: () => ipcRenderer.invoke('settings:get'),
  onLook: (callback: (look: { barSize: string; barTheme: string }) => void) =>
    ipcRenderer.on('bar:look', (_e, look) => callback(look)),
  // The global shortcut Ctrl+Alt+P: pin or unpin the newest line.
  reportPinned: (line: { side: string; startSec: number }) =>
    ipcRenderer.send('captions:pinned', line),
  onPinNewest: (callback: () => void) =>
    ipcRenderer.on('bar:pin-newest', () => callback()),
  // The captions window: clicks pass through except over the caption box.
  hover: (over: boolean) => ipcRenderer.send('bar:hover', over),
  move: (dx: number, dy: number) => ipcRenderer.send('bar:move', dx, dy),
  moved: () => ipcRenderer.send('bar:moved'),
  place: (where: 'top' | 'bottom') => ipcRenderer.send('bar:place', where),
  onAnchor: (callback: (anchor: 'top' | 'bottom') => void) =>
    ipcRenderer.on('bar:anchor', (_e, anchor) => callback(anchor)),
  onShown: (callback: () => void) =>
    ipcRenderer.on('bar:shown', () => callback()),
});
