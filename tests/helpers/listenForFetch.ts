import type http from 'node:http';
import type { AddressInfo } from 'node:net';

// 시험용 가짜 서버를 127.0.0.1 의 빈 포트에 띄운다. `listen(0)` 을 바로 쓰지 않는 까닭:
// fetch 는 규격이 막은 포트(https://fetch.spec.whatwg.org/#port-blocking)로는 아예 연결하지 않고 바로 'bad port' 로 실패한다.
// 임시 포트를 1024 번부터 차례로 나눠 주는 PC 에서는 빈 포트로 그 번호를 받는 때가 있어, 고친 것이 없어도 시험이 스무 번에 한 번쯤 실패했다.
const BLOCKED = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

/** 띄운 포트. first 는 먼저 청해 볼 포트들(시험용)이고, 다 쓰면 빈 포트를 청한다. */
export async function listenForFetch(server: http.Server, first: number[] = []): Promise<number> {
  const asks = [...first];
  for (;;) {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(asks.shift() ?? 0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
    });
    const { port } = server.address() as AddressInfo;
    if (!BLOCKED.has(port)) return port;
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
  }
}
