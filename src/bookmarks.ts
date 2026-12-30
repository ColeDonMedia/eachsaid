// Moments marked during a call: bookmarks.jsonl in the call's folder, one line
// per press, appended at once so a crash keeps them. Kept out of the transcript
// file so re-transcribing a call does not lose them.
import fs from 'node:fs';
import path from 'node:path';

const FILE = 'bookmarks.jsonl';

export function addBookmark(dir: string, sec: number): void {
  if (!Number.isFinite(sec) || sec < 0) return;
  fs.appendFileSync(
    path.join(dir, FILE),
    `${JSON.stringify({ sec: Math.floor(sec) })}\n`,
  );
}

// Seconds into the call, oldest first. Never throws.
export function readBookmarks(dir: string): number[] {
  let raw: string;
  try {
    raw = fs.readFileSync(path.join(dir, FILE), 'utf8');
  } catch {
    return [];
  }
  const found = new Set<number>();
  for (const line of raw.split('\n')) {
    try {
      const sec: unknown = (JSON.parse(line) as { sec?: unknown }).sec;
      if (typeof sec === 'number' && Number.isFinite(sec) && sec >= 0)
        found.add(Math.floor(sec));
    } catch {
      // A damaged or empty line is skipped.
    }
  }
  return [...found].sort((a, b) => a - b);
}
