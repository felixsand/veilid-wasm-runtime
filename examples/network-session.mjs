// SPDX-License-Identifier: MPL-2.0

const MAX_WATCH_COUNT = 0xffffffff;
const payload = (revision) => ({ message: 'Hello Veilid network', revision });

/** One browser core, one disposable record, and one role for the demo. */
export function createNetworkSession(runtime, codec, role, { progress, onNotice } = {}) {
  if (!['publisher', 'reader'].includes(role)) throw new Error('Choose a valid peer role.');

  let recordKey = null;
  let writer = null;
  let revision = -1;
  let ready = false;
  let stopping = false;
  let stopped = false;
  let busy = false;
  let watchRequested = false;

  // Copy native event fields synchronously. The base handler owns disposal
  // of key and writer wrappers; never retain or free them a second time.
  class NetworkNode extends runtime.VeilidNode {
    onUpdate(event) {
      let notice;
      try {
        if (
          event.kind === 'ValueChange' &&
          role === 'reader' &&
          watchRequested &&
          !stopping &&
          event.key.toString() === recordKey
        ) {
          const ranges = event.subkeys.map(([first, last]) => [first, last]);
          if (event.count === 0 || ranges.length === 0) {
            watchRequested = false;
            notice = { kind: 'watch-ended', count: event.count };
          } else if (ranges.some(([first, last]) => first <= 0 && last >= 0)) {
            // MAX means the SDK did not associate this change with a watch.
            // A change can also be a hint, not a committed local value.
            notice = {
              kind: event.count === MAX_WATCH_COUNT ? 'unsolicited-change' : 'watch-change',
              count: event.count,
              sequence: event.value?.seq ?? null,
              bytes: event.value ? new Uint8Array(event.value.data) : null,
            };
          }
        }
      } catch {
        // Malformed or unexpected event fields must not escape the callback.
      } finally {
        super.onUpdate(event);
      }
      if (notice) {
        try {
          onNotice?.(notice);
        } catch {
          // A presentation callback must not escape into the native SDK.
        }
      }
    }
  }

  const namespace = 'network_example_' + role;
  const node = new NetworkNode({
    loadSdk: runtime.createSdkLoader(),
    loadConfig: async () => ({ programName: 'veilid_runtime_network_example' }),
    acquireLease: (name, options) =>
      runtime.browserLease('veilid-demo:' + name, undefined, options),
    adapterFactory: (sdk, ctx) => new runtime.DhtAdapter(sdk, ctx, codec),
    attachTimeout: 120000,
  });

  // Prevent competing writes, reads, registration or shutdown in one peer.
  async function exclusive(operation) {
    if (busy) throw new Error('Wait for the current operation to finish.');
    if (stopped) throw new Error('This peer was stopped. Reload or choose a new session.');
    busy = true;
    try {
      return await operation();
    } finally {
      busy = false;
    }
  }

  function adapterFor(expectedRole) {
    if (!ready || !node.dht) throw new Error('Connect and wait for routing readiness first.');
    if (role !== expectedRole) throw new Error('This operation belongs to the other peer.');
    return node.dht;
  }

  return {
    async connect() {
      return exclusive(async () => {
        await node.init(role, namespace, progress);
        ready = true;
      });
    },

    async publish() {
      return exclusive(async () => {
        const adapter = adapterFor('publisher');
        if (revision >= 0)
          throw new Error('Initial value already published; use Publish next value.');
        // Retain the same writer, record and logical value if publication fails.
        writer ??= adapter.generate();
        if (!recordKey) recordKey = (await adapter.ensure({ DFLT: { oCnt: 1 } }, writer)).key;
        const outcome = await adapter.publishCandidate(recordKey, null, payload(0));
        revision = 0;
        // Transfer only the read capability; never expose the writer keypair.
        return { recordKey, revision, outcome };
      });
    },

    async update() {
      return exclusive(async () => {
        const adapter = adapterFor('publisher');
        if (revision < 0) throw new Error('Publish the initial record first.');
        const next = revision + 1;
        await adapter.write(recordKey, 0, null, payload(next));
        revision = next;
        return { revision };
      });
    },

    async read(key) {
      return exclusive(async () => {
        const adapter = adapterFor('reader');
        if (!runtime.keyPattern.test(key))
          throw new Error('Paste a complete VLD0 record capability.');
        if (recordKey && key !== recordKey)
          throw new Error('Stop this peer before opening another record.');
        if (!recordKey) {
          await adapter.open(key); // No writer: read-only.
          recordKey = key;
        }
        // Force retrieval rather than relying solely on the SDK-local cache.
        return adapter.read(recordKey, 0, null, true);
      });
    },

    async watch() {
      return exclusive(async () => {
        const adapter = adapterFor('reader');
        if (!recordKey) throw new Error('Open the record before watching.');
        watchRequested = true;
        try {
          // This records desired watch state. Remote reconciliation is asynchronous.
          const accepted = await adapter.watch(recordKey, 0, 0);
          watchRequested = watchRequested && accepted;
          return watchRequested;
        } catch (error) {
          watchRequested = false;
          throw error;
        }
      });
    },

    async stop() {
      return exclusive(async () => {
        stopping = true;
        watchRequested = false;
        let closeWarning = false;
        try {
          // Closing records releases local watch/refresh ownership; no remote deletion.
          await node.dht?.closeAll();
        } catch {
          closeWarning = true;
        } finally {
          try {
            await node.stopCore();
            ready = false;
            stopped = true;
            writer = null;
            recordKey = null;
          } finally {
            stopping = false;
          }
        }
        return { closeWarning };
      });
    },
  };
}
