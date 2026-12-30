// Speaker labels for the other side of a call. The speech engine says which
// stretches of audio sound like the same voice; this module turns that into
// "Speaker 1", "Speaker 2" on the saved caption lines, keeps the names a person
// types, and checks the saved file. Pure functions: nothing is read or written
// here. The labels are a guess made from sound, and the screen says so.
import type { CaptionLine } from './caption-board';

// One stretch of audio that the engine thinks one voice spoke.
export type SpeakerSegment = { start: number; end: number; speaker: number };

// What is saved in speakers.json. Lines are found by the second they start
// (the same way a pinned question is), so the transcript file is never rewritten.
export type SpeakerFile = {
  version: 1;
  labels: Record<string, number>; // line start second -> speaker number (1, 2, 3...)
  names: Record<string, string>; // speaker number -> name the person typed
};

// A line that starts within this many seconds after a voice stopped still gets
// that voice: captions often begin a moment after the audio does.
const NEAR_SEC = 1.5;
export const MAX_NAME_LENGTH = 40;

const overlap = (a: SpeakerSegment, line: CaptionLine) =>
  Math.max(0, Math.min(a.end, line.endSec) - Math.max(a.start, line.startSec));

function voiceFor(
  line: CaptionLine,
  segments: SpeakerSegment[],
): number | null {
  const score = new Map<number, number>();
  for (const s of segments) {
    const o = overlap(s, line);
    if (o > 0) score.set(s.speaker, (score.get(s.speaker) ?? 0) + o);
  }
  let best: number | null = null;
  let bestScore = 0;
  for (const [speaker, o] of score) {
    if (o > bestScore) {
      best = speaker;
      bestScore = o;
    }
  }
  if (best !== null) return best;
  // Nothing overlaps: take the voice that stopped closest before the line starts.
  let gap = NEAR_SEC;
  for (const s of segments) {
    const g = line.startSec - s.end;
    if (g >= 0 && g <= gap) {
      gap = g;
      best = s.speaker;
    }
  }
  return best;
}

// The engine's voice ids mapped to 1, 2, 3 in the order they first speak.
export function voiceNumbers(
  lines: CaptionLine[],
  segments: SpeakerSegment[],
): Map<number, number> {
  return numberVoices(lines, segments).numbers;
}

export function buildSpeakerFile(
  lines: CaptionLine[],
  segments: SpeakerSegment[],
): SpeakerFile {
  return {
    version: 1,
    labels: numberVoices(lines, segments).labels,
    names: {},
  };
}

function numberVoices(lines: CaptionLine[], segments: SpeakerSegment[]) {
  const ordered = lines
    .filter((l) => l.side === 'others')
    .sort((a, b) => a.startSec - b.startSec);
  const numbers = new Map<number, number>(); // engine id -> 1, 2, 3 by first line
  const labels: Record<string, number> = {};
  for (const line of ordered) {
    const voice = voiceFor(line, segments);
    if (voice === null) continue;
    if (!numbers.has(voice)) numbers.set(voice, numbers.size + 1);
    labels[String(line.startSec)] = numbers.get(voice) as number;
  }
  return { numbers, labels };
}

export function displayName(speaker: number, names: Record<string, string>) {
  const typed = names[String(speaker)]?.trim();
  return typed ? typed : `Speaker ${speaker}`;
}

// A name typed by the person: one line, plain characters, a sensible length.
export function cleanName(raw: string): string {
  return (
    raw
      .replace(/[\t\n\r\v\f]/g, ' ')
      // oxlint-disable-next-line no-control-regex -- removing control characters is the point
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_NAME_LENGTH)
      .trim()
  );
}

export type SpokenLine = CaptionLine & { speaker?: string };

export function applySpeakers<T extends CaptionLine>(
  lines: T[],
  file: SpeakerFile | null,
): (T & { speaker?: string })[] {
  if (!file) return lines;
  return lines.map((l) => {
    const n = l.side === 'others' ? file.labels[String(l.startSec)] : undefined;
    return n === undefined ? l : { ...l, speaker: displayName(n, file.names) };
  });
}

// How many different voices the file holds.
export function speakerNumbers(file: SpeakerFile): number[] {
  return [...new Set(Object.values(file.labels))].sort((a, b) => a - b);
}

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// Never throws: damaged or foreign content is refused, not repaired.
export function parseSpeakerFile(raw: string): SpeakerFile | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainRecord(value) || value.version !== 1) return null;
  const { labels, names } = value;
  if (!isPlainRecord(labels) || !isPlainRecord(names)) return null;
  const outLabels: Record<string, number> = {};
  for (const [key, n] of Object.entries(labels)) {
    if (!Number.isInteger(n) || (n as number) < 1) return null;
    outLabels[key] = n as number;
  }
  const outNames: Record<string, string> = {};
  for (const [key, name] of Object.entries(names)) {
    if (typeof name !== 'string') return null;
    outNames[key] = cleanName(name);
  }
  return { version: 1, labels: outLabels, names: outNames };
}
