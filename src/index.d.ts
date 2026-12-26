// SPDX-License-Identifier: MPL-2.0

import type {
  DHTSchema,
  VeilidConfig,
  VeilidRoutingContext,
  VeilidStateAttachment,
  VeilidUpdate,
  veilidClient,
  DHTRecordReport,
  DHTReportScope,
  PrivateSpec,
} from '../vendor/veilid_wasm.js';

/** Module namespace of the upstream WASM SDK. */
export type Sdk = typeof import('../vendor/veilid_wasm.js');
/** Supported overrides; omitted settings retain upstream defaults. */
export interface Configuration {
  programName?: string;
  bootstrap?: string[] | null;
  maxConnections?: number;
  transport?: 'auto' | 'wss' | 'webtransport';
}
/** Pinned upstream SDK version supported by this runtime. */
export const SDK_VERSION: '0.6.0';
/** Return upstream configuration with a stable namespace and supported overrides. */
export function makeConfig(
  client: typeof veilidClient,
  namespace: string,
  overrides?: Configuration,
): VeilidConfig;
/** Redact recognized VLD0 capabilities from error messages; not a universal secret scrubber. */
export function publicError(error: unknown): Error;
/** Heuristically classify retryable SDK errors. */
export function transient(error: unknown): boolean;
/** Resolve after the specified milliseconds. */
export function sleepDefault(ms: number): Promise<void>;
/** Generate WebCrypto random bytes. */
export function random(n: number): Uint8Array;
/** Match the text shape of a VLD0 public key. */
export const publicPattern: RegExp;
/** Match the text shape of a VLD0 full record key or keypair. */
export const keyPattern: RegExp;
/** Return the typed public portion of a colon-delimited key. */
export function bareKey(key: string): string;
/** Convert an SDK wrapper or string to text. */
export function textOf(key: unknown): string | undefined;
/** Compare byte arrays; absent values may return undefined. */
export function same(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean | undefined;
/** Invoke an optional callback, ignoring synchronous exceptions. */
export function notify<T>(fn: ((value: T) => void) | undefined, value: T): void;

/** Caller-defined async serialization/authentication boundary. Never assume JSON alone is encryption. */
export interface RecordCodec<V, K> {
  encode(key: K, record: string, subkey: number, value: V): Promise<Uint8Array>;
  decode(key: K, record: string, subkey: number, bytes: Uint8Array): Promise<V>;
}
/** SDK-local diagnostic state, not an application receipt. */
export type Delivery = 'queued' | 'locally settled' | 'unknown';
/** Serialized record metadata. key and defaultWriter may contain secret capabilities. */
export interface RecordDescriptor {
  key: string;
  owner: string;
  schema: SerializedSchema;
  created?: boolean;
  defaultWriter?: string | null;
}
/** Typed DHT operations using caller-owned codecs and an initialized routing context. */
export class DhtAdapter<V = unknown, K = unknown> {
  constructor(
    sdk: Sdk,
    ctx: VeilidRoutingContext,
    options: RecordCodec<V, K> & { rootObservationMs?: number; newRootFlushMs?: number },
  );
  readonly ctx: VeilidRoutingContext;
  readonly stats: Record<string, number>;
  readonly delivery: Record<
    string,
    { pending: number; settled: number; unknown: number; last: Delivery }
  >;
  /** Generate a secret VLD0 writer keypair as text. */
  generate(): string;
  /** Extract the typed public key from a writer keypair. */
  publicKey(writer: string): string;
  /** Derive the encoded bare member identifier. */
  memberId(publicKey: string): string;
  /** Construct a one-member SMPL schema; manage returned native member wrapper ownership. */
  memberSchema(publicKey: string, memberCount?: number, ownerCount?: number): DHTSchema;
  /** Derive a secret using caller-provided domain separation bytes. */
  sharedSecret(writer: string, other: string, domain: Uint8Array): string;
  /** Derive the bare record ID; not the complete read capability. */
  keyFor(schema: DHTSchema, writer: string): Promise<string>;
  /** Create a DHT record, or open the supplied existing full capability. */
  ensure(schema: DHTSchema, writer: string, existing?: string | null): Promise<RecordDescriptor>;
  /** Open a record; optional writer grants write access. Serializes per-key open operations. */
  open(key: string, writer?: string | null): Promise<RecordDescriptor>;
  /** Read/decode a subkey; force defaults to true. Returns null when no value exists. */
  read(
    key: string,
    subkey: number,
    crypt: K,
    force?: boolean,
  ): Promise<{ value: V; seq: number; writer: string } | null>;
  /** Confirm an online single-writer update using SDK-local sequence and value evidence. */
  write(key: string, subkey: number, crypt: K, value: V): Promise<void>;
  /** Publish subkey zero, recovering an exact queued candidate when possible. */
  publishCandidate(
    key: string,
    crypt: K,
    value: V,
    options?: { onStep?: (step: string, cap?: number) => void; waitMs?: number | (() => number) },
  ): Promise<'recovered' | 'online'>;
  /** Compatibility wrapper around publishCandidate with recovery and step callbacks. */
  publishRoot(
    key: string,
    crypt: K,
    value: V,
    onRecovery?: (...args: unknown[]) => void,
    waitMs?: number,
    step?: (step: string, cap?: number) => void,
  ): Promise<'recovered' | 'online'>;
  /** Hand off subkey zero to the SDK with offline queueing allowed; not a remote receipt. */
  queueOwned(key: string, crypt: K, value: V, kind?: string): Promise<boolean>;
  /** Write an acknowledgement-gated shared slot; return false when busy or conflicting. */
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer?: string | null,
    detail?: false,
  ): Promise<boolean>;
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer?: string | null,
    detail?: boolean,
  ): Promise<boolean | { delivery: Delivery }>;
  /** Inspect local subkey zero for a matching serialized logical value and queue state. */
  rootPublicationLocal(
    key: string,
    crypt: K,
    raw: string,
  ): Promise<{ seq: number | null; pending: boolean; matched: boolean; bytes?: Uint8Array }>;
  /** Register a native watch for an inclusive subkey range. */
  watch(key: string, first: number, last?: number): Promise<boolean>;
  /** Read the SDK-local sequence number for a subkey. */
  localSequence(key: string, subkey: number): Promise<number | null | undefined>;
  /** Report integer sequences for subkeys 1 through capacity. */
  inspectSlots(
    key: string,
    capacity: number,
    local?: boolean,
  ): Promise<{ slot: number; seq: number }[]>;
  /** Delete local record state only; capability must never have been exposed. */
  discardUnpublished(key: string): Promise<void>;
  /** Best-effort close opened records and clear in-memory write bookkeeping. */
  close(key: string): Promise<void>;
  closeAll(): Promise<void>;
  retire(): Promise<void>;
}
export type Progress = (message: string) => void;
export type ReleaseLease = () => void;
/** Exclusive lock acquisition and foreground wait configuration. */
export interface LeaseOptions {
  foreground?: boolean;
  onWait?: Progress;
  requestRelease?: (name: string) => void;
  waitMs?: number;
  busyMessage?: string;
  waitMessage?: string;
}
/** Acquire a same-origin Web Lock; null means unsupported, not exclusive ownership. */
export function browserLease(
  name: string,
  locks?: LockManager,
  options?: LeaseOptions,
): Promise<ReleaseLease | null>;
/** Install lease coordination; return cleanup for the advisory broadcast channel. */
export function coordinateBrowserLease(
  node: VeilidNode,
  options: {
    locks?: LockManager;
    Channel?: typeof BroadcastChannel;
    channelName: string;
    canRequestRelease?: (name: string) => boolean;
    waitMs?: number;
    busyMessage?: string;
    waitMessage?: string;
  },
): () => void;
/** Lifecycle integration hooks, optional lease coordination and adapter factory. */
export interface NodeOptions<A> {
  loadSdk?: () => Promise<Sdk>;
  loadConfig?: () => Promise<Configuration>;
  acquireLease?: (name: string, options: LeaseOptions) => Promise<ReleaseLease | null>;
  sleep?: (ms: number) => Promise<void>;
  clock?: () => number;
  attachTimeout?: number;
  adapterFactory?: (sdk: Sdk, ctx: VeilidRoutingContext) => A;
  connectionLabel?: string;
  busyMessage?: string;
}
/** Own a single native core, routing context, optional adapter and namespace lease. */
export class VeilidNode<A = unknown> {
  constructor(options?: NodeOptions<A>);
  readonly state: ClientState;
  on<K extends keyof ClientEventMap>(
    kind: K,
    listener: (event: ClientEventMap[K]) => void | Promise<void>,
  ): () => void;
  sdk?: Sdk;
  client?: typeof veilidClient;
  ctx?: VeilidRoutingContext | null;
  dht?: A | null;
  lastAttachment: VeilidStateAttachment | null;
  modeValue: string;
  /** Start and attach the core, without waiting for public Internet routing readiness. */
  ensureCore(
    role: string,
    namespace: string,
    options?: { foreground?: boolean; progress?: Progress },
  ): Promise<void>;
  /** Ensure foreground startup and record warm reuse. */
  prepareCore(role: string, namespace: string, progress?: Progress): Promise<void>;
  /** Wait for public Internet routing readiness using attachment events and polling. */
  waitReady(progress?: Progress): Promise<void>;
  /** Wait for readiness and record warmup duration. */
  ready(progress?: Progress): Promise<void>;
  /** Start in foreground, then wait for routing readiness. */
  init(role: string, namespace: string, progress?: Progress): Promise<void>;
  /** Refresh the current attachment snapshot, coalescing concurrent requests. */
  refreshAttachment(): Promise<void>;
  /** Shut down core and release lease; retain lease if native shutdown fails. */
  stopCore(): Promise<void>;
  /** Handle SDK events; overriding ValueChange requires explicit wrapper ownership. */
  onUpdate(event: VeilidUpdate): void;
  /** Execute an operation and record its elapsed time. */
  timed<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
  /** Accumulate rounded timing statistics in milliseconds. */
  recordTiming(name: string, ms: number): void;
  /** Load a JSON value from the SDK user-secret store or return null. */
  loadSecret<T = unknown>(key: string): Promise<T | null>;
  /** Serialize and save a JSON value through the SDK user-secret store. */
  saveSecret(key: string, value: unknown): Promise<void>;
  /** Check whether the requested namespace differs from the active namespace. */
  scopeChanged(role: string, namespace: string): boolean;
  /** Acquire the configured lease and return the namespace. */
  acquireNamespace(role: string, namespace: string, options: LeaseOptions): Promise<string>;
  /** Hook for producing the SDK configuration before startup. */
  configure(
    client: typeof veilidClient,
    namespace: string,
    overrides: Configuration,
    role?: string,
  ): VeilidConfig;
  /** Internal switch hook; call stopCore for independent shutdown. Overrides must not enqueue stopCore. */
  releaseForSwitch(): Promise<void>;
  /** Advisory release hook; base implementation never yields. */
  yieldIdleLease(name: string): Promise<boolean>;
  /** Hook invoked after the native context and adapter exist. */
  onCoreStarted(): void;
}
/** Memoize asynchronous SDK loading and WASM initialization; allow retries after failure. */
export function createSdkLoader(options?: {
  timed?: <T>(name: string, fn: () => T | Promise<T>) => T | Promise<T>;
  recordTiming?: (name: string, ms: number) => void;
}): () => Promise<Sdk>;
/** Registration state; task becomes null when settled. */
export interface WatchStatus {
  task: Promise<void> | null;
  at: number;
}
export class WatchRegistry extends Map<string, WatchStatus> {
  constructor(options?: {
    clock?: () => number;
    retryMs?: number;
    maxRetryMs?: number;
    stableMs?: number;
  });
  /** Check whether a registration may start without overlap or backoff. */
  canRegister(key: string): boolean;
  /** Start one registration and return its status, or undefined if ineligible. */
  register(
    key: string,
    register: () => boolean | Promise<boolean>,
    onError?: (error: unknown) => void,
  ): WatchStatus | undefined;
  /** Mark a registration lost without allowing overlapping pending calls. */
  lose(key: string): void;
  /** Invalidate watch ownership; true means a registration is still outstanding. */
  close(): boolean;
}

