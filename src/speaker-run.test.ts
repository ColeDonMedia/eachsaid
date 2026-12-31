// Tests for labelling a saved call: the working audio file's life, the result
// that gets saved, and what happens when the engine or the models fail.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { labelCall, MAX_CALL_SECONDS, WORK_FILE } from './speaker-run';
import { readSpeakers, renameSpeaker } from './speaker-store';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-run-'));
  fs.writeFileSync(
    path.join(dir, 'transcript.jsonl'),
    [
      { side: 'others', text: 'Hello', startSec: 0, endSec: 3 },
      { side: 'others', text: 'Welcome', startSec: 5, endSec: 8 },
    ]
      .map((l) => JSON.stringify(l))
      .join('\n') + '\n',
  );
  fs.writeFileSync(path.join(dir, WORK_FILE), Buffer.alloc(32000));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const segments = [
  { start: 0, end: 4, speaker: 5 },
  { start: 4.5, end: 9, speaker: 8 },
];

describe('labelCall', () => {
  it('saves the labels the engine found and removes the working audio', async () => {
    const result = await labelCall(dir, async (file) => {
      expect(file).toBe(path.join(dir, WORK_FILE));
      return segments;
    });
    expect(result).toEqual({ status: 'done', speakers: 2 });
    expect(readSpeakers(dir)?.labels).toEqual({ '0': 1, '5': 2 });
    expect(fs.existsSync(path.join(dir, WORK_FILE))).toBe(false);
  });

  it('starts the names fresh on a second run, since the numbering may change', async () => {
    await labelCall(dir, async () => segments);
    renameSpeaker(dir, 1, 'Dana');
    fs.writeFileSync(path.join(dir, WORK_FILE), Buffer.alloc(32000));
    await labelCall(dir, async () => segments);
    expect(readSpeakers(dir)?.names).toEqual({});
  });

  it('fails softly, leaves no working audio and saves nothing', async () => {
    const result = await labelCall(dir, async () => {
      throw new Error('engine crashed');
    });
    expect(result).toEqual({ status: 'failed', speakers: 0 });
    expect(readSpeakers(dir)).toBeNull();
    expect(fs.existsSync(path.join(dir, WORK_FILE))).toBe(false);
  });

  it('says so when the engine finds no voices, and saves nothing', async () => {
    const result = await labelCall(dir, async () => []);
    expect(result).toEqual({ status: 'no-speech', speakers: 0 });
    expect(readSpeakers(dir)).toBeNull();
  });

  it('says so when the call has no lines from the other side', async () => {
    fs.writeFileSync(
      path.join(dir, 'transcript.jsonl'),
      JSON.stringify({ side: 'you', text: 'Hi', startSec: 0, endSec: 2 }) +
        '\n',
    );
    const result = await labelCall(dir, async () => segments);
    expect(result).toEqual({ status: 'no-speech', speakers: 0 });
  });

  it('saves nothing when the transcript was replaced during the run', async () => {
    const result = await labelCall(dir, async () => {
      fs.writeFileSync(
        path.join(dir, 'transcript.jsonl'),
        JSON.stringify({
          side: 'others',
          text: 'Better words',
          startSec: 1,
          endSec: 9,
        }) + '\n',
      );
      return segments;
    });
    expect(result).toEqual({ status: 'failed', speakers: 0 });
    expect(readSpeakers(dir)).toBeNull();
  });

  it('limits the call length to one hour of audio', () => {
    expect(MAX_CALL_SECONDS).toBe(3600);
  });
});
