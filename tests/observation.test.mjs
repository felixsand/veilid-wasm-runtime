// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OperationScheduler,
  observeRecord,
  watchBrowserLifecycle,
  VeilidNode,
  DhtAdapter,
  binaryCodec,
} from '../dist/index.js';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const entry = (seq, writer = 'owner') => ({ seq, writer, value: seq });
const watch = (seq, writer = 'owner', slot = 0) => ({
  kind: 'valueChange',
  subkeys: [[slot, slot]],
  valueSubkey: slot,
  value: { seq, writer, data: new Uint8Array([seq]) },
});

test('scheduler preserves default parallel records and FIFO per record', async () => {
  const s = new OperationScheduler(),
    gate = deferred(),
    order = [];
  const one = s.schedule('a', async () => {
    order.push('a1');
    await gate.promise;
  });
  const two = s.schedule('a', () => order.push('a2'), { priority: 'foreground' });
  const other = s.schedule('b', () => order.push('b'));
  await other;
  assert.deepEqual(order, ['a1', 'b']);
  gate.resolve();
  await Promise.all([one, two]);
  await s.drain();
  assert.deepEqual(order, ['a1', 'b', 'a2']);
  assert.deepEqual(s.snapshot(), { queued: 0, active: 0, completed: 3, failed: 0, peak: 2 });
});
test('bounded scheduler prefers eligible foreground but serves oldest after burst', async () => {
  const s = new OperationScheduler({ maxConcurrent: 1, foregroundBurst: 2 }),
    gate = deferred(),
    order = [];
  const hold = s.schedule('hold', () => gate.promise);
  const old = s.schedule('old', () => order.push('old'), { priority: 'background' });
  const a = s.schedule('a', () => order.push('a'), { priority: 'foreground' });
  const b = s.schedule('b', () => order.push('b'), { priority: 'foreground' });
  const c = s.schedule('c', () => order.push('c'), { priority: 'foreground' });
  gate.resolve();
  await Promise.all([hold, old, a, b, c]);
  await s.drain();
  assert.deepEqual(order, ['a', 'b', 'old', 'c']);
  assert.equal(s.snapshot().peak, 1);
});
test('opt-in local lane overlaps network read only; never jumps a queued mutation', async () => {
  const s = new OperationScheduler({ parallelLocalReads: true }),
    net = deferred(),
    local = deferred(),
    order = [];
  const network = s.schedule(
    'a',
    async () => {
      order.push('network');
      await net.promise;
    },
    { kind: 'network' },
  );
  const cache = s.schedule(
    'a',
    async () => {
      order.push('local');
      await local.promise;
    },
    { kind: 'local' },
  );
  const write = s.schedule('a', () => order.push('write'));
  const later = s.schedule('a', () => order.push('later'), { kind: 'local' });
  await tick();
  assert.deepEqual(order, ['network', 'local']);
  net.resolve();
  await network;
  await tick();
  assert.deepEqual(order, ['network', 'local']);
  local.resolve();
  await Promise.all([cache, write, later]);
  await s.drain();
  assert.deepEqual(order, ['network', 'local', 'write', 'later']);
});
test('invalid and rejected scheduler jobs do not poison the queue; diagnostics disclose no keys', async () => {
  assert.throws(() => new OperationScheduler({ maxConcurrent: 0 }));
  const s = new OperationScheduler({ maxConcurrent: 1 });
  await assert.rejects(
    s.schedule('SECRET', () => {}, { priority: 'oops' }),
    /Invalid/,
  );
  await assert.rejects(
    s.schedule('SECRET', () => {
      throw Error('SECRET');
    }),
  );
  assert.equal(await s.schedule('SECRET', () => 7), 7);
  await s.drain();
  assert.equal(s.snapshot().failed, 1);
  assert(!JSON.stringify(s.snapshot()).includes('SECRET'));
});
test('adapter normalizes bare record keys and drains accepted reads before closing', async () => {
  const bare = 'VLD0:' + 'A'.repeat(43),
    key = bare + ':' + 'B'.repeat(43),
    gate = deferred(),
    order = [];
  const a = new DhtAdapter(
    { veilidClient: {} },
    {},
    { ...binaryCodec(), scheduler: { parallelLocalReads: true } },
  );
  const read = a.recordOperation(
    key,
    async () => {
      order.push('read');
      await gate.promise;
    },
    { kind: 'network' },
  );
  const local = a.recordOperation(bare, () => order.push('cache'), { kind: 'local' });
  await local;
  const close = a.closeAll();
  await assert.rejects(
    a.recordOperation(key, () => {}),
    /closing/,
  );
  await tick();
  assert.deepEqual(order, ['read', 'cache']);
  gate.resolve();
  await read;
  await close;
  await a.recordOperation(key, () => order.push('reused'));
  await a.retire();
  await assert.rejects(
    a.recordOperation(key, () => {}),
    /retired/,
  );
});
test('observer prefers newer accepted watch over stalled older read, deduplicates per subkey', async () => {
  const held = deferred(),
    received = [],
    events = [];
  let listener,
    closed = 0;
  const observer = observeRecord(
    {
      get: async (_slot, { force }) => (force ? held.promise : entry(0)),
      subscribe: async (ranges, fn) => {
        events.push(ranges);
        listener = fn;
        return { requested: true, close: async () => closed++ };
      },
      decode: async (_, bytes) => bytes[0],
    },
    {
      subkeys: [
        [0, 0],
        [1, 1],
      ],
      batchSize: 1,
      recovery: false,
      accept: (update) => update.writer === 'owner',
      onChange: (update) => received.push(update),
    },
  );
  await tick();
  assert.deepEqual(
    received.map((x) => x.sequence),
    [0],
  );
  listener(watch(3, 'wrong'));
  listener(watch(2));
  listener(watch(2));
  listener(watch(1, 'owner', 1));
  await tick();
  assert.deepEqual(
    received.map((x) => [x.subkey, x.sequence]),
    [
      [0, 0],
      [0, 2],
      [1, 1],
    ],
  );
  held.resolve(entry(1));
  await observer.ready;
  await observer.close();
  assert.equal(closed, 1);
  listener(watch(4));
  await tick();
  assert.equal(received.length, 3);
  assert.deepEqual(events, [[[0, 1]]]);
});
test('observer rejects invalid decoded pushes without advancing sequence; races async accept', async () => {
  let listener;
  const gate = deferred(),
    received = [],
    errors = [];
  const o = observeRecord(
    {
      get: async () => null,
      subscribe: async (_, fn) => {
        listener = fn;
        return { requested: true, close: async () => {} };
      },
      decode: async (_, data) => {
        if (data[0] === 9) throw Error('bad');
        return data[0];
      },
    },
    {
      recovery: false,
      onChange: (u) => received.push(u.sequence),
      onError: (e) => errors.push(e.message),
      accept: async (u) => {
        if (u.sequence === 2) await gate.promise;
        return true;
      },
    },
  );
  await o.ready;
  await tick();
  listener(watch(9));
  listener(watch(2));
  listener(watch(3));
  await tick();
  gate.resolve();
  await tick();
  listener(watch(4));
  await tick();
  await o.close();
  assert.deepEqual(received, [3, 4]);
  assert.deepEqual(errors, ['bad']);
});
test('bounded recovery coalesces forced passes, handles broad hints, and close drains registration', async () => {
  const calls = [],
    gate = deferred(),
    reg = deferred();
  let listener,
    closed = 0;
  const o = observeRecord(
    {
      async get(slot, { force }) {
        calls.push([slot, force]);
        if (force && calls.filter((c) => c[1]).length === 1) await gate.promise;
        return null;
      },
      subscribe: async (_, fn) => {
        listener = fn;
        await reg.promise;
        return { requested: true, close: async () => closed++ };
      },
    },
    {
      subkeys: [[0, 9]],
      batchSize: 2,
      localIntervalMs: 10000,
      networkIntervalMs: 10000,
      onChange: () => {},
    },
  );
  await tick();
  const refresh = o.refresh();
  assert.equal(refresh, o.ready);
  listener({ kind: 'valueChange', subkeys: [[0, 9]] });
  gate.resolve();
  await refresh;
  assert.equal(calls.filter((c) => c[1]).length, 2);
  await o.refresh();
  assert.equal(calls.filter((c) => c[1]).length, 4);
  const shutdown = o.close();
  let done = false;
  void shutdown.then(() => (done = true));
  await tick();
  assert.equal(done, false);
  reg.resolve();
  await shutdown;
  assert.equal(closed, 1);
  await o.refresh();
  assert.equal(calls.filter((c) => c[1]).length, 4);
});
test('observer periodic recovery can discover a missed watch and stops timers', async () => {
  let current = 0;
  const received = [],
    seen = deferred();
  const o = observeRecord(
    {
      get: async () => entry(current),
      subscribe: async () => ({ requested: false, close: async () => {} }),
    },
    {
      localIntervalMs: 5,
      networkIntervalMs: 10000,
      onChange: (u) => {
        received.push(u.sequence);
        if (u.sequence === 1) seen.resolve();
      },
    },
  );
  try {
    await o.ready;
    current = 1;
    await Promise.race([
      seen.promise,
      new Promise((_, reject) => setTimeout(() => reject(Error('recovery timed out')), 500)),
    ]);
  } finally {
    await o.close();
  }
  assert.deepEqual(received, [0, 1]);
});
test('browser wake hints coalesce, ignore hidden tab, and remove listeners on cleanup', async () => {
  const win = new EventTarget(),
    doc = new EventTarget(),
    received = [],
    woke = deferred();
  doc.visibilityState = 'hidden';
  const off = watchBrowserLifecycle(
    (event) => {
      received.push(event.reasons);
      woke.resolve();
    },
    { window: win, document: doc, debounceMs: 0 },
  );
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('online'));
  win.dispatchEvent(new Event('pageshow'));
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  await woke.promise;
  assert.deepEqual(received, [['online', 'pageshow', 'visible']]);
  win.dispatchEvent(new Event('online'));
  off();
  off();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(received.length, 1);
});
test('node diagnostics are snapshots with allowlisted timing labels, not arbitrary identifiers', () => {
  const n = new VeilidNode();
  n.recordTiming('core startup', 10);
  n.recordTiming('SECRET', 1);
  n.lastAttachment = { publicInternetReady: true, livePeerCount: 2 };
  n.sid = 'SECRET';
  n.lastFailure = 'SECRET';
  const d = n.getDiagnostics();
  assert.equal(d.publicInternetReady, true);
  assert.equal(d.livePeerCount, 2);
  assert.deepEqual(d.timings['core startup'], { count: 1, lastMs: 10, maxMs: 10, meanMs: 10 });
  assert(!JSON.stringify(d).includes('SECRET'));
  d.timings['core startup'].count = 99;
  assert.equal(n.getDiagnostics().timings['core startup'].count, 1);
});

