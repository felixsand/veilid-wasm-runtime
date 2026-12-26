// SPDX-License-Identifier: MPL-2.0
// A FIFO queue per record with optional bounded cross-record scheduling.
// Lifecycle/mutation barriers are never overtaken by another operation on that record.
const priorities = { foreground: 0, normal: 1, background: 2 };
export class OperationScheduler {
  constructor({ maxConcurrent = Infinity, foregroundBurst = 4, parallelLocalReads = false } = {}) {
    if (maxConcurrent !== Infinity && (!Number.isInteger(maxConcurrent) || maxConcurrent < 1))
      throw RangeError('maxConcurrent must be a positive integer or Infinity.');
    if (!Number.isInteger(foregroundBurst) || foregroundBurst < 1)
      throw RangeError('foregroundBurst must be a positive integer.');
    if (typeof parallelLocalReads !== 'boolean') throw TypeError('Invalid parallelLocalReads.');
    Object.assign(this, { maxConcurrent, foregroundBurst, parallelLocalReads });
    this.queue = [];
    this.running = new Map();
    this.tasks = new Set();
    this.active = 0;
    this.burst = 0;
    this.completed = 0;
    this.failed = 0;
    this.peak = 0;
  }
  schedule(key, operation, { priority = 'normal', kind = 'exclusive' } = {}) {
    if (!Object.hasOwn(priorities, priority) || !['exclusive', 'network', 'local'].includes(kind))
      return Promise.reject(TypeError('Invalid operation scheduling options.'));
    if (typeof operation !== 'function') return Promise.reject(TypeError('Expected operation.'));
    let resolve, reject;
    const task = new Promise((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    this.tasks.add(task);
    this.queue.push({ key, operation, priority, kind, resolve, reject, task });
    this.pump();
    return task;
  }
  pump() {
    while (this.active < this.maxConcurrent) {
      // Only the first queued operation of a given key is eligible. A local
      // read may overlap an already-running network read/watch, never a write
      // or lifecycle operation, and never jump a queued barrier.
      const heads = new Set();
      const eligible = this.queue.filter((job) => {
        if (heads.has(job.key)) return false;
        heads.add(job.key);
        const running = this.running.get(job.key);
        return (
          !running ||
          (this.parallelLocalReads &&
            job.kind === 'local' &&
            running.size === 1 &&
            running.has('network'))
        );
      });
      if (!eligible.length) return;
      const oldest = eligible[0];
      const best = eligible.reduce((a, b) =>
        priorities[a.priority] <= priorities[b.priority] ? a : b,
      );
      const job = this.burst >= this.foregroundBurst ? oldest : best;
      this.burst = job === oldest ? 0 : this.burst + 1;
      this.queue.splice(this.queue.indexOf(job), 1);
      const running = this.running.get(job.key) ?? new Set();
      running.add(job.kind);
      this.running.set(job.key, running);
      this.active++;
      this.peak = Math.max(this.peak, this.active);
      Promise.resolve()
        .then(job.operation)
        .then(
          (result) => {
            this.completed++;
            job.resolve(result);
          },
          (error) => {
            this.failed++;
            job.reject(error);
          },
        )
        .finally(() => {
          running.delete(job.kind);
          if (!running.size) this.running.delete(job.key);
          this.active--;
          this.tasks.delete(job.task);
          this.pump();
        });
    }
  }
  /** Wait for all accepted operations; caller must stop accepting work first. */
  async drain() {
    // Cleanup of a resolved job follows settlement by one microtask.
    while (this.tasks.size) await Promise.allSettled([...this.tasks]);
  }
  snapshot() {
    return {
      queued: this.queue.length,
      active: this.active,
      completed: this.completed,
      failed: this.failed,
      peak: this.peak,
    };
  }
}
