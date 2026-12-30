// Voice-separation worker, in its own utilityProcess so a long call never
// freezes the window. Main sends the working audio file and the two model
// files; it answers with the voice segments or an error. No network.
import fs from 'node:fs';
import { pcm16ToFloat32, runDiarization, voicePrints } from './speaker-diarize';

type Start = {
  type: 'start';
  workFile: string;
  segmentationModel: string;
  embeddingModel: string;
  wantPrints: boolean; // only when "remember voices" is on
};

process.parentPort.on('message', (event: { data: Start }) => {
  const msg = event.data;
  if (msg.type !== 'start') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node');
    const samples = pcm16ToFloat32(
      new Uint8Array(fs.readFileSync(msg.workFile)),
    );
    const segments = runDiarization(sherpa, {
      segmentationModel: msg.segmentationModel,
      embeddingModel: msg.embeddingModel,
      samples,
    });
    const prints = msg.wantPrints
      ? voicePrints(sherpa, msg.embeddingModel, samples, segments)
      : {};
    process.parentPort.postMessage({ type: 'done', segments, prints });
  } catch (error) {
    process.parentPort.postMessage({
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
