// Tests for closing the window during a recording: ask first, keep by default.
import { describe, expect, it, vi } from 'vitest';
import { closeGuard } from './close-guard';

const run = async (recording: boolean, stop: boolean) => {
  const event = { preventDefault: vi.fn() };
  const ask = vi.fn(async () => stop);
  const stopThenClose = vi.fn();
  closeGuard({ isRecording: () => recording, ask, stopThenClose })(event);
  await new Promise((r) => setTimeout(r));
  return { event, ask, stopThenClose };
};

describe('closing the window', () => {
  it('closes as usual when nothing is being recorded', async () => {
    const { event, ask } = await run(false, false);
    expect(ask).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('keeps recording unless the answer is to stop', async () => {
    const { event, stopThenClose } = await run(true, false);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(stopThenClose).not.toHaveBeenCalled();
  });

  it('saves first and then closes when asked to stop', async () => {
    const { event, stopThenClose } = await run(true, true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(stopThenClose).toHaveBeenCalledOnce();
  });
});

describe('a second close while the question is up', () => {
  it('asks only once and still does not close', () => {
    const event = { preventDefault: vi.fn() };
    const ask = vi.fn(() => new Promise<boolean>(() => {}));
    const guard = closeGuard({
      isRecording: () => true,
      ask,
      stopThenClose: () => {},
    });
    guard(event);
    guard(event);
    expect(ask).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledTimes(2);
  });
});
