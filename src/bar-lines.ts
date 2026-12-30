// Chooses which caption lines the small subtitle bar shows: the newest
// finished lines plus whatever is being said right now.
import type { CaptionLine, Side } from './caption-board';

export type BarLine = CaptionLine & { live: boolean };

export function pickBarLines(
  lines: CaptionLine[],
  partials: Partial<Record<Side, CaptionLine>>,
  max: number,
  pinned?: CaptionLine | null,
): BarLine[] {
  const live: BarLine[] = (['others', 'you'] as const)
    .map((side) => partials[side])
    .filter((p): p is CaptionLine => !!p)
    .map((p) => ({ ...p, live: true }));
  const room = Math.max(0, max - live.length);
  const rest = lines.filter(
    (x) => x.side !== pinned?.side || x.startSec !== pinned?.startSec,
  );
  const done: BarLine[] = (room ? rest.slice(-room) : []).map((x) => ({
    ...x,
    live: false,
  }));
  return [...done, ...live];
}

// Captions show what is being said now: a long line loses its oldest words.
export function newestWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const tail = text.slice(-max);
  // Drop the first word only if the cut went through it.
  const whole = text[text.length - max - 1] === ' ';
  return `…${whole ? tail : tail.slice(tail.indexOf(' ') + 1)}`;
}

// Calls `quiet` once nothing has been heard for `ms`.
export class QuietTimer {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ms: number,
    private readonly quiet: () => void,
  ) {}

  heard(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.quiet, this.ms);
  }
}

// What to pin out of a long caption: its last question, if it has one. A dot
// inside a word or number ("Node.js", "2.5") does not end a sentence, and a
// question of only a word or two ("Smith?") keeps the sentence before it.
export function lastQuestion(text: string): string {
  const sentences = text.split(/(?<=[.?!])\s+/);
  const at = sentences.findLastIndex((s) => s.endsWith('?'));
  if (at < 0) return text;
  const short = sentences[at].split(' ').length < 3;
  return sentences.slice(short && at > 0 ? at - 1 : at, at + 1).join(' ');
}

// The pinned words. Never shortened from the front: keeping the whole question
// in view is the point. A line pinned by hand is kept as it was said.
export function pinText(pinned: { text: string; manual: boolean }): string {
  return pinned.manual ? pinned.text : lastQuestion(pinned.text);
}
