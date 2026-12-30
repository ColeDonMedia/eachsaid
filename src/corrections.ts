// The owner's own list of words the speech engine gets wrong ("heard" → "written"),
// mostly names and product terms. Applied when text is shown or saved as a file;
// the transcript file itself keeps what was heard. Plain text, never a pattern.
export type Correction = { from: string; to: string };

export const MAX_CORRECTIONS = 200;
const MAX_LENGTH = 80;

export function parseCorrections(text: string): Correction[] {
  const list: Correction[] = [];
  for (const line of text.split('\n')) {
    const at = line.indexOf('=');
    if (at < 0) continue;
    const from = line.slice(0, at).trim().slice(0, MAX_LENGTH);
    const to = line
      .slice(at + 1)
      .trim()
      .slice(0, MAX_LENGTH);
    if (from && to) list.push({ from, to });
    if (list.length === MAX_CORRECTIONS) break;
  }
  return list;
}

export const formatCorrections = (list: Correction[]) =>
  list.map((c) => `${c.from} = ${c.to}`).join('\n');

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One pass over the text, longest phrase first, so a written word is never
// corrected again. A match must not touch a letter or number on either side.
export function applyCorrections(text: string, list: Correction[]): string {
  if (!list.length) return text;
  const written = new Map(list.map((c) => [c.from.toLowerCase(), c.to]));
  const words = [...written.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join('|');
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`,
    'giu',
  );
  return text.replace(
    pattern,
    (match) => written.get(match.toLowerCase()) ?? match,
  );
}

// The list in use by this run of the app: set at start and on every save.
let current: Correction[] = [];

export function setCorrections(list: Correction[]): void {
  current = list;
}

export const correct = (text: string) => applyCorrections(text, current);
