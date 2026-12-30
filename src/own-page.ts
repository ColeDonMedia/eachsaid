// Which pages are the app's own. Only these may call the main process, use the
// microphone or be navigated to.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function isOwnPage(
  url: string,
  indexFile: string,
  devServer?: string,
): boolean {
  try {
    if (devServer) return new URL(url).origin === new URL(devServer).origin;
    const u = new URL(url);
    // A host means a file on another computer, never the app's own.
    if (u.protocol !== 'file:' || u.host) return false;
    u.hash = '';
    u.search = '';
    // Windows paths differ only in letter case for the same file.
    return (
      path.resolve(fileURLToPath(u)).toLowerCase() ===
      path.resolve(indexFile).toLowerCase()
    );
  } catch {
    return false;
  }
}
