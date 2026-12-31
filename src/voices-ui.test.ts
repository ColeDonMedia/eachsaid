// Tests for the Settings list of voices when the saved file cannot be opened:
// there must still be a way to start again. The page is a stand-in.
import { describe, expect, it, vi } from 'vitest';
import { stubPage, settle } from './test-page';
import { setupVoicesUi } from './voices-ui';

describe('unreadable saved voices', () => {
  it('offers Forget all and says why', async () => {
    const byId = stubPage();
    setupVoicesUi({
      voices: async () => ({
        enabled: true,
        encryptionAvailable: true,
        names: [],
        unreadable: true,
      }),
    } as never);
    await settle();
    expect(byId('voices-forget-all').hidden).toBe(false);
    expect(byId('voices-status').textContent).toContain('cannot be opened');
  });
});

describe('cancelling Forget all on an unreadable file', () => {
  it('does not claim anything was forgotten', async () => {
    const byId = stubPage();
    const status = {
      enabled: true,
      encryptionAvailable: true,
      names: [],
      unreadable: true,
    };
    const forgetVoice = vi.fn(async () => status);
    setupVoicesUi({ voices: async () => status, forgetVoice } as never);
    await settle();
    await byId('voices-forget-all').click();
    await settle();
    expect(forgetVoice).toHaveBeenCalledWith(null);
    expect(byId('voices-status').textContent).not.toContain('Forgotten');
  });
});

describe('forgetting one person when the file cannot be opened', () => {
  it('says nothing was forgotten', async () => {
    const byId = stubPage();
    const status = { enabled: true, encryptionAvailable: true, names: ['Lee'] };
    const forgetVoice = vi.fn(async () => ({
      ...status,
      names: [],
      failed: true,
    }));
    setupVoicesUi({ voices: async () => status, forgetVoice } as never);
    await settle();
    await byId('voice-list').children[0].children[0].click();
    await settle();
    expect(forgetVoice).toHaveBeenCalledWith('Lee');
    expect(byId('voices-status').textContent).toContain('Not forgotten');
  });
});
