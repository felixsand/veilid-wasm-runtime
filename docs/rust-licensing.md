# Rust and WebAssembly dependency licensing

## Review scope and result

The pinned Veilid 0.6.0 distribution uses the default features of `veilid-wasm`, Cargo resolver 2, the `wasm32-unknown-unknown` target, the upstream `size` profile, Rust 1.95.0 and wasm-bindgen 0.2.121. This review uses the exact archived Cargo.lock and **target-filtered Cargo resolution**; it does not treat every dependency of the full multi-platform Veilid workspace as shipped.

| Scope | Packages | Meaning |
| --- | ---: | --- |
| WASM normal dependency graph | 159 | 4 upstream workspace crates and 155 registry crates; conservative candidates for compiled/generated output |
| Additional build/proc-macro graph | 48 | Build tooling and macro dependencies also reviewed; not presumed linked into browser WASM |
| Total reviewed graph | 207 | Exact names, versions, declared licenses, proposed license elections, source hashes and notice locations |

The compiler-artifact records from the successful locked size build were cross-checked against the Cargo trees: all 207 package identities matched; all 159 normal graph packages produced target WASM artifacts, and the remaining 48 only host artifacts. Some runtime packages also produced host artifacts. The actual linked output is subject to dead-code elimination, code generation, LTO and wasm-opt. Cargo's normal graph is a conservative distribution review boundary, not a byte-level map. Build-time generated code can itself carry applicable notices. The Rust standard library, compiler builtins and other sysroot components are not represented by the project's Cargo.lock; their separate copyright report and license texts are included. No claim is made that every package in the graph contributes bytes to the optimized output.

## Findings and proposed license elections

No GPL-only, AGPL-only, LGPL-only, proprietary, or unknown declared license appears in the 207-package target/build graph. This is a finding about the declared expressions, not a blanket legal guarantee or a conclusion about all files in every crate.

The proposed elections preserve multi-license alternatives in the original evidence. The following counts are for the 159 normal graph packages:

| Proposed license terms | Count |
| --- | ---: |
| MIT | 123 |
| Unicode-3.0 | 15 |
| MPL-2.0 | 6 |
| Apache-2.0 | 4 |
| BSD-3-Clause | 4 |
| Unlicense | 4 |
| MIT-0 | 1 |
| Zlib | 1 |
| MIT AND Unicode-3.0 | 1 |

The additional 48 build graph packages have proposed elections of MIT (44), Unicode-3.0 (3), Apache-2.0 (1). The Rust standard library copyright report is separate and covers multiple platforms and optional components; its broader list is not proof every component is linked into this WASM.

Specific findings:

- **MPL-2.0:** Veilid's four workspace crates plus `option-ext 0.2.0` and `indent 0.1.1`. The unmodified Veilid archive is supplied, as are the exact checksum-verified crates.io source archives for the two registry crates. The latter must not be overlooked when sharing the executable. Original notices and corresponding source must remain accessible to recipients.
- **Veilid database crates:** `keyvaluedb`, `keyvaluedb-web` and `keyvaluedb-memorydb` 0.2.8 declare MPL-2.0 OR MIT OR Apache-2.0; MIT is the proposed election. Their exact original crate archives are nevertheless included. The MIT and Apache texts were recovered from the same upstream revision identified by their Cargo VCS metadata.
- **Unicode:** the ICU4X-related packages and `unicode-ident` carry Unicode-3.0 obligations. In `unicode-ident`, Unicode-3.0 is cumulative with the MIT/Apache choice, not an alternative. Preserve the Unicode notice with the artifact or documentation.
- **Cryptographic dependencies:** `curve25519-dalek`, `ed25519-dalek`, `x25519-dalek`, and `subtle` have BSD-3-Clause terms; retain attribution, disclaimer and non-endorsement conditions. BLAKE3's multiple offered choices include Apache-2.0 (proposed), CC0-1.0 and Apache-2.0 WITH LLVM-exception. `constant_time_eq` provides MIT-0 (proposed).
- **Other permissive terms:** preserve MIT, Apache-2.0, Zlib, BSD, and Unlicense texts and copyright notices. Apache-2.0 also requires retaining applicable NOTICE content and indicating modifications where required. Do not imply endorsement. Source modifications, if any, must be identified under applicable terms.
- **Crates without standalone license text:** the evidence collector preserves package-supplied READMEs where available. Supplemental texts for Gloo, WebTransport, keyvaluedb and indent come from pinned upstream commits. `tsify-macros` shares a source commit with `tsify`, whose verified archive contains license texts. `pharos` explicitly links to the Unlicense in its archived README; a canonical SPDX copy is supplied. `bosion` has an Apache-2.0 text in the matching upstream commit and is proposed under Apache-2.0. All supplemental files have provenance and SHA-256 in `supplemental/origins.json`.

