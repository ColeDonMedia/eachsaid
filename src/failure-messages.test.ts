// Tests for the plain-words messages shown when the app stops a recording itself.
import { describe, expect, it } from 'vitest';
import { failureMessage, MIC_SILENT_MESSAGE } from './failure-messages';

describe('failure messages', () => {
  it('each reason says what happened, that the audio is kept, and what to do', () => {
    for (const reason of ['disk-full', 'write-failed', 'device-lost']) {
      const text = failureMessage(reason);
      expect(text).toMatch(/saved|kept/i);
      expect(text.length).toBeGreaterThan(40);
    }
    expect(failureMessage('disk-full')).toMatch(/free up space/i);
    expect(failureMessage('device-lost')).toMatch(
      /unplugged|switched|disconnected/i,
    );
  });

  it('an unknown reason still gives a safe message, never a blank', () => {
    expect(failureMessage('something-new')).toMatch(/saved|kept/i);
  });

  it('the silent microphone warning points to the Windows setting', () => {
    expect(MIC_SILENT_MESSAGE).toMatch(/Privacy/);
    expect(MIC_SILENT_MESSAGE).toMatch(/microphone/i);
  });
});
