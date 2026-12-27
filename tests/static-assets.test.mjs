// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { packageVeilidAssets, replaceQuotedPath } from '../tools/static-assets.mjs';

test('runtime path rewriting accepts both quote styles and rejects missing or duplicate specifiers', () => {
  for (const quote of ["'", '"']) {
    assert.equal(
      replaceQuotedPath('import ' + quote + './a.js' + quote, './a.js', './hash.js'),
      'import ' + quote + './hash.js' + quote,
    );
  }
  assert.throws(() => replaceQuotedPath('import "./b.js"', './a.js', './hash.js'));
  assert.throws(() => replaceQuotedPath(`import "./a.js"; import './a.js'`, './a.js', './hash.js'));
});

test('compiled graph emission is repeatable and contains only resolvable local imports', async () => {
  async function emitGraph() {
    const files = new Map();
    const entry = await packageVeilidAssets({
      async emit(_key, filename, content) {
        const hash = createHash('sha256').update(content).digest('hex');
        const name = './' + hash + '-' + filename;
        files.set(name, hash);
        if (typeof content === 'string') {
          for (const match of content.matchAll(/(?:from\s+|import\s*\()(['"])(\.\/[^'"]+)\1/g)) {
            assert(files.has(match[2]) || filename === 'veilid_wasm.js', match[2]);
          }
        }
        return name;
      },
    });
    return { entry, files };
  }
  assert.deepEqual(await emitGraph(), await emitGraph());
});
