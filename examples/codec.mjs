// SPDX-License-Identifier: MPL-2.0

/** Demonstration only: JSON serialization, not application-layer encryption. */
export const jsonCodec = {
  async encode(_context, _record, _subkey, value) {
    return new TextEncoder().encode(JSON.stringify(value));
  },
  async decode(_context, _record, _subkey, bytes) {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  },
};
