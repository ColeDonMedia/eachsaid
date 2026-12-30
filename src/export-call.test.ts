// Tests for exporting a call's transcript as .srt (subtitles) and .txt, and for
// the cleaned file names the export suggests.
import { describe, expect, it } from 'vitest';
import {
  exportFileName,
  srtTime,
  toMarkdown,
  toSrt,
  toTxt,
  toVtt,
} from './export-call';

const line = (
  side: 'you' | 'others',
  text: string,
  startSec: number,
  endSec: number,
) => ({ side, text, startSec, endSec });

describe('srtTime', () => {
  it('writes hours:minutes:seconds,milliseconds', () => {
    expect(srtTime(0)).toBe('00:00:00,000');
    expect(srtTime(3.5)).toBe('00:00:03,500');
    expect(srtTime(3725.042)).toBe('01:02:05,042');
  });
  it('never goes negative or non-numeric', () => {
    expect(srtTime(-4)).toBe('00:00:00,000');
    expect(srtTime(Number.NaN)).toBe('00:00:00,000');
  });
  it('does not round up to 1000 milliseconds', () => {
    expect(srtTime(1.9996)).toBe('00:00:02,000');
  });
});

describe('toSrt', () => {
  it('numbers each cue from 1 with a time range, the speaker and a blank line between', () => {
    const srt = toSrt([
      line('others', 'WHAT IS YOUR BUDGET', 1, 3),
      line('you', 'ABOUT TEN THOUSAND', 4, 6.5),
    ]);
    expect(srt).toBe(
      '1\n00:00:01,000 --> 00:00:03,000\nOthers: WHAT IS YOUR BUDGET\n\n' +
        '2\n00:00:04,000 --> 00:00:06,500\nYou: ABOUT TEN THOUSAND\n',
    );
  });
  it('gives a cue whose end is not after its start a short visible length', () => {
    const srt = toSrt([line('you', 'HI', 5, 5)]);
    expect(srt).toContain('00:00:05,000 --> 00:00:06,000');
  });
  it('keeps cues in time order', () => {
    const srt = toSrt([
      line('you', 'SECOND', 9, 10),
      line('you', 'FIRST', 2, 3),
    ]);
    expect(srt.indexOf('FIRST')).toBeLessThan(srt.indexOf('SECOND'));
  });
  it('cannot break a cue with a blank line inside the text', () => {
    const srt = toSrt([line('you', 'ONE\n\nTWO', 1, 2)]);
    expect(srt).toContain('You: ONE TWO');
    expect(srt.split('\n\n')).toHaveLength(1);
  });
  it('is empty for no lines', () => {
    expect(toSrt([])).toBe('');
  });
});

describe('toTxt', () => {
  it('writes one line per caption with the time and speaker', () => {
    expect(
      toTxt([line('others', 'HELLO', 1, 2), line('you', 'HI THERE', 65, 66)]),
    ).toBe('[00:01] Others: HELLO\n[01:05] You: HI THERE\n');
  });
});

describe('exportFileName', () => {
  it('turns the call start into a safe file name', () => {
    expect(exportFileName('2026-12-19T20:04:53.928Z', 'srt')).toBe(
      'Call 2026-12-19 20-04-53.srt',
    );
  });
  it('uses a plain fallback when the start is unknown or not a date', () => {
    expect(exportFileName(null, 'txt')).toBe('Call transcript.txt');
    expect(exportFileName('../../evil', 'txt')).toBe('Call transcript.txt');
  });
});

describe('toVtt', () => {
  const lines = [
    { side: 'others' as const, text: 'Hello there', startSec: 1, endSec: 2.5 },
    { side: 'you' as const, text: 'Hi', startSec: 3, endSec: 3 },
  ];
  it('starts with WEBVTT and uses dots in the times', () => {
    const out = toVtt(lines);
    expect(out.startsWith('WEBVTT\n\n')).toBe(true);
    expect(out).toContain('00:00:01.000 --> 00:00:02.500\nOthers: Hello there');
    expect(out).toContain('00:00:03.000 --> 00:00:04.000\nYou: Hi');
  });
});

describe('toMarkdown', () => {
  it('lists each line with its time and speaker, marking pinned questions', () => {
    const out = toMarkdown(
      [
        {
          side: 'others',
          text: 'When is it due?',
          startSec: 65,
          endSec: 67,
          pinned: true,
        },
        { side: 'you', text: 'Friday', startSec: 70, endSec: 71 },
      ],
      'Call 2026-12-19',
    );
    expect(out).toBe(
      '# Call 2026-12-19\n\n- **[01:05] Others:** When is it due? *(pinned question)*\n- **[01:10] You:** Friday\n',
    );
  });
});

describe('exportFileName extensions', () => {
  it('accepts vtt and md', () => {
    expect(exportFileName('2026-12-19T20:04:53.928Z', 'vtt')).toBe(
      'Call 2026-12-19 20-04-53.vtt',
    );
    expect(exportFileName(null, 'md')).toBe('Call transcript.md');
  });
});

describe('speaker names in exports', () => {
  const spoken = [
    { ...line('others', 'WHAT IS YOUR BUDGET', 1, 3), speaker: 'Dana' },
    line('you', 'ABOUT TEN THOUSAND', 4, 6.5),
    line('others', 'NO NAME LABELLED', 7, 9),
  ];

  it('prints the speaker name instead of "Others" in every format', () => {
    for (const out of [
      toSrt(spoken),
      toVtt(spoken),
      toTxt(spoken),
      toMarkdown(spoken, 'Call'),
    ]) {
      expect(out).toContain('Dana');
      expect(out).toContain('You');
    }
    expect(toTxt(spoken)).toContain('[00:01] Dana: WHAT IS YOUR BUDGET');
  });

  it('still says "Others" for a line with no speaker label', () => {
    expect(toTxt(spoken)).toContain('Others: NO NAME LABELLED');
  });
});

describe('marked moments in exports', () => {
  const said = [{ side: 'you' as const, text: 'hi', startSec: 0, endSec: 1 }];

  it('lists them after the transcript, oldest first', () => {
    expect(toTxt(said, [65, 5])).toContain(
      'Marked moments\n[00:05]\n[01:05]\n',
    );
    expect(toMarkdown(said, 'Call', [65])).toContain(
      '## Marked moments\n\n- [01:05]\n',
    );
  });

  it('adds nothing when no moment was marked', () => {
    expect(toTxt(said, [])).toBe(toTxt(said));
    expect(toMarkdown(said, 'Call', [])).toBe(toMarkdown(said, 'Call'));
  });
});
