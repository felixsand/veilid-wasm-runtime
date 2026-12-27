// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { DhtAdapter as Adapter } from '../dist/index.js';
const pub = (w) => 'VLD0:' + createHash('sha256').update(w).digest('base64url');
const NEW_ROOT_FLUSH_MS = 15000;
const deriveKey = async () => null;
const seal = async (_key, _record, _slot, value) =>
  new Uint8Array(Buffer.concat([randomBytes(12), Buffer.from(JSON.stringify(value))]));
const unseal = async (_key, _record, _slot, bytes) =>
  JSON.parse(Buffer.from(bytes).subarray(12).toString());
class DhtAdapter extends Adapter {
  constructor(sdk, ctx) {
    super(sdk, ctx, { encode: seal, decode: unseal });
  }
}

function sdkWriter(onSet) {
  const sdk = { RecordKey: { parse: (k) => ({ key: k, free() {} }) } };
  let local;
  const ctx = {
    inspectDHTRecord: async (k, range, scope) => {
      assert.equal(scope, 'Local');
      return { localSeqs: [local?.seq], offlineSubkeys: [] };
    },
    getDHTValue: async (k, s, force) => {
      assert.equal(force, false);
      return local;
    },
    setDHTValue: async (k, s, data, opts) =>
      onSet(k, s, data, opts, (v) => {
        local = { ...v, seq: v.seq ?? opts.minSeqnum ?? 0, writer: pub('writer') };
        return local;
      }),
  };
  return new DhtAdapter(sdk, ctx);
}

// SDK-shaped root publication tests use the real adapter, including
// encryption, sequence checks, and offline flush confirmation.
function rootSdk({
  online = true,
  flush = true,
  changeAfterFlush = false,
  remainPending = false,
  installQueued = true,
  routingReady = false,
} = {}) {
  const sdk = {
    veilidClient: { getState: async () => ({ attachment: { publicInternetReady: routingReady } }) },
    RecordKey: { parse: (key) => ({ key, free() {} }) },
  };
  let local = null,
    offline = false;
  const calls = [],
    flushes = [],
    payloads = [];
  const ctx = {
    inspectDHTRecord: async (_k, _range, scope) => {
      assert.equal(scope, 'Local');
      return { localSeqs: [local?.seq], offlineSubkeys: offline ? [[0, 0]] : [] };
    },
    getDHTValue: async (_k, _s, force) => {
      assert.equal(force, false);
      return local;
    },
    setDHTValue: async (_k, sub, data, opts) => {
      assert.equal(sub, 0);
      calls.push({ ...opts });
      payloads.push(Uint8Array.from(data));
      if (online || (opts.allowOffline && installQueued)) {
        const sameData = local?.data && Buffer.from(local.data).equals(Buffer.from(data));
        local = {
          data,
          seq: opts.minSeqnum ?? (sameData ? local.seq : (local?.seq ?? -1) + 1),
          writer: pub('root-owner'),
        };
        offline = !online;
      }
      return undefined;
    },
    flushDHTRecord: async (_k, timeout) => {
      flushes.push(timeout);
      if (typeof flush === 'function') await flush();
      if (flush === false) return false;
      if (!remainPending) offline = false;
      if (changeAfterFlush) local = null;
      return true;
    },
  };
  const d = new DhtAdapter(sdk, ctx);
  return {
    d,
    calls,
    flushes,
    payloads,
    setRoutingReady: (v) => (routingReady = v),
    setOnline: (v) => (online = v),
    setFlush: (v) => (flush = v),
    install: (data, seq = 0) => {
      local = { data, seq, writer: pub('root-owner') };
      offline = true;
    },
    drain: () => {
      offline = false;
    },
  };
}
const rootKey = () =>
  'VLD0:' + randomBytes(32).toString('base64url') + ':' + randomBytes(32).toString('base64url');

test('initial publication does not falsely confirm SDK undefined after failed fanout', async () => {
  const key =
      'VLD0:' + randomBytes(32).toString('base64url') + ':' + randomBytes(32).toString('base64url'),
    c = await deriveKey(randomBytes(32), 'test');
  let fail = true;
  const d = sdkWriter(async (k, s, b, o, install) => {
    assert.equal(o.allowOffline, false);
    if (!fail) install({ data: b });
  });
  await assert.rejects(d.write(key, 0, c, { v: 3 }), /consensus not confirmed/);
  assert.equal(d.stats.confirmed, 0);
  fail = false;
  await d.write(key, 0, c, { v: 3 });
  assert.equal(d.stats.confirmed, 1);
});

