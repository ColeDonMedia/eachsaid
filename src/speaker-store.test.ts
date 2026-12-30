// Tests for speakers.json in a call's folder: saving, reading, renaming,
// clearing, and reading a call with its speaker names applied.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearSpeakers,
  readSpeakers,
  readSpokenTranscript,
  renameSpeaker,
  writeSpeakers,
} from './speaker-store';
import type { SpeakerFile } from './speaker-labels';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-speakers-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const file: SpeakerFile = {
  version: 1,
  labels: { '0': 1, '5': 2 },
  names: {},
};

describe('speakers.json', () => {
  it('is saved and read back', () => {
    writeSpeakers(dir, file);
    expect(readSpeakers(dir)).toEqual(file);
  });

  it('reads as nothing when missing or damaged', () => {
    expect(readSpeakers(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, 'speakers.json'), '{oops');
    expect(readSpeakers(dir)).toBeNull();
  });

  it('leaves no half-written file behind', () => {
    writeSpeakers(dir, file);
    expect(fs.readdirSync(dir)).toEqual(['speakers.json']);
  });
});

describe('renameSpeaker', () => {
  it('saves a cleaned name for a speaker in the file', () => {
    writeSpeakers(dir, file);
    expect(renameSpeaker(dir, 2, '  Dana   Reyes ')).toBe('saved');
    expect(readSpeakers(dir)?.names).toEqual({ '2': 'Dana Reyes' });
  });

  it('an empty name goes back to "Speaker N"', () => {
    writeSpeakers(dir, { ...file, names: { '2': 'Dana' } });
    expect(renameSpeaker(dir, 2, '   ')).toBe('saved');
    expect(readSpeakers(dir)?.names).toEqual({});
  });

  it('refuses a speaker that is not in the call, and a call with no file', () => {
    expect(renameSpeaker(dir, 1, 'Dana')).toBe('no-labels');
    writeSpeakers(dir, file);
    expect(renameSpeaker(dir, 9, 'Dana')).toBe('unknown-speaker');
    expect(renameSpeaker(dir, 1.5, 'Dana')).toBe('unknown-speaker');
  });
});

describe('clearSpeakers', () => {
  it('removes the file and is safe to repeat', () => {
    writeSpeakers(dir, file);
    expect(clearSpeakers(dir)).toBe(true);
    expect(readSpeakers(dir)).toBeNull();
    expect(clearSpeakers(dir)).toBe(true);
  });
});

describe('readSpokenTranscript', () => {
  const write = (lines: object[]) =>
    fs.writeFileSync(
      path.join(dir, 'transcript.jsonl'),
      lines.map((l) => JSON.stringify(l)).join('\n') + '\n',
    );

  it('puts speaker names on the other side and lists the speakers', () => {
    write([
      { side: 'others', text: 'Hello', startSec: 0, endSec: 3 },
      { side: 'you', text: 'Hi', startSec: 3, endSec: 4 },
      { side: 'others', text: 'Welcome', startSec: 5, endSec: 8 },
    ]);
    writeSpeakers(dir, { ...file, names: { '2': 'Dana' } });
    const out = readSpokenTranscript(dir);
    expect(out.lines.map((l) => l.speaker)).toEqual([
      'Speaker 1',
      undefined,
      'Dana',
    ]);
    expect(out.speakers).toEqual([
      { number: 1, name: '', label: 'Speaker 1' },
      { number: 2, name: 'Dana', label: 'Dana' },
    ]);
  });

  it('is the plain transcript when no speakers were labelled', () => {
    write([{ side: 'others', text: 'Hello', startSec: 0, endSec: 3 }]);
    const out = readSpokenTranscript(dir);
    expect(out.lines[0].speaker).toBeUndefined();
    expect(out.speakers).toEqual([]);
  });
});
