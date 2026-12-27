// SPDX-License-Identifier: MPL-2.0
import type { Sdk } from './types.js';

let sdkPromise: Promise<Sdk> | null;

interface LoaderOptions {
  timed?: <T>(name: string, fn: () => T | Promise<T>) => T | Promise<T>;
  recordTiming?: (name: string, ms: number) => void;
}

/** Memoize asynchronous SDK loading and WASM initialization; allow retries after failure. */
export function createSdkLoader({
  timed = (_name, fn) => fn(),
  recordTiming = () => {},
}: LoaderOptions = {}): () => Promise<Sdk> {
  return () =>
    (sdkPromise ??= (async () => {
      const url = new URL('../vendor/veilid_wasm_bg.wasm', import.meta.url);
      const [m, response] = await Promise.all([
        timed('SDK JavaScript import', () => import('../vendor/veilid_wasm.js')),
        timed('WASM response headers', () => fetch(url)),
      ]);
      if (!response.ok) throw Error('Veilid WASM unavailable. Retry the connection.');
      await timed('WASM streaming initialize', () => m.default({ module_or_path: response }));
      // Resource Timing reports end-to-end transfer (including cache/network
      // wait); streaming compilation overlaps transfer, not additive stages.
      const resource = globalThis.performance?.getEntriesByName(url.href, 'resource')?.at(-1);
      if (resource)
        recordTiming(
          'WASM resource transfer',
          (resource as PerformanceResourceTiming).responseEnd - resource.startTime,
        );
      return m;
    })().catch((e) => {
      sdkPromise = null;
      throw e;
    }));
}
