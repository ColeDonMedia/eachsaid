// The correction list changes what is read back, never what was saved.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCorrections } from './corrections';
import { appendFinal, readTranscript } from './transcript-store';
import { searchCalls } from './call-library';

describe('corrections on a saved transcript', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-fix-'));
  });
  afterEach(() => {
    setCorrections([]);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('are applied when read and searched, and the file keeps what was heard', () => {
    const dir = path.join(root, '2026-01-02T03-04-05-006Z');
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, 'meta.json'),
      '{"startedAt":"2026-01-02T03:04:05.006Z"}',
    );
    appendFinal(dir, {
      type: 'final',
      side: 'others',
      text: 'ask jon today',
      startSec: 1,
      endSec: 2,
    });
    setCorrections([{ from: 'jon', to: 'John' }]);

    expect(readTranscript(dir).lines[0]?.text).toBe('ask John today');
    expect(searchCalls(root, 'john')).toHaveLength(1);
    expect(
      fs.readFileSync(path.join(dir, 'transcript.jsonl'), 'utf8'),
    ).toContain('ask jon today');
  });
});
