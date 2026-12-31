// Tests for what people are told when live captions fail during a call.
import { describe, expect, it } from 'vitest';
import { captionTrouble } from './caption-trouble';

describe('caption trouble', () => {
  it('says captions are restarting', () => {
    expect(captionTrouble('restarting')).toMatch(/restarting/i);
  });

  it('says captions stopped, and that the recording goes on', () => {
    const text = captionTrouble('The caption engine stopped.');
    expect(text).toMatch(/captions stopped/i);
    expect(text).toMatch(/still being saved/i);
  });
});
