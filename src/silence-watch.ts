// Silence watcher: a microphone blocked in Windows privacy settings looks like
// perfect silence. Feed it the loudest sample of each short window; it says
// "silent" once the sound has stayed under the floor for the whole wait.
export type SilenceOptions = { floor: number; afterMs: number };

export class SilenceWatch {
  private quietSince: number | null = null;

  constructor(private readonly options: SilenceOptions) {}

  push(peak: number, nowMs: number): 'ok' | 'silent' {
    if (peak > this.options.floor) {
      this.quietSince = null;
      return 'ok';
    }
    this.quietSince ??= nowMs;
    return nowMs - this.quietSince >= this.options.afterMs ? 'silent' : 'ok';
  }
}
