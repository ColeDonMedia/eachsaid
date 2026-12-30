// speakers.json in a call's folder: who spoke each line of the other side, and
// the names a person typed for them. The transcript file is never rewritten;
// this file sits beside it. Reading never throws, a bad file counts as none.
import fs from 'node:fs';
import path from 'node:path';
import {
  applySpeakers,
  cleanName,
  displayName,
  parseSpeakerFile,
  speakerNumbers,
  type SpeakerFile,
} from './speaker-labels';
import { readTranscript, type SavedLine } from './transcript-store';

const SPEAKER_FILE = 'speakers.json';

export function readSpeakers(dir: string): SpeakerFile | null {
  try {
    return parseSpeakerFile(
      fs.readFileSync(path.join(dir, SPEAKER_FILE), 'utf8'),
    );
  } catch {
    return null;
  }
}

// Written to a side file first and then moved into place, so a crash never
// leaves half a file.
export function writeSpeakers(dir: string, file: SpeakerFile): void {
  const target = path.join(dir, SPEAKER_FILE);
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(file));
  fs.renameSync(temp, target);
}

export function renameSpeaker(
  dir: string,
  speaker: number,
  rawName: string,
): 'saved' | 'no-labels' | 'unknown-speaker' {
  const file = readSpeakers(dir);
  if (!file) return 'no-labels';
  if (!speakerNumbers(file).includes(speaker)) return 'unknown-speaker';
  const name = cleanName(rawName);
  const names = { ...file.names };
  if (name) names[String(speaker)] = name;
  else delete names[String(speaker)];
  writeSpeakers(dir, { ...file, names });
  return 'saved';
}

export function clearSpeakers(dir: string): boolean {
  try {
    fs.rmSync(path.join(dir, SPEAKER_FILE), { force: true });
    return true;
  } catch {
    return false;
  }
}

export type SpeakerInfo = { number: number; name: string; label: string };

// The saved transcript with speaker names on the other side's lines, plus the
// list of speakers for the screen (name is what the person typed, "" if none).
export function readSpokenTranscript(dir: string): {
  lines: (SavedLine & { speaker?: string })[];
  damaged: number;
  speakers: SpeakerInfo[];
} {
  const { lines, damaged } = readTranscript(dir);
  const file = readSpeakers(dir);
  return {
    lines: applySpeakers(lines, file),
    damaged,
    speakers: file
      ? speakerNumbers(file).map((number) => ({
          number,
          name: file.names[String(number)] ?? '',
          label: displayName(number, file.names),
        }))
      : [],
  };
}
