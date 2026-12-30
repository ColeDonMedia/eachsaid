// Tests for the optional cloud transcription: how a call's audio is cut into
// pieces, what is uploaded, how replies become caption lines, and the network
// rule that lets the audio address through only while an upload runs.
import { describe, expect, it } from 'vitest';
import {
  allowAudioRequest,
  encodeWav,
  linesFromPieces,
  parseTranscription,
  planPieces,
  STT_MODEL,
  STT_URL,
  transcriptionForm,
  uploadMessage,
  removeKeyMessage,
} from './cloud-transcribe';

const RATE = 16000;
const tone = (sec: number, amp = 0.3) => new Float32Array(sec * RATE).fill(amp);

describe('planPieces', () => {
  it('cuts about every 60 seconds, at the quietest moment near the cut', () => {
    const audio = tone(150);
    audio.fill(0, 57 * RATE, 58 * RATE); // a pause at 57 s
    const pieces = planPieces(audio, RATE);
    expect(pieces[0].startSec).toBe(0);
    expect(pieces[0].endSec).toBeGreaterThanOrEqual(57);
    expect(pieces[0].endSec).toBeLessThanOrEqual(58);
    expect(pieces[1].startSec).toBe(pieces[0].endSec);
    expect(pieces[pieces.length - 1].endSec).toBeCloseTo(150, 1);
  });
  it('leaves out pieces that are only silence', () => {
    const audio = new Float32Array(130 * RATE);
    audio.set(tone(10), 0);
    const pieces = planPieces(audio, RATE);
    expect(pieces).toHaveLength(1);
    expect(pieces[0].startSec).toBe(0);
  });
  it('returns nothing for empty or silent audio', () => {
    expect(planPieces(new Float32Array(0), RATE)).toEqual([]);
    expect(planPieces(new Float32Array(5 * RATE), RATE)).toEqual([]);
  });
  it('keeps every piece under the 25 MB upload limit', () => {
    for (const p of planPieces(tone(3600), RATE))
      expect((p.endSec - p.startSec) * RATE * 2).toBeLessThan(25 * 1024 * 1024);
  });
});

describe('encodeWav', () => {
  it('writes a 16-bit mono WAV header and the samples', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), RATE);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8); // 4 samples x 2 bytes
    expect(wav.byteLength).toBe(44 + 8);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(-32768);
  });
});

describe('transcriptionForm', () => {
  it('holds only the audio file and the model name', () => {
    const form = transcriptionForm(encodeWav(tone(1), RATE));
    expect([...form.keys()].sort()).toEqual(['file', 'model']);
    expect(form.get('model')).toBe(STT_MODEL);
    expect((form.get('file') as File).name).toMatch(/\.wav$/);
  });
});

describe('parseTranscription', () => {
  it('reads the text field', () => {
    expect(parseTranscription({ text: ' Hello there. ' })).toBe('Hello there.');
  });
  it('gives null for anything else', () => {
    expect(parseTranscription({})).toBeNull();
    expect(parseTranscription(null)).toBeNull();
    expect(parseTranscription({ text: 5 })).toBeNull();
    expect(parseTranscription({ text: '   ' })).toBeNull();
  });
});

describe('linesFromPieces', () => {
  it('makes one line per piece, in time order, skipping empty pieces', () => {
    const lines = linesFromPieces([
      { side: 'others', startSec: 60, endSec: 100, text: 'Second.' },
      { side: 'you', startSec: 0, endSec: 59, text: 'First.' },
      { side: 'others', startSec: 0, endSec: 60, text: '' },
    ]);
    expect(lines.map((l) => l.text)).toEqual(['First.', 'Second.']);
    expect(lines[1]).toEqual({
      side: 'others',
      text: 'Second.',
      startSec: 60,
      endSec: 100,
    });
  });
});

describe('allowAudioRequest', () => {
  it('lets only the one address through, and only while an upload runs', () => {
    expect(allowAudioRequest(STT_URL, true)).toBe(true);
    expect(allowAudioRequest(STT_URL, false)).toBe(false);
    expect(allowAudioRequest('https://api.openai.com/v1/files', true)).toBe(
      false,
    );
    expect(allowAudioRequest('https://evil.example/', true)).toBe(false);
    expect(allowAudioRequest('not a url', true)).toBe(false);
  });
});

describe('uploadMessage', () => {
  it('shows the message as it is under the call that was sent', () => {
    expect(uploadMessage('Sending part 1 of 3…', 'a', 'a')).toBe(
      'Sending part 1 of 3…',
    );
  });
  it('says it belongs to the earlier call when another one is open', () => {
    expect(uploadMessage('Sending part 1 of 3…', 'a', 'b')).toBe(
      'For the call you sent earlier: Sending part 1 of 3…',
    );
  });
});

describe('removeKeyMessage', () => {
  it('confirms removal only when the app says no key is left', () => {
    expect(removeKeyMessage({ hasKey: false })).toBe(
      'The key was removed and cloud transcription is off.',
    );
  });
  it('never claims removal when the save failed or the key is still there', () => {
    const failed =
      'The key could not be removed. Close the app, open it again and retry.';
    expect(removeKeyMessage(null)).toBe(failed);
    expect(removeKeyMessage({ hasKey: true })).toBe(failed);
  });
});
