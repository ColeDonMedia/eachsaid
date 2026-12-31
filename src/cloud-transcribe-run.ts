// The two steps around the cloud upload that can be tested without a network:
// sending one piece (the fetch is passed in) and saving the result. The local
// transcript is never thrown away: it is kept beside the new one, once.
import fs from 'node:fs';
import path from 'node:path';
import type { CaptionLine } from './caption-board';
import {
  parseTranscription,
  STT_URL,
  transcriptionForm,
} from './cloud-transcribe';

export const LOCAL_BACKUP = 'transcript.local.jsonl';

export type UploadResult =
  | { result: 'ok'; text: string }
  | { result: 'key-rejected' | 'busy' | 'failed' | 'unreadable' | 'offline' };

// The key goes in a header only. Failures return a word, never the response
// body or the request, so nothing sensitive can leak into a log or the page.
export async function uploadPiece(
  doFetch: typeof fetch,
  apiKey: string,
  wav: Uint8Array,
  stop?: AbortSignal,
): Promise<UploadResult> {
  const slow = AbortSignal.timeout(120_000);
  try {
    const response = await doFetch(STT_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}` },
      body: transcriptionForm(wav),
      signal: stop ? AbortSignal.any([slow, stop]) : slow,
    });
    if (response.status === 401 || response.status === 403)
      return { result: 'key-rejected' };
    if (response.status === 429) return { result: 'busy' };
    if (!response.ok) return { result: 'failed' };
    const text = parseTranscription(await response.json());
    return text ? { result: 'ok', text } : { result: 'unreadable' };
  } catch {
    return { result: 'offline' };
  }
}

// Returns false (and changes nothing) when there is nothing to save. Voice
// labels belong to the old lines, so they are removed with them; pins stay
// only in the backup.
export function saveCloudTranscript(
  dir: string,
  lines: CaptionLine[],
): boolean {
  if (!lines.length) return false;
  const current = path.join(dir, 'transcript.jsonl');
  const backup = path.join(dir, LOCAL_BACKUP);
  if (fs.existsSync(current) && !fs.existsSync(backup))
    fs.copyFileSync(current, backup);
  const temp = `${current}.tmp`;
  fs.writeFileSync(
    temp,
    lines
      .map((l) =>
        JSON.stringify({
          side: l.side,
          text: l.text,
          startSec: l.startSec,
          endSec: l.endSec,
        }),
      )
      .join('\n') + '\n',
  );
  fs.renameSync(temp, current);
  fs.rmSync(path.join(dir, 'speakers.json'), { force: true });
  return true;
}
