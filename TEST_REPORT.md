# Verification — 0.1.0 staging, 25 December 2026

> Earlier sections below are historical observations from prior candidates. The current policy and identity are recorded in the final simplification section: upstream RustSec auditing is optional, not a publication gate; the intended repository and npm scope are now personal.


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

## Maintainer verification on macOS — 25 December 2026

The maintainer supplied terminal output from the hardened, optimized SDK checkout after running `npm ci`, `npx playwright install chromium`, `npm run format`, and `npm run verify && npm run test:network`. Earlier output identified Node 26.0.0; exact Node/npm/OS minor version was not printed in this last run, so no additional version identification is assumed.

- Locked install: three packages installed and zero npm vulnerabilities reported.
- Prettier: PASS after formatting four changed hardening files.
- 40/40 standalone tests: PASS, including license evidence, provenance, all four hardening regressions, original record and lifecycle tests.
- Actual installed npm tarball, example imports and served WASM bytes: PASS.
- Playwright: standalone real offline WASM runtime, documented local example and disconnected live example load: PASS; browser and HTTP server cleanup completed.
- npm audit: zero known vulnerabilities at the time of the run.
- Real public-network contract: independent reader retrieved initial revision; after 30 seconds for watch reconciliation, matching native watch change arrived without reader polling; independent reader retrieved updated revision; reader/publisher stopped, browser and HTTP server closed; final PASS and return to shell. This addresses the previously missing optimized SDK live verification and observed teardown concern.

These are maintainer-reported observations, not a local replay or independent attestation of the Mac binary hash. The hardened source archive supplied for this release preparation retains its exact optimized binary and license evidence; no new native build was performed.

## Final release preparation — 25 December 2026

Publication is blocked, regardless of functional test success.

- Official cargo-audit 0.23.0, complete upstream lockfile (665 packages), 1,691 RustSec advisories in snapshot commit bc59f0e1a3b483937cc168f612e1fee83e0216ec: five vulnerabilities, 27 informational warnings. Fresh live database fetch reproduced all findings. Three affect the WASM normal graph; two are workspace-only. No ignored advisories. An initial crates.io index update failed; the terminal rerun with the previously verified Rust/Cargo 1.95.0 toolchain in PATH and its Cargo home updated the index and reported no yanked findings or index-check errors. See [RustSec review](security/RUSTSEC_REVIEW.md) and its machine-readable snapshot.
- Five added regression checks cover publication gating, approval/metadata validation, exact snapshot-to-lockfile binding, malformed/filtered audit results, and incomplete yanked checks. No change to public runtime API or vendor bytes. Exact hash comparison of all 413 runtime source, vendored SDK and third-party files against the supplied archive passed.
- Linux clean locked npm install with scripts disabled: PASS. Node 24.24.0/npm 11.21.3 and Node 26.15.1/npm 12.2.2 were used for verification with separately provisioned Chromium. The final complete verification pipeline passed on both Node/npm combinations: 45/45 tests, Prettier, actual installed npm tarball, all three offline browser checks and orderly cleanup, and zero npm advisory findings. Final results are retained in the release-prefixed logs. No new application runtime dependencies.
- Normal directory prepublication command intentionally exits nonzero; explicit approval gate also exits nonzero. Rust gate intentionally exits nonzero because of the advisories. No npm publish or GitHub push was attempted.
- Workflow YAML was parsed locally and action references checked against their official GitHub tag refs; no hosted runner, GitHub environment/repository rules, npm scope ownership, registry package availability, OIDC trust exchange or provenance attestation was exercised. Trusted publishing requires separately configured external settings; initial unpublished package bootstrap is addressed in the release procedure.
- Limitations: no renewed live network test from this Linux environment; no new cross-browser/device performance test, reachability analysis, security/cryptographic audit, native build or external licensing opinion. npm zero-vulnerability output does not cover Rust. A successful functional test does not constitute a release approval.

## Simplified personal release candidate — 25 December 2026

