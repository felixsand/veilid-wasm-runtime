# Architecture

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

Consumer browser → runtime ES modules → vendored upstream SDK (JS/WASM) → Veilid network.

- createSdkLoader: one memoized SDK initialization per loader, retry failed initialization.
- VeilidNode: native core startup, attachment/readiness, leases, timing, teardown.
- DhtAdapter: typed keys, codecs, DHT operations, in-process record and publication bookkeeping.
- WatchRegistry: watch intent, registration ownership and bounded retry decisions.
- browserLease / coordinateBrowserLease: optional same-origin browser coordination.
- static-assets: Node-only deployment helper; no browser filesystem dependency.

The runtime is framework-free. It owns neither application protocol nor identity policy, persistence schema, authorization, remote receipts, UI, or business logic. It hardcodes the VLD0 cryptographic kind and is pinned to Veilid 0.6.0. Upstream code is vendored as generated output; the first-party layer is kept separate. The consumer must manage concurrency and lifecycle boundaries, and verify live-network behavior in its deployment.
