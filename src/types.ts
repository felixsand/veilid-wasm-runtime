// SPDX-License-Identifier: MPL-2.0
import type {
  VeilidRoutingContext,
  AttachmentState,
  VeilidStateAttachment,
  DHTRecordReport,
  DHTReportScope,
  PrivateSpec,
} from '../vendor/veilid_wasm.js';
import type { SDK_VERSION } from './utils.js';

/** Module namespace of the upstream WASM SDK. */
export type Sdk = typeof import('../vendor/veilid_wasm.js');

/** Supported overrides; omitted settings retain upstream defaults. */
export interface Configuration {
  programName?: string;
  bootstrap?: string[] | null;
  maxConnections?: number;
  transport?: 'auto' | 'wss' | 'webtransport';
}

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

/** Scheduling priority across eligible record queues; never jumps a same-record barrier. */
export type OperationPriority = 'foreground' | 'normal' | 'background';

export interface SchedulerOptions {
  /** Default Infinity preserves 0.2.0 cross-record concurrency. */
  maxConcurrent?: number;
  /** Serve the oldest eligible operation after this many priority overtakes (default 4). */
  foregroundBurst?: number;
  /** Opt-in: overlap one local read with a running network read/watch on the same record.
   * Never overlaps mutation or lifecycle operations. Validate on your deployment. */
  parallelLocalReads?: boolean;
}

export interface OperationOptions {
  priority?: OperationPriority;
  /** Only mark truly read-only native cache/read/watch operations as local/network. */
  kind?: 'exclusive' | 'network' | 'local';
}

export interface OperationDiagnostics {
  queued: number;
  active: number;
  completed: number;
  failed: number;
  peak: number;
}

export interface BrowserWake {
  reasons: ('visible' | 'pageshow' | 'online')[];
}

export interface RuntimeDiagnostics {
  sdkVersion: typeof SDK_VERSION;
  state: ClientState;
  publicInternetReady: boolean | null;
  /** Normalized SDK attachment quality; null before a valid snapshot. */
  attachmentState: AttachmentState | null;
  livePeerCount: number | null;
  reliablePeerCount: number | null;
  leaseHeld: boolean;
  shutdownFailed: boolean;
  maxConnections: number | null;
  timings: Record<string, { count: number; lastMs: number; maxMs: number; meanMs: number }>;
  operations: OperationDiagnostics | null;
  /** SDK-local write counters; not remote delivery counts. */
  writes: Record<string, number>;
}

export interface ManagedDiagnostics extends RuntimeDiagnostics {
  managed: {
    records: number;
    operations: number;
    observations: number;
    watches: { records: number; listeners: number };
  };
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

/** Lifecycle integration hooks, optional lease coordination and adapter factory. */
export interface NodeOptions<A> {
  loadSdk?: () => Promise<Sdk>;
  loadConfig?: () => Promise<Configuration>;
  acquireLease?: (name: string, options: LeaseOptions) => Promise<ReleaseLease | null>;
  sleep?: (ms: number) => Promise<void>;
  clock?: () => number;
  attachTimeout?: number;
  adapterFactory?: (sdk: Sdk, ctx: VeilidRoutingContext) => A | null;
  connectionLabel?: string;
  busyMessage?: string;
}

/** Registration state; task becomes null when settled. */
export interface WatchStatus {
  task: Promise<void> | null;
  at: number;
}

/** Managed lifecycle states; stopped clients cannot be restarted. */
export type ClientState = 'idle' | 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';

export type SubkeyRanges = [number, number][];

export type SerializedSchema =
  | { DFLT: { oCnt: number } }
  | { SMPL: { oCnt: number; members: { mKey: string; mCnt: number }[] } };

/** Public key and secret writer capability for a DHT member. */
export interface MemberCredentials {
  writer: string;
  publicKey: string;
}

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
  scheduler?: SchedulerOptions;
  /** Enable wake hints, attachment refresh and watch reconciliation (default false). */
  browserLifecycle?: boolean;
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
  priority?: OperationPriority;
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

export interface ObservedValue<V> {
  subkey: number;
  sequence: number;
  writer: string;
  value: V;
  /** Network means a forced read request, not proof of remote freshness. */
  source: 'watch' | 'local' | 'network';
}

export interface ObservationOptions<V> {
  subkeys?: SubkeyRanges;
  onChange: (update: ObservedValue<V>) => void | Promise<void>;
  onError?: (error: unknown) => void | Promise<void>;
  /** Application-specific writer/payload validation; must not invoke close or await own observer. */
  accept?: (update: ObservedValue<V>) => boolean | Promise<boolean>;
  /** Enable periodic reads and hinted recovery (default true). */
  recovery?: boolean;
  localIntervalMs?: number;
  networkIntervalMs?: number;
  batchSize?: number;
}

export interface RecordObservation {
  /** Initial bounded forced-read pass settled (not a remote readiness or delivery guarantee). */
  readonly ready: Promise<void>;
  /** Coalesce a bounded forced-read pass with one already in flight. */
  refresh(): Promise<void>;
  /** Stop timers/listener delivery and drain accepted native operations. */
  close(): Promise<void>;
}

export interface ObservationSource<V> {
  get(
    subkey: number,
    options: { force: boolean; priority: OperationPriority },
  ): Promise<{ value: V; seq: number; writer: string } | null>;
  subscribe(ranges: SubkeyRanges, listener: (event: WatchChange) => void): Promise<Subscription>;
  decode?(subkey: number, data: Uint8Array): V | Promise<V>;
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
    options?: { force?: boolean; priority?: OperationPriority },
  ): Promise<{ value: V; seq: number; writer: string } | null>;
  inspect(
    ranges?: SubkeyRanges,
    scope?: DHTReportScope,
    options?: { priority?: OperationPriority },
  ): Promise<DHTRecordReport>;
  /** Queue drain only, never a remote receipt. */
  flush(timeoutMs?: number): Promise<boolean>;
  subscribe(
    ranges: SubkeyRanges,
    listener: (event: WatchChange) => void | Promise<void>,
  ): Promise<Subscription>;
  observe(options: ObservationOptions<V>): RecordObservation;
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
  getDiagnostics(): ManagedDiagnostics;
  /** Refresh the cached attachment snapshot; concurrent native requests are coalesced. */
  refreshAttachment(): Promise<void>;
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
    /** Generate a member writer locally without creating a record. Keep writer secret. */
    createMember(): Promise<MemberCredentials>;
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
