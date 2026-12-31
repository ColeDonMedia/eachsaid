// Recording session rules (no Electron here, so it is fully testable):
// consent before the first recording, one recording at a time, and stop
// always finishes and saves.
import {
  appendChunk,
  createCall,
  finishCall,
  readMeta,
  type Call,
  type CallMeta,
  type StopReason,
} from './call-store';
import { addBookmark } from './bookmarks';
import { acknowledgeConsent, consentNeeded } from './consent';

type Options = {
  callsRoot: string;
  settingsFile: string;
  now: () => Date;
  // Tests swap this to simulate a failing disk.
  append?: (call: Call, bytes: Uint8Array) => void;
  // Called once when the app stops the call itself (disk full and so on).
  onFailure?: (reason: StopReason) => void;
};

export type StartResult =
  | { ok: true; dir: string }
  | { ok: false; reason: 'consent-needed' | 'already-recording' };

export type StopResult =
  | { ok: true; dir: string; meta: CallMeta }
  // 'notes-not-written': the call ended and its audio is on disk; the next
  // start repairs it.
  | { ok: false; reason?: 'notes-not-written' };

export class RecordingSession {
  private call: Call | null = null;
  private startedMs = 0;

  constructor(private readonly options: Options) {}

  get active(): boolean {
    return this.call !== null;
  }

  // The folder of the call being recorded, or null between calls.
  get dir(): string | null {
    return this.call?.dir ?? null;
  }

  consentNeeded(): boolean {
    return consentNeeded(this.options.settingsFile);
  }

  acknowledgeConsent(): void {
    acknowledgeConsent(this.options.settingsFile, this.options.now());
  }

  start(): StartResult {
    if (this.call) return { ok: false, reason: 'already-recording' };
    if (this.consentNeeded()) return { ok: false, reason: 'consent-needed' };
    const now = this.options.now();
    this.call = createCall(this.options.callsRoot, now);
    this.startedMs = now.getTime();
    return { ok: true, dir: this.call.dir };
  }

  chunk(bytes: unknown): boolean {
    if (!this.call || !(bytes instanceof Uint8Array)) return false;
    try {
      (this.options.append ?? appendChunk)(this.call, bytes);
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      this.stopWithReason(code === 'ENOSPC' ? 'disk-full' : 'write-failed');
      return false;
    }
  }

  // "Mark this moment": how many seconds into the call, saved beside it.
  // Null when nothing is being recorded or the note could not be written.
  mark(): number | null {
    if (!this.call) return null;
    const sec = Math.floor(
      (this.options.now().getTime() - this.startedMs) / 1000,
    );
    try {
      addBookmark(this.call.dir, sec);
    } catch {
      return null;
    }
    return sec;
  }

  // The app ends the call itself: keep everything saved so far and say why.
  stopWithReason(reason: StopReason): void {
    if (!this.call) return;
    const call = this.call;
    this.call = null;
    try {
      finishCall(call, this.options.now(), reason);
    } catch {
      // Even the notes file may not fit; the audio already on disk stays,
      // and the next start repairs the call as "recovered".
    }
    this.options.onFailure?.(reason);
  }

  stop(): StopResult {
    if (!this.call) return { ok: false };
    const call = this.call;
    this.call = null;
    try {
      finishCall(call, this.options.now());
      return { ok: true, dir: call.dir, meta: readMeta(call.dir) };
    } catch {
      return { ok: false, reason: 'notes-not-written' };
    }
  }
}