test('mailbox queues through real SDK-shaped set with allowOffline, never reports publication as accepted', async () => {
  const key =
      'VLD0:' + randomBytes(32).toString('base64url') + ':' + randomBytes(32).toString('base64url'),
    c = await deriveKey(randomBytes(32), 'test');
  const d = sdkWriter(async (k, s, b, o) => {
    assert.equal(o.allowOffline, true);
    assert.equal(s, 1);
    return undefined;
  });
  assert.equal(
    await d.sendMailbox(key, 1, c, { sender: pub('sender'), payload: 'synthetic' }),
    true,
  );
  assert.equal(d.stats.confirmed, 0);
  assert.equal(d.stats.queued, 1);
});

test('successful root publication uses one queue-capable online set and no offline flush', async () => {
  const x = rootSdk(),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'root-fast');
  assert.equal(await x.d.publishRoot(k, c, { title: 'ready' }), 'online');
  assert.deepEqual(
    x.calls.map((o) => o.allowOffline),
    [true],
  );
  assert.deepEqual(x.flushes, []);
  assert.equal(x.d.stats.confirmed, 1);
});

test('failed online publication recovers via queued SDK flush, with no confirmed completion before flush', async () => {
  let unblock, flushing;
  const entered = new Promise((r) => (flushing = r));
  const x = rootSdk({
      online: false,
      flush: () => {
        flushing();
        return new Promise((r) => (unblock = r));
      },
    }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'root-recovery');
  let done = false;
  const task = x.d
    .publishRoot(k, c, { title: 'ready' }, () => {}, 25000)
    .then((v) => {
      done = true;
      return v;
    });
  await entered;
  assert.equal(done, false);
  assert.deepEqual(
    x.calls.map((o) => o.allowOffline),
    [true],
  );
  assert.equal(x.calls[0].minSeqnum, 0);
  unblock();
  assert.equal(await task, 'recovered');
  assert.equal(x.d.stats.confirmed, 0);
  assert.equal(x.d.stats.rootRecoveryConfirmed, 1);
  assert.deepEqual(x.flushes, [25000]);
});

