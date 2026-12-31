// Tests for the window menu: nothing in it can reload or close a live call,
// and the zoom keys low-vision users need are still there.
import { describe, expect, it } from 'vitest';
import { MENU } from './app-menu';

const items = MENU.flatMap((m) => [m, ...(m.submenu ?? [])]);
const roles = items.map((i) => i.role);

describe('window menu', () => {
  it('has no reload, close or developer tools', () => {
    for (const role of [
      'reload',
      'forceReload',
      'close',
      'toggleDevTools',
      'viewMenu',
      'windowMenu',
      'fileMenu',
    ])
      expect(roles).not.toContain(role);
  });

  it('keeps editing and zoom, including plain Ctrl+=', () => {
    for (const role of ['editMenu', 'zoomIn', 'zoomOut', 'resetZoom'])
      expect(roles).toContain(role);
    expect(items.map((i) => i.accelerator)).toContain('CommandOrControl+=');
  });
});
