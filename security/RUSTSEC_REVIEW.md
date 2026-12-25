# RustSec review — 25 December 2026

**Historical review, not current publication policy.** The review originally recommended blocking release. The maintainer subsequently scoped routine checks to the JS integration and npm dependencies; upstream RustSec is optional and not a release gate. Findings remain unresolved; the SDK remains unchanged.

## Method and scope

Official cargo-audit 0.23.0 (Linux x86_64 binary, verified against the release SHA-256) audited the unmodified upstream Cargo.lock extracted from the pinned Veilid 0.6.0 archive. The official RustSec database snapshot was retrieved from commit [bc59f0e](https://github.com/RustSec/advisory-db/commit/bc59f0e1a3b483937cc168f612e1fee83e0216ec), dated 24 December 2026 UTC. Cargo-audit reported 1,691 advisories in the database, 665 packages in the lockfile, five vulnerabilities and 27 informational warnings. Exit code 1. Snapshot mode disabled the registry yanked-crate check; database git metadata was unavailable in the extracted snapshot, so the commit identity was independently obtained from GitHub and verified by fetching that commit's archive. An independent Rust semver screen corroborated the results. The snapshot records the historical review. A subsequent live cargo-audit fetch independently reported the same commit, five vulnerabilities and 27 warnings. The first terminal run could not update the crates.io index because Cargo was absent from PATH; after supplying the verified Rust/Cargo 1.95.0 toolchain and its Cargo home, a second terminal run updated the index and reported the same five vulnerabilities and 27 warnings, without a yanked finding or index error. JSON mode can suppress an index failure; the historical gate also required a successful visible terminal index check before returning success.

Findings are joined by crate name and exact version against the retained target-specific license inventory and compiler artifacts (159 WASM normal-graph and 48 additional host-only packages). Scope is a conservative build-graph attribution, not proof of post-LTO code inclusion or exploitability. Complete findings, including the 18 unsound and nine unmaintained warnings, are in [rustsec-snapshot.json](rustsec-snapshot.json).

| Advisory | Locked crate | Scope | RustSec patched requirement |
| --- | --- | --- | --- |
| [RUSTSEC-2026-0649](https://rustsec.org/advisories/RUSTSEC-2026-0649.html) | serde_json 1.0.154 | WASM normal | >=1.0.157 |
| [RUSTSEC-2026-0650](https://rustsec.org/advisories/RUSTSEC-2026-0650.html) | serde_json 1.0.154 | WASM normal | >=1.0.157 |
| [RUSTSEC-2026-0659](https://rustsec.org/advisories/RUSTSEC-2026-0659.html) | serde_json 1.0.154 | WASM normal | >=1.0.156 |
| [RUSTSEC-2026-0712](https://rustsec.org/advisories/RUSTSEC-2026-0712.html) | maxminddb 0.29.0 | Workspace only | >=0.31.0 |
| [RUSTSEC-2026-0694](https://rustsec.org/advisories/RUSTSEC-2026-0694.html) | ws_stream_tungstenite 0.15.0 | Workspace only | >=0.15.1 |

All informational matches were outside the reviewed WASM/host build graph. No host-only matches. Workspace-only does not mean safe for other upstream targets.

## Initial exposure assessment

The first two serde_json findings involve RawValue handling (validation and stack exhaustion). Compiler-artifact evidence records only the default/std features of serde_json for this build; raw_value and arbitrary_precision were not enabled. The relevant RawValue code is feature-gated in the pinned crate. These prerequisites appear absent, but no exploitability test was performed. The third finding concerns malformed UTF-8 while parsing boolean map keys. A limited source search found no obvious boolean-key map declaration in the reviewed upstream crates; this is not exhaustive and JSON parsing is present. We have not established non-reachability or security of the produced binary. No claim of non-applicability is made.

## Optional upstream follow-up

Follow official upstream fixes and update the verified SDK, source, provenance and license evidence together. The original recommendation was serde_json >=1.0.157 and review of the other lockfile findings.

To repeat the upstream check independently, extract the pinned archive in an isolated directory and run the official cargo-audit CLI against its Cargo.lock:

```sh
mkdir -p build/optional-rustsec
tar -xzf third_party/veilid-v0.6.0.tar.gz -C build/optional-rustsec
cargo audit --file build/optional-rustsec/veilid-v0.6.0/Cargo.lock
```

Install cargo-audit separately if desired. Verify the archive hash first, use a fresh advisory DB and check registry index diagnostics. A full workspace lockfile scan includes dependencies not in the target build. This command is informational and not invoked by npm or CI. See [RustSec](https://rustsec.org/) and [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit).

Limitations: advisory database coverage is not comprehensive security assurance; no fuzzing, penetration testing, crypto review, standard-library vulnerability attribution, reachability analysis, or independently reproduced optimized build this turn. No legal opinion or security sign-off is given. npm audit is separate and does not cover Rust.
