// Tests for which pages count as the app's own, so no other page gets the
// app's powers.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isOwnPage } from './own-page';

const index = path.resolve(
  'Some Folder',
  'renderer',
  'main_window',
  'index.html',
);
const url = pathToFileURL(index).href;

describe('isOwnPage', () => {
  it('accepts the app page, with or without #bar', () => {
    expect(isOwnPage(url, index)).toBe(true);
    expect(isOwnPage(`${url}#bar`, index)).toBe(true);
  });
  it('refuses another file that merely sits under a renderer folder', () => {
    const other = pathToFileURL(
      path.resolve('x', 'renderer', 'evil.html'),
    ).href;
    expect(isOwnPage(other, index)).toBe(false);
  });
  it('refuses web pages, network shares and nonsense', () => {
    expect(isOwnPage('https://example.com/renderer/index.html', index)).toBe(
      false,
    );
    expect(
      isOwnPage('file://host/renderer/main_window/index.html', index),
    ).toBe(false);
    expect(isOwnPage('', index)).toBe(false);
  });
  it('in development accepts only the dev server', () => {
    const dev = 'http://localhost:5173';
    expect(isOwnPage('http://localhost:5173/#bar', index, dev)).toBe(true);
    expect(isOwnPage('http://localhost:51730/', index, dev)).toBe(false);
  });
});
