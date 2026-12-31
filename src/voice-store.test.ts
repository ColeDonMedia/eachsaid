// Tests for remembered voices: what is written, what is read back, when a
// voice is suggested and that forgetting really removes it. Invented names.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  forgetAllVoices,
  forgetVoice,
  MAX_SAMPLES_PER_VOICE,
  readVoices,
  rememberVoice,
  suggestName,
  voicesUnreadable,
  type Cipher,
} from './voice-store';

// Stands in for Windows encryption: scrambles every byte.
const flip = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a));
const cipher: Cipher = {
  encrypt: (s) => flip(Buffer.from(s, 'utf8')),
  decrypt: (b) => flip(b).toString('utf8'),
};

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-voice-'));
  file = path.join(dir, 'voices.bin');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const dana = [1, 0, 0];
const lee = [0, 1, 0];

describe('remembered voices', () => {
  it('stores only encrypted bytes', () => {
    expect(rememberVoice(file, cipher, 'Dana', dana)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).not.toContain('Dana');
    expect(readVoices(file, cipher).map((v) => v.name)).toEqual(['Dana']);
  });

  it('suggests a close voice and nothing for a different one', () => {
    rememberVoice(file, cipher, 'Dana', dana);
    rememberVoice(file, cipher, 'Lee', lee);
    const voices = readVoices(file, cipher);
    expect(suggestName(voices, [0.9, 0.1, 0.1])).toBe('Dana');
    expect(suggestName(voices, [0, 0, 1])).toBeNull();
    // 0.5 alike is under the threshold.
    expect(suggestName(voices, [0.5, 0, 0.866])).toBeNull();
  });

  it('keeps a few samples per person and drops the oldest', () => {
    for (let i = 0; i < MAX_SAMPLES_PER_VOICE + 2; i++)
      rememberVoice(file, cipher, 'Dana', [1, i, 0]);
    const [voice] = readVoices(file, cipher);
    expect(voice.samples).toHaveLength(MAX_SAMPLES_PER_VOICE);
    expect(voice.samples[0]).toEqual([1, 2, 0]);
  });

  it('refuses an empty name or an unusable voiceprint', () => {
    expect(rememberVoice(file, cipher, '  ', dana)).toBe(false);
    expect(rememberVoice(file, cipher, 'Dana', [])).toBe(false);
    expect(rememberVoice(file, cipher, 'Dana', [0, 0, 0])).toBe(false);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('forgets one person, then everyone, leaving no file', () => {
    rememberVoice(file, cipher, 'Dana', dana);
    rememberVoice(file, cipher, 'Lee', lee);
    forgetVoice(file, cipher, 'Dana');
    expect(readVoices(file, cipher).map((v) => v.name)).toEqual(['Lee']);
    forgetVoice(file, cipher, 'Lee');
    expect(fs.existsSync(file)).toBe(false);
    rememberVoice(file, cipher, 'Lee', lee);
    forgetAllVoices(file);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('treats a damaged file as empty', () => {
    fs.writeFileSync(file, 'not encrypted');
    expect(readVoices(file, cipher)).toEqual([]);
  });
});

describe('a voices file that cannot be opened', () => {
  it('is not written over or removed', () => {
    fs.writeFileSync(file, 'damaged');
    expect(rememberVoice(file, cipher, 'Ann Example', [1, 0])).toBe(false);
    forgetVoice(file, cipher, 'Ann Example');
    expect(fs.readFileSync(file, 'utf8')).toBe('damaged');
  });
});

describe('a voices file that cannot be opened', () => {
  it('says when one person could not be forgotten', () => {
    fs.mkdirSync(file);
    expect(forgetVoice(file, cipher, 'Ann Example')).toBe(false);
  });

  it('is not called damaged when it cannot even be read', () => {
    fs.mkdirSync(file);
    expect(voicesUnreadable(file, cipher)).toBe(false);
  });

  it('is reported, so it can be forgotten', () => {
    expect(voicesUnreadable(file, cipher)).toBe(false);
    fs.writeFileSync(file, 'not ours');
    expect(voicesUnreadable(file, cipher)).toBe(true);
  });
});
