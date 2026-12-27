# Reactive records and scheduling

The additions in 0.3.0 are opt-in. The 0.2.0 managed API, advanced adapter, write results, watches, private routes, messaging and browser lease behavior are retained. The vendored SDK remains Veilid 0.6.0.

## Observe a record

After starting a managed client and creating/opening a record:

```js
const observer = record.observe({
  subkeys: [[0, 0]],
  accept: ({ writer, value }) =>
    writer === record.owner && Number.isSafeInteger(value?.revision),
  onChange: ({ subkey, sequence, value, source }) => {
    // Update your application state. Validate business rules separately.
    render(value);
  },
  onError: () => showConnectionStatus('Recovery pending'),
});
await observer.ready;
await observer.refresh(); // coalesced bounded request, not network confirmation
await observer.close();
```

The example assumes the caller chose its own JSON or authenticated codec. The runtime does not assign application authority, verify logical revisions, encrypt application payloads or produce application receipts. The acceptance hook is optional; use it for expected-writer and payload checks before a sequence becomes accepted. It may be asynchronous, but must not wait on the observer's own close/refresh. Callback completion is not used as a receipt. Do not log raw keys, writer secrets, decoded values or arbitrary SDK errors.

- Initial local and forced reads are requested before the watch. A watch is best-effort; raw `subscribe()` remains available for applications requiring exact native notifications.
- Each subkey independently suppresses duplicate or older accepted SDK sequence numbers. A rejected/undecodable value does not advance the sequence. A delayed read/validation cannot overwrite a more recent accepted value. Logical revisions, writer trust and application authorization remain your responsibility. Equal-sequence updates are not emitted again, even if a different source reports them.
- `source` is `local` (non-forced cache read), `network` (forced read request), or `watch` (pushed value). A forced read may return cache; none of these labels proves remote freshness, delivery, consensus or application acceptance.
- Recovery is enabled by default for an explicitly created observer. There is at most one local pass and one forced pass per observer. Each pass reads at most `batchSize` distinct subkeys sequentially; large ranges rotate, and range hints prioritize affected subkeys in the next pass. Repeated hints/refresh requests coalesce during a pass. Native serialization may delay reads; no deadlines or cancellation of already-issued native operations are promised.
- Defaults: `batchSize: 8`, `localIntervalMs: 500`, `networkIntervalMs: 5000`. Set `recovery: false` for one initial local and forced pass plus watch updates (no recovery timers). `refresh()` still works. For very large ranges, use smaller batches/longer intervals or direct `inspect()` plus selected reads; polling every subkey can be costly.
- `ready` means the first bounded forced-read pass settled (including errors reported via `onError`), not that every subkey is present or a remote watch is registered.
- `close()` stops timers and new callback delivery immediately and drains already-issued reads, validation and watch registration before cancelling its subscription. A managed record close/delete and client stop automatically close all their observers. If a native call never returns, teardown must wait; the runtime must not prematurely free the routing context or its namespace lease. Async application callbacks already invoked are not cancelled or awaited. Close observers before disposing their source.

Managed observers on the same record share overlapping native reads of the same subkey and force mode; each observer independently validates and delivers its result.

The advanced `observeRecord(source, options)` helper operates on a caller-supplied source with `get(subkey, {force, priority})`, `subscribe(ranges, listener)`, and optional `decode(subkey, bytes)` (raw binary if omitted). The caller must implement subscription lifetime and close the observer before releasing that source. This enables use with custom adapters and codecs without imposing managed-client ownership.

## Configure operation scheduling

```js
const client = createClient({
  scheduler: {
    maxConcurrent: 4,        // native record operations across records
    foregroundBurst: 4,      // bound priority overtakes
    parallelLocalReads: false,
  },
});
await record.set(0, value, { priority: 'foreground' });
await record.get(0, { force: true, priority: 'background' });
```

Pass the same `scheduler` options alongside the advanced DhtAdapter codec. Advanced adapter reads, writes, watches, local sequence inspections, slot inspections, root publications and mailbox/owner writes accept optional priority settings. The `recordOperation(key, fn, options)` advanced boundary also accepts a kind and priority. Do not nest record operations on the same key; classify arbitrary/mutating operations as the default exclusive kind.

- Default `maxConcurrent: Infinity`, `parallelLocalReads: false`: one FIFO lane per bare record key, like 0.2.0, with no global cap. Distinct full capabilities for the same bare key share the queue. No priority can jump an already queued same-record operation.
- With a finite cross-record cap, eligible foreground work is preferred to normal/background work, but after a bounded number of overtakes the oldest eligible job wins. Active native calls are not interrupted. The cap applies to operations submitted through the record scheduler, not native internal traffic, record creation, route allocations or arbitrary direct SDK calls.
- Optional `parallelLocalReads: true`: one local read/inspection may run alongside an already executing network read/watch on the same key, only if it is the next queued operation and global capacity exists. No local operation overlaps an exclusive mutation/lifecycle operation, two local operations never overlap, and close/retire drains both. This mode is **opt-in**: validate real-network and browser performance before rollout. It is not a blanket relaxation of the SDK's concurrency requirements.
- No implicit retry of writes, changed consensus, or remote confirmation is introduced. The existing managed write states, advanced root publication and mailbox paths retain their semantics. Priority does not change application receipt policy.

`OperationScheduler` is also exported from the root and advanced entry points for standalone FIFO groups. Its `snapshot()` contains aggregate queued/active/completed/failed/peak counts, never group names. Stop accepting work before calling `drain()`. The advanced adapter closes/retire guards implement that admission rule.

## Browser wake hints and diagnostics

```js
const client = createClient({ browserLifecycle: true });
await client.start({ waitFor: 'attached' });
console.log(client.getDiagnostics()); // aggregate snapshot only
await client.stop();
```

The optional lifecycle wiring coalesces visible-tab, pageshow and online events, refreshes attachment state, reconciles existing watch intent and asks managed observers for a bounded recovery pass. A wake is a hint, not proof of Internet access. The helper does not attach or restart the core automatically. Stop unregisters the listeners before draining operations.

For advanced consumers, `watchBrowserLifecycle(onWake, options)` returns an idempotent cleanup callback without touching the SDK. It is safe to use without a browser (no global listeners are registered). Supply your own wake handling and call cleanup during shutdown.

`getDiagnostics()` on VeilidNode and the managed client returns detached aggregate snapshots of SDK version, lifecycle, readiness, lease, peer/flow counts, allowlisted core timing labels, record queue and SDK-local write counters. The managed client adds record/operation/observer/watch counts. Unknown information is null; diagnostics are not telemetry about browser handshake pressure, remote receipts or network capacity. No capabilities, namespace, keys, arbitrary timing labels, payloads, or error strings are included by the built-in implementation.

## Migration

No migration is required for 0.2.x consumers: existing entry points and default record serialization remain unchanged. Upgrade the pinned dependency, regenerate content-addressed assets, run existing suites, and enable the new options incrementally. The advanced APIs remain available. No cryptographic or mailbox protocol, key distribution or identity policy has been moved into the runtime.

From 0.4.0, both diagnostic snapshots include `attachmentState` (known upstream state or null). Peer counts accept non-negative safe integers and decimal strings, so `"0"` becomes 0 and unavailable/invalid counts become null. The values do not change readiness semantics.

The managed client also exposes `await client.refreshAttachment()` for an explicit, coalesced native attachment refresh while running. `getDiagnostics()` stays synchronous and uses the cached snapshot; avoid polling native state on every render.
