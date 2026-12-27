# Contributing

Make small, independently testable changes. Use Node 24 or 26, `npm ci`, and `npm run verify`. Add regressions for changes to lifecycle, record semantics and ownership; use synthetic keys and values only. Keep the public API application-independent.

## Licensing

Contributions to first-party code are submitted under the [Mozilla Public License 2.0](LICENSE). By submitting a contribution, you confirm that you have the right to contribute it under those terms. Add `SPDX-License-Identifier: MPL-2.0` using the appropriate comment syntax to new first-party source files. Preserve existing license and copyright notices. Identify third-party code and its applicable license before incorporation; do not relicense upstream or other third-party material.

Do not change generated SDK files or their hashes by hand. Preserve the upstream license and corresponding source, and update provenance only through the documented build and review process.

Use strict TypeScript for first-party library changes; keep generated JavaScript and declaration files out of version control. Update source types and the implementation together. Keep JS contract tests and examples to verify that library consumers do not require TypeScript. Never modify vendored SDK output as part of first-party refactoring. Run `npm run typecheck` and `npm run verify` before submitting changes.
