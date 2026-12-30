// Runs the optional bigger speech model over a saved call, in its own
// utilityProcess so the window never freezes and the memory is given back when
// it ends. Main sends the model folder and one raw audio file per side. No
// network.
import fs from 'node:fs';
import path from 'node:path';
import type { CaptionLine, Side } from './caption-board';
import { AutoGain } from './auto-gain';
import { linesFromTokens, speechPieces } from './better-transcript';
import { pcm16ToFloat32 } from './speaker-diarize';

const RATE = 16000;

type Start = {
  type: 'start';
  modelDir: string;
  files: Record<Side, string>;
  threads: number;
};

process.parentPort.on('message', (event: { data: Start }) => {
  const msg = event.data;
  if (msg.type !== 'start') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node');
    const file = (name: string) => path.join(msg.modelDir, name);
    const recognizer = new sherpa.OfflineRecognizer({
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
    const sides = (['you', 'others'] as const).map((side) => {
      const audio = pcm16ToFloat32(
        new Uint8Array(fs.readFileSync(msg.files[side])),
      );
      return { side, audio, pieces: speechPieces(audio, RATE) };
    });
    const total = sides.reduce((n, s) => n + s.pieces.length, 0);
    const lines: CaptionLine[] = [];
    let done = 0;
    for (const { side, audio, pieces } of sides) {
      // Quiet far-end voices are lifted the same way live captions do it.
      const gain = new AutoGain();
      for (const piece of pieces) {
        process.parentPort.postMessage({
          type: 'progress',
          done: done++,
          of: total,
        });
        const stream = recognizer.createStream();
        stream.acceptWaveform({
          sampleRate: RATE,
          samples: gain.process(
            audio.slice(
              Math.round(piece.startSec * RATE),
              Math.round(piece.endSec * RATE),
            ),
          ),
        });
        recognizer.decode(stream);
        const heard = recognizer.getResult(stream);
        lines.push(
          ...linesFromTokens(
            side,
            piece.startSec,
            piece.endSec,
            heard.tokens,
            heard.timestamps,
          ),
        );
      }
    }
    lines.sort((a, b) => a.startSec - b.startSec);
    process.parentPort.postMessage({ type: 'done', lines });
  } catch (error) {
    process.parentPort.postMessage({
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
