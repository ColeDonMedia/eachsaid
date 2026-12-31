// The "Who is speaking" part of an opened call: one button that labels the
// other side's voices, and a small form to give each voice a name. The audio is
// decoded here, in the window, and only the other side's channel goes to the
// speech engine on this PC. Text is set with textContent only.
import { tooLong } from './playback-audio';
import {
  float32ToPcm16,
  MAX_CALL_SECONDS,
  SPEAKER_SAMPLE_RATE,
} from './speaker-diarize';
import { MAX_NAME_LENGTH } from './speaker-labels';
import type { SpeakerInfo } from './speaker-store';
import type { CaptionLine } from './caption-board';

export type SpokenResult = {
  lines: (CaptionLine & { pinned?: boolean; speaker?: string })[];
  damaged: number;
  speakers: SpeakerInfo[];
};

export type VoiceStatus = {
  enabled: boolean;
  encryptionAvailable: boolean;
  names: string[];
  unreadable?: boolean;
  failed?: boolean; // a "forget" that could not be carried out
};

type Suggestion = { speaker: number; name: string };

export type SpeakersBridge = {
  voices: () => Promise<VoiceStatus | null>;
  enableVoices: (on: boolean) => Promise<VoiceStatus | null>;
  readyVoices: (id: string) => Promise<number[]>;
  rememberVoice: (
    id: string,
    speaker: number,
  ) => Promise<'saved' | 'cancelled' | 'no-name' | 'no-voice' | 'failed'>;
  forgetVoice: (name: string | null) => Promise<VoiceStatus | null>;
  begin: (
    id: string,
  ) => Promise<'ok' | 'recording' | 'busy' | 'no-model' | 'failed'>;
  chunk: (id: string, bytes: ArrayBuffer) => Promise<boolean>;
  finish: (id: string) => Promise<{
    status: 'done' | 'no-speech' | 'failed';
    speakers: number;
    suggestions?: Suggestion[];
  }>;
  abort: (id: string) => Promise<boolean>;
  rename: (
    id: string,
    speaker: number,
    name: string,
  ) => Promise<SpokenResult | null>;
  clear: (id: string) => Promise<SpokenResult | null>;
  read: (id: string) => Promise<SpokenResult | null>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

// Whole minutes of audio per message to the main process (about 1.9 MB).
const CHUNK_SAMPLES = SPEAKER_SAMPLE_RATE * 60;
const TOO_LONG =
  'This call is longer than 1 hour, which is the most that can be labelled.';

export function setupSpeakersUi(
  bridge: SpeakersBridge,
  current: () => {
    id: string;
    audio: Uint8Array | null;
    hasOthers: boolean;
    seconds?: number | null;
  } | null,
  onResult: (result: SpokenResult) => void,
) {
  const button = byId<HTMLButtonElement>('label-speakers');
  const clearButton = byId<HTMLButtonElement>('clear-speakers');
  const statusEl = byId<HTMLElement>('speakers-status');
  const form = byId<HTMLFormElement>('speaker-names');
  const fields = byId<HTMLElement>('speaker-fields');
  let working = false;

  const say = (text: string) => {
    statusEl.textContent = text;
  };
  // Every wait below can outlive the call on screen.
  const stillOpen = (id: string) => current()?.id === id;

  // Adds "Use this name" and "Remember this voice" under a speaker's box.
  const voiceButtons = async (id: string, suggestions: Suggestion[]) => {
    const ready = await bridge.readyVoices(id);
    if (!stillOpen(id)) return;
    for (const input of fields.querySelectorAll<HTMLInputElement>('input')) {
      const speaker = Number(input.dataset.speaker);
      const row = input.parentElement as HTMLElement;
      const add = (text: string, run: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.addEventListener('click', run);
        row.append(b);
        return b;
      };
      const guess = suggestions.find((s) => s.speaker === speaker);
      if (guess && !input.value) {
        const use = add(
          `Speaker ${speaker} sounds like ${guess.name}. Use this name`,
          () => {
            input.value = guess.name;
            input.focus();
            use.remove();
            form.requestSubmit();
          },
        );
      }
      if (!ready.includes(speaker)) continue;
      add(`Remember the voice of Speaker ${speaker}`, async () => {
        // The name on screen is saved first, so that is the one remembered.
        const saved = await bridge.rename(id, speaker, input.value);
        if (saved && stillOpen(id)) onResult(saved);
        const result = await bridge.rememberVoice(id, speaker);
        if (result === 'saved')
          document.dispatchEvent(new Event('voices-changed'));
        if (!stillOpen(id)) return;
        if (result === 'saved') {
          say(`Voice remembered for ${input.value}.`);
        } else if (result === 'no-name') {
          say(`Type a name for Speaker ${speaker} first.`);
          input.focus();
        } else if (result !== 'cancelled') {
          say('The voice could not be remembered. Label the call again.');
        }
      });
    }
  };

  const showSpeakers = (speakers: SpeakerInfo[]) => {
    fields.replaceChildren();
    form.hidden = speakers.length === 0;
    clearButton.hidden = speakers.length === 0;
    for (const s of speakers) {
      const row = document.createElement('div');
      row.className = 'speaker-row';
      const label = document.createElement('label');
      label.htmlFor = `speaker-name-${s.number}`;
      label.textContent = `Name for Speaker ${s.number}`;
      const input = document.createElement('input');
      input.id = `speaker-name-${s.number}`;
      input.type = 'text';
      input.maxLength = MAX_NAME_LENGTH;
      input.autocomplete = 'off';
      input.value = s.name;
      input.dataset.speaker = String(s.number);
      row.append(label, input);
      fields.append(row);
    }
  };

  // Called by the library each time a call opens.
  const show = (speakers: SpeakerInfo[], hasOthers: boolean) => {
    working = false;
    button.removeAttribute('aria-busy');
    button.hidden = !hasOthers;
    button.textContent = speakers.length
      ? 'Label who is speaking again'
      : 'Label who is speaking';
    say(hasOthers ? '' : 'There are no lines from the other side to label.');
    showSpeakers(speakers);
    const call = current();
    if (call && speakers.length) void voiceButtons(call.id, []);
  };

  const sendOtherSide = async (id: string, bytes: Uint8Array) => {
    const context = new AudioContext({ sampleRate: SPEAKER_SAMPLE_RATE });
    try {
      const copy = bytes.slice().buffer;
      const decoded = await context.decodeAudioData(copy);
      if (decoded.numberOfChannels < 2) return 'one-channel' as const;
      if (decoded.duration > MAX_CALL_SECONDS) return 'too-long' as const;
      // Channel 1 is the other side (channel 0 is this PC's microphone).
      const others = decoded.getChannelData(1);
      for (let at = 0; at < others.length; at += CHUNK_SAMPLES) {
        const pcm = float32ToPcm16(others.subarray(at, at + CHUNK_SAMPLES));
        if (!(await bridge.chunk(id, pcm.buffer as ArrayBuffer)))
          return 'failed' as const;
      }
      return 'sent' as const;
    } catch {
      return 'unreadable' as const;
    } finally {
      void context.close();
    }
  };

  button.addEventListener('click', async () => {
    if (working) return; // not "disabled", so the button stays reachable by keyboard
    const call = current();
    if (!call) return;
    if (!call.audio) {
      say(
        'The audio for this call is missing, so the voices cannot be told apart.',
      );
      return;
    }
    // Before decoding, which holds the whole call in memory.
    if (tooLong(call.audio.length, call.seconds ?? null)) {
      say(TOO_LONG);
      return;
    }
    working = true;
    button.setAttribute('aria-busy', 'true');
    say('Working on this PC. This can take a minute or two for a long call.');
    const started = await bridge.begin(call.id);
    if (started !== 'ok') {
      working = false;
      button.removeAttribute('aria-busy');
      if (!stillOpen(call.id)) return;
      say(
        started === 'no-model'
          ? 'The voice models are missing from this copy of the app. Reinstall the app to get them back.'
          : started === 'recording'
            ? 'Stop the recording first, then label the speakers.'
            : started === 'busy'
              ? 'Another call is being labelled. Wait for it to finish.'
              : 'Could not start. Try again.',
      );
      return;
    }
    const sent = await sendOtherSide(call.id, call.audio);
    if (sent !== 'sent') {
      await bridge.abort(call.id);
      working = false;
      button.removeAttribute('aria-busy');
      if (!stillOpen(call.id)) return;
      say(
        sent === 'one-channel'
          ? 'This recording has only one audio channel, so the other side cannot be separated.'
          : sent === 'too-long'
            ? TOO_LONG
            : 'The audio could not be read. Nothing was changed.',
      );
      return;
    }
    const result = await bridge.finish(call.id);
    working = false;
    button.removeAttribute('aria-busy');
    if (!stillOpen(call.id)) return;
    if (result.status === 'done') {
      const spoken = await bridge.read(call.id);
      if (!stillOpen(call.id)) return;
      if (spoken) {
        onResult(spoken);
        button.textContent = 'Label who is speaking again';
        showSpeakers(spoken.speakers);
        await voiceButtons(call.id, result.suggestions ?? []);
        if (!stillOpen(call.id)) return;
      }
      const hint = result.suggestions?.length
        ? ' A voice you asked the app to remember may be here: see the suggested name below.'
        : '';
      say(
        `Found ${result.speakers} ${result.speakers === 1 ? 'voice' : 'voices'} on the other side. This is a guess from how the voices sound: check it before relying on it.${hint}`,
      );
    } else if (result.status === 'no-speech') {
      say('No separate voices were found, so nothing was labelled.');
    } else {
      say('Labelling did not work. Nothing was changed. Try again.');
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const call = current();
    if (!call) return;
    let latest: SpokenResult | null = null;
    for (const input of fields.querySelectorAll<HTMLInputElement>('input')) {
      const next = await bridge.rename(
        call.id,
        Number(input.dataset.speaker),
        input.value,
      );
      if (next) latest = next;
    }
    if (!stillOpen(call.id)) return;
    if (latest) {
      onResult(latest);
      say('Names saved. They now show in the transcript and in saved files.');
    } else {
      say('The names could not be saved. Try again.');
    }
  });

  clearButton.addEventListener('click', async () => {
    const call = current();
    if (!call) return;
    const cleared = await bridge.clear(call.id);
    if (!stillOpen(call.id)) return;
    if (cleared) {
      onResult(cleared);
      show([], call.hasOthers);
      say(
        'Speaker labels removed. Lines from the other side say "Others" again.',
      );
      button.focus();
    } else {
      say('The labels could not be removed. Try again.');
    }
  });

  return { show };
}
