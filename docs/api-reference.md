# Public API reference

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

Import browser exports from `@felixsand/veilid-wasm-runtime`; import build tools from `@felixsand/veilid-wasm-runtime/static-assets` in Node only. The authoritative signatures are [index.d.ts](../src/index.d.ts) and [static-assets.d.mts](../tools/static-assets.d.mts). Async operations reject on failure unless explicitly described otherwise.

## SDK and configuration

| Export | Contract |
|---|---|
| SDK_VERSION | Literal pinned SDK version (0.6.0). |
| createSdkLoader(options?) | Returns a function resolving the initialized SDK; concurrent calls share a promise, a failure permits retry. Optional timed(name, fn) and recordTiming(name, ms) hooks. |
| makeConfig(client, namespace, overrides?) | Returns fresh upstream configuration with supported overrides; see [configuration](configuration.md). |

## VeilidNode&lt;A&gt;

Constructor accepts NodeOptions&lt;A&gt;; A is the type of the adapter returned by adapterFactory. sdk/client may be undefined before startup; ctx/dht may be null after shutdown. lastAttachment, modeValue expose lifecycle state. Treat other implementation properties as internal.

| Method | Contract |
|---|---|
| ensureCore(role, namespace, options?) | Initialize and attach; concurrent startup is shared. Does not wait for public routing; foreground defaults false. |
| prepareCore(role, namespace, progress?) | Foreground ensureCore, records warm reuse. |
| waitReady(progress?) / ready(progress?) | Wait for publicInternetReady; ready records timing. Requires a started core. |
| init(role, namespace, progress?) | Foreground startup then ready. |
| refreshAttachment() | Refresh attachment snapshot from SDK; coalesces in-flight refresh. |
| stopCore() | Shut down native core, free context and release lease; rejects and retains lease if shutdown fails. |
| loadSecret(key) / saveSecret(key, value) | Load JSON value (or null) / save serialized JSON via SDK user-secret store. Writes serialized; requires initialized client. |
| timed(name, fn) / recordTiming(name, ms) | Time operation / accumulate duration statistics. |
| onUpdate(event) | Lifecycle hook; base handles Attachment and disposes ValueChange wrappers. |
| scopeChanged(role, namespace) | Namespace change comparison; hook. |
| acquireNamespace(role, namespace, options) | Obtain configured lease and return namespace; hook. |
| configure(client, namespace, overrides, role?) | Configuration hook returning VeilidConfig. |
| releaseForSwitch() | Stops core before scope switch; hook. |
| yieldIdleLease(name) | Base returns false; application may implement safe idle shutdown. |
| onCoreStarted() | Startup hook after context/adapter created. |

Progress callbacks receive a status string. Application-owned native references must not outlive their context. Do not call stopCore concurrently with startup or in-flight record operations.

## DhtAdapter&lt;V, K&gt;

Constructor accepts initialized SDK, routing context and required RecordCodec&lt;V,K&gt; (async encode/decode). V is JSON-serializable logical value, K is caller-defined codec context. Optional rootObservationMs defaults 300000; newRootFlushMs defaults 15000. ctx is borrowed; caller manages core. stats and delivery are mutable process-local diagnostics; don't treat them as protocol state.

