// Summaries by an AI model on this PC: pure helpers. Which lines are sent, how
// a long call is split into parts, and how each reply is checked against what
// was really said. The prompt format is the one Qwen3 was trained on.
import { analyse, normalise } from './call-analysis';
import type { CaptionLine } from './caption-board';
import { parseReply } from './cloud-analysis';
import { formatElapsed } from './format-time';
import { isQuestion } from './question-detect';

// About two minutes of model time per part on a 4-core PC.
const PART_CHARS = 5000;
// A part gets at most 8 points, so a long list of lines must not share them.
const PART_LINES = 20;

const INSTRUCTIONS = `You summarise the transcript of a call. Lines are numbered: "N [mm:ss] You|Other: words". "You" is the person who recorded the call. The text may contain recognition mistakes.
Use only what the transcript says. Never invent a fact. Include only: a task someone said they will do or was asked to do, a decision that was agreed, a date or deadline, what is in or out of scope, and a question still waiting for an answer. Greetings, opinions, weather and chat are never points. Fewer points is better than filler.
Reply with JSON: {"summary":[{"text":"one short sentence","line":N}]} with at most 8 points, each citing the line number it comes from.`;

export const REPLY_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    summary: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', maxLength: 200 },
          line: { type: 'integer' },
        },
        required: ['text', 'line'],
      },
    },
  },
  required: ['summary'],
});

export function keyLineNumbers(lines: CaptionLine[]): number[] {
  const flagged = new Set(analyse(lines).map((i) => i.line));
  return lines.flatMap((l, i) => (flagged.has(l) ? [i + 1] : []));
}

const row = (lines: CaptionLine[], n: number) => {
  const l = lines[n - 1];
  // "<|" would let words in the call pose as the model's own turn markers.
  const words = l.text.replaceAll('<|', '< |').replace(/\s+/g, ' ');
  return `${n} [${formatElapsed(Math.floor(l.startSec))}] ${l.side === 'you' ? 'You' : 'Other'}: ${words}`;
};

export function splitParts(
  lines: CaptionLine[],
  numbers: number[],
): number[][] {
  const parts: number[][] = [];
  let size = PART_CHARS;
  for (const n of numbers) {
    const length = row(lines, n).length + 1;
    if (
      size + length > PART_CHARS ||
      parts[parts.length - 1].length >= PART_LINES
    ) {
      parts.push([]);
      size = 0;
    }
    parts[parts.length - 1].push(n);
    size += length;
  }
  return parts;
}

export function buildPrompt(lines: CaptionLine[], numbers: number[]): string {
  const transcript = numbers.map((n) => row(lines, n)).join('\n');
  return `<|im_start|>system\n${INSTRUCTIONS}<|im_end|>\n<|im_start|>user\n${transcript} /no_think<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}

export type Point = { text: string; line: CaptionLine };

const CHECKED =
  /\b(\d+|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY|JANUARY|FEBRUARY|MARCH|APRIL|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER|TOMORROW|TONIGHT)\b/g;

// Words too common to show that a point is about its line.
const COMMON = new Set(
  'THE AND FOR YOU ARE WAS WILL THAT THIS WITH HAVE HAS OUR THEY THEM OTHER NOT BUT CAN ITS'.split(
    ' ',
  ),
);

// The first four letters, so "sending" matches "send".
const stems = (text: string) =>
  normalise(text)
    .replace(CHECKED, ' ')
    .split(' ')
    .filter((w) => w.length > 2 && !COMMON.has(w))
    .map((w) => w.slice(0, 4));

// Whether the sentence can be trusted to be about its line, and has not turned
// a question into a fact.
function faithful(point: string, said: string): boolean {
  if (isQuestion(said) && !/\?|\b(ask|question|wonder|unknown)/i.test(point))
    return false;
  const words = stems(said);
  return !words.length || stems(point).some((w) => words.includes(w));
}

// A point is kept only if it cites a line that was sent, and every number,
// day and month in it was said on that line. One that strays from a line the
// task finder flagged is replaced by the words themselves.
export function parsePart(
  reply: string,
  lines: CaptionLine[],
  sent: number[],
): Point[] | null {
  const parsed = parseReply(reply.replace('[end of text]', ''), lines);
  if (!parsed) return null;
  const allowed = new Set(sent.map((n) => lines[n - 1]));
  const flagged = new Set(analyse(lines).map((i) => i.line));
  const points: Point[] = parsed.summary.flatMap(({ text, line }) => {
    if (!allowed.has(line)) return [];
    const said = ` ${normalise(line.text)} `;
    const backed = (normalise(text).match(CHECKED) ?? []).every((w) =>
      said.includes(` ${w} `),
    );
    if (!backed) return [];
    const who = line.side === 'you' ? 'You' : 'Other';
    // A point that starts with the other person's name has them swapped, unless
    // it says they were asked.
    const wrong = line.side === 'you' ? /^(the )?other\b/i : /^(the )?you\b/i;
    // "You and Other" names both, so neither is swapped.
    const both = /^(the )?(you|other( person)?|person) and\b/i;
    const swapped =
      wrong.test(text) && !both.test(text) && !/\basked\b/i.test(text);
    if (!swapped && faithful(text, line.text)) return [{ text, line }];
    return flagged.has(line) ? [{ text: `${who}: ${line.text}`, line }] : [];
  });
  // The model sometimes says the same thing twice.
  return [
    ...new Map(points.map((p) => [`${p.line.startSec} ${p.text}`, p])).values(),
  ];
}
