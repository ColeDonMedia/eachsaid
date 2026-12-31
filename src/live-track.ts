// Live segmenter for one side of the call. Feed it 16 kHz audio as it arrives;
// it reports unfinished text ("partial") while someone talks and a finished
// line ("final") at each pause, then starts a fresh stream so nothing grows
// over a long call. Times come from the samples fed, never the wall clock, so
// both sides share the recording's own timebase.
import { AutoGain } from './auto-gain';
import type { CaptionMessage, Side } from './caption-board';
import { joinSplitWords } from './tidy-text';

const RATE = 16000;
const LEAD_IN = new Float32Array(RATE / 2); // the model drops first words without ~0.5 s of quiet

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Recognizer = any;

export class LiveTrack {
  private stream: Recognizer;
  private clockSamples = 0;
  private readonly gain = new AutoGain();
  private lastText = '';
  private segmentStartSec: number | null = null;

  constructor(
    private readonly recognizer: Recognizer,
    private readonly side: Side,
    private readonly emit: (message: CaptionMessage) => void,
    // Tidies a finished line (punctuation, capitals). Unfinished text stays as heard.
    private readonly polish: (text: string) => string = (t) => t,
  ) {
    this.stream = this.freshStream();
  }

  // Text of the line being spoken right now ('' between lines).
  heldText(): string {
    return this.lastText;
  }

  // atSec: when this block began on the audio device's own clock. Blocks that
  // never arrived then leave a gap instead of shifting every later caption
  // time. Without it, time is counted from the samples fed.
  feed(raw: Float32Array, atSec?: number): void {
    if (atSec !== undefined) this.clockSamples = Math.round(atSec * RATE);
    const samples = this.gain.process(raw);
    this.stream.acceptWaveform({ sampleRate: RATE, samples });
    this.clockSamples += samples.length;
    while (this.recognizer.isReady(this.stream))
      this.recognizer.decode(this.stream);

    const now = this.clockSamples / RATE;
    const text = joinSplitWords(
      this.recognizer.getResult(this.stream).text.trim(),
    );
    if (text && this.segmentStartSec === null) this.segmentStartSec = now;
    if (text && text !== this.lastText) {
      this.emit({
        type: 'partial',
        side: this.side,
        text,
        startSec: this.segmentStartSec ?? now,
        endSec: now,
      });
    }
    this.lastText = text;

    if (this.recognizer.isEndpoint(this.stream)) {
      if (text) {
        this.emit({
          type: 'final',
          side: this.side,
          text: this.polish(text),
          startSec: this.segmentStartSec ?? now,
          endSec: now,
        });
      }
      this.recognizer.reset(this.stream);
      this.stream.acceptWaveform({ sampleRate: RATE, samples: LEAD_IN });
      this.lastText = '';
      this.segmentStartSec = null;
    }
  }

  // Stop was pressed: finish the line being spoken instead of dropping it.
  flush(): void {
    // The quiet tail lets the model hear the end of the last word.
    this.stream.acceptWaveform({ sampleRate: RATE, samples: LEAD_IN });
    while (this.recognizer.isReady(this.stream))
      this.recognizer.decode(this.stream);
    const text = joinSplitWords(
      this.recognizer.getResult(this.stream).text.trim(),
    );
    const now = this.clockSamples / RATE;
    if (text) {
      this.emit({
        type: 'final',
        side: this.side,
        text: this.polish(text),
        startSec: this.segmentStartSec ?? now,
        endSec: now,
      });
    }
    this.stream = this.freshStream();
    this.lastText = '';
    this.segmentStartSec = null;
  }

  private freshStream(): Recognizer {
    const stream = this.recognizer.createStream();
    stream.acceptWaveform({ sampleRate: RATE, samples: LEAD_IN });
    return stream;
  }
}
