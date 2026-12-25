/**
 * 시험용 서버를 이 PC 안(127.0.0.1)에 열고 포트 번호를 돌려준다.
 * 새 포트를 1024번부터 나눠 주는 PC 가 있는데, fetch 는 정해진 번호(6665~6669 …)로는 아예 가지 않는다('bad port'). 그 번호를 받으면 닫고 다시 연다.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** fetch 가 막는 번호 가운데 1024 이상 (Node 22 에게 하나씩 물어 적었다) */
export const FETCH_BLOCKED: readonly number[] = [1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080];

export async function listenLocal(srv: Server): Promise<number> {
  for (;;) {
    await new Promise<void>((r) => { srv.listen(0, '127.0.0.1', () => r()); });
    const { port } = srv.address() as AddressInfo; if (!FETCH_BLOCKED.includes(port)) return port;
    await new Promise<void>((r) => { srv.close(() => r()); });
  }
}
