# Test report — 0.1.0

Last verified: 25 December 2026.

## Results

| Check | Result |
| --- | --- |
| Formatting and 41 regression tests (Node 24.24.0 and 26.15.1, Linux) | Pass |
| Installed npm tarball, consumer imports and served WASM bytes | Pass |
| Real offline Chromium runtime, local DHT example and live example loading | Pass |
| SDK checksums, upstream version/features and Rust license evidence | Pass |
| npm dependency audit | 0 vulnerabilities reported |
| Live DHT across independent browser sessions (maintainer's macOS run) | Pass |

The macOS live test retrieved the initial value, received a matching native watch notification without polling, retrieved the updated value and shut down both peers and the test server cleanly. The runtime, SDK and live test have not changed since that run. The reported macOS suite had 42 tests; the removed release-policy test accounts for the difference.

## Run the tests

From the full source checkout, using Node 24 or 26:

```sh
npm ci
npx playwright install chromium
npm run verify
npm run test:network
```

The first verification command covers formatting, deterministic regressions, packaged-consumer tests, offline browser integration and npm audit. The separate network test requires public Veilid connectivity; it creates disposable records using synthetic data and waits for an actual watch notification. It is not part of routine CI because network conditions vary.

## SDK

The bundled SDK is Veilid 0.6.0 with upstream release optimization enabled. The WASM is 6,730,243 bytes. Exact build and checksum details are in [third_party/sdk-build.json](third_party/sdk-build.json).

## Limitations

Linux verification used a separately installed headless Chromium; the live-network result is from the maintainer's macOS run, not a new Linux network test. Other browsers and devices, a fresh Rust rebuild, and upstream security were not independently tested. npm audit covers npm dependencies only; see [SECURITY.md](SECURITY.md). Functional tests do not guarantee network delivery or reliability.
