// Labelling one saved call: the renderer sends the other side's audio, main
// keeps it in a working file in the call's folder, a worker reads that file and
// returns voice segments, and the result is saved next to the transcript. The
// working file is always deleted afterwards, success or not. A second run
// replaces the earlier labels and their names (the numbering may differ).
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSpeakerFile,
  speakerNumbers,
  type SpeakerSegment,
} from './speaker-labels';
import { writeSpeakers } from './speaker-store';
import { readTranscript } from './transcript-store';

export const WORK_FILE = 'speakers-work.pcm';
export { MAX_CALL_SECONDS } from './speaker-diarize';

export type LabelResult = {
  status: 'done' | 'no-speech' | 'failed';
  speakers: number;
};

// `run` gets the path of the working file (16 kHz, 16-bit) and returns segments.
export async function labelCall(
  dir: string,
  run: (workFile: string) => Promise<SpeakerSegment[]>,
): Promise<LabelResult> {
  const workFile = path.join(dir, WORK_FILE);
  try {
    const { lines } = readTranscript(dir);
    if (!lines.some((l) => l.side === 'others'))
      return { status: 'no-speech', speakers: 0 };
    const segments = await run(workFile);
    // "Improve this transcript" may have replaced the words meanwhile; labels
    // are stored against line times, so they would land on the wrong lines.
    if (JSON.stringify(readTranscript(dir).lines) !== JSON.stringify(lines))
      return { status: 'failed', speakers: 0 };
    const file = buildSpeakerFile(lines, segments);
    const count = speakerNumbers(file).length;
    if (count === 0) return { status: 'no-speech', speakers: 0 };
    writeSpeakers(dir, file);
    return { status: 'done', speakers: count };
  } catch {
    return { status: 'failed', speakers: 0 };
  } finally {
    fs.rmSync(workFile, { force: true });
  }
}
