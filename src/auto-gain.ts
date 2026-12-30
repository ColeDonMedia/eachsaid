// Automatic level for the speech model: a quiet far-end voice (low call volume,
// quiet speaker) is lifted to a level the model can read; normal or loud audio
// is left alone. Measured on this PC: the system sound arrived 50 times quieter
// than the source and the model lost whole phrases until it was boosted.
const TARGET_RMS = 0.05;
const MAX_GAIN = 40; // beyond this room noise would be lifted into "speech"
const FLOOR_RMS = 0.0005; // quieter than this counts as silence, not boosted further
// Per 2048 samples (0.13 s), scaled to the block actually given: the remembered
// loudness falls to a third in about 2.5 s.
const RELEASE = 0.95;
const RELEASE_SAMPLES = 2048;
const START_LEVEL = 0.002; // assume a quiet source until the first blocks say otherwise

export class AutoGain {
  private level = START_LEVEL;

  process(samples: Float32Array): Float32Array {
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / Math.max(1, samples.length));
    // Loud sounds are remembered at once; the memory then fades slowly, so the
    // gain does not pump up and down between words.
    const release = RELEASE ** (samples.length / RELEASE_SAMPLES);
    this.level = Math.max(rms, this.level * release);
    const gain = Math.min(
      MAX_GAIN,
      Math.max(1, TARGET_RMS / Math.max(this.level, FLOOR_RMS)),
    );
    return samples.map((v) => Math.max(-1, Math.min(1, v * gain)));
  }
}
