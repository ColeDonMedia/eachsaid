// Tests for the recording screen's failure paths, with a stand-in page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureEvents } from './capture';

const capture = { stop: vi.fn(async () => {}) };
let events: CaptureEvents;
vi.mock('./capture', () => ({
  startCapture: vi.fn(async (_chunk: unknown, e: CaptureEvents) => {
    events = e;
    return capture;
  }),
}));
vi.mock('./caption-view', () => ({ showCaptions: () => () => {} }));

import { startRecorderUi, type RecorderBridge } from './recorder-ui';

const element = () => {
  const listeners: Record<string, () => unknown> = {};
  return {
    hidden: true,
    disabled: false,
    textContent: '',
    dataset: {},
    classList: { toggle: () => {} },
    addEventListener: (name: string, run: () => unknown) =>
      (listeners[name] = run),
    focus: () => {},
    click: () => listeners.click?.(),
  };
};
let page: Record<string, ReturnType<typeof element>>;

beforeEach(() => {
  page = {};
  capture.stop.mockClear();
  const byId = (id: string) => (page[id] ??= element());
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', {
    getElementById: byId,
    activeElement: null,
    body: element(),
    title: '',
  });
});
afterEach(() => vi.unstubAllGlobals());

let failed: (reason: string) => void;
const bridge = (over: Partial<RecorderBridge> = {}): RecorderBridge => ({
  state: async () => ({
    consentNeeded: false,
    active: false,
    recoveredCalls: 0,
    callsFolder: 'calls',
  }),
  acknowledgeConsent: async () => {},
  start: async () => ({ ok: true }),
  sendChunk: () => {},
  deviceLost: () => {},
  mark: async () => 0,
  onFailed: (callback) => (failed = callback),
  stop: async () => ({ ok: true, meta: { audioBytes: 10 } }),
  ...over,
});

describe('recording screen', () => {
  it('releases the devices when the start fails', async () => {
    const stop = vi.fn(async () => ({ ok: false }));
    const ui = await startRecorderUi(
      bridge({
        start: async () => {
          throw new Error('folder gone');
        },
        stop,
      }),
    );
    await ui.begin();
    expect(capture.stop).toHaveBeenCalledOnce();
    expect(page.message.textContent).toContain('Could not start');
    expect(page.light.hidden).toBe(true);
  });

  it('blames the calls folder, not the microphone, when the folder fails', async () => {
    const ui = await startRecorderUi(
      bridge({
        start: async () => {
          throw new Error("ENOTDIR: not a directory, mkdir 'D:/calls'");
        },
      }),
    );
    await ui.begin();
    expect(page.message.textContent).toContain('calls folder');
    expect(page.message.textContent).not.toContain('microphone');
  });

  it('keeps recording, and says so, when captions cannot start', async () => {
    vi.stubGlobal('window', {
      captions: {
        start: async () => {
          throw new Error('no engine');
        },
        stop: () => {},
        sendAudio: () => {},
        onMessage: () => {},
        onError: () => {},
      },
    });
    const ui = await startRecorderUi(bridge());
    await ui.begin();
    expect(page.light.hidden).toBe(false);
    expect(page.toggle.textContent).toContain('Stop');
    expect(page.message.textContent).toContain('captions');
  });

  it('says what happened when the notes cannot be written', async () => {
    const ui = await startRecorderUi(
      bridge({
        stop: async () => ({ ok: false, reason: 'notes-not-written' }),
      }),
    );
    await ui.begin();
    await ui.end();
    expect(page.light.hidden).toBe(true);
    expect(page.message.textContent).toContain('audio was saved');
  });

  it('leaves no Recording light when saving throws', async () => {
    const ui = await startRecorderUi(
      bridge({
        stop: async () => {
          throw new Error('gone');
        },
      }),
    );
    await ui.begin();
    await ui.end();
    expect(page.light.hidden).toBe(true);
    expect(page.message.textContent).toContain('could not be saved');
  });

  it('saves the last caption words before the call is closed', async () => {
    const order: string[] = [];
    vi.stubGlobal('window', {
      captions: {
        start: async () => {},
        stop: async () => {
          await new Promise((r) => setTimeout(r));
          order.push('captions finished');
        },
        sendAudio: () => {},
        onMessage: () => {},
        onError: () => {},
      },
    });
    const ui = await startRecorderUi(
      bridge({
        stop: async () => {
          order.push('call closed');
          return { ok: true, meta: { audioBytes: 1 } };
        },
      }),
    );
    await ui.begin();
    await ui.end();
    expect(order).toEqual(['captions finished', 'call closed']);
  });

  it('takes back the restarting message once captions return', async () => {
    let say: (m: unknown) => void = () => {};
    let fail: (e: string) => void = () => {};
    vi.stubGlobal('window', {
      captions: {
        start: async () => {},
        stop: async () => {},
        sendAudio: () => {},
        onMessage: (cb: typeof say) => (say = cb),
        onError: (cb: typeof fail) => (fail = cb),
      },
    });
    await startRecorderUi(bridge({}));
    const message = document.getElementById('message') as HTMLElement;
    fail('restarting');
    expect(message.textContent).toMatch(/restarting/i);
    say({ type: 'partial', side: 'you', text: 'hi', startSec: 0, endSec: 1 });
    expect(message.textContent).toBe('');
  });

  it('clears the silent microphone warning on Stop', async () => {
    const ui = await startRecorderUi(bridge());
    await ui.begin();
    events.onMicSilent(true);
    await ui.end();
    expect(page['mic-warning'].hidden).toBe(true);
  });

  it('saves the last sound before reporting a lost device, once', async () => {
    const order: string[] = [];
    capture.stop.mockImplementationOnce(async () => void order.push('flushed'));
    const ui = await startRecorderUi(
      bridge({ deviceLost: () => void order.push('told') }),
    );
    await ui.begin();
    events.onDeviceLost();
    events.onDeviceLost();
    await new Promise((r) => setTimeout(r));
    expect(order).toEqual(['flushed', 'told']);
  });

  it('keeps the failure reason when Stop was already under way', async () => {
    const ui = await startRecorderUi(
      bridge({
        stop: async () => {
          failed('disk-full');
          return { ok: false };
        },
      }),
    );
    await ui.begin();
    await ui.end();
    expect(page.message.textContent).not.toContain('Nothing was being');
  });
});
