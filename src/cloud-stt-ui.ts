// The page side of the optional cloud transcription: a Settings section (its
// own key and its own off-by-default tick) and a per-call button that decodes
// the saved audio, cuts each side into pieces and sends them one at a time.
// Nothing leaves the PC until the person presses the per-call button and
// agrees in the confirmation. Text uses textContent only.
import { tooLong } from './playback-audio';
import {
  planPieces,
  encodeWav,
  uploadMessage,
  removeKeyMessage,
  MAX_AUDIO_SEC,
} from './cloud-transcribe';

const RATE = 16000;

export type SttBridge = {
  status: () => Promise<{
    enabled: boolean;
    hasKey: boolean;
    encryptionAvailable: boolean;
  } | null>;
  save: (
    enabled: boolean,
    key?: string | null,
  ) => Promise<{ result: string; enabled: boolean; hasKey: boolean } | null>;
  begin: (id: string) => Promise<string>;
  piece: (
    id: string,
    side: 'you' | 'others',
    startSec: number,
    endSec: number,
    bytes: ArrayBuffer,
  ) => Promise<{ result: string }>;
  finish: (id: string) => Promise<{ result: string; lines?: number }>;
  abort: (id: string) => Promise<boolean>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export async function startSttSettings(bridge: SttBridge): Promise<void> {
  const key = byId<HTMLInputElement>('stt-key');
  const on = byId<HTMLInputElement>('stt-on');
  const remove = byId<HTMLButtonElement>('stt-remove');
  const status = byId<HTMLElement>('stt-status');
  const show = (s: { enabled: boolean; hasKey: boolean }) => {
    on.checked = s.enabled;
    remove.hidden = !s.hasKey;
    key.placeholder = s.hasKey
      ? 'A key is saved. Type a new one to replace it.'
      : '';
    byId('stt-settings').querySelector('h3')!.textContent = s.enabled
      ? 'Cloud transcription (on)'
      : 'Cloud transcription (off)';
  };
  const first = await bridge.status();
  if (!first) return;
  show(first);
  byId('stt-save').addEventListener('click', async () => {
    const typed = key.value.trim();
    if (on.checked && !typed && remove.hidden) {
      status.textContent = 'Enter your OpenAI API key first.';
      return;
    }
    const answer = await bridge
      .save(on.checked, typed || undefined)
      .catch(() => null);
    if (!answer) {
      // The typed key stays in the box, so it can be saved again.
      status.textContent = 'This could not be saved. Try again.';
      return;
    }
    key.value = '';
    if (answer.result === 'no-encryption') {
      status.textContent =
        'Windows cannot encrypt the key on this account, so it was not saved.';
      return;
    }
    status.textContent =
      on.checked && !answer.enabled
        ? 'Enter your OpenAI API key first. It was not turned on.'
        : answer.enabled
          ? 'Saved. Cloud transcription is on.'
          : 'Saved. Cloud transcription is off.';
    show(answer);
  });
  remove.addEventListener('click', async () => {
    const answer = await bridge.save(false, null).catch(() => null);
    if (answer) show(answer);
    status.textContent = removeKeyMessage(answer);
    if (answer && !answer.hasKey) key.focus(); // the button just hid itself
  });
}

const FAILURES: Record<string, string> = {
  'key-rejected':
    'OpenAI did not accept the key. Check it in Settings. Nothing was changed.',
  busy: 'OpenAI asked to slow down. Try again in a minute. Nothing was changed.',
  offline:
    'The app could not reach OpenAI. Check the connection. Nothing was changed.',
  'no-key': 'No key is saved. Add one in Settings. Nothing was changed.',
  off: 'Cloud transcription was turned off, so the upload stopped. Nothing was changed.',
};

const TOO_LONG = 'The call is longer than 1 hour, so it was not sent.';
const STOPPED = 'Stopped. Nothing more was sent and nothing was changed.';

export function setupSttUi(
  bridge: SttBridge,
  current: () => {
    id: string;
    audio: Uint8Array | null;
    seconds?: number | null;
  } | null,
  onDone: (id: string) => void,
) {
  const button = byId<HTMLButtonElement>('stt-call');
  const statusEl = byId<HTMLElement>('stt-call-status');
  const stopButton = byId<HTMLButtonElement>('stt-stop');
  let working = false;
  let sentId = '';
  let stopped = false;
  const say = (t: string) => {
    statusEl.textContent = t;
  };
  stopButton.addEventListener('click', async () => {
    stopped = true;
    await bridge.abort(sentId).catch(() => undefined);
  });

  const refresh = async () => {
    const s = await bridge.status();
    button.hidden = !s?.enabled;
    say('');
  };

  button.addEventListener('click', async () => {
    const call = current();
    if (!call) return;
    if (working) {
      say('Another upload is running. Try again when it finishes.');
      return;
    }
    if (!call.audio) {
      say('The audio for this call is missing, so it cannot be sent.');
      return;
    }
    // Before decoding, which holds the whole call in memory.
    if (tooLong(call.audio.length, call.seconds ?? null)) {
      say(TOO_LONG);
      return;
    }
    working = true;
    stopped = false;
    sentId = call.id;
    // Everything said from here on is about this call, whichever is open.
    const tell = (t: string) =>
      say(uploadMessage(t, call.id, current()?.id ?? null));
    button.setAttribute('aria-busy', 'true');
    tell('Waiting for your answer…');
    const context = new AudioContext({ sampleRate: RATE });
    try {
      const begun = await bridge.begin(call.id);
      if (begun === 'cancelled') {
        tell('Cancelled. Nothing was sent.');
        return;
      }
      if (begun !== 'ok') {
        tell(
          begun === 'off'
            ? 'Cloud transcription is turned off in Settings.'
            : begun === 'busy'
              ? 'Another upload is running. Try again when it finishes.'
              : 'The call cannot be sent right now.',
        );
        return;
      }
      const decoded = await context.decodeAudioData(call.audio.slice().buffer);
      if (decoded.numberOfChannels < 2) {
        await bridge.abort(call.id);
        tell(
          'The recording has only one audio channel, so the two sides cannot be told apart. Nothing was sent.',
        );
        return;
      }
      if (decoded.duration > MAX_AUDIO_SEC) {
        await bridge.abort(call.id);
        tell(TOO_LONG);
        return;
      }
      const sides: ('you' | 'others')[] = ['you', 'others'];
      const jobs = sides
        .filter((_, c) => c < decoded.numberOfChannels)
        .flatMap((side, c) => {
          const data = decoded.getChannelData(c);
          return planPieces(data, RATE).map((p) => ({ side, data, ...p }));
        });
      if (!jobs.length) {
        await bridge.abort(call.id);
        tell('There is no speech in the recording to send.');
        return;
      }
      stopButton.hidden = false;
      let done = 0;
      for (const job of jobs) {
        if (stopped) break;
        tell(`Sending part ${done + 1} of ${jobs.length}…`);
        const wav = encodeWav(
          job.data.subarray(
            Math.round(job.startSec * RATE),
            Math.round(job.endSec * RATE),
          ),
          RATE,
        );
        const answer = await bridge.piece(
          call.id,
          job.side,
          job.startSec,
          job.endSec,
          wav.buffer as ArrayBuffer,
        );
        if (stopped) break;
        // A part with no recognised words is skipped; anything else stops the run.
        if (answer.result !== 'ok' && answer.result !== 'unreadable') {
          await bridge.abort(call.id);
          tell(
            FAILURES[answer.result] ??
              'The upload did not work. Nothing was changed.',
          );
          return;
        }
        done++;
      }
      if (stopped) {
        await bridge.abort(call.id);
        tell(STOPPED);
        return;
      }
      const end = await bridge.finish(call.id);
      if (end.result === 'saved') {
        tell(
          `Done. The call now has the cloud transcript (${end.lines} lines). The one made on this PC is kept as transcript.local.jsonl in the call’s folder.`,
        );
        onDone(call.id);
      } else if (end.result === 'nothing') {
        tell('OpenAI heard no words, so nothing was changed.');
      } else {
        tell('The result could not be saved. Nothing was changed.');
      }
    } catch {
      await bridge.abort(call.id).catch(() => undefined);
      tell('The audio could not be read. Nothing was changed.');
    } finally {
      working = false;
      button.removeAttribute('aria-busy');
      // Keyboard users must not be left on a button that has just gone.
      if (document.activeElement === stopButton) button.focus();
      stopButton.hidden = true;
      void context.close();
    }
  });

  return { refresh };
}
