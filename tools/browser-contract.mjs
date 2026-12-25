// SPDX-License-Identifier: MPL-2.0

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { serve } from '../examples/serve.mjs';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BINARY || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
});
try {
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
  const server = await serve();
  try {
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
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
