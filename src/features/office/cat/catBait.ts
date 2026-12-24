/**
 * 낚싯대 — 휘두른 것 하나(기준점 swing)에서 줄 끝이 언제 어디로 가고, 까만 고양이가 무엇을 하고, 누가 잡는지를 짓는다. 시계도 난수도 없다: 소식의 값만으로
 * 모든 PC 가 같은 답을 낸다. 낚싯대의 그림과 줄이 출렁이는 모양만 화면마다의 꾸밈이다(render/CatRod.ts).
 *
 * 까만 고양이는 알아채고 → 멀면 달려오고 → 엉덩이를 씰룩이다 → 뛰어든다. 잡으면 배를 보인 채 한참 붙들고, 놓치면 미끄러진 뒤 모르는 척 털을 고른다.
 * 이어서 여러 번 휘두르면 딴청을 부리기도 한다. 아기 고양이가 하는 짓은 kittenDay.ts 의 tease 다. 때와 거리는 시안(docs/superpowers/mockups/
 * 2026-12-24-office-kitten/rod.js)의 숫자다.
 */
import type { CatAnchor } from './catAnchor.ts';
import { catClamp, catDice, catFar, catLerp } from './catDice.ts';
import type { CatDice } from './catDice.ts';
import { catAlong, catDirOf } from './catLand.ts';
import type { CatDir, CatLand, CatPoint } from './catLand.ts';
import { CAT_ROD } from './catOften.ts';
import { catLine } from './catPlan.ts';
import type { CatPlace, CatRoute } from './catPlan.ts';

/** 줄 끝의 움직임 하나: at 부터 ms 동안 to 까지 hop 만큼 솟으며 간다. 그 뒤로는 거기서 살랑거린다. */
export interface CatLure { at: number; ms: number; to: CatPlace; hop: number }

export interface CatBait {
  /** 휘두른 사람과 끝에 단 것(OFFICE_CAT_TIPS 의 번호). */
  u: string; tip: number;
  moves: readonly CatLure[];
  /** 까만 고양이가 뛰어드는 때들. */
  leaps: readonly number[];
  /** 끝을 붙든 고양이(0 까만 고양이 · 1 아기 고양이)와 그동안. */
  held: { who: 0 | 1; from: number; until: number } | null;
  /** 다시 휘두르면 고양이가 새로 덤비는 때. 그 전에 휘두르는 것은 낚싯대만 까딱인다. */
  free: number;
  end: number;
}

const between = (dice: CatDice, low: number, high: number): number => catLerp(low, high, dice());
const cent = (value: number): number => Math.round(value * 100) / 100;

/** 휘두른 끝이 떨어지는 모양: 낚싯대를 뒤로 젖혔다가 던진다. */
export const catCast = (t: number, to: CatPoint): CatLure => ({ at: t + 130, ms: 340, to: { x: to.x, z: to.z, y: 0 }, hop: 1.1 });

/** 달아나는 끝이 가는 데: 처음 떨어진 자리 둘레에서, 지금 있는 데와는 떨어진 곳. */
const ASIDE: ReadonlyArray<readonly [number, number]> = [[0.8, 0.12], [-0.8, 0.12], [0.55, -0.5], [-0.55, -0.5], [0.5, 0.55], [-0.5, 0.55], [0, 0]];
function away(land: CatLand, home: CatPoint, from: CatPoint, dice: CatDice): CatPoint {
  const first = Math.floor(dice() * 6);
  for (let i = 0; i < ASIDE.length; i++) {
    const [dx, dz] = i < 6 ? ASIDE[(first + i) % 6] : ASIDE[6], at = { x: cent(home.x + dx), z: cent(home.z + dz) };
    if (catFar(at.x, at.z, from.x, from.z) > 0.45 && land.clear(at.x, at.z) && land.straight(home, at)) return at;
  }
  return home;
}

