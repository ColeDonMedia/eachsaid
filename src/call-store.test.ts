// Tests for the call store: crash-safe audio files, finishing, and repair.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appendChunk,
  createCall,
  finishCall,
  readMeta,
  recoverCalls,
} from './call-store';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-store-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('call store', () => {
  it('creates a call folder marked as recording, with an empty audio file', () => {
    const call = createCall(root, new Date('2026-12-19T10:00:00Z'));
    const meta = readMeta(call.dir);
    expect(meta.status).toBe('recording');
    expect(meta.startedAt).toBe('2026-12-19T10:00:00.000Z');
    expect(meta.endedAt).toBeNull();
    expect(fs.existsSync(call.audioPath)).toBe(true);
  });

  it('writes every chunk to disk straight away', () => {
    const call = createCall(root, new Date());
    appendChunk(call, new Uint8Array([1, 2, 3]));
    expect(fs.statSync(call.audioPath).size).toBe(3);
    appendChunk(call, new Uint8Array([4, 5]));
    expect(fs.statSync(call.audioPath).size).toBe(5);
  });

  it('finishing records the end time and the real file size', () => {
    const call = createCall(root, new Date('2026-12-19T10:00:00Z'));
    appendChunk(call, new Uint8Array(10));
    finishCall(call, new Date('2026-12-19T10:05:00Z'));
    const meta = readMeta(call.dir);
    expect(meta.status).toBe('finished');
    expect(meta.endedAt).toBe('2026-12-19T10:05:00.000Z');
    expect(meta.audioBytes).toBe(10);
  });

  it('repairs a call that was killed mid-way: kept, marked recovered, size and end time from the file', () => {
    const call = createCall(root, new Date('2026-12-19T10:00:00Z'));
    appendChunk(call, new Uint8Array(7));
    const when = new Date('2026-12-19T10:02:00Z');
    fs.utimesSync(call.audioPath, when, when);
    const repaired = recoverCalls(root);
    expect(repaired).toHaveLength(1);
    const meta = readMeta(call.dir);
    expect(meta.status).toBe('recovered');
    expect(meta.audioBytes).toBe(7);
    expect(meta.endedAt).toBe('2026-12-19T10:02:00.000Z');
  });

  it('leaves finished calls alone and repairs only once', () => {
    const done = createCall(root, new Date());
    finishCall(done, new Date());
    expect(recoverCalls(root)).toHaveLength(0);
    const killed = createCall(root, new Date());
    expect(recoverCalls(root)).toHaveLength(1);
    expect(recoverCalls(root)).toHaveLength(0);
    expect(readMeta(killed.dir).status).toBe('recovered');
  });

  it('skips a folder with damaged notes instead of failing the whole start', () => {
    const call = createCall(root, new Date());
    fs.writeFileSync(path.join(call.dir, 'meta.json'), '{not json');
    expect(() => recoverCalls(root)).not.toThrow();
  });

  it('gives two calls started in the same second different folders', () => {
    const when = new Date('2026-12-19T10:00:00Z');
    expect(createCall(root, when).dir).not.toBe(createCall(root, when).dir);
  });
});

describe('a calls folder that cannot be read', () => {
  it('never stops the app from starting', () => {
    const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'es-')), 'f');
    fs.writeFileSync(root, 'not a folder');
    expect(recoverCalls(root)).toEqual([]);
  });
});
