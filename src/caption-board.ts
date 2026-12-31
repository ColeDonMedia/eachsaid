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

// Speaker sound reaches the microphone while the other side is still talking,
// give or take how the two recognisers cut their lines.
const ECHO_SLACK_SEC = 1;
const ECHO_TOGETHER = 0.5; // share of a You line's time the other side was talking
// Share of a You line's words heard from the other side in the same order. High,
// because a real answer often reuses most of the question's words.
const ECHO_OVERLAP = 0.75;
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

// How many of `mine` appear in `theirs` in the same order.
function inOrder(mine: string[], theirs: string[]): number {
  const best = Array.from({ length: theirs.length + 1 }, () => 0);
  for (const word of mine) {
    let diagonal = 0;
    for (let i = 1; i <= theirs.length; i++) {
      const above = best[i];
      best[i] =
        word === theirs[i - 1] ? diagonal + 1 : Math.max(above, best[i - 1]);
      diagonal = above;
    }
  }
  return best[theirs.length];
}

// True when a You line is nearly word for word what the other side was saying at
// the same moment. Works on text, because acoustic echo can't be tested here.
// A missed echo only shows a line twice; a wrong one hides what the user said.
export function isEcho(you: Span, others: Span[]): boolean {
  const length = you.endSec - you.startSec;
  if (length > ECHO_MAX_LINE_SEC) return false;
  const mine = words(you.text);
  if (mine.length < ECHO_MIN_WORDS) return false;
  const near = others
    .filter(
      (o) =>
        o.endSec + ECHO_SLACK_SEC > you.startSec &&
        o.startSec - ECHO_SLACK_SEC < you.endSec,
    )
    .sort((a, b) => a.startSec - b.startSec);
  if (near.length === 0) return false;
  let together = 0;
  let upTo = you.startSec;
  for (const o of near) {
    const from = Math.max(upTo, o.startSec - ECHO_SLACK_SEC);
    const to = Math.min(you.endSec, o.endSec + ECHO_SLACK_SEC);
    if (to > from) {
      together += to - from;
      upTo = to;
    }
  }
  if (together < length * ECHO_TOGETHER) return false;
  const theirs = near.flatMap((o) => words(o.text));
  return inOrder(mine, theirs) >= mine.length * ECHO_OVERLAP;
}

// Picks the lines that could overlap a span, without reading the whole call.
function nearby(sorted: Span[], longest: number) {
  const firstAtOrAfter = (sec: number) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (sorted[mid].startSec < sec) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return (span: Span) =>
    sorted.slice(
      firstAtOrAfter(span.startSec - ECHO_SLACK_SEC - longest),
      firstAtOrAfter(span.endSec + ECHO_SLACK_SEC),
    );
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
    if (!this.apply(message)) return;
    this.recompute();
    this.onChange?.();
  }

  // A whole saved call at once: echoes are checked once at the end.
  load(messages: CaptionMessage[]): void {
    for (const message of messages) this.apply(message);
    this.recompute();
    this.onChange?.();
  }

  private apply(message: CaptionMessage): boolean {
    const { type, side, text, startSec, endSec } = message;
    const line: CaptionLine = { side, text, startSec, endSec };
    if (type === 'revised') {
      const old = this.finals.findIndex(
        (l) => l.side === side && l.startSec === startSec,
      );
      if (old < 0 || !text.trim()) return false;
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
    return true;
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
    others.sort((x, y) => x.startSec - y.startSec);
    const longest = others.reduce(
      (most, o) => Math.max(most, o.endSec - o.startSec),
      0,
    );
    const near = nearby(others, longest);
    this.lines = this.finals.filter(
      (l) => l.side === 'others' || !isEcho(asHeard(l), near(l)),
    );
    const you = this.rawPartials.you;
    this.partials = {
      others: this.rawPartials.others,
      you: you && !isEcho(you, near(you)) ? you : undefined,
    };
    if (!this.partials.others) delete this.partials.others;
    if (!this.partials.you) delete this.partials.you;
  }
}
