# Troubleshooting

| Symptom | Actions |
|---|---|
| WASM unavailable / dynamic import fails | Check asset paths, HTTP status, JavaScript and WASM MIME, cache consistency; reload matching assets. |
| Core already running / another tab busy | Use one core per module and namespace lease; close old tab or await shutdown. Do not steal a lock. |
| Public routing not ready | Use supported transport and secure context, upstream bootstrap defaults; check network restrictions. Retry ready on the existing core. |
| Private-route allocation returns TryAgain | Managed creation retries automatically (five total attempts by default). If exhausted, check connectivity/readiness and try again later; DHT readiness is not proof of route reachability. [Retry options](managed-api.md#private-route-allocation-retries). |
| Local read null | Check record is open, correct subkey/schema and whether value was installed; force network read only when ready. |
| Publication pending | Preserve the key and logical value; retry the same operation once transient conditions resolve. Do not expose an unconfirmed candidate as accepted. |
| Watch not registered | Check backoff eligibility, native return value, range and core readiness. Register again only when eligible. |
| Invalid DHT record key | Use full capability returned by ensure; bare public key is not a full RecordKey. |
| Build missing Rust or wasm-bindgen | See BUILD.md and use rustup with repository toolchain pin; normal npm consumption needs no Rust build. |

Do not include raw capabilities or writer keypairs in issue reports. Include version, browser, operating system, sanitized error and reproducible steps. The test suite is not a live-network performance guarantee.

For TypeScript errors involving Symbol.dispose in upstream declarations, add ESNext (or appropriate disposable library types) alongside DOM and DOM.Iterable to your TypeScript lib configuration. Do not edit the vendor declarations. See the TypeScript example for the verified command.
