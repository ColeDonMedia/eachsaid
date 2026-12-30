// Tests for speaker labels: which voice said each line of the other side, the
// names shown for them, and what a saved speakers file may contain.
import { describe, expect, it } from 'vitest';
import {
  applySpeakers,
  buildSpeakerFile,
  voiceNumbers,
  cleanName,
  displayName,
  parseSpeakerFile,
} from './speaker-labels';
import type { CaptionLine } from './caption-board';

const line = (
  startSec: number,
  endSec: number,
  side: 'you' | 'others' = 'others',
  text = 'hello',
): CaptionLine => ({ side, text, startSec, endSec });

describe('buildSpeakerFile', () => {
  it('gives each line of the other side the voice that overlaps it most', () => {
    const lines = [line(0, 4), line(5, 9)];
    const file = buildSpeakerFile(lines, [
      { start: 0, end: 4.5, speaker: 7 },
      { start: 4.5, end: 9.5, speaker: 3 },
    ]);
    expect(file.labels).toEqual({ '0': 1, '5': 2 });
  });

  it('numbers voices in the order they first speak, not by the engine id', () => {
    const lines = [line(0, 3), line(4, 7), line(8, 11)];
    const file = buildSpeakerFile(lines, [
      { start: 0, end: 3, speaker: 9 },
      { start: 4, end: 7, speaker: 2 },
      { start: 8, end: 11, speaker: 9 },
    ]);
    expect(file.labels).toEqual({ '0': 1, '4': 2, '8': 1 });
  });

  it('never labels the user, and leaves a line with no voice near it unlabelled', () => {
    const lines = [line(0, 3, 'you'), line(20, 23)];
    const file = buildSpeakerFile(lines, [{ start: 0, end: 3, speaker: 0 }]);
    expect(file.labels).toEqual({});
  });

  it('uses a voice that ends just before a line when nothing overlaps it', () => {
    const file = buildSpeakerFile(
      [line(10, 12)],
      [{ start: 8, end: 9.6, speaker: 4 }],
    );
    expect(file.labels).toEqual({ '10': 1 });
  });

  it('starts with no custom names', () => {
    expect(buildSpeakerFile([], []).names).toEqual({});
  });
});

describe('displayName', () => {
  it('says "Speaker N" until the person types a name', () => {
    expect(displayName(2, {})).toBe('Speaker 2');
    expect(displayName(2, { '2': 'Dana' })).toBe('Dana');
    expect(displayName(2, { '2': '   ' })).toBe('Speaker 2');
  });
});

describe('cleanName', () => {
  it('trims, joins spaces and cuts a name at 40 characters', () => {
    expect(cleanName('  Dana   Reyes ')).toBe('Dana Reyes');
    expect(cleanName('x'.repeat(60))).toHaveLength(40);
  });

  it('drops control characters and line breaks', () => {
    expect(cleanName('Da\u0000na\nR')).toBe('Dana R');
  });
});

describe('applySpeakers', () => {
  const file = {
    version: 1 as const,
    labels: { '5': 2, '0': 1 },
    names: { '2': 'Dana' },
  };

  it('puts the speaker name on the matching lines of the other side', () => {
    const out = applySpeakers(
      [line(0, 3), line(5, 8), line(5, 8, 'you')],
      file,
    );
    expect(out.map((l) => l.speaker)).toEqual(['Speaker 1', 'Dana', undefined]);
  });

  it('changes nothing when there is no file', () => {
    const lines = [line(0, 3)];
    expect(applySpeakers(lines, null)).toEqual(lines);
  });
});

describe('parseSpeakerFile', () => {
  it('reads what buildSpeakerFile wrote', () => {
    const file = buildSpeakerFile(
      [line(0, 3)],
      [{ start: 0, end: 3, speaker: 0 }],
    );
    expect(parseSpeakerFile(JSON.stringify(file))).toEqual(file);
  });

  it('refuses damaged or foreign content instead of guessing', () => {
    expect(parseSpeakerFile('not json')).toBeNull();
    expect(parseSpeakerFile('{"version":2}')).toBeNull();
    expect(
      parseSpeakerFile('{"version":1,"labels":{"0":"a"},"names":{}}'),
    ).toBeNull();
    expect(
      parseSpeakerFile('{"version":1,"labels":{},"names":{"1":5}}'),
    ).toBeNull();
  });
});

describe('voiceNumbers', () => {
  it('matches the engine voices to the Speaker numbers on screen', () => {
    const lines = [
      { side: 'others' as const, text: 'Hi', startSec: 0, endSec: 3 },
      { side: 'others' as const, text: 'Yes', startSec: 5, endSec: 8 },
    ];
    const numbers = voiceNumbers(lines, [
      { start: 0, end: 4, speaker: 7 },
      { start: 4.5, end: 9, speaker: 2 },
    ]);
    expect([...numbers]).toEqual([
      [7, 1],
      [2, 2],
    ]);
  });
});
