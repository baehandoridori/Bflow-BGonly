/**
 * 아기 고양이의 기준점 — 사람이 아기 고양이에게 한 일 하나(번호 1 의 소식)에서 반응을 짓는다. 소식의 값만으로 모든 PC 가 같은 답을 낸다.
 *
 * 반응이 끝나면(busy) 그 자리에서 까만 고양이의 계획을 따라간다(kittenBrain.ts 가 kittenAlong 으로 잇는다). 들려 있거나 머리 위에 있는 동안(tie)의
 * 자리는 그 사람에게서 얻는다. 까만 고양이의 계획은 아기 고양이의 일로 바뀌지 않는다.
 */
import { catHoldFor } from './catAnchor.ts';
import type { CatAnchor, CatTie } from './catAnchor.ts';
import { catToday } from './catCrate.ts';
import { catDayOf } from './catDay.ts';
import type { CatWorld } from './catDay.ts';
import { catClamp, catDice, catDraw, catLerp, catSoft } from './catDice.ts';
import { CAT_STEP, catBeside, catDirOf } from './catLand.ts';
import type { CatDir, CatPoint } from './catLand.ts';
import { KITTEN_HELI, KITTEN_ODDS, KITTEN_RIDE } from './catOften.ts';
import { CatRoute, catSeenAt } from './catPlan.ts';
import type { CatEmoteName, CatPlan, CatSeen } from './catPlan.ts';
import { kittenFlop, kittenSpin, kittenTotter } from './kittenDay.ts';

export interface KittenPlay {
  anchor: CatAnchor;
  /** 반응만의 계획. 그 뒤는 까만 고양이를 따라간다. */
  plan: CatPlan;
  tie: CatTie | null;
  busy: number;
  /** 반응이 끝난 자리. */
  end: CatPoint & { dir: CatDir };
}

/** 머리 위에 올려 태운 것인가. */
export const kittenRides = (a: CatAnchor): boolean => a.a === 'lift' && a.m === 1;
/** 헬리콥터: 도는 동안 · 떠오르는 동안 · 떠 있는 동안 · 떨어지는 동안 · 쓰러져 있는 동안(ms). */
export const KITTEN_FLIGHT = { warm: 900, rise: 1_500, stay: 1_900, fall: 430, flop: 2_900 } as const;
/** 함께 누른 사람 수마다의 높이(칸). */
export const kittenHigh = (count: number): number => KITTEN_HELI.high[catClamp(count, 1, KITTEN_HELI.high.length) - 1];

const hearts = (count: number, from = 260): Array<readonly [CatEmoteName, number]> => Array.from({ length: count }, (_, i) => ['heart', from + i * 420] as const);

