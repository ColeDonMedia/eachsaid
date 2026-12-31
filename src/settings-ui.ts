// The "Settings" part of the window: pick a microphone and the folder where
// calls are saved. Both have working defaults, so nothing here is required.
// Text is set with textContent only.

export type SettingsSnapshot = {
  micDeviceId: string | null;
  barSize: string;
  barTheme: string;
  autoDeleteDays: number | null;
  corrections: string;
  hideFromSharing: boolean;
  clearerPlayback: boolean;
  savedFolder: string | null;
  activeFolder: string;
  defaultFolder: string;
  restartNeeded: boolean;
};

export type SettingsBridge = {
  get: () => Promise<SettingsSnapshot | null>;
  setMic: (id: string | null) => Promise<SettingsSnapshot | null>;
  setAutoDelete: (days: number | null) => Promise<
    | (SettingsSnapshot & {
        result?: 'saved' | 'cancelled' | 'unavailable';
      })
    | null
  >;
  setBarLook: (size: string, theme: string) => Promise<SettingsSnapshot | null>;
  setHideFromSharing: (hide: boolean) => Promise<SettingsSnapshot | null>;
  chooseFolder: () => Promise<
    (SettingsSnapshot & { result: 'saved' | 'cancelled' | 'unusable' }) | null
  >;
  resetFolder: () => Promise<SettingsSnapshot | null>;
  setCorrections: (typed: string) => Promise<SettingsSnapshot | null>;
  setClearerPlayback: (on: boolean) => Promise<SettingsSnapshot | null>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export async function startSettingsUi(bridge: SettingsBridge): Promise<void> {
  const mic = byId<HTMLSelectElement>('mic-select');
  const folder = byId<HTMLElement>('folder-current');
  const status = byId<HTMLElement>('settings-status');
  const reset = byId<HTMLButtonElement>('folder-reset');

  const showFolder = (s: SettingsSnapshot) => {
    folder.textContent = s.savedFolder ?? s.defaultFolder;
    reset.hidden = s.savedFolder === null;
    status.textContent = s.restartNeeded
      ? 'Close and reopen EachSaid to start saving calls in this folder. Calls already saved stay where they are.'
      : '';
  };

  const fillMics = async (selected: string | null) => {
    let devices: MediaDeviceInfo[] = [];
    try {
      devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'audioinput' && d.deviceId !== 'default',
      );
    } catch {
      devices = [];
    }
    const options = [new Option('System default microphone', '')];
    devices.forEach((d, i) =>
      options.push(new Option(d.label || `Microphone ${i + 1}`, d.deviceId)),
    );
    // A saved choice that is not plugged in stays visible instead of vanishing.
    if (selected && !devices.some((d) => d.deviceId === selected)) {
      options.push(new Option('Saved microphone (not connected)', selected));
    }
    mic.replaceChildren(...options);
    mic.value = selected ?? '';
  };

  const current = await bridge.get();
  if (!current) return;
  const words = byId<HTMLTextAreaElement>('corrections');
  words.value = current.corrections;
  byId('corrections-save').addEventListener('click', async () => {
    const typed = words.value.split('\n').filter((l) => l.trim()).length;
    const result = await bridge.setCorrections(words.value);
    const note = byId('corrections-status');
    if (!result) {
      note.textContent = 'The corrections could not be saved.';
      return;
    }
    const kept = result.corrections.split('\n').filter(Boolean).length;
    // Lines without "heard = written" are left in the box so they can be fixed.
    if (kept === typed) words.value = result.corrections;
    note.textContent =
      `Saved ${kept} ${kept === 1 ? 'correction' : 'corrections'}.` +
      (kept < typed
        ? ` ${typed - kept} ${typed - kept === 1 ? 'line was' : 'lines were'} not used: each needs the form heard = written.`
        : '');
  });

  await fillMics(current.micDeviceId);
  const hide = byId<HTMLInputElement>('hide-sharing');
  hide.checked = current.hideFromSharing;
  hide.addEventListener('change', async () => {
    const wanted = hide.checked;
    const result = await bridge.setHideFromSharing(wanted).catch(() => null);
    if (!result) {
      hide.checked = !wanted;
      status.textContent = 'Not changed. The setting could not be saved.';
      return;
    }
    status.textContent = wanted
      ? 'Saved. This window is hidden from screen sharing.'
      : 'Saved. People you share your screen with can now see this window.';
  });
  const size = byId<HTMLSelectElement>('bar-size');
  const theme = byId<HTMLSelectElement>('bar-theme');
  size.value = current.barSize;
  theme.value = current.barTheme;
  const saveLook = async () => {
    await bridge.setBarLook(size.value, theme.value);
    status.textContent = 'Saved. The captions change straight away.';
  };
  const auto = byId<HTMLSelectElement>('auto-delete');
  auto.value =
    current.autoDeleteDays === null ? '' : String(current.autoDeleteDays);
  let autoShown = auto.value;
  // Arrow keys change a closed list at once, so only Apply saves and asks.
  // "Never" deletes nothing, so it is saved at once: left unsaved, calls would
  // go on being deleted.
  auto.addEventListener('change', () => {
    if (auto.value === '') return void apply();
    status.textContent =
      auto.value === autoShown ? '' : 'Not saved yet. Press Apply.';
  });
  const apply = async () => {
    // The list can move on while this saves, so report what was sent.
    const value = auto.value;
    const label =
      value === '' ? '' : auto.options[auto.selectedIndex].text.toLowerCase();
    const result = await bridge
      .setAutoDelete(value === '' ? null : Number(value))
      .catch(() => null);
    if (!result) {
      auto.value = autoShown;
      status.textContent = 'Not changed. The setting could not be saved.';
      return;
    }
    if (result?.result === 'unavailable') {
      auto.value = autoShown;
      status.textContent =
        'Not changed. Your calls folder cannot be opened. Reconnect it, then try again.';
      return;
    }
    if (result?.result === 'cancelled') {
      auto.value = autoShown;
      status.textContent = 'Not changed. Calls are deleted only as before.';
      return;
    }
    autoShown = value;
    if (auto.value !== value) {
      status.textContent = 'Not saved yet. Press Apply.';
      return;
    }
    status.textContent =
      value === ''
        ? 'Saved. Calls are kept until you delete them.'
        : `Saved. Each time the app starts, calls older than ${label} are deleted.`;
  };
  byId('auto-delete-apply').addEventListener('click', apply);
  size.addEventListener('change', () => void saveLook());
  theme.addEventListener('change', () => void saveLook());
  showFolder(current);

  mic.addEventListener('change', async () => {
    await bridge.setMic(mic.value || null);
    status.textContent = 'Saved. It is used the next time you start recording.';
  });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    void fillMics(mic.value || null);
  });

  // Picking another folder turns automatic delete off; the screen says so.
  const showFolderChange = (s: SettingsSnapshot) => {
    showFolder(s);
    if (s.autoDeleteDays !== null || auto.value === '') return;
    auto.value = '';
    autoShown = '';
    status.textContent =
      `${status.textContent} Automatic delete was turned off because the folder changed.`.trim();
  };

  byId('folder-choose').addEventListener('click', async () => {
    const result = await bridge.chooseFolder();
    if (!result || result.result === 'cancelled') return;
    if (result.result === 'unusable') {
      status.textContent =
        'That folder cannot be used. Pick a folder you can save files in.';
      return;
    }
    showFolderChange(result);
  });
  reset.addEventListener('click', async () => {
    const result = await bridge.resetFolder();
    if (result) showFolderChange(result);
  });
}
