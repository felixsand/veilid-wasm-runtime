# Third-party notices

## Veilid WASM 0.6.0 — upstream SDK

MPL-2.0. Upstream: https://gitlab.com/veilid/veilid — tag `v0.6.0`, commit `ae6b829579465788f304004d85f1410998a87f5d`.

The exact unmodified upstream source archive is included in `third_party/veilid-v0.6.0.tar.gz` (https://gitlab.com/veilid/veilid/-/archive/v0.6.0/veilid-v0.6.0.tar.gz). The current vendored binary and exact tool versions are recorded in [third_party/sdk-build.json](third_party/sdk-build.json). The original supplied SDK was built with Rust 1.95.0 and wasm-bindgen-cli 0.2.121 from the upstream `veilid-wasm/wasm_build_js.sh release --no-wasm-opt --locked` pipeline. Default rebuilds use the standard upstream Binaryen 134 optimization pass; pass `--no-wasm-opt` only for the original build configuration. No downstream patches. The complete SDK including license, matching glue and declarations is retained in `vendor/`; the optimization mode is recorded separately. See `tools/build_veilid_upstream.sh` and `third_party/upstream-sdk-sha256.txt` for source and package provenance. The source archive SHA-256 is `b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587`.

Deployment rewrites only ESM specifiers and the default WASM URL for content-addressed assets without changing the WebAssembly import ABI or binary bytes.


## License boundaries and source availability

Celemi's first-party runtime, tests and tools are MPL-2.0 (see the root `LICENSE`). The original upstream license and notices remain in `vendor/LICENSE.md` and the archived upstream tree. The npm package includes the preferred source form of the first-party code and the pinned Veilid source archive, as well as the compiled SDK and reproduction instructions.

The static-assets helper may rewrite generated JavaScript module specifiers and URLs at deployment time. If distributing those assets separately, retain applicable notices and provide recipients a working means to obtain the exact corresponding MPL-covered source, including any downstream changes. See [BUILD.md](BUILD.md).

## Development dependencies and linked Rust components

The npm lockfile identifies Playwright and Playwright Core as Apache-2.0 and Prettier as MIT. They are development dependencies rather than dependencies shipped in the runtime package. They retain their original licenses.

The target-specific Rust/WASM review is documented in [docs/rust-licensing.md](docs/rust-licensing.md). It covers 159 WASM normal-graph packages and 48 additional build/proc-macro packages, using the exact locked dependency graph and checksum-verified crate archives. [third_party/rust-licenses](third_party/rust-licenses/) includes the versioned inventory, source and license notices, supplemental notices with provenance, and Rust standard-library copyright report. All original expressions remain visible; proposed alternatives are explained in the review. No GPL-only, AGPL-only, LGPL-only, proprietary, or unknown declared license was identified in the Cargo graph. This is not a legal opinion or a byte-level linker audit.

In addition to the upstream Veilid source archive, retain the exact `option-ext 0.2.0` and `indent 0.1.1` MPL-2.0 source archives in `third_party/rust-licenses/source/`. The three multi-licensed Veilid keyvaluedb crates are also included. When distributing browser artifacts separately, publish a matching source package and the complete notice bundle, including Unicode and Rust standard-library notices. The static asset helper alone does not publish these additional files.

The toolchain itself (Rust/Cargo, wasm-bindgen CLI, Binaryen) is used for building and is not shipped in the npm runtime. Rust standard-library/generated output is reviewed separately as described above. The package remains private pending formal compliance sign-off and verification of the optimized artifact on the live network.
