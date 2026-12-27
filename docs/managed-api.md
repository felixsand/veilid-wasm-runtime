# Managed browser API

The managed API is the recommended starting point. This package is a convenience layer over Veilid WASM 0.6.0, not a feature-complete replacement for the SDK. It adds safe session ownership, local record handles, byte-oriented messaging and subscriptions. It does not impose an application protocol, identity, authorization, encryption codec, acknowledgement protocol or schema.

## Session

```js
import { createClient, jsonCodec } from '@felixsand/veilid-wasm-runtime';

const client = createClient({
  programName: 'example',
  namespace: 'default',
  codec: jsonCodec(),
});
try {
  await client.start(); // attach and wait for public routing
  const record = await client.records.create({ subkeys: 2 });
  const result = await record.set(0, { revision: 1 });
  if (result.status === 'settled') {
    // Exact bytes are installed locally and not marked pending.
    // This is NOT a remote receipt.
  }
  await record.close();
} finally {
  await client.stop();
}
```

Use `start({ waitFor: 'attached' })` for offline workflows; call `ready()` separately when needed. `createNode(options)` is shorthand for create + attach. The regular states are idle, starting, running, stopping and stopped; failed denotes a failed shutdown requiring retry. `stop()` drains managed operations, closes subscriptions/routes/records, shuts down the core and releases the lease. A stopped managed client is terminal. A failed shutdown retains ownership; retry stop rather than creating a second client. AbortSignal cancels waiting in the caller, not native execution; call stop to clean up. A stalled native operation can delay shutdown.

Web Locks are required by default for persistent program/namespace ownership. Use lease 'best-effort' only if you can accept unsupported-lock fallback, or 'none' if you own coordination. Never mix independent native and managed lifecycle calls. Same-origin lock names are not a cross-device coordination mechanism.

## Records and schemas

To allocate a member before creating an SMPL record, generate credentials after starting the client:

```js
const member = await client.records.createMember();
const record = await client.records.create({
  schema: { ownerSubkeys: 1, members: [{ publicKey: member.publicKey, subkeys: 1 }] },
});
// Keep member.writer secret; distribute only to the intended authorized writer.
```

The helper creates no record and does not define application authorization or distribute credentials. The caller owns secure storage and sharing. Close the owner handle before reopening using the member writer.


- `records.create({ subkeys: 1 })` generates an owner writer and a DFLT schema. Supply `writer` only when intentionally reusing an existing writer.
- `records.create({ schema: { ownerSubkeys: 1, members: [{ publicKey, subkeys: 1 }] } })` constructs SMPL and disposes native member objects. Native rules still apply. Zero-slot members are permitted for member-watch capabilities when the native schema is otherwise valid.
- `records.open(readCapability)` returns a read-only handle with no set method; `records.open(readCapability, { writer })` requests a writable handle. SDK enforces schema permission for each subkey.
- One managed handle per bare record identity per client. Close the existing handle before reopening with a different context or writer.
- `record.key` is the full read capability, not a public ID. `record.exportWriter()` yields the secret writer capability; store it securely if needed later. Never log either.
- `record.get(subkey, { force: true })` returns value, sequence and writer, or null. A forced read asks for a refresh but may still return cached local bytes; do not identify it as a guaranteed new remote result.
- `record.inspect(ranges, scope)` returns the upstream report (default Local). Ranges are inclusive.
- `record.close()` closes local handles, not remote data. `record.deleteLocal({ discardPending: true })` explicitly deletes local storage and pending writes; it does not delete remote copies or revoke previously shared capabilities. `record.flush(timeoutMs)` waits for queue drainage only.
- `record.publishInitial(value, options)` is convenience for writing subkey 0; it is not write-once or a remote publication receipt.
- Managed writes are serialized per bare record within this client; there is no cross-device single-writer enforcement or automatic conflict resolution.

Codec callbacks must not call back into a managed write on the same record; that operation holds the per-record lock. Treat values and byte arrays as immutable until the operation completes. The default codec accepts and returns Uint8Array. Opt into JSON with `jsonCodec()` or supply async encode/decode methods like the advanced API; pass per-record context on create/open. JSON is not authenticated encryption. If a custom codec uses random nonces, reuse exact encoded bytes (e.g. binary codec) for intentional retry of a queued candidate. A different encoded candidate is not silently allowed to replace a pending write.

## Write status and confirmation

| Status | Meaning |
| --- | --- |
| settled | Exact bytes, writer and expected sequence observed locally, with no pending work reported. |
| queued | Exact bytes, writer and sequence observed locally; SDK reports offline or active pending work. |
| unconfirmed | A write may have happened; sufficient matching local evidence is unavailable. |
| conflict | SDK reported a rival or different pending value; no automatic overwrite. |
| failed | Preflight failed; no managed set was attempted. |

`confirmation` is 'local' for settled/queued, 'none' otherwise. Options: `allowOffline` defaults false; `timeoutMs` optionally waits for exact queued installation to flush (not an overall deadline); `confirmation: 'local'` is the only supported level. Invalid/unsupported options and codec errors reject the promise. Application code should distinguish retryable uncertainty from conflict and avoid assuming that a rejected native call had no side effects.

### Why there is no fully-confirmed or network-confirmed status

The pinned Rust source (see the source archive in this repository) shows that the WASM `setDHTValue` return does not carry the native fanout result. In `veilid-core/src/storage_manager/set_value.rs`, the online path, offline installation and final TryAgain path can return None; the actual fanout consensus result is internal. `local_record_store_interface.rs` permits queued writes. `inspect_record.rs` reports local/network sequence numbers, not remote exact bytes, and includes active writes in local pending ranges. `get_value.rs` may return cached values after refreshing; `flush_record.rs` reports queue drain, not a remote receipt. An online fresh local install is useful evidence, but not proof that any specified peer retrieved the value or that it persists. Matching sequence numbers from SyncGet/SyncSet are not sufficient either.

