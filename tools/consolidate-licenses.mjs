// SPDX-License-Identifier: MPL-2.0
// Assemble the reviewed notices, preserving their bytes and deduplicating only
// identical files. Keep package-to-notice attribution for every reviewed crate.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const evidence = new URL('third_party/rust-licenses/', root);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sort = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export async function consolidateLicenses() {
  const inventory = JSON.parse(await readFile(new URL('inventory.json', evidence), 'utf8'));
  const manifest = new Map(
    (await readFile(new URL('SHA256SUMS', evidence), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => [line.slice(66), line.slice(0, 64)]),
  );
  const unique = new Map();
  const byPath = new Map();
  async function add(path) {
    if (byPath.has(path)) return byPath.get(path);
    if (path.includes('..') || !manifest.has(path)) throw new Error('Unreviewed notice: ' + path);
    const bytes = await readFile(new URL(path, evidence));
    const hash = digest(bytes);
    if (hash !== manifest.get(path)) throw new Error('Notice hash mismatch: ' + path);
    // Reject non-text instead of silently corrupting attribution.
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!unique.has(hash)) unique.set(hash, { bytes, paths: [] });
    unique.get(hash).paths.push(path);
    byPath.set(path, hash);
    return hash;
  }
  const packages = [];
  for (const pkg of inventory.packages) {
    if (pkg.notice_status !== 'collected' || !pkg.notice_files.length)
      throw new Error('Missing notice evidence for ' + pkg.name);
    const references = [];
    for (const file of pkg.notice_files) {
      // The four workspace crates retain the complete original upstream license
      // in the source archive and its generated SDK license in vendor/LICENSE.md.
      references.push(
        file === '../veilid-v0.6.0.tar.gz!/LICENSE'
          ? 'vendor/LICENSE.md (and upstream source archive LICENSE)'
          : await add(file),
      );
    }
    packages.push({ pkg, references });
  }
  const stdlib = await readdir(new URL('rust-stdlib/licenses/', evidence));
  for (const name of stdlib.sort(sort)) await add('rust-stdlib/licenses/' + name);
  const reportPath = 'rust-stdlib/COPYRIGHT-library.html';
  const report = await readFile(new URL(reportPath, evidence));
  if (digest(report) !== manifest.get(reportPath))
    throw new Error('Rust copyright report mismatch');
  const chunks = [];
  const text = (value) => chunks.push(Buffer.from(value, 'utf8'));
  text('THIRD-PARTY LICENSES AND COPYRIGHT NOTICES\n');
  text('Veilid WASM 0.6.0; Rust 1.95.0; wasm32-unknown-unknown\n');
  text(
    'Generated from the reviewed source repository evidence. Original notice bytes are retained.\n',
  );
  text(
    'Identical files are listed once; the SHA-256 references below identify their exact text.\n',
  );
  text(
    'The conservative scope includes 159 target-graph and 48 additional build/proc-macro packages\n',
  );
  text(
    'because generated output may carry notices. Inclusion is not a claim that code is linked.\n',
  );
  text(
    'Original alternative license grants remain intact; see THIRD_PARTY_NOTICES.md for source access.\n',
  );
  text(
    'Rust standard-library copyright report: third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html\n',
  );
  text(
    'Its broad platform coverage is not evidence that every listed component is in this WASM.\n\n',
  );
  text('PACKAGE AND NOTICE INDEX\n');
  for (const { pkg, references } of packages) {
    text(
      `\n${pkg.name}@${pkg.version} [${pkg.scope}]\nDeclared: ${pkg.declared}\nProposed election: ${pkg.proposed_election}\n`,
    );
    for (let i = 0; i < references.length; i++)
      text(`  ${pkg.notice_files[i]} => ${references[i]}\n`);
  }
  text('\nEXACT NOTICE TEXTS\n');
  for (const [hash, entry] of [...unique.entries()].sort(([a], [b]) => sort(a, b))) {
    text(`\n----- BEGIN NOTICE SHA256 ${hash} -----\n`);
    for (const path of entry.paths.sort(sort)) text(path + '\n');
    text('\n');
    chunks.push(entry.bytes);
    text(`\n----- END NOTICE SHA256 ${hash} -----\n`);
  }
  return {
    bytes: Buffer.concat(chunks),
    unique: unique.size,
    files: byPath.size,
    packages: packages.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await consolidateLicenses();
  const output = new URL('THIRD_PARTY_LICENSES.txt', root);
  if (process.argv.includes('--check')) {
    if (!result.bytes.equals(await readFile(output)))
      throw new Error('Consolidated notice file is stale');
  } else {
    await writeFile(output, result.bytes);
  }
  console.log(
    `PASS: ${result.packages} reviewed packages; ${result.files} notice files consolidated into ${result.unique} exact texts`,
  );
}
