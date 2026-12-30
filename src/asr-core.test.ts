// Tests for the speech engine core: wav reading, resampling, word error rate,
// and a real offline transcription of the bundled sample recordings.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseWav,
  resampleTo16k,
  wordErrorRate,
  createRecognizer,
  transcribeSamples,
} from './asr-core';

const root = path.resolve(__dirname, '..');
const modelDir = path.join(root, 'models', 'zipformer-en');

function wavBytes(samples: number[], rate: number): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

describe('parseWav', () => {
  it('reads rate and scales 16-bit samples to -1..1', () => {
    const wav = parseWav(wavBytes([0, 16384, -32768], 16000));
    expect(wav.sampleRate).toBe(16000);
    expect(Array.from(wav.samples)).toEqual([0, 0.5, -1]);
  });

  it('refuses a file that is not a 16-bit mono wav, with a clear reason', () => {
    expect(() => parseWav(Buffer.from('not a wav file at all'))).toThrow(
      /wav/i,
    );
    const stereo = wavBytes([1, 2], 16000);
    stereo.writeUInt16LE(2, 22);
    expect(() => parseWav(stereo)).toThrow(/mono/i);
  });
});

describe('resampleTo16k', () => {
  it('leaves 16 kHz audio as it is', () => {
    const input = new Float32Array([0.1, 0.2, 0.3]);
    expect(resampleTo16k(input, 16000)).toEqual(input);
  });

  it('halves the length for 32 kHz and keeps a steady tone steady', () => {
    const input = new Float32Array(3200).fill(0.25);
    const out = resampleTo16k(input, 32000);
    expect(out.length).toBe(1600);
    expect(out[10]).toBeCloseTo(0.25, 5);
  });
});

describe('wordErrorRate', () => {
  it('is 0 for identical text ignoring case and punctuation', () => {
    expect(wordErrorRate('Hello, world!', 'hello world')).toBe(0);
  });

  it('counts a substitution, a missing word and an extra word', () => {
    expect(wordErrorRate('a b c d', 'a x c d')).toBeCloseTo(0.25);
    expect(wordErrorRate('a b c d', 'a b c')).toBeCloseTo(0.25);
    expect(wordErrorRate('a b c d', 'a b c d e')).toBeCloseTo(0.25);
  });

  it('is 1 when nothing was heard', () => {
    expect(wordErrorRate('a b c', '')).toBe(1);
  });
});

describe('offline transcription of the sample recordings', () => {
  const truth = fs
    .readFileSync(path.join(root, 'models', 'test-wavs', 'trans.txt'), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => [line.split(' ')[0], line.split(' ').slice(1).join(' ')]);

  for (const n of [0, 1]) {
    it(`sample-${n}.wav comes out under 10% word error`, () => {
      const expected = truth.find(([name]) => name === `${n}.wav`)![1];
      const wav = parseWav(
        fs.readFileSync(path.join(root, 'models', 'test-wavs', `${n}.wav`)),
      );
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const recognizer = createRecognizer(
        require('sherpa-onnx-node'),
        modelDir,
        2,
      );
      const text = transcribeSamples(recognizer, wav.samples, wav.sampleRate);
      expect(wordErrorRate(expected, text)).toBeLessThan(0.1);
    }, 60000);
  }

  it('silence gives empty text, not an error', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const recognizer = createRecognizer(
      require('sherpa-onnx-node'),
      modelDir,
      1,
    );
    expect(transcribeSamples(recognizer, new Float32Array(16000), 16000)).toBe(
      '',
    );
  }, 60000);
});
