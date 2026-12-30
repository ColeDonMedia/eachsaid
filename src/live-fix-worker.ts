// Re-hears each finished live line with the bigger speech model, in its own
// utilityProcess so live captions never wait for it. Main sends the same audio
// the live worker gets, then a request per finished line. No network.
import path from 'node:path';
import { AutoGain } from './auto-gain';
import type { Side } from './caption-board';
import { LineAudio } from './live-fix';

const RATE = 16000;
// A line this far behind has scrolled away: skipping it lets the rest catch up.
const STALE_MS = 8000;

type Message =
  | { type: 'start'; modelDir: string; threads: number }
  | { type: 'audio'; side: Side; samples: ArrayBuffer; atSec?: number }
  | {
      type: 'line';
      side: Side;
      startSec: number;
      endSec: number;
      fromSec: number;
      sentAt: number;
    };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let recognizer: any = null;
const audio = { you: new LineAudio(), others: new LineAudio() };
const gain = { you: new AutoGain(), others: new AutoGain() };

process.parentPort.on('message', (event: { data: Message }) => {
  const msg = event.data;
  try {
    if (msg.type === 'start') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sherpa = require('sherpa-onnx-node');
      const file = (name: string) => path.join(msg.modelDir, name);
      recognizer = new sherpa.OfflineRecognizer({
        featConfig: { sampleRate: RATE, featureDim: 80 },
        modelConfig: {
          transducer: {
            encoder: file('encoder.int8.onnx'),
            decoder: file('decoder.int8.onnx'),
            joiner: file('joiner.int8.onnx'),
          },
          tokens: file('tokens.txt'),
          numThreads: msg.threads,
          provider: 'cpu',
          modelType: 'nemo_transducer',
        },
      });
    } else if (msg.type === 'audio') {
      // Quiet far-end voices are lifted the same way live captions do it.
      audio[msg.side].add(
        gain[msg.side].process(new Float32Array(msg.samples)),
        msg.atSec,
      );
    } else if (recognizer && Date.now() - msg.sentAt < STALE_MS) {
      const stream = recognizer.createStream();
      stream.acceptWaveform({
        sampleRate: RATE,
        samples: audio[msg.side].take(msg.fromSec, msg.endSec),
      });
      recognizer.decode(stream);
      const text = String(recognizer.getResult(stream).text).trim();
      if (text)
        process.parentPort.postMessage({
          type: 'revised',
          side: msg.side,
          text,
          startSec: msg.startSec,
          endSec: msg.endSec,
        });
    }
  } catch {
    // The live caption already on screen stays as it is.
  }
});
