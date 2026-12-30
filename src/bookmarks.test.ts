import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addBookmark, readBookmarks } from './bookmarks';

describe('bookmarks', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-marks-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('keeps marked moments in time order', () => {
    addBookmark(dir, 90.7);
    addBookmark(dir, 12);
    expect(readBookmarks(dir)).toEqual([12, 90]);
  });

  it('counts a second press within the same second once', () => {
    addBookmark(dir, 5.1);
    addBookmark(dir, 5.9);
    expect(readBookmarks(dir)).toEqual([5]);
  });

  it('reads none when there is no file, and skips damaged lines', () => {
    expect(readBookmarks(dir)).toEqual([]);
    fs.writeFileSync(
      path.join(dir, 'bookmarks.jsonl'),
      '{"sec":3}\nnot json\n{"sec":-1}\n{"sec":"4"}\n',
    );
    expect(readBookmarks(dir)).toEqual([3]);
  });

  it('ignores a time that is not a number', () => {
    addBookmark(dir, Number.NaN);
    expect(readBookmarks(dir)).toEqual([]);
  });
});
