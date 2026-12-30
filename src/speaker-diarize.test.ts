// Tests for the voice-separation wrapper: audio conversion and how the speech
// engine is set up and read. The real engine and models are not needed: a fake
// engine records what it was given.
import { describe, expect, it } from 'vitest';
import {
  float32ToPcm16,
  pcm16ToFloat32,
  runDiarization,
  voicePrints,
  MAX_PRINT_SECONDS,
  type SherpaPrints,
  SPEAKER_SAMPLE_RATE,
} from './speaker-diarize';

describe('audio conversion', () => {
  it('turns decoded audio into 16-bit samples, clamped to the legal range', () => {
    const out = float32ToPcm16(new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]));
    expect([...out]).toEqual([0, 16384, -16384, 32767, -32768, 32767, -32768]);
  });

  it('reads 16-bit samples back as decimals between -1 and 1', () => {
    const bytes = new Uint8Array(new Int16Array([0, 16384, -32768]).buffer);
    const back = pcm16ToFloat32(bytes);
    expect(back[0]).toBe(0);
    expect(back[1]).toBeCloseTo(0.5, 4);
    expect(back[2]).toBe(-1);
  });

  it('reads a byte buffer that starts at an odd offset (a slice of a bigger one)', () => {
    const big = new Uint8Array(new Int16Array([1, 2, 3]).buffer);
    const slice = new Uint8Array(big.buffer, 2, 4); // 2 samples, offset 2
    expect(pcm16ToFloat32(slice)).toHaveLength(2);
  });
});

class FakeEngine {
  static last: { config: any; samples?: Float32Array } | null = null;
  sampleRate = SPEAKER_SAMPLE_RATE;
  constructor(public config: any) {
    FakeEngine.last = { config };
  }
  process(samples: Float32Array) {
    (FakeEngine.last as { samples?: Float32Array }).samples = samples;
    return [
      { start: 0, end: 2.5, speaker: 0 },
      { start: 2.5, end: 6, speaker: 1 },
    ];
  }
}

describe('runDiarization', () => {
  const options = {
    segmentationModel: 'seg/model.int8.onnx',
    embeddingModel: 'emb/model.onnx',
    samples: new Float32Array(16000),
  };

  it('lets the engine count the voices and returns its segments', () => {
    const segments = runDiarization(
      { OfflineSpeakerDiarization: FakeEngine },
      options,
    );
    expect(segments).toEqual([
      { start: 0, end: 2.5, speaker: 0 },
      { start: 2.5, end: 6, speaker: 1 },
    ]);
    const config = FakeEngine.last?.config;
    expect(config.segmentation.pyannote.model).toBe('seg/model.int8.onnx');
    expect(config.embedding.model).toBe('emb/model.onnx');
    // -1: the number of speakers is not known, the engine decides.
    expect(config.clustering.numClusters).toBe(-1);
    expect(config.clustering.threshold).toBeGreaterThan(0);
    expect(FakeEngine.last?.samples).toBe(options.samples);
  });

  it('can be told how many voices there are', () => {
    runDiarization(
      { OfflineSpeakerDiarization: FakeEngine },
      { ...options, numSpeakers: 3 },
    );
    expect(FakeEngine.last?.config.clustering.numClusters).toBe(3);
  });

  it('refuses an engine that wants a different sample rate', () => {
    class Odd extends FakeEngine {
      sampleRate = 8000;
    }
    expect(() =>
      runDiarization({ OfflineSpeakerDiarization: Odd }, options),
    ).toThrow(/16000/);
  });
});

describe('voicePrints', () => {
  // A fake engine whose "print" is just how much audio it was given.
  const sherpa = {
    SpeakerEmbeddingExtractor: class {
      createStream() {
        const s = {
          n: 0,
          acceptWaveform(w: { samples: Float32Array }) {
            s.n += w.samples.length;
          },
          inputFinished() {},
        };
        return s;
      }
      compute(s: { n: number }) {
        return Float32Array.from([s.n / SPEAKER_SAMPLE_RATE]);
      }
    },
  };

  it('prints each voice from its own stretches, skipping very short ones', () => {
    const prints = voicePrints(
      sherpa as unknown as SherpaPrints,
      'm',
      new Float32Array(16000 * 100),
      [
        { start: 0, end: 4, speaker: 0 },
        { start: 5, end: 6, speaker: 1 },
        { start: 10, end: 60, speaker: 2 },
      ],
    );
    expect(prints).toEqual({ '0': [4], '2': [MAX_PRINT_SECONDS] });
  });
});
