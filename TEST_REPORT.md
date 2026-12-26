# Test report — 0.2.0

Verified 25 December 2026 on Linux against the same optimized Veilid 0.6.0 SDK as the published 0.1.0 release.

| Check | Result |
| --- | --- |
| Formatting and 63 regression tests — Node 24.24.0/npm 11.21.3 and Node 26.15.1/npm 12.2.2 | Pass |
| Installed npm tarball, root/advanced/SDK imports and served WASM bytes | Pass |
| Real offline Chromium SDK and legacy/managed DHT examples | Pass |
| Managed DFLT and SMPL records, read-only reopening, member writes and local deletion | Pass |
| Private-route retry success, exhaustion, capped backoff, permanent errors and shutdown races | Pass |
| Strict TypeScript compilation of consumer examples, including route retry options | Pass |
| SDK checksums, upstream version/features and Rust license evidence | Pass |
| npm dependency audit | 0 vulnerabilities reported |
| Legacy and managed live DHT, watch, private-route messaging and request/reply | Pass on maintainer's macOS run before retry hardening; final retry revision requires a live rerun |

## Run the tests

```sh
npm ci
npx playwright install chromium
npm run verify
npm run test:network
npm run test:managed-network
```

The two live tests are opt-in. The maintainer successfully ran both against real independent peers on macOS with 0.2.0 before the retry change. The first managed run received upstream TryAgain during private-route allocation; a second run passed message delivery, request/reply and clean shutdown. This final revision adds bounded retry handling and ten corresponding regression tests. A Linux live attempt on this revision did not reach public routing within the configured 20-second startup window; cleanup completed. Run both live tests on a network that permits upstream Veilid transports before release.

The vendored SDK, upstream source archive and licensing evidence remain byte-for-byte unchanged; no Rust rebuild, upstream security audit or broad browser portability review was performed. No dependencies were added. Linux tests used the pinned npm development dependencies and separately installed headless Chromium. SDK-local settlement is not a remote receipt.
