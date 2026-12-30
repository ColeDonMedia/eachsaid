// The caption board: merges the live captions of both sides in time order and
// hides a "You" line that is only the other side's voice coming back through
// the speakers. Pure logic with no screen code, so it is tested without hardware.

export type Side = 'you' | 'others';
export type Span = { text: string; startSec: number; endSec: number };
export type CaptionLine = Span & { side: Side };
// 'revised': better words for a finished line, from the bigger model.
export type CaptionMessage = Span & {
  type: 'partial' | 'final' | 'revised';
  side: Side;
};

const ECHO_WINDOW_SEC = 6; // speaker sound reaches the microphone within this
const ECHO_OVERLAP = 0.6; // share of a You line's words found on the other side
const ECHO_MIN_WORDS = 3; // "yes", "okay" are never judged as echoes
// Live lines end at a pause or the 15 s forced cut. A longer line is a cloud
// transcript piece (about a minute): two people's minutes always share most
// common words, so it is never judged as an echo.
const ECHO_MAX_LINE_SEC = 20;

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

// True when most of a You line's words were also heard from the other side at
// about the same time. Works on text, because acoustic echo can't be tested here.
export function isEcho(you: Span, others: Span[]): boolean {
  if (you.endSec - you.startSec > ECHO_MAX_LINE_SEC) return false;
  const mine = words(you.text);
  if (mine.length < ECHO_MIN_WORDS) return false;
  const pool = new Map<string, number>();
  for (const other of others) {
    if (
      other.endSec < you.startSec - ECHO_WINDOW_SEC ||
      other.startSec > you.endSec + ECHO_WINDOW_SEC
    )
      continue;
    for (const w of words(other.text)) pool.set(w, (pool.get(w) ?? 0) + 1);
  }
  let found = 0;
  for (const w of mine) {
    const left = pool.get(w) ?? 0;
    if (left > 0) {
      found++;
      pool.set(w, left - 1);
    }
  }
  return found / mine.length >= ECHO_OVERLAP;
}

export class CaptionBoard {
  // What to draw: finished lines (oldest first) and each side's unfinished text.
  lines: CaptionLine[] = [];
  partials: { you?: CaptionLine; others?: CaptionLine } = {};
  onChange?: () => void;

  private finals: CaptionLine[] = [];
  private rawPartials: { you?: CaptionLine; others?: CaptionLine } = {};
  // A corrected line's words as first heard. Echoes are judged on those, since
  // the two sides are not corrected at the same moment, or not both at all.
  private readonly heard = new WeakMap<Span, string>();

  constructor(private readonly maxLines = 500) {}

  handle(message: CaptionMessage): void {
    const { type, side, text, startSec, endSec } = message;
    const line: CaptionLine = { side, text, startSec, endSec };
    if (type === 'revised') {
      const old = this.finals.findIndex(
        (l) => l.side === side && l.startSec === startSec,
      );
      if (old < 0 || !text.trim()) return;
      const before = this.finals[old];
      this.finals[old] = { ...before, text };
      this.heard.set(this.finals[old], this.heard.get(before) ?? before.text);
    } else if (type === 'partial') {
      if (text.trim()) this.rawPartials[side] = line;
      else delete this.rawPartials[side];
    } else {
      delete this.rawPartials[side];
      if (text.trim()) {
        this.finals.push(line);
        this.finals.sort((a, b) => a.startSec - b.startSec);
        if (this.finals.length > this.maxLines) {
          this.finals.splice(0, this.finals.length - this.maxLines);
        }
      }
    }
    this.recompute();
    this.onChange?.();
  }

  clear(): void {
    this.finals = [];
    this.rawPartials = {};
    this.recompute();
    this.onChange?.();
  }

  private recompute(): void {
    const asHeard = (l: Span) => ({ ...l, text: this.heard.get(l) ?? l.text });
    const others: Span[] = this.finals
      .filter((l) => l.side === 'others')
      .map(asHeard);
    if (this.rawPartials.others) others.push(this.rawPartials.others);
    this.lines = this.finals.filter(
      (l) => l.side === 'others' || !isEcho(asHeard(l), others),
    );
    const you = this.rawPartials.you;
    this.partials = {
      others: this.rawPartials.others,
      you: you && !isEcho(you, others) ? you : undefined,
    };
    if (!this.partials.others) delete this.partials.others;
    if (!this.partials.you) delete this.partials.you;
  }
}
