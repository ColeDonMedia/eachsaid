// Tests that a call too long to work on is turned away before its recording is
// decoded into memory, not after. The page is a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setupBetterUi } from './better-ui';
import { setupSttUi } from './cloud-stt-ui';
import { setupSpeakersUi } from './speakers-ui';
import { stubPage } from './test-page';

let byId: ReturnType<typeof stubPage>;
const decoded = vi.fn();
const bridge = {
  begin: vi.fn(async () => 'ok'),
  onProgress: () => {},
  status: async () => null,
};
const long = () => ({
  id: 'a',
  audio: new Uint8Array(4),
  seconds: 4000,
  hasOthers: true,
});

beforeEach(() => {
  byId = stubPage();
  decoded.mockClear();
  bridge.begin.mockClear();
  vi.stubGlobal(
    'AudioContext',
    class {
      decodeAudioData = decoded;
      close = async () => {};
    },
  );
});

describe.each([
  [
    'labelling speakers',
    (call: () => object = long) =>
      setupSpeakersUi(bridge as never, call as never, () => {}),
    'label-speakers',
    'speakers-status',
  ],
  [
    'improving a transcript',
    (call: () => object = long) =>
      setupBetterUi(bridge as never, call as never, () => {}),
    'better-call',
    'better-status',
  ],
  [
    'cloud transcription',
    (call: () => object = long) =>
      setupSttUi(bridge as never, call as never, () => {}),
    'stt-call',
    'stt-call-status',
  ],
])('%s', (_name, set, button, status) => {
  it('refuses a call over an hour without reading it', async () => {
    set();
    await byId(button).click();
    expect(byId(status).textContent).toContain('longer than 1 hour');
    expect(bridge.begin).not.toHaveBeenCalled();
    expect(decoded).not.toHaveBeenCalled();
  });

  it('refuses a big recording of unknown length', async () => {
    const unknown = () => ({
      ...long(),
      audio: new Uint8Array(20_000_000),
      seconds: null,
    });
    set(unknown);
    await byId(button).click();
    expect(byId(status).textContent).toContain('longer than 1 hour');
    expect(decoded).not.toHaveBeenCalled();
  });
});
