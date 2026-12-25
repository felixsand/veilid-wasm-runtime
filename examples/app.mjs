// SPDX-License-Identifier: MPL-2.0
import * as runtime from './runtime-entry.mjs';
import { jsonCodec } from './codec.mjs';
import { localRecord } from './local-record.mjs';

const result = document.querySelector('#result');
const button = document.querySelector('#run');
button.addEventListener('click', async () => {
  button.disabled = true;
  result.textContent = 'Running';
  try {
    const value = await localRecord(runtime, jsonCodec, (message) => {
      result.textContent = message;
    });
    result.textContent = 'PASS: ' + JSON.stringify(value, null, 2);
  } catch (error) {
    result.textContent = 'FAIL: ' + runtime.publicError(error).message;
  } finally {
    button.disabled = false;
  }
});
