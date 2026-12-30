// How long each side spoke in one call, from the transcript's line times.
// Approximate: a line's time includes the short pauses inside it.
import { formatElapsed } from './format-time';
import type { CaptionLine } from './caption-board';

export type TalkTime = { you: number; others: number };

// Live lines are cut at 15 s. Longer ones are cloud transcription pieces
// (about a minute, whether or not anyone spoke), so no figure can be given.
const MAX_LINE_SEC = 20;

export function talkTime(lines: CaptionLine[]): TalkTime | null {
  if (!lines.length) return null;
  if (lines.some((l) => l.endSec - l.startSec > MAX_LINE_SEC)) return null;
  const total = (side: CaptionLine['side']) => {
    let sum = 0;
    let until = 0;
    for (const l of lines
      .filter((l) => l.side === side)
      .sort((a, b) => a.startSec - b.startSec)) {
      sum += Math.max(0, l.endSec - Math.max(l.startSec, until));
      until = Math.max(until, l.endSec);
    }
    return Math.round(sum);
  };
  const both = { you: total('you'), others: total('others') };
  return both.you + both.others > 0 ? both : null;
}

export function talkTimeText({ you, others }: TalkTime): string {
  const share = Math.round((you / (you + others)) * 100);
  return `Talk time (approximate): You ${formatElapsed(you)} (${share}%), Others ${formatElapsed(others)} (${100 - share}%).`;
}