test('SDK flush timeout cannot confirm a root; subsequent retry reuses queued bytes and succeeds', async () => {
  const x = rootSdk({ online: false, flush: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'root-timeout'),
    v = { title: 'ready' };
  await assert.rejects(
    x.d.publishRoot(k, c, v, () => {}, 5),
    /publication pending/,
  );
  assert.equal(x.d.stats.confirmed, 0);
  assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
  assert.deepEqual(
    x.calls.map((o) => o.allowOffline),
    [true],
  );
  const sets = x.calls.length;
  x.setFlush(true);
  assert.equal(await x.d.publishRoot(k, c, v, () => {}, 5), 'recovered');
  assert.equal(x.calls.length, sets, 'resume should not overwrite an identical queued root');
  assert.equal(x.d.stats.rootRecoveryConfirmed, 1);
});

test('flush success cannot confirm missing or still-pending local record state', async () => {
  for (const opts of [{ changeAfterFlush: true }, { remainPending: true }]) {
    const x = rootSdk({ online: false, ...opts }),
      k = rootKey(),
      c = await deriveKey(randomBytes(32), 'root-drop');
    await assert.rejects(
      x.d.publishRoot(k, c, { title: 'unconfirmed' }, () => {}, 5),
      /publication pending/,
    );
    assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
    assert.equal(x.d.stats.confirmed, 0);
  }
});

test('SDK undefined after failed queued install does not produce a confirmed publication', async () => {
  const x = rootSdk({ online: false, installQueued: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'root-noinstall');
  await assert.rejects(
    x.d.publishRoot(k, c, { title: 'unconfirmed' }, () => {}, 5),
    /publication pending/,
  );
  assert.equal(x.flushes.length, 0);
  assert.equal(x.d.stats.confirmed, 0);
});

test('candidate publication uses a single set and bounded flush window, never accepts a pending value', async () => {
  const x = rootSdk({ online: false, flush: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'candidate-test'),
    v = { title: 'new' };
  await assert.rejects(x.d.publishCandidate(k, c, v), /publication pending/);
  assert.deepEqual(
    x.calls.map((o) => o.allowOffline),
    [true],
  );
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
  x.setFlush(true);
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.equal(
    x.calls.length,
    1,
    'offline retry observes the same queued bytes without another set',
  );
});

test('a queue confirmed after timeout is reused on retry without a new set or flush', async () => {
  const x = rootSdk({ online: false, flush: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'late-drain'),
    v = { title: 'new' };
  await assert.rejects(
    x.d.publishCandidate(k, c, v, { alternative: true, waitMs: () => 87000 }),
    (e) => e.queuedCandidate === true,
  );
  assert.equal(x.calls.length, 1);
  assert.deepEqual(x.flushes, [87000]);
  x.drain(); // native queue completed in background, between retries
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.equal(x.calls.length, 1);
  assert.deepEqual(x.flushes, [87000]);
  assert.equal(x.d.stats.rootRecoveryConfirmed, 1);
});

test('an old cached matching root without a recent observed queue requires a new online confirmation', async () => {
  const x = rootSdk({ online: false, flush: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'old-drain'),
    v = { title: 'new' };
  await assert.rejects(x.d.publishCandidate(k, c, v, { alternative: true }), /publication pending/);
  x.drain();
  x.d.queuedRoots.get(k).observedAt -= 300001;
  await assert.rejects(x.d.publishCandidate(k, c, v), /publication pending/);
  assert.equal(x.calls.length, 2);
  x.d.queuedRoots.clear();
  x.drain(); // same local record after a reload; unconfirmed cache must be republished
  await assert.rejects(x.d.publishCandidate(k, c, v), /publication pending/);
  assert.equal(x.calls.length, 3);
  assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
});

test('an installed but different unissued root is not reused as a confirmed publication', async () => {
  const x = rootSdk({ online: false, flush: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'stale-root');
  x.install(await seal(c, k, 0, { title: 'old' }), 4);
  x.drain();
  await assert.rejects(x.d.publishCandidate(k, c, { title: 'new' }), /publication pending/);
  assert.equal(x.calls.length, 1);
  assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
});

test('transient preliminary inspection still uses normal online publication', async () => {
  const x = rootSdk(),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'root-inspect'),
    inspect = x.d.ctx.inspectDHTRecord;
  let calls = 0;
  x.d.ctx.inspectDHTRecord = async (...args) => {
    if (++calls === 1) throw Error('TryAgain: local inspection busy');
    return inspect(...args);
  };
  assert.equal(await x.d.publishRoot(k, c, { title: 'ready' }), 'online');
  assert.equal(x.calls.length, 1);
});

test('delivery diagnostics distinguish offline queue, locally settled sequence and missing local result', async () => {
  const key =
    'VLD0:' + randomBytes(32).toString('base64url') + ':' + randomBytes(32).toString('base64url');
  const c = await deriveKey(randomBytes(32), 'test');
  const d = sdkWriter(async (k, s, b, o, install) => {
    install({ data: b });
  });
  const original = d.ctx.inspectDHTRecord;
  let offline = true;
  d.ctx.inspectDHTRecord = async (...args) => {
    const report = await original(...args);
    return { ...report, offlineSubkeys: offline ? [[0, 0]] : [] };
  };
  assert.equal(await d.queueOwned(key, c, { revision: 1 }, 'root'), true);
  assert.equal(d.delivery.root.last, 'queued');
  assert.equal(d.delivery.root.pending, 1);
  offline = false;
  assert.equal(await d.queueOwned(key, c, { revision: 2 }, 'root'), true);
  assert.equal(d.delivery.root.last, 'locally settled');
  assert.equal(d.stats.confirmed, 0, 'diagnostics cannot confer application acceptance');
  const missing = sdkWriter(async () => undefined);
  await missing.queueOwned(key, c, { revision: 3 }, 'root');
  assert.equal(missing.delivery.root.unknown, 1);
});

test('public routing unavailable suppresses foreground replay and retains queue', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'replay-deferred'),
    v = { title: 'new' };
  await assert.rejects(x.d.publishCandidate(k, c, v), (e) => e.queuedCandidate === true);
  assert.equal(x.calls.length, 1);
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.equal(x.d.stats.rootReplayDeferred, 1);
});

test('already issued root uses same exact replay on resume rather than incrementing queued sequence', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: true }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'published-replay'),
    v = { title: 'resumed' };
  x.install(await seal(c, k, 0, v), 9);
  const original = x.d.ctx.flushDHTRecord;
  x.d.ctx.flushDHTRecord = async (...args) => {
    const done = await original(...args);
    x.setOnline(true);
    return done;
  };
  assert.equal(await x.d.publishRoot(k, c, v), 'recovered');
  assert.deepEqual(x.calls, [{ allowOffline: true }]);
  assert.equal((await x.d.rootPublicationLocal(k, c, JSON.stringify(v))).seq, 9);
});

