// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { createNetworkSession } from '../examples/network-session.mjs';

const key = 'VLD0:' + 'a'.repeat(43) + ':' + 'b'.repeat(43);

function fixture() {
  const calls = [];
  let node;
  let failInitial = true;
  let failUpdate = true;
  const adapter = {
    generate() {
      calls.push(['generate']);
      return 'private-writer';
    },
    async ensure(schema, writer) {
      calls.push(['ensure', schema, writer]);
      return { key };
    },
    async publishCandidate(record, crypt, value) {
      calls.push(['publish', record, crypt, value]);
      if (failInitial) {
        failInitial = false;
        throw Error('publication pending');
      }
      return 'recovered';
    },
    async write(record, subkey, crypt, value) {
      calls.push(['write', record, subkey, crypt, value]);
      if (failUpdate) {
        failUpdate = false;
        throw Error('publication pending');
      }
    },
    async open(...args) {
      calls.push(['open', ...args]);
    },
    async read(...args) {
      calls.push(['read', ...args]);
      return { value: { message: 'Hello Veilid network', revision: 0 }, seq: 0 };
    },
    async watch(...args) {
      calls.push(['watch', ...args]);
      return true;
    },
    async closeAll() {
      calls.push(['close']);
    },
  };
  class Node {
    constructor(options) {
      node = this;
      assert.equal(options.attachTimeout, 120000);
    }
    async init(...args) {
      calls.push(['init', ...args]);
      this.dht = adapter;
    }
    onUpdate(event) {
      event.key?.free();
      event.value?.writer?.free();
    }
    async stopCore() {
      calls.push(['stop']);
      this.dht = null;
    }
  }
  const runtime = {
    VeilidNode: Node,
    createSdkLoader: () => () => {},
    keyPattern: /^VLD0:[A-Za-z0-9_-]{43}:[A-Za-z0-9_-]{43}$/,
  };
  return { runtime, calls, emit: (event) => node.onUpdate(event) };
}

test('live publisher retains writer and revision after failed publication; never returns writer', async () => {
  const { runtime, calls } = fixture();
  const peer = createNetworkSession(runtime, {}, 'publisher');
  await assert.rejects(peer.publish(), /Connect/);
  await peer.connect();
  await assert.rejects(peer.publish(), /pending/);
  assert.deepEqual(await peer.publish(), { recordKey: key, revision: 0, outcome: 'recovered' });
  assert.equal(calls.filter(([kind]) => kind === 'ensure').length, 1);
  assert.equal(calls.filter(([kind]) => kind === 'generate').length, 1);
  const publishes = calls.filter(([kind]) => kind === 'publish');
  assert.deepEqual(publishes[0], publishes[1]);
  await assert.rejects(peer.update(), /pending/);
  assert.deepEqual(await peer.update(), { revision: 1 });
  const updates = calls.filter(([kind]) => kind === 'write');
  assert.deepEqual(updates[0], updates[1]);
  await peer.stop();
  assert.deepEqual(calls.slice(-2), [['close'], ['stop']]);
});

test('live reader uses no writer, forces read, and copies only matching native watch events', async () => {
  const { runtime, calls, emit } = fixture();
  const notices = [];
  const peer = createNetworkSession(runtime, {}, 'reader', {
    onNotice: (notice) => notices.push(notice),
  });
  await peer.connect();
  await assert.rejects(peer.read('invalid'), /capability/);
  await peer.read(key);
  assert.deepEqual(
    calls.find(([kind]) => kind === 'open'),
    ['open', key],
  );
  assert.deepEqual(
    calls.find(([kind]) => kind === 'read'),
    ['read', key, 0, null, true],
  );
  let frees = 0;
  const data = Uint8Array.of(42);
  function event(recordKey = key, count = 5, subkeys = [[0, 0]]) {
    return {
      kind: 'ValueChange',
      key: { toString: () => recordKey, free: () => frees++ },
      count,
      subkeys,
      value: { seq: 1, data, writer: { free: () => frees++ } },
    };
  }
  emit(event()); // before watch: ignored, wrappers still disposed
  assert.equal(notices.length, 0);
  assert.equal(await peer.watch(), true);
  assert.deepEqual(
    calls.find(([kind]) => kind === 'watch'),
    ['watch', key, 0, 0],
  );
  emit(event('unrelated'));
  emit(event(key, 5, [[1, 1]]));
  emit(event(key, 0xffffffff));
  emit(event());
  data[0] = 0;
  assert.equal(notices[0].kind, 'unsolicited-change');
  assert.deepEqual(notices[1], {
    kind: 'watch-change',
    count: 5,
    sequence: 1,
    bytes: Uint8Array.of(42),
  });
  emit(event(key, 0, []));
  assert.equal(notices[2].kind, 'watch-ended');
  emit(event());
  assert.equal(notices.length, 3);
  assert.equal(frees, 14);
  await peer.stop();
  emit(event());
  assert.equal(notices.length, 3);
  assert.equal(frees, 16);
});

test('live peer serializes operations and rejects role misuse', async () => {
  const { runtime } = fixture();
  const peer = createNetworkSession(runtime, {}, 'reader');
  const pending = peer.connect();
  await assert.rejects(peer.stop(), /current operation/);
  await pending;
  await assert.rejects(peer.publish(), /other peer/);
  await peer.stop();
  await assert.rejects(peer.connect(), /stopped/);
});
