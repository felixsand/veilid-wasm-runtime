# Consumer examples

The examples use the public npm entry points. Run from a checkout with Node 24 or 26; no development dependency is needed to run them.

- `npm run example` opens a loopback HTTP server. Open the printed URL, then press Run example. The example creates a disposable record and performs a local queue/read using the actual SDK; it may attach to the network but does not wait for public routing. No receipt is implied. Ctrl-C stops the server. Use only synthetic data.
- `npm run example:watch` simulates watch registration and retry deterministically using the real WatchRegistry; it does not claim an active native watch.

From another project, install the packed tarball (or registry release when available), copy this entire folder, then run `node examples/serve.mjs` or `node examples/watch-registry.mjs`. The server binds to loopback only, builds immutable assets in a temporary directory, and is for development only.

The JSON codec is a serialization demo, not application-layer authenticated encryption. Do not use the example as a production protocol.

## Live network (opt-in)

Run `npm run example:network` and open the printed URL in two independent browser profiles. The Publisher creates a synthetic record, the Reader retrieves it and registers a native watch, and subsequent publications exercise watch delivery. No data is sent through the HTTP server. The separate `npm run test:network` contract uses isolated Playwright browser contexts and real network access; it is not part of ordinary verification.

See [the full two-peer walkthrough](../docs/live-network.md). Use only synthetic data and keep the read capability private. Remote DHT copies may persist.

From an installed package, copy the examples directory and run `node examples/serve.mjs --network`.

## TypeScript

`typescript.mts` is a typed browser integration template using the public declarations and an explicitly typed codec. If your consumer project uses TypeScript, check it from the consumer directory (with TypeScript installed in that project):

```sh
npx tsc --noEmit --strict --target ES2022 --lib ESNext,DOM,DOM.Iterable --module NodeNext examples/typescript.mts
```

The runtime itself does not require the TypeScript compiler.

## Managed API

Run the example server and open /managed.html for a real local record workflow. See managed-typescript.mts for a typed consumer example.
