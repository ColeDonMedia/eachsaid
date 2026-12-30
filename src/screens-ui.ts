// Moving between the screens, and between the parts of a screen. Everything
// stays in the page and is only shown or hidden, so half-typed fields, running
// summaries and the recording carry on while another screen is open.
import { isPassing, windowTitle, type Screen } from './screens';

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

// A row of buttons (data-tabs="name") that shows one of the panels
// (data-panel="name:part") at a time.
function wire(name: string, onChange?: (part: string) => void) {
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>(
      `[data-tabs="${name}"] button`,
    ),
  ];
  const panels = [
    ...document.querySelectorAll<HTMLElement>(`[data-panel^="${name}:"]`),
  ];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const part = button.dataset.part as string;
      for (const b of buttons) b.removeAttribute('aria-current');
      button.setAttribute('aria-current', name === 'screen' ? 'page' : 'true');
      for (const p of panels) p.hidden = p.dataset.panel !== `${name}:${part}`;
      onChange?.(part);
    });
  }
}

export function startScreens(): void {
  const audio = byId<HTMLAudioElement>('call-audio');
  const lightStop = byId<HTMLButtonElement>('light-stop');
  const openSaved = byId<HTMLButtonElement>('open-saved');
  const screenButton = (part: Screen) =>
    document.querySelector<HTMLButtonElement>(
      `[data-tabs="screen"] [data-part="${part}"]`,
    ) as HTMLButtonElement;
  const heading = () =>
    document.querySelector<HTMLElement>(
      '[data-panel^="screen:"]:not([hidden]) h1',
    ) as HTMLElement;

  document.body.dataset.screen = 'record';
  lightStop.hidden = true; // the recording screen has its own Stop button
  wire('screen', (part) => {
    const screen = part as Screen;
    document.body.dataset.screen = screen;
    document.title = windowTitle(
      screen,
      document.body.classList.contains('recording'),
    );
    lightStop.hidden = screen === 'record';
    if (screen !== 'calls') audio.pause();
    const message = byId('message');
    if (isPassing(message.textContent ?? '')) message.textContent = '';
    window.scrollTo(0, 0);
    heading().focus();
    if (screen === 'record') {
      const lines = byId('caption-lines');
      lines.scrollTop = lines.scrollHeight;
    }
  });
  // A result from one group of settings must not read as belonging to another.
  wire('settings', () => {
    byId('settings-status').textContent = '';
  });
  wire('call', () => {
    byId('call-action-status').textContent = '';
  });

  lightStop.addEventListener('click', () => {
    heading().focus(); // this button disappears with the light
    byId<HTMLButtonElement>('toggle').click();
  });
  // The newest saved call is the first row of the list.
  openSaved.addEventListener('click', () => {
    screenButton('calls').click();
    document.querySelector<HTMLButtonElement>('#call-list button')?.click();
  });
}
