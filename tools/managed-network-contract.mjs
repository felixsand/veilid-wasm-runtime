// SPDX-License-Identifier: MPL-2.0
// Opt-in public network test using independent browser storage and synthetic data.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../examples/serve.mjs';
import { runContract } from './test-lifecycle.mjs';
let browser, server, publisher, reader;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const startupTimeout = Number(process.env.VEILID_NETWORK_STARTUP_MS ?? 120000);
async function start(page, role) {
  await page.goto(server.url + '/managed.html');
  await page.evaluate(
    async ({ role, startupTimeout }) => {
      const { createClient, jsonCodec } = await import('./runtime-entry.mjs');
      window.peer = createClient({
        programName: 'managed_network_example',
        namespace: role,
        codec: jsonCodec(),
        attachTimeout: startupTimeout,
      });
      await window.peer.start();
    },
    { role, startupTimeout },
  );
}
async function retrieve(page, revision) {
  const end = Date.now() + 120000;
  do {
    const value = await page.evaluate(() => window.record.get(0)).catch(() => null);
    if (value?.value?.revision === revision) return value;
    await wait(3000);
  } while (Date.now() < end);
  throw Error('Expected independent revision not retrieved.');
}
await runContract(
  async () => {
    server = await serve();
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BINARY || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    publisher = await (await browser.newContext()).newPage();
    reader = await (await browser.newContext()).newPage();
    console.log('Connecting independent managed peers…');
    await Promise.all([start(publisher, 'publisher'), start(reader, 'reader')]);
    const key = await publisher.evaluate(async () => {
      window.record = await window.peer.records.create();
      const result = await window.record.set(0, { revision: 0 });
      if (result.status !== 'settled') throw Error('Initial write: ' + result.status);
      return window.record.key;
    });
    await reader.evaluate(async (key) => {
      window.record = await window.peer.records.open(key);
    }, key);
    const original = await retrieve(reader, 0);
    console.log('PASS: managed reader retrieved initial revision');
    await reader.evaluate(async () => {
      window.changes = [];
      window.subscription = await window.record.subscribe([[0, 0]], (event) => {
        if (event.kind === 'valueChange' && !event.unsolicited) window.changes.push(event);
      });
      if (!window.subscription.requested) throw Error('Watch intent rejected.');
    });
    console.log('Waiting 30 seconds for background watch reconciliation…');
    await wait(30000);
    const prior = await reader.evaluate(() => window.changes.length);
    const result = await publisher.evaluate(() => window.record.set(0, { revision: 1 }));
    assert.equal(result.status, 'settled');
    await reader.waitForFunction(
      ({ prior, seq }) => window.changes.slice(prior).some((e) => !e.value || e.value.seq > seq),
      { prior, seq: original.seq },
      { timeout: 120000 },
    );
    assert((await retrieve(reader, 1)).seq > original.seq);
    console.log('PASS: managed native watch and updated retrieval');
    console.log('Allocating private route (up to 5 attempts on TryAgain)…');
    const route = await reader.evaluate(async () => {
      window.received = [];
      window.peer.messages.onMessage((event) => window.received.push([...event.message]));
      window.peer.messages.onCall(async (event, reply) => {
        await reply(event.message);
      });
      window.local = await window.peer.routes.create(undefined, { maxAttempts: 5 });
      return [...window.local.exportBlob()];
    });
    await publisher.evaluate(async (blob) => {
      window.remote = await window.peer.routes.import(Uint8Array.from(blob));
      await window.peer.messages.send(window.remote, Uint8Array.of(11, 22));
    }, route);
    await reader.waitForFunction(
      () => window.received.some((r) => r.join(',') === '11,22'),
      {},
      { timeout: 120000 },
    );
    console.log('PASS: private-route application message received');
    const reply = await publisher.evaluate(async () => [
      ...(await window.peer.messages.call(window.remote, Uint8Array.of(33, 44))),
    ]);
    assert.deepEqual(reply, [33, 44]);
    console.log('PASS: private-route request/reply');
  },
  [
    ['Stopping reader', () => reader?.evaluate(() => window.peer?.stop())],
    ['Stopping publisher', () => publisher?.evaluate(() => window.peer?.stop())],
    ['Closing browser', () => browser?.close()],
    ['Closing HTTP server', () => server?.close()],
  ],
  { timeout: 900000 },
);
