// Tests that speaker labelling waits until nothing is being recorded.
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const handlers = vi.hoisted(
  () => new Map<string, (...args: unknown[]) => unknown>(),
);
vi.mock('electron', () => ({
  app: { getPath: () => 'x', getAppPath: () => 'x', isPackaged: false },
  BrowserWindow: { fromWebContents: () => null },
  dialog: {},
  ipcMain: {
    handle: (name: string, run: (...args: unknown[]) => unknown) =>
      handlers.set(name, run),
    on: () => {},
  },
  safeStorage: {},
  utilityProcess: {},
}));

import { setupSpeakers } from './speakers-ipc';

describe('labelling speakers', () => {
  it('is refused while a call is being recorded', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-spk-'));
    fs.mkdirSync(path.join(root, 'one'));
    fs.writeFileSync(path.join(root, 'one', 'meta.json'), '{}');
    setupSpeakers(
      root,
      () => true,
      () => 'recording-now',
    );
    const begin = handlers.get('speakers:begin')!;
    expect(begin({ senderFrame: { url: 'app' } }, 'one')).toBe('recording');
    fs.rmSync(root, { recursive: true, force: true });
  });
});
