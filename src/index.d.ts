// SPDX-License-Identifier: MPL-2.0

import type {
  DHTSchema,
  VeilidConfig,
  VeilidRoutingContext,
  VeilidStateAttachment,
  VeilidUpdate,
  veilidClient,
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
  schema: unknown;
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
  closeAll(): Promise<void>;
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
  loadSdk: () => Promise<Sdk>;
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
  constructor(options: NodeOptions<A>);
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
  /** Stop the current core before switching scope. */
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
