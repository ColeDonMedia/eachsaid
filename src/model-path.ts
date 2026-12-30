// Where the speech model lives. It ships inside the app (forge extraResource),
// so nothing is downloaded at run time. In development it sits in the
// project's models folder.
import { app } from 'electron';
import path from 'node:path';

export function bundledPunctDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'punct-en')
    : path.join(app.getAppPath(), 'models', 'punct-en');
}

export function bundledModelDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'zipformer-en')
    : path.join(app.getAppPath(), 'models', 'zipformer-en');
}

// The program that runs a summary model; it ships as an app resource.
export function bundledEngine(): string {
  const base = app.isPackaged
    ? process.resourcesPath
    : path.join(app.getAppPath(), 'models');
  return path.join(base, 'llm-engine', 'llama-completion.exe');
}

// The two models that tell voices apart after a call: one finds where each
// voice speaks, one fingerprints the voices. Both ship as app resources.
export function bundledSpeakerModels(): {
  segmentation: string;
  embedding: string;
} {
  const base = app.isPackaged
    ? process.resourcesPath
    : path.join(app.getAppPath(), 'models');
  return {
    segmentation: path.join(base, 'diarize-segmentation', 'model.int8.onnx'),
    embedding: path.join(base, 'diarize-embedding', 'model.onnx'),
  };
}
