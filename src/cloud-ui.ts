// The cloud-analysis part of Settings: store the owner's own API key (encrypted
// by Windows in the main process; this page never gets it back), and the opt-in
// tick that says the written transcript may be sent. Text uses textContent only.

export type CloudSettingsBridge = {
  status: () => Promise<{
    enabled: boolean;
    hasKey: boolean;
    encryptionAvailable: boolean;
  } | null>;
  save: (
    enabled: boolean,
    key?: string | null,
  ) => Promise<{ result: string; enabled: boolean; hasKey: boolean } | null>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export async function startCloudSettings(
  bridge: CloudSettingsBridge,
): Promise<void> {
  const key = byId<HTMLInputElement>('cloud-key');
  const on = byId<HTMLInputElement>('cloud-on');
  const remove = byId<HTMLButtonElement>('cloud-remove');
  const status = byId<HTMLElement>('cloud-status');

  const show = (s: { enabled: boolean; hasKey: boolean }) => {
    on.checked = s.enabled;
    remove.hidden = !s.hasKey;
    key.placeholder = s.hasKey
      ? 'A key is saved. Type a new one to replace it.'
      : '';
    byId('cloud-settings').querySelector('h3')!.textContent = s.enabled
      ? 'Cloud analysis (on)'
      : 'Cloud analysis (off)';
  };
  const first = await bridge.status();
  if (!first) return;
  show(first);

  byId('cloud-save').addEventListener('click', async () => {
    const typed = key.value.trim();
    if (on.checked && !typed && remove.hidden) {
      status.textContent = 'Enter your API key first.';
      return;
    }
    const answer = await bridge.save(on.checked, typed || undefined);
    key.value = '';
    if (!answer) return;
    if (answer.result === 'cancelled') {
      status.textContent = 'Not changed. Nothing was saved.';
      show(answer);
      return;
    }
    if (answer.result === 'no-encryption') {
      status.textContent =
        'Windows cannot encrypt the key on this account, so it was not saved.';
      return;
    }
    if (on.checked && !answer.enabled) {
      status.textContent = 'Enter your API key first. It was not turned on.';
    } else {
      status.textContent = answer.enabled
        ? 'Saved. Cloud analysis is on.'
        : 'Saved. Cloud analysis is off.';
    }
    show(answer);
  });
  remove.addEventListener('click', async () => {
    const answer = await bridge.save(false, null);
    if (answer) show(answer);
    status.textContent = 'The key was removed and cloud analysis is off.';
  });
}
