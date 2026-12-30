import { describe, expect, it } from 'vitest';
import { sentenceCase, polishFinal, joinSplitWords } from './tidy-text';

describe('sentenceCase', () => {
  it('lowercases ALL CAPS, capitalises the start and the word I', () => {
    expect(sentenceCase("HELLO I AM FINE AND I'M HERE")).toBe(
      "Hello I am fine and I'm here",
    );
  });
  it('leaves empty text empty', () => {
    expect(sentenceCase('')).toBe('');
  });
});

describe('polishFinal', () => {
  it('feeds the model lower-case text and returns its answer', () => {
    const seen: string[] = [];
    const out = polishFinal('WHAT TIME IS IT', (t) => {
      seen.push(t);
      return 'What time is it?';
    });
    expect(seen).toEqual(['what time is it']);
    expect(out).toBe('What time is it?');
  });
  it('falls back to sentence case when there is no model', () => {
    expect(polishFinal('WHAT TIME IS IT', null)).toBe('What time is it');
  });
  it('falls back when the model throws or returns nothing', () => {
    expect(
      polishFinal('HELLO', () => {
        throw new Error('x');
      }),
    ).toBe('Hello');
    expect(polishFinal('HELLO', () => '  ')).toBe('Hello');
  });
});

describe('joinSplitWords', () => {
  it('joins the day words the speech model splits in two', () => {
    expect(joinSplitWords('SEND IT TO MORROW OR TO NIGHT')).toBe(
      'SEND IT TOMORROW OR TONIGHT',
    );
    expect(joinSplitWords('I NEED IT TO DAY')).toBe('I NEED IT TODAY');
  });

  it('joins other words the model splits', () => {
    expect(joinSplitWords('O K SOME ONE CAN DO IT THIS WEEK END')).toBe(
      'OKAY SOMEONE CAN DO IT THIS WEEKEND',
    );
    expect(joinSplitWords('THIS WEEK ENDS SOON')).toBe('THIS WEEK ENDS SOON');
  });

  it('leaves a move to a night shift or to day one alone', () => {
    expect(joinSplitWords('MOVED TO NIGHT SHIFT')).toBe('MOVED TO NIGHT SHIFT');
    expect(joinSplitWords('GO BACK TO DAY ONE')).toBe('GO BACK TO DAY ONE');
  });

  it('leaves "day to day" and longer words alone', () => {
    expect(joinSplitWords('FROM DAY TO DAY')).toBe('FROM DAY TO DAY');
    expect(joinSplitWords('BACK TO DAYLIGHT')).toBe('BACK TO DAYLIGHT');
  });
});
