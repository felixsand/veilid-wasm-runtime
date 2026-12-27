// SPDX-License-Identifier: MPL-2.0

import {
  publicPattern,
  keyPattern,
  bareKey,
  textOf,
  same,
  publicError,
  transient,
  errorProperty,
} from './utils.js';
import { OperationScheduler } from './scheduler.js';
import type {
  Sdk,
  RecordCodec,
  RecordDescriptor,
  OperationOptions,
  OperationPriority,
  SchedulerOptions,
  Delivery,
  SerializedSchema,
  MemberCredentials,
} from './types.js';
import type {
  VeilidRoutingContext,
  DHTSchema,
  DHTRecordDescriptor,
  SetDHTValueOptions,
  CryptoKind,
} from '../vendor/veilid_wasm.js';

const VLD0 = 'VLD0' as CryptoKind;

type Priority = { priority?: OperationPriority };
type Step = (step: string, cap?: number) => void;
type PublicationOptions = Priority & { onStep?: Step; waitMs?: number | (() => number) };
type LocalPublication = {
  seq: number | null;
  pending: boolean;
  matched: boolean;
  bytes?: Uint8Array;
};
type PendingWrite = { raw: string; data: Uint8Array; nextSeq: number };
type DeliveryStats = { pending: number; settled: number; unknown: number; last: Delivery };

