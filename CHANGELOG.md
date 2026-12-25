# Changelog

## 0.1.0

- Initial independent browser runtime for Veilid WASM 0.6.0, with no production npm dependencies.
- SDK loading, node lifecycle, routing readiness, browser leases, typed DHT record operations, offline queue handling and watch coordination.
- Immutable static asset helper, TypeScript declarations, consumer guides and independent examples.
- Optimized upstream WASM built without Rust source changes; 6,730,243 bytes (39.7% smaller than the equivalent unoptimized build).
- Local and live two-peer integration tests, including native watch notifications without polling and bounded shutdown.
- MPL-2.0 first-party licensing, consolidated third-party notices and corresponding source in the repository.

Veilid is upstream beta software. A local DHT write confirmation is not a remote receipt; network availability and delivery are not guaranteed. See the [security notes](SECURITY.md) and [record semantics](docs/records.md).
