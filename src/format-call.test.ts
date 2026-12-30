// Tests for the plain-words call length and size shown in the calls list.
import { describe, expect, it } from 'vitest';
import { formatLength, formatSize } from './format-call';

describe('formatLength', () => {
  it('says minutes and seconds, hours when long', () => {
    expect(formatLength(45)).toBe('45 s');
    expect(formatLength(300)).toBe('5 min');
    expect(formatLength(1830)).toBe('30 min 30 s');
    expect(formatLength(3725)).toBe('1 h 2 min');
  });
  it('says unknown, not zero, when the length is not known', () => {
    expect(formatLength(null)).toBe('length unknown');
  });
});

describe('formatSize', () => {
  it('uses KB and MB', () => {
    expect(formatSize(900)).toBe('1 KB');
    expect(formatSize(2_500_000)).toBe('2.4 MB');
  });
  it('says unknown when not known', () => {
    expect(formatSize(null)).toBe('size unknown');
  });
});
