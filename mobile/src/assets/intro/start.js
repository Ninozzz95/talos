// The poster is in the markup. Neither app waits for this import to mount its UI.
export const INTRO_MS = 2080;

/**
 * Keep the same duration if motion is reduced or painting is unavailable.
 * The initial deadline covers a stalled import/fetch and missing animation frames.
 * A working player starts its own full interval on the first rendered frame.
 */
export function runIntro(host, loadPlayer, done) {
  const controller = new AbortController();
  const { signal } = controller;
  let deadline = setTimeout(finish, INTRO_MS);

  function cancel() {
    clearTimeout(deadline);
    controller.abort();
  }
  function finish() {
    if (signal.aborted) return;
    cancel();
    done();
  }
  function started() {
    if (signal.aborted) return;
    clearTimeout(deadline);
    deadline = setTimeout(finish, INTRO_MS);
  }

  Promise.resolve().then(loadPlayer).then(({ play }) => {
    if (!signal.aborted) return play(host, signal, INTRO_MS, started);
  }).catch(() => {
    // The local still image and the independent deadline also work without Canvas.
  });
  return cancel;
}