/** 기준점 하나를 푼다. */
export function kittenPlayOf(world: CatWorld, a: CatAnchor): KittenPlay {
  const land = catToday(world.land, catDayOf(a.t)), who = a.to ? { x: a.to[0], z: a.to[1] } : { x: a.x, z: a.z + 1 }, route = new CatRoute(land, a.t, { x: a.x, z: a.z, y: a.y ?? 0, dir: catDirOf(who.x - a.x, who.z - a.z, 0) });
  const dice = catDice(a.r), side = dice() < 0.5 ? 1 : -1, stage = a.l ?? 1, stay = (a.w ?? 0) * 1000, facing = () => catDirOf(who.x - route.x, who.z - route.z, route.dir);
  let tie: CatTie | null = null;

  switch (a.a) {
    case 'pet':
      // 다섯 번에 한 번은 좋아서 드러눕고, 다섯 번에 한 번은 신나서 돌다가 쓰러진다.
      if (catDraw(a.r, 'pet') < 0.2) { route.act('belly', 3_800, { opts: { awake: 1 }, kid: { side, hold: 3.4 }, emotes: hearts(stage >= 4 ? 4 : 3) }); break; }
      route.act('gaze', 2_600, { dir: 0, way: 'rub', emotes: hearts(stage >= 4 ? 3 : 2) });
      if (catDraw(a.r, 'joy') < 0.2) kittenSpin(route, dice, 1_600);
      break;
    case 'call': {
      route.act('gaze', 620, { dir: 0, emotes: [['ask', 60]], kid: { tilt: 0.4 * side } });
      if (catDraw(a.r, 'lost') < KITTEN_ODDS.lost) {
        // 부른 쪽이 아닌 데로 달려가다가 멈춘다.
        const [dx, dz] = CAT_STEP[(facing() + (side > 0 ? 3 : 5)) % 8], away = land.near(route.x + dx * 2.2, route.z + dz * 2.2, 1.2);
        if (away && land.space(away.x, away.z) === land.space(route.x, route.z) && kittenTotter(route, away, true)) route.act('gaze', 1_000, { dir: 0, emotes: [['ask', 120]], kid: { tilt: -0.4 * side } });
      }
      const at = catBeside(land, who, route, 0.8, a.j ? { x: a.j[0], z: a.j[1] } : null);
      if (at && kittenTotter(route, at, true)) route.act('gaze', 2_400, { dir: 0, emotes: hearts(2), kid: { nod: -0.12 } });
      rest(route, stay);
      break;
    }
    case 'lift': tie = { kind: 'lift', u: a.u, from: a.t, until: a.t + (kittenRides(a) ? KITTEN_RIDE.most : catHoldFor(a.l)) }; break;
    case 'sit':
      // 품이나 머리 위에서 내려온다. 버둥거리다 뛰어내렸으면(m) 엎어진다.
      if (a.m === 1) kittenFlop(route, 1_600, side); else route.act('gaze', 900, { dir: 0 });
      rest(route, stay);
      break;
    case 'heli': {
      const high = kittenHigh(a.i ?? 1), at = { x: route.x, z: route.z }, was = route.y, flying = was > 0.08, spun = flying ? 2.6 : 0;
      if (!flying) route.act('chase', KITTEN_FLIGHT.warm, { dir: 0, kid: { whirl: 0 } });
      const warm = spun + (flying ? 0 : KITTEN_FLIGHT.warm / 1000), rise = flying ? KITTEN_FLIGHT.rise * 0.6 : KITTEN_FLIGHT.rise, top = Math.max(high, was);
      route.leap({ ...at, y: top }, rise, 0, 'chase', { dir: 0, kid: { whirl: warm, ease: 'soft' } }).act('chase', (a.i ?? 1) > 1 ? KITTEN_FLIGHT.stay : 500, { dir: 0, kid: { whirl: warm + rise / 1000 } });
      route.leap({ ...at, y: 0 }, KITTEN_FLIGHT.fall * Math.sqrt(Math.max(0.3, top / 1.5)), 0, 'dangle', { dir: 0, kid: { ease: 'drop' } }).act('belly', KITTEN_FLIGHT.flop, { dir: 0, opts: { awake: 1 }, kid: { side, hold: (KITTEN_FLIGHT.flop - 320) / 1000 }, emotes: [['dots', 500]] });
      break;
    }
  }
  if (tie) return { anchor: a, plan: route.act('dangle', 1).plan(), tie, busy: tie.until, end: { x: a.x, z: a.z, dir: 0 } };
  const plan = route.plan();
  return { anchor: a, plan, tie, busy: route.t, end: { x: route.x, z: route.z, dir: route.dir } };

  /** 곁에서 조금 더 있는다. */
  function rest(on: CatRoute, ms: number): void {
    const end = on.t + ms;
    while (end - on.t > 1_400) { const left = end - on.t; if (dice() < 0.2 && left > 7_000) kittenSpin(on, dice); else on.act('gaze', Math.min(left, 4_000 + dice() * 6_000), { dir: ([0, 1, 7, 0] as const)[Math.floor(dice() * 4)] }); }
  }
}
/** 어느 순간의 아기 고양이. 헬리콥터는 스르르 떠올라 뚝 떨어진다. */
export function kittenSeenAt(plan: CatPlan, t: number): CatSeen {
  const seen = catSeenAt(plan, t), { step } = seen, ease = step.kid?.ease;
  if (!ease || !step.to) return seen;
  const k = catClamp((t - step.t0) / (step.t1 - step.t0), 0, 1), y = catLerp(step.y, step.to.y, ease === 'soft' ? catSoft(k) : k * k);
  return { ...seen, y, ground: 0 };
}
/** 떠 있거나 돌고 있는 중인가: 이때 다른 사람이 누르면 더 높이 오른다. */
export const kittenFlies = ({ anchor, busy }: KittenPlay, t: number): boolean => anchor.a === 'heli' && t < busy - KITTEN_FLIGHT.flop - KITTEN_FLIGHT.fall;
