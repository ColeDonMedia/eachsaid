// Test for capture set-up failing: the microphone must not stay on.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startCapture } from './capture';

afterEach(() => vi.unstubAllGlobals());

const stream = () => {
  const track = { stop: vi.fn(), addEventListener: vi.fn() };
  return {
    track,
    getTracks: () => [track],
    getAudioTracks: () => [track],
    getVideoTracks: () => [],
  };
};

describe('starting capture', () => {
  it('releases the microphone and system sound when set-up fails', async () => {
    const mic = stream();
    const system = stream();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: () => Promise.resolve(mic),
        getDisplayMedia: () => Promise.resolve(system),
      },
    });
    vi.stubGlobal(
      'AudioContext',
      class {
        createChannelMerger() {
          throw new Error('no audio engine');
        }
        close() {
          return Promise.resolve();
        }
      },
    );
    await expect(
      startCapture(vi.fn(), {
        onDeviceLost: vi.fn(),
        onMicSilent: vi.fn(),
        onSpeech: vi.fn(),
      }),
    ).rejects.toThrow('no audio engine');
    expect(mic.track.stop).toHaveBeenCalled();
    expect(system.track.stop).toHaveBeenCalled();
  });
});
