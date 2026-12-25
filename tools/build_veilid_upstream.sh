#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
#
# Build a pinned, unmodified Veilid WASM SDK from upstream source.
# Verify the SDK before replacing the vendored package and recording its hashes.

set -euo pipefail

# Pinned upstream release and required build tools.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VEILID_VERSION="0.6.0"
RUST_VERSION="1.95.0"
WASM_BINDGEN_VERSION="0.2.121"
BINARYEN_VERSION="134"
ARCHIVE="$ROOT/third_party/veilid-v$VEILID_VERSION.tar.gz"
ARCHIVE_SHA256="b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587"

# The checked-in baseline was built without wasm-opt. Allow an explicit
# reproduction mode while keeping upstream optimization on for future releases.
BUILD_ARGS=(release --locked)
if [[ "${1:-}" == "--no-wasm-opt" && "$#" == 1 ]]; then
    BUILD_ARGS+=(--no-wasm-opt)
elif [[ "$#" != 0 ]]; then
    echo "Usage: $0 [--no-wasm-opt]" >&2
    exit 2
fi

# 1. Verify the source archive and required toolchain.
printf '%s  %s\n' "$ARCHIVE_SHA256" "$ARCHIVE" | sha256sum -c -

if [[ "$(rustc --version)" != "rustc $RUST_VERSION "* ]]; then
    echo "Install Rust $RUST_VERSION and its wasm32-unknown-unknown target first." >&2
    exit 1
fi

if [[ "$(wasm-bindgen --version)" != "wasm-bindgen $WASM_BINDGEN_VERSION" ]]; then
    echo "Install wasm-bindgen-cli $WASM_BINDGEN_VERSION first." >&2
    exit 1
fi

if [[ "$#" == 0 && "$(wasm-opt --version)" != "wasm-opt version $BINARYEN_VERSION" ]]; then
    echo "Install Binaryen $BINARYEN_VERSION first." >&2
    exit 1
fi

# 2. Extract into a fresh build directory to avoid stale source or artifacts.
mkdir -p "$ROOT/build"
source_dir="$(mktemp -d "$ROOT/build/veilid-upstream-XXXXXX")"
tar -xzf "$ARCHIVE" -C "$source_dir" --strip-components=1

# Remove environment overrides that could alter upstream build settings.
unset RUSTFLAGS CARGO_ENCODED_RUSTFLAGS CARGO_TARGET_DIR

# 3. Run the official upstream build script with default features.
# --locked uses the pinned Cargo dependencies.
# The upstream release build runs its standard wasm-opt optimization pass.
(
    cd "$source_dir/veilid-wasm"
    ./wasm_build_js.sh "${BUILD_ARGS[@]}"
)

sdk_dir="$source_dir/veilid-wasm/pkg"

# 4. Load the generated SDK and check its version and public API.
# Confirm the pinned SDK version before replacing the current SDK.
node --input-type=module - "$sdk_dir" "$VEILID_VERSION" <<'JS'
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const [sdkDir, expectedVersion] = process.argv.slice(2);
const sdk = await import(pathToFileURL(sdkDir + '/veilid_wasm.js'));

await sdk.default({
  module_or_path: await fs.readFile(sdkDir + '/veilid_wasm_bg.wasm'),
});

assert.equal(sdk.veilidClient.versionString(), expectedVersion);

const features = sdk.veilidClient.features();
assert(!features.includes('footgun-nodeid-target'));

console.log('Verified upstream features:', features);
JS

# 5. Replace the old SDK with the complete, unchanged upstream build output.
# This includes the WASM binary, JavaScript bindings, types and license.
rm -rf "$ROOT/vendor"
cp -R "$sdk_dir" "$ROOT/vendor"

# 6. Record hashes for the source archive and every vendored file.
# Sort relative paths for a consistently ordered integrity manifest.
(
    cd "$ROOT"
    {
        sha256sum "third_party/veilid-v$VEILID_VERSION.tar.gz"
        find vendor -type f -print0 | sort -z | xargs -0 sha256sum
    } > third_party/upstream-sdk-sha256.txt
)

echo "Upstream SDK installed unchanged. Run npm run verify before accepting the regenerated artifacts."
