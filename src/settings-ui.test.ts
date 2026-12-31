// Tests for choosing automatic delete by keyboard: moving through the day
// choices changes nothing until Apply, and "Never" saves at once. The page is a
// stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startSettingsUi } from './settings-ui';
import { El, stubPage } from './test-page';

let byId: ReturnType<typeof stubPage>;
const snapshot = {
  micDeviceId: null,
  barSize: 'normal',
  barTheme: 'dark',
  autoDeleteDays: null,
  corrections: '',
  hideFromSharing: true,
  clearerPlayback: true,
  savedFolder: null,
  activeFolder: 'x',
  defaultFolder: 'x',
  restartNeeded: false,
};
const bridge = {
  get: async () => snapshot,
  setAutoDelete: vi.fn(async () => ({ ...snapshot, result: 'saved' })),
};

const start = async () => {
  await startSettingsUi(bridge as never);
  const list = byId('auto-delete');
  Object.assign(list, { options: [{ text: '30 days' }], selectedIndex: 0 });
  list.value = '30';
  return list;
};

beforeEach(() => {
  byId = stubPage();
  bridge.setAutoDelete.mockClear();
  vi.stubGlobal(
    'Option',
    class extends El {
      constructor(text: string, value: string) {
        super('option');
        Object.assign(this, { textContent: text, value });
      }
    },
  );
  vi.stubGlobal('navigator', {
    mediaDevices: { enumerateDevices: async () => [] },
  });
});

describe('automatic delete', () => {
  it('asks nothing while the list is being moved through', async () => {
    const list = await start();
    await list.fire('change');
    expect(bridge.setAutoDelete).not.toHaveBeenCalled();
  });

  it('turns it off the moment "Never" is chosen', async () => {
    const list = await start();
    list.value = '';
    await list.fire('change');
    expect(bridge.setAutoDelete).toHaveBeenCalledWith(null);
  });

  it('does not report a choice made while the last one was saving', async () => {
    const list = await start();
    let done: (value: unknown) => void = () => {};
    bridge.setAutoDelete.mockReturnValueOnce(
      new Promise((r) => (done = r)) as never,
    );
    list.value = '';
    await list.fire('change');
    list.value = '30';
    done({ ...snapshot, result: 'saved' });
    await new Promise((r) => setTimeout(r));
    expect(byId('settings-status').textContent).toContain('Not saved yet');
  });

  it('saves the chosen time when Apply is pressed', async () => {
    await start();
    await byId('auto-delete-apply').click();
    expect(bridge.setAutoDelete).toHaveBeenCalledWith(30);
  });

  it('puts the old value back when it cannot be saved', async () => {
    const list = await start();
    bridge.setAutoDelete.mockRejectedValueOnce(new Error('disk'));
    await byId('auto-delete-apply').click();
    expect(list.value).toBe('');
    expect(byId('settings-status').textContent).toContain('Not changed');
  });
});
