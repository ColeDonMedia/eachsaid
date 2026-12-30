// Tests for running the on-PC summary: parts run one after another, the prompt
// file never stays behind, and stopping or a new recording ends the job.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CaptionLine } from './caption-board';
import { runSummary, type Engine } from './local-summary-run';

const lines: CaptionLine[] = Array.from({ length: 300 }, (_, i) => ({
  side: 'you',
  text: `I WILL SEND THE REPORT ${'word '.repeat(8)}`,
  startSec: i * 5,
  endSec: i * 5 + 2,
}));

let dir = '';
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-sum-'))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const answering: Engine = (promptFile) => {
  const first = /\n(\d+) \[/.exec(fs.readFileSync(promptFile, 'utf8'))![1];
  return {
    done: Promise.resolve(
      JSON.stringify({ summary: [{ text: 'Report', line: Number(first) }] }),
    ),
    stop: () => undefined,
  };
};

const base = () => ({
  lines,
  numbers: lines.map((_, i) => i + 1),
  promptFile: path.join(dir, 'prompt.txt'),
  recording: () => false,
  signal: new AbortController().signal,
});

describe('runSummary', () => {
  it('asks once per part, reports progress and removes the prompt file', async () => {
    const seen: [number, number][] = [];
    const out = await runSummary({
      ...base(),
      engine: answering,
      progress: (part, of) => seen.push([part, of]),
    });
    expect(out.result).toBe('ok');
    expect(seen.length).toBeGreaterThan(1);
    expect(out.result === 'ok' && out.points).toHaveLength(seen.length);
    expect(fs.existsSync(path.join(dir, 'prompt.txt'))).toBe(false);
  });
  it('lists the points in the order they were said', async () => {
    const out = await runSummary({
      ...base(),
      numbers: [1, 2],
      engine: () => ({
        done: Promise.resolve(
          JSON.stringify({
            summary: [
              { text: 'Report later', line: 2 },
              { text: 'Report', line: 1 },
            ],
          }),
        ),
        stop: () => undefined,
      }),
    });
    expect(out.result === 'ok' && out.points.map((p) => p.line)).toEqual([
      lines[0],
      lines[1],
    ]);
  });
  it('stops the engine when cancelled', async () => {
    const control = new AbortController();
    let stopped = false;
    const job = runSummary({
      ...base(),
      signal: control.signal,
      engine: () => {
        let fail: (e: Error) => void = () => undefined;
        return {
          done: new Promise<string>((_, reject) => (fail = reject)),
          stop: () => {
            stopped = true;
            fail(new Error('stopped'));
          },
        };
      },
    });
    control.abort();
    expect((await job).result).toBe('cancelled');
    expect(stopped).toBe(true);
    expect(fs.existsSync(path.join(dir, 'prompt.txt'))).toBe(false);
  });
  it('gives up when a recording starts', async () => {
    let recording = false;
    const out = await runSummary({
      ...base(),
      recording: () => recording,
      engine: (file) => {
        recording = true;
        return answering(file);
      },
    });
    expect(out.result).toBe('recording');
  });
  it('says so when the engine fails', async () => {
    const out = await runSummary({
      ...base(),
      engine: () => ({
        done: Promise.reject(new Error('crash')),
        stop: () => undefined,
      }),
    });
    expect(out.result).toBe('failed');
  });
});
