// The app's three screens and what the window is called on each. Kept free of
// the page so it can be tested.
export const SCREENS = {
  record: 'Record',
  calls: 'Past calls',
  settings: 'Settings',
} as const;

export type Screen = keyof typeof SCREENS;

export function windowTitle(screen: Screen, recording: boolean): string {
  if (recording) return '● Recording - EachSaid';
  return screen === 'record' ? 'EachSaid' : `${SCREENS[screen]} - EachSaid`;
}

// Routine news may be cleared on leaving a screen. A failure must not be: the
// user may be on another screen when it arrives.
export function isPassing(message: string): boolean {
  return /^(Recording started\.|Saved( \([^)]*\))?\.|Marked [\d:]+\.)$/.test(
    message,
  );
}
