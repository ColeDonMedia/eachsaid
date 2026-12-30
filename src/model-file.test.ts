// Tests for recognising a summary model file the person picked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isModelFile } from './model-file';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-model-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const make = (name: string, content: string) => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, content);
  return file;
};

describe('isModelFile', () => {
  it('accepts a file that starts the way model files do', () => {
    expect(isModelFile(make('a.gguf', 'GGUF rest'))).toBe(true);
  });
  it('refuses other files, missing files and folders', () => {
    expect(isModelFile(make('b.gguf', 'not a model'))).toBe(false);
    expect(isModelFile(path.join(dir, 'gone.gguf'))).toBe(false);
    expect(isModelFile(dir)).toBe(false);
  });
});
