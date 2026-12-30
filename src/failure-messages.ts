// Plain-words messages for when the app stops or warns during a recording.
// Each says what happened, that the audio is kept, and what to do next.
export const MIC_SILENT_MESSAGE =
  'No sound from your microphone for 15 seconds. The other side is still being recorded. Check that it is not muted, and that Windows allows it: Settings, Privacy, Microphone.';

export function failureMessage(reason: string): string {
  switch (reason) {
    case 'disk-full':
      return 'The disk is full, so the recording stopped. Everything recorded up to this point is saved. Free up space, then start a new recording.';
    case 'device-lost':
      return 'A microphone or speaker was unplugged or switched, so the recording stopped. Everything recorded up to this point is saved. Check your devices, then start a new recording.';
    default:
      return 'The recording could not be written to the disk and stopped. Everything recorded up to this point is kept. Check the folder shown below, then start a new recording.';
  }
}
