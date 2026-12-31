// Tests that redrawing a list leaves the keyboard on the same row.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keepFocus } from './keep-focus';

const row = (held = false) => {
  const button = { focus: vi.fn() };
  return { button, contains: () => held, querySelector: () => button };
};

beforeEach(() => vi.stubGlobal('document', { activeElement: null }));

describe('keepFocus', () => {
  it('focuses the new row in the place of the focused one', () => {
    const after = [row(), row()];
    const list = { children: [row(), row(true)] as unknown[] };
    keepFocus(list as never, () => (list.children = after));
    expect(after[1].button.focus).toHaveBeenCalled();
    expect(after[0].button.focus).not.toHaveBeenCalled();
  });

  it('leaves focus alone when it was elsewhere', () => {
    const after = [row()];
    const list = { children: [row()] as unknown[] };
    keepFocus(list as never, () => (list.children = after));
    expect(after[0].button.focus).not.toHaveBeenCalled();
  });
});
