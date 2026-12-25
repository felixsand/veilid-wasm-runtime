# Verification — 0.1.0 staging, 25 December 2026

Node 24.24.0 (Krypton LTS), npm 11.21.3, Linux and local Chromium.

- Clean locked npm install: PASS.
- Prettier check: PASS.
- 27/27 standalone tests: PASS (record publication/queue/replay, typed errors, leases/lifecycle, watch ownership and retry, pristine SDK archive and generated-file hashes, actual WASM version/features).
- Real offline Chromium standalone WASM contract: PASS (node startup/default safe routing, DHT record creation, local queue/read, shutdown).
- npm audit --audit-level=low: 0 known vulnerabilities.
- npm outdated --json: no outdated direct dependencies.

Limits: no public-network latency, physical mobile performance, cryptographic audit, native build reproduction during this turn or GitHub/npm publication. The existing upstream prebuilt archive and SHA-256 manifest were verified; a Rust rebuild is optional. This is the historical verification report from the original staging archive; the license update is documented separately below.


## MPL-2.0 update verification — 25 December 2026

Node 24.24.0, npm 11.21.3.

- Standalone tests: PASS (27/27).
- Upstream source archive and all generated SDK file SHA-256 checks: PASS.
- npm package dry run: PASS; includes the root license, notices, first-party sources and tools, upstream license, WASM and pinned source archive.
- First-party source changes are license notices only; no runtime behavior or SDK files were changed.
- Clean dependency installation was blocked by the offline environment (no cached Prettier package). Prettier, the Playwright browser contract, npm audit and the dependency freshness check were not rerun for this revision.
- Full linked Rust/WASM dependency license review and external release are still pending.

The original staging verification logs are retained for historical reference; updated test and packaging logs are prefixed `mpl-update-`.

## DX documentation revision

Baseline: supplied MPL-2.0 source archive; public GitHub view displayed only README and MIT license. No remote commit or publication.

- Node 24.24.0 / npm 11.21.3, Linux: locked npm install passed.
- 30/30 deterministic tests passed (27 original plus three example regressions).
- Prettier check passed, including examples and declaration files.
- Package-contract check passed: actual npm pack, install in independent offline consumer, run watch example, generate/serve asset graph and verify WASM bytes and content type.
- SHA-256 integrity: original upstream archive and all ten vendor files verified.
- npm audit --audit-level=low: zero vulnerabilities reported for npm dependencies.
- Bash syntax check passed; no new native Rust compilation.
- Real browser checks passed on both Node 24 and 26 using separately provisioned headless Chromium; the system Chromium entrypoint lacked its binary and the official Playwright browser download was blocked. No Chromium dependency was added to the project. Original standalone offline WASM contract and the documented browser example both passed.
- Full npm run verify passed on Node 24.24.0 and 26.15.1 (npm 11.21.3), with the fallback Chromium executable on Linux.
- TypeScript 7.1.2 strict compile passed against an installed npm tarball using ESNext,DOM,DOM.Iterable libraries (no skipLibCheck). The upstream declarations use Symbol.dispose, so ES2022 library types alone are insufficient. TypeScript was installed outside the project.
- Live public routing, browser/OS matrix, cryptographic and transitive linked-dependency license audit not performed.

## Live network example revision

- Added the standalone two-peer network example, opt-in Playwright network contract, and three deterministic regression tests.
- 33/33 tests passed; the complete deterministic verification pipeline passed on Node 24.24.0/npm 11.21.3 and Node 26.15.1/npm 12.2.2 (Linux, headless Chromium).
- Both existing browser contracts and the new disconnected live example loading check passed. The installed npm artifact contains and serves the live example; the original ten vendor files and archived upstream source hashes remain unchanged.
- The npm package-contract parser supports both npm 11 array and npm 12 keyed-object reports.
- The public-network interoperability test itself has not been validated; it is deliberately opt-in.
- This archive represents the locally revised source baseline, not a copy of the maintainer's latest Mac checkout. Compare any local build artifacts and modifications before merging.
