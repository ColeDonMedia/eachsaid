// Correcting live captions with the bigger speech model: a short memory of one
// side's recent sound, and the handling of the worker that re-hears each
// finished line. No Electron imports, so both are tested without the app.

const RATE = 16000;
const KEEP = RATE * 30; // lines are cut at 15 s, so this is room to spare
const LEAD_SEC = 1.5; // a line's start time is when its first word appeared

export class LineAudio {
  private readonly ring = new Float32Array(KEEP);
  private end = 0; // samples since the recording began

  // atSec: the audio device's own clock, as for live captions.
  add(samples: Float32Array, atSec?: number): void {
    const at = atSec === undefined ? this.end : Math.round(atSec * RATE);
    // Sound that never arrived reads as silence, not as what was there before.
    for (let i = Math.max(this.end, at - KEEP); i < at; i++)
      this.ring[i % KEEP] = 0;
    for (let i = 0; i < samples.length; i++)
      this.ring[(at + i) % KEEP] = samples[i];
    this.end = at + samples.length;
  }

  take(fromSec: number, toSec: number): Float32Array {
    const from = Math.max(0, this.end - KEEP, Math.round(fromSec * RATE));
    const to = Math.min(this.end, Math.round(toSec * RATE));
    const cut = new Float32Array(Math.max(0, to - from));
    for (let i = 0; i < cut.length; i++) cut[i] = this.ring[(from + i) % KEEP];
    return cut;
  }
}

type Side = 'you' | 'others';
export type FixWorker = {
  postMessage(message: unknown): void;
  kill(): unknown;
  on(event: 'message', listener: (message: unknown) => void): unknown;
};

// One worker per recording: it holds about a gigabyte, so it is closed when
// the recording ends.
export class LineFixer {
  private worker: FixWorker | null = null;
  private lastEnd: Partial<Record<Side, number>> = {};

  constructor(
    private readonly onMessage: (message: unknown) => void,
    private readonly now: () => number = Date.now,
  ) {}

  start(spawn: () => FixWorker): void {
    this.stop();
    const made = spawn();
    this.worker = made;
    made.on('message', (m) => {
      if (made === this.worker) this.onMessage(m);
    });
  }

  send(message: unknown): void {
    this.worker?.postMessage(message);
  }

  line(line: { side: Side; startSec: number; endSec: number }): void {
    if (!this.worker) return;
    const { side, startSec, endSec } = line;
    const fromSec = Math.max(this.lastEnd[side] ?? 0, startSec - LEAD_SEC);
    this.lastEnd[side] = endSec;
    this.send({
      type: 'line',
      side,
      startSec,
      endSec,
      fromSec,
      sentAt: this.now(),
    });
  }

  stop(): void {
    const old = this.worker;
    this.worker = null;
    this.lastEnd = {};
    old?.kill();
  }
}
