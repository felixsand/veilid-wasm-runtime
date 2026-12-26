// SPDX-License-Identifier: MPL-2.0
/** Opt-in browser wake notifications. No automatic attachment or core restart. */
export function watchBrowserLifecycle(
  onWake,
  { window: win = globalThis.window, document: doc = globalThis.document, debounceMs = 50 } = {},
) {
  if (typeof onWake !== 'function') throw TypeError('Expected wake callback.');
  if (!Number.isInteger(debounceMs) || debounceMs < 0 || debounceMs > 0x7fffffff)
    throw RangeError('Invalid wake debounce.');
  let timer,
    closed = false;
  const reasons = new Set();
  const wake = (reason) => {
    if (closed) return;
    reasons.add(reason);
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      const event = { reasons: [...reasons] };
      reasons.clear();
      if (!closed) {
        try {
          Promise.resolve(onWake(event)).catch(() => {});
        } catch {}
      }
    }, debounceMs);
  };
  const visible = () => {
    if (doc?.visibilityState === 'visible') wake('visible');
  };
  const pageshow = () => wake('pageshow');
  const online = () => wake('online');
  doc?.addEventListener('visibilitychange', visible);
  win?.addEventListener('pageshow', pageshow);
  win?.addEventListener('online', online);
  return () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    reasons.clear();
    doc?.removeEventListener('visibilitychange', visible);
    win?.removeEventListener('pageshow', pageshow);
    win?.removeEventListener('online', online);
  };
}
