/** 새 판을 만든다. 무작위(누가 어느 모서리인지, 나중의 아이템)는 모두 씨앗 하나에서 나온다. */
import { nextRandom } from '../../../playground/arcade/games/prng.ts';
import { CRAZY_MAPS, CRAZY_SIDES } from './maps.ts';
import { CRAZY_BOSS, CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, ITEM, bossCells } from './types.ts';
import type { CrazyGoal, CrazyKit, CrazyMapId, CrazyMatch, CrazyMode, CrazyPlayer, CrazyTune } from './types.ts';

export interface CrazySetup {
  seed: number;
  mode: CrazyMode;
  map: CrazyMapId;
  tune: CrazyTune;
  /** 없으면 목숨 하나 · 보통 빠르기다. */
  goal?: CrazyGoal;
  pace?: number;
  /** 재우기에서 거대 명훈카와의 성깔. 없으면 보통 맛이다. */
  temper?: 0 | 1 | 2;
  /** 자리 차례대로. 팀전에서만 team 을 본다(재우기는 모두 한 편이다). spot 은 시작 자리의 번호이고, 하나라도 없으면 누가 어디인지를 씨앗이 정한다. */
  players: readonly { team: 0 | 1; kit: CrazyKit; spot?: number }[];
}

/** 0 이상 1 미만의 무작위 하나. 판의 씨앗을 한 칸 옮긴다. */
export function drawCrazy(match: { rng: number }): number {
  const { value, next } = nextRandom(match.rng);
  match.rng = next;
  return value;
}

function shuffled<T>(list: readonly T[], match: { rng: number }): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(drawCrazy(match) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createCrazyMatch(setup: CrazySetup): CrazyMatch {
  const { mode, players, goal = { kind: 'lives', count: 1 }, pace = 1, temper = 1 } = setup, { w, h, blocks, spawns } = CRAZY_MAPS[setup.map];
  const match: CrazyMatch = {
    tick: 0, rng: setup.seed | 0, nextId: 1, mode, goal: { ...goal }, pace, map: setup.map, w, h, tune: { ...setup.tune },
    blocks: [...blocks], items: new Array<number>(CRAZY_CELLS).fill(0),
    balloons: [], jets: [], poops: [], tosses: [], puffs: [], lobs: [], peels: [], treasureAt: 0, closing: null, boss: null, players: [], over: null,
  };
  // 정해 주지 않았으면 쓰는 자리는 앞에서부터이고(둘이면 마주 보는 모서리), 누가 어느 자리인지만 섞는다.
  const free = (side: 0 | 1 | null, count: number) => shuffled(CRAZY_SIDES.flatMap((one, spot) => (side === null || one === side ? [spot] : [])).slice(0, count), match);
  const spots = players.every(({ spot }) => spot !== undefined) ? null : mode === 'team'
    ? ([0, 1] as const).map((side) => free(side, players.filter((p) => p.team === side).length))
    : [free(null, players.length)];
  match.players = players.map((p, seat): CrazyPlayer => {
    const spot = spots ? spots[mode === 'team' ? p.team : 0].pop()! : p.spot!, [x, z] = spawns[spot];
    return {
      seat, team: mode === 'team' ? p.team : mode === 'boss' ? 0 : seat, spot, x, z, face: 2, moving: false, walked: 0,
      state: 'on', lives: goal.kind === 'lives' ? goal.count : 1, safeUntil: 0, caughtAt: 0, caughtBy: -1, popAt: 0, outAt: 0, backAt: 0,
      reach: CRAZY_FIXED.reach, cap: CRAZY_FIXED.cap, slippers: 0, boot: false, glove: false, hand: p.kit === 'poop' ? [ITEM.poop, ITEM.poop] : [],
      hush: 0, colaUntil: 0, sandeUntil: 0, curse: 0, curseFrom: 0, curseUntil: 0, slide: 0, ride: 0, kit: p.kit === 'poop' ? 'none' : p.kit,
      taken: [], want: 0, aim: 0, push: 0, pushDir: 0, flushed: -1, held: { dir: 0, alt: 0, drop: false, toss: false, use: false },
      window: 2, puffAt: 0, tally: { caught: 0, self: 0, saved: 0, fell: 0, score: 0, lulls: 0 },
    };
  });
  if (mode === 'boss') {
    // 판 한가운데에 앉아서 시작한다. 그 자리의 블록은 깔려 없어진다.
    const x = (w - 1) / 2, z = (h - 1) / 2;
    match.boss = { id: match.nextId++, temper, act: 'sit', x, z, fromX: x, fromZ: z, from: 0, until: CRAZY_FIXED.bossFirst, hops: 0, drowsy: 0, full: CRAZY_FIXED.bossFull + CRAZY_BOSS[temper].each * players.length, slam: null };
    for (const cell of bossCells(match.boss)) match.blocks[cell] = BLOCK.boss;
  }
  return match;
}
