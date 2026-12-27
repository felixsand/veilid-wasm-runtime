# Changelog

## 0.4.1

### Fixed

- Excluded compiler-generated static asset tooling from
  Prettier formatting and Git source control.
- Preserved generated tooling in the published npm package.
- Resolved recurring formatting failures after build and
  packaging operations.

## 0.4.0

- Migrated first-party library and Node static asset helper to strict TypeScript; generate declarations from the implementation. Published consumers continue to use standard ESM JavaScript, with zero production dependencies.
- Normalize decimal-string and numeric peer counts, retaining zero and reporting invalid or unavailable values as null. Expose an allowlisted attachment state and managed explicit attachment refresh.
- Add generic `records.createMember()` and advanced `DhtAdapter.createMember()` for local member credential generation with native wrapper cleanup.
- Emit the compiled browser module graph, retaining the pinned SDK/WASM and existing public package entry points.
- Extend installed-package JavaScript/TypeScript consumer checks and real offline native member-record tests.

## 0.3.0

- Configurable DHT operation scheduling: bounded cross-record concurrency, priority with fairness, opt-in overlapping cache reads during network read/watch.
- Managed reactive record observation and an advanced composition helper; bounded recovery, monotonic accepted sequences, callback validation and automatic teardown.
- Optional browser wake handling and aggregate diagnostics; no secrets or arbitrary diagnostic labels.
- Preserve 0.2.x API and default per-record FIFO behavior; unchanged upstream WASM and zero production dependencies.
- Added deterministic race/lifecycle tests, real offline browser observation and installed-package checks.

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
