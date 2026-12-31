// Main-process side of the calls library: lets the app's own page list calls,
// search them and open one (transcript and audio). The page only ever sends a
// call's folder name; callDir() refuses anything else.
import { stopCloudUpload } from './cloud-stt-ipc';
import { BrowserWindow, clipboard, dialog, ipcMain } from 'electron';
import { readBookmarks } from './bookmarks';
import fs from 'node:fs';
import path from 'node:path';
import {
  callLength,
  callDir,
  deleteCall,
  listCalls,
  searchCalls,
} from './call-library';
import { readMeta } from './call-store';
import { exportFileName, toMarkdown, toSrt, toTxt, toVtt } from './export-call';
import { readSpokenTranscript } from './speaker-store';

const FILTERS = {
  srt: { name: 'Subtitles (SubRip)', extensions: ['srt'] },
  vtt: { name: 'Subtitles (WebVTT)', extensions: ['vtt'] },
  txt: { name: 'Text', extensions: ['txt'] },
  md: { name: 'Markdown', extensions: ['md'] },
};

export function setupLibrary(
  callsRoot: string,
  isOwnPage: (url: string) => boolean,
  currentCallDir: () => string | null = () => null,
): void {
  const trusted = (event: Electron.IpcMainInvokeEvent) =>
    isOwnPage(event.senderFrame?.url ?? '');

  ipcMain.handle('library:list', (event, offset: unknown) =>
    trusted(event)
      ? listCalls(callsRoot, {
          offset:
            Number.isInteger(offset) && (offset as number) > 0
              ? (offset as number)
              : 0,
          limit: 20,
        })
      : null,
  );

  ipcMain.handle('library:search', (event, query: unknown) =>
    trusted(event) && typeof query === 'string'
      ? searchCalls(callsRoot, query.slice(0, 200))
      : [],
  );

  ipcMain.handle('library:open', (event, id: unknown) => {
    if (!trusted(event) || typeof id !== 'string') return null;
    const dir = callDir(callsRoot, id);
    if (!dir) return null;
    const transcript = readSpokenTranscript(dir);
    let audio: Uint8Array | null = null;
    try {
      audio = new Uint8Array(fs.readFileSync(path.join(dir, 'audio.webm')));
      if (audio.length === 0) audio = null;
    } catch {
      audio = null;
    }
    return {
      ...transcript,
      audio,
      seconds: callLength(dir),
      marks: readBookmarks(dir),
    };
  });

  // Export: the person picks where to save in the system's own dialog.
  ipcMain.handle(
    'library:export',
    async (event, id: unknown, format: unknown) => {
      if (!trusted(event) || typeof id !== 'string') return 'failed';
      if (
        format !== 'srt' &&
        format !== 'txt' &&
        format !== 'vtt' &&
        format !== 'md'
      )
        return 'failed';
      const dir = callDir(callsRoot, id);
      if (!dir) return 'failed';
      let startedAt: string | null = null;
      try {
        startedAt = readMeta(dir).startedAt ?? null;
      } catch {
        startedAt = null;
      }
      const { lines } = readSpokenTranscript(dir);
      const marks = readBookmarks(dir);
      const win = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: 'Save the transcript',
        defaultPath: exportFileName(startedAt, format),
        filters: [FILTERS[format]],
      };
      const picked = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);
      if (picked.canceled || !picked.filePath) return 'cancelled';
      try {
        fs.writeFileSync(
          picked.filePath,
          format === 'srt'
            ? toSrt(lines)
            : format === 'vtt'
              ? toVtt(lines)
              : format === 'md'
                ? toMarkdown(
                    lines,
                    exportFileName(startedAt, 'md').replace(/\.md$/, ''),
                    marks,
                  )
                : toTxt(lines, marks),
          'utf8',
        );
        return 'saved';
      } catch {
        return 'failed';
      }
    },
  );

  // Copy: the same plain text as the .txt export, put on the clipboard.
  ipcMain.handle('library:copy', (event, id: unknown) => {
    if (!trusted(event) || typeof id !== 'string') return 'failed';
    const dir = callDir(callsRoot, id);
    if (!dir) return 'failed';
    try {
      clipboard.writeText(
        toTxt(readSpokenTranscript(dir).lines, readBookmarks(dir)),
      );
      return 'copied';
    } catch {
      return 'failed';
    }
  });

  // Delete: asked in a system popup the page cannot click for itself.
  ipcMain.handle('library:delete', async (event, id: unknown) => {
    if (!trusted(event) || typeof id !== 'string') return 'failed';
    if (!callDir(callsRoot, id)) return 'not-found';
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      type: 'warning' as const,
      title: 'Delete this call?',
      message: 'Delete this call and its transcript?',
      detail:
        'The audio and the transcript files are removed from this computer. This cannot be undone. The files are removed, not securely erased.',
      buttons: ['Cancel', 'Delete call'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    };
    const answer = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options);
    if (answer.response !== 1) return 'cancelled';
    stopCloudUpload(id); // its audio must not go on being sent
    return deleteCall(callsRoot, id, currentCallDir());
  });
}
