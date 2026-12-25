// SPDX-License-Identifier: MPL-2.0
import { WatchRegistry } from '@felixsand/veilid-wasm-runtime';

// A simulated registration illustrates ownership and backoff without a network.
let now = 0;
const watches = new WatchRegistry({ clock: () => now, retryMs: 1000 });
const key = 'example-record';
const first = watches.register(key, async () => false);
await first.task;
if (watches.canRegister(key)) throw new Error('Expected backoff');
now += 1000;
const second = watches.register(key, async () => true);
await second.task;
if (!watches.has(key)) throw new Error('Expected registration');
watches.lose(key);
console.log('PASS: watch ownership and retry');
watches.close();
