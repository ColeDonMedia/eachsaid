// Tests for correcting live captions with the bigger model: the short memory of
// recent sound, and the handling of the worker that re-hears each line.
import { describe, expect, it } from 'vitest';
import { LineAudio, LineFixer } from './live-fix';

const block = (value: number, seconds = 1) =>
  new Float32Array(16000 * seconds).fill(value);

describe('LineAudio', () => {
  it('gives back the sound between two times', () => {
    const audio = new LineAudio();
    audio.add(block(1), 0);
    audio.add(block(2), 1);
    const cut = audio.take(0.5, 1.5);
    expect(cut.length).toBe(16000);
    expect(cut[0]).toBe(1);
    expect(cut[cut.length - 1]).toBe(2);
  });

  it('keeps times right when blocks never arrived', () => {
    const audio = new LineAudio();
    audio.add(block(1), 0);
    audio.add(block(3), 5);
    expect(audio.take(5, 6)[0]).toBe(3);
    expect(audio.take(2, 3)[0]).toBe(0);
  });

  it('counts from the samples when no time is given', () => {
    const audio = new LineAudio();
    audio.add(block(1));
    audio.add(block(2));
    expect(audio.take(1, 2)[0]).toBe(2);
  });

  it('forgets sound older than half a minute', () => {
    const audio = new LineAudio();
    for (let i = 0; i < 40; i++) audio.add(block(i + 1), i);
    expect(audio.take(0, 5).length).toBe(0);
    expect(audio.take(39, 40)[0]).toBe(40);
  });
});

function fake() {
  const sent: Record<string, unknown>[] = [];
  let listener: (m: unknown) => void = () => {};
  let killed = false;
  return {
    sent,
    killed: () => killed,
    say: (m: unknown) => listener(m),
    worker: {
      postMessage: (m: unknown) => sent.push(m as Record<string, unknown>),
      on: (event: string, l: (m: unknown) => void) => {
        if (event === 'message') listener = l;
      },
      kill: () => (killed = true),
    },
  };
}
const final = (side: 'you' | 'others', startSec: number, endSec: number) => ({
  side,
  startSec,
  endSec,
});

describe('LineFixer', () => {
  it('does nothing until it is started', () => {
    const fixer = new LineFixer(() => {});
    expect(() => {
      fixer.send({ type: 'audio' });
      fixer.line(final('you', 1, 2));
      fixer.stop();
    }).not.toThrow();
  });

  it('asks for each finished line, cut from the end of the line before', () => {
    const w = fake();
    const fixer = new LineFixer(
      () => {},
      () => 100,
    );
    fixer.start(() => w.worker);
    fixer.line(final('others', 3, 5));
    fixer.line(final('others', 5.6, 9));
    fixer.line(final('you', 8, 10));
    expect(w.sent).toEqual([
      {
        type: 'line',
        side: 'others',
        startSec: 3,
        endSec: 5,
        fromSec: 1.5,
        sentAt: 100,
      },
      {
        type: 'line',
        side: 'others',
        startSec: 5.6,
        endSec: 9,
        fromSec: 5,
        sentAt: 100,
      },
      {
        type: 'line',
        side: 'you',
        startSec: 8,
        endSec: 10,
        fromSec: 6.5,
        sentAt: 100,
      },
    ]);
  });

  it('passes corrected lines back', () => {
    const got: unknown[] = [];
    const w = fake();
    const fixer = new LineFixer((m) => got.push(m));
    fixer.start(() => w.worker);
    const revised = {
      type: 'revised',
      side: 'you',
      text: 'Hi.',
      startSec: 1,
      endSec: 2,
    };
    w.say(revised);
    expect(got).toEqual([revised]);
  });

  it('ignores a late answer from an earlier call and closes that worker', () => {
    const got: unknown[] = [];
    const first = fake();
    const second = fake();
    const fixer = new LineFixer((m) => got.push(m));
    fixer.start(() => first.worker);
    fixer.stop();
    fixer.start(() => second.worker);
    first.say({ type: 'revised' });
    expect(first.killed()).toBe(true);
    expect(got).toEqual([]);
  });
});
