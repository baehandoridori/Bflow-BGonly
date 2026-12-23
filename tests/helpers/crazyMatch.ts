/** 미친놈들 아케이드의 규칙 시험이 같이 쓰는 도구 — 빈 판을 만들고, 사람을 놓고, 몇 틱 돌린다. */
import { createCrazyMatch } from '../../src/features/office/crazy/rules/create.ts';
import { stepCrazy } from '../../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../../src/features/office/crazy/rules/tune.ts';
import { BLOCK, cellOf } from '../../src/features/office/crazy/rules/types.ts';
import type { CrazyBlock, CrazyEvent, CrazyGoal, CrazyInput, CrazyItem, CrazyKit, CrazyMapId, CrazyMatch, CrazyMode } from '../../src/features/office/crazy/rules/types.ts';

export const IDLE: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
export type Presses = Partial<Record<number, Partial<CrazyInput>>>;

export interface ArenaOptions { mode?: CrazyMode; teams?: (0 | 1)[]; kits?: CrazyKit[]; seed?: number; map?: CrazyMapId; goal?: CrazyGoal; pace?: number; temper?: 0 | 1 | 2 }

/** 맵 안의 칸 번호 모두. */
export const inside = ({ w, h }: { w: number; h: number }): number[] => Array.from({ length: w * h }, (_, i) => cellOf(i % w, Math.floor(i / w)));

/** 블록도 아이템도 없는 판. 사람은 서로 멀리 떨어진 시작 자리에 선다. */
export function arena(players = 2, options: ArenaOptions = {}): CrazyMatch {
  const match = createCrazyMatch({
    seed: options.seed ?? 7, mode: options.mode ?? 'solo', map: options.map ?? 'office', tune: { ...CRAZY_TUNE }, goal: options.goal, pace: options.pace, temper: options.temper,
    players: Array.from({ length: players }, (_, i) => ({ team: options.teams?.[i] ?? (i % 2 ? 1 : 0), kit: options.kits?.[i] ?? 'none' })),
  });
  for (const cell of inside(match)) { if (match.blocks[cell] !== BLOCK.boss) match.blocks[cell] = 0; match.items[cell] = 0; }
  // 시작하자마자 응가를 던지지 못하는 것과, 상자가 없으면 아이템이 떨어지는 것은 그것을 보는 시험에서만 켠다.
  match.tune.poopFrom = 0; match.tune.gifts = false;
  return match;
}

export function put(match: CrazyMatch, seat: number, x: number, z: number): void {
  Object.assign(match.players[seat], { x, z });
}

export function block(match: CrazyMatch, x: number, z: number, kind: CrazyBlock): void { match.blocks[cellOf(x, z)] = kind; }
export function item(match: CrazyMatch, x: number, z: number, kind: CrazyItem): void { match.items[cellOf(x, z)] = kind; }
export const blockAt = (match: CrazyMatch, x: number, z: number): number => match.blocks[cellOf(x, z)];
export const itemAt = (match: CrazyMatch, x: number, z: number): number => match.items[cellOf(x, z)];

/** 몇 틱 돌리고 그동안의 일을 모두 모은다. */
export function run(match: CrazyMatch, ticks: number, presses: Presses = {}): CrazyEvent[] {
  const all: CrazyEvent[] = [];
  const inputs = match.players.map((_, seat) => ({ ...IDLE, ...presses[seat] }));
  for (let i = 0; i < ticks; i++) all.push(...stepCrazy(match, inputs));
  return all;
}

/** 키를 한 번 눌렀다 뗀다(두 틱). */
export function tap(match: CrazyMatch, seat: number, key: 'drop' | 'toss' | 'use'): CrazyEvent[] {
  return [...run(match, 1, { [seat]: { [key]: true } }), ...run(match, 1)];
}

export const near = (a: number, b: number, slack = 1e-6): boolean => Math.abs(a - b) <= slack;
