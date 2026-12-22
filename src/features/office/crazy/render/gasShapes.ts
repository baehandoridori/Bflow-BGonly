/**
 * 방귀 유체에 줄 흐름표 — 칸마다 무슨 방귀가 언제부터 있고 어느 쪽으로 흐르는지. 규칙의 상태만 읽는 순수한 셈이라 그래픽카드
 * 계산(gasGpu.ts)과 CPU 계산(gasCpu.ts)이 같은 표를 읽는다. 위험한 칸은 규칙의 gasNow 와 꼭 같다(tests/officeCrazyGas.test.ts).
 */
import { closeRing, closeTick } from '../rules/gas.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_H, CRAZY_STEP, CRAZY_TPS, CRAZY_W, GAS, cellOf, inCrazy } from '../rules/types.ts';
import type { CrazyMatch } from '../rules/types.ts';

export interface CrazyGasField {
  /** 칸마다 넷: 막혔는지(0 · 1) · 방귀의 종류(GAS) · 찬 뒤로 지난 시간(초) · 줄기마다 모양이 달라지게 하는 수. */
  state: Float32Array;
  /**
   * 칸마다 넷. 줄기 · 창문: 흐르는 쪽 x · z(가운데 칸은 0 · 0), 뿜는 곳에서의 거리, 그 팔의 길이.
   * 응가: 응가에서 본 이 칸의 자리 x · z. 조여 옴: 도는 쪽 x · z, 몇 번째 겹.
   */
  flow: Float32Array;
}

export const crazyGasField = (): CrazyGasField => ({ state: new Float32Array(CRAZY_CELLS * 4), flow: new Float32Array(CRAZY_CELLS * 4) });

/** 조여 온 방귀가 판 둘레를 도는 쪽(시계 방향). */
function around(x: number, z: number, ring: number): readonly [number, number] {
  if (ring === 7) return [0, 0];
  if (z === ring && x < CRAZY_W - 1 - ring) return [1, 0];
  if (x === CRAZY_W - 1 - ring && z < CRAZY_H - 1 - ring) return [0, 1];
  if (z === CRAZY_H - 1 - ring && x > ring) return [-1, 0];
  return [0, -1];
}

/** 지금 판의 흐름표. field 를 고쳐서 돌려준다(장마다 새로 만들지 않으려고). 겹치면 gasNow 와 같은 차례로 나중 것이 이긴다. */
export function readGasField(match: CrazyMatch, field: CrazyGasField): CrazyGasField {
  const { state, flow } = field, { tick, blocks } = match;
  for (let cell = 0; cell < CRAZY_CELLS; cell++) { state[cell * 4] = blocks[cell] === BLOCK.none ? 0 : 1; state[cell * 4 + 1] = 0; }
  const set = (cell: number, kind: number, from: number, seed: number, a: number, b: number, c: number, d: number) => {
    const i = cell * 4;
    state[i + 1] = kind; state[i + 2] = (tick - from) / CRAZY_TPS; state[i + 3] = (seed * 1.7) % 6.283;
    flow[i] = a; flow[i + 1] = b; flow[i + 2] = c; flow[i + 3] = d;
  };
  for (const jet of match.jets) {
    set(cellOf(jet.x, jet.z), GAS.jet, jet.from, jet.id, 0, 0, 0, Math.max(...jet.arms));
    for (let dir = 1; dir <= 4; dir++) {
      const [sx, sz] = CRAZY_STEP[dir], reach = jet.arms[dir - 1];
      for (let i = 1; i <= reach; i++) set(cellOf(jet.x + sx * i, jet.z + sz * i), GAS.jet, jet.from, jet.id, sx, sz, i, reach);
    }
  }
  for (const poop of match.poops) {
    if (tick >= poop.until) continue;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const x = poop.x + dx, z = poop.z + dz, ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (!inCrazy(x, z) || tick < poop.from + (ring * CRAZY_FIXED.spread) / 2 || (ring && blocks[cellOf(x, z)] !== BLOCK.none)) continue;
      set(cellOf(x, z), GAS.poop, poop.from, poop.id, dx, dz, 0, 0);
    }
  }
  for (const puff of match.puffs) {
    if (tick < puff.from) continue;
    for (let z = 0; z < puff.len; z++) set(cellOf(puff.x, z), GAS.puff, puff.from, puff.id, 0, 1, z + 0.5, puff.len);
  }
  if (match.closing && tick >= match.closing.from) {
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), from = closeTick(match, x, z);
      if (tick < from || blocks[cell] !== BLOCK.none) continue;
      const ring = closeRing(x, z), [sx, sz] = around(x, z, ring);
      set(cell, GAS.close, from, ring, sx, sz, ring, 0);
    }
  }
  return field;
}

/** 방귀의 색 네 단(밝은 것부터) — 방귀는 연두, 응가 가스는 누런색(설계 §9). */
export const GAS_TONES = {
  fart: [[236, 247, 172], [197, 226, 110], [150, 189, 70], [106, 143, 46]],
  poop: [[238, 222, 160], [208, 186, 98], [164, 140, 62], [118, 96, 40]],
} as const;

/** 판의 방귀를 흘리고 그리는 것. 규칙은 읽기만 한다. */
export interface CrazyGas {
  readonly kind: 'gpu' | 'cpu';
  /** dt 초만큼 흘린다. */
  step(dt: number, match: CrazyMatch): void;
  /** 판의 왼쪽 위(x, y)에 그린다. cellH 는 그 각도의 칸 높이(점). */
  draw(g: CanvasRenderingContext2D, x: number, y: number, cellH: number): void;
  /** 판을 새로 시작할 때 비운다. */
  reset(): void;
  dispose(): void;
}
