// Speech worker: runs the local recogniser in an Electron utilityProcess so
// heavy decoding never freezes the main process or the window. It reads one
// wav file and replies with the text and timings. It makes no network request.
import fs from 'node:fs';
import { createRecognizer, parseWav, transcribeSamples } from './asr-core';

type Job = { modelDir: string; wavPath: string; threads?: number };

process.parentPort.on('message', (event: { data: Job }) => {
  const { modelDir, wavPath, threads = 2 } = event.data;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node');
    const loadStart = Date.now();
    const recognizer = createRecognizer(sherpa, modelDir, threads);
    const loadMs = Date.now() - loadStart;
    const wav = parseWav(fs.readFileSync(wavPath));
    const decodeStart = Date.now();
    const text = transcribeSamples(recognizer, wav.samples, wav.sampleRate);
    process.parentPort.postMessage({
      ok: true,
      text,
      audioSeconds: wav.samples.length / wav.sampleRate,
      decodeMs: Date.now() - decodeStart,
      loadMs,
    });
  } catch (error) {
    process.parentPort.postMessage({ ok: false, error: String(error) });
  }
});
