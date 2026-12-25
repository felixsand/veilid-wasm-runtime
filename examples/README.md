# Consumer examples

Both examples use the public npm entry points. Run from a checkout with Node 24 or 26; no development dependency is needed to run them.

- `npm run example` opens a loopback HTTP server. Open the printed URL, then press Run example. The example creates a disposable record and performs a local queue/read using the actual SDK; it may attach to the network but does not wait for public routing. No receipt is implied. Ctrl-C stops the server. Use only synthetic data.
- `npm run example:watch` simulates watch registration and retry deterministically using the real WatchRegistry; it does not claim an active native watch.

From another project, install the packed tarball (or registry release when available), copy this entire folder, then run `node examples/serve.mjs` or `node examples/watch-registry.mjs`. The server binds to loopback only, builds immutable assets in a temporary directory, and is for development only.

The JSON codec is a serialization demo, not application-layer authenticated encryption. Do not use the example as a production protocol.

## TypeScript

`typescript.mts` is a typed browser integration template using the public declarations and an explicitly typed codec. If your consumer project uses TypeScript, check it from the consumer directory (with TypeScript installed in that project):

```sh
npx tsc --noEmit --strict --target ES2022 --lib ESNext,DOM,DOM.Iterable --module NodeNext examples/typescript.mts
```

The runtime itself does not require the TypeScript compiler.
