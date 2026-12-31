// Remembered voices: a name and a few voiceprints (lists of numbers describing
// how a voice sounds), kept in one file encrypted by Windows. A voiceprint is
// biometric data: it is written only when the person asks for that one voice,
// and never goes into a call folder, an export or anything sent online.
import fs from 'node:fs';
import { cleanName } from './speaker-labels';

export type Cipher = {
  encrypt: (text: string) => Buffer;
  decrypt: (bytes: Buffer) => string;
};
export type Voice = { name: string; samples: number[][] };

export const MAX_SAMPLES_PER_VOICE = 3;
// Cosine similarity needed to suggest a name. Measured on short clean audio
// from four voices (two human, two computer): the same voice scored 0.67 to
// 0.89, different voices 0.39 at most. Real calls will be noisier.
const MATCH = 0.55;

const usable = (p: unknown): p is number[] =>
  Array.isArray(p) && p.every(Number.isFinite) && p.some((x) => x !== 0);

// null: there is a file but it cannot be opened, so it must not be replaced.
function load(file: string, cipher: Cipher): Voice[] | null {
  if (!fs.existsSync(file)) return [];
  try {
    const value = JSON.parse(cipher.decrypt(fs.readFileSync(file)));
    return Array.isArray(value)
      ? value.filter(
          (v): v is Voice =>
            typeof v?.name === 'string' &&
            Array.isArray(v.samples) &&
            v.samples.every(usable),
        )
      : null;
  } catch {
    return null;
  }
}

export const readVoices = (file: string, cipher: Cipher): Voice[] =>
  load(file, cipher) ?? [];

// A file that can no longer be opened can only be forgotten.
export function voicesUnreadable(file: string, cipher: Cipher): boolean {
  try {
    fs.readFileSync(file);
  } catch {
    return false; // missing or briefly locked, not damaged
  }
  return load(file, cipher) === null;
}

// No voices left means no file left.
function write(file: string, cipher: Cipher, voices: Voice[]): void {
  if (voices.length === 0) return forgetAllVoices(file);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, cipher.encrypt(JSON.stringify(voices)));
  fs.renameSync(tmp, file);
}

export function rememberVoice(
  file: string,
  cipher: Cipher,
  rawName: string,
  print: number[],
): boolean {
  const name = cleanName(rawName);
  if (!name || !usable(print)) return false;
  const voices = load(file, cipher);
  if (!voices) return false;
  const old = voices.find((v) => v.name === name)?.samples ?? [];
  write(file, cipher, [
    ...voices.filter((v) => v.name !== name),
    { name, samples: [...old, print].slice(-MAX_SAMPLES_PER_VOICE) },
  ]);
  return true;
}

// False when the file cannot be opened: the voiceprint is then still in it.
export function forgetVoice(
  file: string,
  cipher: Cipher,
  name: string,
): boolean {
  const voices = load(file, cipher);
  if (!voices) return false;
  write(
    file,
    cipher,
    voices.filter((v) => v.name !== name),
  );
  return true;
}

export function forgetAllVoices(file: string): void {
  fs.rmSync(file, { force: true });
  fs.rmSync(`${file}.tmp`, { force: true });
}

function similarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

export function suggestName(voices: Voice[], print: number[]): string | null {
  let best: string | null = null;
  let bestScore = MATCH;
  for (const voice of voices) {
    for (const sample of voice.samples) {
      const score = similarity(sample, print);
      if (score >= bestScore) {
        best = voice.name;
        bestScore = score;
      }
    }
  }
  return best;
}
