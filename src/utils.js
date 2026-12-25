// SPDX-License-Identifier: MPL-2.0

/** Pinned upstream SDK version supported by this runtime. */
export const SDK_VERSION = '0.6.0';
/** Resolve after the specified milliseconds. */
export const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));
/** Match the text shape of a VLD0 public key. */
export const publicPattern = /^VLD0:[A-Za-z0-9_-]{43}$/;
/** Match the text shape of a VLD0 full record key or keypair. */
export const keyPattern = /^VLD0:[A-Za-z0-9_-]{43}:[A-Za-z0-9_-]{43}$/;
/** Return the typed public portion of a colon-delimited key. */
export const bareKey = (k) => k.split(':').slice(0, 2).join(':');
/** Generate WebCrypto random bytes. */
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
/** Convert an SDK wrapper or string to text. */
export const textOf = (k) => (typeof k === 'string' ? k : k?.toString());
/** Compare byte arrays; absent values may return undefined. */
export const same = (a, b) => a?.length === b?.length && a?.every((x, i) => x === b[i]);
/** Invoke an optional callback, ignoring synchronous exceptions. */
export const notify = (fn, value) => {
  try {
    fn?.(value);
  } catch {}
};
/** Redact recognized VLD0 capabilities from error messages; not a universal secret scrubber. */
export function publicError(error) {
  // SDK exceptions can include a RecordKey with its private read capability.
  const message = String(error?.message ?? error ?? 'DHT operation failed').replace(
    /VLD0:[A-Za-z0-9_-]{43}(?::[A-Za-z0-9_-]{43})?/g,
    '[DHT record]',
  );
  return new Error(message.slice(0, 320), { cause: undefined });
}
/** Heuristically classify retryable SDK errors. */
export const transient = (e) => {
  if (typeof e?.kind === 'string')
    return ['TryAgain', 'Timeout', 'KeyNotFound', 'NoConnection'].includes(e.kind);
  return /TryAgain|try again|offline|Timeout|timed out|KeyNotFound|NoConnection|Network|NotReady|temporarily unavailable|publication pending|conflict/i.test(
    String(e?.name) + ' ' + String(e?.kind) + ' ' + String(e?.message),
  );
};
