// SPDX-License-Identifier: MPL-2.0

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { serve } from '../examples/serve.mjs';
import { runContract } from './test-lifecycle.mjs';
let browser;
let server;
await runContract(
  async () => {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BINARY || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
    });
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await page.goto(new URL('../tests/browser.html', import.meta.url).href);
    await page.waitForFunction(
      () => document.querySelector('#result').textContent !== 'running',
      {},
      { timeout: 30000 },
    );
    const result = await page.locator('#result').textContent();
    assert.match(result, /^PASS:/);
    console.log(result);
    server = await serve();
    const example = await browser.newPage();
    await example.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(server.url + '/')
        ? route.continue()
        : route.abort(),
    );
    await example.goto(server.url);
    await example.getByRole('button', { name: 'Run example' }).click();
    await example.waitForFunction(
      () => /^(PASS|FAIL):/.test(document.querySelector('#result').textContent),
      {},
      { timeout: 30000 },
    );
    const output = await example.locator('#result').textContent();
    assert.match(output, /^PASS:/);
    assert.match(output, /Hello Veilid/);
    console.log('PASS: documented browser example');
    const managed = await browser.newPage();
    await managed.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(server.url + '/')
        ? route.continue()
        : route.abort(),
    );
    await managed.goto(server.url + '/managed.html');
    await managed.locator('#run').click();
    await managed.waitForFunction(
      () => /^(PASS|FAIL):/.test(document.querySelector('#result').textContent),
      {},
      { timeout: 30000 },
    );
    const managedResult = await managed.locator('#result').textContent();
    assert.match(managedResult, /^PASS:/);
    assert.match(managedResult, /Hello managed Veilid/);
    console.log('PASS: managed real offline DHT example');
    // Verify that the opt-in live example loads without initiating networking.
    const network = await browser.newPage();
    const errors = [];
    network.on('pageerror', (error) => errors.push(error.message));
    await network.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(server.url + '/')
        ? route.continue()
        : route.abort(),
    );
    await network.goto(server.url + '/network.html');
    await network.locator('#role').selectOption('reader');
    await network.locator('#reader').waitFor({ state: 'visible' });
    assert.equal(await network.locator('#read').isDisabled(), true);
    assert.equal(await network.locator('#watch').isDisabled(), true);
    assert.equal(await network.locator('#status').textContent(), 'Not connected.');
    assert.deepEqual(errors, []);
    console.log('PASS: live network example loads without connecting');
  },
  [
    ['Closing browser', () => browser?.close()],
    ['Closing HTTP server', () => server?.close()],
  ],
  { timeout: 180000 },
);