function isSequence(value: unknown): value is number {
  return Number.isInteger(value);
}
export class DhtAdapter<V = unknown, K = unknown> {
  declare encode: RecordCodec<V, K>['encode'];
  declare decode: RecordCodec<V, K>['decode'];
  declare rootObservationMs: number;
  declare newRootFlushMs: number;
  declare sdk: Sdk;
  declare client: Sdk['veilidClient'];
  declare readonly ctx: VeilidRoutingContext;
  declare opened: Map<string, RecordDescriptor>;
  declare scheduler: OperationScheduler;
  declare creations: Set<Promise<RecordDescriptor>>;
  declare closing: boolean;
  declare retired: boolean;
  declare pendingWrites: Map<string, PendingWrite>;
  declare queuedRoots: Map<string, { raw: string; seq: number | null; observedAt: number }>;
  declare readonly delivery: Record<string, DeliveryStats>;
  declare readonly stats: Record<string, number>;
  declare closeTask?: Promise<void> | null;
  constructor(
    sdk: Sdk,
    ctx: VeilidRoutingContext,
    {
      encode,
      decode,
      rootObservationMs = 300000,
      newRootFlushMs = 15000,
      scheduler,
    }: RecordCodec<V, K> & {
      rootObservationMs?: number;
      newRootFlushMs?: number;
      scheduler?: SchedulerOptions;
    },
  ) {
    if (typeof encode !== 'function' || typeof decode !== 'function')
      throw Error('A record codec is required.');
    Object.assign(this, { encode, decode, rootObservationMs, newRootFlushMs });
    this.sdk = sdk;
    this.client = sdk.veilidClient;
    this.ctx = ctx;
    this.opened = new Map();
    this.scheduler = new OperationScheduler(scheduler);
    this.creations = new Set();
    this.closing = false;
    this.retired = false;
    this.pendingWrites = new Map();
    this.queuedRoots = new Map();
    this.delivery = {};
    this.stats = { attempts: 0, confirmed: 0, conflicts: 0, failures: 0 };
  }
  typed(key: string) {
    if (!keyPattern.test(key)) throw Error('Invalid DHT record key.');
    return this.sdk.RecordKey.parse(key);
  }
  pair(value: string) {
    return this.sdk.KeyPair.parse(value);
  }
  /** Generate a secret VLD0 writer keypair as text. */
  generate() {
    const c = this.client.getCrypto(VLD0);
    let p;
    try {
      p = c.generateKeyPair();
      return p.toString();
    } finally {
      p?.free();
      c.free();
    }
  }
  /** Generate member credentials without creating a record. The writer is secret. */
  createMember(): MemberCredentials {
    const writer = this.generate();
    return { writer, publicKey: this.publicKey(writer) };
  }
  /** Extract the typed public key from a writer keypair. */
  publicKey(writer: string) {
    const p = this.pair(writer);
    let k;
    try {
      k = p.key;
      return k.toString();
    } finally {
      k?.free();
      p.free();
    }
  }
  /** Derive the encoded bare member identifier. */
  memberId(publicKey: string) {
    const p = this.sdk.PublicKey.parse(publicKey);
    let m, v;
    try {
      m = this.client.generateMemberId(p);
      v = m.value;
      return v.encode();
    } finally {
      v?.free();
      m?.free();
      p.free();
    }
  }
  /** Construct a one-member SMPL schema; manage returned native member wrapper ownership. */
  memberSchema(publicKey: string, memberCount = 1, ownerCount = 1): DHTSchema {
    return {
      SMPL: {
        oCnt: ownerCount,
        members: [
          { mKey: this.sdk.BareMemberId.parse(this.memberId(publicKey)), mCnt: memberCount },
        ],
      },
    };
  }
  /** Derive a secret using caller-provided domain separation bytes. */
  sharedSecret(writer: string, other: string, domain: Uint8Array) {
    const p = this.pair(writer);
    let pub, sec, c, shared;
    try {
      pub = this.sdk.PublicKey.parse(other);
      sec = p.secret;
      c = this.client.getCrypto(VLD0);
      shared = c.generateSharedSecret(pub, sec, domain);
      return shared.toString();
    } finally {
      shared?.free();
      sec?.free();
      pub?.free();
      p.free();
      c?.free();
    }
  }
  /** Derive the bare record ID; not the complete read capability. */
  async keyFor(schema: DHTSchema, writer: string) {
    const p = this.pair(writer);
    let k, pub;
    try {
      pub = p.key;
      k = await this.client.getDHTRecordKey(schema, pub);
      return k.toString();
    } finally {
      k?.free();
      pub?.free();
      p.free();
    }
  }
  descriptor(desc: DHTRecordDescriptor): RecordDescriptor {
    try {
      const key = desc.key.toString();
      const rawOwner = desc.owner.toString();
      const owner = publicPattern.test(rawOwner) ? rawOwner : this.publicKey(rawOwner);
      const schema: SerializedSchema =
        'SMPL' in desc.schema
          ? {
              SMPL: {
                oCnt: desc.schema.SMPL.oCnt,
                members: desc.schema.SMPL.members.map((m) => ({
                  mKey: m.mKey.toString(),
                  mCnt: m.mCnt,
                })),
              },
            }
          : desc.schema;
      return { key, owner, schema };
    } finally {
      for (const member of 'SMPL' in desc.schema ? desc.schema.SMPL.members : [])
        member.mKey?.free?.();
      desc.key?.free?.();
      desc.owner?.free?.();
    }
  }
  /** Create a DHT record, or open the supplied existing full capability. */
  ensure(schema: DHTSchema, writer: string, existing: string | null = null) {
    if (existing) return this.open(existing, writer);
    if (this.retired || this.closing)
      return Promise.reject(Error('DHT adapter is closing or retired.'));
    const task = this._ensure(schema, writer);
    this.creations.add(task);
    return task.finally(() => this.creations.delete(task));
  }
  async _ensure(schema: DHTSchema, writer: string) {
    const bare = await this.keyFor(schema, writer);
    const p = this.pair(writer);
    try {
      const desc = await this.ctx.createDHTRecord(VLD0, schema, p);
      const d = this.descriptor(desc);
      if (!keyPattern.test(d.key) || bareKey(d.key) !== bare)
        throw Error('Unexpected DHT record key.');
      d.created = true;
      d.defaultWriter = writer;
      this.opened.set(d.key, d);
      return d;
    } finally {
      p.free();
    }
  }
  recordOperation<T>(
    key: string,
    operation: () => T | Promise<T>,
    options?: OperationOptions,
  ): Promise<T> {
    if (this.closing || this.retired)
      return Promise.reject(Error('DHT adapter is closing or retired.'));
    return this.scheduler.schedule(bareKey(key), operation, options);
  }
  getDiagnostics() {
    return this.scheduler.snapshot();
  }
  /** Open a record; optional writer grants write access. Serializes per-key open operations. */
  open(key: string, writer: string | null = null) {
    return this.recordOperation(key, () => this.openRecord(key, writer));
  }
  async openRecord(key: string, writer: string | null = null) {
    const cached = this.opened.get(key);
    if (cached && (!writer || cached.defaultWriter === writer)) return cached;
    const k = this.typed(key);
    let p;
    try {
      p = writer ? this.pair(writer) : null;
      const d = this.descriptor(await this.ctx.openDHTRecord(k, p, { rehydrate: false }));
      if (d.key !== key) throw Error('Unexpected DHT record.');
      d.defaultWriter = writer;
      this.opened.set(key, d);
      return d;
    } finally {
      k.free();
      p?.free();
    }
  }
  /** Read/decode a subkey; force defaults to true. Returns null when no value exists. */
  read(key: string, subkey: number, crypt: K, force = true, { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._read(key, subkey, crypt, force), {
      kind: force ? 'network' : 'local',
      priority,
    });
  }
  async _read(key: string, subkey: number, crypt: K, force = true) {
    const k = this.typed(key);
    try {
      const v = await this.ctx.getDHTValue(k, subkey, force);
      if (!v) return null;
      const writer = v.writer.toString();
      v.writer?.free?.();
      return { value: await this.decode(crypt, key, subkey, v.data), seq: v.seq!, writer };
    } finally {
      k.free();
    }
  }
  /** Confirm an online single-writer update using SDK-local sequence and value evidence. */
  write(key: string, subkey: number, crypt: K, value: V, { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._write(key, subkey, crypt, value), { priority });
  }
  async _write(key: string, subkey: number, crypt: K, value: V) {
    // v0.6.0 may return undefined after an online fanout misses consensus
    // even with allowOffline:false (set_value.rs converts final TryAgain).
    // Require a freshly advanced, non-offline LOCAL sequence and the actual
    // committed logical value. This proves SDK local consensus installation
    // without two extra network fanouts. Never treat undefined alone as OK.
    const cacheKey = key + ':' + subkey,
      raw = JSON.stringify(value);
    const cached = this.pendingWrites.get(cacheKey);
    const entry =
      cached?.raw === raw
        ? cached
        : { raw, data: await this.encode(crypt, key, subkey, value), nextSeq: 0 };
    this.pendingWrites.set(cacheKey, entry);
    const k = this.typed(key);
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = await this.ctx.inspectDHTRecord(k, [[subkey, subkey]], 'Local');
        const seq = before.localSeqs?.[0];
        const minSeqnum = Math.max(isSequence(seq) ? seq + 1 : 0, entry.nextSeq);
        // A failed fanout may have stored a subset of nodes' values at this
        // sequence. SDK record encryption uses random nonces; on a subsequent
        // attempt advance even if the local sequence was never installed.
        entry.nextSeq = minSeqnum + 1;
        this.stats.attempts++;
        let result;
        try {
          result = await this.ctx.setDHTValue(k, subkey, entry.data, {
            allowOffline: false,
            minSeqnum,
          });
        } catch (e) {
          this.stats.failures++;
          throw e;
        }
        result?.writer?.free?.();
        const report = await this.ctx.inspectDHTRecord(k, [[subkey, subkey]], 'Local');
        const installed = report.localSeqs?.[0];
        if (
          !isSequence(installed) ||
          installed < minSeqnum ||
          report.offlineSubkeys?.some(([a, b]) => a <= subkey && b >= subkey)
        ) {
          this.stats.failures++;
          throw Error('DHT publication pending: network consensus not confirmed.');
        }
        const committed = await this.ctx.getDHTValue(k, subkey, false);
        if (!committed || !isSequence(committed.seq) || committed.seq < installed) {
          committed?.writer?.free?.();
          this.stats.failures++;
          throw Error('DHT publication pending: committed value unavailable.');
        }
        const bytes = committed.data;
        committed.writer?.free?.();
        const actual = await this.decode(crypt, key, subkey, bytes);
        if (same(bytes, entry.data) || JSON.stringify(actual) === raw) {
          this.stats.confirmed++;
          this.pendingWrites.delete(cacheKey);
          return;
        }
        this.stats.conflicts++;
        // Only single-writer owner values reach this path. The
        // winning signed value is installed; retry our current logical value
        // at the next sequence. Never blindly overwrite a shared record.
      }
      throw Error('DHT publication pending: conflicting network updates. Retry safely.');
    } finally {
      k.free();
    }
  }
  // Initial root only: a queued value is not a confirmed publication.
  // Inspect the SDK's local subkey sequence and signed/decrypted logical
  // value. This does not perform a second DHT network lookup.
  /** Inspect local subkey zero for a matching serialized logical value and queue state. */
  async rootPublicationLocal(key: string, crypt: K, raw: string): Promise<LocalPublication> {
    const k = this.typed(key);
    try {
      const report = await this.ctx.inspectDHTRecord(k, [[0, 0]], 'Local');
      const seq = report.localSeqs?.[0];
      if (!isSequence(seq)) return { seq: null, pending: false, matched: false };
      const pending = report.offlineSubkeys?.some(([a, b]) => a === 0 && b >= 0) === true;
      const committed = await this.ctx.getDHTValue(k, 0, false);
      if (!committed) return { seq, pending, matched: false };
      const bytes = committed.data;
      committed.writer?.free?.();
      const matched =
        Number.isInteger(committed.seq) &&
        committed.seq === seq &&
        JSON.stringify(await this.decode(crypt, key, 0, bytes)) === raw;
      return { seq, pending, matched, bytes: matched ? bytes : undefined };
    } finally {
      k.free();
    }
  }
  async canReplayRoot() {
    // The upstream SDK exposes no native handshake-credit accounting.
    // After a full queue observation, allow one exact replay only while
    // public routing is still ready. Readiness is NOT proof of headroom
    // or consensus; confirmation still requires exact SDK-local evidence.
    try {
      return (await this.client.getState()).attachment?.publicInternetReady === true;
    } catch {
      return false;
    }
  }
  async recoverRootPublication(
    key: string,
    crypt: K,
    value: V,
    existing: LocalPublication | null,
    waitMs: number | (() => number),
    onStep: Step = () => {},
    reuseInstalled = false,
  ) {
    const cacheKey = key + ':0',
      raw = JSON.stringify(value);
    const k = this.typed(key);
    const preserve = (e: unknown) => Object.assign(publicError(e), { queuedCandidate: true });
    const pendingError = () =>
      preserve(Error('DHT publication pending: queued record not confirmed.'));
    const inspect = async () => {
      try {
        return await this.rootPublicationLocal(key, crypt, raw);
      } catch (e) {
        if (transient(e)) throw preserve(e);
        throw e;
      }
    };
    const observe = async (cap: number) => {
      onStep('queued confirmation', cap);
      this.stats.rootFlushes = (this.stats.rootFlushes ?? 0) + 1;
      try {
        const started = Date.now();
        const done = await this.ctx.flushDHTRecord(k, cap).finally(() => {
          this.stats.rootFlushLastMs = Math.max(0, Date.now() - started);
        });
        if (!done) this.stats.rootFlushTimeouts = (this.stats.rootFlushTimeouts ?? 0) + 1;
        return done;
      } catch (e) {
        if (transient(e)) throw preserve(e);
        throw e;
      }
    };
    try {
      let local = existing ?? (await inspect()),
        expected = local.seq;
      let recovery = local.matched && (local.pending || reuseInstalled);
      if (!recovery) {
        // allowOffline:true executes the very same online fanout as false,
        // but retains its exact signed value if consensus is missed. Do not
        // discard partially successful writes or change keys on a timeout.
        onStep('initial publication set');
        const cached = this.pendingWrites.get(cacheKey);
        const entry =
          cached?.raw === raw
            ? cached
            : { raw, data: await this.encode(crypt, key, 0, value), nextSeq: 0 };
        expected = Math.max(isSequence(local.seq) ? local.seq + 1 : 0, entry.nextSeq);
        entry.nextSeq = expected + 1;
        this.pendingWrites.set(cacheKey, entry);
        this.stats.attempts++;
        let failed;
        try {
          const rival = await this.ctx.setDHTValue(k, 0, entry.data, {
            allowOffline: true,
            minSeqnum: expected,
          });
          rival?.writer?.free?.();
        } catch (e) {
          this.stats.failures++;
          if (!transient(e)) throw e;
          failed = e;
        }
        local = await inspect();
        if (!local.matched || local.seq! < expected! || (failed && !local.pending)) {
          const e = Object.assign(
            Error('DHT publication pending: record value not installed.'),
            local.pending || local.matched ? { queuedCandidate: true } : {},
          );
          throw e;
        }
        if (local.pending) {
          this.stats.rootQueued = (this.stats.rootQueued ?? 0) + 1;
          recovery = true;
        }
      }
      if (recovery) this.stats.rootRecoveryAttempts = (this.stats.rootRecoveryAttempts ?? 0) + 1;
      if (local.pending) {
        // With upstream Veilid, browser handshake pressure is unknown.
        // Observe the entire bounded SDK queue window before risking one
        // additional foreground fanout; do not infer spare capacity.
        this.queuedRoots.set(key, { raw, seq: local.seq, observedAt: Date.now() });
        const cap = typeof waitMs === 'function' ? waitMs() : waitMs;
        const queuedSeq = local.seq,
          queuedBytes = local.bytes;
        await observe(cap);
        local = await inspect();
        if (!local.matched || local.seq !== queuedSeq || !same(local.bytes, queuedBytes))
          throw pendingError();
        if (local.pending && (await this.canReplayRoot())) {
          // v0.6.0 storage_manager/set_value.rs::prepare_set_value_data:
          // same plaintext bytes + writer + no minSeqnum returns the stored
          // SignedValueData itself (same encryption, signature and sequence).
          // Foreground Set preempts BackgroundSet; failed replay stays queued.
          // No resealing, no new record, no sequence bump.
          onStep('replaying queued publication');
          this.stats.rootReplays = (this.stats.rootReplays ?? 0) + 1;
          this.stats.attempts++;
          let failed;
          try {
            const rival = await this.ctx.setDHTValue(k, 0, queuedBytes!, { allowOffline: true });
            rival?.writer?.free?.();
          } catch (e) {
            this.stats.failures++;
            if (!transient(e)) throw e;
            failed = e;
          }
          local = await inspect();
          if (
            !local.matched ||
            local.seq !== queuedSeq ||
            !same(local.bytes, queuedBytes) ||
            (failed && !local.pending)
          )
            throw pendingError();
          if (!local.pending)
            this.stats.rootReplayConfirmed = (this.stats.rootReplayConfirmed ?? 0) + 1;
        } else if (local.pending)
          this.stats.rootReplayDeferred = (this.stats.rootReplayDeferred ?? 0) + 1;
      }
      onStep('checking local confirmation');
      // A drain notification alone is insufficient. Verify exact logical
      // value, sequence and absence of pending/in-flight SDK writes.
      const confirmed = await inspect();
      if (!confirmed.matched || confirmed.seq! < expected! || confirmed.pending)
        throw pendingError();
      if (recovery) this.stats.rootRecoveryConfirmed = (this.stats.rootRecoveryConfirmed ?? 0) + 1;
      else this.stats.confirmed++;
      this.pendingWrites.delete(cacheKey);
      this.queuedRoots.delete(key);
      return recovery ? 'recovered' : 'online';
    } finally {
      k.free();
    }
  }
  /** Compatibility wrapper around publishCandidate with recovery and step callbacks. */
  async publishRoot(
    key: string,
    crypt: K,
    value: V,
    onRecovery: (...args: unknown[]) => void = () => {},
    waitMs = 25000,
    step: Step = () => {},
    { priority }: Priority = {},
  ) {
    // Published roots must use the same safe queued replay as new roots.
    // Never force a different signed value after a flush timeout.
    return this.publishCandidate(key, crypt, value, {
      priority,
      waitMs,
      onStep: (path, cap) => {
        if (path === 'queued confirmation') onRecovery(null, true, false);
        step(path, cap);
      },
    });
  }
  /** Publish subkey zero, recovering an exact queued candidate when possible. */
  publishCandidate(key: string, crypt: K, value: V, options?: PublicationOptions) {
    return this.recordOperation(key, () => this._publishCandidate(key, crypt, value, options), {
      priority: options?.priority,
    });
  }
  async _publishCandidate(
    key: string,
    crypt: K,
    value: V,
    { onStep = () => {}, waitMs = this.newRootFlushMs ?? 15000 }: PublicationOptions = {},
  ) {
    const raw = JSON.stringify(value);
    let local;
    try {
      local = await this.rootPublicationLocal(key, crypt, raw);
    } catch (e) {
      if (!transient(e)) throw e;
      local = null;
    }
    const observed = this.queuedRoots?.get(key);
    const age = observed ? Date.now() - observed.observedAt : Infinity;
    const recentlyDrained =
      observed?.raw === raw &&
      observed?.seq === local?.seq &&
      age >= 0 &&
      age <= (this.rootObservationMs ?? 300000);
    if (local?.matched && (local.pending || recentlyDrained)) {
      return this.recoverRootPublication(key, crypt, value, local, waitMs, onStep, true);
    }
    return this.recoverRootPublication(key, crypt, value, local, waitMs, onStep);
  }
  // Caller must prove this capability was never exposed. Closing/deleting a
  // local record removes its pending SDK writes and refresh ownership, not
  // copies already stored by remote DHT nodes.
  /** Delete local record state only; capability must never have been exposed. */
  discardUnpublished(key: string) {
    return this.recordOperation(key, () => this.discardRecord(key));
  }
  async discardRecord(key: string) {
    const k = this.typed(key);
    const missing = (e: unknown) =>
      /KeyNotFound|Key not found/i.test(
        String(errorProperty(e, 'name')) +
          ' ' +
          String(errorProperty(e, 'kind')) +
          ' ' +
          String(errorProperty(e, 'message')),
      );
    try {
      if (this.opened.has(key)) {
        try {
          await this.ctx.closeDHTRecord(k);
        } catch (e) {
          if (!missing(e) && !/record not open/i.test(String(errorProperty(e, 'message')))) throw e;
        }
      }
      this.opened.delete(key);
      try {
        await this.ctx.deleteDHTRecord(k);
      } catch (e) {
        if (!missing(e)) throw e;
      }
      for (const pending of this.pendingWrites.keys())
        if (pending.startsWith(key + ':')) this.pendingWrites.delete(pending);
      this.queuedRoots.delete(key);
    } finally {
      k.free();
    }
  }
  /** Register a native watch for an inclusive subkey range. */
  watch(key: string, first: number, last = first, { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._watch(key, first, last), {
      kind: 'network',
      priority,
    });
  }
  async _watch(key: string, first: number, last = first) {
    const k = this.typed(key);
    try {
      return await this.ctx.watchDhtValues(k, [[first, last]], null, null);
    } finally {
      k.free();
    }
  }
  /** Read the SDK-local sequence number for a subkey. */
  localSequence(key: string, subkey: number, { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._localSequence(key, subkey), {
      kind: 'local',
      priority,
    });
  }
  async _localSequence(key: string, subkey: number): Promise<number | null | undefined> {
    const k = this.typed(key);
    try {
      return (await this.ctx.inspectDHTRecord(k, [[subkey, subkey]], 'Local')).localSeqs?.[0];
    } finally {
      k.free();
    }
  }
  /** Report integer sequences for subkeys 1 through capacity. */
  inspectSlots(key: string, capacity: number, local = false, { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._inspectSlots(key, capacity, local), {
      kind: local ? 'local' : 'network',
      priority,
    });
  }
  async _inspectSlots(key: string, capacity: number, local = false) {
    const k = this.typed(key);
    try {
      // Include the known published owner subkey, so a predominantly empty
      // mailbox does not force an inspect of exclusively unwritten subkeys.
      const r = await this.ctx.inspectDHTRecord(k, [[0, capacity]], local ? 'Local' : 'SyncGet');
      const seqs = (local ? r.localSeqs : r.networkSeqs) ?? [];
      return Array.from({ length: capacity }, (_, i) => ({ slot: i + 1, seq: seqs[i + 1] })).filter(
        (x): x is { slot: number; seq: number } => isSequence(x.seq),
      );
    } finally {
      k.free();
    }
  }
  async noteDelivery(
    key: string,
    slot: number,
    kind: string,
    expectedData: Uint8Array | null = null,
    expectedWriter: string | null = null,
  ): Promise<Delivery> {
    // Local inspection only: distinguish an SDK-queued write from a set
    // that has finished locally. Neither proves application-level acceptance.
    const k = this.typed(key);
    try {
      const report = await this.ctx.inspectDHTRecord(k, [[slot, slot]], 'Local');
      const pending = report.offlineSubkeys?.some(([a, b]) => a <= slot && b >= slot) === true;
      const seq = report.localSeqs?.[0];
      let settled = !pending && isSequence(seq);
      let exact = !expectedData;
      if ((settled || pending) && expectedData) {
        // A shared slot can already contain an older/competing value.
        // Only delay a application retry when the installed bytes and writer
        // actually match the set just handed off (no forced network get).
        const cached = await this.ctx.getDHTValue(k, slot, false);
        const writer = textOf(cached?.writer);
        cached?.writer?.free?.();
        exact =
          !!cached &&
          cached.seq === seq &&
          same(cached.data, expectedData) === true &&
          (!expectedWriter || writer === expectedWriter);
      }
      settled = settled && exact;
      const queued = pending && exact;
      const d = (this.delivery[kind] ??= { pending: 0, settled: 0, unknown: 0, last: 'unknown' });
      d[queued ? 'pending' : settled ? 'settled' : 'unknown']++;
      d.last = queued ? 'queued' : settled ? 'locally settled' : 'unknown';
      return d.last;
    } catch {
      const d = (this.delivery[kind] ??= { pending: 0, settled: 0, unknown: 0, last: 'unknown' });
      d.unknown++;
      d.last = 'unknown';
      return d.last;
    } finally {
      k.free();
    }
  }
  /** Hand off subkey zero to the SDK with offline queueing allowed; not a remote receipt. */
  queueOwned(key: string, crypt: K, value: V, kind = 'owner', { priority }: Priority = {}) {
    return this.recordOperation(key, () => this._queueOwned(key, crypt, value, kind), { priority });
  }
  async _queueOwned(key: string, crypt: K, value: V, kind = 'owner') {
    const cacheKey = key + ':0',
      raw = JSON.stringify(value);
    const cached = this.pendingWrites.get(cacheKey);
    const data = cached?.raw === raw ? cached.data : await this.encode(crypt, key, 0, value);
    this.pendingWrites.set(cacheKey, { raw, data, nextSeq: 0 });
    const k = this.typed(key);
    try {
      this.stats.attempts++;
      const rival = await this.ctx.setDHTValue(k, 0, data, { allowOffline: true });
      if (rival) {
        const bytes = rival.data;
        rival.writer?.free?.();
        if (JSON.stringify(await this.decode(crypt, key, 0, bytes)) !== raw) {
          this.stats.conflicts++;
          return false;
        }
      }
      // This only means handed to the SDK; it may still be queued offline.
      this.stats.queued = (this.stats.queued ?? 0) + 1;
      this.pendingWrites.delete(cacheKey);
      const writer = this.opened.get(key)?.defaultWriter;
      await this.noteDelivery(key, 0, kind, data, writer ? this.publicKey(writer) : null);
      return true;
    } finally {
      k.free();
    }
  }
  /** Write an acknowledgement-gated shared slot; return false when busy or conflicting. */
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer?: string | null,
    detail?: false,
    options?: Priority,
  ): Promise<boolean>;
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer?: string | null,
    detail?: boolean,
    options?: Priority,
  ): Promise<boolean | { delivery: Delivery }>;
  sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer: string | null = null,
    detail = false,
    { priority }: Priority = {},
  ) {
    return this.recordOperation(
      key,
      () => this._sendMailbox(key, slot, crypt, value, ackSeq, writer, detail),
      { priority },
    );
  }
  async _sendMailbox(
    key: string,
    slot: number,
    crypt: K,
    value: V,
    ackSeq?: number,
    writer: string | null = null,
    detail = false,
  ) {
    const raw = JSON.stringify(value);
    const k = this.typed(key);
    const cacheKey = key + ':' + slot;
    try {
      const report = await this.ctx.inspectDHTRecord(k, [[slot, slot]], 'Local');
      const local = report.localSeqs?.[0];
      let data;
      if (isSequence(local)) {
        const prior = await this.ctx.getDHTValue(k, slot, false);
        const bytes = prior?.data;
        prior?.writer?.free?.();
        if (bytes && JSON.stringify(await this.decode(crypt, key, slot, bytes)) === raw)
          data = bytes;
        // Never intentionally replace a locally known undelivered message.
        else if (!isSequence(ackSeq) || local > ackSeq) return false;
      }
      const cached = this.pendingWrites.get(cacheKey);
      data ??= cached?.raw === raw ? cached.data : await this.encode(crypt, key, slot, value);
      this.pendingWrites.set(cacheKey, { raw, data, nextSeq: 0 });
      this.stats.attempts++;
      // Override the writer for this set, without replacing the read-only
      // record context or changing its watch identity.
      const opts: SetDHTValueOptions = { allowOffline: true },
        p = writer ? this.pair(writer) : null;
      if (p) opts.writer = p;
      if (isSequence(ackSeq)) opts.minSeqnum = ackSeq + 1;
      let rival;
      try {
        rival = await this.ctx.setDHTValue(k, slot, data, opts);
      } finally {
        p?.free();
      }
      if (rival) {
        const bytes = rival.data;
        rival.writer?.free?.();
        if (JSON.stringify(await this.decode(crypt, key, slot, bytes)) !== raw) {
          this.stats.conflicts++;
          this.pendingWrites.delete(cacheKey);
          return false;
        }
      }
      this.stats.queued = (this.stats.queued ?? 0) + 1;
      // Neither a queued nor apparently published write is an application receipt.
      this.pendingWrites.delete(cacheKey);
      const delivery = await this.noteDelivery(
        key,
        slot,
        'mailbox',
        data,
        writer ? this.publicKey(writer) : null,
      );
      return detail ? { delivery } : true;
    } finally {
      k.free();
    }
  }
  async _closeRecord(key: string) {
    if (!this.opened.has(key)) return;
    const k = this.typed(key);
    try {
      await this.ctx.closeDHTRecord(k);
      this.opened.delete(key);
      for (const pending of this.pendingWrites.keys())
        if (pending.startsWith(key + ':')) this.pendingWrites.delete(pending);
      this.queuedRoots.delete(key);
    } finally {
      k.free();
    }
  }
  close(key: string) {
    return this.recordOperation(key, () => this._closeRecord(key));
  }
  /** Best-effort close opened records, after draining managed operations. */
  closeAll() {
    if (this.closeTask) return this.closeTask;
    this.closing = true;
    this.closeTask = (async () => {
      await Promise.allSettled([...this.creations, this.scheduler.drain()]);
      await Promise.allSettled([...this.opened.keys()].map((key) => this._closeRecord(key)));
      this.pendingWrites.clear();
      this.queuedRoots.clear();
    })().finally(() => {
      this.closing = false;
      this.closeTask = null;
    });
    return this.closeTask;
  }
  retire() {
    this.retired = true;
    return this.closeAll();
  }
}
