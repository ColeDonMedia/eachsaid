// Turns the speech engine's ALL-CAPS, unpunctuated text into readable text.
// A small punctuation model does it when present; plain sentence case is the
// fallback, so a missing or failing model never loses or blocks a caption.

export type Punctuator = (lowerCaseText: string) => string;

// The speech model sometimes writes "TO MORROW" and the like as two words,
// which reads badly and hides the date from the task finder.
export function joinSplitWords(text: string): string {
  return text
    .replace(/\bO K\b/g, 'OKAY')
    .replace(/\bSOME ONE\b/g, 'SOMEONE')
    .replace(/\bWEEK END\b/g, 'WEEKEND')
    .replace(
      /(?<!\bDAY )\bTO (MORROW|NIGHT|DAY)\b(?! (?:SHIFT|SHIFTS|SCHOOL|ONE|CARE)\b)/g,
      'TO$1',
    );
}

export function sentenceCase(text: string): string {
  const lower = text.toLowerCase().trim();
  if (!lower) return '';
  const withI = lower.replace(/\bi\b/g, 'I');
  return withI.charAt(0).toUpperCase() + withI.slice(1);
}

// The model was trained on lower-case input; given capitals it returns them
// unchanged, so the text is lowered first.
export function polishFinal(
  text: string,
  punctuate: Punctuator | null,
): string {
  if (!punctuate) return sentenceCase(text);
  try {
    const out = punctuate(text.toLowerCase().trim()).trim();
    return out || sentenceCase(text);
  } catch {
    return sentenceCase(text);
  }
}
