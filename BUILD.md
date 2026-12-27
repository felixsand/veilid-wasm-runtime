# Build and packaging

## Normal development

Use Node 24 or 26 (`.nvmrc`), `npm ci`, and `npm run verify`. First-party library code is strict TypeScript in `src/`, compiled to ES2022 ESM JavaScript and declarations in `dist/`. The Node-only static asset helper is compiled from `tools/static-assets.mts`. Rust is not needed for a normal checkout.

`npm run build` emits JavaScript and declarations; `npm run typecheck` checks both configurations without emitting. `npm pack` runs the build automatically via prepack. The published package contains ready-to-run JavaScript, declarations and the corresponding first-party TypeScript source. Consumers need neither TypeScript nor an install script. Use the documented package entry points, not private file paths. The upstream SDK is not recompiled by the TypeScript build. TypeScript consumers checking upstream declarations should include `ESNext.Disposable` alongside their DOM and ES libraries (the SDK declares `Symbol.dispose`). This does not change the emitted JavaScript target.

For browser asset packaging, MIME types and bundler integration, see [Deployment](docs/deployment.md).

## Optional upstream SDK reproduction

The current SDK was freshly rebuilt from the unchanged, pinned archive on Linux x86_64 using Rust 1.95.0, wasm-bindgen-cli 0.2.121 and the official Binaryen `version_134.a` release (CLI reports version 134). It uses the official upstream `release --locked` pipeline, including `--converge --low-memory-unused --flatten --rereloop -Oz`. The Binaryen download checksum was checked. The raw WASM is 6,730,243 bytes and the level-6 gzip measurement is 2,462,678 bytes; see `third_party/sdk-build.json` for the exact hashes, pre-optimization baseline and toolchain provenance.

From the full source checkout, install the pinned toolchain and run:

```sh
rustup toolchain install 1.95.0
rustup target add wasm32-unknown-unknown --toolchain 1.95.0
cargo +1.95.0 install wasm-bindgen-cli --version 0.2.121 --locked
# Install Binaryen 134 and put wasm-opt on PATH.
npm run build:sdk
```

The build verifies the pinned archive, toolchain, SDK version and features before replacing the vendor files. It records sizes and hashes in `third_party/sdk-build.json` and keeps a rollback copy in the ignored `build/` directory. Run `npm run verify` and `npm run test:network` after rebuilding.

The default build includes upstream optimization. To reproduce the earlier unoptimized configuration, use `npm run build:sdk -- --no-wasm-opt` (Binaryen is not required). Exact cross-platform binary reproducibility has not been established.

## Rust/WASM dependency review

See [docs/rust-licensing.md](docs/rust-licensing.md). The optional Python 3.11+ collector runs against the extracted pinned upstream tree after the build and validates crate archives against Cargo.lock. The checked-in evidence bundle is tested offline by `npm run test:licenses`; no Rust or Python tools are needed for consumers. Repeat the review after changes to the lockfile, upstream release, Rust compiler, build features or target.

## Distribution and MPL-2.0 compliance

The npm tarball includes `LICENSE`, `THIRD_PARTY_NOTICES.md`, `THIRD_PARTY_LICENSES.txt`, `src/`, the deployment helper, `vendor/`, original Rust standard-library copyright report and compact provenance files. Exact source archives, review inventory, individual notices, tests and tooling remain in the full source repository. Use `npm run licenses:consolidate` to regenerate the byte-deduplicated notices after reviewing SDK changes. Check these contents with `npm pack --dry-run` before a release.

A browser deployment may ship only content-addressed runtime modules and a compiled WASM binary, so the npm tarball's source and notices are not necessarily delivered to end users. When distributing browser assets outside your organization:

- Preserve applicable license and copyright notices. The emitter includes a copy of the upstream MPL-2.0 text as a license asset; retain it and make the first-party license, third-party notices, consolidated license file and original Rust standard-library copyright report available as well.
- Provide a visible source-code notice (for example, in the application's open-source licenses page) pointing to an accessible, exact-version source archive or immutable release/commit for the MPL-covered runtime and Veilid SDK. Do not rely on an unversioned branch URL alone.
- Include the preferred form for modifying covered files, applicable build instructions and the source of any changes to MPL-covered files you distribute. If you have modified the runtime or SDK, a link to the original unmodified release alone is insufficient.
- Keep the matching source available to recipients, including the two MPL-only registry crate archives in `third_party/rust-licenses/source/` in the matching source release. Confirm accessible exact-version links before publication and preserve their MPL rights. Retain all other applicable notice and license terms.

Independently authored application files without MPL-covered code do not need to be relicensed merely because the application uses this package. Refer to MPL-2.0 sections 3.1–3.4 and the [Mozilla FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).
