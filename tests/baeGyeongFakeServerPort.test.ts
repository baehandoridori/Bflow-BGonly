import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { listenForFetch } from './helpers/listenForFetch.ts';

test('a fake server never stays on a port that fetch refuses', async (t) => {
  const server = http.createServer((_req, res) => { res.end('ok'); });
  try {
    let port: number;
    try { port = await listenForFetch(server, [10080, 5060]); } catch (e) {
      if (['EADDRINUSE', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) { t.skip('this PC uses the port for something else'); return; }
      throw e;
    }
    assert.ok(![10080, 5060].includes(port), `stayed on ${port}`);
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'ok');
  } finally { server.closeAllConnections(); server.close(); }
});
