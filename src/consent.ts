// Consent reminder state: the reminder shows before the first recording and
// stays quiet afterwards. A missing or damaged settings file means "ask".
import fs from 'node:fs';
import { writeSettings } from './app-settings';

function readSettings(file: string): Record<string, unknown> {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function consentNeeded(file: string): boolean {
  return typeof readSettings(file).consentAcknowledgedAt !== 'string';
}

export function acknowledgeConsent(file: string, now: Date): void {
  writeSettings(file, { consentAcknowledgedAt: now.toISOString() });
}
