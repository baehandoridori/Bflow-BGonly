/** 풍선 하나가 터질 때 네 방향으로 어디까지 뻗고 무엇을 때리는지. 판을 고치지 않는 셈이라 연습 상대의 예보와 화면도 같이 쓴다. */
import { BLOCK, CRAZY_STEP, cellOf, inCrazy } from './types.ts';

export interface CrazyBlast {
  /** 위 · 아래 · 왼쪽 · 오른쪽으로 방귀가 차는 칸 수. */
  arms: [number, number, number, number];
  /** 줄기 끝이 때린 블록(부서지는 것 · 응가)의 칸. */
  hits: number[];
}

export function blastArms(blocks: readonly number[], x: number, z: number, reach: number): CrazyBlast {
  const arms: CrazyBlast['arms'] = [0, 0, 0, 0], hits: number[] = [];
  for (let dir = 1; dir <= 4; dir++) {
    const [sx, sz] = CRAZY_STEP[dir];
    for (let i = 1; i <= reach; i++) {
      const nx = x + sx * i, nz = z + sz * i;
      if (!inCrazy(nx, nz)) break;
      const kind = blocks[cellOf(nx, nz)];
      if (kind === BLOCK.none) { arms[dir - 1] = i; continue; }
      if (kind !== BLOCK.wall) hits.push(cellOf(nx, nz));
      break;
    }
  }
  return { arms, hits };
}

/** 십자 모양의 칸을 가운데부터 돈다. */
export function eachArmCell(x: number, z: number, arms: readonly number[], visit: (cell: number) => void): void {
  visit(cellOf(x, z));
  for (let dir = 1; dir <= 4; dir++) {
    for (let i = 1; i <= arms[dir - 1]; i++) visit(cellOf(x + CRAZY_STEP[dir][0] * i, z + CRAZY_STEP[dir][1] * i));
  }
}
