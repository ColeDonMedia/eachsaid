// Tests for the calls library: a paged list of past calls (newest first) and
// word search across their saved transcripts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendChunk, createCall, finishCall } from './call-store';
import {
  callDir,
  callLength,
  deleteCall,
  deleteOldCalls,
  listCalls,
  searchCalls,
} from './call-library';
import { appendFinal } from './transcript-store';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-lib-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function makeCall(start: string, minutes: number, bytes: number) {
  const call = createCall(root, new Date(start));
  appendChunk(call, new Uint8Array(bytes));
  finishCall(call, new Date(new Date(start).getTime() + minutes * 60_000));
  return call;
}

const say = (dir: string, text: string, startSec = 1) =>
  appendFinal(dir, {
    type: 'final',
    side: 'others',
    text,
    startSec,
    endSec: startSec + 2,
  });

describe('listCalls', () => {
  it('lists newest first with date, length and size', () => {
    makeCall('2026-12-01T10:00:00Z', 5, 100);
    makeCall('2026-12-03T10:00:00Z', 30, 2000);
    const { calls, total } = listCalls(root, { offset: 0, limit: 10 });
    expect(total).toBe(2);
    expect(calls[0].startedAt).toBe('2026-12-03T10:00:00.000Z');
    expect(calls[0].durationSec).toBe(1800);
    expect(calls[0].audioBytes).toBe(2000);
  });

  it('pages: a second page continues where the first stopped', () => {
    for (let d = 1; d <= 5; d++) makeCall(`2026-12-0${d}T10:00:00Z`, 1, 10);
    const first = listCalls(root, { offset: 0, limit: 2 });
    const second = listCalls(root, { offset: 2, limit: 2 });
    expect(first.calls).toHaveLength(2);
    expect(second.calls[0].startedAt).toBe('2026-12-03T10:00:00.000Z');
    expect(first.total).toBe(5);
  });

  it('shows an unknown length as null, never a guess', () => {
    createCall(root, new Date('2026-12-01T10:00:00Z')); // never finished
    const { calls } = listCalls(root, { offset: 0, limit: 10 });
    expect(calls[0].durationSec).toBeNull();
    expect(calls[0].status).toBe('recording');
  });

  it('keeps a call with a damaged notes file in the list, marked as a problem', () => {
    const call = makeCall('2026-12-01T10:00:00Z', 1, 10);
    fs.writeFileSync(call.metaPath, '{broken');
    const { calls } = listCalls(root, { offset: 0, limit: 10 });
    expect(calls).toHaveLength(1);
    expect(calls[0].problem).toMatch(/notes file/i);
  });

  it('says the audio is missing when the audio file is gone', () => {
    const call = makeCall('2026-12-01T10:00:00Z', 1, 10);
    fs.rmSync(call.audioPath);
    const { calls } = listCalls(root, { offset: 0, limit: 10 });
    expect(calls[0].problem).toMatch(/audio file/i);
  });

  it('ignores folders that are not calls, and a missing root', () => {
    fs.mkdirSync(path.join(root, 'random-folder'));
    expect(listCalls(root, { offset: 0, limit: 10 }).total).toBe(0);
    expect(
      listCalls(path.join(root, 'nope'), { offset: 0, limit: 10 }).total,
    ).toBe(0);
  });
});

describe('callDir', () => {
  it('gives the folder of a listed call', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    expect(callDir(root, path.basename(a.dir))).toBe(a.dir);
  });

  it('refuses names that could reach outside the calls folder', () => {
    makeCall('2026-12-01T10:00:00Z', 1, 10);
    for (const bad of ['..', '../x', '..\\x', 'a/b', root, '', 'C:\\Windows']) {
      expect(callDir(root, bad)).toBeNull();
    }
  });

  it('refuses a name that is not a call', () => {
    fs.mkdirSync(path.join(root, 'random-folder'));
    expect(callDir(root, 'random-folder')).toBeNull();
  });
});

