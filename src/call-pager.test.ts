import { describe, expect, it } from 'vitest';
import { CallPager } from './call-pager';

// A store of saved calls, newest first, served two to a page.
const setup = (saved: string[]) => {
  const rows: string[] = [];
  const pager = new CallPager<string>(
    async (offset) => ({
      calls: saved.slice(offset, offset + 2),
      total: saved.length,
    }),
    { clear: () => (rows.length = 0), append: (c) => void rows.push(c) },
  );
  return { rows, pager };
};

describe('CallPager', () => {
  it('shows a call recorded after the first load once reloaded', async () => {
    const saved: string[] = [];
    const { rows, pager } = setup(saved);
    await pager.more();
    saved.unshift('first');
    await pager.reload();
    saved.unshift('second');
    await pager.reload();
    expect(rows).toEqual(['second', 'first']);
    expect(pager.total).toBe(2);
    expect(pager.hasMore).toBe(false);
  });

  it('does not repeat rows when loads overlap', async () => {
    const { rows, pager } = setup(['c', 'b', 'a']);
    await Promise.all([pager.more(), pager.reload(), pager.more()]);
    expect(rows).toEqual(['c', 'b', 'a']);
  });

  it('keeps the rows it has when the list cannot be read', async () => {
    const rows: string[] = [];
    let broken = false;
    const pager = new CallPager<string>(
      async () => (broken ? null : { calls: ['a'], total: 1 }),
      { clear: () => (rows.length = 0), append: (c) => void rows.push(c) },
    );
    await pager.more();
    broken = true;
    expect(await pager.reload()).toBe(false);
    expect(rows).toEqual(['a']);
  });
});
