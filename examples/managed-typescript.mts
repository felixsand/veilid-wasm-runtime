// SPDX-License-Identifier: MPL-2.0
import {
  createClient,
  jsonCodec,
  type WriteResult,
  type LocalRoute,
  type ManagedClient,
  type PrivateRouteRetryOptions,
} from '@felixsand/veilid-wasm-runtime';
type Payload = { revision: number };
export async function example(): Promise<WriteResult> {
  const client = createClient({ programName: 'typed_example', codec: jsonCodec<Payload>() });
  try {
    await client.start({ waitFor: 'attached' });
    const record = await client.records.create({ subkeys: 1 });
    const result = await record.set(0, { revision: 0 }, { allowOffline: true });
    await record.close();
    return result;
  } finally {
    await client.stop();
  }
}

/** Allocate a route for an existing ready client; the caller owns its release. */
export async function allocateRoute(client: ManagedClient<Payload, unknown>): Promise<LocalRoute> {
  const retry: PrivateRouteRetryOptions = {
    maxAttempts: 5,
    initialDelayMs: 1000,
    maxDelayMs: 8000,
  };
  return client.routes.create(undefined, retry);
}
