// SPDX-License-Identifier: MPL-2.0

export const SDK_VERSION = '0.6.0';
export const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));
export const publicPattern = /^VLD0:[A-Za-z0-9_-]{43}$/;
export const keyPattern = /^VLD0:[A-Za-z0-9_-]{43}:[A-Za-z0-9_-]{43}$/;
export const bareKey = (k) => k.split(':').slice(0, 2).join(':');
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const textOf = (k) => (typeof k === 'string' ? k : k?.toString());
export const same = (a, b) => a?.length === b?.length && a?.every((x, i) => x === b[i]);
export const notify = (fn, value) => {
  try {
    fn?.(value);
  } catch {}
};
export function publicError(error) {
  // SDK exceptions can include a RecordKey with its private read capability.
  const message = String(error?.message ?? error ?? 'DHT operation failed').replace(
    /VLD0:[A-Za-z0-9_-]{43}(?::[A-Za-z0-9_-]{43})?/g,
    '[DHT record]',
  );
  return new Error(message.slice(0, 320), { cause: undefined });
}
export const transient = (e) => {
  if (typeof e?.kind === 'string')
    return ['TryAgain', 'Timeout', 'KeyNotFound', 'NoConnection'].includes(e.kind);
  return /TryAgain|try again|offline|Timeout|timed out|KeyNotFound|NoConnection|Network|NotReady|temporarily unavailable|publication pending|conflict/i.test(
    String(e?.name) + ' ' + String(e?.kind) + ' ' + String(e?.message),
  );
};
