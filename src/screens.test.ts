import { describe, expect, it } from 'vitest';
import { isPassing, windowTitle } from './screens';

describe('window title', () => {
  it('names the screen, except on the recording screen', () => {
    expect(windowTitle('record', false)).toBe('EachSaid');
    expect(windowTitle('calls', false)).toBe('Past calls - EachSaid');
    expect(windowTitle('settings', false)).toBe('Settings - EachSaid');
  });
  it('says a recording is running whichever screen is showing', () => {
    expect(windowTitle('record', true)).toBe('● Recording - EachSaid');
    expect(windowTitle('settings', true)).toBe('● Recording - EachSaid');
  });
});

describe('status message when moving to another screen', () => {
  it('drops news that has been seen', () => {
    for (const text of [
      'Recording started.',
      'Saved.',
      'Saved (22 KB).',
      'Marked 00:12.',
    ]) {
      expect(isPassing(text)).toBe(true);
    }
  });
  it('keeps anything that says something went wrong', () => {
    for (const text of [
      'Could not start recording. Check that a microphone is connected.',
      'Live captions stopped working. The recording is still being saved.',
      'The disk is full, so recording stopped. What was recorded is saved.',
      'Nothing was being recorded.',
      'That moment could not be marked.',
    ]) {
      expect(isPassing(text)).toBe(false);
    }
  });
});
