// Tests for the pinned question: what gets pinned, what replaces it, what never does.
import { describe, expect, it } from 'vitest';
import { PinState } from './pin-state';
import type { CaptionLine } from './caption-board';

const line = (
  text: string,
  startSec: number,
  side: 'you' | 'others' = 'others',
): CaptionLine => ({ text, startSec, endSec: startSec + 3, side });

describe('PinState', () => {
  it('pins a question the other side asks', () => {
    const pin = new PinState();
    pin.update([
      line('THANKS FOR JOINING', 1),
      line('WHAT IS YOUR BIGGEST STRENGTH', 5),
    ]);
    expect(pin.pinned?.text).toBe('WHAT IS YOUR BIGGEST STRENGTH');
  });

  it('keeps the question while the call moves on', () => {
    const pin = new PinState();
    const q = line('WHY DO YOU WANT THIS JOB', 2);
    pin.update([q]);
    pin.update([
      q,
      line('WELL I LOVE THE PRODUCT', 8, 'you'),
      line('SURE GO AHEAD', 12),
    ]);
    expect(pin.pinned?.text).toBe('WHY DO YOU WANT THIS JOB');
  });

  it('is replaced by the next question from the other side', () => {
    const pin = new PinState();
    const a = line('WHY DO YOU WANT THIS JOB', 2);
    const b = line('HOW WOULD YOU HANDLE A LATE PROJECT', 20);
    pin.update([a]);
    pin.update([a, b]);
    expect(pin.pinned?.text).toBe('HOW WOULD YOU HANDLE A LATE PROJECT');
  });

  it('is never replaced or set by what You say, even a question', () => {
    const pin = new PinState();
    const a = line('WHY DO YOU WANT THIS JOB', 2);
    pin.update([a]);
    pin.update([a, line('WHAT DO YOU MEAN BY THAT', 9, 'you')]);
    expect(pin.pinned?.text).toBe('WHY DO YOU WANT THIS JOB');
    const fresh = new PinState();
    fresh.update([line('WHAT DO YOU MEAN BY THAT', 9, 'you')]);
    expect(fresh.pinned).toBeNull();
  });

  it('goes away when dismissed and does not come back for the same line', () => {
    const pin = new PinState();
    const q = line('WHY DO YOU WANT THIS JOB', 2);
    pin.update([q]);
    pin.dismiss();
    expect(pin.pinned).toBeNull();
    pin.update([q, line('OKAY', 9)]);
    expect(pin.pinned).toBeNull();
  });

  it('pins any line by hand and unpins it with the same action', () => {
    const pin = new PinState();
    const x = line('THE DEADLINE IS THE FIFTEENTH', 4);
    pin.update([x]);
    pin.toggle(x);
    expect(pin.pinned?.text).toBe('THE DEADLINE IS THE FIFTEENTH');
    expect(pin.pinned?.manual).toBe(true);
    pin.toggle(x);
    expect(pin.pinned).toBeNull();
  });

  it('pins the newest finished line by hand when none is named', () => {
    const pin = new PinState();
    pin.update([line('ONE', 1), line('THE BUDGET IS TEN THOUSAND', 6, 'you')]);
    pin.toggleNewest([
      line('ONE', 1),
      line('THE BUDGET IS TEN THOUSAND', 6, 'you'),
    ]);
    expect(pin.pinned?.text).toBe('THE BUDGET IS TEN THOUSAND');
  });

  it('unpins whatever is pinned when the keyboard pin is used again, even an older line', () => {
    const pin = new PinState();
    const q = line('WHY DO YOU WANT THIS JOB', 2);
    const newer = line('SURE GO AHEAD', 12);
    pin.update([q]);
    pin.toggleNewest([q, newer]);
    expect(pin.pinned).toBeNull();
  });

  it('is cleared for a new call', () => {
    const pin = new PinState();
    pin.update([line('WHY DO YOU WANT THIS JOB', 2)]);
    pin.reset();
    expect(pin.pinned).toBeNull();
  });

  it('tells the screen when it changes', () => {
    const pin = new PinState();
    let calls = 0;
    pin.onChange = () => calls++;
    pin.update([line('WHY DO YOU WANT THIS JOB', 2)]);
    pin.update([line('WHY DO YOU WANT THIS JOB', 2)]);
    pin.dismiss();
    expect(calls).toBe(2);
  });
});

describe('a corrected line and the pin', () => {
  const at = (startSec: number, text: string) => ({
    side: 'others' as const,
    text,
    startSec,
    endSec: startSec + 1,
  });

  it('shows the corrected words of the pinned question', () => {
    const pin = new PinState();
    pin.update([at(1, 'wear is it?')]);
    pin.update([at(1, 'Where is it?')]);
    expect(pin.pinned).toMatchObject({ text: 'Where is it?', manual: false });
  });

  it('does not pin a dismissed question again', () => {
    const pin = new PinState();
    pin.update([at(1, 'wear is it?')]);
    pin.dismiss();
    pin.update([at(1, 'Where is it?')]);
    expect(pin.pinned).toBeNull();
  });

  it('pins the newest line when the correction makes it a question', () => {
    const pin = new PinState();
    pin.update([at(1, 'the budget is fixed')]);
    pin.update([at(1, 'Is the budget fixed?')]);
    expect(pin.pinned?.text).toBe('Is the budget fixed?');
  });

  it('keeps a newer pin when an older line turns into a question', () => {
    const pin = new PinState();
    pin.update([at(1, 'the budget is fixed'), at(5, 'when can you start?')]);
    pin.update([at(1, 'Is the budget fixed?'), at(5, 'when can you start?')]);
    expect(pin.pinned?.startSec).toBe(5);
  });
});
