// SPDX-License-Identifier: MPL-2.0

// A timeout bounds waiting, not the underlying operation. The process-level
// watchdog is the final fallback for a stuck browser driver or native handle.
export async function bounded(label, operation, ms = 30000) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function cleanup(steps, { log = console.log, timeout = 30000 } = {}) {
  const errors = [];
  for (const [label, operation] of steps) {
    log(label + '…');
    try {
      await bounded(label, operation, timeout);
    } catch (error) {
      errors.push(new Error(`${label}: ${error.message}`, { cause: error }));
    }
  }
  if (errors.length) throw new AggregateError(errors, errors.map((e) => e.message).join('; '));
}

export async function runContract(body, steps, { timeout = 900000 } = {}) {
  let interrupted;
  let rejectSignal;
  const signal = new Promise((_, reject) => {
    rejectSignal = reject;
  });
  const handlers = new Map(
    ['SIGINT', 'SIGTERM'].map((name) => [
      name,
      () => {
        if (interrupted) return;
        interrupted = name;
        rejectSignal(new Error(`Interrupted by ${name}`));
      },
    ]),
  );
  for (const [name, handler] of handlers) process.on(name, handler);
  const watchdog = setTimeout(() => {
    console.error('FAIL: contract exceeded hard process deadline');
    process.exit(interrupted === 'SIGINT' ? 130 : interrupted === 'SIGTERM' ? 143 : 1);
  }, timeout + 150000);
  watchdog.unref();
  const errors = [];
  try {
    await bounded('Contract', () => Promise.race([Promise.resolve().then(body), signal]), timeout);
  } catch (error) {
    errors.push(error);
  } finally {
    try {
      await cleanup(steps);
    } catch (error) {
      errors.push(error);
    }
    for (const [name, handler] of handlers) process.off(name, handler);
  }
  if (errors.length || interrupted) {
    for (const error of errors) console.error(error.message);
    process.exitCode = interrupted === 'SIGINT' ? 130 : interrupted === 'SIGTERM' ? 143 : 1;
  } else {
    console.log('PASS: contract and cleanup completed');
  }
  clearTimeout(watchdog);
  // Detect leaked handles even after the explicit cleanup steps returned.
  setTimeout(() => {
    console.error('FAIL: process still has active handles after cleanup');
    process.exit(process.exitCode || 1);
  }, 5000).unref();
}
