/** 방의 무대(crazyLounge.ts)와 화면의 공기(render/crazyAir.ts)가 쓰는 셈. 화면의 자리는 놀이판 그림의 왼쪽 위에서 잰 몫(0~1)이다. */
import { boardLayout } from './render/CrazyBoard.ts';
import { blastArms } from './rules/blast.ts';
import { lastRing, ringTick } from './rules/gas.ts';
import { goalTick } from './rules/lives.ts';
import { CRAZY_MAPS } from './rules/maps.ts';
import { CRAZY_TPS, airy, cellOf, inCrazy } from './rules/types.ts';
import type { CrazyDir, CrazyJet, CrazyMapId, CrazyMatch, CrazySize } from './rules/types.ts';

type Layout = ReturnType<typeof boardLayout>;

/** 그 칸에 선 사람의 가운데 · 발 · 머리 위. */
export function headSpot({ w, h, left, top, cellH }: Layout, x: number, z: number): { left: number; foot: number; head: number } {
  const foot = top + (z + 1) * cellH - 4;
  return { left: (left + x * 32 + 16) / w, foot: foot / h, head: (foot - 47) / h };
}

/** 화면의 자리가 판의 어느 칸인지. 칸의 가운데가 정수다. */
export function underPointer({ w, h, left, top, cellH }: Layout, px: number, py: number): { x: number; z: number } {
  return { x: (px * w - left - 16) / 32, z: (py * h - top) / cellH - 0.5 };
}

/** (dx, dz) 쪽을 보려면 어느 쪽으로 서는지. 바로 곁이면 앞을 본다. */
export function lookToward(dx: number, dz: number): Exclude<CrazyDir, 0> {
  if (Math.abs(dx) < 0.6 && Math.abs(dz) < 0.9) return 2;
  return Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 4 : 3) : dz > 0 ? 2 : 1;
}

/** 집어 든 사람을 (x, z)에 놓으면: 가까운 시작 자리의 번호, 판 밖이면 'out', 어느 자리와도 멀면 null(제자리로). */
export function dropSeat(map: CrazyMapId, x: number, z: number): number | 'out' | null {
  const { w, h, spawns } = CRAZY_MAPS[map];
  if (x < -1.2 || x > w + 0.2 || z < -2 || z > h + 0.2) return 'out';
  const gaps = spawns.map(([sx, sz]) => Math.hypot(sx - x, sz - z)), near = Math.min(...gaps);
  return near <= 1.6 ? gaps.indexOf(near) : null;
}

/** 맵을 바꾼 지 ms 뒤에 그 칸의 블록이 얼마나 떠 있는지(1 아직 없음 ~ 0 내려앉음). 가운데부터 바깥으로 번진다. */
export function settle({ w, h }: CrazySize, ms: number, x: number, z: number): number {
  return Math.min(1, Math.max(0, 1 - (ms - Math.hypot(x - (w - 1) / 2, z - (h - 1) / 2) * 34) / 240));
}

/** 방의 때는 장마다 소수로 흐른다. 앞 장(from)에서 이번 장(now)까지 지나간 온 틱마다 한 번씩 부른다. k 는 그 틱이 두 장 사이의 어디쯤인지(0~1)다. */
export function eachBeat(from: number, now: number, visit: (tick: number, k: number) => void): void {
  for (let tick = Math.floor(from) + 1; tick <= now; tick++) visit(tick, (tick - from) / (now - from));
}

/** 방에서 뀐 방귀 줄기: 판의 줄기와 같은 셈으로 한 칸만 뻗는다. 블록 위나 판 밖이면 null. 온 틱에서 시작해야 무늬가 제 차례대로 나온다. */
export function loungeJet(match: CrazyMatch, owner: number, x: number, z: number): CrazyJet | null {
  const cx = Math.round(x), cz = Math.round(z), from = Math.ceil(match.tick);
  if (!inCrazy(cx, cz) || !airy(match.blocks[cellOf(cx, cz)])) return null;
  return { id: match.nextId++, owner, x: cx, z: cz, arms: blastArms(match.blocks, cx, cz, 1).arms, from, until: from + Math.round(match.tune.jet * CRAZY_TPS) };
}

/** 공기의 짙기: 처음 · 조여 오기 시작할 때 · 끝까지 찼을 때 · 점수전이 끝날 때. 조여 오거나 끝나기 SOON 초 앞부터 짙어진다. */
const FRESH = 0.12, CLOSING = 0.36, FULL = 0.85, LATE = 0.55, SOON = 40 * CRAZY_TPS;

/** 판 바깥의 공기가 얼마나 찼는지(0~1). 조여 올 때(점수전이면 끝날 때)가 가까울수록, 조여 올수록 짙고, 끝난 판은 끝난 때 그대로다. */
export function crazyPressure(match: CrazyMatch): number {
  if (match.over) return crazyPressure({ ...match, tick: match.over.at, over: null });
  const first = ringTick(match, 0), last = ringTick(match, lastRing(match)), { tick } = match, part = (from: number, to: number) => Math.min(1, Math.max(0, (tick - from) / Math.max(1, to - from)));
  const end = goalTick(match), soon = match.closing ? 1 : part(first - SOON, first), level = end < Infinity ? FRESH + (LATE - FRESH) * part(end - SOON, end) : FRESH + (CLOSING - FRESH) * soon + (FULL - CLOSING) * (tick > first ? part(first, last) : 0);
  return Math.round(level * 50) / 50;
}
