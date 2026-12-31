// The page side of "Improve this transcript": choosing the model in Settings,
// and the buttons on a saved call. The page decodes the recording (only it
// can) and hands each side's sound to the main process. A run takes minutes,
// so it carries on if the person leaves the call. Text uses textContent only.
import { tooLong } from './playback-audio';
import { float32ToPcm16, MAX_CALL_SECONDS } from './speaker-diarize';
import { progressText } from './better-transcript';

const RATE = 16000;
const CHUNK = RATE * 60;

export type BetterStatus = {
  folderName: string | null;
  modelFound: boolean;
  running: string | null;
  hasOriginal?: boolean;
  result?: string;
  fixCaptions?: boolean;
};

export type BetterBridge = {
  status: (id: string | null) => Promise<BetterStatus | null>;
  chooseModel: () => Promise<BetterStatus | null>;
  forgetModel: () => Promise<BetterStatus | null>;
  setFixCaptions: (on: boolean) => Promise<BetterStatus | null>;
  begin: (id: string) => Promise<string>;
  chunk: (
    id: string,
    side: 'you' | 'others',
    bytes: ArrayBuffer,
  ) => Promise<boolean>;
  finish: (id: string) => Promise<{ result: string; lines?: number }>;
  cancel: (id: string) => Promise<boolean>;
  restore: (id: string) => Promise<string>;
  onProgress: (
    cb: (p: { id: string; done: number; of: number }) => void,
  ) => void;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

// The saved-call buttons follow a model chosen or dropped in Settings.
const listeners: (() => void)[] = [];

export async function startBetterSettings(bridge: BetterBridge) {
  const name = byId('better-model-name');
  const choose = byId<HTMLButtonElement>('better-model-choose');
  const forget = byId<HTMLButtonElement>('better-model-forget');
  const note = byId('better-model-status');
  const fix = byId<HTMLInputElement>('fix-captions');
  const show = (s: BetterStatus) => {
    name.textContent = !s.folderName
      ? 'No model chosen.'
      : s.modelFound
        ? 'Model ready.'
        : 'The model can no longer be found. Choose it again.';
    forget.hidden = !s.folderName;
    fix.checked = s.fixCaptions === true;
    // It can always be switched off, even when the model has gone.
    fix.disabled = !s.modelFound && !fix.checked;
    listeners.forEach((l) => l());
  };
  choose.addEventListener('click', async () => {
    note.textContent =
      'Waiting for your choice. Checking the files takes a few seconds.';
    choose.disabled = true;
    const s = await bridge.chooseModel().catch(() => null);
    choose.disabled = false;
    choose.focus();
    if (!s) {
      note.textContent = 'The model could not be set up. Try again.';
      return;
    }
    show(s);
    note.textContent =
      s.result === 'saved-untested'
        ? 'Model chosen, but its files do not match the official ones EachSaid knows. Keep it only if you downloaded it from the official page yourself; otherwise press “Stop using this model”.'
        : s.result === 'saved'
          ? 'Open a saved call to use it.'
          : s.result === 'not-a-model'
            ? 'That folder does not hold the whole model. It needs encoder.int8.onnx, decoder.int8.onnx, joiner.int8.onnx and tokens.txt, each fully downloaded.'
            : s.result === 'busy'
              ? 'Wait for the transcript being improved to finish.'
              : '';
  });
  fix.addEventListener('change', async () => {
    const s = await bridge.setFixCaptions(fix.checked).catch(() => null);
    if (!s) {
      fix.checked = !fix.checked;
      note.textContent = 'That could not be saved. Try again.';
      return;
    }
    show(s);
    // Switched off with the model gone, the box locks: keep focus on screen.
    if (fix.disabled) choose.focus();
    note.textContent = fix.checked
      ? 'Captions are corrected from your next recording.'
      : 'Captions stay as first heard from your next recording.';
  });
  forget.addEventListener('click', async () => {
    const s = await bridge.forgetModel();
    if (!s) return;
    show(s);
    note.textContent =
      'Turned off. The model files are still on your computer.';
    choose.focus();
  });
  const first = await bridge.status(null);
  if (first) show(first);
}

const FAILURES: Record<string, string> = {
  cancelled: 'Stopped. The transcript was not changed.',
  recording:
    'A call is being recorded, so this stopped. The transcript was not changed. Try again after you stop recording.',
  busy: 'Another transcript is being improved. Wait for it, or stop it there.',
  'no-model': 'The model cannot be found. Choose it again in Settings.',
  nothing: 'The model heard no words, so the transcript was not changed.',
  failed:
    'This did not work, and the transcript was not changed. The computer may be short of memory: close other programs and try again.',
};

const TOO_LONG =
  'The call is longer than 1 hour, which is more than this can handle. The transcript was not changed.';

export function setupBetterUi(
  bridge: BetterBridge,
  current: () => {
    id: string;
    audio: Uint8Array | null;
    seconds?: number | null;
  } | null,
  // The call's words changed on disk.
  onChanged: (id: string) => void,
) {
  const run = byId<HTMLButtonElement>('better-call');
  const stop = byId<HTMLButtonElement>('better-stop');
  const restore = byId<HTMLButtonElement>('better-restore');
  const statusEl = byId('better-status');
  let running: string | null = null;
  let progress = '';
  let stopping = false;
  const ended = new Map<string, string>();

  const openId = () => current()?.id ?? null;
  const say = () => {
    const id = openId();
    const text =
      running === null
        ? ((id && ended.get(id)) ?? '')
        : running === id
          ? progress
          : 'Another call’s transcript is being improved.';
    // Setting the same words again would have them read aloud again.
    if (statusEl.textContent !== text) statusEl.textContent = text;
  };
  const refresh = async () => {
    const id = openId();
    const s = await bridge.status(id);
    if (!s || id !== openId()) return;
    run.hidden = !s.modelFound || running !== null;
    stop.hidden = running === null || running !== id;
    restore.hidden = !s.hasOriginal || running !== null;
    say();
  };
  listeners.push(() => void refresh());
  bridge.onProgress(({ id, done, of }) => {
    if (id !== running) return;
    progress = progressText(done, of);
    say();
  });

  const work = async (id: string, audio: Uint8Array): Promise<string> => {
    const begun = await bridge.begin(id);
    if (begun !== 'ok') return FAILURES[begun] ?? FAILURES.failed;
    running = id;
    progress = 'Reading the recording…';
    await refresh();
    stop.focus();
    const context = new AudioContext({ sampleRate: RATE });
    try {
      const decoded = await context.decodeAudioData(audio.slice().buffer);
      const problem =
        decoded.numberOfChannels < 2
          ? 'The recording has only one audio channel, so the two sides cannot be told apart. The transcript was not changed.'
          : decoded.duration > MAX_CALL_SECONDS
            ? TOO_LONG
            : null;
      if (problem) {
        await bridge.cancel(id);
        return problem;
      }
      for (const [channel, side] of (['you', 'others'] as const).entries()) {
        const data = decoded.getChannelData(channel);
        for (let at = 0; at < data.length; at += CHUNK) {
          const pcm = float32ToPcm16(data.subarray(at, at + CHUNK));
          if (!(await bridge.chunk(id, side, pcm.buffer as ArrayBuffer))) {
            await bridge.cancel(id);
            return stopping ? FAILURES.cancelled : FAILURES.failed;
          }
        }
      }
      if (stopping) return FAILURES.cancelled;
      const answer = await bridge.finish(id);
      if (answer.result !== 'saved')
        return FAILURES[answer.result] ?? FAILURES.failed;
      onChanged(id);
      return `Done. The transcript was improved (${answer.lines} lines).`;
    } catch {
      await bridge.cancel(id).catch(() => undefined);
      return 'The recording could not be read. The transcript was not changed.';
    } finally {
      void context.close();
    }
  };

  run.addEventListener('click', async () => {
    const call = current();
    if (!call || running) return;
    if (!call.audio) {
      ended.set(
        call.id,
        'The audio for this call is missing, so it cannot be improved.',
      );
      say();
      return;
    }
    // Before decoding, which holds the whole call in memory.
    if (tooLong(call.audio.length, call.seconds ?? null)) {
      ended.set(call.id, TOO_LONG);
      say();
      return;
    }
    stopping = false;
    ended.delete(call.id);
    const message = await work(call.id, call.audio).catch(
      () => FAILURES.failed,
    );
    const hadFocus = document.activeElement === stop;
    running = null;
    ended.set(call.id, message);
    await refresh();
    if (hadFocus && !run.hidden) run.focus();
  });
  stop.addEventListener('click', () => {
    if (!running) return;
    stopping = true;
    void bridge.cancel(running);
  });
  restore.addEventListener('click', async () => {
    const id = openId();
    if (!id) return;
    const result = await bridge.restore(id);
    if (result === 'cancelled') return;
    if (result === 'ok') {
      ended.set(id, 'The original transcript is back.');
      onChanged(id);
    } else ended.set(id, 'The original could not be brought back.');
    await refresh();
    if (!run.hidden) run.focus();
  });

  return { refresh };
}
