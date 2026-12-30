// Tests for choosing which caption lines the small subtitle bar shows.
import { describe, expect, it, vi } from 'vitest';
import {
  lastQuestion,
  newestWords,
  pickBarLines,
  pinText,
  QuietTimer,
} from './bar-lines';

const l = (
  text: string,
  startSec: number,
  side: 'you' | 'others' = 'others',
) => ({
  text,
  startSec,
  endSec: startSec + 2,
  side,
});

describe('pickBarLines', () => {
  it('shows the newest finished lines, oldest first, up to the limit', () => {
    const lines = [l('a', 1), l('b', 5), l('c', 9), l('d', 13)];
    expect(pickBarLines(lines, {}, 3).map((x) => x.text)).toEqual([
      'b',
      'c',
      'd',
    ]);
  });

  it('puts what is being said right now after the finished lines', () => {
    const lines = [l('a', 1), l('b', 5)];
    const out = pickBarLines(lines, { others: l('live words', 9) }, 3);
    expect(out.map((x) => x.text)).toEqual(['a', 'b', 'live words']);
    expect(out[2].live).toBe(true);
    expect(out[0].live).toBe(false);
  });

  it('keeps the live text even when the limit is small', () => {
    const lines = [l('a', 1), l('b', 5)];
    const out = pickBarLines(lines, { others: l('live', 9) }, 2);
    expect(out.map((x) => x.text)).toEqual(['b', 'live']);
  });

  it('leaves out the pinned line, which is already on screen above', () => {
    const lines = [l('a', 1), l('b', 5), l('c', 9)];
    const out = pickBarLines(lines, { you: l('now', 12, 'you') }, 2, l('c', 9));
    expect(out.map((x) => x.text)).toEqual(['b', 'now']);
    // The same moment on the other side is a different line.
    expect(
      pickBarLines(lines, {}, 1, l('x', 9, 'you')).map((x) => x.text),
    ).toEqual(['c']);
  });

  it('is empty before anyone has spoken', () => {
    expect(pickBarLines([], {}, 3)).toEqual([]);
  });
});

describe('newestWords', () => {
  it('keeps a long line to its newest words', () => {
    expect(newestWords('one two three four', 10)).toBe('…three four');
    expect(newestWords('short', 10)).toBe('short');
  });
});

describe('QuietTimer', () => {
  it('clears the captions after a silence, and not while words arrive', () => {
    vi.useFakeTimers();
    const quiet = vi.fn();
    const t = new QuietTimer(6000, quiet);
    t.heard();
    vi.advanceTimersByTime(5000);
    t.heard();
    vi.advanceTimersByTime(5000);
    expect(quiet).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(quiet).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

describe('lastQuestion', () => {
  it('keeps only the question out of a long caption', () => {
    expect(lastQuestion('Hello. We saw the plan. Can you tell me why?')).toBe(
      'Can you tell me why?',
    );
    expect(lastQuestion('Why now? Tell me more.')).toBe('Why now?');
    expect(lastQuestion('no punctuation here')).toBe('no punctuation here');
  });
});

describe('lastQuestion with dots inside it', () => {
  it('does not cut at a dot that ends no sentence', () => {
    for (const q of [
      'Have you worked with Node.js before?',
      'Is it 2.5 million?',
    ])
      expect(lastQuestion(`Right. ${q}`)).toBe(q);
  });

  it('keeps the sentence before a question of only a word or two', () => {
    expect(lastQuestion('Hi. Have you met Mr. Smith?')).toBe(
      'Have you met Mr. Smith?',
    );
  });
});

describe('pinText', () => {
  const said = 'What is next? The deadline is Friday.';

  it('shows a line pinned by hand in full', () => {
    expect(pinText({ text: said, manual: true })).toBe(said);
  });

  it('shows only the question of a line pinned for asking one', () => {
    expect(pinText({ text: said, manual: false })).toBe('What is next?');
  });

  it('never cuts off the start of a long question', () => {
    const long = `Can you ${'really '.repeat(20)}tell me?`;
    expect(pinText({ text: long, manual: false })).toBe(long);
  });
});
