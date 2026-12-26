// SPDX-License-Identifier: MPL-2.0

/** Copy SDK-owned update payloads before releasing borrowed native wrappers. */
export function copyUpdate(event) {
  switch (event.kind) {
    case 'ValueChange':
      return {
        kind: event.kind,
        key: event.key.toString(),
        subkeys: event.subkeys.map(([a, b]) => [a, b]),
        count: event.count,
        value: event.value && {
          seq: event.value.seq,
          writer: event.value.writer.toString(),
          data: new Uint8Array(event.value.data),
        },
      };
    case 'RouteChange':
      return {
        kind: event.kind,
        deadRoutes: event.deadRoutes.map(String),
        deadRemoteRoutes: event.deadRemoteRoutes.map(String),
      };
    case 'AppCall':
    case 'AppMessage':
      return {
        kind: event.kind,
        sender: event.sender?.toString(),
        routeId: event.routeId?.toString(),
        message: new Uint8Array(event.message),
        ...(event.kind === 'AppCall' ? { callId: event.callId } : {}),
      };
    case 'Attachment':
    case 'Shutdown':
      return structuredClone(event);
    default:
      return undefined;
  }
}

/** Owned wrappers from native updates must be disposed even on stale events. */
export function releaseUpdate(event) {
  const values =
    event.kind === 'ValueChange'
      ? [event.key, event.value?.writer]
      : event.kind === 'RouteChange'
        ? [...(event.deadRoutes ?? []), ...(event.deadRemoteRoutes ?? [])]
        : event.kind === 'AppCall' || event.kind === 'AppMessage'
          ? [event.sender, event.routeId]
          : [];
  for (const value of new Set(values)) {
    try {
      value?.free?.();
    } catch {}
  }
}

export class EventHub {
  #listeners = new Map();
  on(kind, listener) {
    if (typeof listener !== 'function') throw TypeError('Expected event listener.');
    const listeners = this.#listeners.get(kind) ?? new Set();
    this.#listeners.set(kind, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size && this.#listeners.get(kind) === listeners) this.#listeners.delete(kind);
    };
  }
  emit(kind, event) {
    for (const listener of [...(this.#listeners.get(kind) ?? [])]) {
      try {
        Promise.resolve(listener(structuredClone(event))).catch(() => {});
      } catch {}
    }
  }
  clear() {
    this.#listeners.clear();
  }
}
