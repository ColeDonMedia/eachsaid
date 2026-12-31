// The saved transcript of a call: transcript.jsonl in the call's folder, one
// JSON line per finished caption, appended as it happens so a crash loses at
// most the last line. Reading replays the lines through the live caption board,
// so the saved text matches what was shown (echoes of the speakers dropped).
import fs from 'node:fs';
import path from 'node:path';
import {
  CaptionBoard,
  type CaptionLine,
  type CaptionMessage,
} from './caption-board';
import { correct } from './corrections';

const TRANSCRIPT_FILE = 'transcript.jsonl';

export function appendFinal(dir: string, message: CaptionMessage): void {
  if (message.type !== 'final' || !message.text.trim()) return;
  const { side, text, startSec, endSec } = message;
  fs.appendFileSync(
    path.join(dir, TRANSCRIPT_FILE),
    `${JSON.stringify({ side, text, startSec, endSec })}\n`,
  );
}

// A question that was pinned in the subtitle bar: one small line naming the
// caption (side and start second), so the mark survives without rewriting the
// caption line itself.
export function appendPin(
  dir: string,
  line: { side: 'you' | 'others'; startSec: number },
): void {
  fs.appendFileSync(
    path.join(dir, TRANSCRIPT_FILE),
    `${JSON.stringify({ pinned: { side: line.side, startSec: line.startSec } })}\n`,
  );
}

// The bigger model's words for a line already saved. The line as first heard
// stays in the file.
export function appendRevision(dir: string, message: CaptionMessage): void {
  if (message.type !== 'revised' || !message.text.trim()) return;
  const { side, text, startSec } = message;
  fs.appendFileSync(
    path.join(dir, TRANSCRIPT_FILE),
    `${JSON.stringify({ revised: { side, text, startSec } })}\n`,
  );
}

export type SavedLine = CaptionLine & { pinned?: boolean };

function isLine(value: unknown): value is CaptionLine {
  const v = value as Record<string, unknown> | null;
  return (
    !!v &&
    (v.side === 'you' || v.side === 'others') &&
    typeof v.text === 'string' &&
    typeof v.startSec === 'number' &&
    typeof v.endSec === 'number'
  );
}

// Never throws: a missing file is an empty transcript, a damaged line is
// skipped and counted so the screen can say so.
export function readTranscript(dir: string): {
  lines: SavedLine[];
  damaged: number;
} {
  let raw: string;
  try {
    raw = fs.readFileSync(path.join(dir, TRANSCRIPT_FILE), 'utf8');
  } catch {
    return { lines: [], damaged: 0 };
  }
  const board = new CaptionBoard(Number.MAX_SAFE_INTEGER);
  let damaged = 0;
  const messages: CaptionMessage[] = [];
  const pins: string[] = [];
  for (const text of raw.split('\n')) {
    if (!text.trim()) continue;
    try {
      const parsed: unknown = JSON.parse(text);
      const pin = (
        parsed as { pinned?: { side?: unknown; startSec?: unknown } } | null
      )?.pinned;
      if (pin && typeof pin.startSec === 'number') {
        pins.push(`${String(pin.side)}|${pin.startSec}`);
        continue;
      }
      const fix = (parsed as { revised?: unknown } | null)?.revised;
      if (fix) {
        const better = { ...fix, endSec: 0 };
        if (!isLine(better)) throw new Error('not a caption');
        messages.push({ ...better, type: 'revised' });
        continue;
      }
      if (!isLine(parsed)) throw new Error('not a caption');
      messages.push({ ...parsed, type: 'final' });
    } catch {
      damaged++;
    }
  }
  board.load(messages);
  // The correction list changes what is shown; the file keeps what was heard.
  const lines: SavedLine[] = board.lines.map((l) => ({
    ...l,
    text: correct(l.text),
    ...(pins.includes(`${l.side}|${l.startSec}`) ? { pinned: true } : {}),
  }));
  return { lines, damaged };
}
