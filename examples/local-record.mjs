// SPDX-License-Identifier: MPL-2.0

/** Exercise the real SDK's local record operations; no remote receipt is claimed. */
export async function localRecord(runtime, codec, progress = () => {}) {
  const { VeilidNode, createSdkLoader, DhtAdapter, browserLease } = runtime;
  const node = new VeilidNode({
    loadSdk: createSdkLoader(),
    loadConfig: async () => ({ programName: 'veilid_runtime_example' }),
    acquireLease: (name, options) => browserLease('veilid-example:' + name, undefined, options),
    adapterFactory: (sdk, ctx) => new DhtAdapter(sdk, ctx, codec),
  });

  try {
    await node.ensureCore('example', 'local_record', { foreground: true, progress });
    const adapter = node.dht;
    const writer = adapter.generate();
    const record = await adapter.ensure({ DFLT: { oCnt: 1 } }, writer);
    try {
      const queued = await adapter.queueOwned(record.key, null, { message: 'Hello Veilid' });
      if (!queued) throw new Error('SDK reported a conflicting value.');
      const read = await adapter.read(record.key, 0, null, false);
      if (read?.value?.message !== 'Hello Veilid') {
        throw new Error('Expected local value was not installed.');
      }
      return { value: read.value, sequence: read.seq, delivery: adapter.delivery.owner?.last };
    } finally {
      // The example never shares its record capability. This is local cleanup,
      // not deletion of copies that may already exist on remote nodes.
      await adapter.discardUnpublished(record.key);
      await adapter.closeAll();
    }
  } finally {
    await node.stopCore();
  }
}
