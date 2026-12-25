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

# The original supplied baseline was built without wasm-opt. Allow an explicit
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

if [[ "$#" == 0 ]]; then
    # Some builds print a commit identifier after the major version.
    if ! [[ "$(wasm-opt --version)" =~ ^wasm-opt\ version\ $BINARYEN_VERSION($|[[:space:]]) ]]; then
        echo "Install Binaryen $BINARYEN_VERSION first." >&2
        exit 1
    fi
fi
target_libdir="$(rustc --print target-libdir --target wasm32-unknown-unknown)"
if ! compgen -G "$target_libdir/libstd-*.rlib" > /dev/null; then
    echo "Install the wasm32-unknown-unknown target for Rust $RUST_VERSION." >&2
    exit 1
fi

# 2. Extract into a fresh build directory to avoid stale source or artifacts.
mkdir -p "$ROOT/build"
source_dir="$(mktemp -d "$ROOT/build/veilid-upstream-XXXXXX")"
tar -xzf "$ARCHIVE" -C "$source_dir" --strip-components=1

# Remove environment overrides that could alter upstream build settings.
unset RUSTFLAGS CARGO_ENCODED_RUSTFLAGS CARGO_TARGET_DIR CARGO_BUILD_TARGET CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS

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
for (const feature of ['enable-protocol-wss', 'enable-protocol-webtransport', 'enable-crypto-vld0']) {
  assert(features.includes(feature), feature);
}
assert(!features.some((feature) => feature.startsWith('footgun-') || feature === 'mock-api'));

console.log('Verified upstream features:', features);
JS

# 5. Measure and stage the fully generated SDK before replacing the old one.
mode=upstream-optimized
if [[ "$#" != 0 ]]; then mode=upstream-unoptimized; fi
node "$ROOT/tools/sdk-build-info.mjs" "$sdk_dir" "$ROOT/vendor/veilid_wasm_bg.wasm" \
    "$source_dir/sdk-build.json" "$mode"

# Keep a rollback copy in the ignored build directory. No upstream files are
# patched or selectively copied; install the complete generated package.
cp -R "$sdk_dir" "$source_dir/vendor"
(
    cd "$source_dir"
    find vendor -type f -print0 | sort -z | xargs -0 sha256sum
) > "$source_dir/vendor-sha256.txt"
printf '%s  %s\n' "$ARCHIVE_SHA256" "third_party/veilid-v$VEILID_VERSION.tar.gz" > "$source_dir/upstream-sdk-sha256.txt"
cat "$source_dir/vendor-sha256.txt" >> "$source_dir/upstream-sdk-sha256.txt"

cp "$ROOT/third_party/upstream-sdk-sha256.txt" "$source_dir/upstream-sdk-sha256.previous.txt"
if [[ -f "$ROOT/third_party/sdk-build.json" ]]; then
    cp "$ROOT/third_party/sdk-build.json" "$source_dir/sdk-build.previous.json"
fi
mv "$ROOT/vendor" "$source_dir/vendor-previous"
mv "$source_dir/vendor" "$ROOT/vendor"
cp "$source_dir/sdk-build.json" "$ROOT/third_party/sdk-build.json"
cp "$source_dir/upstream-sdk-sha256.txt" "$ROOT/third_party/upstream-sdk-sha256.txt"

echo "Upstream SDK installed. Previous vendor retained at $source_dir/vendor-previous."
echo "Run npm run verify and the opt-in npm run test:network before accepting the regenerated artifacts."
echo "Review the pinned Rust license evidence using tools/rust-license-review.py and --source $source_dir."
