// SPDX-License-Identifier: MPL-2.0
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { prepare } from './prepare.mjs';

export async function serve(port = 0) {
  const dir = await mkdtemp(join(tmpdir(), 'veilid-example-'));
  await prepare(dir);
  const server = createServer(async (req, res) => {
    try {
      const name = req.url === '/' ? 'index.html' : decodeURIComponent(req.url.slice(1));
      if (!name || name !== basename(name) || name === '..') throw new Error('Not found');
      const mime = name.endsWith('.wasm')
        ? 'application/wasm'
        : name.endsWith('.html')
          ? 'text/html; charset=utf-8'
          : /\.(m?js)$/.test(name)
            ? 'text/javascript; charset=utf-8'
            : 'text/plain; charset=utf-8';
      const bytes = await readFile(join(dir, name));
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const network = args.includes('--network');
  const port = Number(args.find((arg) => arg !== '--network') ?? 8080);
  const server = await serve(port);
  console.log('Open ' + server.url + (network ? '/network.html' : ''));
  process.on('SIGINT', async () => {
    await server.close();
    process.exit(0);
  });
}
