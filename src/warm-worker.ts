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
  // How often the engine was restarted during this call.
  private restarts = 0;
  // Ends a finish() that is waiting for the last words.
  private flushed: (() => void) | null = null;
  private finishing: { call: number; done: Promise<boolean> } | null = null;

  constructor(
    // Starts a worker and tells it to load its model.
    private readonly spawn: () => WorkerLike,
    private readonly onMessage: (message: WorkerMessage) => void,
  ) {}

  warm(): void {
    if (!this.worker) this.make();
  }

  private make(): void {
    const made = this.spawn();
    this.worker = made;
    this.broken = false;
    made.on('message', (m) => {
      if (made !== this.worker) return;
      if (m.type === 'flushed') {
        if (m.call === this.call) this.flushed?.();
      } else if (this.live) {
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
      if (!this.live) return;
      const again = this.restarts < 2;
      this.onMessage({
        type: 'error',
        error: again ? 'restarting' : 'The caption engine stopped.',
      });
      if (again) {
        this.restarts++;
        this.make();
        // make() set this.worker to the new one.
        (this.worker as WorkerLike | null)?.postMessage({
          type: 'reset',
          call: this.call,
        });
      }
      // Nothing left to wait for.
      this.flushed?.();
    });
  }

  start(): void {
    if (this.broken) this.discard();
    this.warm();
    this.live = true;
    this.restarts = 0;
    // Clears what was heard before and numbers this call's captions.
    this.worker?.postMessage({ type: 'reset', call: ++this.call });
  }

  send(message: unknown): void {
    if (this.live) this.worker?.postMessage(message);
  }

  // Stops after the line being spoken has come back, or after timeoutMs.
  // False: a newer call has started meanwhile, so leave its things alone.
  finish(timeoutMs: number): Promise<boolean> {
    if (!this.live || !this.worker || this.broken) {
      this.stop();
      return Promise.resolve(true);
    }
    const call = this.call;
    // A second Stop for the same call waits with the first.
    if (this.finishing?.call === call) return this.finishing.done;
    const finished = new Promise<boolean>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        if (this.flushed === done) this.flushed = null;
        // A newer call may have started while this one was finishing.
        if (call === this.call) this.stop();
        resolve(call === this.call);
      };
      const timer = setTimeout(done, timeoutMs);
      this.flushed = done;
      this.worker?.postMessage({ type: 'flush' });
    });
    this.finishing = { call, done: finished };
    return finished;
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
