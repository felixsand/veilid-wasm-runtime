// SPDX-License-Identifier: MPL-2.0

import type {
  VeilidRoutingContext,
  VeilidStateAttachment,
  VeilidUpdate,
  AttachmentState,
} from '../vendor/veilid_wasm.js';
import type {
  Sdk,
  NodeOptions,
  LeaseOptions,
  ReleaseLease,
  Progress,
  ClientState,
  ClientEventMap,
  Configuration,
  RuntimeDiagnostics,
  OperationDiagnostics,
} from './types.js';
import {
  SDK_VERSION,
  sleepDefault,
  notify,
  publicError,
  transient,
  random,
  peerCount,
  errorProperty,
} from './utils.js';
import { makeConfig } from './configuration.js';
import { createSdkLoader } from './loader.js';
import { copyUpdate, releaseUpdate, EventHub } from './events.js';
import { makeDeferred } from './internal.js';

// The native core is global to the SDK module, not to this JS class.
const owners = new WeakMap<Sdk['veilidClient'], object>();
const attachmentStates = new Set<AttachmentState>([
  'Detached',
  'Detaching',
  'Attaching',
  'AttachedWeak',
  'AttachedFair',
  'AttachedGood',
  'AttachedStrong',
  'AttachedFull',
]);

type Timing = { n: number; last: number; max: number; sum: number };
type AdapterHooks = {
  stats?: Record<string, number>;
  getDiagnostics?: () => OperationDiagnostics;
  retire?: () => Promise<void>;
};
/** Own startup, attachment readiness, routing context and lease release.
 * Applications supply namespace selection, configuration and session teardown.
 */
export class VeilidNode<A = unknown> {
  declare loadSdk: () => Promise<Sdk>;
  declare loadConfig: () => Promise<Configuration>;
  declare acquireLease: (name: string, options: LeaseOptions) => Promise<ReleaseLease | null>;
  declare sleep: (ms: number) => Promise<void>;
  declare clock: () => number;
  declare attachTimeout: number;
  declare adapterFactory: (sdk: Sdk, ctx: VeilidRoutingContext) => A | null;
  declare connectionLabel: string;
  declare busyMessage: string;
  declare coreEpoch: number;
  declare state: ClientState;
  declare lifecycleTail: Promise<void>;
  declare events: EventHub;
  declare role: string | null;
  declare sid?: string;
  declare lastAttachment: VeilidStateAttachment | null;
  declare modeValue: string;
  declare errors: number;
  declare timings: Record<string, Timing>;
  declare activeTimings: Map<{ name: string; start: number }, { name: string; start: number }>;
  declare leaseRelease?: ReleaseLease | null;
  declare stage?: string;
  declare attachedAt?: number | null;
  declare coreStartedAt?: number;
  declare warmupMs?: number | null;
  declare readyWake?: (() => void) | null;
  declare attachmentRefresh?: Promise<void> | null;
  declare sdk?: Sdk;
  declare client?: Sdk['veilidClient'];
  declare ctx?: VeilidRoutingContext | null;
  declare dht?: A | null;
  declare coreStopFailed?: boolean;
  declare flowLimit?: number;
  declare onMode?: (value: string) => void;
  declare yielding?: Promise<unknown>;
  declare lastFailure?: string | null;
  declare starting?: Promise<void> | null;
  declare leaseStatus?: string;
  declare warmReuse?: number;
  declare secretTail?: Promise<unknown>;

