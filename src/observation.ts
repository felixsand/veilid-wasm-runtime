// SPDX-License-Identifier: MPL-2.0
import type {
  SubkeyRanges,
  ObservationSource,
  ObservationOptions,
  ObservedValue,
  RecordObservation,
  WatchChange,
  Subscription,
} from './types.js';
type Lane = 'local' | 'network';
type Entry<V> = { seq: number; writer: string; value: V };

const validDelay = (ms: number) => Number.isInteger(ms) && ms > 0 && ms <= 0x7fffffff;
function slotsFor(ranges: SubkeyRanges) {
  if (!Array.isArray(ranges) || !ranges.length)
    throw TypeError('Expected inclusive subkey ranges.');
  const slots = new Set<number>();
  for (const [a, b] of ranges) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < a || b >= 1024)
      throw RangeError('Invalid observation subkey range.');
    for (let i = a; i <= b; i++) slots.add(i);
  }
  return [...slots].sort((a, b) => a - b);
}

/** Combine native watch notifications and bounded read recovery. No remote freshness
 * guarantee; application authentication/validation is an explicit acceptance hook. */
export function observeRecord<V>(
  source: ObservationSource<V>,
  {
    subkeys = [[0, 0]],
    onChange,
    onError = () => {},
    accept = () => true,
    recovery = true,
    localIntervalMs = 500,
    networkIntervalMs = 5000,
    batchSize = 8,
  }: ObservationOptions<V> = {} as ObservationOptions<V>,
): RecordObservation {
  if (
    typeof source?.get !== 'function' ||
    typeof source?.subscribe !== 'function' ||
    (source.decode !== undefined && typeof source.decode !== 'function') ||
    ![onChange, onError, accept].every((fn) => typeof fn === 'function')
  )
    throw TypeError('Expected observation source and callbacks.');
  if (
    typeof recovery !== 'boolean' ||
    !validDelay(localIntervalMs) ||
    !validDelay(networkIntervalMs) ||
    !Number.isInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > 1024
  )
    throw RangeError('Invalid observation recovery settings.');
  const slots = slotsFor(subkeys);
  const selected = new Set(slots);
  const ranges = slots.reduce<SubkeyRanges>((out, slot) => {
    const last = out.at(-1);
    if (last && last[1] + 1 === slot) last[1] = slot;
    else out.push([slot, slot]);
    return out;
  }, []);
  const seen = new Map<number, number>(),
    pending = new Set<Promise<unknown>>(),
    cursors = { local: 0, network: 0 };
  const lanes: Record<Lane, Promise<void> | null> = { local: null, network: null };
  const timers: Partial<Record<Lane, ReturnType<typeof setTimeout>>> = {};
  const hints = new Set<number>();
  let subscription: Subscription | undefined,
    closed = false,
    closing: Promise<void> | undefined;
  const report = (error: unknown) => {
    if (!closed) {
      try {
        Promise.resolve(onError(error)).catch(() => {});
      } catch {}
    }
  };
  // No accepted sequence is advanced until decoding and application validation
  // succeed. Recheck after await so a slow stale read cannot supersede a push.
  async function deliver(
    subkey: number,
    entry: Entry<V> | null,
    origin: ObservedValue<V>['source'],
  ) {
    if (
      closed ||
      !selected.has(subkey) ||
      !entry ||
      !Number.isInteger(entry.seq) ||
      entry.seq < 0 ||
      entry.seq <= (seen.get(subkey) ?? -1)
    )
      return;
    const update: ObservedValue<V> = {
      subkey,
      sequence: entry.seq,
      writer: entry.writer,
      value: entry.value,
      source: origin,
    };
    if (!(await accept(update)) || closed || entry.seq <= (seen.get(subkey) ?? -1)) return;
    seen.set(subkey, entry.seq);
    try {
      Promise.resolve(onChange(update)).catch(report);
    } catch (error) {
      report(error);
    }
  }
  const track = <T>(task: Promise<T>): Promise<T> => {
    pending.add(task);
    void task.finally(() => pending.delete(task)).catch(() => {});
    return task;
  };
  function cycle(origin: Lane): Promise<void> {
    if (closed) return Promise.resolve();
    if (lanes[origin]) return lanes[origin];
    clearTimeout(timers[origin]);
    const batch: number[] = [];
    // Prioritize hints, then rotate through the rest of the selected subkeys.
    if (origin === 'network') {
      for (const slot of hints) {
        hints.delete(slot);
        batch.push(slot);
        if (batch.length >= batchSize) break;
      }
    }
    for (let i = 0; i < slots.length && batch.length < batchSize; i++) {
      const slot = slots[cursors[origin]++ % slots.length];
      if (!batch.includes(slot)) batch.push(slot);
    }
    lanes[origin] = track(
      (async () => {
        for (const slot of batch) {
          if (closed) break;
          try {
            const entry = await source.get(slot, {
              force: origin === 'network',
              priority: 'background',
            });
            await deliver(slot, entry, origin);
          } catch (error) {
            report(error);
          }
        }
      })(),
    ).finally(() => {
      lanes[origin] = null;
      if (!closed && recovery)
        timers[origin] = setTimeout(
          () => {
            void cycle(origin);
          },
          origin === 'local' ? localIntervalMs : networkIntervalMs,
        );
    });
    return lanes[origin];
  }
  function onWatch(event: WatchChange) {
    if (closed) return;
    const subkey = event.valueSubkey ?? event.subkeys?.[0]?.[0];
    if (event.value && subkey !== undefined && selected.has(subkey)) {
      track(
        (async () => {
          try {
            const { seq, writer, data } = event.value!;
            const value = source.decode ? await source.decode(subkey, data) : (data as V);
            await deliver(subkey, { seq, writer, value }, 'watch');
          } catch (error) {
            report(error);
          }
        })(),
      );
    }
    if (!recovery) return;
    if (event.kind === 'watchEnded') {
      for (const slot of slots) hints.add(slot);
    } else
      for (const slot of slots) {
        if (slot !== subkey || !event.value)
          if (event.subkeys?.some(([a, b]) => a <= slot && slot <= b)) hints.add(slot);
      }
    if (hints.size) void cycle('network');
  }
  // Start initial read before best-effort registration, so a watch cannot
  // block the first read behind it on the default single-record lane.
  void cycle('local');
  const ready = cycle('network');
  const registration = track(
    Promise.resolve()
      .then(() => source.subscribe(ranges, onWatch))
      .then((sub) => {
        subscription = sub;
      })
      .catch(report),
  );
  return {
    ready,
    refresh: () => cycle('network'),
    close() {
      if (closing) return closing;
      closed = true;
      for (const timer of Object.values(timers)) clearTimeout(timer);
      closing = (async () => {
        await registration;
        await Promise.allSettled([...pending]);
        await subscription?.close();
      })();
      return closing;
    },
  };
}
