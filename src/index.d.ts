// SPDX-License-Identifier: MPL-2.0

import type {
  DHTSchema,
  VeilidConfig,
  VeilidRoutingContext,
  VeilidStateAttachment,
  VeilidUpdate,
  veilidClient,
} from '../vendor/veilid_wasm.js';

export type Sdk = typeof import('../vendor/veilid_wasm.js');
export interface Configuration {
  programName?: string;
  bootstrap?: string[] | null;
  maxConnections?: number;
  transport?: 'auto' | 'wss' | 'webtransport';
}
export const SDK_VERSION: '0.6.0';
export function makeConfig(
  client: typeof veilidClient,
  namespace: string,
  overrides?: Configuration,
): VeilidConfig;
export function publicError(error: unknown): Error;
export function transient(error: unknown): boolean;
export function sleepDefault(ms: number): Promise<void>;
export function random(n: number): Uint8Array;
export const publicPattern: RegExp;
export const keyPattern: RegExp;
export function bareKey(key: string): string;
export function textOf(key: unknown): string | undefined;
export function same(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean;
export function notify<T>(fn: ((value: T) => void) | undefined, value: T): void;

export interface RecordCodec<V, K> {
  encode(key: K, record: string, subkey: number, value: V): Promise<Uint8Array>;
  decode(key: K, record: string, subkey: number, bytes: Uint8Array): Promise<V>;
}
export type Delivery = 'queued' | 'locally settled' | 'unknown';
export interface RecordDescriptor {
  key: string;
  owner: string;
  schema: unknown;
  created?: boolean;
  defaultWriter?: string | null;
}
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
  generate(): string;
  publicKey(writer: string): string;
  memberId(publicKey: string): string;
  memberSchema(publicKey: string, memberCount?: number, ownerCount?: number): DHTSchema;
  sharedSecret(writer: string, other: string, domain: Uint8Array): string;
  keyFor(schema: DHTSchema, writer: string): Promise<string>;
  ensure(schema: DHTSchema, writer: string, existing?: string | null): Promise<RecordDescriptor>;
  open(key: string, writer?: string | null): Promise<RecordDescriptor>;
  read(
    key: string,
    subkey: number,
    crypt: K,
    force?: boolean,
  ): Promise<{ value: V; seq: number; writer: string } | null>;
  write(key: string, subkey: number, crypt: K, value: V): Promise<void>;
  publishCandidate(
    key: string,
    crypt: K,
    value: V,
    options?: { onStep?: (step: string, cap?: number) => void; waitMs?: number | (() => number) },
  ): Promise<'recovered' | 'online'>;
  publishRoot(
    key: string,
    crypt: K,
    value: V,
    onRecovery?: (...args: unknown[]) => void,
    waitMs?: number,
    step?: (step: string, cap?: number) => void,
  ): Promise<'recovered' | 'online'>;
  queueOwned(key: string, crypt: K, value: V, kind?: string): Promise<boolean>;
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer?: string | null,
    detail?: boolean,
  ): Promise<boolean | { delivery: Delivery }>;
  rootPublicationLocal(
    key: string,
    crypt: K,
    raw: string,
  ): Promise<{ seq: number | null; pending: boolean; matched: boolean; bytes?: Uint8Array }>;
  watch(key: string, first: number, last?: number): Promise<boolean>;
  localSequence(key: string, subkey: number): Promise<number | null | undefined>;
  inspectSlots(
    key: string,
    capacity: number,
    local?: boolean,
  ): Promise<{ slot: number; seq: number }[]>;
  discardUnpublished(key: string): Promise<void>;
  closeAll(): Promise<void>;
}
export type Progress = (message: string) => void;
export type ReleaseLease = () => void;
export interface LeaseOptions {
  foreground?: boolean;
  onWait?: Progress;
  requestRelease?: (name: string) => void;
  waitMs?: number;
  busyMessage?: string;
  waitMessage?: string;
}
export function browserLease(
  name: string,
  locks?: LockManager,
  options?: LeaseOptions,
): Promise<ReleaseLease | null>;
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
export class VeilidNode<A = unknown> {
  constructor(options: NodeOptions<A>);
  sdk?: Sdk;
  client?: typeof veilidClient;
  ctx?: VeilidRoutingContext | null;
  dht?: A | null;
  lastAttachment: VeilidStateAttachment | null;
  modeValue: string;
  ensureCore(
    role: string,
    namespace: string,
    options?: { foreground?: boolean; progress?: Progress },
  ): Promise<void>;
  prepareCore(role: string, namespace: string, progress?: Progress): Promise<void>;
  waitReady(progress?: Progress): Promise<void>;
  ready(progress?: Progress): Promise<void>;
  init(role: string, namespace: string, progress?: Progress): Promise<void>;
  refreshAttachment(): Promise<void>;
  stopCore(): Promise<void>;
  onUpdate(event: VeilidUpdate): void;
  timed<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
  recordTiming(name: string, ms: number): void;
  loadSecret<T = unknown>(key: string): Promise<T | null>;
  saveSecret(key: string, value: unknown): Promise<void>;
  scopeChanged(role: string, namespace: string): boolean;
  acquireNamespace(role: string, namespace: string, options: LeaseOptions): Promise<string>;
  configure(
    client: typeof veilidClient,
    namespace: string,
    overrides: Configuration,
    role?: string,
  ): VeilidConfig;
  releaseForSwitch(): Promise<void>;
  yieldIdleLease(name: string): Promise<boolean>;
  onCoreStarted(): void;
}
export function createSdkLoader(options?: {
  timed?: <T>(name: string, fn: () => T | Promise<T>) => T | Promise<T>;
  recordTiming?: (name: string, ms: number) => void;
}): () => Promise<Sdk>;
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
  canRegister(key: string): boolean;
  register(
    key: string,
    register: () => boolean | Promise<boolean>,
    onError?: (error: unknown) => void,
  ): WatchStatus | undefined;
  lose(key: string): void;
  close(): boolean;
}
