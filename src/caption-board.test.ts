// Tests for the caption board: merges "You" and "Others" captions in time order,
// hides a "You" line that is only the other side's voice coming back through the speakers.
import { describe, expect, it } from 'vitest';
import { CaptionBoard, isEcho } from './caption-board';

const line = (text: string, startSec: number, endSec: number) => ({
  text,
  startSec,
  endSec,
});

describe('isEcho', () => {
  const others = [
    line('so tell me about your last project at the bank', 10, 14),
  ];

  it('flags a You line that repeats the others words close in time', () => {
    expect(
      isEcho(
        line('tell me about your last project at the bank', 11, 15),
        others,
      ),
    ).toBe(true);
  });

  it('survives small recognition differences', () => {
    expect(
      isEcho(line('tell me about your last projects at bank', 11, 15), others),
    ).toBe(true);
  });

  it('keeps a You line about something else', () => {
    expect(
      isEcho(
        line('yes I led the migration of the payment system', 15, 19),
        others,
      ),
    ).toBe(false);
  });

  it('keeps the same words said much later (a real repeat, not an echo)', () => {
    expect(
      isEcho(
        line('tell me about your last project at the bank', 60, 64),
        others,
      ),
    ).toBe(false);
  });

  it('never calls a very short line an echo (yes, okay, right)', () => {
    expect(
      isEcho(line('yes okay', 11, 12), [line('yes okay then', 10, 12)]),
    ).toBe(false);
  });
});

describe('CaptionBoard', () => {
  it('keeps finished lines in time order across both sides', () => {
    const board = new CaptionBoard();
    board.handle({
      type: 'final',
      side: 'others',
      ...line('how are you today', 5, 7),
    });
    board.handle({
      type: 'final',
      side: 'you',
      ...line('very well thank you', 8, 10),
    });
    board.handle({
      type: 'final',
      side: 'others',
      ...line('great let us start', 11, 13),
    });
    expect(board.lines.map((l) => `${l.side}:${l.text}`)).toEqual([
      'others:how are you today',
      'you:very well thank you',
      'others:great let us start',
    ]);
  });

  it('shows the latest unfinished text per side and clears it when the line is final', () => {
    const board = new CaptionBoard();
    board.handle({ type: 'partial', side: 'others', ...line('how are', 5, 6) });
    expect(board.partials.others?.text).toBe('how are');
    board.handle({
      type: 'final',
      side: 'others',
      ...line('how are you today', 5, 7),
    });
    expect(board.partials.others).toBeUndefined();
    expect(board.lines).toHaveLength(1);
  });

  it('hides a You line that is an echo of Others, even if the echo is heard first', () => {
    const board = new CaptionBoard();
    board.handle({
      type: 'final',
      side: 'you',
      ...line('please describe your biggest weakness honestly', 11, 14),
    });
    expect(board.lines).toHaveLength(1);
    board.handle({
      type: 'final',
      side: 'others',
      ...line('please describe your biggest weakness honestly', 10, 13),
    });
    expect(board.lines.map((l) => l.side)).toEqual(['others']);
  });

  it('hides a You partial that echoes an Others partial', () => {
    const board = new CaptionBoard();
    board.handle({
      type: 'partial',
      side: 'others',
      ...line('please describe your biggest weakness', 10, 12),
    });
    board.handle({
      type: 'partial',
      side: 'you',
      ...line('please describe your biggest weakness', 11, 13),
    });
    expect(board.partials.you).toBeUndefined();
  });

  it('keeps at most the newest lines, so a long call stays small', () => {
    const board = new CaptionBoard(50);
    for (let i = 0; i < 200; i++) {
      board.handle({
        type: 'final',
        side: 'others',
        ...line(`line number ${i} words here`, i, i + 1),
      });
    }
    expect(board.lines).toHaveLength(50);
    expect(board.lines[49].text).toContain('199');
  });

  it('starts empty again for the next call', () => {
    const board = new CaptionBoard();
    board.handle({
      type: 'final',
      side: 'others',
      ...line('one two three four', 1, 2),
    });
    board.handle({
      type: 'partial',
      side: 'you',
      ...line('still talking now', 3, 4),
    });
    board.clear();
    expect(board.lines).toHaveLength(0);
    expect(board.partials).toEqual({});
  });

  it('calls the change callback so the screen can redraw', () => {
    let calls = 0;
    const board = new CaptionBoard();
    board.onChange = () => calls++;
    board.handle({
      type: 'final',
      side: 'you',
      ...line('hello there everyone', 1, 2),
    });
    expect(calls).toBe(1);
  });
});

