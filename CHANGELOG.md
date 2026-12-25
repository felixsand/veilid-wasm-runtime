# Changelog

## 0.1.0 (release candidate)

- Extracted the stock Veilid WASM 0.6.0 distribution, build provenance, lazy loader, node lifecycle, browser leases, generic VLD0 record adapter and watch registry into a separate npm package.
- Independent test suite, immutable static asset helper and Node 24 LTS verification.
- Adopted MPL-2.0 for the first-party runtime, tests and tooling; added source headers, root license, npm metadata and distribution guidance.
- Registry publication remains disabled pending final release and third-party compliance review.
- Expanded English consumer documentation, public JSDoc/type declarations and independent examples. Added packaged-consumer and example tests; configured a Node 24/26 CI matrix.
- Removed historical downstream-specific SDK checks while retaining source integrity, SDK version and upstream feature checks.
- Added an opt-in two-peer live DHT publication, retrieval and native watch example, plus isolated browser-context integration contract.
- Added the locked WASM Rust dependency licensing inventory, license and source evidence, reproducible collector, and checksum/packaging verification tests. Added SDK build provenance and size reporting; kept publication disabled pending final compliance review.
- Rebuilt the locked upstream SDK from source and applied the official Binaryen 134 release optimization pass; the WASM decreased by 39.7% raw and 18.0% gzip versus the same-build unoptimized output. Preserved all generated JavaScript and declaration files and default SDK features.

### Test infrastructure hardening (unreleased)

- Close browser before the static HTTP server; explicitly close active HTTP connections.
- Bound contract execution and each cleanup step, report cleanup errors and interruption exit codes, and log cleanup progress.
- Add four regression tests for shutdown and timeout behavior; bound npm packaging subprocesses.
- Preserve the optimized upstream SDK and licensing evidence unchanged.
