// Tests for the recording consent reminder: shown until the user accepts once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acknowledgeConsent, consentNeeded } from './consent';

let file: string;
beforeEach(() => {
  file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'ct-consent-')),
    'settings.json',
  );
});
afterEach(() => {
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

describe('consent reminder', () => {
  it('is needed before the first recording', () => {
    expect(consentNeeded(file)).toBe(true);
  });

  it('is not needed again once acknowledged, and the time is kept', () => {
    acknowledgeConsent(file, new Date('2026-12-19T10:00:00Z'));
    expect(consentNeeded(file)).toBe(false);
    expect(
      JSON.parse(fs.readFileSync(file, 'utf8')).consentAcknowledgedAt,
    ).toBe('2026-12-19T10:00:00.000Z');
  });

  it('is needed again if the settings file is damaged (fail safe: ask)', () => {
    fs.writeFileSync(file, '{broken');
    expect(consentNeeded(file)).toBe(true);
  });

  it('keeps other settings when acknowledging', () => {
    fs.writeFileSync(file, JSON.stringify({ other: 1 }));
    acknowledgeConsent(file, new Date());
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).other).toBe(1);
  });
});
