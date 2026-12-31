// The window menu. Electron's default one has Reload (Ctrl+R) and Close
// (Ctrl+W), either of which would end a live call by accident, so only editing
// and zoom are kept.
type Item = Electron.MenuItemConstructorOptions & { submenu?: Item[] };

export const MENU: Item[] = [
  { role: 'editMenu' },
  {
    label: 'View',
    submenu: [
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      // Ctrl+= is the same key as Ctrl+Plus without needing Shift.
      {
        role: 'zoomIn',
        accelerator: 'CommandOrControl+=',
        visible: false,
      },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ],
  },
];
