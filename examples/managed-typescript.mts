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

/** Typed 0.3.0 observer; close before stopping the managed session. */
export async function observeExample() {
  const client = createClient({
    codec: jsonCodec<Payload>(),
    scheduler: { maxConcurrent: 4 },
    browserLifecycle: true,
  });
  await client.start({ waitFor: 'attached' });
  try {
    const record = await client.records.create();
    const observer = record.observe({
      subkeys: [[0, 0]],
      accept: (update) => update.writer === record.owner && Number.isInteger(update.value.revision),
      onChange: (update) => {
        console.log(update.value.revision, update.sequence, update.source);
      },
    });
    try {
      await observer.ready;
      await record.set(0, { revision: 1 }, { priority: 'foreground', allowOffline: true });
      await observer.refresh();
      return client.getDiagnostics();
    } finally {
      await observer.close();
    }
  } finally {
    await client.stop();
  }
}
