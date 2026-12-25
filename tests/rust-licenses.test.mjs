// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const licenses = 'third_party/rust-licenses';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (file) => readFile(join(licenses, file));
const inventory = JSON.parse(await read('inventory.json'));

async function files(dir, prefix = '') {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) result.push(...(await files(join(dir, entry.name), rel + '/')));
    else {
      assert(entry.isFile(), rel);
      result.push(rel);
    }
  }
  return result;
}

test('Rust license evidence manifest covers all files and pinned source archive', async () => {
  const manifest = new Map(
    (await read('SHA256SUMS'))
      .toString()
      .trim()
      .split('\n')
      .map((line) => {
        const match = line.match(/^([a-f0-9]{64})  (.+)$/);
        assert(match, line);
        return [match[2], match[1]];
      }),
  );
  assert.deepEqual(
    [...manifest.keys()].sort(),
    (await files(licenses))
      .filter((p) => p !== 'SHA256SUMS' && p.split('/').pop() !== '.DS_Store')
      .sort(),
  );
  for (const [file, digest] of manifest) assert.equal(hash(await read(file)), digest, file);
  assert.equal(
    hash(await readFile('third_party/veilid-v0.6.0.tar.gz')),
    inventory.upstream_source_sha256,
  );
});

test('target-specific Rust inventory distinguishes runtime and build-only and retains MPL source', async () => {
  assert.equal(inventory.target, 'wasm32-unknown-unknown');
  const ids = new Set();
  const runtime = [];
  const buildOnly = [];
  for (const pkg of inventory.packages) {
    const id = pkg.name + '@' + pkg.version;
    assert(!ids.has(id), id);
    ids.add(id);
    assert(pkg.declared && pkg.proposed_election && pkg.notice_status === 'collected', id);
    assert(pkg.notice_files.length, id);
    for (const file of pkg.notice_files) {
      // Workspace packages refer to the unchanged archive rather than a loose file.
      if (file === '../veilid-v0.6.0.tar.gz!/LICENSE') {
        assert.equal(pkg.sha256, null);
      } else {
        assert(!file.includes('..'), file);
        await read(file);
      }
    }
    assert(['wasm-normal', 'build-only'].includes(pkg.scope), id);
    (pkg.scope === 'wasm-normal' ? runtime : buildOnly).push(pkg);
    if (pkg.scope === 'wasm-normal' && pkg.proposed_election === 'MPL-2.0' && pkg.sha256) {
      assert.equal(
        hash(await read('source/' + pkg.name + '-' + pkg.version + '.crate')),
        pkg.sha256,
        id,
      );
    }
  }
  const artifacts = JSON.parse(await read('compiled-artifacts.json'));
  assert.deepEqual(artifacts.map((p) => p.name + '@' + p.version).sort(), [...ids].sort());
  assert.deepEqual(
    artifacts
      .filter((p) => p.artifacts.some((a) => a.platform === 'wasm'))
      .map((p) => p.name + '@' + p.version)
      .sort(),
    runtime.map((p) => p.name + '@' + p.version).sort(),
  );
  assert.equal(runtime.length, 159);
  assert.equal(buildOnly.length, 48);
  for (const name of ['option-ext', 'indent']) {
    assert.equal(runtime.find((p) => p.name === name).proposed_election, 'MPL-2.0');
  }
  assert.equal(
    runtime.find((p) => p.name === 'unicode-ident').proposed_election,
    'MIT AND Unicode-3.0',
  );
  for (const name of ['keyvaluedb', 'keyvaluedb-web', 'keyvaluedb-memorydb']) {
    const pkg = runtime.find((p) => p.name === name);
    assert.equal(hash(await read('source/' + pkg.name + '-' + pkg.version + '.crate')), pkg.sha256);
  }
  assert.match(
    (await read('rust-stdlib/COPYRIGHT-library.html')).toString(),
    /Copyright notices for The Rust Standard Library/,
  );
});

test('SDK build provenance describes the distributed WASM bytes', async () => {
  const info = JSON.parse(await readFile('third_party/sdk-build.json', 'utf8'));
  const wasm = await readFile('vendor/veilid_wasm_bg.wasm');
  assert.equal(info.wasm.sha256, hash(wasm));
  assert.equal(info.wasm.bytes, wasm.length);
  assert.equal(info.sourceArchiveSha256, inventory.upstream_source_sha256);
  assert.equal(info.sdkVersion, '0.6.0');
  assert.match(info.rust, /^rustc 1\.95\.0 /);
  assert.equal(info.wasmBindgen, 'wasm-bindgen 0.2.121');
  assert(['upstream-optimized', 'upstream-unoptimized'].includes(info.mode));
  if (info.mode === 'upstream-optimized') {
    assert.match(info.binaryen, /^wasm-opt version 134(?: |$)/);
    assert.deepEqual(info.optimizationFlags, [
      '--converge',
      '--low-memory-unused',
      '--flatten',
      '--rereloop',
      '-Oz',
    ]);
  }
});

test('consolidated notices preserve every reviewed text and match the checked-in artifact', async () => {
  const { consolidateLicenses } = await import('../tools/consolidate-licenses.mjs');
  const result = await consolidateLicenses();
  assert.equal(result.packages, inventory.packages.length);
  assert(result.unique < result.files, 'identical notice files should be deduplicated');
  assert.deepEqual(result.bytes, await readFile('THIRD_PARTY_LICENSES.txt'));
  for (const pkg of inventory.packages) {
    assert(
      result.bytes.includes(Buffer.from(pkg.name + '@' + pkg.version + ' [' + pkg.scope + ']')),
    );
    for (const path of pkg.notice_files) {
      if (!path.startsWith('../')) assert(result.bytes.includes(await read(path)), path);
    }
  }
});
