// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, jsonCodec, SDK_VERSION } from '../dist/index.js';
import { writeBytes } from '../dist/write-result.js';
import { SubscriptionManager } from '../dist/subscriptions.js';
import { copyUpdate, releaseUpdate } from '../dist/events.js';
import { newVeilidAPIError } from '../vendor/veilid_errors.js';

const key = 'VLD0:' + 'A'.repeat(43) + ':' + 'B'.repeat(43);
const writer = 'VLD0:' + 'C'.repeat(43) + ':' + 'D'.repeat(43);
const publicWriter = writer.split(':').slice(0, 2).join(':');
function wrapper(value) {
  return {
    toString: () => value,
    free() {
      this.freed = true;
    },
  };
}
function writerFixture(mode = 'online') {
  let seq,
    data,
    pending = false,
    calls = 0;
  const ctx = {
    async inspectDHTRecord() {
      return { localSeqs: [seq], offlineSubkeys: pending ? [[0, 0]] : [] };
    },
    async getDHTValue() {
      return seq === undefined ? undefined : { seq, data, writer: wrapper(publicWriter) };
    },
    async setDHTValue(_key, _slot, bytes, options) {
      calls++;
      if (mode === 'conflict') return { writer: wrapper(publicWriter) };
      if (mode === 'missing') return undefined;
      seq = options.minSeqnum;
      data = new Uint8Array(bytes);
      pending = mode === 'queued';
    },
    async flushDHTRecord() {
      pending = false;
      return true;
    },
  };
  return {
    ctx,
    typed: wrapper,
    pair: wrapper,
    publicKey: () => publicWriter,
    client: {},
    get calls() {
      return calls;
    },
  };
}
test('managed write distinguishes exact settled, queued, conflict and unconfirmed results', async () => {
  for (const [mode, status] of [
    ['online', 'settled'],
    ['queued', 'queued'],
    ['conflict', 'conflict'],
    ['missing', 'unconfirmed'],
  ]) {
    const a = writerFixture(mode);
    const result = await writeBytes(a, key, 0, new Uint8Array([1]), writer, { allowOffline: true });
    assert.equal(result.status, status);
    assert.equal(result.confirmation, ['settled', 'queued'].includes(status) ? 'local' : 'none');
  }
});
test('exact pending bytes recovered without second set; competing bytes rejected', async () => {
  const a = writerFixture('queued');
  assert.equal(
    (await writeBytes(a, key, 0, new Uint8Array([1]), writer, { allowOffline: true })).status,
    'queued',
  );
  assert.equal((await writeBytes(a, key, 0, new Uint8Array([2]), writer)).status, 'conflict');
  const settled = await writeBytes(a, key, 0, new Uint8Array([1]), writer, { timeoutMs: 10 });
  assert.equal(settled.status, 'settled');
  assert.equal(settled.evidence, 'observed-after-queue');
  assert.equal(a.calls, 1);
});
test('missing evidence fails preflight and network confirmation has no mutation', async () => {
  const a = writerFixture();
  await assert.rejects(
    writeBytes(a, key, 0, new Uint8Array([1]), writer, { confirmation: 'network' }),
    /not supported/,
  );
  a.ctx.inspectDHTRecord = async () => ({ localSeqs: [0] });
  assert.equal((await writeBytes(a, key, 0, new Uint8Array([1]), writer)).status, 'failed');
  assert.equal(a.calls, 0);
});
test('subscriptions union ranges and release only their own listeners', async () => {
  const registrations = [],
    received = [];
  let cancels = 0;
  const manager = new SubscriptionManager(
    async (_, ranges) => {
      registrations.push(ranges);
      return true;
    },
    async () => {
      cancels++;
    },
  );
  const a = await manager.subscribe(key, [[0, 1]], (event) => received.push(['a', event]));
  const b = await manager.subscribe(key, [[1, 2]], (event) => received.push(['b', event]));
  assert.deepEqual(registrations.at(-1), [[0, 2]]);
  manager.update({
    key,
    count: 5,
    subkeys: [[0, 2]],
    value: { data: new Uint8Array([1]), seq: 0, writer: publicWriter },
  });
  assert.equal(received[0][1].value.data[0], 1);
  assert.equal(received[1][1].value, undefined);
  await a.close();
  assert.deepEqual(registrations.at(-1), [[1, 2]]);
  await b.close();
  assert.equal(cancels, 1);
  await manager.close();
});
test('subscription retries rejected local watch intent and cancels timer on close', async () => {
  let attempts = 0;
  const manager = new SubscriptionManager(
    async () => ++attempts > 1,
    async () => {},
    { retryMs: 5, maxRetryMs: 5 },
  );
  const sub = await manager.subscribe(key, [[0, 0]], () => {});
  assert.equal(sub.requested, false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(attempts, 2);
  await manager.close();
});
test('event copies bytes and releases native wrappers even without listeners', () => {
  const native = {
    kind: 'ValueChange',
    key: wrapper(key),
    subkeys: [[0, 0]],
    count: 1,
    value: { seq: 0, data: new Uint8Array([4]), writer: wrapper(publicWriter) },
  };
  const copy = copyUpdate(native);
  releaseUpdate(native);
  native.value.data[0] = 1;
  assert.equal(copy.value.data[0], 4);
  assert.equal(native.key.freed, true);
  assert.equal(native.value.writer.freed, true);
});
function coreFixture() {
  let stopped = true,
    cb,
    shutdowns = 0;
  const ctx = {
    free() {},
    async appMessage() {},
    async appCall(_target, bytes) {
      return bytes;
    },
  };
  const client = {
    defaultConfig: () => ({ network: { routingTable: {}, protocol: {} } }),
    versionString: () => SDK_VERSION,
    features: () => [],
    initializeCore: async () => {},
    startupCore: async (callback) => {
      cb = callback;
      stopped = false;
    },
    attach: async () => {},
    isShutdown: () => stopped,
    shutdownCore: async () => {
      shutdowns++;
      stopped = true;
    },
    getState: async () => ({ attachment: { publicInternetReady: true } }),
    newPrivateRoute: async () => ({ routeId: wrapper('local'), blob: new Uint8Array([1]) }),
    importRemotePrivateRoute: () => wrapper('remote'),
    releasePrivateRoute() {},
    appCallReply: async () => {},
  };
  return {
    sdk: {
      veilidClient: client,
      VeilidRoutingContext: { create: () => ctx },
      RouteId: { parse: wrapper },
    },
    emit: (event) => cb(event),
    get shutdowns() {
      return shutdowns;
    },
  };
}
test('managed lifecycle prevents concurrent native owners and keeps other node alive', async () => {
  const f = coreFixture(),
    opts = { loadSdk: async () => f.sdk, lease: 'none' };
  const a = createClient(opts),
    b = createClient(opts);
  await a.start();
  await assert.rejects(b.start(), /owns this SDK/);
  await b.stop();
  assert.equal(f.shutdowns, 0);
  await a.stop();
  assert.equal(f.shutdowns, 1);
  await assert.rejects(a.start(), /stopped/);
});
test('stop racing startup shuts down once, and stale events free wrappers', async () => {
  const f = coreFixture();
  let resolve;
  const a = createClient({ loadSdk: () => new Promise((r) => (resolve = r)), lease: 'none' });
  const start = a.start({ waitFor: 'attached' });
  await new Promise((r) => setImmediate(r));
  const stop = a.stop();
  resolve(f.sdk);
  await assert.rejects(start, /stopping/);
  await stop;
  const event = {
    kind: 'ValueChange',
    key: wrapper(key),
    value: { writer: wrapper(publicWriter) },
  };
  f.emit(event);
  assert.equal(event.key.freed, true);
  assert.equal(event.value.writer.freed, true);
  assert.equal(f.shutdowns, 1);
});
test('managed routes enforce remote ownership, copy messages, invalidate dead routes and allow one reply', async () => {
  const f = coreFixture(),
    a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  const local = await a.routes.create(),
    remote = await a.routes.import(local.exportBlob());
  assert.deepEqual(await a.messages.call(remote, new Uint8Array([9])), new Uint8Array([9]));
  await assert.rejects(a.messages.send(local, new Uint8Array([9])), /remote route/);
  let reply;
  a.messages.onCall((_event, send) => {
    reply = send;
  });
  f.emit({ kind: 'AppCall', callId: '1', message: new Uint8Array([1]) });
  await reply(new Uint8Array([2]));
  await assert.rejects(reply(new Uint8Array([3])), /already attempted/);
  f.emit({ kind: 'RouteChange', deadRoutes: [], deadRemoteRoutes: [wrapper('remote')] });
  assert.equal(remote.valid, false);
  await a.stop();
  assert.equal(local.valid, false);
});
test('JSON codec rejects undefined and preserves synthetic values', async () => {
  const codec = jsonCodec();
  await assert.rejects(codec.encode(null, key, 0, undefined));
  assert.deepEqual(await codec.decode(null, key, 0, await codec.encode(null, key, 0, { x: 1 })), {
    x: 1,
  });
});
test('a raw running native core is not shut down by rejected managed startup', async () => {
  const f = coreFixture();
  await f.sdk.veilidClient.startupCore(() => {});
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await assert.rejects(a.start(), /already running/);
  await a.stop();
  assert.equal(f.shutdowns, 0);
  assert.equal(f.sdk.veilidClient.isShutdown(), false);
  await f.sdk.veilidClient.shutdownCore();
});
test('partially completed startup is cleaned up before another owner may start', async () => {
  const f = coreFixture();
  const start = f.sdk.veilidClient.startupCore;
  f.sdk.veilidClient.startupCore = async (cb) => {
    await start(cb);
    throw Error('partial startup');
  };
  const opts = { loadSdk: async () => f.sdk, lease: 'none' };
  const a = createClient(opts);
  await assert.rejects(a.start(), /partial startup/);
  assert.equal(f.shutdowns, 1);
  f.sdk.veilidClient.startupCore = start;
  const b = createClient(opts);
  await b.start();
  await b.stop();
  assert.equal(f.shutdowns, 2);
});

const noDelay = { initialDelayMs: 0, maxDelayMs: 0 };
function sdkError(kind) {
  // Exercise the real vendored SDK error class and kind field.
  return newVeilidAPIError({ kind }, 'allocated route failed to test');
}
test('private-route allocation retries TryAgain and frees the successful native wrapper', async () => {
  const f = coreFixture();
  let attempts = 0;
  const routeId = wrapper('local');
  f.sdk.veilidClient.newPrivateRoute = async () => {
    if (++attempts < 3) throw sdkError('TryAgain');
    return { routeId, blob: Uint8Array.of(7) };
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  try {
    const route = await a.routes.create(undefined, noDelay);
    assert.equal(attempts, 3);
    assert.equal(routeId.freed, true);
    assert.deepEqual(route.exportBlob(), Uint8Array.of(7));
  } finally {
    await a.stop();
  }
});
test('private-route retry exhaustion preserves the last SDK error and caps attempts at five by default', async () => {
  const f = coreFixture();
  let attempts = 0,
    last;
  f.sdk.veilidClient.newPrivateRoute = async () => {
    attempts++;
    last = sdkError('TryAgain');
    throw last;
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  try {
    await assert.rejects(a.routes.create(undefined, noDelay), (e) => e === last);
    assert.equal(attempts, 5);
    await assert.rejects(
      a.routes.create(undefined, { maxAttempts: 1, ...noDelay }),
      (e) => e === last,
    );
    assert.equal(attempts, 6);
  } finally {
    await a.stop();
  }
});
test('private-route allocation does not retry permanent or message-only errors and validates options', async () => {
  const f = coreFixture();
  let attempts = 0,
    failure = sdkError('InvalidArgument');
  f.sdk.veilidClient.newPrivateRoute = async () => {
    attempts++;
    throw failure;
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  try {
    await assert.rejects(a.routes.create(undefined, noDelay), (e) => e === failure);
    failure = Error('TryAgain: allocated route failed to test');
    await assert.rejects(a.routes.create(undefined, noDelay), (e) => e === failure);
    assert.equal(attempts, 2);
    for (const options of [
      { maxAttempts: 0 },
      { maxAttempts: 11 },
      { initialDelayMs: -1 },
      { maxDelayMs: 60001 },
      { maxAttempts: 1.5 },
    ])
      await assert.rejects(a.routes.create(undefined, options), RangeError);
    assert.equal(attempts, 2);
  } finally {
    await a.stop();
  }
});
test('custom private-route allocation retries with the original spec', async () => {
  const f = coreFixture(),
    specs = [];
  const spec = { hopCount: 2 };
  f.sdk.veilidClient.newCustomPrivateRoute = async (s) => {
    specs.push(s);
    if (specs.length === 1) throw sdkError('TryAgain');
    return { routeId: wrapper('custom'), blob: Uint8Array.of(8) };
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  try {
    assert.equal((await a.routes.create(spec, noDelay)).id, 'custom');
    assert.deepEqual(specs, [spec, spec]);
  } finally {
    await a.stop();
  }
});
test(
  'stop interrupts private-route retry backoff without another native attempt',
  { timeout: 3000 },
  async () => {
    const f = coreFixture();
    let attempts = 0;
    f.sdk.veilidClient.newPrivateRoute = async () => {
      attempts++;
      throw sdkError('TryAgain');
    };
    const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
    await a.start();
    const allocating = a.routes.create(undefined, { initialDelayMs: 60000, maxDelayMs: 60000 });
    const rejected = assert.rejects(allocating, /allocation cancelled/);
    // Let the first rejection schedule the long timer before initiating stop.
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(attempts, 1);
    await a.stop();
    await rejected;
    assert.equal(attempts, 1);
    assert.equal(f.shutdowns, 1);
  },
);
test(
  'stop waits for an in-flight allocation and releases a late successful route before shutdown',
  { timeout: 3000 },
  async () => {
    const f = coreFixture(),
      order = [];
    let resolve;
    const routeId = wrapper('late');
    f.sdk.veilidClient.newPrivateRoute = () =>
      new Promise((r) => {
        resolve = r;
      });
    f.sdk.veilidClient.releasePrivateRoute = (id) => order.push('release:' + id);
    const shutdown = f.sdk.veilidClient.shutdownCore;
    f.sdk.veilidClient.shutdownCore = async () => {
      order.push('shutdown');
      await shutdown();
    };
    const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
    await a.start();
    const allocating = a.routes.create(undefined, noDelay);
    const rejected = assert.rejects(allocating, /allocation cancelled/);
    await new Promise((r) => setImmediate(r));
    const stopping = a.stop();
    assert.equal(f.shutdowns, 0);
    resolve({ routeId, blob: Uint8Array.of(8) });
    await stopping;
    await rejected;
    assert.equal(routeId.freed, true);
    assert.deepEqual(order, ['release:late', 'shutdown']);
  },
);
test('stop during a native TryAgain rejection prevents any retry', { timeout: 3000 }, async () => {
  const f = coreFixture();
  let reject,
    attempts = 0;
  f.sdk.veilidClient.newPrivateRoute = () => {
    attempts++;
    return new Promise((_r, j) => {
      reject = j;
    });
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  const allocating = a.routes.create(undefined, noDelay);
  const rejected = assert.rejects(allocating, /allocation cancelled/);
  await new Promise((r) => setImmediate(r));
  const stopping = a.stop();
  reject(sdkError('TryAgain'));
  await stopping;
  await rejected;
  assert.equal(attempts, 1);
  assert.equal(f.shutdowns, 1);
});
test('route retry policy does not retransmit application messages or calls', async () => {
  const f = coreFixture();
  let sendAttempts = 0,
    callAttempts = 0,
    replyAttempts = 0;
  const ctx = f.sdk.VeilidRoutingContext.create();
  ctx.appMessage = async () => {
    sendAttempts++;
    throw sdkError('TryAgain');
  };
  ctx.appCall = async () => {
    callAttempts++;
    throw sdkError('TryAgain');
  };
  f.sdk.veilidClient.appCallReply = async () => {
    replyAttempts++;
    throw sdkError('TryAgain');
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  try {
    const route = await a.routes.import(Uint8Array.of(1));
    await assert.rejects(a.messages.send(route, Uint8Array.of(1)), { kind: 'TryAgain' });
    await assert.rejects(a.messages.call(route, Uint8Array.of(2)), { kind: 'TryAgain' });
    let reply;
    a.messages.onCall((_event, send) => {
      reply = send;
    });
    f.emit({ kind: 'AppCall', callId: '1', message: Uint8Array.of(3) });
    await assert.rejects(reply(Uint8Array.of(4)), { kind: 'TryAgain' });
    await assert.rejects(reply(Uint8Array.of(4)), /already attempted/);
    assert.deepEqual([sendAttempts, callAttempts, replyAttempts], [1, 1, 1]);
  } finally {
    await a.stop();
  }
});
test('private-route allocation uses exponential backoff and caps delays', async (t) => {
  const f = coreFixture();
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let attempts = 0;
  f.sdk.veilidClient.newPrivateRoute = async () => {
    attempts++;
    throw sdkError('TryAgain');
  };
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  try {
    for (const [options, delays] of [
      [{}, [1000, 2000, 4000, 8000]],
      [{ initialDelayMs: 100, maxDelayMs: 150 }, [100, 150, 150, 150]],
    ]) {
      attempts = 0;
      const rejected = assert.rejects(a.routes.create(undefined, options), { kind: 'TryAgain' });
      await turn();
      assert.equal(attempts, 1);
      for (const [i, delay] of delays.entries()) {
        t.mock.timers.tick(delay - 1);
        await turn();
        assert.equal(attempts, i + 1);
        t.mock.timers.tick(1);
        await turn();
        assert.equal(attempts, i + 2);
      }
      await rejected;
    }
  } finally {
    await a.stop();
  }
});
test('stop before the first private-route attempt prevents all native allocation', async () => {
  const f = coreFixture();
  let attempts = 0;
  f.sdk.veilidClient.newPrivateRoute = async () => {
    attempts++;
    return { routeId: wrapper('local'), blob: Uint8Array.of(1) };
  };
  const a = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await a.start();
  const allocating = a.routes.create();
  const rejected = assert.rejects(allocating, /allocation cancelled/);
  await a.stop();
  await rejected;
  assert.equal(attempts, 0);
  assert.equal(f.shutdowns, 1);
});

test(
  'managed observers share native reads, preserve independent decoding and stop with record',
  { timeout: 3000 },
  async () => {
    const f = coreFixture(),
      ctx = f.sdk.VeilidRoutingContext.create();
    f.sdk.RecordKey = { parse: wrapper };
    ctx.openDHTRecord = async () => ({
      key: wrapper(key),
      owner: wrapper(publicWriter),
      schema: { DFLT: { oCnt: 1 } },
    });
    let release,
      reads = 0,
      cancels = 0,
      closes = 0;
    ctx.getDHTValue = async () => {
      reads++;
      await new Promise((r) => (release = r));
      return {
        seq: 1,
        writer: wrapper(publicWriter),
        data: new TextEncoder().encode('{"revision":1}'),
      };
    };
    ctx.watchDhtValues = async () => true;
    ctx.cancelDHTWatch = async () => {
      cancels++;
    };
    ctx.closeDHTRecord = async () => {
      closes++;
    };
    const client = createClient({ loadSdk: async () => f.sdk, lease: 'none', codec: jsonCodec() });
    await client.start({ waitFor: 'attached' });
    try {
      const record = await client.records.open(key),
        first = [],
        second = [];
      const one = record.observe({
        recovery: false,
        onChange: (u) => {
          first.push(u.value);
          u.value.revision = 99;
        },
      });
      const two = record.observe({ recovery: false, onChange: (u) => second.push(u.value) });
      // One local read and one forced read for the two observers, not four.
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 100 && !release; j++) await new Promise((r) => setTimeout(r, 2));
        assert.equal(typeof release, 'function');
        const go = release;
        release = null;
        go();
      }
      await Promise.all([one.ready, two.ready]);
      assert.equal(reads, 2);
      assert.equal(first.length, 1);
      assert.deepEqual(second, [{ revision: 1 }]);
      assert.equal(client.getDiagnostics().managed.observations, 2);
      await record.close();
      assert.equal(closes, 1);
      assert(cancels >= 1);
      assert.deepEqual(client.getDiagnostics().managed, {
        records: 0,
        operations: 0,
        observations: 0,
        watches: { records: 0, listeners: 0 },
      });
    } finally {
      await client.stop();
    }
  },
);

test('managed browser wake refreshes attachment once per in-flight wake, removes listeners on stop', async () => {
  const f = coreFixture();
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const win = new EventTarget(),
    doc = new EventTarget();
  doc.visibilityState = 'visible';
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  let calls = 0,
    release;
  f.sdk.veilidClient.getState = async () => {
    calls++;
    await new Promise((r) => (release = r));
    return { attachment: { publicInternetReady: true, livePeerCount: 1 } };
  };
  const client = createClient({
    loadSdk: async () => f.sdk,
    lease: 'none',
    browserLifecycle: true,
  });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await client.start({ waitFor: 'attached' });
    win.dispatchEvent(new Event('online'));
    win.dispatchEvent(new Event('pageshow'));
    for (let i = 0; i < 50 && !release; i++) await pause(5);
    assert.equal(calls, 1);
    win.dispatchEvent(new Event('online'));
    await pause(70);
    assert.equal(calls, 1);
    const stop = client.stop();
    let stopped = false;
    void stop.then(() => (stopped = true));
    await pause(5);
    assert.equal(stopped, false);
    release();
    await stop;
    assert.equal(client.state, 'stopped');
    win.dispatchEvent(new Event('online'));
    await pause(70);
    assert.equal(calls, 1);
  } finally {
    release?.();
    await client.stop();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
  }
});

test('managed member credentials are generated locally, native objects freed and lifecycle respected', async () => {
  const f = coreFixture();
  const pub = wrapper(publicWriter);
  const generated = wrapper(writer);
  const pair = { ...wrapper(writer), key: pub };
  const crypto = { ...wrapper('crypto'), generateKeyPair: () => generated };
  f.sdk.veilidClient.getCrypto = () => crypto;
  f.sdk.KeyPair = {
    parse: (value) => {
      assert.equal(value, writer);
      return pair;
    },
  };
  const client = createClient({ loadSdk: async () => f.sdk, lease: 'none' });
  await assert.rejects(client.records.createMember(), /not running/);
  await client.start({ waitFor: 'attached' });
  try {
    assert.deepEqual(await client.records.createMember(), { writer, publicKey: publicWriter });
    for (const item of [pub, generated, pair, crypto]) assert.equal(item.freed, true);
    assert.equal(client.getDiagnostics().managed.records, 0);
    let reads = 0;
    f.sdk.veilidClient.getState = async () => {
      reads++;
      return { attachment: { state: 'AttachedFair', livePeerCount: '12', reliablePeerCount: '0' } };
    };
    await Promise.all([client.refreshAttachment(), client.refreshAttachment()]);
    assert.equal(reads, 1);
    assert.equal(client.getDiagnostics().livePeerCount, 12);
    assert.equal(client.getDiagnostics().reliablePeerCount, 0);
    assert.equal(client.getDiagnostics().attachmentState, 'AttachedFair');
  } finally {
    await client.stop();
  }
  await assert.rejects(client.records.createMember(), /not running/);
  await assert.rejects(client.refreshAttachment(), /not running/);
});
