// The pinned question: the one line kept at the top of the subtitle bar so it
// is not lost while you answer. Only the other side's questions are pinned
// automatically; what You say never sets or replaces it. A line can also be
// pinned or unpinned by hand. Pure logic, no screen code.
import { isQuestion } from './question-detect';
import type { CaptionLine } from './caption-board';

export type PinnedLine = CaptionLine & { manual: boolean };

// A line keeps its identity when its words are corrected.
const keyOf = (l: CaptionLine) => `${l.side}|${l.startSec}`;

export class PinState {
  pinned: PinnedLine | null = null;
  onChange?: () => void;

  // Questions already pinned or passed over, so a dismissed question does not pin again.
  private seen = new Set<string>();

  // Look at the finished lines (oldest first); pin the newest unseen question.
  update(lines: CaptionLine[]): void {
    let found: CaptionLine | undefined;
    for (const l of lines) {
      const key = keyOf(l);
      const held = this.pinned;
      if (held && keyOf(held) === key && held.text !== l.text)
        this.set({ ...l, manual: held.manual });
      if (this.seen.has(key)) continue;
      if (l.side !== 'others' || !isQuestion(l.text)) continue;
      this.seen.add(key);
      found = l;
    }
    // A correction can turn an old line into a question: a newer pin stays.
    if (found && !(this.pinned && this.pinned.startSec > found.startSec))
      this.set({ ...found, manual: false });
  }

  // Pin this line by hand, or unpin it when it is already the pinned one.
  toggle(line: CaptionLine): void {
    if (this.pinned && keyOf(this.pinned) === keyOf(line)) {
      this.dismiss();
      return;
    }
    this.seen.add(keyOf(line));
    this.set({ ...line, manual: true });
  }

  // The keyboard route: unpins whatever is pinned, otherwise pins the newest.
  toggleNewest(lines: CaptionLine[]): void {
    if (this.pinned) {
      this.dismiss();
      return;
    }
    const last = lines[lines.length - 1];
    if (last) this.toggle(last);
    else this.dismiss();
  }

  dismiss(): void {
    if (!this.pinned) return;
    this.pinned = null;
    this.onChange?.();
  }

  reset(): void {
    this.seen.clear();
    this.dismiss();
  }

  private set(line: PinnedLine): void {
    this.pinned = line;
    this.onChange?.();
  }
}
