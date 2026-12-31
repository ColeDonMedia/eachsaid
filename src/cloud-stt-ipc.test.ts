// Tests that a cloud upload stops when it is switched off, the call is gone or
// the person presses Stop. Electron is replaced; nothing leaves this computer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const electron = vi.hoisted(() => ({
  userData: '',
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  answer: { response: 1 },
  fetch: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getPath: () => electron.userData },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showMessageBox: async () => electron.answer },
  ipcMain: {
    handle: (name: string, run: (...args: unknown[]) => unknown) =>
      electron.handlers.set(name, run),
  },
  net: { fetch: electron.fetch },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

import { setupCloudStt } from './cloud-stt-ipc';

let root: string;
const event = { senderFrame: { url: 'app' }, sender: {} };
const call = (name: string, ...args: unknown[]) =>
  electron.handlers.get(name)!(event, ...args) as Promise<never>;
const piece = () =>
  call('stt:piece', 'one', 'you', 0, 1, new ArrayBuffer(8)) as Promise<{
    result: string;
  }>;
const heard = { ok: true, status: 200, json: async () => ({ text: 'hi' }) };

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-stt-'));
  electron.userData = root;
  electron.answer = { response: 1 };
  electron.fetch.mockReset().mockResolvedValue(heard);
  fs.mkdirSync(path.join(root, 'one'));
  fs.writeFileSync(path.join(root, 'one', 'meta.json'), '{}');
  setupCloudStt(
    root,
    () => true,
    () => null,
  );
  call('stt:save', true, 'sk-test');
});
afterEach(() => {
  call('stt:abort', 'one');
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a cloud upload', () => {
  it('sends a piece while it is allowed', async () => {
    await call('stt:begin', 'one');
    expect((await piece()).result).toBe('ok');
    expect(electron.fetch).toHaveBeenCalledTimes(1);
  });

  it('sends nothing more once cloud transcription is switched off', async () => {
    await call('stt:begin', 'one');
    call('stt:save', false);
    expect((await piece()).result).toBe('off');
    expect(electron.fetch).not.toHaveBeenCalled();
  });

  it('sends nothing more once the call is deleted', async () => {
    await call('stt:begin', 'one');
    fs.rmSync(path.join(root, 'one'), { recursive: true });
    expect((await piece()).result).toBe('failed');
    expect(electron.fetch).not.toHaveBeenCalled();
  });

  it('does not start if it was switched off while the question was up', async () => {
    electron.answer = {
      get response() {
        call('stt:save', false);
        return 1;
      },
    };
    expect(await call('stt:begin', 'one')).toBe('off');
  });

  it('cuts off the piece being sent when the person stops', async () => {
    electron.fetch.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_yes, no) =>
          init.signal.addEventListener('abort', () => no(new Error('aborted'))),
        ),
    );
    await call('stt:begin', 'one');
    const sending = piece();
    call('stt:abort', 'one');
    expect((await sending).result).toBe('stopped');
  });
});
