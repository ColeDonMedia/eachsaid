// Tests for the clearer-playback sound: levelling, mixing and the WAV wrapper.
import { describe, expect, it } from 'vitest';
import { clearerMix, tooLong, toWav } from './playback-audio';

const RATE = 16000;

// A tone that sounds from `from` to `to` seconds in a track `secs` long.
const tone = (amp: number, from: number, to: number, secs = 8) => {
  const out = new Float32Array(secs * RATE);
  for (let i = from * RATE; i < to * RATE; i++)
    out[i] = amp * Math.sin((2 * Math.PI * 220 * i) / RATE);
  return out;
};

const rms = (s: Float32Array, from: number, to: number) => {
  let sum = 0;
  for (let i = from * RATE; i < to * RATE; i++) sum += s[i] * s[i];
  return Math.sqrt(sum / ((to - from) * RATE));
};

const peak = (s: Float32Array) =>
  s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('clearerMix', () => {
  it('brings a quiet voice up close to a loud one', () => {
    const you = tone(0.4, 0, 3);
    const others = tone(0.008, 5, 8);
    const mix = clearerMix(you, others, RATE);
    const loud = rms(mix, 1, 2);
    const quiet = rms(mix, 6, 7);
    expect(quiet).toBeGreaterThan(rms(others, 6, 7) * 10);
    expect(loud / quiet).toBeLessThan(2);
  });

  it('never clips, even when both sides are loud at once', () => {
    const mix = clearerMix(tone(1, 0, 8), tone(1, 0, 8), RATE);
    expect(peak(mix)).toBeLessThanOrEqual(1);
  });

  it('does not lift faint hiss in the pauses', () => {
    const hiss = tone(0.0003, 0, 8);
    const mix = clearerMix(hiss, new Float32Array(hiss.length), RATE);
    expect(peak(mix)).toBeLessThan(0.0004);
  });

  // Speech has gaps; a tone without them would be taken for a steady noise.
  it('does not lift room noise in a long pause after speech', () => {
    const side = tone(0.14, 0, 3, 10);
    const noise = tone(0.0028, 3, 10, 10);
    for (let i = 0; i < side.length; i++) side[i] += noise[i];
    const mix = clearerMix(side, new Float32Array(side.length), RATE);
    expect(rms(mix, 7, 8)).toBeLessThan(rms(mix, 1, 2) / 10);
  });

  it('leaves a side that only has noise alone', () => {
    const noise = tone(0.0028, 0, 8);
    const mix = clearerMix(noise, tone(0.1, 5, 8), RATE);
    expect(rms(mix, 1, 2)).toBeLessThan(0.004);
  });

  it('does not jump in loudness when noise hovers around one level', () => {
    const side = tone(0.001, 0, 8);
    const block = RATE / 50;
    for (let i = 0; i < side.length; i++)
      if (Math.floor(i / block) % 2) side[i] *= 0.6;
    const mix = clearerMix(side, new Float32Array(side.length), RATE);
    for (let i = 0; i < side.length; i += 97)
      expect(mix[i]).toBeCloseTo(side[i], 6);
  });

  it('keeps the length of the longer side', () => {
    const mix = clearerMix(tone(0.1, 0, 1, 2), tone(0.1, 0, 1, 3), RATE);
    expect(mix.length).toBe(3 * RATE);
  });
});

describe('tooLong', () => {
  it('refuses calls over an hour, however small the file', () => {
    expect(tooLong(1000, 3600)).toBe(false);
    expect(tooLong(1000, 3601)).toBe(true);
  });

  it('judges by size when the length is not known', () => {
    expect(tooLong(14_000_000, null)).toBe(false);
    expect(tooLong(15_000_000, null)).toBe(true);
  });

  it('refuses a file far too big for the length it claims', () => {
    expect(tooLong(40_000_000, 60)).toBe(true);
  });
});

describe('toWav', () => {
  it('wraps mono 16-bit sound with a correct header', () => {
    const wav = toWav(new Float32Array([0, 1, -1]), RATE);
    const view = new DataView(wav.buffer);
    const tag = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));
    expect([tag(0), tag(8), tag(36)]).toEqual(['RIFF', 'WAVE', 'data']);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint32(40, true)).toBe(6);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(-32767);
  });
});
