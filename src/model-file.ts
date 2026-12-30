// Is the picked file a model the engine can read? Model files start "GGUF".
import fs from 'node:fs';

export function isModelFile(file: string): boolean {
  let handle: number | null = null;
  try {
    handle = fs.openSync(file, 'r');
    const start = Buffer.alloc(4);
    fs.readSync(handle, start, 0, 4, 0);
    return start.toString('latin1') === 'GGUF';
  } catch {
    return false;
  } finally {
    if (handle !== null) fs.closeSync(handle);
  }
}
