// Makes the clearer copy off the window's own thread, so a long call does not
// freeze the app or hold up live captions.
import { clearerMix, toWav } from './playback-audio';

self.onmessage = ({ data }) => {
  const wav = toWav(clearerMix(data.you, data.others, data.rate), data.rate);
  self.postMessage(wav, { transfer: [wav.buffer] });
};
