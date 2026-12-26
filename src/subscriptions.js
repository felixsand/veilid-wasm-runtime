// SPDX-License-Identifier: MPL-2.0

function union(ranges) {
  const sorted = ranges.map(([a, b]) => [a, b]).sort((a, b) => a[0] - b[0]);
  const result = [];
  for (const range of sorted) {
    const last = result.at(-1);
    if (last && last[1] + 1 >= range[0]) last[1] = Math.max(last[1], range[1]);
    else result.push(range);
  }
  return result;
}

/** One desired native watch per record. Range union, revisions and bounded retry.
 * Desired registration is local; upstream reconciles with the network asynchronously.
 */
export class SubscriptionManager {
  #entries = new Map();
  #closed = false;
  constructor(register, cancel, { retryMs = 1000, maxRetryMs = 30000 } = {}) {
    this.register = register;
    this.cancel = cancel;
    this.retryMs = retryMs;
    this.maxRetryMs = maxRetryMs;
  }
  #entry(key) {
    let entry = this.#entries.get(key);
    if (!entry) {
      entry = { key, listeners: new Set(), tail: Promise.resolve(), attempts: 0 };
      this.#entries.set(key, entry);
    }
    return entry;
  }
  #queue(entry, operation) {
    const task = entry.tail.catch(() => {}).then(operation);
    entry.tail = task;
    return task;
  }
  #schedule(entry) {
    if (this.#closed || entry.timer || !entry.listeners.size) return;
    const delay = Math.min(this.maxRetryMs, this.retryMs * 2 ** Math.min(entry.attempts++, 10));
    entry.timer = setTimeout(() => {
      entry.timer = null;
      void this.#sync(entry).catch(() => {});
    }, delay);
  }
  #sync(entry) {
    return this.#queue(entry, async () => {
      clearTimeout(entry.timer);
      entry.timer = null;
      if (this.#closed || !entry.listeners.size) {
        if (entry.requested) await this.cancel(entry.key);
        entry.requested = false;
        entry.attempts = 0;

        return;
      }
      const ranges = union([...entry.listeners].flatMap((x) => x.ranges));
      try {
        entry.requested = true; // even a rejection can leave uncertain native intent
        const accepted = await this.register(entry.key, ranges);
        if (!accepted) this.#schedule(entry);
        else entry.attempts = 0;
        return accepted;
      } catch {
        this.#schedule(entry);
        return false;
      }
    });
  }
  async subscribe(key, ranges, listener) {
    if (this.#closed) throw Error('Subscriptions are closed.');
    const entry = this.#entry(key);
    const item = { ranges, listener };
    entry.listeners.add(item);
    const requested = await this.#sync(entry);
    return {
      requested: requested === true,
      close: async () => {
        if (!entry.listeners.delete(item)) return;
        await this.#sync(entry);
      },
    };
  }
  update(event) {
    if (this.#closed) return;
    const entry = this.#entries.get(event.key);
    if (!entry) return;
    const ended = event.count === 0 || event.subkeys.length === 0;
    if (ended) this.#schedule(entry);
    for (const item of [...entry.listeners]) {
      if (!ended && !event.subkeys.some(([a, b]) => item.ranges.some(([c, d]) => a <= d && c <= b)))
        continue;
      try {
        Promise.resolve(
          item.listener({
            ...structuredClone(event),
            value: item.ranges.some(
              ([a, b]) => a <= event.subkeys[0]?.[0] && event.subkeys[0]?.[0] <= b,
            )
              ? structuredClone(event.value)
              : undefined,
            valueSubkey: event.subkeys[0]?.[0],
            kind: ended ? 'watchEnded' : 'valueChange',
            unsolicited: event.count === 0xffffffff && !ended,
          }),
        ).catch(() => {});
      } catch {}
    }
  }
  snapshot() {
    return {
      records: [...this.#entries.values()].filter((e) => e.listeners.size).length,
      listeners: [...this.#entries.values()].reduce((n, e) => n + e.listeners.size, 0),
    };
  }
  reconcile() {
    if (this.#closed) return Promise.resolve([]);
    return Promise.allSettled(
      [...this.#entries.values()].filter((e) => e.listeners.size).map((e) => this.#sync(e)),
    );
  }
  async closeRecord(key) {
    const entry = this.#entries.get(key);
    if (!entry) return;
    entry.listeners.clear();
    await this.#sync(entry);
    if (!entry.listeners.size && this.#entries.get(key) === entry) this.#entries.delete(key);
  }
  async close() {
    this.#closed = true;
    const entries = [...this.#entries.values()];
    for (const entry of entries) entry.listeners.clear();
    await Promise.allSettled(entries.map((entry) => this.#sync(entry)));
    this.#entries.clear();
  }
}
