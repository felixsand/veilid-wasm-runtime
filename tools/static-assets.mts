// SPDX-License-Identifier: MPL-2.0

import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
/** Absolute location of the installed package. */
export const packageRoot = fileURLToPath(new URL('../', import.meta.url));
/** Replace exactly one occurrence of the needle or reject. */
export function replaceOnce(text: string, needle: string, replacement: string) {
  assert.equal(text.split(needle).length, 2, 'Expected exactly one occurrence of ' + needle);
  return text.replace(needle, replacement);
}
/** Replace exactly one quoted path, preserving its quote style. */
export function replaceQuotedPath(text: string, needle: string, replacement: string): string {
  const single = "'" + needle + "'";
  const double = '"' + needle + '"';
  const singleCount = text.split(single).length - 1;
  const doubleCount = text.split(double).length - 1;
  assert.equal(singleCount + doubleCount, 1, 'Expected exactly one quoted reference to ' + needle);
  return singleCount
    ? replaceOnce(text, single, "'" + replacement + "'")
    : replaceOnce(text, double, '"' + replacement + '"');
}

/** Emit the browser module graph and unchanged WASM through a caller-supplied emitter. */
export async function packageVeilidAssets({
  emit,
  source = packageRoot,
}: {
  emit: (key: string, filename: string, value: Uint8Array | string) => Promise<string>;
  source?: string;
}) {
  const file = (rel: string) => fs.readFile(path.join(source, rel));
  const str = (rel: string) => fs.readFile(path.join(source, rel), 'utf8');
  const wasmBytes = await file('vendor/veilid_wasm_bg.wasm');
  assert.equal(wasmBytes.subarray(0, 4).toString('hex'), '0061736d');
  const wasm = await emit('wasm', 'veilid_wasm_bg.wasm', wasmBytes);
  const errors = await emit('errors', 'veilid_errors.js', await file('vendor/veilid_errors.js'));

  // Find the wasm-bindgen-generated import. Rewrite the ESM specifier only,
  // not its matching import-object key consumed by WebAssembly.
  const glueSource = await str('vendor/veilid_wasm.js');
  const snippetMatch = glueSource.match(
    /from "(\.\/snippets\/[^"\n]+\/js\/veilid_errors_bridge\.js)"/,
  );
  assert.ok(snippetMatch, 'Generated error bridge import missing');
  const snippetRel = snippetMatch[1].slice(2);
  let snippet = await str('vendor/' + snippetRel);
  snippet = replaceOnce(snippet, "'../../../veilid_errors.js'", "'" + errors + "'");
  const snippetFile = await emit('errorBridge', 'veilid_errors_bridge.js', snippet);
  let glue = replaceOnce(
    glueSource,
    'from "' + snippetMatch[1] + '"',
    'from "' + snippetFile + '"',
  );
  glue = replaceOnce(
    glue,
    "export * from './veilid_errors.js';",
    "export * from '" + errors + "';",
  );
  glue = replaceOnce(
    glue,
    "new URL('veilid_wasm_bg.wasm', import.meta.url)",
    "new URL('" + wasm + "', import.meta.url)",
  );
  // TypeScript declarations belong to the complete source SDK, not the
  // browser runtime. Remove only the source-type reference comment.
  glue = glue.replace('/* @ts-self-types="./veilid_wasm.d.ts" */\n', '');
  const sdk = await emit('sdk', 'veilid_wasm.js', glue);

  const modules: Record<string, string> = {};
  for (const name of [
    'utils',
    'internal',
    'configuration',
    'lease',
    'scheduler',
    'records',
    'loader',
    'events',
    'node',
    'watch',
    'codecs',
    'subscriptions',
    'write-result',
    'routes',
    'observation',
    'browser-lifecycle',
    'client',
    'sdk',
    'advanced',
    'index',
  ]) {
    let module = await str('dist/' + name + '.js');
    for (const [dep, url] of Object.entries(modules)) {
      for (const quote of ["'", '"']) {
        const spec = quote + './' + dep + '.js' + quote;
        module = module.replaceAll(spec, () => quote + url + quote);
      }
    }
    if (name === 'loader') {
      module = replaceQuotedPath(module, '../vendor/veilid_wasm.js', sdk);
      module = replaceQuotedPath(module, '../vendor/veilid_wasm_bg.wasm', wasm);
    }
    const key = name === 'index' ? 'runtime' : 'runtime_' + name;
    modules[name] = await emit(key, 'veilid_runtime_' + name + '.js', module);
  }
  await emit('veilidLicense', 'veilid_license.txt', await file('vendor/LICENSE.md'));
  return { wasm, sdk, runtime: modules.index };
}
