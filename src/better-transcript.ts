// The optional second pass over a saved call with a bigger on-PC model
// (Parakeet). Pure helpers only: which stretches of a side hold speech, how the
// model's timed pieces of words become caption lines, and how pinned questions
// move to the new lines. No screen, file or network code.
import type { CaptionLine, Side } from './caption-board';
import type { SavedLine } from './transcript-store';

export type Piece = { startSec: number; endSec: number };

const FRAME_SEC = 0.1;
const PAD_SEC = 0.3; // the model drops first words without a little lead-in
const JOIN_GAP_SEC = 1; // shorter silences stay inside a piece
const MAX_PIECE_SEC = 30;
const CUT_SEARCH_SEC = 8; // how far back to look for the quietest cut

// Speech is whatever stands clearly above this side's own background noise.
// The limits keep a silent side silent and a side with no pauses from being
// mistaken for noise.
export function speechPieces(audio: Float32Array, rate: number): Piece[] {
  const size = Math.round(FRAME_SEC * rate);
  const levels: number[] = [];
  for (let from = 0; from < audio.length; from += size) {
    const to = Math.min(audio.length, from + size);
    let sum = 0;
    for (let i = from; i < to; i++) sum += audio[i] * audio[i];
    levels.push(Math.sqrt(sum / (to - from)));
  }
  if (!levels.length) return [];
  const floor = [...levels].sort((a, b) => a - b)[
    Math.floor(levels.length * 0.2)
  ];
  const threshold = Math.min(0.015, Math.max(0.002, floor * 3));

  const pad = Math.round(PAD_SEC / FRAME_SEC);
  const gap = Math.round(JOIN_GAP_SEC / FRAME_SEC);
  const runs: [number, number][] = [];
  levels.forEach((level, i) => {
    if (level < threshold) return;
    const last = runs.at(-1);
    if (last && i - last[1] <= gap) last[1] = i + 1;
    else runs.push([i, i + 1]);
  });

  const max = Math.round(MAX_PIECE_SEC / FRAME_SEC);
  const search = Math.round(CUT_SEARCH_SEC / FRAME_SEC);
  const seconds = (frame: number) =>
    Math.min(audio.length / rate, Math.round(frame * FRAME_SEC * 10) / 10);
  const pieces: Piece[] = [];
  for (const [first, end] of runs) {
    let from = Math.max(0, first - pad);
    const to = Math.min(levels.length, end + pad);
    while (to - from > max) {
      let cut = from + max;
      for (let i = from + max - search; i < from + max; i++)
        if (levels[i] < levels[cut]) cut = i;
      pieces.push({ startSec: seconds(from), endSec: seconds(cut) });
      from = cut;
    }
    pieces.push({ startSec: seconds(from), endSec: seconds(to) });
  }
  return pieces;
}

const PAUSE_SEC = 0.8;
const MAX_LINE_SEC = 15; // the same limit as a live caption
const TOKEN_SEC = 0.3; // roughly how long the last token sounds

// Tokens are word pieces; one that starts with a space begins a new word.
export function linesFromTokens(
  side: Side,
  startSec: number,
  endSec: number,
  tokens: string[],
  timestamps: number[],
): CaptionLine[] {
  const lines: CaptionLine[] = [];
  let text = '';
  let first = 0;
  let last = 0;
  const close = () => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean)
      lines.push({
        side,
        text: clean,
        startSec: startSec + first,
        endSec: Math.min(endSec, startSec + last + TOKEN_SEC),
      });
    text = '';
  };
  tokens.forEach((token, i) => {
    const at = timestamps[i] ?? last;
    const newWord = token.startsWith(' ');
    if (text && newWord) {
      const sentenceEnd = /[.?!]["')]?$/.test(text);
      if (sentenceEnd || at - last > PAUSE_SEC || at - first > MAX_LINE_SEC)
        close();
    }
    if (!text) first = at;
    text += token;
    last = at;
  });
  close();
  return lines;
}

// A pin belongs to a moment in the call, so it goes to the new line on the
// same side that shares the most of that moment (or starts nearest to it).
export function carryPins(old: SavedLine[], next: CaptionLine[]): SavedLine[] {
  const result: SavedLine[] = next.map((l) => ({ ...l }));
  for (const pin of old.filter((l) => l.pinned)) {
    let best: SavedLine | undefined;
    let score = -Infinity;
    for (const line of result) {
      if (line.side !== pin.side) continue;
      const overlap =
        Math.min(line.endSec, pin.endSec) -
        Math.max(line.startSec, pin.startSec);
      const value =
        overlap > 0 ? overlap : -Math.abs(line.startSec - pin.startSec);
      if (value > score) {
        score = value;
        best = line;
      }
    }
    if (best) best.pinned = true;
  }
  return result;
}

// The status line is read aloud on every change, so it moves in 10% steps.
export function progressText(done: number, of: number): string {
  const percent = of > 0 ? Math.floor((10 * done) / of) * 10 : 0;
  return `Listening again on this PC: ${percent}% done…`;
}
