// Runs one summary job: the parts go to the engine one at a time through a
// short-lived prompt file (never the command line, which other programs can
// read). Stops on Cancel, and gives way as soon as a recording starts.
import fs from 'node:fs';
import type { CaptionLine } from './caption-board';
import {
  buildPrompt,
  parsePart,
  splitParts,
  type Point,
} from './local-summary';

export type Engine = (promptFile: string) => {
  done: Promise<string>;
  stop: () => void;
};

export type SummaryOutcome =
  | { result: 'ok'; points: Point[] }
  | { result: 'cancelled' | 'recording' | 'failed' | 'unreadable' };

export async function runSummary(job: {
  lines: CaptionLine[];
  numbers: number[];
  promptFile: string;
  engine: Engine;
  recording: () => boolean;
  signal: AbortSignal;
  progress?: (part: number, of: number) => void;
}): Promise<SummaryOutcome> {
  const parts = splitParts(job.lines, job.numbers);
  const points: Point[] = [];
  let read = 0;
  const interrupted = () =>
    job.signal.aborted
      ? ('cancelled' as const)
      : job.recording()
        ? ('recording' as const)
        : null;
  try {
    for (const [i, part] of parts.entries()) {
      const before = interrupted();
      if (before) return { result: before };
      job.progress?.(i + 1, parts.length);
      fs.writeFileSync(job.promptFile, buildPrompt(job.lines, part));
      const run = job.engine(job.promptFile);
      job.signal.addEventListener('abort', run.stop);
      const watch = setInterval(() => job.recording() && run.stop(), 500);
      let reply: string | null = null;
      try {
        reply = await run.done;
      } catch {
        reply = null;
      } finally {
        clearInterval(watch);
        job.signal.removeEventListener('abort', run.stop);
      }
      const after = interrupted();
      if (after) return { result: after };
      if (reply === null) return { result: 'failed' };
      const found = parsePart(reply, job.lines, part);
      if (found) {
        read++;
        points.push(...found);
      }
    }
    points.sort((a, b) => a.line.startSec - b.line.startSec);
    return read ? { result: 'ok', points } : { result: 'unreadable' };
  } finally {
    fs.rmSync(job.promptFile, { force: true });
  }
}
