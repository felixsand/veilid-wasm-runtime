// SPDX-License-Identifier: MPL-2.0
export { createClient, createNode } from './client.js';
export { binaryCodec, jsonCodec } from './codecs.js';
export { loadSdk } from './sdk.js';
// Compatibility: existing 0.1.0 exports remain available.
export {
  DhtAdapter,
  OperationScheduler,
  observeRecord,
  watchBrowserLifecycle,
  VeilidNode,
  WatchRegistry,
  createSdkLoader,
  makeConfig,
  browserLease,
  coordinateBrowserLease,
  SDK_VERSION,
  bareKey,
  keyPattern,
  notify,
  publicError,
  publicPattern,
  random,
  same,
  sleepDefault,
  textOf,
  transient,
} from './advanced.js';

export type * from './types.js';
