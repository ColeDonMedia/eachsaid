// Live speech worker: one utilityProcess for both sides of a call, so the model
// is loaded once and decoding never freezes the window. It is fed 16 kHz audio
// by the main process and reports unfinished and finished caption lines. No
// network.
import { createRecognizer } from './asr-core';
import { LiveTrack } from './live-track';
import type { Side } from './caption-board';
import { polishFinal, sentenceCase, type Punctuator } from './tidy-text';

type Start = {
  type: 'start';
  modelDir: string;
  punctDir?: string;
  threads?: number;
};
type Audio = {
  type: 'audio';
  side: Side;
  samples: ArrayBuffer;
  atSec?: number;
};

let tracks: Record<Side, LiveTrack> | null = null;
// Fresh line state for both sides, on the model already loaded.
let freshTracks: (() => Record<Side, LiveTrack>) | null = null;

type Reset = { type: 'reset'; call: number };
let call = 0;
type Incoming = Start | Audio | Reset | Flush;

type Flush = { type: 'flush' };

process.parentPort.on('message', (event: { data: Incoming }) => {
  const msg = event.data;
  try {
    if (msg.type === 'start') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sherpa = require('sherpa-onnx-node');
      const recognizer = createRecognizer(
        sherpa,
        msg.modelDir,
        msg.threads ?? 1,
        { endpoint: true },
      );
      // The punctuation model is optional: without it captions get plain sentence case.
      let punctuate: Punctuator | null = null;
      if (msg.punctDir) {
        try {
          const p = new sherpa.OnlinePunctuation({
            model: {
              cnnBilstm: `${msg.punctDir}/model.int8.onnx`,
              bpeVocab: `${msg.punctDir}/bpe.vocab`,
              numThreads: 1,
              provider: 'cpu',
              debug: false,
            },
          });
          punctuate = (t) => p.addPunct(t);
        } catch {
          punctuate = null;
        }
      }
      const track = (side: Side) =>
        new LiveTrack(
          recognizer,
          side,
          (caption) =>
            process.parentPort.postMessage({
              type: 'caption',
              call,
              caption:
                caption.type === 'partial'
                  ? { ...caption, text: sentenceCase(caption.text) }
                  : caption,
            }),
          (text) => polishFinal(text, punctuate),
        );
      freshTracks = () => ({ you: track('you'), others: track('others') });
      tracks = freshTracks();
      process.parentPort.postMessage({ type: 'ready' });
    } else if (msg.type === 'reset') {
      call = msg.call;
      if (freshTracks) tracks = freshTracks();
    } else if (msg.type === 'flush') {
      tracks?.you.flush();
      tracks?.others.flush();
      process.parentPort.postMessage({ type: 'flushed', call });
    } else if (msg.type === 'audio' && tracks) {
      tracks[msg.side].feed(new Float32Array(msg.samples), msg.atSec);
    }
  } catch (error) {
    process.parentPort.postMessage({ type: 'error', error: String(error) });
  }
});
