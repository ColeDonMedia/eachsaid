// The on-screen captions window's rules, kept free of Electron so they can be
// tested: always on top, hidden from screen sharing before it is first shown
// (D-007), closing only hides it, shown while a call is recorded, and placed
// where video captions go.

export type BarWindow = {
  setContentProtection(on: boolean): void;
  setAlwaysOnTop(on: boolean, level?: string): void;
  show(): void;
  hide(): void;
  isVisible(): boolean;
  onClose(handler: (e: { preventDefault(): void }) => void): void;
  destroy(): void;
};

export type Area = { x: number; y: number; width: number; height: number };

const CONTROLS_GAP = 80; // room for a video player's or call's buttons

// Bottom centre of the given screen, or where the owner dragged it, as long as
// that is still on a screen that exists.
export function captionBounds(
  areas: Area[],
  home: Area,
  saved?: { x: number; y: number } | null,
): Area {
  const width = Math.min(BAR_OPTIONS.width, home.width);
  const height = Math.min(BAR_OPTIONS.height, home.height);
  if (saved) {
    const cx = saved.x + width / 2;
    const cy = saved.y + height / 2;
    const onScreen = areas.some(
      (a) =>
        cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height,
    );
    if (onScreen) return { x: saved.x, y: saved.y, width, height };
  }
  return {
    x: home.x + Math.round((home.width - width) / 2),
    y: Math.max(home.y, home.y + home.height - height - CONTROLS_GAP),
    width,
    height,
  };
}

// Window options the main process passes to Electron. Transparent so the
// page's own dark panel decides how it looks over any background.
export const BAR_OPTIONS = {
  width: 1000,
  height: 480,
  minWidth: 320,
  minHeight: 90,
  frame: false,
  transparent: true,
  resizable: true,
  movable: true,
  skipTaskbar: true,
  show: false,
  focusable: true,
} as const;

export class SubtitleBar {
  private win: BarWindow | null = null;
  private recording = false;
  private gone = false;

  constructor(private readonly make: () => BarWindow) {}

  private ensure(): BarWindow {
    if (this.win) return this.win;
    const win = this.make();
    // First, before anything can be drawn: keep it out of screen sharing.
    win.setContentProtection(true);
    // 'screen-saver' level stays above full-screen call windows too.
    win.setAlwaysOnTop(true, 'screen-saver');
    win.onClose((e) => {
      e.preventDefault();
      win.hide();
    });
    this.win = win;
    return win;
  }

  isShown(): boolean {
    return this.win?.isVisible() ?? false;
  }

  // Made ahead of the first call, so its page hears the first words.
  load(): void {
    if (!this.gone) this.ensure();
  }

  // Only a change shows or hides, so captions hidden mid-call stay hidden.
  setRecording(on: boolean): void {
    if (this.gone || on === this.recording) return;
    this.recording = on;
    const win = this.ensure();
    if (on) win.show();
    else win.hide();
  }

  // The app window closed: a hidden captions window must not keep it running.
  destroy(): void {
    this.gone = true;
    this.win?.destroy();
    this.win = null;
  }

  toggle(): void {
    if (this.gone) return;
    const win = this.ensure();
    if (win.isVisible()) win.hide();
    else win.show();
  }
}
