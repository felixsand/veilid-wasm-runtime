# Changelog

## 0.2.0

- Managed client, explicit session ownership, typed record handles, safe local write evidence, subscriptions and private-route messaging.
- Bounded private-route allocation retries for upstream TryAgain, exponential backoff and shutdown-safe cleanup; no automatic message retries.
- Optional JSON and binary codecs; explicit advanced and SDK entry points.
- Existing 0.1.0 exports and upstream optimized Veilid 0.6.0 SDK preserved.
- New regression and real-browser coverage. No additional runtime dependencies.

## 0.1.0

- Initial independent browser runtime for Veilid WASM 0.6.0, with no production npm dependencies.
- SDK loading, node lifecycle, routing readiness, browser leases, typed DHT record operations, offline queue handling and watch coordination.
- Immutable static asset helper, TypeScript declarations, consumer guides and independent examples.
- Optimized upstream WASM built without Rust source changes; 6,730,243 bytes (39.7% smaller than the equivalent unoptimized build).
- Local and live two-peer integration tests, including native watch notifications without polling and bounded shutdown.
- MPL-2.0 first-party licensing, consolidated third-party notices and corresponding source in the repository.

Veilid is upstream beta software. A local DHT write confirmation is not a remote receipt; network availability and delivery are not guaranteed. See the [security notes](SECURITY.md) and [record semantics](docs/records.md).