describe('deleteCall', () => {
  it('removes the call folder with its audio and transcript, and only that call', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    const b = makeCall('2026-12-02T10:00:00Z', 1, 10);
    say(a.dir, 'SECRET WORDS');
    expect(deleteCall(root, path.basename(a.dir), null)).toBe('deleted');
    expect(fs.existsSync(a.dir)).toBe(false);
    expect(fs.existsSync(b.dir)).toBe(true);
    expect(searchCalls(root, 'secret')).toEqual([]);
    expect(listCalls(root, { offset: 0, limit: 10 }).total).toBe(1);
  });

  it('refuses a call that is being recorded right now', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    expect(deleteCall(root, path.basename(a.dir), a.dir)).toBe('recording');
    expect(fs.existsSync(a.dir)).toBe(true);
  });

  it('refuses anything that is not a listed call, leaving other folders alone', () => {
    makeCall('2026-12-01T10:00:00Z', 1, 10);
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-outside-'));
    for (const bad of ['..', '../x', outside, 'nope', '']) {
      expect(deleteCall(root, bad, null)).toBe('not-found');
    }
    expect(fs.existsSync(outside)).toBe(true);
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe('searchCalls', () => {
  it('finds a word across calls, ignoring case, and says which call and when', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    const b = makeCall('2026-12-02T10:00:00Z', 1, 10);
    say(a.dir, 'THE BUDGET IS TEN THOUSAND', 5);
    say(b.dir, 'LET US TALK ABOUT THE DEADLINE');
    const hits = searchCalls(root, 'budget');
    expect(hits).toHaveLength(1);
    expect(hits[0].callId).toBe(path.basename(a.dir));
    expect(hits[0].line.startSec).toBe(5);
  });

  it('returns nothing for an empty or blank search', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    say(a.dir, 'ANYTHING');
    expect(searchCalls(root, '   ')).toEqual([]);
  });

  it('treats the search as plain text, never a pattern', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    say(a.dir, 'COST IS (TEN) DOLLARS');
    expect(searchCalls(root, '.*')).toEqual([]);
    expect(searchCalls(root, '(ten)')).toHaveLength(1);
  });

  it('stops at a limit so a common word cannot flood the screen', () => {
    const a = makeCall('2026-12-01T10:00:00Z', 1, 10);
    for (let i = 0; i < 30; i++) say(a.dir, 'THE WORD AGAIN', i * 3);
    expect(searchCalls(root, 'word', 10)).toHaveLength(10);
  });
});

describe('deleteOldCalls', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  it('deletes only finished calls older than the limit', () => {
    makeCall('2026-10-01T10:00:00Z', 5, 10); // 80 days old
    makeCall('2026-12-10T10:00:00Z', 5, 10); // 10 days old
    const removed = deleteOldCalls(root, 30, now, null);
    expect(removed).toBe(1);
    const left = listCalls(root, { offset: 0, limit: 10 });
    expect(left.total).toBe(1);
    expect(left.calls[0].startedAt).toContain('2026-12-10');
  });
  it('never deletes the call being recorded or a call with unreadable notes', () => {
    const live = createCall(root, new Date('2026-10-02T10:00:00Z'));
    const broken = makeCall('2026-10-03T10:00:00Z', 5, 10);
    fs.writeFileSync(path.join(broken.dir, 'meta.json'), '{ not json');
    expect(deleteOldCalls(root, 30, now, live.dir)).toBe(0);
    expect(fs.readdirSync(root)).toHaveLength(2);
  });
  it('does nothing for a missing or silly limit, and leaves unrelated folders alone', () => {
    makeCall('2026-10-01T10:00:00Z', 5, 10);
    fs.mkdirSync(path.join(root, 'my-holiday-photos'));
    expect(deleteOldCalls(root, 0, now, null)).toBe(0);
    expect(deleteOldCalls(root, Number.NaN, now, null)).toBe(0);
    expect(deleteOldCalls(root, 30, now, null)).toBe(1);
    expect(fs.existsSync(path.join(root, 'my-holiday-photos'))).toBe(true);
  });
});

describe('deleteOldCalls and folders the app did not name', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const old = JSON.stringify({
    status: 'finished',
    startedAt: '2026-10-01T10:00:00.000Z',
  });
  it('keeps a folder whose name is not the start time in its notes', () => {
    for (const name of ['holiday-photos', '2026-09-09T09-00-00-000Z']) {
      fs.mkdirSync(path.join(root, name));
      fs.writeFileSync(path.join(root, name, 'meta.json'), old);
    }
    expect(deleteOldCalls(root, 30, now, null)).toBe(0);
    expect(fs.readdirSync(root)).toHaveLength(2);
  });
  it('keeps a folder named for a date that is not a full start time', () => {
    fs.mkdirSync(path.join(root, '2026-10-01'));
    fs.writeFileSync(
      path.join(root, '2026-10-01', 'meta.json'),
      JSON.stringify({ status: 'finished', startedAt: '2026-10-01' }),
    );
    expect(deleteOldCalls(root, 30, now, null)).toBe(0);
  });
  it('still deletes the second call started in the same moment', () => {
    makeCall('2026-10-01T10:00:00Z', 5, 10);
    makeCall('2026-10-01T10:00:00Z', 5, 10);
    expect(deleteOldCalls(root, 30, now, null)).toBe(2);
  });
});

describe('deleteOldCalls dry run', () => {
  it('counts what would be deleted without deleting', () => {
    makeCall('2026-10-01T10:00:00Z', 5, 10);
    makeCall('2026-12-10T10:00:00Z', 5, 10);
    const now = new Date('2026-12-20T12:00:00Z');
    expect(deleteOldCalls(root, 30, now, null, true)).toBe(1);
    expect(listCalls(root, { offset: 0, limit: 10 }).total).toBe(2);
  });
});

describe('callLength', () => {
  it('is the seconds from start to end, or null when that is not known', () => {
    makeCall('2026-12-01T10:00:00.000Z', 90, 4);
    const [id] = fs.readdirSync(root);
    expect(callLength(path.join(root, id))).toBe(5400);
    expect(callLength(path.join(root, 'no-such-call'))).toBeNull();
  });
});
