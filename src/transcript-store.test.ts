// Tests for the saved transcript: one line of text per finished caption,
// written as it happens, read back without echoes and without crashing on damage.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appendFinal,
  appendPin,
  appendRevision,
  readTranscript,
} from './transcript-store';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tr-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const final = (side: 'you' | 'others', text: string, startSec: number) => ({
  type: 'final' as const,
  side,
  text,
  startSec,
  endSec: startSec + 2,
});

describe('transcript store', () => {
  it('saves each finished line straight away and reads them back in time order', () => {
    appendFinal(dir, final('others', 'WHAT IS THE BUDGET', 4));
    appendFinal(dir, final('you', 'ABOUT TEN THOUSAND', 1));
    const { lines } = readTranscript(dir);
    expect(lines.map((l) => l.text)).toEqual([
      'ABOUT TEN THOUSAND',
      'WHAT IS THE BUDGET',
    ]);
    expect(lines[0].side).toBe('you');
  });

  it('ignores partial (unfinished) captions', () => {
    appendFinal(dir, { ...final('you', 'HALF A SENT', 1), type: 'partial' });
    expect(readTranscript(dir).lines).toEqual([]);
  });

  it('drops a You line that is only the speakers coming back, as the live view does', () => {
    appendFinal(dir, final('others', 'PLEASE SEND THE REPORT BY FRIDAY', 10));
    appendFinal(dir, final('you', 'PLEASE SEND THE REPORT BY FRIDAY', 10));
    expect(readTranscript(dir).lines).toHaveLength(1);
  });

  it('a call with no transcript file reads as empty, not an error', () => {
    expect(readTranscript(dir)).toEqual({ lines: [], damaged: 0 });
  });

  it('skips damaged lines, counts them and keeps the rest', () => {
    appendFinal(dir, final('others', 'GOOD LINE ONE', 1));
    fs.appendFileSync(path.join(dir, 'transcript.jsonl'), '{not json\n');
    fs.appendFileSync(path.join(dir, 'transcript.jsonl'), '{"text":5}\n');
    appendFinal(dir, final('others', 'GOOD LINE TWO', 9));
    const result = readTranscript(dir);
    expect(result.lines.map((l) => l.text)).toEqual([
      'GOOD LINE ONE',
      'GOOD LINE TWO',
    ]);
    expect(result.damaged).toBe(2);
  });

  it('marks a pinned line as pinned when the transcript is read back, and keeps every line', () => {
    appendFinal(dir, final('others', 'WHAT IS THE BUDGET', 4));
    appendFinal(dir, final('you', 'ABOUT TEN THOUSAND', 8));
    appendPin(dir, { side: 'others', startSec: 4 });
    const { lines, damaged } = readTranscript(dir);
    expect(damaged).toBe(0);
    expect(lines.map((l) => [l.text, l.pinned === true])).toEqual([
      ['WHAT IS THE BUDGET', true],
      ['ABOUT TEN THOUSAND', false],
    ]);
  });

  it('ignores a pin for a line that is not in the transcript', () => {
    appendFinal(dir, final('others', 'HELLO THERE', 1));
    appendPin(dir, { side: 'you', startSec: 99 });
    const { lines, damaged } = readTranscript(dir);
    expect(damaged).toBe(0);
    expect(lines.every((l) => !l.pinned)).toBe(true);
  });
});

describe('corrected lines', () => {
  it('reads the corrected words and keeps the pin', () => {
    appendFinal(dir, final('others', 'wear is it', 4));
    appendPin(dir, { side: 'others', startSec: 4 });
    appendRevision(dir, {
      ...final('others', 'Where is it?', 4),
      type: 'revised',
    });
    const { lines, damaged } = readTranscript(dir);
    expect(damaged).toBe(0);
    expect(lines).toEqual([
      {
        side: 'others',
        text: 'Where is it?',
        startSec: 4,
        endSec: 6,
        pinned: true,
      },
    ]);
  });
});
