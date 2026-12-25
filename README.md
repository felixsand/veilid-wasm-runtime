# Veilid WASM Runtime

A small, application-independent browser runtime for the stock Veilid WASM SDK. It handles SDK loading, node initialization, readiness, browser leases, typed DHT record operations, watch ownership and content-addressed asset generation.

**Release candidate (0.1.0).** Intended npm name: `@celemiab/veilid-wasm-runtime`. Repository: [celemiab/veilid-wasm-runtime](https://github.com/celemiab/veilid-wasm-runtime). Licensed under [MPL-2.0](LICENSE). Registry publication remains disabled pending release and third-party compliance checks. The bundled upstream Veilid SDK remains MPL-2.0; see [third-party notices](THIRD_PARTY_NOTICES.md).

## Quick start

Node.js 24 or 26 LTS and npm 11 are required for development. The browser runtime does not need Node in production.

```sh
npm ci
npm test
npx playwright install chromium
npm run verify
npm pack
```

Install the generated tarball with `npm install /path/to/celemiab-veilid-wasm-runtime-0.1.0.tgz`. An npm registry release is not required for local development.

## API boundary

- `createSdkLoader()`: load the pinned SDK and stream the WASM response on demand; retry a failed load.
- `VeilidNode`: share in-flight startup, configure and attach a core, check public Internet readiness, track timings, and retain an exclusive lease until the core shuts down. Supply a stable program name and namespace and choose when to stop. A single WASM module instance owns one native core.
- `DhtAdapter`: typed VLD0 record creation/open/close, key operations, read and queue/publish with exact local sequence verification. Inject application-specific encode/decode functions. These must preserve your application protocol and authentication requirements. Logical values must be JSON serializable. A queued or locally settled write is not a remote receipt.
- `WatchRegistry`: maintain one registration per record, retry with bounded backoff and invalidate the old session on close. If a native registration remains outstanding, stop the core before reusing its namespace. Cancelled or stale callbacks must not reach a new session.
- `browserLease` and `coordinateBrowserLease`: native local Web Locks and idle-holder coordination (no application traffic); supply application-specific lock names and channel.
- `packageVeilidAssets` from `@celemiab/veilid-wasm-runtime/static-assets`: provide a hash-based emitter; receive final relative references for the SDK, WASM and independent browser runtime graph. See [BUILD.md](BUILD.md).

No React, framework, backend, workspace state, invitation format, application encryption domains, brand assets or application persistence policy are included. Uses official Veilid 0.6.0 with default features and default safe routing (no direct messaging or safety override).

## Verification

`npm run verify` runs deterministic adapter and lifecycle tests, pristine SDK provenance, a real offline Chromium WASM contract, and the dependency vulnerability gate. It does not measure live Internet routing, mobile performance or participant capacity. `npm run deps:outdated` reports version freshness separately from vulnerabilities.

## License

The first-party runtime, tests and tooling are licensed under the [Mozilla Public License 2.0](LICENSE) (SPDX: `MPL-2.0`). The bundled Veilid SDK and upstream archive retain their original licensing and attribution; other third-party components retain their respective licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The source form of the runtime is included in `src/` and `tools/`; the upstream Veilid 0.6.0 source archive is included in `third_party/`. These are distributed with the npm package. See [BUILD.md](BUILD.md) for reproduction instructions and source-availability obligations when distributing browser assets.

MPL-2.0 permits integration with independently licensed applications, including proprietary applications. When distributing MPL-covered code, preserve its applicable notices and make the corresponding covered source (including distributed modifications) available under MPL-2.0. Other, separate files that do not contain MPL-covered code may retain their own licenses. For additional guidance, consult the [Mozilla MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).
