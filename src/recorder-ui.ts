// The recording screen: Start/Stop button, consent reminder, recording light.
// Text on this screen is set with textContent only, never as HTML.
import { startCapture, type Capture } from './capture';
import { failureMessage, MIC_SILENT_MESSAGE } from './failure-messages';
import { formatElapsed } from './format-time';
import { formatSize } from './format-call';
import { CaptionBoard, type CaptionMessage } from './caption-board';
import { windowTitle, type Screen } from './screens';
import { captionTrouble } from './caption-trouble';
import { showCaptions } from './caption-view';

export type CaptionsBridge = {
  start: () => Promise<boolean>;
  // Resolves once the last spoken words are saved.
  stop: () => unknown;
  sendAudio: (
    side: 'you' | 'others',
    samples: ArrayBuffer,
    atSec: number,
  ) => void;
  onMessage: (callback: (message: CaptionMessage) => void) => void;
  onError: (callback: (error: string) => void) => void;
};

export type RecorderBridge = {
  state: () => Promise<{
    consentNeeded: boolean;
    active: boolean;
    recoveredCalls: number;
    callsFolder: string;
  } | null>;
  acknowledgeConsent: () => Promise<void>;
  start: () => Promise<{ ok: boolean; reason?: string; dir?: string }>;
  sendChunk: (bytes: ArrayBuffer) => void;
  deviceLost: () => void;
  mark: () => Promise<number | null>;
  onFailed: (callback: (reason: string) => void) => void;
  stop: () => Promise<{
    ok: boolean;
    dir?: string;
    reason?: string;
    meta?: { audioBytes: number | null };
  }>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export { formatElapsed };

export async function startRecorderUi(
  bridge: RecorderBridge,
  getMicDeviceId: () => Promise<string | null> = async () => null,
  onSaved?: () => unknown,
): Promise<{
  begin: () => Promise<void>;
  end: () => Promise<void>;
}> {
  const toggle = byId<HTMLButtonElement>('toggle');
  const message = byId<HTMLParagraphElement>('message');
  byId<HTMLButtonElement>('bar-toggle').addEventListener('click', () => {
    (
      window as unknown as { subtitleBar?: { toggle: () => void } }
    ).subtitleBar?.toggle();
  });
  const mark = byId<HTMLButtonElement>('mark');
  mark.addEventListener('click', async () => {
    const sec = await bridge.mark();
    message.textContent =
      sec === null
        ? 'That moment could not be marked.'
        : `Marked ${formatElapsed(sec)}.`;
  });
  const light = byId<HTMLDivElement>('light');
  const timer = byId<HTMLSpanElement>('timer');
  const consent = byId<HTMLDialogElement>('consent');
  const micWarning = byId<HTMLParagraphElement>('mic-warning');
  const captionsPanel = byId<HTMLElement>('captions');
  const captions = (window as unknown as { captions?: CaptionsBridge })
    .captions;
  const board = new CaptionBoard();
  const redraw = showCaptions(
    board,
    byId<HTMLOListElement>('caption-lines'),
    byId('captions-empty'),
  );
  let restarting = '';
  captions?.onMessage((m) => {
    // Captions are back: the message saying they were restarting is done.
    if (restarting && message.textContent === restarting)
      message.textContent = '';
    restarting = '';
    board.handle(m);
  });
  captions?.onError((error) => {
    message.textContent = captionTrouble(error);
    restarting = error === 'restarting' ? message.textContent : '';
  });
  let capture: Capture | null = null;
  // Why the app ended this call itself, if it did.
  let failed: string | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;

  const state = await bridge.state();
  if (state) {
    byId('folder').textContent = `Recordings are saved in ${state.callsFolder}`;
    if (state.recoveredCalls > 0) {
      const note = byId('recovered');
      note.hidden = false;
      note.textContent = `${state.recoveredCalls} recording${
        state.recoveredCalls === 1 ? ' was' : 's were'
      } cut off last time (the app or PC stopped). The audio up to that point was kept.`;
    }
  }

  const showRecording = (on: boolean) => {
    light.hidden = !on;
    if (!on) micWarning.hidden = true;
    // Keyboard focus must not vanish with the button it was on.
    if (!on && document.activeElement === mark) toggle.focus();
    mark.hidden = !on;
    // While a call is on, the captions need the room more than the intro text.
    document.body.classList.toggle('recording', on);
    toggle.textContent = on
      ? 'Stop recording (Ctrl+Alt+R)'
      : 'Start recording (Ctrl+Alt+R)';
    toggle.classList.toggle('stop', on);
    document.title = windowTitle(
      (document.body.dataset.screen ?? 'record') as Screen,
      on,
    );
    if (on) byId('open-saved').hidden = true;
    if (tick) clearInterval(tick);
    tick = null;
    if (on) {
      const startedAt = Date.now();
      timer.textContent = formatElapsed(0);
      tick = setInterval(() => {
        timer.textContent = formatElapsed(
          Math.floor((Date.now() - startedAt) / 1000),
        );
      }, 1000);
    }
  };

  const askConsent = (): Promise<boolean> =>
    new Promise((resolve) => {
      consent.addEventListener(
        'close',
        () => resolve(consent.returnValue === 'agree'),
        { once: true },
      );
      consent.showModal();
    });

  const begin = async () => {
    message.textContent = '';
    const hadFocus =
      document.activeElement === toggle || document.activeElement === mark;
    toggle.disabled = true;
    failed = null;
    let started: Capture | null = null;
    let lost = false;
    // True once the app has made the call's folder.
    let opened = false;
    try {
      const current = await bridge.state();
      if (current?.consentNeeded) {
        if (!(await askConsent())) return;
        await bridge.acknowledgeConsent();
      }
      started = capture
        ? null
        : await startCapture(
            bridge.sendChunk,
            {
              onSpeech: (side, samples, atSec) =>
                captions?.sendAudio(side, samples, atSec),
              // The last few seconds go to disk before the call is ended.
              onDeviceLost: () => {
                if (lost) return;
                lost = true;
                void (async () => {
                  await started?.stop();
                  await Promise.resolve(captions?.stop()).catch(() => {});
                  bridge.deviceLost();
                })();
              },
              onMicSilent: (silent) => {
                micWarning.hidden = !silent;
                micWarning.textContent = silent ? MIC_SILENT_MESSAGE : '';
              },
            },
            await getMicDeviceId(),
          );
      if (!started) return;
      const result = await bridge.start();
      if (!result.ok) {
        await started.stop();
        message.textContent =
          'Could not start the recording. Check that the folder below exists, then try again.';
        return;
      }
      opened = true;
      capture = started;
      board.clear();
      let captioned = true;
      try {
        await captions?.start();
      } catch {
        captioned = false;
      }
      captionsPanel.hidden = false;
      redraw();
      showRecording(true);
      // Announced to screen readers; the ticking timer is deliberately silent.
      message.textContent = captioned
        ? 'Recording started.'
        : 'Recording started, but live captions could not start. The recording is being saved.';
    } catch (error) {
      // Nothing may stay listening after a start that failed.
      await started?.stop();
      if (capture === started) capture = null;
      if (opened) await bridge.stop();
      // A disk or folder error has nothing to do with the microphone.
      if (
        /\b(ENOTDIR|ENOENT|ENOSPC|EPERM|EACCES|EROFS)\b/.test(String(error))
      ) {
        message.textContent = `Could not start recording: the calls folder cannot be used. Check that the folder below exists and has free space, then try again. Details: ${String(error)}`;
        return;
      }
      message.textContent = `Could not start recording. Check that a microphone is connected and that Windows allows it (Settings, Privacy, Microphone), then try again. Details: ${String(error)}`;
    } finally {
      toggle.disabled = false;
      // A disabled or hidden button drops keyboard focus: give it back.
      if (hadFocus && document.activeElement === document.body) toggle.focus();
    }
  };

  const end = async () => {
    if (!capture) return;
    const hadFocus =
      document.activeElement === toggle || document.activeElement === mark;
    toggle.disabled = true;
    try {
      let result: Awaited<ReturnType<RecorderBridge['stop']>>;
      try {
        await capture.stop();
        // Before the call is closed, or the last words have nowhere to go.
        try {
          await captions?.stop();
        } catch {
          // Captions failing must not stop the audio being saved.
        }
        result = await bridge.stop();
      } catch {
        result = { ok: false, reason: 'error' };
      }
      capture = null;
      showRecording(false);
      const listed = onSaved?.();
      const bytes = result.meta?.audioBytes ?? null;
      message.textContent = failed
        ? failureMessage(failed)
        : result.ok
          ? `Saved${bytes === null ? '' : ` (${formatSize(bytes)})`}.`
          : result.reason === 'notes-not-written'
            ? "The audio was saved, but the call's notes could not be written. Close and reopen EachSaid to repair the call."
            : result.reason === 'error'
              ? 'The recording could not be saved properly. Close and reopen EachSaid, then check your past calls.'
              : 'Nothing was being recorded.';
      // Offered only once the list holds the new call, or it would open the
      // one before.
      await listed;
      byId('open-saved').hidden = !result.ok;
    } finally {
      toggle.disabled = false;
      // A disabled or hidden button drops keyboard focus: give it back.
      if (hadFocus && document.activeElement === document.body) toggle.focus();
    }
  };

  // The app stopped the call itself (disk full, device unplugged): the audio
  // so far is already saved, so release the devices and explain.
  bridge.onFailed((reason) => {
    failed = reason;
    void (async () => {
      const finished = capture;
      capture = null;
      if (finished) await finished.stop();
      captions?.stop();
      showRecording(false);
      message.textContent = failureMessage(reason);
      onSaved?.();
    })();
  });

  toggle.addEventListener('click', () => void (capture ? end() : begin()));
  return { begin, end };
}