/** Managed lifecycle states; stopped clients cannot be restarted. */
export type ClientState = 'idle' | 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';
export type SubkeyRanges = [number, number][];
export type SerializedSchema =
  | { DFLT: { oCnt: number } }
  | { SMPL: { oCnt: number; members: { mKey: string; mCnt: number }[] } };
/** A schema without native wrappers. Member public keys are converted by the runtime. */
export interface RecordSchema {
  ownerSubkeys: number;
  members?: { publicKey: string; subkeys: number }[];
}
export interface ClientOptions<V, K> {
  namespace?: string;
  programName?: string;
  codec?: RecordCodec<V, K>;
  lease?: 'required' | 'best-effort' | 'none';
  config?: Configuration;
  attachTimeout?: number;
  loadSdk?: () => Promise<Sdk>;
}
export interface ReadyOptions {
  signal?: AbortSignal;
  progress?: Progress;
}
export interface StartOptions extends ReadyOptions {
  waitFor?: 'attached' | 'ready';
}
export interface WriteOptions {
  allowOffline?: boolean;
  /** Only local evidence is available. Network confirmation is deliberately unsupported. */
  confirmation?: 'local';
  /** Optional SDK flush wait after exact queued installation, not an overall operation deadline. */
  timeoutMs?: number;
}
export type WriteResult =
  | {
      status: 'settled';
      confirmation: 'local';
      sequence: number;
      pending: false;
      evidence: 'fresh-local-installation' | 'observed-after-queue';
    }
  | { status: 'queued'; confirmation: 'local'; sequence: number; pending: true }
  | {
      status: 'unconfirmed' | 'failed' | 'conflict';
      confirmation: 'none';
      reason: string;
      sdkErrorKind?: string;
    };
