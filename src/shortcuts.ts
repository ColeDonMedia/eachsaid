// Registers the keyboard shortcuts that work from any program, and words the
// warning for those another program already holds.
export interface Shortcut {
  keys: string; // Electron form, e.g. CommandOrControl+Alt+P
  run: () => void;
}

export function registerShortcuts(
  register: (keys: string, run: () => void) => boolean,
  list: Shortcut[],
): string {
  const taken = list
    .filter((s) => !register(s.keys, s.run))
    .map((s) => s.keys.replace('CommandOrControl', 'Ctrl'));
  if (!taken.length) return '';
  const which = taken.length === 1 ? 'that shortcut' : 'those shortcuts';
  return `Another program is using ${new Intl.ListFormat('en').format(taken)}, so ${which} will not work. The buttons still do.`;
}
