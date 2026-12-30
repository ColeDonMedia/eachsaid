// Optional cloud transcription (off by default, one call at a time, started by
// the owner): the call's AUDIO is uploaded to the owner's own OpenAI account
// with the owner's own key. Pure helpers only: how audio is cut into pieces,
// the upload form, how a reply becomes caption lines, and the network rule.
// Nothing here touches the network. The model returns plain text with no
// timestamps, so each piece of about a minute becomes one caption line.
import type { CaptionLine, Side } from './caption-board';

export const STT_URL = 'https://api.openai.com/v1/audio/transcriptions';
export const STT_MODEL = 'gpt-transcribe';
export const PIECE_SEC = 60;
export const MAX_AUDIO_SEC = 3600; // same cap as speaker labelling: audio is held in memory
const SEARCH_SEC = 5; // how far either side of a cut to look for a pause
const FRAME_SEC = 0.1;
const SILENT_PEAK = 0.0005; // quieter than this is silence, not worth uploading

export type Piece = { startSec: number; endSec: number };

// Cuts at the quietest 0.1 s frame within 5 s of every 60 s mark, so words are
// rarely split, and drops pieces that are only silence.
export function planPieces(audio: Float32Array, rate: number): Piece[] {
  const total = audio.length / rate;
  const frame = Math.max(1, Math.round(FRAME_SEC * rate));
  const energy = (from: number) => {
    let sum = 0;
    const to = Math.min(audio.length, from + frame);
    for (let i = from; i < to; i++) sum += audio[i] * audio[i];
    return sum / Math.max(1, to - from);
  };
  const cuts = [0];
  while (total - cuts[cuts.length - 1] > PIECE_SEC + SEARCH_SEC) {
    const target = cuts[cuts.length - 1] + PIECE_SEC;
    let best = target;
    let bestEnergy = Infinity;
    for (
      let t = target - SEARCH_SEC;
      t <= target + SEARCH_SEC;
      t += FRAME_SEC
    ) {
      const e = energy(Math.round(t * rate));
      if (e < bestEnergy) {
        bestEnergy = e;
        best = t;
      }
    }
    cuts.push(Math.round(best * 10) / 10);
  }
  cuts.push(total);
  const pieces: Piece[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const from = Math.round(cuts[i] * rate);
    const to = Math.round(cuts[i + 1] * rate);
    let peak = 0;
    for (let j = from; j < to; j++) peak = Math.max(peak, Math.abs(audio[j]));
    if (peak >= SILENT_PEAK)
      pieces.push({ startSec: cuts[i], endSec: cuts[i + 1] });
  }
  return pieces;
}

// 16-bit mono WAV: the one format every transcription service reads.
export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => {
    const s = Math.max(-1, Math.min(1, v));
    view.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true);
  });
  return bytes;
}

// Only the audio and the model name are sent: no file path, call name or date.
export function transcriptionForm(wav: Uint8Array): FormData {
  const form = new FormData();
  form.append(
    'file',
    new Blob([wav as BlobPart], { type: 'audio/wav' }),
    'piece.wav',
  );
  form.append('model', STT_MODEL);
  return form;
}

export function parseTranscription(reply: unknown): string | null {
  const text = (reply as { text?: unknown } | null)?.text;
  if (typeof text !== 'string') return null;
  return text.trim() || null;
}

export type TranscribedPiece = {
  side: Side;
  startSec: number;
  endSec: number;
  text: string;
};

export function linesFromPieces(pieces: TranscribedPiece[]): CaptionLine[] {
  return pieces
    .filter((p) => p.text.trim())
    .sort((a, b) => a.startSec - b.startSec || a.side.localeCompare(b.side))
    .map(({ side, text, startSec, endSec }) => ({
      side,
      text: text.trim(),
      startSec,
      endSec,
    }));
}

// A separate rule from the summary's: switching on one never opens the other.
export function allowAudioRequest(url: string, uploadActive: boolean): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return uploadActive && u.href === STT_URL;
}

// An upload keeps running if another call is opened; its messages must not read
// as if they were about the call now on screen.
export function uploadMessage(
  text: string,
  sentId: string,
  openId: string | null,
): string {
  return sentId === openId ? text : `For the call you sent earlier: ${text}`;
}

// Telling someone their key is gone when it is not would be worse than silence.
export function removeKeyMessage(answer: { hasKey: boolean } | null): string {
  return answer && !answer.hasKey
    ? 'The key was removed and cloud transcription is off.'
    : 'The key could not be removed. Close the app, open it again and retry.';
}
