// Keeps one speech worker loaded before it is needed, because loading the model
// takes about 5 seconds. After a call it is told to forget what it heard, so
// nothing carries over to the next.
export type WorkerMessage = {
  type: string;
  caption?: unknown;
  error?: string;
  // Which call a caption belongs to.
  call?: number;
};

export type WorkerLike = {
  postMessage(message: unknown): void;
  kill(): unknown;
  on(event: 'message', listener: (m: WorkerMessage) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
};

export class WarmWorker {
  private worker: WorkerLike | null = null;
  private live = false;
  private call = 0;
  // A worker that reported a failure is replaced at the end of the call.
  private broken = false;

  constructor(
    // Starts a worker and tells it to load its model.
    private readonly spawn: () => WorkerLike,
    private readonly onMessage: (message: WorkerMessage) => void,
  ) {}

  warm(): void {
    if (this.worker) return;
    const made = this.spawn();
    this.worker = made;
    this.broken = false;
    made.on('message', (m) => {
      if (made !== this.worker) return;
      if (this.live) {
        // Late captions from the call before must not reach this one.
        if (m.type === 'caption' && m.call !== this.call) return;
        if (m.type === 'error') this.broken = true;
        this.onMessage(m);
      }
      // Failed before any call: drop it, so the next call tries again and
      // the failure is shown then.
      else if (m.type === 'error') this.discard();
    });
    made.on('exit', () => {
      if (made !== this.worker) return;
      this.worker = null;
      if (this.live)
        this.onMessage({ type: 'error', error: 'The caption engine stopped.' });
    });
  }

  start(): void {
    if (this.broken) this.discard();
    this.warm();
    this.live = true;
    // Clears what was heard before and numbers this call's captions.
    this.worker?.postMessage({ type: 'reset', call: ++this.call });
  }

  send(message: unknown): void {
    if (this.live) this.worker?.postMessage(message);
  }

  stop(): void {
    if (!this.live) return;
    this.live = false;
    if (this.broken) this.discard();
    this.warm();
  }

  quit(): void {
    this.live = false;
    this.discard();
  }

  private discard(): void {
    const old = this.worker;
    this.worker = null;
    old?.kill();
  }
}