describe('isEcho on whole-minute lines (cloud transcripts)', () => {
  // Two people in an ordinary conversation share many common words, so a
  // minute-long line must never be judged an echo of the other side's minute.
  const others = [
    line(
      'so thanks for joining today we wanted to talk about the project and the timeline for the next quarter and what the team needs from you to get it done',
      0,
      60,
    ),
  ];
  it('keeps a minute-long You line that happens to share common words', () => {
    expect(
      isEcho(
        line(
          'sure I think the project is on track and the team needs the timeline for the quarter so we can get it done and I will send what you need',
          0,
          58,
        ),
        others,
      ),
    ).toBe(false);
  });
});

describe('a corrected line', () => {
  const final = {
    type: 'final' as const,
    side: 'others' as const,
    ...line('wear are you', 4, 6),
  };

  it('replaces the words and adds no line', () => {
    const board = new CaptionBoard();
    board.handle(final);
    board.handle({ ...final, type: 'revised', text: 'Where are you?' });
    expect(board.lines.map((l) => l.text)).toEqual(['Where are you?']);
  });

  it('is ignored when there is no such line, or no words', () => {
    const board = new CaptionBoard();
    board.handle(final);
    board.handle({ ...final, type: 'revised', startSec: 9 });
    board.handle({ ...final, type: 'revised', text: ' ' });
    expect(board.lines.map((l) => l.text)).toEqual(['wear are you']);
  });
});

describe('a corrected line and the echo rule', () => {
  const at = (side: 'you' | 'others', text: string, startSec: number) => ({
    type: 'final' as const,
    side,
    ...line(text, startSec, startSec + 2),
  });
  const said = 'we should ship it on friday';

  for (const side of ['others', 'you'] as const)
    it(`keeps the echo hidden when only the ${side} line is corrected`, () => {
      const board = new CaptionBoard();
      board.handle(at('others', said, 4));
      board.handle(at('you', said, 4.5));
      board.handle({
        ...at(
          side,
          'Quite different words entirely.',
          side === 'you' ? 4.5 : 4,
        ),
        type: 'revised',
      });
      expect(board.lines.map((l) => l.side)).toEqual(['others']);
    });
});

describe('a real reply that repeats the question', () => {
  const pairs: [string, string][] = [
    ['is the total four hundred pounds', 'no the total is five hundred pounds'],
    ['we need the red one by friday', 'we do not need the red one'],
    ['are you going to be there', 'i am going to be there'],
  ];
  for (const [asked, reply] of pairs) {
    it(`keeps "${reply}" said after the question`, () => {
      expect(isEcho(line(reply, 13.5, 16), [line(asked, 10, 13)])).toBe(false);
    });
    it(`keeps "${reply}" said over the question`, () => {
      expect(isEcho(line(reply, 11, 14), [line(asked, 10, 13)])).toBe(false);
    });
  }

  it('keeps the same words said back just after', () => {
    expect(
      isEcho(line('see you on friday then', 13.4, 15.4), [
        line('see you on friday then', 11, 13),
      ]),
    ).toBe(false);
  });
});

describe('loading a whole saved call', () => {
  it('checks echoes once, so a four hour call opens quickly', () => {
    const messages = Array.from({ length: 4000 }, (_, i) => ({
      type: 'final' as const,
      side: i % 2 ? ('you' as const) : ('others' as const),
      ...line(
        `line ${i} has twelve words in it so the check has work`,
        i * 4,
        i * 4 + 3,
      ),
    }));
    const board = new CaptionBoard(Number.MAX_SAFE_INTEGER);
    const started = performance.now();
    board.load(messages);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(board.lines).toHaveLength(4000);
  });
});
