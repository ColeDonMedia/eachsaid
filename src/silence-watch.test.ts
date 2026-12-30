// Tests for the silence watcher: tells the user when a side has been silent too long.
import { describe, expect, it } from 'vitest';
import { SilenceWatch } from './silence-watch';

describe('silence watch', () => {
  it('is fine while the sound is above the floor', () => {
    const w = new SilenceWatch({ floor: 0.001, afterMs: 10000 });
    expect(w.push(0.2, 0)).toBe('ok');
    expect(w.push(0.2, 20000)).toBe('ok');
  });

  it('reports silent only after the whole wait has passed', () => {
    const w = new SilenceWatch({ floor: 0.001, afterMs: 10000 });
    expect(w.push(0, 0)).toBe('ok');
    expect(w.push(0, 9999)).toBe('ok');
    expect(w.push(0, 10000)).toBe('silent');
  });

  it('any sound resets the wait and clears the warning', () => {
    const w = new SilenceWatch({ floor: 0.001, afterMs: 10000 });
    w.push(0, 0);
    expect(w.push(0, 12000)).toBe('silent');
    expect(w.push(0.05, 12100)).toBe('ok');
    expect(w.push(0, 20000)).toBe('ok');
    // The quiet spell restarted at 20000, so a full wait ends at 30000.
    expect(w.push(0, 29999)).toBe('ok');
    expect(w.push(0, 30000)).toBe('silent');
  });
});
