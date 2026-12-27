// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VeilidNode, WatchRegistry, transient, publicError, SDK_VERSION } from '../dist/index.js';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
test('watch registry never overlaps registration and quarantines an unresolved operation after close', async () => {
  let now = 0,
    calls = 0;
  const first = deferred();
  const watches = new WatchRegistry({ clock: () => now });
  const status = watches.register('record', () => {
    calls++;
    return first.promise;
  });
  watches.lose('record');
  assert.equal(
    watches.register('record', () => {
      calls++;
      return true;
    }),
    undefined,
  );
  assert.equal(calls, 1);
  assert.equal(watches.close(), true);
  first.resolve(true);
  await status.task;
  assert.equal(watches.size, 0);
  assert.equal(watches.pending.size, 0);
  assert.equal(
    watches.register('record', () => true),
    undefined,
  );
  const next = new WatchRegistry();
  const entry = next.register('record', () => true);
  await entry.task;
  assert.equal(next.has('record'), true);
});
test('failed registration backs off, then resets after success', async () => {
  let now = 0;
  const watches = new WatchRegistry({ clock: () => now, retryMs: 10, maxRetryMs: 20 });
  await watches.register('record', () => false).task;
  assert.equal(watches.canRegister('record'), false);
  now = 10;
  await watches.register('record', () => Promise.reject(Error('offline'))).task;
  assert.equal(watches.canRegister('record'), false);
  now = 30;
  await watches.register('record', () => true).task;
  watches.lose('record');
  assert.equal(watches.canRegister('record'), true);
});
test('typed SDK errors override misleading message text and capabilities are redacted', () => {
  assert.equal(transient({ kind: 'NoConnection', message: 'unavailable' }), true);
  assert.equal(transient({ kind: 'InvalidArgument', message: 'network timeout' }), false);
  const key = 'VLD0:' + 'A'.repeat(43) + ':' + 'B'.repeat(43);
  assert(!publicError(Error(key)).message.includes(key));
});
test('one node shares startup, checks readiness, coalesces wake and holds lease on failed shutdown', async () => {
  let starts = 0,
    loads = 0,
    stopped = true,
    fail = true,
    released = 0,
    callback,
    reads = 0,
    attachmentRead;
  const client = {
    defaultConfig: () => ({ network: { routingTable: {}, protocol: {} } }),
    versionString: () => SDK_VERSION,
    features: () => [],
    initializeCore: async () => {},
    startupCore: async (cb) => {
      callback = cb;
      starts++;
      stopped = false;
    },
    attach: async () => {},
    getState: async () => {
      reads++;
      return attachmentRead?.promise ?? { attachment: { publicInternetReady: true } };
    },
    isShutdown: () => stopped,
    shutdownCore: async () => {
      if (fail) throw Error('shutdown failed');
      stopped = true;
    },
  };
  const sdk = { veilidClient: client, VeilidRoutingContext: { create: () => ({ free() {} }) } };
  const node = new VeilidNode({
    loadSdk: async () => {
      loads++;
      return sdk;
    },
    acquireLease: async () => () => released++,
  });
  await Promise.all([node.ensureCore('test', 'namespace'), node.ensureCore('test', 'namespace')]);
  assert.equal(starts, 1);
  assert.equal(loads, 1);
  await node.waitReady();
  assert.equal(node.lastAttachment.publicInternetReady, true);
  attachmentRead = deferred();
  const a = node.refreshAttachment(),
    b = node.refreshAttachment();
  assert.equal(a, b);
  attachmentRead.resolve({ attachment: { publicInternetReady: false } });
  await a;
  assert.equal(reads, 2);
  assert.equal(node.lastAttachment.publicInternetReady, false);
  await assert.rejects(node.stopCore(), /shutdown failed/);
  assert.equal(released, 0);
  fail = false;
  await node.stopCore();
  assert.equal(released, 1);
  callback({ kind: 'Attachment', publicInternetReady: true });
  assert.equal(node.lastAttachment, null);
});
