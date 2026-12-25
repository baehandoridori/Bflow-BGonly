/** 시험 틀: 시험용 서버가 fetch 가 막는 번호를 받으면 다시 고른다. 그 번호가 걸린 날에는 멀쩡한 시험이 'fetch failed' 로 떨어졌다 (2026-12-26). */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { FETCH_BLOCKED, listenLocal } from './helpers/localServer.ts';

test('막힌 번호를 받으면 닫고 다시 연다', async () => {
  const real = http.createServer((_q, a) => a.end('ok')); const says = [6666, 10080]; let opened = 0;
  // 처음 두 번은 막힌 번호를 받았다고 한다. 여닫는 것은 진짜 서버다.
  const srv = { listen: (p: number, host: string, cb: () => void) => { opened++; return real.listen(p, host, cb); }, address: () => (says.length ? { port: says.shift() } : real.address()), close: (cb: () => void) => real.close(cb) } as unknown as http.Server;
  const port = await listenLocal(srv);
  try { assert.ok(opened >= 3, `${opened}번 열었다`); assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'ok'); }
  finally { real.closeAllConnections(); real.close(); }
});
test('적어 둔 번호는 정말 fetch 가 막는 번호다', async () => {
  for (const p of FETCH_BLOCKED) await assert.rejects(fetch(`http://127.0.0.1:${p}/`), (e: Error & { cause?: Error }) => e.cause?.message === 'bad port', String(p));
});
