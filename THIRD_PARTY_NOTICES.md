# Third-party notices

## Veilid WASM 0.6.0 — upstream SDK

MPL-2.0. Upstream: https://gitlab.com/veilid/veilid — tag `v0.6.0`, commit `ae6b829579465788f304004d85f1410998a87f5d`.

The exact unmodified upstream source archive is included in `third_party/veilid-v0.6.0.tar.gz` (https://gitlab.com/veilid/veilid/-/archive/v0.6.0/veilid-v0.6.0.tar.gz). The existing vendored binary was built from that archive with Rust 1.95.0 and wasm-bindgen-cli 0.2.121 using the upstream `veilid-wasm/wasm_build_js.sh release --no-wasm-opt --locked` script. Default features; optional wasm-opt post-optimization omitted for the existing binary. Default rebuilds use the standard upstream optimization pass (Binaryen 134); pass `--no-wasm-opt` to reproduce the original build configuration. No downstream patches. The complete generated SDK including license, matching glue and declarations is retained unchanged in `vendor/`. See `tools/build_veilid_upstream.sh` and `third_party/upstream-sdk-sha256.txt` for source and package provenance. The source archive SHA-256 is `b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587`.

Deployment rewrites only ESM specifiers and the default WASM URL for content-addressed assets without changing the WebAssembly import ABI or binary bytes.


## License boundaries and source availability

Celemi's first-party runtime, tests and tools are MPL-2.0 (see the root `LICENSE`). The original upstream license and notices remain in `vendor/LICENSE.md` and the archived upstream tree. The npm package includes the preferred source form of the first-party code and the pinned Veilid source archive, as well as the compiled SDK and reproduction instructions.

The static-assets helper may rewrite generated JavaScript module specifiers and URLs at deployment time. If distributing those assets separately, retain applicable notices and provide recipients a working means to obtain the exact corresponding MPL-covered source, including any downstream changes. See [BUILD.md](BUILD.md).

## Development dependencies and linked Rust components

The npm lockfile identifies Playwright and Playwright Core as Apache-2.0 and Prettier as MIT. They are development dependencies rather than dependencies shipped in the runtime package. They retain their original licenses.

The Veilid source archive includes upstream dependency manifests and Cargo.lock. These document the dependency graph but do not alone establish the complete licensing obligations of the compiled WASM binary. Before external release, review the actual linked Rust/WASM dependencies and include any required third-party notices, license texts and source availability materials. This file is not a completed transitive dependency license audit.
