// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const temp = await mkdtemp(join(tmpdir(), 'veilid-consumer-'));
try {
  const { name: packageName } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  );

  const manifest = JSON.parse(
    execFileSync('npm', ['pack', '--json', '--pack-destination', temp], {
      cwd: root,
      encoding: 'utf8',
      timeout: 60000,
    }),
  );

  // npm 11 returns an array; npm 12 keys the report by package name.
  const packed = Array.isArray(manifest)
    ? manifest.find((entry) => entry.name === packageName)
    : manifest[packageName];

  assert(
    packed && Array.isArray(packed.files) && typeof packed.filename === 'string',
    'Unexpected npm pack JSON report for ' + packageName,
  );

  const paths = new Set(packed.files.map((file) => file.path));
  for (const name of [
    'README.md',
    'LICENSE',
    'docs/api-reference.md',
    'examples/serve.mjs',
    'examples/network.html',
    'examples/network-app.mjs',
    'examples/network-session.mjs',
    'src/index.d.ts',
    'tools/static-assets.d.mts',
    'vendor/veilid_wasm_bg.wasm',
    'third_party/veilid-v0.6.0.tar.gz',
    'third_party/upstream-sdk-sha256.txt',
    'third_party/sdk-build.json',
    'third_party/rust-licenses/inventory.json',
    'third_party/rust-licenses/compiled-artifacts.json',
    'third_party/rust-licenses/SHA256SUMS',
    'third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html',
    'third_party/rust-licenses/source/option-ext-0.2.0.crate',
    'third_party/rust-licenses/source/indent-0.1.1.crate',
    'docs/rust-licensing.md',
    'tools/rust-license-review.py',
    'tools/test-lifecycle.mjs',
  ]) {
    assert(paths.has(name), name);
  }
  // All license evidence files must survive npm's packaging rules, not just
  // the top-level notices and inventory.
  const evidence = await readFile(
    new URL('../third_party/rust-licenses/SHA256SUMS', import.meta.url),
    'utf8',
  );
  for (const line of evidence.trim().split('\n')) {
    const relative = line.slice(66);
    assert(paths.has('third_party/rust-licenses/' + relative), relative);
  }
  await writeFile(join(temp, 'package.json'), '{"private":true,"type":"module"}');
  execFileSync(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      join(temp, packed.filename),
    ],
    { cwd: temp, stdio: 'pipe', timeout: 60000 },
  );
  await cp(new URL('../examples/', import.meta.url), join(temp, 'examples'), { recursive: true });
  assert.match(
    execFileSync(process.execPath, ['examples/watch-registry.mjs'], {
      cwd: temp,
      encoding: 'utf8',
      timeout: 60000,
    }),
    /^PASS:/,
  );
  const { serve } = await import(pathToFileURL(join(temp, 'examples/serve.mjs')));
  const server = await serve();
  try {
    assert.match(
      await (await fetch(server.url + '/network.html')).text(),
      /Live DHT: two independent peers/,
    );
    assert.match(await (await fetch(server.url)).text(), /Local DHT record example/);
    const entry = await (await fetch(server.url + '/runtime-entry.mjs')).text();
    const runtimeName = JSON.parse(entry.match(/from (".*");/)[1]);
    const runtime = await fetch(new URL(runtimeName, server.url));
    assert.match(runtime.headers.get('content-type'), /javascript/);
    assert.match(await runtime.text(), /export/);
    const source = await readFile(new URL('../vendor/veilid_wasm_bg.wasm', import.meta.url));
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(source).digest('hex');
    const wasm = await fetch(server.url + '/' + hash + '-veilid_wasm_bg.wasm');
    assert.equal(wasm.headers.get('content-type'), 'application/wasm');
    assert.deepEqual(Buffer.from(await wasm.arrayBuffer()), source);
  } finally {
    await server.close();
  }
  console.log('PASS: installed npm tarball, example imports and served WASM bytes');
} finally {
  await rm(temp, { recursive: true, force: true });
}
