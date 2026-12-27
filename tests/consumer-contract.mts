// SPDX-License-Identifier: MPL-2.0
import { createClient, jsonCodec, type MemberCredentials } from '@felixsand/veilid-wasm-runtime';
import { DhtAdapter } from '@felixsand/veilid-wasm-runtime/advanced';
import { loadSdk } from '@felixsand/veilid-wasm-runtime/sdk';
import { packageVeilidAssets } from '@felixsand/veilid-wasm-runtime/static-assets';
export { DhtAdapter, loadSdk, packageVeilidAssets };

export async function example() {
  const client = createClient({ codec: jsonCodec<{ revision: number }>() });
  await client.start({ waitFor: 'attached' });
  const member: MemberCredentials = await client.records.createMember();
  await client.refreshAttachment();
  const record = await client.records.create({
    schema: { ownerSubkeys: 1, members: [{ publicKey: member.publicKey, subkeys: 1 }] },
  });
  await record.set(0, { revision: 1 });
  // @ts-expect-error The codec's payload type is enforced.
  await record.set(0, { revision: 'one' });
  await record.close();
  const reader = await client.records.open(record.key);
  // @ts-expect-error Read-only record handles do not expose set.
  await reader.set(0, { revision: 2 });
  await client.stop();
}
