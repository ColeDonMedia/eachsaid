// The app's saved choices (microphone, calls folder), kept in the same
// settings.json as the consent record. Null means "use the default", so the app
// works with no setup, and a missing or damaged file never stops it.
import fs from 'node:fs';
import path from 'node:path';
import { MAX_CORRECTIONS, type Correction } from './corrections';

export const BAR_SIZES = ['normal', 'large', 'huge'] as const;
export const BAR_THEMES = ['light', 'dark', 'contrast'] as const;
export type BarSize = (typeof BAR_SIZES)[number];
export type BarTheme = (typeof BAR_THEMES)[number];

export type AppSettings = {
  callsFolder: string | null;
  micDeviceId: string | null;
  barSize: BarSize;
  barTheme: BarTheme;
  // Calls older than this many days are deleted at start; null means never.
  autoDeleteDays: number | null;
  // Words the speech engine gets wrong, and what to show instead.
  corrections: Correction[];
  // Offer to keep voiceprints of people you name, and suggest names later.
  rememberVoices: boolean;
  // The model file for summaries made on this PC; null until one is picked.
  summaryModel: string | null;
  // Folder of the optional bigger speech model, used after a call.
  betterModel: string | null;
  // Correct each live caption with the bigger model. Off unless switched on.
  fixCaptions: boolean;
  // Keep the main window out of screen sharing and capture (the captions
  // window always is, see D-007).
  hideFromSharing: boolean;
  // Play saved calls with both voices evened out, in both ears.
  clearerPlayback: boolean;
};

function readAll(file: string): Record<string, unknown> {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function cleanCorrections(value: unknown): Correction[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (c): c is Correction =>
        typeof c?.from === 'string' &&
        c.from !== '' &&
        typeof c?.to === 'string',
    )
    .slice(0, MAX_CORRECTIONS)
    .map((c) => ({ from: c.from.slice(0, 100), to: c.to.slice(0, 100) }));
}

const text = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);

export function readAppSettings(file: string): AppSettings {
  const all = readAll(file);
  return {
    callsFolder: text(all.callsFolder),
    micDeviceId: text(all.micDeviceId),
    barSize: BAR_SIZES.find((s) => s === all.barSize) ?? 'normal',
    barTheme: BAR_THEMES.find((s) => s === all.barTheme) ?? 'dark',
    autoDeleteDays:
      typeof all.autoDeleteDays === 'number' &&
      Number.isInteger(all.autoDeleteDays) &&
      all.autoDeleteDays >= 1
        ? all.autoDeleteDays
        : null,
    corrections: cleanCorrections(all.corrections),
    rememberVoices: all.rememberVoices === true,
    summaryModel: text(all.summaryModel),
    betterModel: text(all.betterModel),
    fixCaptions: all.fixCaptions === true,
    hideFromSharing: all.hideFromSharing !== false,
    clearerPlayback: all.clearerPlayback !== false,
  };
}

// Before writing, only a missing file counts as empty. A damaged one is copied
// aside first; one that cannot be read at all is left as it is (this throws).
function readForWrite(file: string): Record<string, unknown> {
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === 'object') return value;
  } catch {
    // Kept below.
  }
  fs.copyFileSync(file, `${file}.bad`);
  return {};
}

// Only the named keys change; everything else in the file is kept. Written to
// a temporary file first so a crash cannot leave half a file.
export function writeSettings(
  file: string,
  patch: Record<string, unknown>,
): void {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    tmp,
    JSON.stringify({ ...readForWrite(file), ...patch }, null, 2),
  );
  fs.renameSync(tmp, file);
}

export const saveAppSettings = (
  file: string,
  patch: Partial<AppSettings>,
): void => writeSettings(file, patch);

// Under the home folder, not Documents: OneDrive often syncs Documents, which
// would copy recordings off the PC.
export function defaultCallsFolder(home: string): string {
  return path.join(home, 'EachSaid', 'Calls');
}

// A folder the app may use for calls: an absolute path it can create and write
// in. Anything else is refused so a bad choice cannot break recording.
export function usableCallsFolder(folder: unknown): folder is string {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) return false;
  try {
    fs.mkdirSync(folder, { recursive: true });
    if (!fs.statSync(folder).isDirectory()) return false;
    const probe = path.join(folder, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, '');
    fs.rmSync(probe);
    return true;
  } catch {
    return false;
  }
}

// The folder the next start will use: the one whose old calls get deleted.
export function nextCallsFolder(
  saved: string | null,
  defaultFolder: string,
  override?: string,
): string {
  return override ?? saved ?? defaultFolder;
}

// Days to purge after, or null to delete nothing: when the chosen folder is
// missing the app falls back to another one, which nobody agreed to clean.
export function purgeDays(
  saved: { callsFolder: string | null; autoDeleteDays: number | null },
  activeFolder: string,
  defaultFolder: string,
  override?: string,
): number | null {
  const agreed = nextCallsFolder(saved.callsFolder, defaultFolder, override);
  return path.resolve(activeFolder) === path.resolve(agreed)
    ? saved.autoDeleteDays
    : null;
}

// False when the chosen folder is missing: its old calls cannot be counted, so
// automatic delete must not be agreed to blind.
export function autoDeleteCountable(
  saved: string | null,
  override?: string,
): boolean {
  return override !== undefined || saved === null || usableCallsFolder(saved);
}

// What to save when another calls folder is picked. Automatic delete was agreed
// for the old folder, so it is turned off rather than run on a new one unasked.
export function folderChange(
  saved: string | null,
  next: string | null,
  defaultFolder: string,
): { callsFolder: string | null; autoDeleteDays?: null } {
  const same =
    path.resolve(saved ?? defaultFolder) ===
    path.resolve(next ?? defaultFolder);
  return same
    ? { callsFolder: next }
    : { callsFolder: next, autoDeleteDays: null };
}

// True when the folder chosen in Settings is not the one this run is using
// (the folder is read once at launch). A test override fixes the folder, so
// Settings never claims a restart would change it.
export function restartNeeded(
  saved: string | null,
  inUse: string,
  defaultFolder: string,
  overridden = false,
): boolean {
  return !overridden && (saved ?? defaultFolder) !== inUse;
}