/** 휘두른 끝(to)을 쫓는 까만 고양이의 줄들을 route 에 붙이고, 줄 끝의 움직임을 돌려준다. */
export function catBaited(route: CatRoute, a: CatAnchor, to: CatPoint): CatBait {
  const dice = catDice(a.r ^ 0x51f7), tip = a.g ?? 0, count = a.i ?? 0, { land } = route, moves: CatLure[] = [catCast(a.t, to)], leaps: number[] = [];
  let lure = to, held: CatBait['held'] = null, free = 0;
  const face = (): CatDir => catDirOf(lure.x - route.x, lure.z - route.z, route.dir), done = (): CatBait => ({ u: a.u, tip, moves, leaps, held, free: free || route.t, end: route.t });

  route.act(route.y > 0 || route.spot ? 'gaze' : 'stand', count ? 160 : 430, { dir: face(), ...(count ? {} : { emotes: [['bang', 30]] }) });
  if (count >= CAT_ROD.bored && dice() < 0.34) {
    // 싫증이 났다: 코앞에서 살랑거려도 딴 데를 본다.
    const side = dice() < 0.5 ? -1.4 : 1.4;
    free = route.t + 1_200;
    route.act('gaze', 2_600, { way: 'proud', opts: { up: 0.02, side }, emotes: [['dots', 500]] }).act('groom', 3_200, { dir: side > 0 ? 1 : 7 });
    return done();
  }

  // 멀면 앞까지 달려온다.
  route.down();
  if (catFar(route.x, route.z, to.x, to.z) > 1.9 || !land.straight(route, to)) {
    const path = land.path({ x: route.x, z: route.z }, land.clear(to.x, to.z) ? to : land.near(to.x, to.z, 1.5) ?? to);
    if (path && path.far > 1.7) { const { x, z } = catAlong(path, path.far - between(dice, 1.1, 1.5)); route.floor({ x, z }, 'run'); }
  }

  for (let round = 0; round < 3; round++) {
    const far = Math.max(0.01, catFar(route.x, route.z, lure.x, lure.z)), ux = (lure.x - route.x) / far, uz = (lure.z - route.z) / far, dir = face(), side: CatDir = ux >= 0 ? 2 : 6;
    if (far < 0.95 && round < 2 && dice() < 0.4) {
      // 코앞이면 앞발로 톡 친다: 끝이 튕겨 나간다.
      const next = away(land, to, lure, dice);
      route.act('gaze', between(dice, 260, 520), { dir, watch: 'bait' });
      moves.push({ at: route.t + 380, ms: 320, to: { ...next, y: 0 }, hop: 0.55 });
      route.act('swat', 760, { dir });
      lure = next;
      continue;
    }
    route.act('wiggle', count ? between(dice, 300, 620) : between(dice, 520, 1_150), { dir });
    const air = dice() < CAT_ROD.air[tip], go = catClamp(far - (air ? 0.3 : 0.24), 0.12, 2.5), there = { x: cent(route.x + ux * go), z: cent(route.z + uz * go) }, at = land.clear(there.x, there.z) ? there : land.near(there.x, there.z, 0.9) ?? { x: route.x, z: route.z };
    const long = 420 + go * 50, from = route.t, caught = dice() < CAT_ROD.grab[tip] + Math.min(0.2, count * 0.04) + round * 0.15;
    leaps.push(from);
    if (air) moves.push({ at: from - 60, ms: long * 0.5, to: { x: at.x + ux * 0.3, z: at.z + uz * 0.3, y: 1.02 }, hop: 0 });
    route.leap({ ...at, y: 0 }, long, air ? between(dice, 0.78, 1.02) : between(dice, 0.34, 0.5), 'leap', { dir });
    if (caught) {
      const grab = from + long * (air ? 0.5 : 0.62);
      free ||= grab + 1_000;
      route.act('belly', 1_150, { dir: side, opts: { awake: 1 }, emotes: [['heart', 450], ['heart', 900]], ...(tip === 0 ? { say: '딸깍' } : {}) }).act('belly', 1_750, { dir: side, opts: { awake: 1 }, beat: [1.15, 1] });
      held = { who: 0, from: grab, until: route.t };
      moves.push({ at: route.t, ms: 420, to: { ...away(land, to, route, dice), y: 0 }, hop: 0.8 });
      break;
    }
    // 놓쳤다: 끝은 달아나고 고양이는 미끄러진다.
    const next = away(land, to, lure, dice), slip = { x: cent(route.x + ux * 0.38), z: cent(route.z + uz * 0.38) }, fled = from + long * 0.55;
    moves.push({ at: fled, ms: 300, to: { ...next, y: 0 }, hop: 0.45 });
    lure = next;
    free ||= route.t + 300;
    if (land.clear(slip.x, slip.z) && land.straight(route, slip)) route.along(catLine(route, slip), 'skid', 360); else route.act('skid', 360, { dir });
    if (dice() < CAT_ROD.kid) {
      // 달아나던 끝이 아기 고양이의 품에 들어갔다. 그는 어이가 없다.
      held = { who: 1, from: fled + 300, until: fled + 3_300 };
      route.act('gaze', 3_000, { dir: 0, emotes: [['dots', 500]] });
      break;
    }
    if (dice() < 0.68) {
      route.act('groom', between(dice, 1_500, 2_200), { dir: ux >= 0 ? 1 : 7, emotes: [['dots', 100]] });
      if (round > 0 || dice() < 0.5) break;
    } else route.act('gaze', between(dice, 500, 900), { dir: face(), watch: 'bait' });
  }
  return done();
}
