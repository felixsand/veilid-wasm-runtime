# Deployment

Use HTTPS for production and loopback HTTP for development. Serve JavaScript as JavaScript and WASM with `application/wasm`. Do not use file:// for the normal loader (fetch and module loading may fail). Keep generated glue and WASM from the same SDK version. Retain the async dynamic import and relative WASM URL if bundling; test the actual deployed output, not merely the development server.

## Static hosting without a bundler

The Node-only `@celemiab/veilid-wasm-runtime/static-assets` entry exposes packageVeilidAssets. It reads the pinned SDK and runtime, rewrites JS module specifiers and the default WASM URL, and emits all runtime dependencies through your callback. It does not modify WASM bytes or the source vendor directory.

```js
import { packageVeilidAssets } from '@celemiab/veilid-wasm-runtime/static-assets';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('public/assets', { recursive: true });
const assets = await packageVeilidAssets({
  async emit(_key, filename, bytes) {
    const hash = createHash('sha256').update(bytes).digest('hex');
    const name = hash + '-' + filename;
    await writeFile('public/assets/' + name, bytes);
    return './' + name;
  },
});
console.log(assets.runtime);
```

Import the resulting runtime module from the assets directory in your browser entry; the path returned by emit is relative to each emitted module. All emitted files must be in the same directory for this pattern. Hash final contents, cache immutable hashed assets, retain old releases while clients refer to them and deploy the entry point last. Serve HTML with a shorter cache policy. Do not manually rename only the WASM or rewrite WebAssembly import-object keys.

The [complete executable example](../examples/README.md) includes a loopback HTTP server and generator. For distribution obligations, see [BUILD.md](../BUILD.md) and [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). The emitted upstream license file alone is not the full set of required distribution materials.


## Third-party license materials

The browser asset emitter includes the upstream MPL-2.0 license, but does not publish the complete distributable source or all linked Rust notices on your behalf. Make the exact matching package source, `THIRD_PARTY_NOTICES.md`, `third_party/rust-licenses/` (including both MPL-only registry source archives and the Rust standard-library copyright notices), and first-party license available to recipients. See [Rust/WASM licensing](rust-licensing.md) for the version-specific inventory and [BUILD.md](../BUILD.md) for the distribution checklist.