| Method | Contract |
|---|---|
| generate() | Generate VLD0 writer keypair string. Secret. |
| publicKey(writer) | Extract typed public key. |
| memberId(publicKey) | Derive bare member ID string. |
| memberSchema(publicKey, memberCount=1, ownerCount=1) | Return SMPL schema with one member; contains native wrapper requiring caller ownership care. |
| sharedSecret(writer, other, domain) | Derive shared-secret string with domain bytes; secret. |
| keyFor(schema, writer) | Derive bare record ID (not full read capability). |
| ensure(schema, writer, existing?) | Create record or open existing; returns descriptor with key, owner, schema and writer metadata. |
| open(key, writer?) | Open/caches descriptor, optional writer permits writes. |
| read(key, subkey, crypt, force=true) | Decode value and return {value, seq, writer}, or null. |
| write(key, subkey, crypt, value) | Verify local online single-writer update; returns void or rejects. |
| publishCandidate(key, crypt, value, options?) | Initial subkey 0 publication; optional onStep and waitMs (number or callback); returns online/recovered after local confirmation. |
| publishRoot(key, crypt, value, onRecovery?, waitMs=25000, step?) | Compatibility wrapper for candidate publication. |
| rootPublicationLocal(key, crypt, raw) | Inspect subkey 0 for serialized JSON match, local seq, pending and optional bytes. |
| queueOwned(key, crypt, value, kind='owner') | Queue/handoff owner value at subkey 0; boolean indicates lack of conflicting returned value. |
| sendMailbox(key, slot, crypt, value, ackSeq?, writer?, detail=false) | Acknowledgement-gated slot write; false if blocked/conflict; true or delivery object if handed off. |
| watch(key, first, last=first) | Register native watch over inclusive subkey range; returns SDK boolean. |
| localSequence(key, subkey) | Inspect local sequence or null/undefined. |
| inspectSlots(key, capacity, local=false) | Inspect subkeys 1..capacity, return integer sequence entries (slot 0 included in query but excluded from output). |
| discardUnpublished(key) | Close/delete local state only; caller proves capability never exposed. |
| closeAll() | Best-effort close opened records and clear in-memory pending bookkeeping. |

See [record semantics](records.md) for delivery limitations. The adapter does not provide generic transaction isolation or remote receipt.

## Lease and watches

| Export | Contract |
|---|---|
| browserLease(name, locks?, options?) | Acquire exclusive Web Lock; resolve release callback, null if unsupported; reject if busy. |
| coordinateBrowserLease(node, options) | Install node.acquireLease with advisory broadcast release coordination; returns channel cleanup. |
| WatchRegistry(options?) | Map of key → WatchStatus; clock defaults Date.now, retryMs 1000, maxRetryMs 30000, stableMs 10000. Use methods rather than direct map mutation. |
| canRegister(key) | No active/pending registration and backoff expired. |
| register(key, register, onError?) | Starts one registration, returns status or undefined; task resolves when settled, becomes null after completion. |
| lose(key) / delete(key) | Mark loss; pending registration still blocks overlap. |
| close() | Invalidate registry; returns whether native registration is still outstanding. |

## Utilities

| Export | Contract |
|---|---|
| publicError(error) | Construct sanitized Error with recognized VLD0 key patterns redacted (not universal redaction). |
| transient(error) | Recognize retryable SDK kinds / message patterns; heuristic only. |
| sleepDefault(ms) | Promise timer. |
| random(n) | WebCrypto random bytes. |
| publicPattern / keyPattern | Regex for typed public and full record/pair string shapes, not cryptographic validation. |
| bareKey(key) | First two colon-delimited segments. |
| textOf(key) | String or optional toString conversion. |
| same(a,b) | Byte comparison; use truthiness (undefined inputs may yield undefined). |
| notify(fn,value) | Invoke optional callback, ignore synchronous callback exceptions. |

## Static assets (Node only)

| Export | Contract |
|---|---|
| packageRoot | Absolute package directory. |
| replaceOnce(text,needle,replacement) | Replace exactly one occurrence; assert otherwise. |
| packageVeilidAssets({emit,source?}) | Emit SDK and first-party runtime graph; callback receives logical key, suggested filename, bytes/string and returns relative URL; resolves {wasm,sdk,runtime}. source defaults packageRoot. |

Entries under `/vendor/*` expose upstream SDK assets, not a second first-party API. `/package.json` exposes metadata.

## Additive 0.3.0 APIs

See [observation and scheduling](observation.md) for the full options and semantic contract. The root and advanced entry points export `OperationScheduler`, `observeRecord` and `watchBrowserLifecycle`. Managed records provide `observe`; managed clients and VeilidNode provide `getDiagnostics`.
