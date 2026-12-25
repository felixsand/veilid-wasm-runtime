# Veilid WASM Runtime

An independent, framework-free browser runtime for Veilid WASM 0.6.0. It loads the upstream SDK, manages the native core and routing readiness, provides typed DHT record operations and watch-registration coordination, and packages browser assets. It does not impose an application protocol, account system, encryption scheme, backend or UI.

**Version 0.1.0 is a prerelease candidate.** The npm package remains marked private until the maintainer authorizes release. The examples below work with a locally packed tarball. The library uses native ES modules and has no declared production npm dependencies.

Veilid is upstream beta software. This project focuses on browser integration, lifecycle management and reproducible SDK packaging, not independent upstream security certification. See [SECURITY.md](SECURITY.md) for the scope, known upstream findings and reporting guidance.

## Install

After public registry release:

```sh
npm install @felixsand/veilid-wasm-runtime
```

Until then, from the source checkout:

```sh
npm pack
```

In your consuming project:

```sh
npm install /absolute/path/to/felixsand-veilid-wasm-runtime-0.1.0.tgz
```

Node.js 24 and 26 are the intended build/tooling versions. The runtime itself is browser-oriented. Serve over HTTPS or loopback HTTP; use a browser with WebAssembly, WebCrypto, IndexedDB and appropriate network transport support. Web Locks and BroadcastChannel support enable optional cross-tab coordination.

## Quick start (working browser example)

From the repository root, run:

```sh
npm run example
```

Open the printed loopback URL and select **Run example**. It initializes the actual SDK, creates a disposable DHT record, queues a JSON value, reads it locally and shuts down. Internet access is not necessary to demonstrate local queuing; no remote delivery is claimed. Only synthetic data is used. A second independent example runs with `npm run example:watch`.

To run the same browser example in a separate consumer project, copy the `examples/` folder there, install the tarball as above, and run `node examples/serve.mjs`. No bundler or extra npm dependency is required.

### Integrate into your browser application

Use a bundler that preserves dynamic imports and WASM asset URLs, or follow [the deployment guide](docs/deployment.md) for a dependency-free asset emitter. This JavaScript is intended to run in the browser:

```js
import {
  createSdkLoader,
  VeilidNode,
  browserLease,
  DhtAdapter,
} from '@felixsand/veilid-wasm-runtime';

const codec = {
  async encode(_context, _record, _subkey, value) {
    return new TextEncoder().encode(JSON.stringify(value));
  },
  async decode(_context, _record, _subkey, bytes) {
    return JSON.parse(new TextDecoder().decode(bytes));
  },
};

const node = new VeilidNode({
  loadSdk: createSdkLoader(),
  loadConfig: async () => ({ programName: 'my_example' }),
  acquireLease: (name, options) => browserLease('my_example:' + name, undefined, options),
  adapterFactory: (sdk, ctx) => new DhtAdapter(sdk, ctx, codec),
});

try {
  await node.init('client', 'default', console.log); // waits for public routing
  // Use node.dht to create/open/read/write records.
} finally {
  try {
    await node.dht?.closeAll();
  } finally {
    await node.stopCore();
  }
}
```

JSON here demonstrates serialization only, not application-layer encryption. Choose a stable namespace, persist capabilities securely, and specify your own authorization, authenticated encoding and retry policy. Treat record keys containing read capabilities and writer keypairs as secrets. Do not log them. One native core per WASM module instance; serialize shutdown and startup.

## Documentation

- [Getting started](docs/getting-started.md): complete integration, record creation and cleanup.
- [Configuration](docs/configuration.md): defaults, transport and browser leases.
- [API reference](docs/api-reference.md): public entry points, arguments and contract.
- [Record semantics](docs/records.md): delivery guarantees, retry, shared slots and watches.
- [Deployment](docs/deployment.md): WASM MIME type, static files and content-addressed asset generation.
- [Troubleshooting](docs/troubleshooting.md): startup and DHT problems.
- [Architecture](docs/architecture.md): boundaries and design constraints.
- [Examples](examples/README.md): installable consumer examples.
- [Rust/WASM licensing](docs/rust-licensing.md): target-specific dependency review, notices and source availability.
- [Live network example](docs/live-network.md): two independent peers, publication, retrieval and native watches.

## Development

```sh
npm ci
npx playwright install chromium
npm run verify
npm pack --dry-run
```

The verify pipeline includes formatting, unit tests, packaged-consumer checks, offline browser contracts and npm audit. These checks also validate the Rust license evidence and build provenance; they do not establish live-network delivery, browser compatibility across all devices, or complete dependency security. Run the opt-in `npm run test:network` after rebuilding the SDK. These development commands run from the full source checkout, not the slim npm install. See [BUILD.md](BUILD.md) and the [maintainer contribution guide](https://github.com/felixsand/veilid-wasm-runtime/blob/v0.1.0/CONTRIBUTING.md).

## License and attribution

First-party source, examples and tools: [MPL-2.0](LICENSE). The vendored upstream SDK and source archive retain their original terms. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [consolidated license texts](THIRD_PARTY_LICENSES.txt) and [BUILD.md](BUILD.md) for source availability and distribution instructions. Full upstream archive, source and license-review evidence are retained in the matching source repository rather than the npm tarball. This is an independent library personally maintained by [Felix](https://github.com/felixsand), not an official Veilid project release.
