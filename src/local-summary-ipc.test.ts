// Tests that the summary engine's words arrive whole, even when a letter with
// an accent is split between two chunks.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';

const child = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('node:child_process', () => ({ spawn: () => child.current }));
vi.mock('electron', () => ({ app: {}, ipcMain: {} }));
vi.mock('./model-path', () => ({ bundledEngine: () => 'engine' }));

import { engineFor } from './local-summary-ipc';

describe('the summary engine', () => {
  it('keeps an accented letter split across two chunks', async () => {
    const run = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      pid: undefined,
    });
    child.current = run;
    const { done } = engineFor('model')('prompt.txt');
    const bytes = Buffer.from('caf\u00e9');
    run.stdout.write(bytes.subarray(0, 4));
    run.stdout.write(bytes.subarray(4));
    setImmediate(() => run.emit('close', 0));
    await expect(done).resolves.toBe('caf\u00e9');
  });
});
