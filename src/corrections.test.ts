import { describe, expect, it } from 'vitest';
import {
  applyCorrections,
  formatCorrections,
  parseCorrections,
} from './corrections';

describe('parseCorrections', () => {
  it('reads one "heard = written" pair per line', () => {
    expect(
      parseCorrections('jon = John\r\n\n  cue bernetes=Kubernetes '),
    ).toEqual([
      { from: 'jon', to: 'John' },
      { from: 'cue bernetes', to: 'Kubernetes' },
    ]);
  });

  it('skips lines that are not a pair', () => {
    expect(parseCorrections('jon\n= John\njon =\n')).toEqual([]);
  });

  it('writes a list back the way it is typed', () => {
    expect(formatCorrections([{ from: 'jon', to: 'John' }])).toBe('jon = John');
  });
});

describe('applyCorrections', () => {
  const list = parseCorrections('jon = John\nacme = ACME Corp');

  it('replaces whole words whatever their case', () => {
    expect(applyCorrections("Jon's plan for Acme, JON.", list)).toBe(
      "John's plan for ACME Corp, John.",
    );
  });

  it('never replaces inside a longer word', () => {
    expect(applyCorrections('Jonathan and bjon', list)).toBe(
      'Jonathan and bjon',
    );
  });

  it('treats special characters as plain text', () => {
    expect(
      applyCorrections('we use c++ daily', parseCorrections('c++ = C++')),
    ).toBe('we use C++ daily');
    expect(applyCorrections('a.b axb', parseCorrections('a.b = AB'))).toBe(
      'AB axb',
    );
  });

  it('prefers the longer phrase and never corrects a correction', () => {
    const both = parseCorrections('new = old\nnew york = NYC\nold = older');
    expect(applyCorrections('new york is new', both)).toBe('NYC is old');
  });

  it('puts a dollar sign in the written word as it is', () => {
    expect(
      applyCorrections('five bucks', parseCorrections('bucks = $& USD')),
    ).toBe('five $& USD');
  });
});
