import { describe, expect, it } from 'vitest';
import {
  carryPins,
  linesFromTokens,
  progressText,
  speechPieces,
} from './better-transcript';

const RATE = 16000;
// A buffer of faint hiss with louder "speech" in the given second ranges.
function audio(total: number, speech: [number, number][], hiss = 0.001) {
  let seed = 1;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const out = new Float32Array(total * RATE);
  for (let i = 0; i < out.length; i++) out[i] = hiss * (2 * rand() - 1);
  for (const [from, to] of speech)
    for (let i = from * RATE; i < to * RATE; i++)
      out[i] += 0.1 * Math.sin(i / 3);
  return out;
}

describe('speechPieces', () => {
  it('gives nothing for a silent or hissing side', () => {
    expect(speechPieces(new Float32Array(10 * RATE), RATE)).toEqual([]);
    expect(speechPieces(audio(30, [], 0.004), RATE)).toEqual([]);
  });

  it('cuts out long silence and pads each stretch of speech', () => {
    const pieces = speechPieces(
      audio(120, [
        [10, 14],
        [90, 93],
      ]),
      RATE,
    );
    expect(pieces).toHaveLength(2);
    expect(pieces[0].startSec).toBeCloseTo(9.7, 1);
    expect(pieces[0].endSec).toBeCloseTo(14.3, 1);
    expect(pieces[1].startSec).toBeCloseTo(89.7, 1);
  });

  it('keeps short pauses inside one piece and caps a piece near 30 s', () => {
    expect(
      speechPieces(
        audio(10, [
          [1, 3],
          [3.5, 5],
        ]),
        RATE,
      ),
    ).toHaveLength(1);
    const long = speechPieces(audio(100, [[0, 100]]), RATE);
    expect(long.length).toBeGreaterThan(2);
    for (const p of long) expect(p.endSec - p.startSec).toBeLessThanOrEqual(30);
    expect(long[0].startSec).toBe(0);
    expect(long.at(-1)?.endSec).toBe(100);
    for (let i = 1; i < long.length; i++)
      expect(long[i].startSec).toBe(long[i - 1].endSec);
  });
});

describe('linesFromTokens', () => {
  const lines = (tokens: string[], times: number[]) =>
    linesFromTokens('you', 100, 130, tokens, times);

  it('ends a line at the end of a sentence, keeping times on the call clock', () => {
    const got = lines(
      [' He', 'y', ' there', '.', ' O', 'kay', '?'],
      [0, 0.2, 0.4, 0.6, 1, 1.2, 1.4],
    );
    expect(got.map((l) => l.text)).toEqual(['Hey there.', 'Okay?']);
    expect(got[0]).toMatchObject({ side: 'you', startSec: 100 });
    expect(got[0].endSec).toBeCloseTo(100.9);
    expect(got[1].startSec).toBeCloseTo(101);
  });

  it('does not split a number at its dot, and keeps the space before $', () => {
    const got = lines(
      [' is', ' ', '$', '3', '.', '5', ' now'],
      [0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8],
    );
    expect(got.map((l) => l.text)).toEqual(['is $3.5 now']);
  });

  it('breaks at a pause, and between words once a line runs past 15 s', () => {
    expect(lines([' one', ' two'], [0, 3]).map((l) => l.text)).toEqual([
      'one',
      'two',
    ]);
    const times = Array.from({ length: 40 }, (_, i) => i * 0.5);
    const got = lines(
      times.map(() => ' go'),
      times,
    );
    expect(got.length).toBeGreaterThan(1);
    for (const l of got) expect(l.endSec - l.startSec).toBeLessThanOrEqual(16);
  });

  it('gives no line for no words and never ends past the piece', () => {
    expect(lines([], [])).toEqual([]);
    expect(lines([' end'], [29.9])[0].endSec).toBe(130);
  });
});

describe('carryPins', () => {
  const line = (side: 'you' | 'others', startSec: number, endSec: number) => ({
    side,
    text: 'x',
    startSec,
    endSec,
  });

  it('moves a pin to the same-side line that overlaps it most', () => {
    const got = carryPins(
      [{ ...line('others', 10, 20), pinned: true }],
      [line('others', 8, 11), line('you', 10, 20), line('others', 11, 19)],
    );
    expect(got.map((l) => !!l.pinned)).toEqual([false, false, true]);
  });

  it('takes the nearest line when nothing overlaps', () => {
    const got = carryPins(
      [{ ...line('others', 50, 51), pinned: true }],
      [line('others', 0, 1), line('others', 53, 55)],
    );
    expect(got.map((l) => !!l.pinned)).toEqual([false, true]);
  });
});

describe('progressText', () => {
  it('changes only every 10%, so a screen reader is not flooded', () => {
    const all = Array.from({ length: 468 }, (_, i) => progressText(i, 468));
    expect(new Set(all).size).toBe(10);
    expect(all[0]).toBe('Listening again on this PC: 0% done…');
    expect(all[467]).toBe('Listening again on this PC: 90% done…');
  });
});
