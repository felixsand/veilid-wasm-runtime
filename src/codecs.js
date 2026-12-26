// SPDX-License-Identifier: MPL-2.0

/** Explicit opt-in JSON serialization. This is not application-layer encryption. */
export function jsonCodec() {
  return {
    async encode(_context, _record, _subkey, value) {
      const json = JSON.stringify(value);
      if (json === undefined) throw TypeError('Value is not JSON serializable.');
      return new TextEncoder().encode(json);
    },
    async decode(_context, _record, _subkey, bytes) {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    },
  };
}

/** Copy bytes across the codec boundary. */
export function binaryCodec() {
  return {
    async encode(_context, _record, _subkey, value) {
      if (!(value instanceof Uint8Array)) throw TypeError('Expected Uint8Array.');
      return new Uint8Array(value);
    },
    async decode(_context, _record, _subkey, bytes) {
      return new Uint8Array(bytes);
    },
  };
}
