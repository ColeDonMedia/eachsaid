// Tests for the call analysis: items are real transcript lines, never invented.
import { describe, expect, it } from 'vitest';
import type { CaptionLine } from './caption-board';
import { analyse } from './call-analysis';

const line = (
  text: string,
  side: 'you' | 'others' = 'others',
  startSec = 0,
): CaptionLine => ({ side, text, startSec, endSec: startSec + 3 });

describe('analyse', () => {
  it('returns nothing for an empty or small-talk transcript', () => {
    expect(analyse([])).toEqual([]);
    expect(analyse([line('HELLO EVERYONE GOOD TO SEE YOU')])).toEqual([]);
  });

  it('finds an action item with its owner and the exact line', () => {
    const l = line("I'LL SEND THE REPORT ON FRIDAY", 'you', 60);
    const [item] = analyse([l]);
    expect(item.category).toBe('action');
    expect(item.owner).toBe('You');
    expect(item.when).toBe('FRIDAY');
    expect(item.line).toBe(l);
  });

  it('gives a request to the other person as theirs', () => {
    const [item] = analyse([line('CAN YOU SEND ME THE CONTRACT', 'others')]);
    expect(item.category).toBe('action');
    expect(item.owner).toBe('You');
    const [back] = analyse([line('CAN YOU SEND ME THE CONTRACT', 'you')]);
    expect(back.owner).toBe('The other person');
  });

  it('leaves the owner empty when the words do not say who', () => {
    const [item] = analyse([line('THE INVOICE NEEDS TO GO OUT BY MONDAY')]);
    expect(item.category).toBe('deadline');
    expect(item.owner).toBeNull();
    expect(item.when).toBe('MONDAY');
  });

  it('finds decisions, scope and deadlines', () => {
    const items = analyse([
      line('SO WE DECIDED TO GO WITH THE SECOND VENDOR', 'others', 10),
      line('THE SCOPE IS THE LOGIN PAGE AND THE DASHBOARD', 'others', 20),
      line('THE DEADLINE IS THE END OF THE MONTH', 'others', 30),
    ]);
    expect(items.map((i) => i.category)).toEqual([
      'decision',
      'scope',
      'deadline',
    ]);
    expect(items[2].when).toBe('END OF THE MONTH');
  });

  it('lists questions asked, and leaves a date with no date words empty', () => {
    const [item] = analyse([line('WHAT IS YOUR BUDGET FOR THIS')]);
    expect(item.category).toBe('question');
    expect(item.when).toBeNull();
  });

  it('keeps the order of the call and one item per line', () => {
    const items = analyse([
      line('CAN YOU CALL ME TOMORROW', 'others', 5),
      line('WHAT TIME WORKS', 'you', 1),
    ]);
    expect(items.map((i) => i.line.startSec)).toEqual([1, 5]);
    expect(items).toHaveLength(2);
  });

  it('is not fooled by lowercase text or extra spaces', () => {
    const [item] = analyse([line("  we'll  ship it  next week ")]);
    expect(item.category).toBe('action');
    expect(item.when).toBe('NEXT WEEK');
  });

  it('handles a one-hour call quickly', () => {
    const lines = Array.from({ length: 900 }, (_, i) =>
      line(
        i % 3 === 0
          ? "I'LL HAVE IT DONE BY FRIDAY"
          : 'WE WERE JUST TALKING ABOUT THE WEATHER OUTSIDE',
        i % 2 ? 'you' : 'others',
        i * 4,
      ),
    );
    const t = performance.now();
    const items = analyse(lines);
    expect(performance.now() - t).toBeLessThan(500);
    expect(items).toHaveLength(300);
  });
});
