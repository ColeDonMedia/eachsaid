// Call store: one folder per call holding audio.webm and meta.json.
// Audio is appended to disk chunk by chunk, so a crash loses only the last
// few seconds, and recoverCalls() repairs calls that were left "recording".
import fs from 'node:fs';
import path from 'node:path';

export type CallStatus = 'recording' | 'finished' | 'recovered';

export type StopReason = 'disk-full' | 'write-failed' | 'device-lost';

export type CallMeta = {
  status: CallStatus;
  // Why the app stopped the call on its own; absent when the user pressed Stop.
  stopReason?: StopReason;
  startedAt: string;
  // Null until the end is known; never guessed.
  endedAt: string | null;
  audioBytes: number | null;
};

export type Call = { dir: string; audioPath: string; metaPath: string };

const AUDIO_FILE = 'audio.webm';
const META_FILE = 'meta.json';

function pathsFor(dir: string): Call {
  return {
    dir,
    audioPath: path.join(dir, AUDIO_FILE),
    metaPath: path.join(dir, META_FILE),
  };
}

function writeMeta(call: Call, meta: CallMeta): void {
  // Write to a side file and rename, so a crash never leaves half a notes file.
  const tmp = `${call.metaPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 2));
  fs.renameSync(tmp, call.metaPath);
}

export function readMeta(dir: string): CallMeta {
  return JSON.parse(
    fs.readFileSync(path.join(dir, META_FILE), 'utf8'),
  ) as CallMeta;
}

export function createCall(root: string, now: Date): Call {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  let dir = path.join(root, stamp);
  // Two calls in the same second must not share a folder.
  for (let n = 2; fs.existsSync(dir); n++) {
    dir = path.join(root, `${stamp}-${n}`);
  }
  fs.mkdirSync(dir, { recursive: true });
  const call = pathsFor(dir);
  try {
    fs.writeFileSync(call.audioPath, '');
    writeMeta(call, {
      status: 'recording',
      startedAt: now.toISOString(),
      endedAt: null,
      audioBytes: null,
    });
  } catch (error) {
    // A folder without notes is never listed, so don't leave one behind.
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  return call;
}

export function appendChunk(call: Call, bytes: Uint8Array): void {
  fs.appendFileSync(call.audioPath, bytes);
}

export function finishCall(
  call: Call,
  now: Date,
  stopReason?: StopReason,
): void {
  const meta = readMeta(call.dir);
  writeMeta(call, {
    ...meta,
    status: 'finished',
    ...(stopReason ? { stopReason } : {}),
    endedAt: now.toISOString(),
    audioBytes: fs.statSync(call.audioPath).size,
  });
}

// Calls still marked "recording" at start-up were cut off (crash, power loss).
// Keep them: take the size and the end time from the audio file itself.
export function recoverCalls(root: string): Call[] {
  if (!fs.existsSync(root)) return [];
  const repaired: Call[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    // Unreadable (a missing drive, no permission): the window must still open.
    return [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const call = pathsFor(path.join(root, entry.name));
    try {
      const meta = readMeta(call.dir);
      if (meta.status !== 'recording') continue;
      const stat = fs.statSync(call.audioPath);
      writeMeta(call, {
        ...meta,
        status: 'recovered',
        endedAt: stat.mtime.toISOString(),
        audioBytes: stat.size,
      });
      repaired.push(call);
    } catch {
      // Damaged or foreign folder: leave it alone, never block start-up.
    }
  }
  return repaired;
}
