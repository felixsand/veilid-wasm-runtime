# Build and packaging

## Normal JavaScript development

Use Node 24 or 26 (`.nvmrc`), npm ci, and npm run verify. Runtime source is native browser ES modules; no Rust or transpiler is required in a normal checkout. The package exports runtime ES modules and a Node-only static asset helper.

The default SDK loader imports the checked-in WASM glue while fetching the WASM response concurrently. A bundler must preserve the asynchronous import boundary, or the host can use the provided static assets emitter. The emitter callback has signature `emit(key, filename, bytes): Promise<string>` and must return the final relative URL. Emit the result in one assets directory. Hash final bytes, serve JavaScript and WASM with correct MIME types; do not rewrite WASM ABI keys, and keep old immutable assets available.

## Optional upstream SDK reproduction

See THIRD_PARTY_NOTICES.md. With Rust 1.95.0, wasm32 target and wasm-bindgen-cli 0.2.121 and Binaryen 134, run `npm run build:sdk`. Archive, SDK license, declarations, and SHA-256 manifest are shipped in the package. The default rebuild runs the upstream wasm-opt pass. To reproduce the original bundled build configuration (which skipped it), run `npm run build:sdk -- --no-wasm-opt`; Binaryen is not required in that mode. Exact cross-platform binary reproducibility is not established. Run all tests and inspect the resulting package before accepting hashes or changing version. Do not copy application code or branding into this repository.

## Distribution and MPL-2.0 compliance

The npm tarball includes `LICENSE`, `THIRD_PARTY_NOTICES.md`, `src/`, the runtime tools, `vendor/` and the pinned `third_party/` source archive. Check these contents with `npm pack --dry-run` before a release.

A browser deployment may ship only content-addressed runtime modules and a compiled WASM binary, so the npm tarball's source and notices are not necessarily delivered to end users. When distributing browser assets outside your organization:

- Preserve applicable license and copyright notices. The emitter includes a copy of the upstream MPL-2.0 text as a license asset; retain it and make the first-party license and third-party notices accessible as well.
- Provide a visible source-code notice (for example, in the application's open-source licenses page) pointing to an accessible, exact-version source archive or immutable release/commit for the MPL-covered runtime and Veilid SDK. Do not rely on an unversioned branch URL alone.
- Include the preferred form for modifying covered files, applicable build instructions and the source of any changes to MPL-covered files you distribute. If you have modified the runtime or SDK, a link to the original unmodified release alone is insufficient.
- Keep the matching source available to recipients and preserve their MPL rights; audit third-party obligations separately.

Independently authored application files without MPL-covered code do not need to be relicensed merely because the application uses this package. Refer to MPL-2.0 sections 3.1–3.4 and the [Mozilla FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).
