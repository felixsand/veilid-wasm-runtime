// SPDX-License-Identifier: MPL-2.0
import { packageVeilidAssets } from '@felixsand/veilid-wasm-runtime/static-assets';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

export async function prepare(output) {
  const dir = resolve(output);
  await mkdir(dir, { recursive: true });
  const result = await packageVeilidAssets({
    async emit(_key, filename, bytes) {
      const hash = createHash('sha256').update(bytes).digest('hex');
      const name = hash + '-' + filename;
      await writeFile(join(dir, name), bytes);
      return './' + name;
    },
  });
  await writeFile(
    join(dir, 'runtime-entry.mjs'),
    'export * from ' + JSON.stringify(result.runtime) + ';\n',
  );
  for (const file of [
    'index.html',
    'managed.html',
    'managed.mjs',
    'app.mjs',
    'local-record.mjs',
    'codec.mjs',
    'network.html',
    'network-app.mjs',
    'network-session.mjs',
  ]) {
    await copyFile(new URL(file, import.meta.url), join(dir, file));
  }
  return dir;
}
