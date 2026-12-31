import { describe, expect, it } from 'vitest';
import { WarmWorker, type WorkerLike, type WorkerMessage } from './warm-worker';

function setup() {
  const made: ReturnType<typeof fake>[] = [];
  const got: WorkerMessage[] = [];
  function fake() {
    const on: Record<string, (m?: unknown) => void> = {};
    const w = {
      sent: [] as unknown[],
      killed: false,
      postMessage: (m: unknown) => w.sent.push(m),
      kill: () => (w.killed = true),
      on: (event: string, fn: (m?: unknown) => void) => (on[event] = fn),
      say: (m: WorkerMessage) => on.message(m),
      die: () => on.exit(),
    };
    return w;
  }
  const warm = new WarmWorker(
    () => {
      const w = fake();
      made.push(w);
      return w as unknown as WorkerLike;
    },
    (m) => got.push(m),
  );
  return { warm, made, got };
}

describe('WarmWorker', () => {
  it('uses the worker loaded ahead of time when a call starts', () => {
    const { warm, made } = setup();
    warm.warm();
    warm.start();
    warm.send('audio');
    expect(made).toHaveLength(1);
    expect(made[0].sent).toEqual([{ type: 'reset', call: 1 }, 'audio']);
  });

  it('takes no audio before a call starts or after it stops', () => {
    const { warm, made } = setup();
    warm.warm();
    warm.send('audio');
    expect(made[0].sent).toEqual([]);
    warm.start();
    warm.stop();
    warm.send('audio');
    expect(made[0].sent).toEqual([{ type: 'reset', call: 1 }]);
  });

  it('keeps the model loaded and drops late captions from the last call', () => {
    const { warm, made, got } = setup();
    warm.start();
    warm.stop();
    warm.start();
    made[0].say({ type: 'caption', call: 1 });
    made[0].say({ type: 'caption', call: 2 });
    expect(got).toEqual([{ type: 'caption', call: 2 }]);
    expect(made).toHaveLength(1);
  });

  it('replaces a worker that reported a failure during a call', () => {
    const { warm, made, got } = setup();
    warm.start();
    made[0].say({ type: 'error', error: 'no model' });
    warm.stop();
    warm.start();
    expect(got.map((m) => m.type)).toEqual(['error']);
    expect(made[0].killed).toBe(true);
    expect(made).toHaveLength(2);
  });

  it('retries at the next call, saying nothing, if loading failed early', () => {
    const { warm, made, got } = setup();
    warm.warm();
    made[0].say({ type: 'error', error: 'no model' });
    expect(got).toEqual([]);
    warm.start();
    expect(made).toHaveLength(2);
  });

  it('reports a worker that dies during a call', () => {
    const { warm, made, got } = setup();
    warm.start();
    made[0].die();
    expect(got.map((m) => m.type)).toEqual(['error']);
  });

  it('takes the last words before it stops listening', async () => {
    const { warm, made, got } = setup();
    warm.start();
    const done = warm.finish(5000);
    expect(made[0].sent.at(-1)).toEqual({ type: 'flush' });
    made[0].say({ type: 'caption', call: 1 });
    made[0].say({ type: 'flushed', call: 1 });
    await done;
    made[0].say({ type: 'caption', call: 1 });
    expect(got).toEqual([{ type: 'caption', call: 1 }]);
  });

  it('gives up on the last words rather than hang Stop', async () => {
    const { warm } = setup();
    warm.start();
    await warm.finish(10);
  });

  it('an old Stop that ends late does not silence the next call', async () => {
    const { warm, made, got } = setup();
    warm.start();
    const done = warm.finish(10);
    warm.start();
    await done;
    made[0].say({ type: 'caption', call: 2 });
    expect(got).toEqual([{ type: 'caption', call: 2 }]);
  });

  it('restarts a worker that died, twice, then says captions stopped', () => {
    const { warm, made, got } = setup();
    warm.start();
    made[0].die();
    made[1].die();
    made[2].die();
    expect(made).toHaveLength(3);
    expect(made[1].sent).toEqual([{ type: 'reset', call: 1 }]);
    expect(got.map((m) => m.error)).toEqual([
      'restarting',
      'restarting',
      'The caption engine stopped.',
    ]);
  });

  it('leaves nothing running when the app quits', () => {
    const { warm, made } = setup();
    warm.warm();
    warm.quit();
    expect(made[0].killed).toBe(true);
    expect(made).toHaveLength(1);
  });
});

describe('two Stops close together', () => {
  it('both finish when the last words arrive', async () => {
    const { warm, made } = setup();
    warm.start();
    const first = warm.finish(60_000);
    const second = warm.finish(60_000);
    made[0].say({ type: 'flushed', call: 1 });
    expect(await Promise.all([first, second])).toEqual([true, true]);
  });

  it('says so when a newer call has started meanwhile', async () => {
    const { warm } = setup();
    warm.start();
    const done = warm.finish(10);
    warm.start();
    expect(await done).toBe(false);
  });
});
