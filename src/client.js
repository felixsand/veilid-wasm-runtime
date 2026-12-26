// SPDX-License-Identifier: MPL-2.0
import { VeilidNode } from './node.js';
import { DhtAdapter } from './records.js';
import { binaryCodec } from './codecs.js';
import { browserLease } from './lease.js';
import { bareKey, keyPattern } from './utils.js';
import { writeBytes } from './write-result.js';
import { SubscriptionManager } from './subscriptions.js';
import { createRouteServices } from './routes.js';
import { observeRecord } from './observation.js';
import { watchBrowserLifecycle } from './browser-lifecycle.js';

function count(n, min = 1) {
  if (!Number.isInteger(n) || n < min || n > 1024)
    throw RangeError('Invalid subkey count (maximum 1024).');
  return n;
}
function rangesFor(ranges, size) {
  if (!Array.isArray(ranges) || !ranges.length)
    throw TypeError('Expected inclusive subkey ranges.');
  return ranges.map(([a, b]) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < a || b >= size)
      throw RangeError('Subkey out of range.');
    return [a, b];
  });
}
function cancellable(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(signal.reason);
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Create a managed browser session. Start explicitly; stop before replacing it. */
export function createClient(options = {}) {
  const {
    namespace = 'default',
    programName = 'veilid-wasm-runtime',
    codec = binaryCodec(),
    lease = 'required',
    config = {},
    loadSdk,
    attachTimeout,
    scheduler,
    browserLifecycle = false,
  } = options;
  if (![namespace, programName].every((x) => typeof x === 'string' && /^[a-zA-Z0-9_-]+$/.test(x)))
    throw TypeError(
      'Program name and namespace must be nonempty alphanumeric names (underscore and hyphen allowed).',
    );
  if (typeof browserLifecycle !== 'boolean') throw TypeError('Invalid browserLifecycle option.');
  if (!['required', 'best-effort', 'none'].includes(lease))
    throw TypeError('Invalid lease policy.');
  if (typeof codec.encode !== 'function' || typeof codec.decode !== 'function')
    throw TypeError('Invalid codec.');
  const node = new VeilidNode({
    loadSdk,
    attachTimeout,
    loadConfig: async () => ({ ...config, programName }),
    acquireLease: async (_, opts) => {
      if (lease === 'none') return null;
      const release = await browserLease(
        'veilid:' + JSON.stringify([programName, namespace]),
        undefined,
        opts,
      );
      if (!release && lease === 'required')
        throw Error('Web Locks unavailable; choose an explicit lease fallback.');
      return release;
    },
    adapterFactory: (sdk, ctx) => new DhtAdapter(sdk, ctx, { ...binaryCodec(), scheduler }),
  });
  let closing = false,
    stopped = false,
    starting,
    stopping,
    readyTask,
    disposeWake,
    wakeTask;
  const active = new Set(),
    handles = new Map(),
    observations = new Set(),
    recordTail = { promise: Promise.resolve() };
  const run = (fn) => {
    if (closing || node.state !== 'running') return Promise.reject(Error('Client is not running.'));
    const task = Promise.resolve().then(fn);
    active.add(task);
    return task.finally(() => active.delete(task));
  };
  const collection = (fn) =>
    run(() => {
      const task = recordTail.promise.catch(() => {}).then(fn);
      recordTail.promise = task;
      return task;
    });
  const nativeRecord = (key, fn, options) =>
    node.dht.recordOperation(
      key,
      async () => {
        const k = node.dht.typed(key);
        try {
          return await fn(k, node.ctx);
        } finally {
          k.free();
        }
      },
      options,
    );
  const watches = new SubscriptionManager(
    (key, ranges) =>
      nativeRecord(key, (k, ctx) => ctx.watchDhtValues(k, ranges, null, null), {
        kind: 'network',
        priority: 'background',
      }),
    (key) => nativeRecord(key, (k, ctx) => ctx.cancelDHTWatch(k, null)),
  );
  const offWatch = node.on('ValueChange', (event) => watches.update(event));
  const services = createRouteServices(node, run);

  function handle(desc, writer, context) {
    const key = desc.key,
      schema = structuredClone(desc.schema);
    const size = count(
      schema.DFLT?.oCnt ?? schema.SMPL.oCnt + schema.SMPL.members.reduce((n, m) => n + m.mCnt, 0),
    );
    let closed = false,
      closeTask;
    const pending = new Set(),
      recordObservations = new Set(),
      observationReads = new Map();
    function op(fn) {
      if (closed) return Promise.reject(Error('Record is closed.'));
      const task = run(fn);
      pending.add(task);
      return task.finally(() => pending.delete(task));
    }
    const check = (subkey) => rangesFor([[subkey, subkey]], size);
    // Coalesce identical outstanding observer reads on this handle; decode
    // separately so callers never share mutable raw bytes or decoded values.
    async function readForObservation(slot, { force, priority }) {
      check(slot);
      if (closed || closing) throw Error('Record is closed.');
      const id = slot + ':' + force;
      let task = observationReads.get(id);
      if (!task) {
        task = op(() => node.dht.read(key, slot, null, force, { priority }));
        observationReads.set(id, task);
        void task
          .finally(() => {
            if (observationReads.get(id) === task) observationReads.delete(id);
          })
          .catch(() => {});
      }
      const result = await task;
      if (!result) return null;
      return {
        ...result,
        value: await codec.decode(context, key, slot, new Uint8Array(result.value)),
      };
    }

    const record = {
      key,
      owner: desc.owner,
      get schema() {
        return structuredClone(schema);
      },
      subkeys: size,
      writable: !!writer,
      async get(subkey = 0, { force = true, priority } = {}) {
        check(subkey);
        return op(async () => {
          const result = await node.dht.read(key, subkey, null, force, { priority });
          if (!result) return null;
          return { ...result, value: await codec.decode(context, key, subkey, result.value) };
        });
      },
      inspect(ranges = [[0, size - 1]], scope = 'Local', { priority } = {}) {
        return op(() =>
          nativeRecord(key, (k, ctx) => ctx.inspectDHTRecord(k, rangesFor(ranges, size), scope), {
            kind:
              scope === 'Local'
                ? 'local'
                : scope === 'SyncGet' || scope === 'UpdateGet'
                  ? 'network'
                  : 'exclusive',
            priority,
          }),
        );
      },
      flush(timeoutMs = 15000) {
        if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 0x7fffffff)
          return Promise.reject(RangeError('Invalid flush timeout.'));
        return op(() => nativeRecord(key, (k, ctx) => ctx.flushDHTRecord(k, timeoutMs)));
      },
      subscribe(ranges, listener) {
        if (typeof listener !== 'function') return Promise.reject(TypeError('Expected listener.'));
        return op(() => watches.subscribe(key, rangesFor(ranges, size), listener));
      },
      observe(options = {}) {
        if (closed || closing || node.state !== 'running') throw Error('Record is not running.');
        const subkeys = rangesFor(options.subkeys ?? [[0, 0]], size);
        const observer = observeRecord(
          {
            get: readForObservation,
            subscribe: (ranges, listener) => record.subscribe(ranges, listener),
            decode: (slot, bytes) => codec.decode(context, key, slot, bytes),
          },
          { ...options, subkeys },
        );
        const handle = Object.freeze({
          ready: observer.ready,
          refresh: observer.refresh,
          async close() {
            try {
              await observer.close();
            } finally {
              observations.delete(handle);
              recordObservations.delete(handle);
            }
          },
        });
        recordObservations.add(handle);
        observations.add(handle);
        return handle;
      },
      close() {
        return dispose(false);
      },
      deleteLocal({ discardPending = false } = {}) {
        if (discardPending !== true)
          return Promise.reject(Error('Local deletion requires explicit discardPending: true.'));
        if (closeTask && !deleting)
          return Promise.reject(
            Error('Record is closing or closed; reopen before local deletion.'),
          );
        return dispose(true);
      },
    };
    let deleting = false;
    function dispose(remove) {
      if (closeTask) return closeTask;
      closed = true;
      deleting = remove;
      closeTask = collection(async () => {
        await Promise.allSettled([...recordObservations].map((o) => o.close()));
        await Promise.allSettled([...pending]);
        await watches.closeRecord(key);
        if (remove) await node.dht.discardUnpublished(key);
        else await node.dht.close(key);
        handles.delete(bareKey(key));
        writer = null;
      }).catch((e) => {
        closeTask = null;
        throw e;
      });
      return closeTask;
    }
    if (writer) {
      record.exportWriter = () => {
        if (closed || closing) throw Error('Record is closed.');
        return writer;
      };
      record.set = async (subkey, value, opts = {}) => {
        check(subkey);
        if (opts.confirmation !== undefined && opts.confirmation !== 'local')
          return Promise.reject(Error('Network confirmation is not supported.'));
        return op(() =>
          node.dht.recordOperation(
            key,
            async () => {
              const bytes = await codec.encode(context, key, subkey, value);
              return writeBytes(node.dht, key, subkey, bytes, writer, opts);
            },
            { priority: opts.priority },
          ),
        );
      };
      record.publishInitial = (value, opts) => record.set(0, value, opts);
    }
    handles.set(bareKey(key), () => {
      closed = true;
      writer = null;
      closeTask ??= Promise.resolve();
    });
    return Object.freeze(record);
  }

  const client = {
    get state() {
      return stopped ? 'stopped' : closing && node.state !== 'failed' ? 'stopping' : node.state;
    },
    get sdk() {
      return node.sdk;
    },
    get routingContext() {
      return node.ctx;
    },
    getDiagnostics() {
      return {
        ...node.getDiagnostics(),
        state: client.state,
        managed: {
          records: handles.size,
          operations: active.size,
          observations: observations.size,
          watches: watches.snapshot(),
        },
      };
    },
    on: (kind, listener) => {
      if (closing) throw Error('Client is stopping or stopped.');
      return node.on(kind, listener);
    },
    async start({ waitFor = 'ready', signal, progress } = {}) {
      if (closing) throw Error('Client has stopped; create a new client.');
      if (!['attached', 'ready'].includes(waitFor)) throw TypeError('Invalid readiness target.');
      signal?.throwIfAborted();
      starting ??= node
        .ensureCore('managed', namespace, { foreground: true, progress })
        .finally(() => {
          starting = null;
        });
      await cancellable(starting, signal);
      if (closing) throw Error('Client is stopping.');
      if (browserLifecycle && !disposeWake) {
        disposeWake = watchBrowserLifecycle(() => {
          if (closing || node.state !== 'running' || wakeTask) return;
          wakeTask = run(() =>
            Promise.allSettled([
              node.refreshAttachment(),
              watches.reconcile(),
              ...[...observations].map((o) => o.refresh()),
            ]),
          )
            .catch(() => {})
            .finally(() => {
              wakeTask = null;
            });
          return wakeTask;
        });
      }
      if (waitFor === 'ready') await client.ready({ signal, progress });
      return client;
    },
    ready({ signal, progress } = {}) {
      if (closing || node.state !== 'running')
        return Promise.reject(Error('Client is not running.'));
      readyTask ??= node.ready(progress).finally(() => {
        readyTask = null;
      });
      return cancellable(readyTask, signal);
    },
    stop() {
      if (stopped) return Promise.resolve();
      if (stopping) return stopping;
      closing = true;
      disposeWake?.();
      disposeWake = null;
      services.cancelAllocations();
      stopping = (async () => {
        await starting?.catch(() => {});
        await Promise.allSettled([...observations].map((o) => o.close()));
        await Promise.allSettled([...active]);
        offWatch();
        await watches.close();
        await services.close();
        await node.stopCore();
        for (const invalidate of handles.values()) invalidate();
        handles.clear();
        node.events.clear();
        stopped = true;
      })().finally(() => {
        stopping = null;
      });
      return stopping;
    },
    records: {
      create({ subkeys = 1, schema, writer, context } = {}) {
        return collection(async () => {
          const a = node.dht;
          const generated = writer ?? a.generate();
          const members = schema?.members ?? [];
          const ownerSubkeys = count(schema?.ownerSubkeys ?? subkeys, members.length ? 0 : 1);
          count(ownerSubkeys + members.reduce((n, m) => n + count(m.subkeys, 0), 0));
          const wrappers = [];
          try {
            const native = members.length
              ? {
                  SMPL: {
                    oCnt: ownerSubkeys,
                    members: members.map((m) => {
                      const mKey = a.sdk.BareMemberId.parse(a.memberId(m.publicKey));
                      wrappers.push(mKey);
                      return { mKey, mCnt: m.subkeys };
                    }),
                  },
                }
              : { DFLT: { oCnt: ownerSubkeys } };
            const id = await a.keyFor(native, generated);
            if (handles.has(id)) throw Error('Record is already open.');
            return handle(await a.ensure(native, generated), generated, context);
          } finally {
            for (const w of wrappers) w.free();
          }
        });
      },
      open(key, { writer = null, context } = {}) {
        return collection(async () => {
          if (!keyPattern.test(key)) throw TypeError('Invalid record read capability.');
          if (handles.has(bareKey(key))) throw Error('Record is already open; close it first.');
          return handle(await node.dht.open(key, writer), writer, context);
        });
      },
    },
    routes: services.routes,
    messages: services.messages,
  };
  return Object.freeze(client);
}

/** Start a managed client, leaving public routing readiness explicit. */
export async function createNode(options) {
  const client = createClient(options);
  try {
    return await client.start({ waitFor: 'attached' });
  } catch (error) {
    try {
      await client.stop();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Startup and cleanup failed.');
    }
    throw error;
  }
}
