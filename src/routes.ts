// SPDX-License-Identifier: MPL-2.0
import type { RouteId } from '../vendor/veilid_wasm.js';
import type { VeilidNode } from './node.js';
import type { ManagedClient, LocalRoute, RemoteRoute, PrivateRouteRetryOptions } from './types.js';
import { errorProperty } from './utils.js';

type Route = LocalRoute | RemoteRoute;
type RouteEntry = { id: string; valid: boolean; kind: Route['kind']; handle?: Route };
type Run = <T>(fn: () => T | Promise<T>) => Promise<T>;
type Services = Pick<ManagedClient<unknown, unknown>, 'routes' | 'messages'> & {
  cancelAllocations(): void;
  close(): Promise<void>;
};
function bytes(value: Uint8Array) {
  if (!(value instanceof Uint8Array)) throw TypeError('Expected Uint8Array.');
  return new Uint8Array(value);
}

/** Limit retries to explicitly retryable SDK errors, not arbitrary failure text. */
function retryPolicy(options: PrivateRouteRetryOptions = {}) {
  const { maxAttempts = 5, initialDelayMs = 1000, maxDelayMs = 8000 } = options;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10)
    throw RangeError('maxAttempts must be an integer from 1 to 10.');
  for (const delay of [initialDelayMs, maxDelayMs])
    if (!Number.isInteger(delay) || delay < 0 || delay > 60000)
      throw RangeError('Route retry delays must be integer milliseconds from 0 to 60000.');
  return { maxAttempts, initialDelayMs, maxDelayMs };
}

/** Wait between attempts without keeping shutdown waiting for a retry timer. */
function retryDelay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Session-owned private route handles and byte-oriented messaging. */
export function createRouteServices(node: VeilidNode, run: Run): Services {
  const entries = new Map<string, RouteEntry>();
  const allocation = new AbortController();
  const messageBytes = (value: Uint8Array) => {
    const data = bytes(value);
    if (data.length > 32768) throw RangeError('Message exceeds 32768 bytes.');
    return data;
  };
  let handler: Parameters<Services['messages']['onCall']>[0] | null = null,
    closed = false;
  function nativeId<T>(id: string, fn: (id: RouteId) => T): T {
    const parsed = node.sdk!.RouteId.parse(id);
    try {
      return fn(parsed);
    } finally {
      parsed.free();
    }
  }
  async function release(entry: RouteEntry) {
    if (!entry.valid) return;
    nativeId(entry.id, (id) => node.client!.releasePrivateRoute(id));
    entry.valid = false;
    entries.delete(entry.id);
  }
  function add(id: string, kind: 'local', blob: Uint8Array): LocalRoute;
  function add(id: string, kind: 'remote'): RemoteRoute;
  function add(id: string, kind: Route['kind'], blob?: Uint8Array): Route {
    const existing = entries.get(id);
    if (existing) {
      if (existing.kind !== kind)
        throw Error('Route identity already belongs to a different route kind.');
      return existing.handle!;
    }
    const entry: RouteEntry = { id, valid: true, kind };
    const handle = Object.freeze({
      id,
      kind,
      get valid() {
        return entry.valid;
      },
      ...(blob
        ? {
            exportBlob: () => {
              if (!entry.valid) throw Error('Route released.');
              return bytes(blob);
            },
          }
        : {}),
      release: () => (entry.valid ? run(() => release(entry)) : Promise.resolve()),
    });
    // A local allocation supplies a blob; a remote import never does.
    entry.handle = handle as Route;
    entries.set(id, entry);
    return entry.handle;
  }
  const offRoute = node.on('RouteChange', (event) => {
    for (const id of [...event.deadRoutes, ...event.deadRemoteRoutes]) {
      const entry = entries.get(id);
      if (entry) {
        entry.valid = false;
        entries.delete(id);
      }
    }
  });
  const offCall = node.on('AppCall', (event) => {
    if (!handler) return;
    let used = false;
    const reply = (value: Uint8Array) => {
      if (used) return Promise.reject(Error('Call reply already attempted.'));
      used = true;
      return run(() => node.client!.appCallReply(event.callId, messageBytes(value)));
    };
    return handler(event, reply);
  });
  function target(route: RemoteRoute, method: 'appMessage', data: Uint8Array): Promise<void>;
  function target(route: RemoteRoute, method: 'appCall', data: Uint8Array): Promise<Uint8Array>;
  function target(route: RemoteRoute, method: 'appMessage' | 'appCall', data: Uint8Array) {
    return run(async () => {
      const entry = entries.get(route?.id);
      if (!entry?.valid || entry.handle !== route || entry.kind !== 'remote')
        throw Error('Expected a valid remote route from this session.');
      const id = node.sdk!.RouteId.parse(entry.id);
      try {
        return await node.ctx![method]({ RouteId: id }, messageBytes(data));
      } finally {
        id.free();
      }
    });
  }
  return {
    routes: {
      create: (spec, options) =>
        run(async () => {
          const { maxAttempts, initialDelayMs, maxDelayMs } = retryPolicy(options);
          const { signal } = allocation;
          for (let attempt = 1; ; attempt++) {
            signal.throwIfAborted();
            let result;
            try {
              result = spec
                ? await node.client!.newCustomPrivateRoute(spec)
                : await node.client!.newPrivateRoute();
            } catch (error) {
              signal.throwIfAborted();
              // Veilid releases a candidate whose reachability test fails before
              // returning TryAgain. No route handle exists for us to release.
              if (errorProperty(error, 'kind') !== 'TryAgain' || attempt >= maxAttempts)
                throw error;
              await retryDelay(Math.min(maxDelayMs, initialDelayMs * 2 ** (attempt - 1)), signal);
              continue;
            }
            try {
              const handle = add(result.routeId.toString(), 'local', bytes(result.blob));
              // A native call cannot be cancelled. Track a late allocation so
              // close() releases it before native shutdown; never return it.
              signal.throwIfAborted();
              return handle;
            } finally {
              result.routeId.free();
            }
          }
        }),
      import: (blob) =>
        run(() => {
          const id = node.client!.importRemotePrivateRoute(bytes(blob));
          try {
            return add(id.toString(), 'remote');
          } finally {
            id.free();
          }
        }),
    },
    messages: {
      send: (route, data) => target(route, 'appMessage', data),
      call: (route, data) => target(route, 'appCall', data).then(bytes),
      onMessage: (listener) => {
        if (closed) throw Error('Messages are closed.');
        return node.on('AppMessage', listener);
      },
      onCall: (listener) => {
        if (closed) throw Error('Messages are closed.');
        if (typeof listener !== 'function') throw TypeError('Expected call handler.');
        if (handler) throw Error('Only one call handler is supported.');
        handler = listener;
        return () => {
          if (handler === listener) handler = null;
        };
      },
    },
    cancelAllocations() {
      allocation.abort(new Error('Client is stopping; private-route allocation cancelled.'));
    },
    async close() {
      allocation.abort(new Error('Private-route service closed.'));
      closed = true;
      offCall();
      offRoute();
      handler = null;
      for (const entry of [...entries.values()]) {
        try {
          await release(entry);
        } catch {
          entry.valid = false;
          entries.delete(entry.id);
        }
      }
    },
  };
}
