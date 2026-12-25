// SPDX-License-Identifier: MPL-2.0

export const packageRoot: string;
export function replaceOnce(text: string, needle: string, replacement: string): string;
export function packageVeilidAssets(options: {
  emit: (key: string, filename: string, value: Uint8Array | string) => Promise<string>;
  source?: string;
}): Promise<{wasm: string; sdk: string; runtime: string}>;
