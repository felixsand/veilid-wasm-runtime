# Architecture

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

Consumer browser → runtime ES modules → vendored upstream SDK (JS/WASM) → Veilid network.

First-party TypeScript under `src/` compiles to `dist/` JavaScript and declarations. The Node asset emitter reads this compiled graph; the browser never loads TypeScript or Node build utilities. Public entry points are root, advanced, sdk and static-assets.

- createSdkLoader: one memoized SDK initialization per loader, retry failed initialization.
- VeilidNode: native core startup, attachment/readiness, leases, timing, teardown.
- DhtAdapter: typed keys, codecs, DHT operations, in-process record and publication bookkeeping.
- OperationScheduler: per-bare-record FIFO, optional bounded priority scheduling and local-read overlap; drains before record teardown.
- observeRecord: watch-derived values, bounded cache and forced-read recovery, sequence deduplication and caller-owned acceptance.
- watchBrowserLifecycle: opt-in browser wake notifications; managed client reconciles attachment, existing watch intent and observations.
- getDiagnostics: aggregate, allowlisted runtime and managed lifecycle counters, excludes identifiers and payloads.
- WatchRegistry: watch intent, registration ownership and bounded retry decisions.
- browserLease / coordinateBrowserLease: optional same-origin browser coordination.
- static-assets: Node-only deployment helper; no browser filesystem dependency.

The runtime is framework-free. It owns neither application protocol nor identity policy, persistence schema, authorization, remote receipts, UI, or business logic. It hardcodes the VLD0 cryptographic kind and is pinned to Veilid 0.6.0. Upstream code is vendored as generated output; the first-party layer is kept separate. The consumer must manage concurrency and lifecycle boundaries, and verify live-network behavior in its deployment.
