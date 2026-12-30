import { createHash } from 'node:crypto';
// Tests for recognising the folder of the optional bigger speech model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MODEL_FILES,
  KNOWN_SHA256,
  differingFiles,
  findBetterModel,
} from './better-model';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-better-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const folder = (name: string, files: readonly string[]) => {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');
  return dir;
};

describe('findBetterModel', () => {
  it('accepts a folder that holds the four files', () => {
    const dir = folder('direct', MODEL_FILES);
    expect(findBetterModel(dir)).toBe(dir);
  });
  it('finds them one folder down, as a copied folder may leave them', () => {
    const inner = folder(path.join('outer', 'inner'), MODEL_FILES);
    expect(findBetterModel(path.join(root, 'outer'))).toBe(inner);
  });
  it('refuses a folder with a file missing or empty, or no folder', () => {
    expect(findBetterModel(folder('part', MODEL_FILES.slice(1)))).toBeNull();
    const empty = folder('empty', MODEL_FILES);
    fs.writeFileSync(path.join(empty, MODEL_FILES[0]), '');
    expect(findBetterModel(empty)).toBeNull();
    expect(findBetterModel(path.join(root, 'gone'))).toBeNull();
  });
});

describe('differingFiles', () => {
  const hash = (text: string) =>
    createHash('sha256').update(text).digest('hex');

  it('names the files that are not the ones tested', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-hash-'));
    for (const name of MODEL_FILES)
      fs.writeFileSync(path.join(dir, name), name);
    const expected = Object.fromEntries(
      MODEL_FILES.map((name) => [name, [hash(name)]]),
    ) as typeof KNOWN_SHA256;
    expect(await differingFiles(dir, expected)).toEqual([]);
    fs.writeFileSync(path.join(dir, 'joiner.int8.onnx'), 'changed');
    expect(await differingFiles(dir, expected)).toEqual(['joiner.int8.onnx']);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('pins the hashes that models/README.md lists', () => {
    const readme = fs.readFileSync(
      path.resolve(__dirname, '..', 'models', 'README.md'),
      'utf8',
    );
    for (const name of MODEL_FILES)
      for (const sum of KNOWN_SHA256[name]) expect(readme).toContain(sum);
  });

  it('accepts the encoder the download page serves', () => {
    expect(KNOWN_SHA256['encoder.int8.onnx']).toContain(
      '928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353',
    );
  });
});
