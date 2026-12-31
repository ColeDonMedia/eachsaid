// Tests for the recording session rules: consent first, one recording at a
// time, and Stop (or quitting) always finishes and saves.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBookmarks } from './bookmarks';
import { readMeta } from './call-store';
import { RecordingSession } from './recording-session';

let base: string;
let session: RecordingSession;
const clock = { now: new Date('2026-12-19T10:00:00Z') };

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-session-'));
  session = new RecordingSession({
    callsRoot: path.join(base, 'calls'),
    settingsFile: path.join(base, 'settings.json'),
    now: () => clock.now,
  });
});
afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

describe('recording session', () => {
  it('refuses to start until the consent reminder was accepted', () => {
    expect(session.start()).toEqual({ ok: false, reason: 'consent-needed' });
    expect(session.active).toBe(false);
    expect(fs.existsSync(path.join(base, 'calls'))).toBe(false);
  });

  it('starts after consent and refuses a second start', () => {
    session.acknowledgeConsent();
    expect(session.start().ok).toBe(true);
    expect(session.active).toBe(true);
    expect(session.start()).toEqual({ ok: false, reason: 'already-recording' });
  });

  it('writes chunks while recording and ignores stray chunks when idle', () => {
    expect(session.chunk(new Uint8Array(4))).toBe(false);
    session.acknowledgeConsent();
    const started = session.start();
    if (!started.ok) throw new Error('should start');
    expect(session.chunk(new Uint8Array(4))).toBe(true);
    expect(fs.statSync(path.join(started.dir, 'audio.webm')).size).toBe(4);
  });

  it('stop finishes the call and frees the session for the next one', () => {
    session.acknowledgeConsent();
    const started = session.start();
    if (!started.ok) throw new Error('should start');
    session.chunk(new Uint8Array(6));
    clock.now = new Date('2026-12-19T10:01:00Z');
    const stopped = session.stop();
    expect(stopped.ok).toBe(true);
    expect(readMeta(started.dir).status).toBe('finished');
    expect(readMeta(started.dir).audioBytes).toBe(6);
    expect(session.active).toBe(false);
    expect(session.start().ok).toBe(true);
  });

  it('stop with nothing recording says so instead of failing', () => {
    expect(session.stop()).toEqual({ ok: false });
  });

  it('refuses to chunk anything that is not bytes', () => {
    session.acknowledgeConsent();
    session.start();
    expect(session.chunk('hello' as unknown as Uint8Array)).toBe(false);
  });

  describe('when the disk fails', () => {
    const failing = (code: string) => {
      const failures: string[] = [];
      const s = new RecordingSession({
        callsRoot: path.join(base, 'calls'),
        settingsFile: path.join(base, 'settings.json'),
        now: () => clock.now,
        append: () => {
          throw Object.assign(new Error('write failed'), { code });
        },
        onFailure: (reason) => failures.push(reason),
      });
      s.acknowledgeConsent();
      const started = s.start();
      if (!started.ok) throw new Error('should start');
      return { s, failures, dir: started.dir };
    };

    it('disk full: stops, keeps the call, records why, and says so once', () => {
      const { s, failures, dir } = failing('ENOSPC');
      expect(s.chunk(new Uint8Array(4))).toBe(false);
      expect(s.active).toBe(false);
      expect(failures).toEqual(['disk-full']);
      expect(readMeta(dir).status).toBe('finished');
      expect(readMeta(dir).stopReason).toBe('disk-full');
    });

    it('any other write error stops with a different reason', () => {
      const { s, failures, dir } = failing('EIO');
      s.chunk(new Uint8Array(4));
      expect(failures).toEqual(['write-failed']);
      expect(readMeta(dir).stopReason).toBe('write-failed');
    });

    it('a call stopped by the user has no stop reason', () => {
      session.acknowledgeConsent();
      const started = session.start();
      if (!started.ok) throw new Error('should start');
      session.stop();
      expect(readMeta(started.dir).stopReason).toBeUndefined();
    });
  });
});

describe('marking a moment', () => {
  it('saves how far into the call it was, only while recording', () => {
    expect(session.mark()).toBeNull();
    session.acknowledgeConsent();
    clock.now = new Date('2026-12-19T10:00:00Z');
    const started = session.start();
    if (!started.ok) throw new Error('should start');
    clock.now = new Date('2026-12-19T10:01:05Z');
    expect(session.mark()).toBe(65);
    session.stop();
    expect(readBookmarks(started.dir)).toEqual([65]);
  });
});

describe('when the notes cannot be written', () => {
  it('Stop still ends the recording and says the notes failed', () => {
    session.acknowledgeConsent();
    const started = session.start();
    if (!started.ok) throw new Error('should start');
    session.chunk(new Uint8Array(4));
    // Writing the side file fails while a folder sits in its place.
    fs.mkdirSync(path.join(started.dir, 'meta.json.tmp'));
    expect(session.stop()).toEqual({ ok: false, reason: 'notes-not-written' });
    expect(session.active).toBe(false);
    expect(fs.statSync(path.join(started.dir, 'audio.webm')).size).toBe(4);
  });

  it('a start that fails leaves no half-made call folder', () => {
    session.acknowledgeConsent();
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('disk says no');
    });
    expect(() => session.start()).toThrow('disk says no');
    rename.mockRestore();
    expect(fs.readdirSync(path.join(base, 'calls'))).toEqual([]);
  });
});
