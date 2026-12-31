// The saved-call player: plays the recording as saved, or a clearer copy made
// in memory (playback-audio.ts) when "Play voices clearer" is on.

import { tooLong } from './playback-audio';

export type PlaybackBridge = {
  get: () => Promise<{ clearerPlayback: boolean } | null>;
  setClearerPlayback: (on: boolean) => Promise<unknown>;
};

const RATE = 16000; // plenty for voices, and small enough for long calls

export function setupPlayback(bridge?: PlaybackBridge) {
  const audio = document.getElementById('call-audio') as HTMLAudioElement;
  const box = document.getElementById('clearer') as HTMLElement;
  const on = document.getElementById('clearer-on') as HTMLInputElement;
  const status = document.getElementById('clearer-status') as HTMLElement;
  let recorded: Uint8Array | null = null;
  let length: number | null = null;
  // Where to go back to while the new sound is still loading.
  let pending: { at: number; playing: boolean } | null = null;
  let original: string | null = null;
  let clearer: string | null = null;
  let call = 0; // tells a slow preparation that another call is open now
  let preparing = false;
  let worker: Worker | null = null;
  let restore = new AbortController();
  box.hidden = true;

  void bridge?.get().then((saved) => {
    if (saved) on.checked = saved.clearerPlayback;
  });

  // Changes the sound under the player without losing the place.
  const use = (url: string) => {
    if (audio.getAttribute('src') === url) return;
    const back = {
      at: audio.currentTime || pending?.at || 0,
      playing: !audio.paused || pending?.playing === true,
    };
    restore.abort();
    restore = new AbortController();
    audio.src = url;
    pending = back.at > 0 || back.playing ? back : null;
    if (!pending) return;
    audio.addEventListener(
      'loadedmetadata',
      () => {
        // A click on a line while loading has already set a newer place.
        if (!audio.currentTime) audio.currentTime = back.at;
        if (back.playing) void audio.play().catch(() => undefined);
        pending = null;
      },
      { once: true, signal: restore.signal },
    );
  };

  const process = (you: Float32Array, others: Float32Array) =>
    new Promise<Uint8Array>((resolve, reject) => {
      worker = new Worker(new URL('./playback-worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = () => reject(new Error('worker'));
      // Handed over rather than copied, to keep memory down on a long call.
      worker.postMessage({ you, others, rate: RATE }, [
        you.buffer,
        others.buffer,
      ]);
    });

  const prepare = async () => {
    if (!recorded || !original) return;
    if (!on.checked) {
      status.textContent = '';
      use(original);
      return;
    }
    if (clearer) {
      use(clearer);
      return;
    }
    if (preparing) return;
    if (tooLong(recorded.length, length)) {
      status.textContent =
        'This call is too long to make clearer, so it plays as saved.';
      return;
    }
    const mine = call;
    preparing = true;
    status.textContent = 'Preparing clearer voices…';
    const context = new AudioContext({ sampleRate: RATE });
    try {
      const sound = await context.decodeAudioData(recorded.slice().buffer);
      if (mine !== call) return;
      const you = sound.getChannelData(0).slice();
      const others =
        sound.numberOfChannels > 1
          ? sound.getChannelData(1).slice()
          : new Float32Array(0);
      const wav = await process(you, others);
      if (mine !== call) return;
      clearer = URL.createObjectURL(
        new Blob([wav as BlobPart], { type: 'audio/wav' }),
      );
      status.textContent = '';
      // The box may have been unticked while this was being made.
      if (on.checked) use(clearer);
    } catch {
      if (mine === call)
        status.textContent =
          'Clearer voices could not be prepared, so the call plays as saved. Untick and tick the box to try again.';
    } finally {
      void context.close();
      if (mine === call) {
        worker?.terminate();
        worker = null;
        preparing = false;
      }
    }
  };

  on.addEventListener('change', () => {
    void bridge?.setClearerPlayback(on.checked);
    void prepare();
  });

  return {
    load(bytes: Uint8Array | null, seconds: number | null) {
      call++;
      pending = null;
      length = seconds;
      preparing = false;
      restore.abort();
      worker?.terminate();
      worker = null;
      if (original) URL.revokeObjectURL(original);
      if (clearer) URL.revokeObjectURL(clearer);
      original = clearer = null;
      recorded = bytes;
      status.textContent = '';
      box.hidden = !bytes;
      audio.hidden = !bytes;
      if (!bytes) {
        audio.removeAttribute('src');
        return;
      }
      original = URL.createObjectURL(
        new Blob([bytes as BlobPart], { type: 'audio/webm' }),
      );
      audio.src = original;
      void prepare();
    },
  };
}
