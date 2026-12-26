# Rust and WebAssembly dependency licensing

## Review scope and result

The pinned Veilid 0.6.0 distribution uses the default features of `veilid-wasm`, Cargo resolver 2, the `wasm32-unknown-unknown` target, the upstream `size` profile, Rust 1.95.0 and wasm-bindgen 0.2.121. This review uses the exact archived Cargo.lock and **target-filtered Cargo resolution**; it does not treat every dependency of the full multi-platform Veilid workspace as shipped.

| Scope | Packages | Meaning |
| --- | ---: | --- |
| WASM normal dependency graph | 159 | 4 upstream workspace crates and 155 registry crates; conservative candidates for compiled/generated output |
| Additional build/proc-macro graph | 48 | Build tooling and macro dependencies also reviewed; not presumed linked into browser WASM |
| Total reviewed graph | 207 | Exact names, versions, declared licenses, proposed license elections, source hashes and notice locations |

Compiler records corroborate the graph: all 159 normal packages produced WASM artifacts; the additional 48 produced host artifacts only. Optimization may remove code, and generated code may carry build-time notices. This graph is a conservative notice-review boundary, not a byte-level linker map. Rust's standard-library and sysroot copyright report is included separately.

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

## Notices and source

The npm package includes [consolidated notices](../THIRD_PARTY_LICENSES.txt) and the original [Rust standard-library copyright report](../third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html). The generator deduplicates only byte-identical license/notice texts, retaining alternative grants and build-only notices conservatively.

Full evidence is retained in the [matching source repository](https://github.com/felixsand/veilid-wasm-runtime/tree/v0.2.0/third_party/rust-licenses) under `third_party/rust-licenses/`:

- `inventory.csv` / `inventory.json`: package versions, license expressions, proposed elections, source hashes and notice locations.
- `runtime-tree.txt`, `build-tree.txt`, `compiled-artifacts.json`: target graph and compiler evidence.
- `crates/`, `supplemental/`, `source/`, `rust-stdlib/`: original notices, supporting evidence and exact MPL-source archives.
- `SHA256SUMS`: evidence integrity manifest, verified by `npm run test:licenses`.

See [source availability](../THIRD_PARTY_NOTICES.md) for exact upstream source links.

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

## Distribution

Retain the first-party and upstream licenses, consolidated notices and Rust standard-library report. Ensure recipients can access the matching MPL-covered source, including covered modifications. The static-assets helper does not publish these materials for you. See [BUILD.md](../BUILD.md) and the [Mozilla MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

## Limitations

This is a technical review of declared licenses and collected notices, not an exhaustive source-file or linker audit or legal opinion. Repeat it when dependencies, features, toolchain or SDK version change. npm audit does not cover Rust advisories.
