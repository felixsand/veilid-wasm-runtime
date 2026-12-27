// SPDX-License-Identifier: MPL-2.0
import type { VeilidUpdate } from '../vendor/veilid_wasm.js';
import type { ClientEventMap } from './types.js';

type ClientEvent = ClientEventMap[keyof ClientEventMap];
type Listener<K extends keyof ClientEventMap> = (event: ClientEventMap[K]) => void | Promise<void>;

/** Copy SDK-owned update payloads before releasing borrowed native wrappers. */
export function copyUpdate(event: VeilidUpdate): ClientEvent | undefined {
  switch (event.kind) {
    case 'ValueChange':
      return {
        kind: event.kind,
        key: event.key.toString(),
        subkeys: event.subkeys.map(([a, b]): [number, number] => [a, b]),
        count: event.count,
        value: event.value && {
          seq: event.value.seq!,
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
        sender: event.sender?.toString(),
        routeId: event.routeId?.toString(),
        message: new Uint8Array(event.message),
        ...(event.kind === 'AppCall'
          ? { kind: 'AppCall', callId: event.callId }
          : { kind: 'AppMessage' }),
      };
    case 'Attachment':
    case 'Shutdown':
      return structuredClone(event);
    default:
      return undefined;
  }
}

/** Owned wrappers from native updates must be disposed even on stale events. */
export function releaseUpdate(event: VeilidUpdate) {
  const values =
    event.kind === 'ValueChange'
      ? [event.key, event.value?.writer]
      : event.kind === 'RouteChange'
        ? [...(event.deadRoutes ?? []), ...(event.deadRemoteRoutes ?? [])]
        : event.kind === 'AppCall' || event.kind === 'AppMessage'
          ? [event.sender, event.routeId]
          : [];
  for (const value of new Set<string | { free(): void } | undefined>(values)) {
    try {
      if (typeof value !== 'string') value?.free?.();
    } catch {}
  }
}

export class EventHub {
  #listeners = new Map<keyof ClientEventMap, Set<Listener<keyof ClientEventMap>>>();
  on<K extends keyof ClientEventMap>(kind: K, listener: Listener<K>) {
    if (typeof listener !== 'function') throw TypeError('Expected event listener.');
    // The map key binds each set to precisely one event kind.
    const listeners = (this.#listeners.get(kind) ?? new Set()) as Set<Listener<K>>;
    this.#listeners.set(kind, listeners as Set<Listener<keyof ClientEventMap>>);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size && this.#listeners.get(kind) === listeners) this.#listeners.delete(kind);
    };
  }
  emit<K extends keyof ClientEventMap>(kind: K, event: ClientEventMap[K]) {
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