Current package: `@felixsand/veilid-wasm-runtime` 0.1.0. Intended repository: `https://github.com/felixsand/veilid-wasm-runtime`. No remote change, repository transfer or publication was performed. The package remains private pending normal maintainer authorization and source availability. This supersedes the earlier RustSec release-block policy: upstream security reviews are optional; npm dependency audit and SDK integrity remain in verification. The earlier dated advisory evidence is retained in the source repository and disclosed in SECURITY.md, not treated as remediated.

### Distribution size (actual npm pack, Node 24.24.0/npm 11.21.3)

| Metric | Previous release preparation | Simplified personal candidate | Reduction |
| --- | ---: | ---: | ---: |
| Compressed tarball bytes | 6,943,414 | 2,733,628 | 60.63% |
| npm unpacked bytes | 14,699,166 | 8,855,304 | 39.76% |
| Files | 470 | 54 | 88.51% |

The full source ZIP intentionally retains all individual evidence and archives; the above compares actual npm tarballs, not source ZIPs or browser transfer sizes. See the before/after npm pack JSON manifests in verification/ for exact measurement and file lists. The npm package retains the original WASM, JS, declarations, first-party sources and consumer examples, static assets helper, consumer guides, licenses, and two provenance records. The upstream source archive and individual crate source archives are external to the npm package but retained in the matching source repository and linked by version/hash. The original Rust standard-library copyright HTML is included unchanged.

The consolidation mapped all 207 reviewed packages, 378 distinct notice file paths (including sysroot license texts) to 157 unique byte-identical texts. Four workspace crates reference the upstream MPL license supplied in vendor and the source archive. Build-only notices were conservatively retained because generated code may carry them. No original evidence was deleted or altered. This is a consolidation of the existing review, not a fresh legal assessment or assurance that every source-file-specific copyright was captured.

### Verification

- Clean locked npm install with scripts disabled on Node 24.24.0/npm 11.21.3: PASS.
- Final `npm run verify` on Node 24.24.0/npm 11.21.3 and Node 26.15.1/npm 12.2.2: PASS. Each uses separately provisioned Chromium on Linux; 42/42 deterministic tests, formatting, actual installed tarball/consumer example and WASM bytes, real offline browser contracts and cleanup, npm audit (0 vulnerabilities reported). All 40 original functional/integrity regressions remain; five now-obsolete custom approval/RustSec gate tests were replaced with two relevant consolidation/release policy tests.
- Consolidation regeneration `node tools/consolidate-licenses.mjs --check`: PASS, exact generated bytes. Installed tarball notice files and sysroot HTML checked byte-for-byte; source archives, full evidence and maintainer artifacts confirmed absent from npm.
- All 413 original files under src/, vendor/ and third_party/ compared byte-for-byte against the previous release preparation ZIP: PASS. WASM SHA-256 `2374bb5ed0d7efa31ad7fcc7c27075cf7a63210acd440a4a25fd426557c84f0b`; 6,730,243 bytes. Exported API and optimized SDK unchanged. Consumer import namespace changes from the former organizational scope to the personal scope, as requested.
- Both GitHub workflow YAML files parsed locally; existing SHA-pinned actions retained; explicit new owner/tag, private flag, npm verification, OIDC environment and exact tarball digest policy checked. No workflows actually run on GitHub.
- The previous successful macOS live network run remains relevant to the identical binary/runtime; no new live-network test, native build, RustSec scan or security certification was attempted in this simplification.

### Verification limitations

The intended public source tag and the new repository are not assumed to be available yet. Before publishing, verify ownership/transfer rights, personal npm scope access, exact-source accessibility (including MPL archives and any modifications), existing package/version availability, and trusted-publisher/environment configuration. GitHub hosted CI, OIDC and provenance have not been executed. The protected environment and trusted publishing must be configured by the account owner. A first publication may require the separate npm bootstrap described in the release guide.

This is not legal advice, an exhaustive copyright/linker audit, a browser/device performance test, or a fresh security review of Veilid. No changes were pushed and nothing published. The npm audit result applies to npm dependencies only.
