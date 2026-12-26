# Record semantics

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

DhtAdapter exposes Veilid VLD0 DHT records with caller-supplied async encode/decode. VLD0 identifies the cryptographic kind, not an application namespace. A complete record key includes a private read capability; a writer keypair enables writes. Store capabilities securely; share only with authorized peers. Never log keys. `publicError` redacts recognized key forms but is not a general secret scrubber.

Values must be JSON serializable because retry/confirmation compares JSON.stringify output. Stable field ordering is important. Specify authenticated encoding appropriate to the application, validate decoded data, and track protocol versions and read/write authorization. The sample JSON codec is not application-layer encryption.

| Method | Intended semantics |
|---|---|
| write | Online single-writer update; checks advanced local non-offline sequence and installed logical value. May retry conflicts. |
| publishCandidate / publishRoot | Initial or root subkey 0 publication; observe queued candidate, optionally replay exact bytes with routing ready; return online or recovered only after local confirmation. |
| queueOwned | Subkey 0 update, allows offline queue; true indicates handoff, not confirmed remote delivery. |
| sendMailbox | Generic acknowledgement-gated shared slot; refuses replacing known unacknowledged values; may queue offline. Optional detailed result is delivery state, not receipt. |
| read | Returns logical value, sequence, writer, or null; force defaults to true. |
| discardUnpublished | Closes/deletes local state only; caller must know capability was never exposed. |

Keep a single writer per owner value, serialize competing writes at the application layer, preserve the same key and value during retries, and do not infer remote acceptance from any SDK-local state. Pending operations can fail or remain queued. Local diagnostics can become stale; an application-level acknowledgement requires a separate protocol.

Delivery labels: queued (SDK reports offline subkey), locally settled (local sequence indicates completion; shared-slot path checks bytes/writer), unknown (insufficient evidence). Counters are process-local diagnostics, not durable receipts.

## Watching

Open a record before calling `adapter.watch(key, first, last)` (inclusive range). WatchRegistry tracks registration intent and bounded backoff; it does not schedule retries itself. Invoke register when canRegister returns true; lose on registration loss; close at teardown. For native ValueChange handling, subclass VeilidNode.onUpdate, call super for Attachment and other events, and manage/free native wrappers if intercepting ValueChange. The base handler releases non-consumed wrappers and does not deliver application callbacks. Do not read wrappers after freeing. If close returns true, outstanding native registrations may still complete; stop the old core before reusing its namespace. Ignore stale callbacks.

Example of deterministic watch registration ownership: `npm run example:watch`.
