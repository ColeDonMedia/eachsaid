// Speech engine core: reads a wav, converts it to 16 kHz, runs the local
// sherpa-onnx recogniser and measures word error. No network, no Electron:
// the same code runs in the speech worker process and in the unit tests.

export type Wav = { sampleRate: number; samples: Float32Array };

// Reads a 16-bit mono PCM wav. sherpa's own readWave returns an "external
// buffer", which Electron forbids, so the file is parsed here.
export function parseWav(bytes: Buffer): Wav {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Not a wav file.');
  }
  let at = 12;
  let rate = 0;
  let channels = 0;
  let bits = 0;
  while (at + 8 <= bytes.length) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      channels = bytes.readUInt16LE(at + 10);
      rate = bytes.readUInt32LE(at + 12);
      bits = bytes.readUInt16LE(at + 22);
    } else if (id === 'data') {
      if (channels !== 1) throw new Error('The wav must be mono.');
      if (bits !== 16) throw new Error('The wav must be 16-bit.');
      const end = Math.min(bytes.length, at + 8 + size);
      const count = Math.floor((end - at - 8) / 2);
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        samples[i] = bytes.readInt16LE(at + 8 + i * 2) / 32768;
      }
      return { sampleRate: rate, samples };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('The wav has no sound data.');
}

// Linear resampling to the 16 kHz the speech model expects.
export function resampleTo16k(
  samples: Float32Array,
  sampleRate: number,
): Float32Array {
  if (sampleRate === 16000) return samples;
  const ratio = sampleRate / 16000;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, samples.length - 1);
    out[i] = samples[lo] + (samples[hi] - samples[lo]) * (pos - lo);
  }
  return out;
}

// Word error rate: word-level edit distance divided by the reference length,
// ignoring case and punctuation.
export function wordErrorRate(reference: string, heard: string): number {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9' ]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const a = words(reference);
  const b = words(heard);
  if (a.length === 0) return b.length === 0 ? 0 : 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return Math.min(1, prev[b.length] / a.length);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sherpa = any;

export function createRecognizer(
  sherpa: Sherpa,
  modelDir: string,
  threads: number,
  options: { endpoint?: boolean } = {},
): Sherpa {
  const file = (name: string) => `${modelDir}/${name}`;
  return new sherpa.OnlineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: file('encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx'),
        decoder: file('decoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx'),
        joiner: file('joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx'),
      },
      tokens: file('tokens.txt'),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
    decodingMethod: 'greedy_search',
    // Live captions: a pause of 0.8 s after speech ends a line; speech with no
    // pause is cut into a line every 15 s so text never piles up.
    enableEndpoint: options.endpoint ? 1 : 0,
    rule1MinTrailingSilence: 2.4,
    rule2MinTrailingSilence: 0.8,
    rule3MinUtteranceLength: 15,
  });
}

// Whole-file transcription. Audio is fed in 100 ms pieces, then half a second
// of silence flushes the last words (the model needs that lead-out).
export function transcribeSamples(
  recognizer: Sherpa,
  samples: Float32Array,
  sampleRate: number,
): string {
  const resampled = resampleTo16k(samples, sampleRate);
  // The model drops the first words unless it hears ~0.5 s of quiet first.
  const audio = new Float32Array(8000 + resampled.length);
  audio.set(resampled, 8000);
  const stream = recognizer.createStream();
  const piece = 1600;
  for (let i = 0; i < audio.length; i += piece) {
    stream.acceptWaveform({
      sampleRate: 16000,
      samples: audio.slice(i, i + piece),
    });
    while (recognizer.isReady(stream)) recognizer.decode(stream);
  }
  stream.acceptWaveform({ sampleRate: 16000, samples: new Float32Array(8000) });
  while (recognizer.isReady(stream)) recognizer.decode(stream);
  return recognizer.getResult(stream).text.trim();
}
