// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { localRecord } from '../examples/local-record.mjs';
import { jsonCodec } from '../examples/codec.mjs';

test('example JSON codec round trips synthetic data', async () => {
  const value = { message: 'Hello Veilid' };
  const bytes = await jsonCodec.encode(null, 'test', 0, value);
  assert.deepEqual(await jsonCodec.decode(null, 'test', 0, bytes), value);
});

function fixture(conflict = false) {
  const calls = [];
  class Node {
    async ensureCore() {
      calls.push('start');
      this.dht = {
        generate: () => 'synthetic-writer',
        ensure: async () => ({ key: 'synthetic-record' }),
        queueOwned: async () => !conflict,
        read: async () => ({ value: { message: 'Hello Veilid' }, seq: 0 }),
        delivery: { owner: { last: 'queued' } },
        discardUnpublished: async () => calls.push('discard'),
        closeAll: async () => calls.push('close'),
      };
    }
    async stopCore() {
      calls.push('stop');
    }
  }
  return {
    calls,
    runtime: { VeilidNode: Node, createSdkLoader: () => () => {} },
  };
}

test('documented local workflow returns local evidence and cleans up', async () => {
  const { calls, runtime } = fixture();
  assert.deepEqual(await localRecord(runtime, jsonCodec), {
    value: { message: 'Hello Veilid' },
    sequence: 0,
    delivery: 'queued',
  });
  assert.deepEqual(calls, ['start', 'discard', 'close', 'stop']);
});

test('documented local workflow shuts down even after conflict', async () => {
  const { calls, runtime } = fixture(true);
  await assert.rejects(localRecord(runtime, jsonCodec), /conflicting/);
  assert.deepEqual(calls, ['start', 'discard', 'close', 'stop']);
});
