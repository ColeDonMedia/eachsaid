// The calls library: reads the calls folder to give a paged list of past calls
// (newest first) and a plain-text search across their saved transcripts.
// Never throws on a damaged call: it is listed with a plain-words problem.
import fs from 'node:fs';
import path from 'node:path';
import { readMeta, type CallStatus } from './call-store';
import type { CaptionLine } from './caption-board';
import { readTranscript } from './transcript-store';

export type CallSummary = {
  // The folder name; the page uses it to ask for one call, never a path.
  id: string;
  startedAt: string | null;
  // Null when the end is unknown; never guessed.
  durationSec: number | null;
  audioBytes: number | null;
  status: CallStatus | null;
  problem?: string;
};

export type SearchHit = {
  callId: string;
  startedAt: string | null;
  line: CaptionLine;
};

// Folder names are time stamps, so sorting them sorts the calls by start time.
function callFolders(root: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(
      (e) =>
        e.isDirectory() && fs.existsSync(path.join(root, e.name, 'meta.json')),
    )
    .map((e) => e.name)
    .sort()
    .reverse();
}

function seconds(startedAt: string, endedAt?: string | null): number | null {
  const startMs = Date.parse(startedAt);
  const endMs = endedAt ? Date.parse(endedAt) : NaN;
  return Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.round((endMs - startMs) / 1000)
    : null;
}

// How long one saved call ran, or null when that was never written down.
export function callLength(dir: string): number | null {
  try {
    const meta = readMeta(dir);
    return seconds(meta.startedAt, meta.endedAt);
  } catch {
    return null;
  }
}

function summarise(root: string, id: string): CallSummary {
  const dir = path.join(root, id);
  const audioMissing = !fs.existsSync(path.join(dir, 'audio.webm'));
  try {
    const meta = readMeta(dir);
    return {
      id,
      startedAt: meta.startedAt,
      durationSec: seconds(meta.startedAt, meta.endedAt),
      audioBytes: meta.audioBytes,
      status: meta.status,
      ...(audioMissing ? { problem: 'The audio file is missing.' } : {}),
    };
  } catch {
    return {
      id,
      startedAt: null,
      durationSec: null,
      audioBytes: null,
      status: null,
      problem: 'The notes file for this call is damaged.',
    };
  }
}

// The folder of one listed call, or null. The page sends only a folder name;
// anything that is not exactly the name of a listed call (a path, "..") is refused.
export function callDir(root: string, id: string): string | null {
  return callFolders(root).includes(id) ? path.join(root, id) : null;
}

// Removes a call's folder (audio, notes and transcript). Files are removed, not
// securely erased. A call still being recorded is never removed.
export function deleteCall(
  root: string,
  id: string,
  recordingDir: string | null,
): 'deleted' | 'not-found' | 'recording' | 'failed' {
  const dir = callDir(root, id);
  if (!dir) return 'not-found';
  if (recordingDir && path.resolve(recordingDir) === path.resolve(dir)) {
    return 'recording';
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true });
    return fs.existsSync(dir) ? 'failed' : 'deleted';
  } catch {
    return 'failed';
  }
}

export function listCalls(
  root: string,
  page: { offset: number; limit: number },
): { calls: CallSummary[]; total: number } {
  const folders = callFolders(root);
  return {
    total: folders.length,
    calls: folders
      .slice(page.offset, page.offset + page.limit)
      .map((id) => summarise(root, id)),
  };
}

// Plain-text, case-insensitive search: the text is never used as a pattern.
export function searchCalls(
  root: string,
  query: string,
  limit = 50,
): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: SearchHit[] = [];
  for (const id of callFolders(root)) {
    const { startedAt } = summarise(root, id);
    for (const line of readTranscript(path.join(root, id)).lines) {
      if (!line.text.toLowerCase().includes(needle)) continue;
      hits.push({ callId: id, startedAt, line });
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

// True only for a folder this app named: its name is the start time written in
// its own notes. A folder that merely holds a meta.json is not ours to delete.
function namedByApp(id: string, startedAt: string): boolean {
  // Only the exact form createCall writes: a bare date is not the app's stamp.
  if (new Date(startedAt).toISOString() !== startedAt) return false;
  const stamp = startedAt.replace(/[:.]/g, '-');
  return (
    id === stamp ||
    (id.startsWith(`${stamp}-`) && /^\d+$/.test(id.slice(stamp.length + 1)))
  );
}

// Automatic clean-up: removes calls whose own start time (from their notes file)
// is more than `days` days before `now`. Only folders the app made (named for
// the start time in their readable meta.json) are ever touched; a call still recording, or whose notes
// cannot be read, is kept. Returns how many were removed.
export function deleteOldCalls(
  root: string,
  days: number,
  now: Date,
  recordingDir: string | null,
  dryRun = false,
): number {
  if (!Number.isFinite(days) || days < 1) return 0;
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const id of callFolders(root)) {
    const dir = path.join(root, id);
    if (recordingDir && path.resolve(recordingDir) === path.resolve(dir)) {
      continue;
    }
    try {
      const meta = readMeta(dir);
      const started = Date.parse(meta.startedAt);
      if (meta.status === 'recording' || !Number.isFinite(started)) continue;
      if (started >= cutoff || !namedByApp(id, meta.startedAt)) continue;
    } catch {
      continue;
    }
    if (dryRun) removed++;
    else if (deleteCall(root, id, recordingDir) === 'deleted') removed++;
  }
  return removed;
}
