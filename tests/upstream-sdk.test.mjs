// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { makeConfig, SDK_VERSION } from '../src/index.js';

test('pristine SDK and source archive match all recorded source-package hashes', async () => {
  const entries = (await fs.readFile('third_party/upstream-sdk-sha256.txt', 'utf8'))
    .trim()
    .split('\n')
    .map((line) => line.split('  '));
  const files = [];
  async function walk(dir) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else files.push(p);
    }
  }
  await walk('vendor');
  assert.deepEqual(
    entries.map(([, name]) => name).sort(),
    [...files, 'third_party/veilid-v0.6.0.tar.gz'].sort(),
  );
  for (const [hash, name] of entries)
    assert.equal(
      createHash('sha256')
        .update(await fs.readFile(name))
        .digest('hex'),
      hash,
      name,
    );
  assert.equal(
    entries.find(([, p]) => p.endsWith('.tar.gz'))[0],
    'b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587',
  );
  const glue = await fs.readFile('vendor/veilid_wasm.js', 'utf8');
  assert.match(glue, /new WebTransport\(/);
  assert.doesNotMatch(
    glue,
    /createGuardedWebTransport|pulse_webtransport_guard|pulseWebTransportStats/,
  );
});

test('actual unmodified WASM reports 0.6.0, default transport features and unchanged upstream bootstrap', async () => {
  const sdk = await import('../vendor/veilid_wasm.js');
  await sdk.default({ module_or_path: await fs.readFile('vendor/veilid_wasm_bg.wasm') });
  const client = sdk.veilidClient;
  assert.equal(client.versionString(), SDK_VERSION);
  const features = client.features();
  for (const f of ['enable-protocol-wss', 'enable-protocol-webtransport', 'enable-crypto-vld0'])
    assert(features.includes(f), f);
  assert(!features.some((f) => f.startsWith('footgun-') || f === 'mock-api'));
  assert(!('pulseWebTransportStats' in sdk));
  assert(!('withDirectPeerInfo' in sdk.VeilidRoutingContext.prototype));
  for (const maxConnections of [16, 64]) {
    const config = makeConfig(client, 'test', { programName: 'runtime_test', maxConnections });
    assert.deepEqual(
      config.network.routingTable.bootstrap,
      client.defaultConfig().network.routingTable.bootstrap,
    );
    assert.deepEqual(
      config.network.routingTable.bootstrapProtocols,
      client.defaultConfig().network.routingTable.bootstrapProtocols,
    );
  }
});
