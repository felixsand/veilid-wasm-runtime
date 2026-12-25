// SPDX-License-Identifier: MPL-2.0

/** Absolute location of the installed package. */
export const packageRoot: string;
/** Replace exactly one occurrence of the needle or reject. */
export function replaceOnce(text: string, needle: string, replacement: string): string;
/** Emit the browser module graph and unchanged WASM through a caller-supplied emitter. */
export function packageVeilidAssets(options: {
  emit: (key: string, filename: string, value: Uint8Array | string) => Promise<string>;
  source?: string;
}): Promise<{ wasm: string; sdk: string; runtime: string }>;