  constructor({
    loadSdk = createSdkLoader(),
    loadConfig = async () => ({}),
    acquireLease = async () => null,
    sleep = sleepDefault,
    clock = () => Date.now(),
    attachTimeout = 90000,
    adapterFactory = () => null,
    connectionLabel = 'Veilid',
    busyMessage = 'Another tab is using this browser connection.',
  }: NodeOptions<A> = {}) {
    Object.assign(this, {
      loadSdk,
      loadConfig,
      acquireLease,
      sleep,
      clock,
      attachTimeout,
      adapterFactory,
      connectionLabel,
      busyMessage,
    });
    this.coreEpoch = 0;
    this.state = 'idle';
    this.lifecycleTail = Promise.resolve();
    this.events = new EventHub();
    this.role = null;
    this.lastAttachment = null;
    this.modeValue = 'connecting';
    this.errors = 0;
    this.timings = {};
    this.activeTimings = new Map();
  }
  /** Check whether the requested namespace differs from the active namespace. */
  scopeChanged(_role: string, sid: string) {
    return this.sid !== sid;
  }
  /** Acquire the configured lease and return the namespace. */
  async acquireNamespace(_role: string, sid: string, options: LeaseOptions) {
    this.leaseRelease = await this.acquireLease(sid, options);
    return sid;
  }
  /** Hook for producing the SDK configuration before startup. */
  configure(
    client: Sdk['veilidClient'],
    namespace: string,
    overrides: Configuration,
    _role?: string,
  ) {
    return makeConfig(client, namespace, overrides);
  }
  /** Internal switch hook; call stopCore for independent shutdown. Overrides must not enqueue stopCore. */
  async releaseForSwitch() {
    await this._shutdown();
  }
  /** Advisory release hook; base implementation never yields. */
  async yieldIdleLease(_name?: string) {
    return false;
  }
  /** Hook invoked after the native context and adapter exist. */
  onCoreStarted() {
    this.stage = 'warming connection';
  }
  /** Handle SDK events; overriding ValueChange requires explicit wrapper ownership. */
  onUpdate(event: VeilidUpdate) {
    let snapshot;
    try {
      if (event.kind === 'Attachment') this.updateAttachment(event);
      snapshot = copyUpdate(event);
    } catch {
      // Malformed updates must not escape into the native callback.
    } finally {
      releaseUpdate(event);
    }
    if (snapshot) this.events.emit(snapshot.kind, snapshot);
  }
  on<K extends keyof ClientEventMap>(
    kind: K,
    listener: (event: ClientEventMap[K]) => void | Promise<void>,
  ) {
    return this.events.on(kind, listener);
  }
  updateAttachment(event: VeilidStateAttachment) {
    this.lastAttachment = event;
    if (event.publicInternetReady === true) {
      this.attachedAt ??= this.clock();
      this.warmupMs ??= Math.max(0, this.attachedAt - (this.coreStartedAt ?? this.attachedAt));
      this.readyWake?.();
    }
  }
  /** Refresh the current attachment snapshot, coalescing concurrent requests. */
  refreshAttachment() {
    if (this.attachmentRefresh) return this.attachmentRefresh;
    const epoch = this.coreEpoch;
    const client = this.client;
    if (!client || !this.ctx || this.state !== 'running') return Promise.resolve();
    this.attachmentRefresh = (async () => {
      const event = (await client.getState()).attachment;
      if (epoch === this.coreEpoch) this.onUpdate({ ...event, kind: 'Attachment' });
    })().finally(() => {
      this.attachmentRefresh = null;
    });
    return this.attachmentRefresh;
  }
  /** Aggregate diagnostics only: avoid arbitrary timing labels, errors or identifiers. */
  getDiagnostics(): RuntimeDiagnostics {
    const labels = [
      'browser lease',
      'SDK available',
      'config fetch',
      'platform initialize',
      'core startup',
      'attach request',
      'routing readiness',
      'SDK JavaScript import',
      'WASM response headers',
      'WASM streaming initialize',
      'WASM resource transfer',
    ];
    const timings: RuntimeDiagnostics['timings'] = {};
    for (const label of labels) {
      const t = this.timings[label];
      if (t)
        timings[label] = {
          count: t.n,
          lastMs: t.last,
          maxMs: t.max,
          meanMs: Math.round(t.sum / t.n),
        };
    }
    const a = this.lastAttachment;
    const counts: Record<string, number> = {};
    const adapter = this.dht as AdapterHooks | null | undefined;
    for (const k of [
      'attempts',
      'confirmed',
      'queued',
      'conflicts',
      'failures',
      'rootRecoveryAttempts',
      'rootRecoveryConfirmed',
      'rootQueued',
      'rootFlushes',
      'rootFlushTimeouts',
      'rootReplays',
      'rootReplayConfirmed',
      'rootReplayDeferred',
    ]) {
      const value = adapter?.stats?.[k];
      if (typeof value === 'number' && Number.isFinite(value)) counts[k] = value;
    }
    return {
      sdkVersion: SDK_VERSION,
      state: this.state,
      publicInternetReady:
        typeof a?.publicInternetReady === 'boolean' ? a.publicInternetReady : null,
      attachmentState: a && attachmentStates.has(a.state) ? a.state : null,
      livePeerCount: peerCount(a?.livePeerCount),
      reliablePeerCount: peerCount(a?.reliablePeerCount),
      leaseHeld: !!this.leaseRelease,
      shutdownFailed: !!this.coreStopFailed,
      maxConnections:
        typeof this.flowLimit === 'number' && Number.isFinite(this.flowLimit)
          ? this.flowLimit
          : null,
      timings,
      operations: adapter?.getDiagnostics?.() ?? null,
      writes: counts,
    };
  }
  /** Accumulate rounded timing statistics in milliseconds. */
  recordTiming(name: string, ms: number) {
    ms = Math.max(0, Math.round(ms));
    const t = this.timings[name] ?? { n: 0, last: 0, max: 0 };
    t.n++;
    t.last = ms;
    t.max = Math.max(t.max, ms);
    t.sum = (t.sum ?? 0) + ms;
    this.timings[name] = t;
  }
  /** Execute an operation and record its elapsed time. */
  async timed<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
    const start = this.clock(),
      token = { name, start };
    this.activeTimings.set(token, token);
    try {
      return await fn();
    } finally {
      this.activeTimings.delete(token);
      this.recordTiming(name, this.clock() - start);
    }
  }
  mode(v: string) {
    if (this.modeValue !== v) {
      this.modeValue = v;
      notify(this.onMode, v);
    }
  }
  describeNetwork() {
    const a = this.lastAttachment;
    return a
      ? `${a.state}, public Internet ${a.publicInternetReady ? 'ready' : 'not ready'}, ${a.livePeerCount ?? '?'} live peers, ${a.reliablePeerCount ?? '?'} reliable peers`
      : 'Network state unavailable.';
  }
  private isRoutingReady(): boolean {
    // Attachment callbacks may replace the snapshot during an awaited poll.
    return this.lastAttachment?.publicInternetReady === true;
  }
  /** Wait for public Internet routing readiness using attachment events and polling. */
  async waitReady(progress?: Progress) {
    const until = this.clock() + this.attachTimeout;
    const epoch = this.coreEpoch;
    const check = () => {
      if (epoch !== this.coreEpoch || this.state !== 'running')
        throw Error('Veilid core stopped while waiting for routing.');
    };
    do {
      check();
      const attachment = (await this.client!.getState()).attachment;
      check();
      this.lastAttachment = attachment;
      notify(
        progress,
        `${this.connectionLabel} · Connecting to Veilid DHT. ${this.describeNetwork()}`,
      );
      // Public routing readiness, not a threshold of reliable peers.
      if (this.lastAttachment.publicInternetReady === true) {
        this.attachedAt ??= this.clock();
        return;
      }
      // Wake on the SDK attachment event rather than waiting for the next
      // poll. Keep a short polling fallback for missed events and fixtures.
      const { promise: changed, resolve: wake } = makeDeferred<void>();
      this.readyWake = wake;
      try {
        await Promise.race([changed, this.sleep(300)]);
      } finally {
        if (this.readyWake === wake) this.readyWake = null;
      }
      check();
      if (this.isRoutingReady()) {
        this.attachedAt ??= this.clock();
        return;
      }
    } while (this.clock() < until);
    throw Error(
      'Veilid public Internet routing is not ready. Retry to keep warming the connection.',
    );
  }
  /** Start and attach the core, without waiting for public Internet routing readiness. */
  _lifecycle(operation: () => Promise<void>) {
    const task = this.lifecycleTail.catch(() => {}).then(operation);
    this.lifecycleTail = task;
    return task;
  }
  ensureCore(
    role: string,
    sid: string,
    options: { foreground?: boolean; progress?: Progress } = {},
  ) {
    return this._lifecycle(() => this._ensureCore(role, sid, options));
  }
  async _ensureCore(
    role: string,
    sid: string,
    { foreground = false, progress }: { foreground?: boolean; progress?: Progress } = {},
  ) {
    if (this.yielding) await this.yielding;
    if (this.coreStopFailed) await this._shutdown();
    if (this.ctx) {
      if (this.role !== role || this.scopeChanged(role, sid)) await this.releaseForSwitch();
      else return;
    }
    this.state = 'starting';
    this.role = role;
    this.sid = sid;
    this.stage = 'connecting';
    this.lastFailure = null;
    this.coreStartedAt = this.clock();
    this.warmupMs = null;
    // Settle startup cleanup inside the shared promise so a foreground
    // request cannot race a rejected prewarm's shutdown.
    this.starting = (async () => {
      this.leaseStatus = 'acquiring';
      const onWait = (message: string) => {
        this.leaseStatus = 'waiting for another tab';
        this.stage = 'waiting for browser connection';
        notify(progress, message);
      };
      let namespace;
      try {
        namespace = await this.timed('browser lease', async () => {
          return this.acquireNamespace(role, sid, { foreground, onWait });
        });
      } catch (e) {
        this.leaseStatus =
          errorProperty(e, 'message') === this.busyMessage
            ? 'blocked by another tab'
            : 'acquisition failed';
        throw e;
      }
      this.leaseStatus = this.leaseRelease ? 'held' : 'unavailable (browser has no Web Locks)';
      const [sdk, overrides] = await Promise.all([
        this.timed('SDK available', () => this.loadSdk()),
        this.timed('config fetch', () => this.loadConfig()),
      ]);
      this.sdk = sdk;
      const client = (this.client = sdk.veilidClient);
      if (
        this.client.versionString() !== SDK_VERSION ||
        this.client.features().includes('footgun-nodeid-target')
      )
        throw Error('Veilid release mismatch. Deploy the matching upstream SDK.');
      if (owners.has(this.client) && owners.get(this.client) !== this)
        throw Error('Another VeilidNode owns this SDK core.');
      if (!this.client.isShutdown())
        throw Error('The SDK core is already running outside this node.');
      owners.set(this.client, this);
      await this.timed('platform initialize', () =>
        client.initializeCore({
          logging: { api: { enabled: false }, performance: { enabled: false } },
        }),
      );
      const config = this.configure(this.client, namespace, overrides, role);
      this.flowLimit = config.network.maxConnections;
      await this.timed('core startup', () => {
        const epoch = ++this.coreEpoch;
        return client.startupCore((event) => {
          if (epoch === this.coreEpoch && this.state !== 'stopping') this.onUpdate(event);
          else releaseUpdate(event);
        }, config);
      });
      await this.timed('attach request', () => client.attach());
      // Stock 0.6.0 rejects Unsafe without a footgun feature. Retain the
      // SDK's default safe/PreferOrdered context. This
      // affects DHT RPC routing only; no direct NodeID/app messaging is used.
      this.ctx = this.sdk.VeilidRoutingContext.create();
      this.dht = this.adapterFactory(this.sdk, this.ctx);
      this.onCoreStarted();
      this.state = 'running';
    })()
      .catch(async (e) => {
        try {
          await this._shutdown();
        } catch (cleanup) {
          throw new AggregateError([e, cleanup], 'Startup and cleanup failed.');
        }
        throw e;
      })
      .finally(() => {
        this.starting = null;
      });
    await this.starting;
  }
  /** Ensure foreground startup and record warm reuse. */
  async prepareCore(role: string, sid: string, progress?: Progress) {
    const warmedCore = this.coreStartedAt;
    const wasWarming = !!(this.starting || this.ctx);
    await this.ensureCore(role, sid, { foreground: true, progress });
    if (wasWarming && warmedCore === this.coreStartedAt) this.warmReuse = (this.warmReuse ?? 0) + 1;
  }
  /** Wait for readiness and record warmup duration. */
  async ready(progress?: Progress) {
    await this.timed('routing readiness', () => this.waitReady(progress));
    this.warmupMs = Math.max(0, (this.attachedAt ?? this.clock()) - this.coreStartedAt!);
  }
  /** Start in foreground, then wait for routing readiness. */
  async init(role: string, sid: string, progress?: Progress) {
    await this.prepareCore(role, sid, progress);
    await this.ready(progress);
  }
  async retry<T>(
    task: () => T | Promise<T>,
    progress: Progress | undefined,
    label: string,
    attempts = 4,
    active = () => true,
  ): Promise<T> {
    this.stage = label;
    notify(progress, label + '…');
    for (let i = 0; ; i++) {
      if (!active()) throw Error('Operation stopped.');
      try {
        return await task();
      } catch (e) {
        this.lastFailure = publicError(e).message;
        if (!transient(e) || i >= attempts - 1) throw e;
        this.errors++;
        notify(progress, `${label} — waiting for Veilid (retry ${i + 1}/${attempts - 1})…`);
        await this.sleep(Math.min(8000, 1000 * 2 ** i) + random(1)[0]);
      }
    }
  }
  /** Load a JSON value from the SDK user-secret store or return null. */
  async loadSecret<T = unknown>(key: string): Promise<T | null> {
    if (this.state !== 'running') throw Error('Veilid core is not running.');
    const client = this.client!;
    const task = (this.secretTail ?? Promise.resolve())
      .catch(() => {})
      .then(() => client.loadUserSecret(key));
    this.secretTail = task;
    const v = await task;
    return v ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(v)) : null;
  }
  /** Serialize and save a JSON value through the SDK user-secret store. */
  async saveSecret(key: string, value: unknown) {
    if (this.state !== 'running') throw Error('Veilid core is not running.');
    const bytes = new TextEncoder().encode(JSON.stringify(value)),
      client = this.client!;
    const task = (this.secretTail ?? Promise.resolve())
      .catch(() => {})
      .then(() => client.saveUserSecret(key, bytes));
    this.secretTail = task;
    await task;
  }
  /** Shut down core and release lease; retain lease if native shutdown fails. */
  stopCore() {
    return this._lifecycle(() => this._shutdown());
  }
  async _shutdown() {
    this.state = 'stopping';
    ++this.coreEpoch;
    this.readyWake?.();
    // A failed shutdown must not hand the namespace to another tab while
    // the native core may still be running.
    try {
      if (this.client && owners.get(this.client) === this) {
        await this.secretTail?.catch(() => {});
        await this.attachmentRefresh?.catch(() => {});
        const adapter = this.dht as AdapterHooks | null | undefined;
        if (typeof adapter?.retire === 'function') await adapter.retire();
        if (!this.client.isShutdown()) await this.client.shutdownCore();
      }
    } catch (e) {
      this.state = 'failed';
      this.coreStopFailed = true;
      this.leaseStatus = 'shutdown failed; lock retained';
      throw e;
    }
    this.coreStopFailed = false;
    if (this.client && owners.get(this.client) === this) owners.delete(this.client);
    const held = !!this.leaseRelease;
    try {
      this.ctx?.free();
    } finally {
      this.ctx = null;
      this.dht = null;
      this.leaseRelease?.();
      this.leaseRelease = null;
      this.role = null;
      this.state = 'stopped';
      this.attachedAt = null;
      this.lastAttachment = null;
      if (held) this.leaseStatus = 'released';
    }
  }
}
