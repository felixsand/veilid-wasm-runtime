// SPDX-License-Identifier: MPL-2.0
// Explicit opt-in; creates synthetic data on the public Veilid DHT.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../examples/serve.mjs';

import { runContract } from './test-lifecycle.mjs';
let server;
let browser;
let publisher;
let reader;
const timeout = 180000;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const matching = async (page, selector, pattern, ms = timeout) =>
  page.waitForFunction(
    ({ selector, source }) => new RegExp(source).test(document.querySelector(selector).textContent),
    { selector, source: pattern.source },
    { timeout: ms },
  );
const status = (page) => page.locator('#status').textContent();

async function action(page, selector, success) {
  await page.locator(selector).click();
  await matching(
    page,
    '#status',
    /Operation failed:|Public Internet routing ready|Initial publication confirmed locally|Update confirmed locally|Retrieval completed|Watch request finished/,
  );
  const result = await status(page);
  assert.match(result, success, result);
}

async function retrieve(page, expectedRevision) {
  const deadline = Date.now() + timeout;
  do {
    await page.locator('#read').click();
    await matching(page, '#status', /Operation failed:|Retrieval completed/);
    if ((await status(page)).startsWith('Retrieval completed')) {
      const text = await page.locator('#retrieval').textContent();
      if (text.startsWith('{')) {
        const value = JSON.parse(text);
        if (value.value?.revision === expectedRevision) return value;
      }
    }
    await delay(5000);
  } while (Date.now() < deadline);
  throw Error('Reader did not retrieve expected revision ' + expectedRevision);
}

async function stopPeer(page) {
  if (!page) return;
  if (await page.locator('#stop').isDisabled()) {
    if ((await status(page)) === 'Not connected.') return;
    throw new Error('Peer stop unavailable; forcing browser teardown');
  }
  await page.locator('#stop').click({ timeout: 10000 });
  await matching(page, '#status', /Peer stopped|Operation failed:/, 20000);
  assert.match(await status(page), /^Peer stopped/);
  assert.doesNotMatch(await status(page), /warning/i);
}

await runContract(async () => {
  server = await serve();
  browser = await chromium.launch({ executablePath: process.env.CHROME_BINARY || undefined });
  // Independent origin storage, sockets and native WASM state; not two tabs
  // sharing the same browser profile. No cross-context application channel.
  const publisherContext = await browser.newContext();
  const readerContext = await browser.newContext();
  publisher = await publisherContext.newPage();
  reader = await readerContext.newPage();
  await Promise.all([
    publisher.goto(server.url + '/network.html'),
    reader.goto(server.url + '/network.html'),
  ]);
  await reader.locator('#role').selectOption('reader');
  console.log('Connecting both independent peers to Veilid…');
  await Promise.all([
    action(publisher, '#connect', /Public Internet routing ready/),
    action(reader, '#connect', /Public Internet routing ready/),
  ]);
  await action(publisher, '#publish', /Initial publication confirmed locally/);
  const key = await publisher.locator('#capability-out').inputValue();
  assert(key.startsWith('VLD0:'));
  await reader.locator('#capability-in').fill(key);
  const original = await retrieve(reader, 0);
  console.log('PASS: independent reader retrieved initial revision');

  await action(reader, '#watch', /Watch request finished/);
  assert.match(
    await reader.locator('#watch-status').textContent(),
    /Watch requested|Native watch notifications received/,
  );
  // No network ACK exists for desired state. Give the background watch time
  // to reconcile, then issue one update and wait for an actual native event.
  console.log('Waiting 30 seconds for background watch reconciliation…');
  await delay(30000);
  const priorCount = Number(
    (await reader.locator('#notifications').getAttribute('data-watch-count')) ?? 0,
  );
  await action(publisher, '#update', /Update confirmed locally/);

  // No forced read after registering until native notification is observed.
  await reader.waitForFunction(
    ({ initialSequence, priorCount }) => {
      const notifications = document.querySelector('#notifications').dataset;
      if (Number(notifications.watchCount ?? 0) <= priorCount) return false;
      // Range-only watch notifications carry no value or sequence; the
      // following forced retrieval separately validates the updated value.
      return (
        notifications.lastSequence === '' || Number(notifications.lastSequence) > initialSequence
      );
    },
    { initialSequence: original.sequence, priorCount },
    { timeout },
  );
  console.log('PASS: matching native watch change arrived without a reader poll');
  const updated = await retrieve(reader, 1);
  assert(updated.sequence > original.sequence);
  console.log('PASS: independent reader retrieved updated revision');
}, [
  ['Stopping reader peer', () => stopPeer(reader)],
  ['Stopping publisher peer', () => stopPeer(publisher)],
  ['Closing browser', () => browser?.close()],
  ['Closing HTTP server', () => server?.close()],
]);
