# Release verification — 0.4.0

Verified 27 December 2026 on Linux.

## Results

| Check | Result |
| --- | --- |
| `npm run verify` — Node 24.24.0, npm 11.21.3 | **Pass**, 80/80 tests, formatting, strict compilation, installed-package contract, real offline Chromium, audit |
| `npm run verify` — Node 26.15.1, npm 11.21.3 | **Pass**, same 80/80 tests and gates |
| Clean source checkout: `npm ci --ignore-scripts`, `npm run build`, `npm pack` | **Pass** |
| Installed npm tarball using ESM JavaScript without TypeScript installed | **Pass** |
| Installed npm tarball: strict TypeScript consumer examples and negative compile assertions | **Pass**, including checking declarations, with `ESNext.Disposable` |
| Public package root exports | **Pass**, all 26 original runtime exports preserved; advanced, sdk and static-assets subpaths tested |
| SDK integrity and upstream source/license evidence | **Pass**, unchanged Veilid 0.6.0 and WASM |
| Content-addressed graph, reproducible emission, resolvable local imports and served WASM bytes | **Pass** |
| Native offline member credentials, SMPL record, member write/read, observer, lifecycle | **Pass**, real Chromium 158.0.8127.0 |
| npm dependency audit | **Pass**, zero vulnerabilities reported on both Node versions |
| Advanced live two-peer network contract | **Not passed**: public Internet routing readiness timed out before DHT operations; cleanup status assertion also failed following startup error |
| Managed live two-peer network contract | **Not passed**: public Internet routing readiness timed out before DHT/private-route operations |

The browser download normally supplied by Playwright was unavailable in this environment. An independently installed Chromium executable was used via `CHROME_BINARY`; this was not added to the package dependencies. The live tests were attempted using that browser and were not weakened, skipped, or represented as a pass. Public network access is restricted in this environment; the precise cause of the readiness failure was not independently isolated. Neither test established live interoperability.

## Changes and regression coverage

- Strict TypeScript library implementation and Node asset helper, compiled to ESM JS with generated declarations. No compiler or npm runtime dependency is needed by applications.
- Diagnostic decimal/number normalization, zero vs unknown, invalid and unsafe integers, allowlisted attachment state, explicit managed refresh and coalescing; no identifiers or secret values in snapshots.
- Managed and advanced member credentials, native wrapper cleanup, lifecycle checks and an actual SDK SMPL member record workflow.
- Static asset graph now reads the compiled runtime. Tests cover two quote styles, missing/duplicate references and deterministic emission.
- Public API and existing SDK contracts retained. Original 76 deterministic tests plus four new tests pass. JavaScript tests and examples remain intentional consumer examples; the vendor source is unchanged.

## Release artifact

`felixsand-veilid-wasm-runtime-0.4.0.tgz` was produced via npm pack from a clean source checkout.

SHA-256: `c501bbd9b107f732abd89c786f303b72bdfc6d4b14ff6b7956da312793343a65`

The source archive excludes node_modules and generated dist/ and static-assets outputs; regenerate them with the commands below. The npm tarball contains compiled JavaScript, declarations, TypeScript source, documentation and the SDK, and needs no install hook or compiler.

## Reproduce the standard release gate

```sh
npm ci
npx playwright install chromium
npm run verify
npm pack
```

On Linux, use `npx playwright install --with-deps chromium` if system dependencies are missing. Run the above on both supported Node versions. Then run the opt-in live tests using an unrestricted network that permits upstream Veilid transports:

```sh
npm run test:network
npm run test:managed-network
```

**Do not publish until both live tests pass.** Validate downstream application builds and integration before upgrading the applications. See [live-network.md](docs/live-network.md) and [BUILD.md](BUILD.md). Local write evidence never implies remote freshness, delivery or an application receipt.
