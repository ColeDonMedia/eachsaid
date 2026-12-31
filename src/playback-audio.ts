// Clearer playback for a saved call: each side of the recording (you, others)
// is brought to a similar loudness and both are played in both ears. Works on
// a copy in memory; the saved file is never changed. It does not remove noise.

const TARGET_RMS = 0.1;
const MAX_GAIN = 20; // a far voice can arrive about 18 times too quiet
// A side counts as having a voice only if its loud stretches reach this level
// and stand well above its quiet ones. Steady room noise does neither.
const MIN_VOICE = 0.002;
const VOICE_OVER_QUIET = 4;
const BLOCK_SEC = 0.02;
// Loudness is judged over this much before and after, so the gain does not
// jump between words and is already down when a loud voice starts.
const REACH_SEC = 1;
const KNEE = 0.8; // above this the mix is squeezed instead of clipped
const MAX_SECONDS = 3600;
const MAX_BYTES = 33_000_000; // no hour of speech is recorded larger than this
const BYTES_PER_HOUR = 14_500_000; // used when the length was never saved

// Whether making a clearer copy would take more memory than it is safe to use.
export function tooLong(bytes: number, seconds: number | null): boolean {
  if (seconds === null) return bytes > BYTES_PER_HOUR;
  return seconds > MAX_SECONDS || bytes > MAX_BYTES;
}

// How much to turn one side up or down at each sample. A side with no clear
// voice is left exactly as it was.
function gains(side: Float32Array, rate: number): (i: number) => number {
  const size = Math.round(rate * BLOCK_SEC);
  const rms = new Float32Array(Math.ceil(side.length / size));
  for (let b = 0; b < rms.length; b++) {
    const end = Math.min(side.length, (b + 1) * size);
    let sum = 0;
    for (let i = b * size; i < end; i++) sum += side[i] * side[i];
    rms[b] = Math.sqrt(sum / (end - b * size));
  }
  const sorted = rms.slice().sort();
  const at = (part: number) => sorted[Math.floor((sorted.length - 1) * part)];
  const voice = sorted.length ? at(0.98) : 0;
  if (voice < MIN_VOICE || voice < at(0.1) * VOICE_OVER_QUIET) return () => 1;

  const reach = Math.round(REACH_SEC / BLOCK_SEC);
  const gain = rms.map((_, b) => {
    // Never far more than the voice itself gets, so a pause stays a pause.
    let loudest = voice / 2;
    const last = Math.min(rms.length - 1, b + reach);
    for (let n = Math.max(0, b - reach); n <= last; n++)
      loudest = Math.max(loudest, rms[n]);
    return Math.min(MAX_GAIN, TARGET_RMS / loudest);
  });
  // The gain slides from one block's value to the next, so there are no clicks.
  return (i) => {
    const where = i / size - 0.5;
    const from = Math.max(0, Math.floor(where));
    const to = Math.min(gain.length - 1, from + 1);
    const part = Math.min(1, Math.max(0, where - from));
    return gain[from] + (gain[to] - gain[from]) * part;
  };
}

const soften = (v: number) => {
  const size = Math.abs(v);
  if (size <= KNEE) return v;
  const room = 1 - KNEE;
  return Math.sign(v) * (KNEE + room * Math.tanh((size - KNEE) / room));
};

export function clearerMix(
  you: Float32Array,
  others: Float32Array,
  rate: number,
): Float32Array {
  const a = gains(you, rate);
  const b = gains(others, rate);
  const mix = new Float32Array(Math.max(you.length, others.length));
  for (let i = 0; i < mix.length; i++)
    mix[i] = soften(
      (i < you.length ? you[i] * a(i) : 0) +
        (i < others.length ? others[i] * b(i) : 0),
    );
  return mix;
}

// Mono 16-bit WAV, which the audio player reads and can seek in.
export function toWav(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return bytes;
}
