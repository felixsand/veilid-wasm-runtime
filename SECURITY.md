# Security

This independent project maintains the JavaScript runtime, browser integration, packaging and SDK integrity. Veilid is upstream beta software; its Rust implementation, networking protocol, cryptography and transitive dependencies are maintained by the Veilid project. We do not independently certify upstream security or make upstream RustSec scanning a condition of npm publication.

`npm audit` checks npm dependencies only; functional tests and SDK checksum verification are not an upstream security audit. Consumers should evaluate the upstream beta SDK against their own requirements before production use.

## Known upstream information

A dated 25 December 2026 review reported three `serde_json 1.0.154` advisories (RUSTSEC-2026-0649, -0650 and -0659) in the WASM build graph, plus two findings outside that graph. The SDK has not been changed and exploitability or non-applicability has not been established. The [historical review](https://github.com/felixsand/veilid-wasm-runtime/tree/v0.1.0/security) is retained in the full source repository (`security/`); it is not an active publication gate. Optional upstream scans can use [RustSec cargo-audit](https://rustsec.org/) against the pinned upstream Cargo.lock. Follow upstream releases for security fixes.

## Reporting

Report suspected runtime/integration vulnerabilities privately to the maintainers; report upstream implementation defects via the upstream project's security reporting process. Include versions, impact and a synthetic reproduction. Do not post record capabilities, protected storage, private keys or real payloads.
