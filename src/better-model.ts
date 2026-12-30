// The optional bigger speech model (Parakeet) is a folder the person fills:
// this finds its four files, in the folder picked or one folder down.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MODEL_FILES = [
  'encoder.int8.onnx',
  'decoder.int8.onnx',
  'joiner.int8.onnx',
  'tokens.txt',
] as const;

// The official files (also listed in models/README.md). The download page
// serves a different encoder from the release archive that was tested.
export const KNOWN_SHA256: Record<(typeof MODEL_FILES)[number], string[]> = {
  'encoder.int8.onnx': [
    '92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b',
    '928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353',
  ],
  'decoder.int8.onnx': [
    '4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41',
  ],
  'joiner.int8.onnx': [
    '77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428',
  ],
  'tokens.txt': [
    'ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d',
  ],
};

// Which files in a model folder are not the tested ones. Streamed, because the
// encoder is over 600 MB.
export async function differingFiles(
  dir: string,
  expected = KNOWN_SHA256,
): Promise<string[]> {
  const different: string[] = [];
  for (const name of MODEL_FILES) {
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(path.join(dir, name)))
      hash.update(chunk);
    if (!expected[name].includes(hash.digest('hex'))) different.push(name);
  }
  return different;
}

const complete = (dir: string) =>
  MODEL_FILES.every((name) => {
    try {
      const stat = fs.statSync(path.join(dir, name));
      return stat.isFile() && stat.size > 0;
    } catch {
      return false;
    }
  });

export function findBetterModel(dir: string): string | null {
  if (complete(dir)) return dir;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const inner = path.join(dir, entry.name);
      if (entry.isDirectory() && complete(inner)) return inner;
    }
  } catch {
    return null;
  }
  return null;
}
