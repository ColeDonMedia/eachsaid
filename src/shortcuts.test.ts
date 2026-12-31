// Tests that every shortcut another program already holds is named.
import { describe, expect, it } from 'vitest';
import { registerShortcuts } from './shortcuts';

const list = ['P', 'B', 'R'].map((key) => ({
  keys: `CommandOrControl+Alt+${key}`,
  run: () => {},
}));

describe('registerShortcuts', () => {
  it('says nothing when all of them work', () => {
    expect(registerShortcuts(() => true, list)).toBe('');
  });

  it('names each one that is taken', () => {
    const free = (keys: string) => keys.endsWith('R');
    expect(registerShortcuts(free, list)).toContain(
      'Ctrl+Alt+P and Ctrl+Alt+B',
    );
  });
});
