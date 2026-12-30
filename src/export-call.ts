// Turns a call's saved transcript into subtitle (.srt) and plain text (.txt)
// files, and suggests a cleaned file name. Pure functions: nothing is read or
// written here.
import { formatElapsed } from './format-time';
import type { CaptionLine } from './caption-board';

// A line may carry the name of the speaker (see speaker-labels.ts); without one
// the other side is simply "Others".
type ExportLine = CaptionLine & { pinned?: boolean; speaker?: string };

const MIN_CUE_SEC = 1; // a cue must stay on screen for a visible moment

export function srtTime(seconds: number): string {
  const ms =
    Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

const speaker = (l: ExportLine) =>
  l.side === 'you' ? 'You' : (l.speaker ?? 'Others');
// A blank line ends a cue in .srt, so any line breaks in the text become spaces.
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const inTimeOrder = <T extends CaptionLine>(lines: T[]) =>
  [...lines].sort((a, b) => a.startSec - b.startSec);

export function toSrt(lines: ExportLine[]): string {
  return inTimeOrder(lines)
    .map((l, i) => {
      const end = l.endSec > l.startSec ? l.endSec : l.startSec + MIN_CUE_SEC;
      return `${i + 1}\n${srtTime(l.startSec)} --> ${srtTime(end)}\n${speaker(l)}: ${oneLine(l.text)}\n`;
    })
    .join('\n');
}

// WebVTT: the web's subtitle format (browsers, YouTube, most players). Same cues
// as .srt, with a header and dots in the times.
export function toVtt(lines: ExportLine[]): string {
  const body = inTimeOrder(lines)
    .map((l) => {
      const end = l.endSec > l.startSec ? l.endSec : l.startSec + MIN_CUE_SEC;
      return `${srtTime(l.startSec).replace(',', '.')} --> ${srtTime(end).replace(',', '.')}\n${speaker(l)}: ${oneLine(l.text)}\n`;
    })
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

// Markdown for notes apps: a heading and one bullet per line.
const markTimes = (marks: number[]) =>
  [...marks].sort((a, b) => a - b).map((sec) => `[${formatElapsed(sec)}]`);

export function toMarkdown(
  lines: ExportLine[],
  title: string,
  marks: number[] = [],
): string {
  const items = inTimeOrder(lines)
    .map(
      (l) =>
        `- **[${formatElapsed(Math.floor(l.startSec))}] ${speaker(l)}:** ${oneLine(l.text)}${l.pinned ? ' *(pinned question)*' : ''}\n`,
    )
    .join('');
  const marked = marks.length
    ? `\n## Marked moments\n\n${markTimes(marks)
        .map((t) => `- ${t}\n`)
        .join('')}`
    : '';
  return `# ${oneLine(title)}\n\n${items}${marked}`;
}

export function toTxt(lines: ExportLine[], marks: number[] = []): string {
  const said = inTimeOrder(lines)
    .map(
      (l) =>
        `[${formatElapsed(Math.floor(l.startSec))}] ${speaker(l)}: ${oneLine(l.text)}\n`,
    )
    .join('');
  if (!marks.length) return said;
  return `${said}\nMarked moments\n${markTimes(marks).join('\n')}\n`;
}

// The name offered in the save dialog. Built only from digits of the call's own
// start time, so nothing from a transcript or a folder name can reach it.
export function exportFileName(
  startedAt: string | null,
  ext: 'srt' | 'txt' | 'vtt' | 'md',
): string {
  const m = startedAt?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  return m
    ? `Call ${m[1]} ${m[2]}-${m[3]}-${m[4]}.${ext}`
    : `Call transcript.${ext}`;
}
