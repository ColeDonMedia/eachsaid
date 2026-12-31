// Renderer-side capture: microphone on the left channel, system sound on the
// right, encoded as stereo Opus (32 kbps) and handed out in 3-second pieces.
// Runs in the window because only a page can reach the audio devices.

import { SilenceWatch } from './silence-watch';

export const CHUNK_MS = 3000;
export const BITS_PER_SECOND = 32000;

export type Capture = {
  // Ends the recording; resolves after the last piece was delivered.
  stop: () => Promise<void>;
};

export type CaptureEvents = {
  // A microphone or sound device went away while recording.
  onDeviceLost: () => void;
  // The microphone has been silent too long (true) or came back (false).
  onMicSilent: (silent: boolean) => void;
  // 16 kHz mono audio of each side, for live captions (about every 0.13 s).
  onSpeech: (
    side: 'you' | 'others',
    samples: ArrayBuffer,
    atSec: number,
  ) => void;
};

// A blocked microphone is perfectly silent; a real one always has some noise.
const SILENCE_FLOOR = 0.0002;
const SILENCE_AFTER_MS = 15000;

export async function startCapture(
  onChunk: (bytes: ArrayBuffer) => void,
  events: CaptureEvents,
  micDeviceId: string | null = null,
): Promise<Capture> {
  // Echo cancellation helps when speakers are on; the caption board also
  // drops a "You" line that only repeats the other side (caption-board.ts).
  // A chosen microphone that has since been unplugged falls back to the
  // system default rather than stopping the recording.
  const wanted = { echoCancellation: true };
  const mic = await (micDeviceId
    ? navigator.mediaDevices
        .getUserMedia({
          audio: { ...wanted, deviceId: { exact: micDeviceId } },
        })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: wanted }))
    : navigator.mediaDevices.getUserMedia({ audio: wanted }));
  let display: MediaStream;
  try {
    display = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });
  } catch (error) {
    mic.getTracks().forEach((t) => t.stop());
    throw error;
  }
  // Audio only: the picture is never kept.
  display.getVideoTracks().forEach((t) => t.stop());

  const contexts: AudioContext[] = [];
  const release = () => {
    [...mic.getTracks(), ...display.getTracks()].forEach((t) => t.stop());
    contexts.forEach((c) => void c.close());
  };
  try {
    return record(mic, display, contexts, release, onChunk, events);
  } catch (error) {
    release();
    throw error;
  }
}

function record(
  mic: MediaStream,
  display: MediaStream,
  contexts: AudioContext[],
  release: () => void,
  onChunk: (bytes: ArrayBuffer) => void,
  events: CaptureEvents,
): Capture {
  const context = new AudioContext();
  contexts.push(context);
  const merger = context.createChannelMerger(2);
  const side = (stream: MediaStream, channel: 0 | 1) => {
    const mono = context.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    context.createMediaStreamSource(stream).connect(mono);
    mono.connect(merger, 0, channel);
  };
  side(mic, 0);
  side(new MediaStream(display.getAudioTracks()), 1);

  // Caption taps: a second 16 kHz context hands each side to the speech
  // workers. (ScriptProcessor is old but simple and works in Electron; an
  // AudioWorklet would need an extra file served to the page.)
  const tapContext = new AudioContext({ sampleRate: 16000 });
  contexts.push(tapContext);
  const tapQuiet = tapContext.createGain();
  tapQuiet.gain.value = 0;
  tapQuiet.connect(tapContext.destination);
  const tap = (stream: MediaStream, who: 'you' | 'others') => {
    const node = tapContext.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = (e) =>
      events.onSpeech(
        who,
        new Float32Array(e.inputBuffer.getChannelData(0)).buffer,
        // The device's own clock (starts when capture starts, like the
        // recording): the block began one buffer before it plays.
        Math.max(0, e.playbackTime - e.inputBuffer.duration),
      );
    tapContext.createMediaStreamSource(stream).connect(node);
    node.connect(tapQuiet);
  };
  tap(mic, 'you');
  tap(new MediaStream(display.getAudioTracks()), 'others');

  // Unplugged or disabled device: its track ends by itself.
  [...mic.getAudioTracks(), ...display.getAudioTracks()].forEach((track) =>
    track.addEventListener('ended', events.onDeviceLost),
  );

  // Watch the microphone for silence (e.g. blocked in Windows privacy settings).
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  context.createMediaStreamSource(mic).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const watch = new SilenceWatch({
    floor: SILENCE_FLOOR,
    afterMs: SILENCE_AFTER_MS,
  });
  let micSilent = false;
  const silenceTimer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let peak = 0;
    for (const v of samples) peak = Math.max(peak, Math.abs(v));
    const silent = watch.push(peak, Date.now()) === 'silent';
    if (silent !== micSilent) {
      micSilent = silent;
      events.onMicSilent(silent);
    }
  }, 500);

  const destination = context.createMediaStreamDestination();
  destination.channelCount = 2;
  destination.channelCountMode = 'explicit';
  destination.channelInterpretation = 'discrete';
  merger.connect(destination);

  const recorder = new MediaRecorder(destination.stream, {
    mimeType: 'audio/webm;codecs=opus',
    audioBitsPerSecond: BITS_PER_SECOND,
  });
  // Each piece is sent on as soon as it exists, so little is lost in a crash.
  const pending: Promise<void>[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      pending.push(event.data.arrayBuffer().then(onChunk));
    }
  };
  recorder.start(CHUNK_MS);

  // Asked twice (a lost device, then the failure it causes), it stops once.
  let stopped: Promise<void> | null = null;
  return {
    stop: () =>
      (stopped ??= new Promise<void>((resolve) => {
        recorder.onstop = () => {
          clearInterval(silenceTimer);
          release();
          // The last piece's bytes are read asynchronously: let them go out.
          void Promise.all(pending).then(() => resolve());
        };
        if (recorder.state === 'inactive') recorder.onstop(new Event('stop'));
        else recorder.stop();
      })),
  };
}
