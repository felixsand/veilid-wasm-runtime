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
- The baseline WASM public-network contract subsequently passed on the maintainer’s Mac (reported 25 December 2026): independent initial retrieval, a matching native watch change without reader polling, and retrieval of the updated revision. Manual screenshots independently showed sequence 1 in the native notification after publishing revision 1. This evidence applies to the original unoptimized SDK, not a later rebuilt binary.
- This archive represents the locally revised source baseline, not a copy of the maintainer's latest Mac checkout. Compare any local build artifacts and modifications before merging.

## Optimized SDK and Rust/WASM license review — 25 December 2026

### Actual build

- Downloaded and installed Rust/Cargo 1.95.0 and both host and wasm32-unknown-unknown standard-library components, verifying the four distribution archives against their official Rust channel hashes.
- Used wasm-bindgen-cli 0.2.121 and the official Binaryen `version_134.a` Linux x86_64 release, whose CLI reports version 134; its archive matched the published SHA-256.
- The fresh locked Cargo size-profile build succeeded. All 1,626 regular files in the extracted source tree matched the pinned archive. No upstream source changes.
- Executed the official upstream script twice: `release --no-wasm-opt --locked --message-format=json` for pre-optimization evidence, followed by `release --locked` for the actual optimized SDK. All nine non-WASM files were identical to the supplied vendor package and to the fresh pre-optimization SDK.
- Exact WebAssembly export (765) and import (271) sets matched before/after optimization. The generated SDK's version, enabled protocols/crypto and upstream bootstrap also passed the real unit tests.
- Raw WASM: 11,155,204 bytes before and 6,730,243 after (39.7% smaller). Level-6 gzip using the same Node implementation: 3,001,763 before, 2,462,678 after (18.0% smaller). The original Mac-produced baseline had different bytes, so exact cross-platform reproducibility is not claimed. Current binary SHA-256: `2374bb5ed0d7efa31ad7fcc7c27075cf7a63210acd440a4a25fd426557c84f0b`.
- See `third_party/sdk-build.json` for detailed provenance. The maintained wrapper was syntax-checked and its measurement helper executed; the underlying upstream commands were executed directly in the verified extracted tree rather than repeating the entire fresh-extract wrapper.

### License evidence

- Cargo normal/no-proc-macro and normal/build trees: 159 WASM normal-graph packages, 48 additional host-only packages. Compiler-artifact identity and target classification matched exactly.
- 203 registry package archives in the reviewed graph matched the upstream lockfile checksums (four workspace crates come from the upstream source archive). License expressions, actual license/notice files, supplemental evidence and Rust standard-library copyright materials are included. Five exact registry source archives retained, including the two MPL-only registry crates.
- No unresolved declared expression or missing notice-evidence path in the collected package inventory. No GPL-only, AGPL-only, LGPL-only, proprietary or unknown declared license in the resolved Cargo graph. This is a technical evidence review rather than legal sign-off or exact post-LTO attribution. See [docs/rust-licensing.md](docs/rust-licensing.md).

### Verification of optimized SDK

- Node 24.24.0/npm 11.21.3 and Node 26.15.1/npm 12.2.2 (Linux, separately provisioned headless Chromium): full `npm run verify` PASS on both.
- 36/36 standalone tests: PASS, including three new license/provenance tests.
- Real npm tarball installed in independent consumer; runtime assets and exact optimized WASM bytes served correctly: PASS.
- Standalone real offline WASM runtime, documented local browser example, and disconnected live network example loading: PASS.
- npm audit reported zero known npm dependency vulnerabilities. This does not scan Rust vulnerabilities.
- A live public-network test of this **optimized** artifact was not performed. The prior successful Mac network result covers the old unoptimized artifact only. Maintainer should rerun `npm run test:network` with the optimized SDK before release.

No npm publication or GitHub push. The package remains private for final legal/compliance and deployment review.

## Test infrastructure hardening

The prior optimized-build reports remain historical evidence. This revision changes test tooling and the static example server only. On Node 22.16.0 / npm 10.9.2 (outside the supported engine range), all 40 standalone tests and the independent npm tarball contract passed. The four added tests cover bounded operations, continued cleanup after errors/timeouts, active HTTP socket closure and idempotence, and child-process failure/SIGINT exit status. Syntax checks passed for both browser contracts. Dependency installation was blocked by registry DNS resolution, so Prettier, Playwright, npm audit and supported Node 24/26 verification were not rerun. Run `npm ci`, `npm run format`, `npm run verify`, and `npm run test:network` locally. The previous intermittent hang was not reproduced; the changes address plausible cleanup failure modes. A timeout does not cancel native work; browser teardown and a process watchdog are fallbacks, not guarantees of native shutdown. Live network tests remain opt-in.
