// Closing the window ends the app, which would end a call without asking. This
// asks first; anything but a clear "stop" keeps the recording going.
export function closeGuard(deps: {
  isRecording: () => boolean;
  // Shows the question; true means stop and close. It must not block: the
  // same process writes the recording to disk.
  ask: () => Promise<boolean>;
  stopThenClose: () => void;
}) {
  let asking = false;
  return (event: { preventDefault(): void }) => {
    if (!deps.isRecording()) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    void deps
      .ask()
      .then((stop) => {
        if (stop) deps.stopThenClose();
      })
      .finally(() => {
        asking = false;
      });
  };
}