test('queue drains during bounded observation: do not replay, reseal or allocate another key', async () => {
  const x = rootSdk({ online: false, flush: true, routingReady: true }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'short-drain'),
    v = { title: 'new' };
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.equal(x.calls.length, 1);
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.equal(x.d.stats.rootReplays ?? 0, 0);
});

test('routing becomes ready during bounded queue observation, allowing exact replay', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: false }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'ready-after-wait'),
    v = { title: 'new' };
  const flush = x.d.ctx.flushDHTRecord;
  x.d.ctx.flushDHTRecord = async (...args) => {
    const done = await flush(...args);
    x.setRoutingReady(true);
    x.setOnline(true);
    return done;
  };
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.deepEqual(x.payloads[0], x.payloads[1]);
  assert(!('minSeqnum' in x.calls[1]));
});

test('routing lost during queue observation does not trigger a replay', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: true }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'routing-lost'),
    v = { title: 'new' };
  const flush = x.d.ctx.flushDHTRecord;
  x.d.ctx.flushDHTRecord = async (...args) => {
    const done = await flush(...args);
    x.setRoutingReady(false);
    return done;
  };
  await assert.rejects(x.d.publishCandidate(k, c, v), (e) => e.queuedCandidate === true);
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.equal(x.calls.length, 1);
  assert.equal(x.d.stats.rootReplayDeferred, 1);
});

test('mailbox receipt pacing classifies only the exact installed bytes as locally settled', async () => {
  const k = rootKey(),
    c = await deriveKey(randomBytes(32), 'mailbox-set-status');
  const matching = sdkWriter(async (_k, _slot, b, _o, install) => {
    install({ data: b });
  });
  assert.deepEqual(await matching.sendMailbox(k, 1, c, { payload: 'own' }, undefined, null, true), {
    delivery: 'locally settled',
  });
  const mismatch = sdkWriter(async (_k, _slot, _b, _o, install) => {
    install({ data: await seal(c, k, 1, { payload: 'rival' }) });
  });
  assert.deepEqual(await mismatch.sendMailbox(k, 1, c, { payload: 'own' }, undefined, null, true), {
    delivery: 'unknown',
  });
  assert.equal(mismatch.stats.confirmed, 0);
});

test('fresh record retains first queued candidate and foreground replays exact bytes after stalled SDK flush', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: true }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'exact-root-replay'),
    v = { title: 'new' };
  const original = x.d.ctx.flushDHTRecord;
  x.d.ctx.flushDHTRecord = async (...args) => {
    const done = await original(...args);
    x.setOnline(true);
    return done;
  };
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.deepEqual(x.calls, [{ allowOffline: true, minSeqnum: 0 }, { allowOffline: true }]);
  assert.deepEqual(x.payloads[0], x.payloads[1]);
  assert.equal((await x.d.rootPublicationLocal(k, c, JSON.stringify(v))).seq, 0);
  assert.equal(x.d.stats.rootReplayConfirmed, 1);
});

test('failed exact replay remains queued, no publication confirmation; retry uses same signed bytes and sequence', async () => {
  const x = rootSdk({ online: false, flush: false, routingReady: true }),
    k = rootKey(),
    c = await deriveKey(randomBytes(32), 'replay-failed'),
    v = { title: 'new' };
  await assert.rejects(x.d.publishCandidate(k, c, v), (e) => e.queuedCandidate === true);
  assert.equal(x.calls.length, 2);
  assert.deepEqual(x.flushes, [NEW_ROOT_FLUSH_MS]);
  assert.equal(x.d.stats.rootRecoveryConfirmed ?? 0, 0);
  assert.equal(x.d.stats.rootReplayConfirmed ?? 0, 0);
  x.setOnline(true);
  assert.equal(await x.d.publishCandidate(k, c, v), 'recovered');
  assert.equal(x.calls.length, 3);
  assert(x.calls.slice(1).every((o) => !('minSeqnum' in o)));
  assert(x.payloads.every((p) => Buffer.from(p).equals(Buffer.from(x.payloads[0]))));
  assert.equal((await x.d.rootPublicationLocal(k, c, JSON.stringify(v))).seq, 0);
});
