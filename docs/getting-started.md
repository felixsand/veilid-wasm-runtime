# Getting started

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

Install the package as described in the [README](../README.md). Run the [local example](../examples/README.md) first to verify browser asset serving before attempting network operations.

## Lifecycle

Create one loader and one VeilidNode for a logical core. Supply a stable program name and namespace; use a role string to distinguish different operating modes. Use `ensureCore` for initialization/attachment without waiting for public routing, or `init` to initialize and wait for public Internet readiness. If readiness times out, retry `ready()` on the existing core. Do not start a second core concurrently in the same WASM module instance.

## Create and use a record

After `node.init('client', 'default')` with the adapter factory shown in the README:

```js
const adapter = node.dht;
const writer = adapter.generate();
const record = await adapter.ensure({ DFLT: { oCnt: 1 } }, writer);
await adapter.write(record.key, 0, null, { message: 'Hello' });
const result = await adapter.read(record.key, 0, null);
console.log(result?.value); // do not log the record or writer key
```

This network-oriented example may fail or time out without routing. `write` checks the SDK's locally installed sequence and value, not remote receipt. A DFLT schema with one owner subkey supports index 0 only. `null` is the codec context in the example, not a cryptographic key. Store the complete record capability and writer securely if you need to reopen the same record; do not generate a new identity on every retry.

Open an existing record with `await adapter.open(recordKey, writer)` or omit the writer for read-only access. Read with `force=false` for local cached data.

Always await `adapter.closeAll()` and `node.stopCore()` in a finally block after operations settle. Closing is not remote deletion. Use `discardUnpublished` only for an unshared disposable capability. See [record semantics](records.md) for details.
