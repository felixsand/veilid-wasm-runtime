# Veilid WASM Runtime

An independent, framework-free browser runtime for Veilid WASM 0.6.0. It loads the upstream SDK, manages the native core and routing readiness, provides typed DHT record operations and watch-registration coordination, and packages browser assets. It does not impose an application protocol, account system, encryption scheme, backend or UI.

The library uses native ES modules and has no production npm dependencies.

Veilid is upstream beta software. This project focuses on browser integration, lifecycle management and reproducible SDK packaging, not independent upstream security certification. See [SECURITY.md](SECURITY.md) for the scope, known upstream findings and reporting guidance.

## Install

```sh
npm install @felixsand/veilid-wasm-runtime
```

Node.js 24 and 26 are the intended build/tooling versions. The runtime itself is browser-oriented. Serve over HTTPS or loopback HTTP; use a browser with WebAssembly, WebCrypto, IndexedDB and appropriate network transport support. Web Locks and BroadcastChannel support enable optional cross-tab coordination.

## Quick start (working browser example)

From the repository root, run:

```sh
npm run example
```

Open the printed loopback URL with /managed.html appended for the recommended managed example and select **Run example**. The unchanged legacy example remains at the root URL. It initializes the actual SDK, creates a disposable DHT record, queues a JSON value, reads it locally and shuts down. Internet access is not necessary to demonstrate local queuing; no remote delivery is claimed. Only synthetic data is used. A second independent example runs with `npm run example:watch`.

To run the same browser example in a separate consumer project, copy the `examples/` folder there, install the tarball as above, and run `node examples/serve.mjs`. No bundler or extra npm dependency is required.

### Integrate into your browser application

Use a bundler that preserves dynamic imports and WASM asset URLs, or follow [the deployment guide](docs/deployment.md) for a dependency-free asset emitter. This JavaScript is intended to run in the browser:

```js
import { createClient, jsonCodec } from '@felixsand/veilid-wasm-runtime';

const client = createClient({
  programName: 'my_example',
  codec: jsonCodec(),
});
try {
  await client.start(); // waits for public routing
  const record = await client.records.create({ subkeys: 1 });
  const result = await record.set(0, { message: 'Hello Veilid' });
  // result.status describes local evidence, never a remote receipt.
  await record.close();
} finally {
  await client.stop();
}
```

See the [managed API guide](docs/managed-api.md) for read-only access, subscriptions, write statuses, private routes, messaging and SDK escape hatches. The original 0.1.0 APIs remain supported at the root and through the advanced entry point. The managed API is not a wrapper for every upstream SDK feature. JSON is not application-layer encryption. Keep read capabilities, writer keys and route blobs private.

## New in 0.4.0

- Strict TypeScript implementation with generated declarations and standard ESM JavaScript. No compiler, build step or added dependency is required for library consumers.
- Diagnostics normalize decimal-string peer counts, preserve zero, and expose an allowlisted attachment state. Call `client.refreshAttachment()` when an explicit refresh is needed.
- Generate generic DHT member credentials with `await client.records.createMember()`. Keep the returned writer secret; use its public key in an SMPL schema.
- Public package entry points and the vendored Veilid 0.6.0 SDK remain unchanged.

## Reactive records and scheduling (introduced in 0.3.0)

Opt in to bounded cross-record scheduling, prioritized operations, reactive DHT observation, browser wake handling and aggregate diagnostics. Existing 0.2.0 applications retain their default per-record FIFO behavior; no new dependencies or SDK changes.

```js
const client = createClient({
  codec: jsonCodec(),
  scheduler: { maxConcurrent: 4 },
  browserLifecycle: true,
});
await client.start();
try {
  const record = await client.records.create();
  const observation = record.observe({
    accept: update => update.writer === record.owner,
    onChange: update => console.log(update.sequence, update.source),
  });
  await observation.ready;
  await record.set(0, { message: 'Hello Veilid' }, { priority: 'foreground' });
  await observation.close();
} finally {
  await client.stop();
}
```

See [observation and scheduling](docs/observation.md) for precise guarantees, opt-in local-lane concurrency, recovery, diagnostics and teardown. A value observed from a watch or forced read is not proof of remote freshness or application acceptance.

## Documentation

- [Observation and scheduling](docs/observation.md): reactive records, priorities, browser wake and diagnostics.
- [Managed API (recommended)](docs/managed-api.md): session lifecycle, records, write guarantees, subscriptions and messaging.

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

Run these commands from the full source checkout. Verification covers formatting, strict TypeScript compilation, unit tests, the installed npm package, offline Chromium integration, SDK integrity, license evidence and npm audit. For live DHT integration, run `npm run test:network` and `npm run test:managed-network` separately. See the [test report](https://github.com/felixsand/veilid-wasm-runtime/blob/main/TEST_REPORT.md) and [build instructions](BUILD.md).

## License and attribution

First-party source, examples and tools: [MPL-2.0](LICENSE). The vendored upstream SDK and source archive retain their original terms. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [consolidated license texts](THIRD_PARTY_LICENSES.txt) and [BUILD.md](BUILD.md) for source availability and distribution instructions. Full upstream archive, source and license-review evidence are retained in the matching source repository rather than the npm tarball. This is an independent library personally maintained by [Felix](https://github.com/felixsand), not an official Veilid project release.
