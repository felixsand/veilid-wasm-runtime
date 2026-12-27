// SPDX-License-Identifier: MPL-2.0
import type { WatchStatus } from './types.js';

/** Session-scoped watch intent and registration ownership.
 * A lost registration remains in-flight until it settles. Close invalidates
 * ownership immediately; callers must stop the core before reusing a namespace
 * if native operations remain outstanding.
 */
export class WatchRegistry extends Map<string, WatchStatus> {
  declare clock: () => number;
  declare retryMs: number;
  declare maxRetryMs: number;
  declare stableMs: number;
  closed: boolean;
  pending: Map<string, WatchStatus>;
  retries: Map<string, { count: number; at: number }>;
  losses: Map<string, number>;
  constructor({
    clock = () => Date.now(),
    retryMs = 1000,
    maxRetryMs = 30000,
    stableMs = 10000,
  } = {}) {
    super();
    Object.assign(this, { clock, retryMs, maxRetryMs, stableMs });
    this.closed = false;
    this.pending = new Map();
    this.retries = new Map();
    this.losses = new Map();
  }
  /** Check whether a registration may start without overlap or backoff. */
  canRegister(key: string) {
    return (
      !this.closed &&
      !this.has(key) &&
      !this.pending.has(key) &&
      this.clock() >= (this.retries.get(key)?.at ?? 0)
    );
  }
  /** Start one registration and return its status, or undefined if ineligible. */
  register(
    key: string,
    register: () => boolean | Promise<boolean>,
    onError: (error: unknown) => void = () => {},
  ) {
    if (!this.canRegister(key)) return;
    const status: WatchStatus = { task: null, at: this.clock() };
    this.set(key, status);
    this.pending.set(key, status);
    const remove = () => {
      if (this.get(key) === status) super.delete(key);
    };
    const failed = () => {
      remove();
      if (this.closed) return;
      const count = (this.retries.get(key)?.count ?? 0) + 1;
      this.retries.set(key, {
        count,
        at: this.clock() + Math.min(this.maxRetryMs, this.retryMs * 2 ** Math.min(count - 1, 10)),
      });
    };
    status.task = (async () => {
      try {
        const ok = await register();
        if (!ok) failed();
        else if (this.get(key) === status) this.retries.delete(key);
      } catch (error) {
        failed();
        if (!this.closed) onError(error);
      } finally {
        if (this.pending.get(key) === status) this.pending.delete(key);
        status.task = null;
      }
    })();
    return status;
  }
  // The first loss can immediately repair; a pending call cannot overlap.
  /** Mark a registration lost without allowing overlapping pending calls. */
  lose(key: string) {
    const status = this.get(key);
    super.delete(key);
    if (!status || this.closed) return;
    const count = this.clock() - status.at >= this.stableMs ? 1 : (this.losses.get(key) ?? 0) + 1;
    this.losses.set(key, count);
    if (count > 1)
      this.retries.set(key, {
        count: count - 1,
        at: this.clock() + Math.min(this.maxRetryMs, this.retryMs * 2 ** Math.min(count - 2, 10)),
      });
  }
  delete(key: string) {
    const existed = this.has(key);
    this.lose(key);
    return existed;
  }
  /** Invalidate watch ownership; true means a registration is still outstanding. */
  close() {
    this.closed = true;
    this.clear();
    this.retries.clear();
    this.losses.clear();
    return this.pending.size > 0;
  }
}
