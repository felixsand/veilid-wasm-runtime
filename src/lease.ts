// SPDX-License-Identifier: MPL-2.0
import type { LeaseOptions, ReleaseLease } from './types.js';

import { notify } from './utils.js';
function tryLease(name: string, locks: LockManager): Promise<ReleaseLease | null> {
  return new Promise<ReleaseLease | null>((resolve, reject) => {
    Promise.resolve(
      locks.request(name, { mode: 'exclusive', ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        return new Promise<void>((release) => resolve(release));
      }),
    ).catch(reject);
  });
}
// Background warmup never waits or displaces a running session. Foreground
// acquisition queues briefly after asking an idle holder to shut down. Never
// steal a Web Lock: a live WASM core may still own the persistent namespace.
/** Acquire a same-origin Web Lock; null means unsupported, not exclusive ownership. */
export async function browserLease(
  name: string,
  locks: LockManager | undefined = globalThis.navigator?.locks,
  {
    foreground = false,
    requestRelease,
    onWait,
    waitMs = 5000,
    busyMessage = 'Another tab is using this browser connection.',
    waitMessage = 'Waiting for the other tab to release its connection…',
  }: LeaseOptions = {},
) {
  if (typeof locks?.request !== 'function') return null;
  const immediate = await tryLease(name, locks);
  if (immediate) return immediate;
  if (!foreground) throw new Error(busyMessage);
  /** Invoke an optional callback, ignoring synchronous exceptions. */
  notify(onWait, waitMessage);
  const controller = new AbortController();
  return new Promise<ReleaseLease | null>((resolve, reject) => {
    const timer = setTimeout(() => controller.abort(), waitMs);
    try {
      Promise.resolve(
        locks.request(name, { mode: 'exclusive', signal: controller.signal }, (lock) => {
          clearTimeout(timer);
          if (!lock) {
            reject(new Error(busyMessage));
            return;
          }
          return new Promise<void>((release) => resolve(release));
        }),
      ).catch((e) => {
        clearTimeout(timer);
        reject(controller.signal.aborted ? new Error(busyMessage) : e);
      });
      notify(requestRelease, name);
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
}
// The same-origin channel carries lifecycle requests only. Older versions do
// not listen; their lock is respected and the user can close the old tab.
/** Install lease coordination; return cleanup for the advisory broadcast channel. */
export function coordinateBrowserLease(
  network: {
    acquireLease: (name: string, options: LeaseOptions) => Promise<ReleaseLease | null>;
    yieldIdleLease: (name: string) => Promise<boolean>;
  },
  {
    locks = globalThis.navigator?.locks,
    Channel = typeof window !== 'undefined' ? globalThis.BroadcastChannel : undefined,
    waitMs = 5000,
    channelName,
    canRequestRelease = () => true,
    busyMessage,
    waitMessage,
  }: {
    locks?: LockManager;
    Channel?: typeof BroadcastChannel;
    waitMs?: number;
    channelName: string;
    canRequestRelease?: (name: string) => boolean;
    busyMessage?: string;
    waitMessage?: string;
  },
) {
  let channel: BroadcastChannel | undefined;
  try {
    if (Channel) channel = new Channel(channelName);
  } catch {}
  if (channel)
    channel.onmessage = (event) => {
      if (event.data?.kind === 'release-idle' && canRequestRelease(event.data.name))
        void network.yieldIdleLease(event.data.name).catch(() => {});
    };
  network.acquireLease = (name, options = {}) =>
    browserLease(name, locks, {
      ...options,
      waitMs,
      busyMessage,
      waitMessage,
      requestRelease: (key) => {
        if (canRequestRelease(key)) channel?.postMessage({ kind: 'release-idle', name: key });
      },
    });
  return () => channel?.close();
}