Legacy slash-separated MIT/Apache expressions in Cargo manifests are interpreted as alternative licenses, subject to the actual license grant. Original expressions and files remain intact. Elections are proposed distribution decisions, not relicensing of third-party code.

## Evidence retained in the full source repository

All paths below are relative to `third_party/rust-licenses/` in the [matching source repository](https://github.com/felixsand/veilid-wasm-runtime/tree/v0.1.0/third_party/rust-licenses) (or the full source ZIP before publication). They are not individually shipped in npm:

- `inventory.csv`: spreadsheet-friendly package-level review.
- `inventory.json`: structured equivalents including scope, original expression, proposed election, source, author metadata, checksum, and notice paths.
- `runtime-tree.txt` and `build-tree.txt`: target-filtered Cargo tree outputs.
- `compiled-artifacts.json`: compiler-reported package identities, host/WASM artifact types and enabled features, cross-checked against the inventory.
- `crates/`: unmodified notices and selected READMEs from exact crate archives verified against Cargo.lock.
- `supplemental/`: recovered license texts and recorded sources.
- `source/`: exact five crate source archives (including both MPL-only registry dependencies).
- `rust-stdlib/`: official Rust 1.95.0 standard-library copyright report and toolchain license text collection.
- `SHA256SUMS`: all evidence-file checksums; checked by `npm run test:licenses`.

The npm artifact contains [THIRD_PARTY_LICENSES.txt](../THIRD_PARTY_LICENSES.txt), mapping each of the 207 reviewed crates to its complete original notice files, and the original [Rust standard-library report](../third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html). The generator deduplicates only byte-identical notice files; it retains all collected notice text, including alternative grants and build-only evidence conservatively where generated code may carry notices. The inventory and evidence are tied to the pinned source archive and Cargo.lock. The SDK build record (`third_party/sdk-build.json`) independently records the delivered binary's hash, tool versions and size. Re-run the collection after any upstream, dependency, target, toolchain or feature change; compare the results and review differences before release.

## Reproducing the review

Python 3.11+ is required only for this maintainer tool; no Python or Rust dependency is added to the npm consumer runtime.

1. Run `npm run build:sdk` with the pinned tools. It emits the directory of the extracted source tree; use that directory below.
2. Run:

   ```sh
   python3 tools/rust-license-review.py \
     --source build/veilid-upstream-XXXXXX \
     --output build/rust-license-review
   ```

   Cargo uses the locked, downloaded crate archives offline and obtains compiler-artifact records from the same size-profile build (normally cached); the collector validates available crate archives against the lockfile. It rejects missing evidence or unrecognized license expressions. Supplemental evidence is copied from the committed, individually hashed files, not silently downloaded from moving branches.

3. Compare the new output with `third_party/rust-licenses`, investigate changes, and only then replace the reviewed evidence directory. If any supplemental file needs to be updated, obtain its exact upstream version, record its origin and hash, and review its contents. Regenerate the distribution text using `npm run licenses:consolidate`; run `npm run test:licenses`, `npm run verify` and the live network contract.

## Distribution checklist

- Include the first-party MPL-2.0 and upstream license, consolidated notices and original Rust standard-library report in the npm artifact. Preserve the upstream source archive, Rust evidence and exact MPL-source crates in the publicly accessible matching source release. See [source availability](../THIRD_PARTY_NOTICES.md).
- If deploying only browser assets, provide a visible licenses/source notice and make the matching source and consumer notice files available to recipients. The static-assets helper emits the upstream license but does not automatically publish the consolidated notices or source package.
- Retain the selected license texts, copyright/disclaimer and relevant notices. Honor MPL sections 3.1–3.4 for covered files and executable distribution, including any downstream modifications; independent application code is not automatically MPL-licensed merely by using this library.
- Do not use the review as a substitute for checking source-file-specific exceptions, generated code, later dependencies or local regulatory requirements affecting public-domain dedications. Review the intended distribution with your legal/compliance owner before changing `private: true`.

Reference texts: [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/), [Mozilla MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/), [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), [Unicode License V3](https://www.unicode.org/license.txt), [SPDX license identifiers](https://spdx.org/licenses/), [Cargo tree](https://doc.rust-lang.org/cargo/commands/cargo-tree.html).

## Limitations

This is a technical, version-specific dependency and notice review, not a legal opinion, software-composition-security scan, exhaustive line-by-line IP audit or assurance against undisclosed embedded third-party material. The npm audit command checks npm dependencies, not Rust advisories. Review applicable redistribution obligations and verify source accessibility before publication; this technical consolidation is not a legal sign-off.
