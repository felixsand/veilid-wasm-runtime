/** Absolute location of the installed package. */
export declare const packageRoot: string;
/** Replace exactly one occurrence of the needle or reject. */
export declare function replaceOnce(text: string, needle: string, replacement: string): string;
/** Replace exactly one quoted path, preserving its quote style. */
export declare function replaceQuotedPath(
  text: string,
  needle: string,
  replacement: string,
): string;
/** Emit the browser module graph and unchanged WASM through a caller-supplied emitter. */
export declare function packageVeilidAssets({
  emit,
  source,
}: {
  emit: (key: string, filename: string, value: Uint8Array | string) => Promise<string>;
  source?: string;
}): Promise<{
  wasm: string;
  sdk: string;
  runtime: string;
}>;
