// SPDX-License-Identifier: MPL-2.0
import type { BrowserWake } from './types.js';
/** Opt-in browser wake notifications. No automatic attachment or core restart. */
export function watchBrowserLifecycle(
  onWake: (event: BrowserWake) => void | Promise<void>,
  {
    window: win = globalThis.window,
    document: doc = globalThis.document,
    debounceMs = 50,
  }: { window?: Window; document?: Document; debounceMs?: number } = {},
) {
  if (typeof onWake !== 'function') throw TypeError('Expected wake callback.');
  if (!Number.isInteger(debounceMs) || debounceMs < 0 || debounceMs > 0x7fffffff)
    throw RangeError('Invalid wake debounce.');
  let timer: ReturnType<typeof setTimeout> | undefined,
    closed = false;
  const reasons = new Set<BrowserWake['reasons'][number]>();
  const wake = (reason: BrowserWake['reasons'][number]) => {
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
