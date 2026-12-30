// Proof harness: when CT_SPIKE_OUT is set, transcribe the wav named by
// CT_SPIKE_WAV in the speech worker, write the result to that file and quit.
// Does nothing in normal use. Used by the packaged-app checks.
import { app, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { bundledModelDir } from './model-path';

export function spikeRequested(): boolean {
  return Boolean(process.env.CT_SPIKE_OUT);
}

export function runSpike(): void {
  const out = process.env.CT_SPIKE_OUT as string;
  let done = false;
  // Longest stall of the main process while the worker decodes: proves the
  // decoding does not freeze the app.
  let lastTick = Date.now();
  let maxLoopGapMs = 0;
  const ticker = setInterval(() => {
    const now = Date.now();
    maxLoopGapMs = Math.max(maxLoopGapMs, now - lastTick - 20);
    lastTick = now;
  }, 20);
  const finish = (result: object) => {
    if (done) return;
    done = true;
    clearInterval(ticker);
    fs.writeFileSync(
      out,
      JSON.stringify(
        { packaged: app.isPackaged, maxLoopGapMs, ...result },
        null,
        2,
      ),
    );
    app.quit();
  };
  const worker = utilityProcess.fork(
    path.join(__dirname, 'asr-worker.cjs'),
    [],
    { stdio: 'pipe' },
  );
  const log = (chunk: Buffer) => fs.appendFileSync(`${out}.log`, chunk);
  worker.stdout?.on('data', log);
  worker.stderr?.on('data', log);
  // Lets an outside check watch this process for network connections.
  worker.on('spawn', () => fs.writeFileSync(`${out}.pid`, String(worker.pid)));
  const timer = setTimeout(
    () => finish({ ok: false, error: 'timeout 60 s' }),
    60000,
  );
  worker.on('message', (message) => {
    clearTimeout(timer);
    finish(message);
  });
  worker.on('exit', (code) => {
    clearTimeout(timer);
    finish({ ok: false, error: `worker exited with code ${code}` });
  });
  worker.postMessage({
    modelDir: process.env.CT_SPIKE_MODEL ?? bundledModelDir(),
    wavPath: process.env.CT_SPIKE_WAV,
  });
}
