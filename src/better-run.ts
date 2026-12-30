// Saving the improved transcript (the original is kept and can be brought
// back) and watching the worker that makes it. No Electron imports, so all of
// it is tested without the app.
import fs from 'node:fs';
import path from 'node:path';
import { carryPins } from './better-transcript';
import type { CaptionLine } from './caption-board';
import { LOCAL_BACKUP, saveCloudTranscript } from './cloud-transcribe-run';
import { appendPin, readTranscript } from './transcript-store';

export function saveBetterTranscript(
  dir: string,
  lines: CaptionLine[],
): boolean {
  const old = readTranscript(dir).lines;
  if (!saveCloudTranscript(dir, lines)) return false;
  for (const line of carryPins(old, lines))
    if (line.pinned) appendPin(dir, line);
  return true;
}

export const hasOriginal = (dir: string): boolean =>
  fs.existsSync(path.join(dir, LOCAL_BACKUP));

export function restoreOriginal(dir: string): boolean {
  if (!hasOriginal(dir)) return false;
  // Moved, not copied: the backup is now the transcript, so there is nothing
  // left to bring back.
  fs.renameSync(
    path.join(dir, LOCAL_BACKUP),
    path.join(dir, 'transcript.jsonl'),
  );
  fs.rmSync(path.join(dir, 'speakers.json'), { force: true });
  return true;
}

export type BetterWorker = {
  on(event: 'message', listener: (message: WorkerReply) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  kill(): unknown;
};
export type WorkerReply =
  | { type: 'progress'; done: number; of: number }
  | { type: 'done'; lines: CaptionLine[] }
  | { type: 'error'; error: string };
export type BetterResult =
  | { result: 'ok'; lines: CaptionLine[] }
  | { result: 'failed' | 'cancelled' | 'recording' };

export function watchWorker(
  worker: BetterWorker,
  options: {
    recording: () => boolean;
    signal: AbortSignal;
    progress: (done: number, of: number) => void;
  },
): Promise<BetterResult> {
  return new Promise((resolve) => {
    let over = false;
    const end = (answer: BetterResult) => {
      if (over) return;
      over = true;
      options.signal.removeEventListener('abort', cancel);
      worker.kill();
      resolve(answer);
    };
    const cancel = () => end({ result: 'cancelled' });
    options.signal.addEventListener('abort', cancel);
    worker.on('message', (m) => {
      if (m.type === 'progress') {
        // A call being recorded comes first: it needs the processor.
        if (options.recording()) end({ result: 'recording' });
        else options.progress(m.done, m.of);
      } else if (m.type === 'done') end({ result: 'ok', lines: m.lines });
      else end({ result: 'failed' });
    });
    worker.on('exit', () => end({ result: 'failed' }));
  });
}
