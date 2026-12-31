// What the main screen and the caption bar say when live captions fail during a
// call. The recording itself is separate and carries on.
export function captionTrouble(error: string): string {
  return error === 'restarting'
    ? 'Live captions are restarting. The recording is still being saved.'
    : 'Live captions stopped working. The recording is still being saved.';
}
