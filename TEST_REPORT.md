# Test report — 0.3.0

Verified 26 December 2026 on Linux.

| Check | Result |
| --- | --- |
| `npm run verify` — Node 24.24.0, npm 11.21.3 | Pass: all 76 tests, formatting, package, browser and audit |
| `npm run verify` — Node 26.15.1, npm 11.21.3 | Pass: all 76 tests, formatting, package, browser and audit |
| Installed npm tarball, entry points and content-addressed WASM graph | Pass |
| Actual offline Chromium WASM, managed observation, scheduler, diagnostics and teardown | Pass |
| Strict TypeScript consumer examples | Pass |
| SDK checksums, upstream features and Rust license evidence | Pass |
| npm dependency audit | 0 vulnerabilities reported |


## Reproduce the standard release gate

Use Node.js 24 or 26 and npm:

```sh
npm ci
npx playwright install chromium
npm run verify
npm pack --dry-run
npm pack
```

On Linux, use `npx playwright install --with-deps chromium` if system dependencies are missing. Verification here used independently installed headless Chromium 158.0.1 via `CHROME_BINARY`. The two live-network checks use independent browser peers; run on a network that permits upstream Veilid transports:

```sh
npm run test:network
npm run test:managed-network
```

Both live tests must pass before publishing. See [live-network.md](docs/live-network.md). Test the opt-in parallel local lane on a representative network/browser before enabling it in production. No remote freshness, delivery or application receipt is inferred from local results.

## Scope

All 63 prior regression tests are retained, plus 13 new scheduling, observation, wake, diagnostics and managed lifecycle tests. The standard verification suite, npm package contract and browser contract passed on both Node majors. No production dependencies were added. The vendored SDK, upstream source archive and licensing evidence remain unchanged; no Rust rebuild or independent upstream security certification was performed.
