// Tests that a slow result never lands on a call other than its own.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupSttUi } from './cloud-stt-ui';
import { startLibraryUi, type LibraryBridge } from './library-ui';
import { setupLocalSummaryUi } from './local-summary-ui';
import { setupSpeakersUi } from './speakers-ui';
import { type El, later, settle, stubPage } from './test-page';

let byId: (id: string) => El;
beforeEach(() => (byId = stubPage()));
afterEach(() => vi.unstubAllGlobals());

const line = (text: string) => ({
  side: 'others' as const,
  text,
  startSec: 1,
  endSec: 2,
});
const library = (over: Record<string, unknown> = {}) =>
  ({
    list: async () => ({
      calls: ['a', 'b'].map((id) => ({
        id,
        startedAt: null,
        durationSec: 1,
        audioBytes: 1,
      })),
      total: 2,
    }),
    open: async (id: string) => ({ lines: [line(id)], audio: null }),
    search: async () => [],
    ...over,
  }) as unknown as LibraryBridge;
const openCall = async (n: number) => {
  await byId('call-list').children[n].children[0].click();
  await settle();
};
const text = (el: El): string =>
  el.textContent + el.children.map(text).join(' ');

describe('a slow result', () => {
  it('keeps a cloud analysis with the call it was made from', async () => {
    const answer = later<unknown>();
    await startLibraryUi(library(), {
      status: async () => ({ enabled: true }),
      run: () => answer.promise,
    } as never);
    await openCall(0);
    const running = byId('analyse-cloud').click();
    await openCall(1);
    answer.resolve({
      result: 'ok',
      data: { items: [], summary: [{ text: 'About A', line: line('a') }] },
    });
    await running;
    expect(text(byId('analysis'))).not.toContain('About A');
    expect(byId('call-action-status').textContent).toBe('');
    await openCall(0);
    expect(text(byId('analysis'))).toContain('About A');
  });

  it('shows only the newest search', async () => {
    const first = later<unknown[]>();
    const search = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([
        { callId: 'b', startedAt: null, line: line('new') },
      ]);
    await startLibraryUi(library({ search }));
    byId('search').value = 'old';
    const slow = byId('search-form').fire('submit');
    byId('search').value = 'new';
    await byId('search-form').fire('submit');
    first.resolve([{ callId: 'a', startedAt: null, line: line('old') }]);
    await slow;
    expect(byId('search-results').childElementCount).toBe(1);
    expect(byId('library-status').textContent).toContain('"new"');
  });

  it('keeps speaker labels with the call they were made from', async () => {
    const finish = later<unknown>();
    let openId = 'a';
    const onResult = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async () => ({
          numberOfChannels: 2,
          duration: 1,
          getChannelData: () => new Float32Array(8),
        });
        close = async () => {};
      },
    );
    setupSpeakersUi(
      {
        begin: async () => 'ok',
        chunk: async () => true,
        finish: () => finish.promise,
        read: async () => ({
          speakers: [{ number: 1, name: '' }],
          lines: [line('a')],
        }),
        readyVoices: async () => [],
      } as never,
      () => ({ id: openId, audio: new Uint8Array(4), hasOthers: true }),
      onResult,
    );
    const running = byId('label-speakers').click();
    await settle();
    openId = 'b';
    finish.resolve({ status: 'done', speakers: 1 });
    await running;
    expect(onResult).not.toHaveBeenCalled();
    expect(byId('speaker-fields').childElementCount).toBe(0);
    expect(byId('speakers-status').textContent).not.toContain('Found');
  });

  it('frees the summary buttons when the summary cannot be asked for', async () => {
    const ui = setupLocalSummaryUi(
      {
        onProgress: () => {},
        status: async () => null,
        run: async () => {
          throw new Error('gone');
        },
      } as never,
      () => {},
    );
    ui.open('a', true);
    await byId('summarise-all').click();
    await settle();
    expect(byId('summarise-all').disabled).toBe(false);
    expect(byId('summary-status').textContent).toContain('did not work');
  });

  it('stops sending audio when Stop sending is pressed', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async () => ({
          numberOfChannels: 2,
          duration: 1,
          getChannelData: () => new Float32Array(16000).fill(0.5),
        });
        close = async () => {};
      },
    );
    const sent = later<{ result: string }>();
    const bridge = {
      begin: async () => 'ok',
      piece: vi.fn(() => sent.promise),
      abort: vi.fn(async () => true),
      finish: vi.fn(),
    };
    setupSttUi(
      bridge as never,
      () => ({ id: 'a', audio: new Uint8Array(4) }),
      () => {},
    );
    const running = byId('stt-call').click();
    await settle();
    await byId('stt-stop').click();
    sent.resolve({ result: 'stopped' });
    await running;
    expect(bridge.piece).toHaveBeenCalledTimes(1);
    expect(bridge.finish).not.toHaveBeenCalled();
    expect(byId('stt-call-status').textContent).toContain('Stopped');
    expect(byId('stt-stop').hidden).toBe(true);
  });
});
