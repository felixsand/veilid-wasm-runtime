# Third-party notices and corresponding source

## Veilid WASM 0.6.0

This package distributes the unmodified upstream Veilid SDK under MPL-2.0, built from tag `v0.6.0`, commit `ae6b829579465788f304004d85f1410998a87f5d`. Upstream: https://gitlab.com/veilid/veilid. The current optimized build uses Rust 1.95.0, wasm-bindgen-cli 0.2.121 and the official Binaryen 134 release; the upstream command is `veilid-wasm/wasm_build_js.sh release --locked`. No downstream Rust patches. Exact build details and binary hashes are in [third_party/sdk-build.json](third_party/sdk-build.json) and [third_party/upstream-sdk-sha256.txt](third_party/upstream-sdk-sha256.txt).

First-party runtime source is MPL-2.0 ([LICENSE](LICENSE)); original SDK license is [vendor/LICENSE.md](vendor/LICENSE.md). The static-assets helper rewrites JS module specifiers/URLs at deployment time, not the WASM ABI or bytes.

## Corresponding source under MPL-2.0

The npm package contains first-party source in `src/`, consumer examples and the asset helper. The complete matching source repository (including original archives, build instructions and full review evidence) is provided separately. The intended public release reference is [v0.1.0 source](https://github.com/felixsand/veilid-wasm-runtime/tree/v0.1.0). Before publishing, the distributor must make this exact source revision publicly accessible and confirm that the links work. Until then use the full source ZIP/check-out supplied with the candidate; the tag is not assumed to be live.

The unmodified corresponding upstream sources can also be obtained directly:

| Component | Exact source | SHA-256 |
| --- | --- | --- |
| Veilid 0.6.0 (four workspace crates) | [GitLab tag archive](https://gitlab.com/veilid/veilid/-/archive/v0.6.0/veilid-v0.6.0.tar.gz) | `b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587` |
| indent 0.1.1 | [crates.io archive](https://static.crates.io/crates/indent/indent-0.1.1.crate) | `d9f1a0777d972970f204fdf8ef319f1f4f8459131636d7e3c96c5d59570d0fa6` |
| option-ext 0.2.0 | [crates.io archive](https://static.crates.io/crates/option-ext/option-ext-0.2.0.crate) | `04744f49eae99ab78e0d5c0b603ab218f515ea8cfe5a456d7629ad883a3b6e7d` |

Exact copies of these archives are retained in the matching full source repository under `third_party/veilid-v0.6.0.tar.gz` and `third_party/rust-licenses/source/`. The latter also contains the three multi-licensed Veilid keyvaluedb crate archives. All corresponding MPL-covered source is available under MPL-2.0; downstream modifications must be made available under its terms. See [BUILD.md](BUILD.md) and [Mozilla's MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

## Linked components and copyright

The [consolidated notices](THIRD_PARTY_LICENSES.txt) map all 207 reviewed packages (159 target-graph and 48 additional build/proc-macro) to their original license and notice texts, deduplicating only byte-identical files. Build dependencies are included conservatively where generated output may carry notices; this is not a claim that all 207 are linked. The original [Rust standard-library copyright report](third_party/rust-licenses/rust-stdlib/COPYRIGHT-library.html) and its license texts (in the consolidated file) are also retained. Its broad platform scope does not imply every component is linked into this WASM.

The [Rust licensing summary](docs/rust-licensing.md) explains the version-specific inventory, proposed license elections and review limitations. Full evidence, source archives and collector are available in the matching source repository, not in the npm artifact. No GPL-only, AGPL-only, LGPL-only, proprietary or unknown declared license was identified in the reviewed Cargo graph; this is not a legal opinion or a byte-level linker/IP audit.

The npm development dependencies (Playwright, Playwright Core and Prettier) retain their original licenses; they are not shipped in the consumer runtime. The Rust/Cargo, wasm-bindgen and Binaryen tools are not shipped either.

For a separate browser deployment, retain the first-party and upstream licenses, this file, the consolidated notice file and original Rust standard-library report, and make the matching MPL-covered source available to recipients. The static-assets helper alone does not publish those materials on your behalf.
