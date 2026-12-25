# 0.1.0 — release candidate

Prepared 25 December 2026. **Not published.**

## Initial release highlights

- Independent browser-first, ESM-only Veilid WASM 0.6.0 runtime with zero declared production npm dependencies.
- SDK loading, node lifecycle/routing readiness, browser lease coordination, generic DHT record operations, offline queue and watch ownership helpers.
- Typed public API, immutable static asset packaging, English consumer guides, and independent local/watch/two-peer examples.
- Optimized upstream WASM: 6,730,243 bytes (39.7% smaller than the same-build unoptimized SDK); original source, generated JS and declarations, default transport features and MPL-2.0 licensing evidence retained.
- Bounded test execution and teardown; the maintainer's macOS run passed 40 deterministic tests, packaged-consumer and real offline browser contracts, npm advisory check, two independent live peers and matching native watch notification without polling.

## Known limitations and release status

The npm artifact is slimmed to consumer files, consolidated notices and compact SDK provenance. Full source and evidence remain in the matching repository. Upstream Veilid is beta; the dated RustSec findings remain disclosed in [SECURITY.md](SECURITY.md) and the full source history, but are no longer a release gate. The SDK remains unchanged. This candidate has not been published; the private flag remains enabled until standard maintainer authorization, source availability and verification are confirmed. See [license evidence](docs/rust-licensing.md) and [source availability](THIRD_PARTY_NOTICES.md).

A DHT write's local confirmation is not a remote receipt. Live public routing, watch registration and notifications can depend on the network; tests are not a guarantee of reliability or delivery. The browser runtime does not prescribe an application architecture or claim a cryptographic/security audit.