test('peer diagnostics normalize decimal strings, preserve zero and reject unknown counts', () => {
  const node = new VeilidNode();
  assert.equal(node.getDiagnostics().livePeerCount, null);
  assert.equal(node.getDiagnostics().attachmentState, null);
  for (const [value, expected] of [
    ['0', 0],
    ['42', 42],
    [0, 0],
    [42, 42],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ['9007199254740992', null],
    [-1, null],
    [2.5, null],
    [NaN, null],
    [Infinity, null],
    ['-1', null],
    ['1e2', null],
    ['1.5', null],
    [' 0 ', null],
    ['', null],
    [null, null],
    [undefined, null],
  ]) {
    node.lastAttachment = { state: 'AttachedGood', livePeerCount: value, reliablePeerCount: value };
    const diagnostics = node.getDiagnostics();
    assert.equal(diagnostics.livePeerCount, expected);
    assert.equal(diagnostics.reliablePeerCount, expected);
    assert.equal(diagnostics.attachmentState, 'AttachedGood');
  }
  node.lastAttachment = { state: 'SECRET', publicInternetReady: false };
  assert.equal(node.getDiagnostics().attachmentState, null);
  assert.equal(node.getDiagnostics().publicInternetReady, false);
  assert(!JSON.stringify(node.getDiagnostics()).includes('SECRET'));
});
