// SPDX-License-Identifier: MPL-2.0

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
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
} finally {
  await browser.close();
}
