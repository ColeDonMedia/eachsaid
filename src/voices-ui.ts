// Settings, "Remembered voices": turn the feature on or off, see whose voice is
// kept and forget one or all. Text is set with textContent only.
import type { SpeakersBridge, VoiceStatus } from './speakers-ui';

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export function setupVoicesUi(bridge: SpeakersBridge): void {
  const on = byId<HTMLInputElement>('voices-on');
  const list = byId<HTMLUListElement>('voice-list');
  const forgetAll = byId<HTMLButtonElement>('voices-forget-all');
  const status = byId<HTMLElement>('voices-status');

  const show = (voices: VoiceStatus | null) => {
    if (!voices) return;
    on.checked = voices.enabled;
    on.disabled = !voices.encryptionAvailable;
    if (on.disabled)
      status.textContent =
        'Windows encryption is not available here, so voices cannot be saved.';
    forgetAll.hidden = voices.names.length === 0 && !voices.unreadable;
    if (voices.unreadable)
      status.textContent =
        'The saved voices cannot be opened. Choose Forget all voices to start again.';
    list.replaceChildren(
      ...voices.names.map((name) => {
        const item = document.createElement('li');
        const forget = document.createElement('button');
        forget.type = 'button';
        forget.textContent = `Forget ${name}’s voice`;
        forget.addEventListener('click', () => void remove(name));
        item.append(forget);
        return item;
      }),
    );
  };

  const remove = async (name: string | null) => {
    const after = await bridge.forgetVoice(name);
    show(after);
    if (after?.failed) {
      status.textContent =
        'Not forgotten. The saved voices file could not be opened. Try again.';
    } else if (
      after &&
      (name === null
        ? !after.names.length && !after.unreadable
        : !after.names.includes(name))
    ) {
      status.textContent = 'Forgotten.';
      on.focus(); // the button that had focus is gone
    }
  };

  on.addEventListener('change', async () => {
    show(await bridge.enableVoices(on.checked));
    status.textContent = on.checked
      ? 'On. Label a call again to remember voices in it.'
      : 'Off.';
  });
  forgetAll.addEventListener('click', () => void remove(null));
  document.addEventListener('voices-changed', async () =>
    show(await bridge.voices()),
  );
  void bridge.voices().then(show);
}
