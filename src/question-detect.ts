// Spots a question in recognised speech. The recogniser gives capital letters
// and no punctuation, so this goes by the opening words, after a few filler
// words ("okay so..."). It is a rule of thumb and is measured against a fixed
// sample in question-sample.ts, never assumed.

const FILLERS = new Set([
  'okay',
  'ok',
  'so',
  'and',
  'um',
  'uh',
  'well',
  'alright',
  'right',
  'now',
  'but',
  'then',
  'yeah',
  'hmm',
  'like',
]);

// "what is..." "how long..." "which tools...": a question unless it goes on
// with a pronoun ("what I would do", "how it works"), which is a statement.
const WH = new Set(['what', 'why', 'how', 'when', 'where', 'who', 'which']);
const PRONOUNS = new Set([
  'i',
  'it',
  'this',
  'that',
  'he',
  'she',
  'we',
  'they',
]);

// "can you...", "do you...", "is there...": a question only when followed by
// someone, so "have a good day" is not one.
const AUX = new Set([
  'can',
  'could',
  'would',
  'will',
  'do',
  'does',
  'did',
  'have',
  'has',
  'are',
  'is',
  'should',
  'was',
  'were',
  'am',
]);
const SUBJECT = new Set([
  'you',
  'i',
  'we',
  'they',
  'he',
  'she',
  'it',
  'there',
  'this',
  'that',
  'anyone',
  'anything',
  'your',
]);

const OPENERS = [
  ['tell', 'me'],
  ['walk', 'me'],
  ['give', 'me'],
  ['describe'],
  ['explain'],
];

const MIN_WORDS = 3; // "what", "who knows" are fragments, not questions

export function isQuestion(text: string): boolean {
  const raw = text.trim();
  if (!raw) return false;
  const all = raw
    .toLowerCase()
    .replace(/[^a-z0-9'? ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let words = all.map((w) => w.replace(/\?/g, '')).filter(Boolean);
  if (words.length < MIN_WORDS) return false;
  if (raw.endsWith('?')) return true;
  let skipped = 0;
  while (skipped < 3 && FILLERS.has(words[0])) {
    words = words.slice(1);
    skipped++;
  }
  if (words.length < MIN_WORDS) return false;
  const [first, second] = words;
  if (first === 'any' && second === 'idea') return true;
  // "is the delivery included": only is/are/does, as "have the best day" shows.
  if (second === 'the' && ['is', 'are', 'does'].includes(first)) return true;
  if (WH.has(first)) return !PRONOUNS.has(second);
  if (AUX.has(first)) return SUBJECT.has(second);
  return OPENERS.some((o) => o.every((w, i) => words[i] === w));
}
