import { describe, expect, it } from 'vitest';
import { talkTime, talkTimeText } from './talk-time';

const line = (side: 'you' | 'others', startSec: number, endSec: number) => ({
  side,
  startSec,
  endSec,
  text: 'x',
});

describe('talkTime', () => {
  it('adds up each side, counting overlapping lines once', () => {
    expect(
      talkTime([
        line('you', 0, 10),
        line('you', 5, 15),
        line('others', 8, 13),
        line('you', 20, 25),
      ]),
    ).toEqual({ you: 20, others: 5 });
  });

  it('gives nothing when the lines are cloud minute blocks', () => {
    expect(talkTime([line('you', 0, 60)])).toBeNull();
  });

  it('gives nothing for a call with no speech', () => {
    expect(talkTime([])).toBeNull();
  });

  it('says the times and shares in words', () => {
    expect(talkTimeText({ you: 20, others: 60 })).toBe(
      'Talk time (approximate): You 00:20 (25%), Others 01:00 (75%).',
    );
  });
});
