// SPDX-License-Identifier: MPL-2.0
import {
  createSdkLoader,
  VeilidNode,
  DhtAdapter,
  browserLease,
  type RecordCodec,
} from '@felixsand/veilid-wasm-runtime';

type Message = { message: string };

const codec: RecordCodec<Message, null> = {
  async encode(_context, _record, _subkey, value) {
    return new TextEncoder().encode(JSON.stringify(value));
  },
  async decode(_context, _record, _subkey, bytes) {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (
      !value ||
      typeof value !== 'object' ||
      !('message' in value) ||
      typeof value.message !== 'string'
    ) {
      throw new Error('Invalid example record');
    }
    return { message: value.message };
  },
};

/** Type-checked browser integration template; caller owns lifecycle. */
export function createNode(): VeilidNode<DhtAdapter<Message, null>> {
  return new VeilidNode({
    loadSdk: createSdkLoader(),
    acquireLease: (name, options) => browserLease('example:' + name, undefined, options),
    adapterFactory: (sdk, ctx) => new DhtAdapter(sdk, ctx, codec),
  });
}
