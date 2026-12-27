// SPDX-License-Identifier: MPL-2.0
import type { VeilidRoutingContext, RecordKey } from '../vendor/veilid_wasm.js';
import type { DhtAdapter } from './records.js';
import type { WriteResult, WriteOptions, SubkeyRanges } from './types.js';
import { same, textOf, errorProperty } from './utils.js';

const unknown = (reason: string, error?: unknown): WriteResult => ({
  status: 'unconfirmed',
  confirmation: 'none',
  reason,
  ...(typeof errorProperty(error, 'kind') === 'string'
    ? { sdkErrorKind: errorProperty(error, 'kind') as string }
    : {}),
});
const conflict = (reason: string): WriteResult => ({
  status: 'conflict',
  confirmation: 'none',
  reason,
});
const failed = (reason: string, error?: unknown): WriteResult => ({
  status: 'failed',
  confirmation: 'none',
  reason,
  ...(typeof errorProperty(error, 'kind') === 'string'
    ? { sdkErrorKind: errorProperty(error, 'kind') as string }
    : {}),
});

/** Observe exact locally installed bytes, writer, sequence and pending state.
 * Local inspect includes active writes as well as offline work in Veilid 0.6.0.
 */
async function observe(
  ctx: VeilidRoutingContext,
  key: RecordKey,
  subkey: number,
  data: Uint8Array,
  writer: string,
) {
  const ranges: SubkeyRanges = [[subkey, subkey]];
  const before = await ctx.inspectDHTRecord(key, ranges, 'Local');
  if (!Array.isArray(before.offlineSubkeys)) throw Error('Missing local pending evidence.');
  const sequence = before.localSeqs?.[0];
  const pending = before.offlineSubkeys?.some(([a, b]) => a <= subkey && subkey <= b) === true;
  if (!Number.isInteger(sequence)) return { pending, sequence, exact: false };
  const value = await ctx.getDHTValue(key, subkey, false);
  let exact = false;
  try {
    exact =
      value?.seq === sequence &&
      same(value?.data, data) === true &&
      textOf(value?.writer) === writer;
  } finally {
    value?.writer?.free?.();
  }
  // Inspect again: don't combine an old read with a newer pending/sequence state.
  const after = await ctx.inspectDHTRecord(key, ranges, 'Local');
  if (!Array.isArray(after.offlineSubkeys)) throw Error('Missing local pending evidence.');
  const pendingAfter = after.offlineSubkeys?.some(([a, b]) => a <= subkey && subkey <= b) === true;
  if (after.localSeqs?.[0] !== sequence || pending !== pendingAfter)
    return { pending: pendingAfter, sequence: after.localSeqs?.[0], exact: false, unstable: true };
  return { pending, sequence, exact };
}

/** A conservative write result; no fanout receipt exists in the WASM API. */
export async function writeBytes<V, K>(
  adapter: DhtAdapter<V, K>,
  key: string,
  subkey: number,
  bytes: Uint8Array,
  writer: string,
  options: WriteOptions = {},
): Promise<WriteResult> {
  const { allowOffline = false, confirmation = 'local', timeoutMs = 0 } = options;
  if (confirmation !== 'local')
    throw Error('Independent network confirmation is not supported by Veilid WASM 0.6.0.');
  if (
    typeof allowOffline !== 'boolean' ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 0 ||
    timeoutMs > 0x7fffffff
  )
    throw TypeError('Invalid write options.');
  if (!(bytes instanceof Uint8Array)) throw TypeError('Record codec must return Uint8Array.');
  const data = new Uint8Array(bytes);
  const k = adapter.typed(key);
  let pair, publicWriter;
  try {
    try {
      pair = adapter.pair(writer);
      publicWriter = adapter.publicKey(writer);
    } catch (error) {
      return failed('invalid-writer', error);
    }
    let before;
    try {
      before = await observe(adapter.ctx, k, subkey, data, publicWriter);
    } catch (error) {
      return failed('preflight-failed', error);
    }
    if (before.unstable) return unknown('local-state-changed');
    // Do not silently overwrite an outstanding queued write, including a different writer.
    if (before.pending && !before.exact) return conflict('different-pending-value');
    const recovering = before.pending && before.exact;
    const minSeqnum = Number.isInteger(before.sequence) ? before.sequence! + 1 : 0;
    if (!recovering && minSeqnum > (adapter.client.VALUE_SEQ_NUM_MAX ?? 0xfffffffe))
      return failed('sequence-exhausted');
    let writeError;
    if (!recovering) {
      let rival;
      try {
        rival = await adapter.ctx.setDHTValue(k, subkey, data, {
          writer: pair,
          allowOffline,
          minSeqnum,
        });
        // Even a matching returned value can mean a rival exists at this sequence.
        if (rival) return conflict('sdk-reported-conflict');
      } catch (error) {
        writeError = error;
      } finally {
        rival?.writer?.free?.();
      }
    }
    const accepted = (observed: Awaited<ReturnType<typeof observe>>) =>
      observed.exact &&
      (recovering ? observed.sequence === before.sequence : observed.sequence === minSeqnum);
    let observed;
    try {
      observed = await observe(adapter.ctx, k, subkey, data, publicWriter);
      if (accepted(observed) && observed.pending && timeoutMs > 0) {
        try {
          await adapter.ctx.flushDHTRecord(k, timeoutMs);
        } catch (error) {
          writeError ??= error;
        }
        observed = await observe(adapter.ctx, k, subkey, data, publicWriter);
      }
    } catch (error) {
      return unknown('inspection-failed', error);
    }
    if (!accepted(observed)) return unknown('intended-value-not-established', writeError);
    if (observed.pending)
      return {
        status: 'queued',
        confirmation: 'local',
        sequence: observed.sequence!,
        pending: true,
      };
    return {
      status: 'settled',
      confirmation: 'local',
      sequence: observed.sequence!,
      pending: false,
      evidence: recovering ? 'observed-after-queue' : 'fresh-local-installation',
    };
  } finally {
    pair?.free();
    k.free();
  }
}
