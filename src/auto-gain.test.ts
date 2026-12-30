import { describe, expect, it } from 'vitest';
import { AutoGain } from './auto-gain';

// A steady tone-ish signal at a chosen loudness (rms), in 128 ms blocks.
const block = (rms: number, phase = 0) =>
  Float32Array.from(
    { length: 2048 },
    (_, i) => rms * Math.SQRT2 * Math.sin((i + phase) * 0.3),
  );
const rmsOf = (a: Float32Array) =>
  Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

function run(gain: AutoGain, rms: number, seconds: number) {
  let last: Float32Array = new Float32Array(0);
  for (let i = 0; i < (seconds * 16000) / 2048; i++)
    last = gain.process(block(rms, i));
  return last;
}

describe('AutoGain', () => {
  it('lifts a very quiet voice to a level the speech model can read', () => {
    const out = run(new AutoGain(), 0.001, 4);
    expect(rmsOf(out)).toBeGreaterThan(0.02);
    expect(rmsOf(out)).toBeLessThan(0.1);
  });

  it('remembers loudness for the same time whatever the block size', () => {
    const after = (size: number) => {
      const gain = new AutoGain();
      const tone = (rms: number, n: number) =>
        Float32Array.from({ length: n }, (_, i) => (i % 2 ? rms : -rms));
      gain.process(tone(0.05, size));
      // One second of a much quieter voice, then look at how far it is lifted.
      let out: Float32Array = new Float32Array(0);
      for (let at = 0; at < 16384; at += size)
        out = gain.process(tone(0.001, size));
      return rmsOf(out);
    };
    expect(after(512)).toBeCloseTo(after(2048), 4);
  });

  it('leaves a normal voice alone', () => {
    const out = run(new AutoGain(), 0.06, 4);
    expect(rmsOf(out)).toBeGreaterThan(0.055);
    expect(rmsOf(out)).toBeLessThan(0.065);
  });

  it('does not blow room noise up into something loud', () => {
    const out = run(new AutoGain(), 0.0001, 10);
    expect(rmsOf(out)).toBeLessThan(0.01);
  });

  it('never goes past full scale when a loud sound follows quiet', () => {
    const gain = new AutoGain();
    run(gain, 0.001, 4);
    for (let i = 0; i < 5; i++) {
      for (const v of gain.process(block(0.5, i)))
        expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
  });

  it('settles back down after a loud burst, so the next quiet voice is lifted again', () => {
    const gain = new AutoGain();
    run(gain, 0.3, 2);
    const out = run(gain, 0.001, 30);
    expect(rmsOf(out)).toBeGreaterThan(0.02);
  });
});