If a workflow requires proof that another independent peer decoded a particular revision, implement an authenticated acknowledgement for that revision in your own application protocol. A remote peer retrieval in an integration test demonstrates that specific retrieval only. Do not equate public routing readiness, successful send, local settlement, or an unauthenticated reply with application-level acceptance.

## Subscriptions

```js
const reader = await client.records.open(readCapability);
const subscription = await reader.subscribe([[0, 0]], async (event) => {
  if (event.kind === 'valueChange') {
    const current = await reader.get(0);
    // Reconcile current state. Notifications may be hints, not complete values.
  }
});
await subscription.close();
await reader.close();
```

One native watch per record: the runtime unions desired ranges, filters callbacks and retries rejected or ended watch intent with backoff. The initial `requested` boolean means local intent only; upstream performs background reconciliation. The copied notification contains count, ranges and optional raw value for the first changed subkey only. `unsolicited` denotes the upstream max-count sentinel; never count it as proof of watch delivery. Listener failures are isolated. Watches are not durable queues; reconcile by reads after reconnect. Do not log event keys.

## Private routes and messages

```js
// Receiver (independent session, already ready)
const local = await receiver.routes.create();
const routeBlob = local.exportBlob(); // transfer privately, using your own protocol
const unsubscribe = receiver.messages.onCall(async (event, reply) => {
  await reply(event.message); // synthetic echo only; authorize real requests
});

// Sender (independent session, already ready)
const remote = await sender.routes.import(routeBlob);
await sender.messages.send(remote, new Uint8Array([1]));
const response = await sender.messages.call(remote, new Uint8Array([2]));
await remote.release();
// Receiver: unsubscribe(); await local.release();
```

### Private-route allocation retries

Veilid may successfully connect to the DHT but still be unable to allocate a usable private route. Upstream tests each candidate for reachability and returns a typed `TryAgain` error if this fails. The managed `routes.create()` method retries that error by default without relaxing the SDK's privacy, hop count or reliability settings.

| Option | Default | Valid range |
| --- | ---: | --- |
| `maxAttempts` | 5 | Integer 1–10, including the first attempt |
| `initialDelayMs` | 1000 | Integer 0–60000 |
| `maxDelayMs` | 8000 | Integer 0–60000 |

Default delays are 1, 2, 4 and 8 seconds, for at most 15 seconds of backoff plus the time spent in the native allocations. The delay doubles after each retryable error and is capped at `maxDelayMs`. The attempt budget is **not** an overall wall-clock timeout: native allocation is asynchronous and cannot be cancelled by this wrapper.

```js
// Default route spec; explicitly choose a retry budget.
const route = await receiver.routes.create(undefined, {
  maxAttempts: 5,
  initialDelayMs: 1000,
  maxDelayMs: 8000,
});

// Single attempt when the application owns its retry policy.
const singleAttempt = await receiver.routes.create(undefined, { maxAttempts: 1 });
```

A custom upstream `PrivateSpec` can still be passed as the first argument. Keep it unchanged during allocation. Only the SDK error with `kind: 'TryAgain'` is retried; any other error is propagated immediately. If all attempts fail, the last original SDK error is propagated. No message, request, reply or remote-route import is automatically retried.

`client.stop()` cancels any retry timers and prevents further attempts. A native allocation already in progress is drained before native shutdown; if it succeeds after stop begins, the route is tracked and released during cleanup rather than returned to the caller. A stalled native allocation can still delay shutdown. The raw SDK entry points retain their original retry behavior.

Messages and replies are bytes (maximum 32768 bytes). Send completion is not recipient acceptance. Calls return a response; authenticate it at the application layer when necessary. Only one call handler per session, one reply attempt per incoming call; no automatic retries or response caching. `onMessage` returns an unsubscribe callback. RouteChange invalidates dead handles; exchange a fresh blob and import a new route. Repeated import of the same route returns the same session-owned remote handle, not a separately reference-counted handle. Routes are ephemeral, not identities or permanent addresses. Route blobs are sensitive. Managed operations use the SDK default privacy-safe routing context.

## Advanced and SDK escape hatches

`@felixsand/veilid-wasm-runtime/advanced` provides the 0.1.0 API (also retained at the root). Its mailbox/root helpers implement specific generic owner/ack-slot protocols, not universal CRUD. See [legacy API reference](api-reference.md).

`@felixsand/veilid-wasm-runtime/sdk` exports `loadSdk()`, the initialized upstream module without starting its core. The vendor subpath is also retained for compatibility. `client.sdk` and `client.routingContext` are borrowed advanced escape hatches, never free them or run independent lifecycle or writes/watches against a managed record.

When subclassing the advanced VeilidNode, releaseForSwitch is a lifecycle hook invoked under the serialized lifecycle queue. Overrides must call the base hook rather than enqueueing stopCore from the hook. Use stopCore for independent shutdown.

The SDK includes additional crypto, table store, network/configuration, routing, inspection and other functionality beyond this managed API. Use the upstream declarations for those. This library intentionally does not wrap every upstream method; it preserves the upstream module and default feature restrictions.

## Reactive observation and scheduling

See [observation and scheduling](observation.md) for the additive `record.observe()`, configurable record scheduling, browser wake handling and `getDiagnostics()` API. Raw subscriptions and write guarantees are unchanged.
