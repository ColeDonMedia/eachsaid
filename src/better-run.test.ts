// Tests for saving the improved transcript and for watching its worker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasOriginal,
  restoreOriginal,
  saveBetterTranscript,
  watchWorker,
} from './better-run';
import { appendPin, readTranscript } from './transcript-store';

const dirs: string[] = [];
const call = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-run-'));
  dirs.push(dir);
  fs.writeFileSync(
    path.join(dir, 'transcript.jsonl'),
    '{"side":"others","text":"why do you want this","startSec":5,"endSec":8}\n',
  );
  appendPin(dir, { side: 'others', startSec: 5 });
  return dir;
};
afterEach(() =>
  dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })),
);
const better = [
  { side: 'others' as const, text: 'Why this?', startSec: 5.2, endSec: 7.9 },
];

describe('saving and restoring', () => {
  it('saves the new lines and keeps the pin on the matching one', () => {
    const dir = call();
    expect(hasOriginal(dir)).toBe(false);
    expect(saveBetterTranscript(dir, better)).toBe(true);
    expect(readTranscript(dir).lines).toEqual([{ ...better[0], pinned: true }]);
    expect(hasOriginal(dir)).toBe(true);
  });
  it('brings the original back, pin and all', () => {
    const dir = call();
    saveBetterTranscript(dir, better);
    expect(restoreOriginal(dir)).toBe(true);
    expect(readTranscript(dir).lines[0]).toMatchObject({
      text: 'why do you want this',
      pinned: true,
    });
  });
  it('has no original left to bring back once it is back', () => {
    const dir = call();
    saveBetterTranscript(dir, better);
    restoreOriginal(dir);
    expect(hasOriginal(dir)).toBe(false);
  });
  it('changes nothing with no new lines or no backup', () => {
    const dir = call();
    expect(saveBetterTranscript(dir, [])).toBe(false);
    expect(restoreOriginal(dir)).toBe(false);
    expect(readTranscript(dir).lines[0].text).toBe('why do you want this');
  });
});

describe('watchWorker', () => {
  const worker = () => Object.assign(new EventEmitter(), { kill: vi.fn() });
  const watch = (
    w: ReturnType<typeof worker>,
    recording = () => false,
    signal = new AbortController().signal,
    progress = vi.fn(),
  ) => watchWorker(w, { recording, signal, progress });

  it('passes on progress and returns the lines', async () => {
    const w = worker();
    const progress = vi.fn();
    const run = watch(w, undefined, undefined, progress);
    w.emit('message', { type: 'progress', done: 1, of: 3 });
    w.emit('message', { type: 'done', lines: better });
    expect(await run).toEqual({ result: 'ok', lines: better });
    expect(progress).toHaveBeenCalledWith(1, 3);
    expect(w.kill).toHaveBeenCalled();
  });
  it('reports a failure when the worker errs or dies', async () => {
    const a = worker();
    const run = watch(a);
    a.emit('message', { type: 'error', error: 'bad model' });
    expect(await run).toEqual({ result: 'failed' });
    const b = worker();
    const second = watch(b);
    b.emit('exit');
    expect(await second).toEqual({ result: 'failed' });
  });
  it('stops when cancelled or when a recording starts', async () => {
    const a = worker();
    const control = new AbortController();
    const run = watch(a, undefined, control.signal);
    control.abort();
    expect(await run).toEqual({ result: 'cancelled' });
    expect(a.kill).toHaveBeenCalled();
    const b = worker();
    const second = watch(b, () => true);
    b.emit('message', { type: 'progress', done: 1, of: 3 });
    expect(await second).toEqual({ result: 'recording' });
    expect(b.kill).toHaveBeenCalled();
  });
});
