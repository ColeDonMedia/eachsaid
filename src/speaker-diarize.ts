// Voice separation for the other side of a call. Wraps the sherpa-onnx speaker
// engine (segmentation + voice-fingerprint models) so the rest of the app only
// sees plain segments, and converts audio between the formats it travels in.
// The engine module is passed in, so tests use a fake one and need no models.
import type { SpeakerSegment } from './speaker-labels';

// Both speaker models are trained on 16 kHz audio.
export const SPEAKER_SAMPLE_RATE = 16000;
// Longer calls are not labelled: the audio has to be decoded in memory first.
export const MAX_CALL_SECONDS = 3600;

// How alike two voices must be to count as one. Higher merges more voices.
// 0.5 is the value the sherpa-onnx examples use; it is a starting point, not a
// measured optimum for real English calls.
const CLUSTER_THRESHOLD = 0.5;

export function float32ToPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return out;
}

// Reads little-endian 16-bit samples from bytes. Copies first, because a slice
// of a bigger buffer may start at an odd offset that Int16Array refuses.
export function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const count = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, count * 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}

type Engine = {
  sampleRate: number;
  process(samples: Float32Array): SpeakerSegment[];
};

export type SherpaSpeakers = {
  OfflineSpeakerDiarization: new (config: unknown) => Engine;
};

export type DiarizeOptions = {
  segmentationModel: string;
  embeddingModel: string;
  samples: Float32Array; // 16 kHz mono, the other side's channel only
  numSpeakers?: number; // leave out to let the engine count the voices
};

export function runDiarization(
  sherpa: SherpaSpeakers,
  options: DiarizeOptions,
): SpeakerSegment[] {
  const engine = new sherpa.OfflineSpeakerDiarization({
    segmentation: {
      pyannote: { model: options.segmentationModel },
      numThreads: 1,
      debug: 0,
      provider: 'cpu',
    },
    embedding: {
      model: options.embeddingModel,
      numThreads: 1,
      debug: 0,
      provider: 'cpu',
    },
    clustering: {
      numClusters: options.numSpeakers ?? -1,
      threshold: CLUSTER_THRESHOLD,
    },
    minDurationOn: 0.3,
    minDurationOff: 0.5,
  });
  if (engine.sampleRate !== SPEAKER_SAMPLE_RATE) {
    throw new Error(
      `The speaker engine wants ${engine.sampleRate} Hz audio, not ${SPEAKER_SAMPLE_RATE} Hz.`,
    );
  }
  return engine.process(options.samples).map((s) => ({
    start: s.start,
    end: s.end,
    speaker: s.speaker,
  }));
}

// How much of one voice goes into its voiceprint, and the least worth using.
export const MAX_PRINT_SECONDS = 30;
const MIN_PRINT_SECONDS = 2;

type Stream = {
  acceptWaveform(w: { sampleRate: number; samples: Float32Array }): void;
  inputFinished(): void;
};

export type SherpaPrints<S extends Stream = Stream> = {
  SpeakerEmbeddingExtractor: new (config: unknown) => {
    createStream(): S;
    compute(stream: S, externalBuffer?: boolean): Float32Array;
  };
};

// One voiceprint for each voice the engine found, keyed by its voice id.
export function voicePrints<S extends Stream>(
  sherpa: SherpaPrints<S>,
  model: string,
  samples: Float32Array,
  segments: SpeakerSegment[],
): Record<string, number[]> {
  const extractor = new sherpa.SpeakerEmbeddingExtractor({
    model,
    numThreads: 1,
    debug: 0,
    provider: 'cpu',
  });
  const prints: Record<string, number[]> = {};
  for (const voice of new Set(segments.map((s) => s.speaker))) {
    const stream = extractor.createStream();
    let used = 0;
    const most = MAX_PRINT_SECONDS * SPEAKER_SAMPLE_RATE;
    for (const s of segments.filter((x) => x.speaker === voice)) {
      const from = Math.floor(s.start * SPEAKER_SAMPLE_RATE);
      const part = samples.subarray(
        from,
        Math.min(Math.floor(s.end * SPEAKER_SAMPLE_RATE), from + most - used),
      );
      if (part.length === 0) continue;
      stream.acceptWaveform({ sampleRate: SPEAKER_SAMPLE_RATE, samples: part });
      used += part.length;
      if (used >= most) break;
    }
    if (used < MIN_PRINT_SECONDS * SPEAKER_SAMPLE_RATE) continue;
    stream.inputFinished();
    // false: copy the numbers, Electron refuses buffers owned by the engine.
    prints[String(voice)] = Array.from(extractor.compute(stream, false));
  }
  return prints;
}