export interface ValueChange {
  kind: 'ValueChange';
  key: string;
  subkeys: SubkeyRanges;
  count: number;
  value?: { seq: number; writer: string; data: Uint8Array };
}
export interface WatchChange extends Omit<ValueChange, 'kind'> {
  kind: 'valueChange' | 'watchEnded';
  unsolicited: boolean;
  valueSubkey?: number;
}
export interface MessageEvent {
  kind: 'AppMessage';
  sender?: string;
  routeId?: string;
  message: Uint8Array;
}
export interface CallEvent extends Omit<MessageEvent, 'kind'> {
  kind: 'AppCall';
  callId: string;
}
export interface ClientEventMap {
  Attachment: VeilidStateAttachment & { kind: 'Attachment' };
  ValueChange: ValueChange;
  RouteChange: { kind: 'RouteChange'; deadRoutes: string[]; deadRemoteRoutes: string[] };
  AppMessage: MessageEvent;
  AppCall: CallEvent;
  Shutdown: { kind: 'Shutdown' };
}
export interface Subscription {
  /** Initial local watch intent, not remote registration confirmation. */
  readonly requested: boolean;
  close(): Promise<void>;
}
export interface ReadableRecord<V> {
  readonly key: string;
  readonly owner: string;
  readonly schema: SerializedSchema;
  readonly subkeys: number;
  readonly writable: boolean;
  /** Force asks the SDK to refresh; a cached result can still be returned. */
  get(
    subkey?: number,
    options?: { force?: boolean },
  ): Promise<{ value: V; seq: number; writer: string } | null>;
  inspect(ranges?: SubkeyRanges, scope?: DHTReportScope): Promise<DHTRecordReport>;
  /** Queue drain only, never a remote receipt. */
  flush(timeoutMs?: number): Promise<boolean>;
  subscribe(
    ranges: SubkeyRanges,
    listener: (event: WatchChange) => void | Promise<void>,
  ): Promise<Subscription>;
  close(): Promise<void>;
  /** Delete local storage and discard pending writes; never deletes remote copies. */
  deleteLocal(options: { discardPending: true }): Promise<void>;
}
export interface WritableRecord<V> extends ReadableRecord<V> {
  readonly writable: true;
  /** Secret writer capability; never log or share with readers. */
  exportWriter(): string;
  set(subkey: number, value: V, options?: WriteOptions): Promise<WriteResult>;
  /** Convenience for writing subkey zero; caller controls publication protocol. */
  publishInitial(value: V, options?: WriteOptions): Promise<WriteResult>;
}
/** Bounded retries for private-route allocation only; no automatic message retries. */
export interface PrivateRouteRetryOptions {
  /** Total native attempts including the first; default 5 (1–10). */
  maxAttempts?: number;
  /** Initial backoff in milliseconds; default 1000 (0–60000). */
  initialDelayMs?: number;
  /** Maximum delay in milliseconds; default 8000 (0–60000). */
  maxDelayMs?: number;
}
export interface LocalRoute {
  readonly id: string;
  readonly kind: 'local';
  readonly valid: boolean;
  exportBlob(): Uint8Array;
  release(): Promise<void>;
}
export interface RemoteRoute {
  readonly id: string;
  readonly kind: 'remote';
  readonly valid: boolean;
  release(): Promise<void>;
}
export interface ManagedClient<V, K> {
  readonly state: ClientState;
  /** Borrowed advanced escape hatch; do not free or start/stop independently. */
  readonly sdk: Sdk | undefined;
  readonly routingContext: VeilidRoutingContext | null | undefined;
  start(options?: StartOptions): Promise<ManagedClient<V, K>>;
  ready(options?: ReadyOptions): Promise<void>;
  stop(): Promise<void>;
  on<T extends keyof ClientEventMap>(
    kind: T,
    listener: (event: ClientEventMap[T]) => void | Promise<void>,
  ): () => void;
  readonly records: {
    create(options?: {
      subkeys?: number;
      schema?: RecordSchema;
      writer?: string;
      context?: K;
    }): Promise<WritableRecord<V>>;
    open(key: string, options: { writer: string; context?: K }): Promise<WritableRecord<V>>;
    open(key: string, options?: { writer?: null; context?: K }): Promise<ReadableRecord<V>>;
  };
  readonly routes: {
    /** Retry only upstream TryAgain; stop cancels backoff and drains an in-flight call. */
    create(spec?: PrivateSpec, options?: PrivateRouteRetryOptions): Promise<LocalRoute>;
    import(blob: Uint8Array): Promise<RemoteRoute>;
  };
  readonly messages: {
    send(route: RemoteRoute, data: Uint8Array): Promise<void>;
    call(route: RemoteRoute, data: Uint8Array): Promise<Uint8Array>;
    onMessage(listener: (event: MessageEvent) => void | Promise<void>): () => void;
    onCall(
      listener: (
        event: CallEvent,
        reply: (data: Uint8Array) => Promise<void>,
      ) => void | Promise<void>,
    ): () => void;
  };
}
/** Create a managed session without starting the SDK. */
export function createClient<V = Uint8Array, K = unknown>(
  options?: ClientOptions<V, K>,
): ManagedClient<V, K>;
/** Create/start a managed session through attachment, not public routing readiness. */
export function createNode<V = Uint8Array, K = unknown>(
  options?: ClientOptions<V, K>,
): Promise<ManagedClient<V, K>>;
export function binaryCodec(): RecordCodec<Uint8Array, unknown>;
/** Explicit JSON codec; does not provide application-layer encryption. */
export function jsonCodec<V = unknown>(): RecordCodec<V, unknown>;
export function loadSdk(): Promise<Sdk>;
