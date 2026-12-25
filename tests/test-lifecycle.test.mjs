// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bounded, cleanup } from '../tools/test-lifecycle.mjs';
import { serve } from '../examples/serve.mjs';
import { connect } from 'node:net';
import { once } from 'node:events';

test('bounded operation returns result and rejects stalled operation', async () => {
  assert.equal(await bounded('success', () => 42, 100), 42);
  await assert.rejects(
    bounded('stalled', () => new Promise(() => {}), 20),
    /stalled timed out/,
  );
});

test('cleanup continues in order after failure and timeout', async () => {
  const calls = [];
  await assert.rejects(
    cleanup(
      [
        [
          'peer',
          () => {
            calls.push('peer');
            throw Error('failed');
          },
        ],
        [
          'browser',
          () => {
            calls.push('browser');
            return new Promise(() => {});
          },
        ],
        ['server', () => calls.push('server')],
      ],
      { timeout: 20, log: () => {} },
    ),
    (error) => error instanceof AggregateError && error.errors.length === 2,
  );
  assert.deepEqual(calls, ['peer', 'browser', 'server']);
});

test('static server closes active incomplete HTTP connection and is idempotent', async () => {
  const server = await serve();
  const socket = connect(Number(new URL(server.url).port), '127.0.0.1');
  try {
    await once(socket, 'connect');
    socket.write('GET / HTTP/1.1\r\nHost: localhost\r\n');
    const closed = new Promise((resolve) => socket.once('close', resolve));
    socket.on('error', (error) => {
      if (error.code !== 'ECONNRESET') throw error;
    });
    const first = server.close();
    assert.equal(first, server.close());
    await bounded('server close', () => Promise.all([first, closed]), 2000);
  } finally {
    socket.destroy();
    await server.close();
  }
});

test('contract reports cleanup failure and SIGINT with nonzero exit', async () => {
  const { spawn } = await import('node:child_process');
  const url = new URL('../tools/test-lifecycle.mjs', import.meta.url).href;
  for (const [body, expected] of [
    ['async () => {}', 1],
    ["async () => { process.kill(process.pid, 'SIGINT'); await new Promise(() => {}); }", 130],
  ]) {
    const child = spawn(process.execPath, [
      '--input-type=module',
      '-e',
      `import { runContract } from ${JSON.stringify(url)}; await runContract(${body}, [['cleanup', () => { throw Error('cleanup failed'); }]], { timeout: 1000 });`,
    ]);
    let output = '';
    child.stderr.on('data', (data) => {
      output += data;
    });
    const [code] = await bounded('child exit', () => once(child, 'close'), 5000);
    assert.equal(code, expected);
    assert.match(output, /cleanup failed/);
  }
});
