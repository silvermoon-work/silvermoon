import { watch } from "node:fs";

export const EVENT_POLL_MS = 250;

export function createEventWakeup(path, onWake, watchEvents = watch) {
  let watcher;
  let timer;
  let hint;
  let closed = false;
  function notify(changed) {
    clearTimeout(timer);
    onWake(changed);
  }
  function signal() {
    if (closed || hint) return;
    hint = setImmediate(() => {
      hint = undefined;
      notify(true);
    });
  }
  function stopWatching() {
    const active = watcher;
    watcher = undefined;
    active?.close();
  }
  try {
    watcher = watchEvents(path, signal);
    watcher.on("error", () => {
      stopWatching();
      signal();
    });
  } catch {
    // Watch notifications are optional; polling is authoritative.
    stopWatching();
  }
  return {
    poll(delay = EVENT_POLL_MS) {
      clearTimeout(timer);
      if (!closed) timer = setTimeout(() => notify(false), delay);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      clearImmediate(hint);
      stopWatching();
    },
  };
}
