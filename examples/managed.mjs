// SPDX-License-Identifier: MPL-2.0
import { createClient, jsonCodec } from './runtime-entry.mjs';
const output = document.querySelector('#result');
document.querySelector('#run').onclick = async () => {
  const button = document.querySelector('#run');
  button.disabled = true;
  output.textContent = 'running';
  const client = createClient({ programName: 'managed_example', codec: jsonCodec() });
  try {
    await client.start({ waitFor: 'attached' });
    const record = await client.records.create({ subkeys: 2 });
    const result = await record.set(0, { message: 'Hello managed Veilid' }, { allowOffline: true });
    const read = await record.get(0, { force: false });
    if (
      !['queued', 'settled'].includes(result.status) ||
      read?.value.message !== 'Hello managed Veilid'
    )
      throw Error('Expected local evidence.');
    const key = record.key;
    const member = record.owner;
    const memberWriter = record.exportWriter();
    await record.close();
    const reader = await client.records.open(key);
    if (
      reader.writable ||
      'set' in reader ||
      (await reader.get(0, { force: false }))?.value.message !== 'Hello managed Veilid'
    )
      throw Error('Read-only reopen failed.');
    await reader.close();
    const shared = await client.records.create({
      schema: { ownerSubkeys: 1, members: [{ publicKey: member, subkeys: 1 }] },
    });
    if (shared.subkeys !== 2 || !shared.schema.SMPL) throw Error('SMPL schema conversion failed.');
    const sharedKey = shared.key;
    await shared.close();
    const memberRecord = await client.records.open(sharedKey, { writer: memberWriter });
    const memberResult = await memberRecord.set(
      1,
      { message: 'member value' },
      { allowOffline: true },
    );
    if (
      memberResult.status !== 'queued' ||
      (await memberRecord.get(1, { force: false }))?.value.message !== 'member value'
    )
      throw Error('Member write failed: ' + memberResult.status);
    await memberRecord.deleteLocal({ discardPending: true });
    await client.stop();
    output.textContent = 'PASS: ' + JSON.stringify({ result, read: read.value }, null, 2);
  } catch (e) {
    output.textContent = 'FAIL: ' + (e?.stack ?? e);
  } finally {
    try {
      await client.stop();
    } finally {
      button.disabled = false;
    }
  }
};
