// Tests for the floating subtitle bar's window rules: always on top, hidden
// from screen sharing before it is ever shown, closing only hides it.
import { describe, expect, it } from 'vitest';
import {
  BAR_OPTIONS,
  captionBounds,
  SubtitleBar,
  type BarWindow,
} from './subtitle-bar';

function fakeWindow() {
  const calls: string[] = [];
  let visible = false;
  let onClose: ((e: { preventDefault(): void }) => void) | null = null;
  const win: BarWindow = {
    setContentProtection: (on) => calls.push(`protect:${on}`),
    setAlwaysOnTop: (on, level) => calls.push(`top:${on}:${level}`),
    show: () => {
      calls.push('show');
      visible = true;
    },
    hide: () => {
      calls.push('hide');
      visible = false;
    },
    isVisible: () => visible,
    destroy: () => {
      calls.push('destroy');
      visible = false;
    },
    onClose: (fn) => {
      onClose = fn;
    },
  };
  return {
    win,
    calls,
    close: () => {
      let prevented = false;
      onClose?.({ preventDefault: () => (prevented = true) });
      return prevented;
    },
  };
}

describe('SubtitleBar', () => {
  it('turns on hiding-from-screen-sharing before the window is first shown', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.toggle();
    expect(f.calls.indexOf('protect:true')).toBeGreaterThanOrEqual(0);
    expect(f.calls.indexOf('protect:true')).toBeLessThan(
      f.calls.indexOf('show'),
    );
  });

  it('stays on top of other windows, including full-screen ones', () => {
    const f = fakeWindow();
    new SubtitleBar(() => f.win).toggle();
    expect(f.calls).toContain('top:true:screen-saver');
  });

  it('shows and hides with the same key', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    expect(bar.isShown()).toBe(false);
    bar.toggle();
    expect(bar.isShown()).toBe(true);
    bar.toggle();
    expect(bar.isShown()).toBe(false);
  });

  it('closing the window only hides it, so it can come back', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.toggle();
    expect(f.close()).toBe(true);
    expect(bar.isShown()).toBe(false);
    bar.toggle();
    expect(bar.isShown()).toBe(true);
  });

  it('does not make a window until it is asked for', () => {
    let made = 0;
    const bar = new SubtitleBar(() => {
      made++;
      return fakeWindow().win;
    });
    expect(made).toBe(0);
    bar.toggle();
    bar.toggle();
    bar.toggle();
    expect(made).toBe(1);
  });
});

describe('BAR_OPTIONS', () => {
  it('is movable and resizable, without a frame, and out of the taskbar', () => {
    expect(BAR_OPTIONS.frame).toBe(false);
    expect(BAR_OPTIONS.resizable).toBe(true);
    expect(BAR_OPTIONS.movable).toBe(true);
    expect(BAR_OPTIONS.skipTaskbar).toBe(true);
  });
});

describe('captions during a recording', () => {
  it('can be loaded ahead, hidden, so the first words are not lost', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.load();
    expect(f.calls).toContain('protect:true');
    expect(bar.isShown()).toBe(false);
  });

  it('appear when recording starts and go when it ends', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.setRecording(true);
    expect(bar.isShown()).toBe(true);
    bar.setRecording(false);
    expect(bar.isShown()).toBe(false);
  });

  it('stay hidden if hidden during the call', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.setRecording(true);
    bar.toggle();
    bar.setRecording(true);
    expect(bar.isShown()).toBe(false);
  });

  it('are removed for good when the app window closes, so the app can quit', () => {
    const f = fakeWindow();
    const bar = new SubtitleBar(() => f.win);
    bar.load();
    bar.destroy();
    bar.setRecording(false);
    expect(f.calls).toContain('destroy');
    expect(f.calls.filter((c) => c === 'protect:true')).toHaveLength(1);
  });
});

describe('where the captions go', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('sit at the bottom centre, above the video controls', () => {
    const b = captionBounds([screen], screen);
    expect(b.x + b.width / 2).toBe(960);
    expect(b.y + b.height).toBe(1040 - 80);
  });

  it('stay where they were dragged to', () => {
    const b = captionBounds([screen], screen, { x: 100, y: 50 });
    expect([b.x, b.y]).toEqual([100, 50]);
  });

  it('go back to the bottom if that screen is gone', () => {
    const b = captionBounds([screen], screen, { x: 2500, y: 300 });
    expect(b).toEqual(captionBounds([screen], screen));
  });

  it('fit on a small screen', () => {
    const small = { x: 0, y: 0, width: 640, height: 400 };
    const b = captionBounds([small], small);
    expect(b.width).toBeLessThanOrEqual(640);
    expect(b.y).toBeGreaterThanOrEqual(0);
  });
});
