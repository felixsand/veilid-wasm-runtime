// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
    'dist/index.js',
    'src/index.ts',
    'dist/index.d.ts',
    'dist/advanced.d.ts',
    'dist/sdk.d.ts',
    'examples/managed.html',
    'docs/managed-api.md',
    'docs/observation.md',
    'tools/static-assets.d.mts',
    'vendor/veilid_wasm_bg.wasm',
    'vendor/LICENSE.md',
    'third_party/upstream-sdk-sha256.txt',
    'third_party/sdk-build.json',
    'third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html',
    'THIRD_PARTY_NOTICES.md',
    'THIRD_PARTY_LICENSES.txt',
    'SECURITY.md',
    'CHANGELOG.md',
    'docs/rust-licensing.md',
  ]) {
    assert(paths.has(name), name);
  }
  // The consumer artifact excludes source archives, review evidence and tooling.
  // Source and complete evidence remain in the full repository release.
  const allowedEvidence = new Set([
    'third_party/sdk-build.json',
    'third_party/upstream-sdk-sha256.txt',
    'third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html',
  ]);
  for (const path of paths) {
    assert(!/^(tests|verification|security|\.github)\//.test(path), path);
    assert(!/\.(?:crate|tar\.gz)$/.test(path), path);
    if (path.startsWith('third_party/')) assert(allowedEvidence.has(path), path);
    if (path.startsWith('tools/'))
      assert(/^tools\/static-assets\.(?:mjs|mts|d\.mts)$/.test(path), path);
    assert(!['TEST_REPORT.md', 'CONTRIBUTING.md'].includes(path), path);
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
  // Check that the actual installed notices are byte-identical.
  for (const path of [
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'THIRD_PARTY_LICENSES.txt',
    'third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html',
  ]) {
    assert.deepEqual(
      await readFile(join(temp, 'node_modules', packageName, path)),
      await readFile(new URL(path, root)),
      path,
    );
  }
  await writeFile(
    join(temp, 'entry-check.mjs'),
    'import {createClient,observeRecord,watchBrowserLifecycle,OperationScheduler} from "' +
      packageName +
      '"; import {DhtAdapter} from "' +
      packageName +
      '/advanced"; import {loadSdk} from "' +
      packageName +
      '/sdk"; if ([createClient,DhtAdapter,loadSdk,observeRecord,watchBrowserLifecycle,OperationScheduler].some(x=>typeof x!=="function")) throw Error("missing public entry");',
  );
  execFileSync(process.execPath, ['entry-check.mjs'], { cwd: temp, timeout: 60000 });
  await cp(new URL('../examples/', import.meta.url), join(temp, 'examples'), { recursive: true });
  assert.match(
    execFileSync(process.execPath, ['examples/watch-registry.mjs'], {
      cwd: temp,
      encoding: 'utf8',
      timeout: 60000,
    }),
    /^PASS:/,
  );
  // The consumer gets executable JS and declarations, not a compiler or install hook.
  const installed = JSON.parse(
    await readFile(join(temp, 'node_modules', packageName, 'package.json'), 'utf8'),
  );
  assert.deepEqual(installed.dependencies ?? {}, {});
  assert.equal(installed.scripts?.install, undefined);
  const { readdir } = await import('node:fs/promises');
  assert(!(await readdir(join(temp, 'node_modules'))).includes('typescript'));
  await cp(
    new URL('../tests/consumer-contract.mts', import.meta.url),
    join(temp, 'consumer-contract.mts'),
  );
  await writeFile(
    join(temp, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        target: 'ES2022',
        module: 'NodeNext',
        lib: ['ES2022', 'DOM', 'DOM.Iterable', 'ESNext.Disposable'],
        types: [],
      },
      include: ['examples/*.mts', 'consumer-contract.mts'],
    }),
  );
  execFileSync(join(fileURLToPath(root), 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.json'], {
    cwd: temp,
    stdio: 'inherit',
    timeout: 60000,
  });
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
  console.log(
    'PASS: installed npm tarball, plain JS and strict TS consumers, example imports and served WASM bytes',
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}
