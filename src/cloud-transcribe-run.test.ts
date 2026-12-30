// Tests for uploading one piece of audio and for saving the cloud transcript
// next to the local one without losing the local one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LOCAL_BACKUP,
  saveCloudTranscript,
  uploadPiece,
} from './cloud-transcribe-run';
import { readTranscript } from './transcript-store';

const wav = new Uint8Array([1, 2, 3]);
const reply = (status: number, body: unknown = {}) =>
  (async () =>
    new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('uploadPiece', () => {
  it('sends the key as a bearer header and returns the text', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ text: ' Hi there ' }));
    }) as unknown as typeof fetch;
    const r = await uploadPiece(fake, 'sk-test', wav);
    expect(r).toEqual({ result: 'ok', text: 'Hi there' });
    expect(seen!.url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect((seen!.init.headers as Record<string, string>).authorization).toBe(
      'Bearer sk-test',
    );
  });
  it('maps a rejected key, a rate limit, other failures and no network', async () => {
    expect(await uploadPiece(reply(401), 'k', wav)).toEqual({
      result: 'key-rejected',
    });
    expect(await uploadPiece(reply(403), 'k', wav)).toEqual({
      result: 'key-rejected',
    });
    expect(await uploadPiece(reply(429), 'k', wav)).toEqual({ result: 'busy' });
    expect(await uploadPiece(reply(500), 'k', wav)).toEqual({
      result: 'failed',
    });
    expect(await uploadPiece(reply(200, { nope: 1 }), 'k', wav)).toEqual({
      result: 'unreadable',
    });
    const offline = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await uploadPiece(offline, 'k', wav)).toEqual({ result: 'offline' });
  });
  it('never puts the key in the error result', async () => {
    const r = JSON.stringify(await uploadPiece(reply(500), 'sk-secret', wav));
    expect(r).not.toContain('sk-secret');
  });
});

describe('saveCloudTranscript', () => {
  const dirs: string[] = [];
  const make = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-cloud-'));
    dirs.push(d);
    return d;
  };
  afterEach(() =>
    dirs
      .splice(0)
      .forEach((d) => fs.rmSync(d, { recursive: true, force: true })),
  );

  it('keeps the local transcript as a backup and writes the cloud one', () => {
    const dir = make();
    fs.writeFileSync(
      path.join(dir, 'transcript.jsonl'),
      JSON.stringify({ side: 'you', text: 'local', startSec: 0, endSec: 1 }) +
        '\n',
    );
    fs.writeFileSync(path.join(dir, 'speakers.json'), '{}');
    saveCloudTranscript(dir, [
      { side: 'others', text: 'From the cloud.', startSec: 0, endSec: 60 },
    ]);
    expect(readTranscript(dir).lines.map((l) => l.text)).toEqual([
      'From the cloud.',
    ]);
    expect(fs.existsSync(path.join(dir, LOCAL_BACKUP))).toBe(true);
    expect(fs.readFileSync(path.join(dir, LOCAL_BACKUP), 'utf8')).toContain(
      'local',
    );
    expect(fs.existsSync(path.join(dir, 'speakers.json'))).toBe(false);
  });
  it('does not overwrite the first backup on a second run', () => {
    const dir = make();
    fs.writeFileSync(
      path.join(dir, 'transcript.jsonl'),
      '{"side":"you","text":"original","startSec":0,"endSec":1}\n',
    );
    const line = (text: string) => [
      { side: 'you' as const, text, startSec: 0, endSec: 1 },
    ];
    saveCloudTranscript(dir, line('first'));
    saveCloudTranscript(dir, line('second'));
    expect(fs.readFileSync(path.join(dir, LOCAL_BACKUP), 'utf8')).toContain(
      'original',
    );
    expect(readTranscript(dir).lines[0].text).toBe('second');
  });
  it('writes nothing when there are no lines', () => {
    const dir = make();
    fs.writeFileSync(
      path.join(dir, 'transcript.jsonl'),
      '{"side":"you","text":"keep","startSec":0,"endSec":1}\n',
    );
    expect(saveCloudTranscript(dir, [])).toBe(false);
    expect(readTranscript(dir).lines[0].text).toBe('keep');
    expect(fs.existsSync(path.join(dir, LOCAL_BACKUP))).toBe(false);
  });
});
