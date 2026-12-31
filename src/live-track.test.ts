// Tests for the live segmenter, run against the real local speech engine:
// partial text while talking, a finished line at each pause, a clock counted
// in audio samples, and no growth of what is held in memory.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createRecognizer, parseWav, wordErrorRate } from './asr-core';
import { LiveTrack } from './live-track';
import { polishFinal } from './tidy-text';
import type { CaptionMessage } from './caption-board';

// Loading the speech model alone takes several seconds on a busy PC.
vi.setConfig({ testTimeout: 60000 });

const root = path.resolve(__dirname, '..');
const modelDir = path.join(root, 'models', 'zipformer-en');
const sample = (n: number) =>
  parseWav(fs.readFileSync(path.join(root, 'models', 'test-wavs', `${n}.wav`)))
    .samples;
const silence = (seconds: number) => new Float32Array(16000 * seconds);

function feedAll(track: LiveTrack, audio: Float32Array) {
  for (let i = 0; i < audio.length; i += 1600)
    track.feed(audio.slice(i, i + 1600));
}

function run(parts: Float32Array[]) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const recognizer = createRecognizer(
    require('sherpa-onnx-node'),
    modelDir,
    2,
    {
      endpoint: true,
    },
  );
  const messages: CaptionMessage[] = [];
  const track = new LiveTrack(recognizer, 'others', (m) => messages.push(m));
  for (const part of parts) feedAll(track, part);
  return { messages, track };
}

describe('LiveTrack', () => {
  const { messages, track } = run([
    silence(1),
    sample(0),
    silence(2),
    sample(1),
    silence(2),
  ]);
  const finals = messages.filter((m) => m.type === 'final');

  it('shows partial text while talking, before the line is finished', () => {
    const firstPartial = messages.findIndex((m) => m.type === 'partial');
    const firstFinal = messages.findIndex((m) => m.type === 'final');
    expect(firstPartial).toBeGreaterThanOrEqual(0);
    expect(firstPartial).toBeLessThan(firstFinal);
  });

  it('finishes one line per pause, with the right words', () => {
    expect(finals.length).toBeGreaterThanOrEqual(2);
    const heard = finals.map((f) => f.text).join(' ');
    const truth =
      'AFTER EARLY NIGHTFALL THE YELLOW LAMPS WOULD LIGHT UP HERE AND THERE THE SQUALID QUARTER OF THE BROTHELS ' +
      'GOD AS A DIRECT CONSEQUENCE OF THE SIN WHICH MAN THUS PUNISHED HAD GIVEN HER A LOVELY CHILD WHOSE PLACE WAS ON THAT SAME DISHONOURED BOSOM TO CONNECT HER PARENT FOR EVER WITH THE RACE AND DESCENT OF MORTALS AND TO BE FINALLY A BLESSED SOUL IN HEAVEN';
    expect(wordErrorRate(truth, heard)).toBeLessThan(0.15);
  });

  it('counts time in audio samples: the second line starts after the first ended', () => {
    // sample 0 is 6.6 s after 1 s of quiet; sample 1 starts at about 1 + 6.6 + 2 = 9.6 s
    expect(finals[0].startSec).toBeGreaterThan(0.9);
    expect(finals[0].startSec).toBeLessThan(3);
    expect(finals[finals.length - 1].startSec).toBeGreaterThan(9);
    expect(finals[0].endSec).toBeLessThanOrEqual(finals[1].startSec + 0.5);
  });

  it('holds no earlier text once a line is finished', () => {
    expect(track.heldText()).toBe('');
    const second = finals[finals.length - 1].text;
    expect(second).not.toContain('YELLOW LAMPS');
  });
});

describe('LiveTrack with timestamps from the audio device', () => {
  it('follows the stamped time when audio blocks were dropped on the way', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const recognizer = createRecognizer(
      require('sherpa-onnx-node'),
      modelDir,
      2,
      { endpoint: true },
    );
    const messages: CaptionMessage[] = [];
    const track = new LiveTrack(recognizer, 'others', (m) => messages.push(m));
    const stamped = (audio: Float32Array, atSec: number) => {
      for (let i = 0; i < audio.length; i += 1600)
        track.feed(audio.slice(i, i + 1600), atSec + i / 16000);
    };
    stamped(silence(1), 0);
    // 20 s of audio never arrived: the device clock says the speech is at 21 s
    stamped(sample(0), 21);
    stamped(silence(2), 27.6);
    const first = messages.find((m) => m.type === 'final');
    expect(first?.startSec).toBeGreaterThan(21);
    expect(first?.startSec).toBeLessThan(24);
  });
});

describe('LiveTrack polish', () => {
  it('passes only finished lines through the polish function', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const recognizer = createRecognizer(
      require('sherpa-onnx-node'),
      modelDir,
      2,
      {
        endpoint: true,
      },
    );
    const messages: CaptionMessage[] = [];
    const track = new LiveTrack(
      recognizer,
      'others',
      (m) => messages.push(m),
      (t) => `[${t}]`,
    );
    for (const part of [silence(1), sample(0), silence(2)])
      feedAll(track, part);
    const final = messages.find((m) => m.type === 'final');
    expect(
      final && final.text.startsWith('[') && final.text.endsWith(']'),
    ).toBe(true);
    const partial = messages.find((m) => m.type === 'partial');
    expect(partial && partial.text.startsWith('[')).toBe(false);
  });
});

describe('LiveTrack with the real punctuation model', () => {
  it('returns readable sentences, not ALL CAPS', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node');
    const punctDir = path.join(root, 'models', 'punct-en');
    const p = new sherpa.OnlinePunctuation({
      model: {
        cnnBilstm: path.join(punctDir, 'model.int8.onnx'),
        bpeVocab: path.join(punctDir, 'bpe.vocab'),
        numThreads: 1,
        provider: 'cpu',
        debug: false,
      },
    });
    const recognizer = createRecognizer(sherpa, modelDir, 2, {
      endpoint: true,
    });
    const messages: CaptionMessage[] = [];
    const track = new LiveTrack(
      recognizer,
      'others',
      (m) => messages.push(m),
      (t) => polishFinal(t, (x) => p.addPunct(x)),
    );
    for (const part of [silence(1), sample(0), silence(2)])
      feedAll(track, part);
    const final = messages.find((m) => m.type === 'final');
    expect(final?.text).toMatch(/^[A-Z][a-z]/);
    expect(final?.text).not.toBe(final?.text.toUpperCase());
    expect(final?.text).toMatch(/[.?!,]/);
  });
});

describe('Stop in the middle of a sentence', () => {
  it('finishes the line being spoken', () => {
    const { messages, track } = run([
      silence(1),
      sample(0).slice(0, 16000 * 4),
    ]);
    expect(messages.some((m) => m.type === 'final')).toBe(false);
    track.flush();
    const final = messages.filter((m) => m.type === 'final');
    expect(final).toHaveLength(1);
    expect(final[0].text.toUpperCase()).toContain('YELLOW');
    expect(track.heldText()).toBe('');
  });
});
