// SPDX-License-Identifier: MPL-2.0
// Record measurements for the exact WASM bytes, without modifying the SDK.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [sdkDir, baselineFile, outputFile, mode] = process.argv.slice(2);
if (
  !sdkDir ||
  !baselineFile ||
  !outputFile ||
  !['upstream-optimized', 'upstream-unoptimized'].includes(mode)
) {
  throw new Error('Usage: node tools/sdk-build-info.mjs SDK_DIR BASELINE_WASM OUTPUT_JSON MODE');
}
const measure = async (path) => {
  const wasm = await readFile(path);
  return {
    sha256: createHash('sha256').update(wasm).digest('hex'),
    bytes: wasm.length,
    gzipBytes: gzipSync(wasm, { level: 6 }).length,
  };
};
const version = (file, args = ['--version']) =>
  execFileSync(file, args, { encoding: 'utf8' }).trim();

const info = {
  schema: 1,
  sdkVersion: '0.6.0',
  sourceArchiveSha256: 'b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587',
  mode,
  sourceBuild: 'locked upstream release build',
  rust: version('rustc'),
  host: version('rustc', ['-vV']).match(/^host: (.+)$/m)?.[1],
  cargo: version('cargo'),
  wasmBindgen: version('wasm-bindgen'),
  binaryen: mode === 'upstream-unoptimized' ? null : version('wasm-opt'),
  optimizationFlags:
    mode === 'upstream-unoptimized'
      ? []
      : ['--converge', '--low-memory-unused', '--flatten', '--rereloop', '-Oz'],
  baseline: await measure(baselineFile),
  wasm: await measure(join(sdkDir, 'veilid_wasm_bg.wasm')),
};
await writeFile(outputFile, JSON.stringify(info, null, 2) + '\n');
console.log(JSON.stringify(info, null, 2));
