/**
 * 아기 고양이의 하루 — 까만 고양이의 지금 계획에서 저절로 나온다. 시계 · Math.random · 삼각함수를 쓰지 않으므로(catDay.ts 와 같은 약속) 모든 PC 가 같은
 * 까만 고양이를 보고 있으면 아기 고양이도 같고, 따로 알릴 것이 없다.
 *
 * 까만 고양이가 머무는 데(CatStay)마다 조금 늦게 뒤뚱뒤뚱 따라가 곁에 앉는다. 자꾸 딴 데로 새고, 제자리에서 돌다 쓰러지고, 그가 깊이 잠들면 등에 올라가
 * 잔다. 계획의 끝은 늘 다음 칸의 자리(kittenHome)라 어느 칸이든 앞을 되짚지 않고 짓는다. 셈을 고치면 catOften.ts 의 KITTEN_RULES 를 하나 올린다.
 *
 * 몸짓은 까만 고양이의 것(CatMove)을 빌려 적는다: 앉아 갸웃거리기 gaze · 비비기 gaze 에 way 'rub' · 제자리에서 돌기 chase · 쓰러지기 belly ·
 * 자기 curl · 뛰기 leap. 화면이 아기 고양이의 몸짓으로 옮긴다(render/kittenManner.ts).
 */
import type { CatBait } from './catBait.ts';
import { catToday } from './catCrate.ts';
import { catDayOf, catHome, catSlotOf } from './catDay.ts';
import type { CatWorld } from './catDay.ts';
import { catDice, catDraw, catFar, catSeed } from './catDice.ts';
import type { CatDice } from './catDice.ts';
import { catDirOf } from './catLand.ts';
import type { CatDir, CatLand, CatPath, CatPoint, CatSpot, CatTower } from './catLand.ts';
import { KITTEN_GAIT, KITTEN_NEST, KITTEN_ODDS, KITTEN_RULES } from './catOften.ts';
import { CatRoute, catAsleep, catLine, catStepAt } from './catPlan.ts';
import type { CatPlace, CatPlan, CatStep } from './catPlan.ts';

/** 까만 고양이가 한 군데에 머문 동안. */
export interface CatStay extends CatPlace { t0: number; t1: number; spot: CatSpot | null; steps: CatStep[] }

/** 이보다 짧게(ms) 머문 데에는 따라가지 않는다 · 그 사이가 이보다 짧으면 같은 데에 있던 것이다 · 한 번 돌고 나면 이만큼(ms)은 다시 돌지 않는다 · 매달린 공도 이만큼은 다시 치지 않는다 · 뒤따라 나서기까지(ms). */
const SHORT = 3_000, BLINK = 8_000, GIDDY = 45_000, BORED = 110_000, LAG = [600, 2_500] as const;
/** 까만 고양이가 이만큼(ms) 넘게 돌아다니면(우다다) 따라다니지 않고 있던 데서 구경한다. */
const ZOOM = 9_000;
/** 화면에서 얼굴이 보이는 쪽들. */
const FACES: readonly CatDir[] = [0, 1, 7, 0, 1, 7, 2, 6];

/** 계획에서 그가 머문 데들을 뽑는다. 제자리에서 도는 걸음은 머문 것이다. */
export function catStays(plan: CatPlan): CatStay[] {
  const all: CatStay[] = [];
  let open: CatStay | null = null;
  for (const step of plan.steps) {
    const end = step.to ?? (step.path ? { ...step.path.points[step.path.points.length - 1], y: step.y } : step);
    if (catFar(step.x, step.z, end.x, end.z) > 0.5 || Math.abs(step.y - end.y) > 0.2) { open = null; continue; }
    if (open && catFar(open.x, open.z, step.x, step.z) < 0.5 && Math.abs(open.y - step.y) < 0.2) { open.t1 = step.t1; open.steps.push(step); continue; }
    open = { t0: step.t0, t1: step.t1, x: step.x, z: step.z, y: step.y, spot: step.spot ?? null, steps: [step] };
    all.push(open);
  }
  const out: CatStay[] = [];
  for (const stay of all) {
    if (stay.t1 - stay.t0 < SHORT) continue;
    const last = out[out.length - 1];
    if (last && stay.t0 - last.t1 < BLINK && catFar(last.x, last.z, stay.x, stay.z) < 0.5 && Math.abs(last.y - stay.y) < 0.2) { last.t1 = stay.t1; last.steps.push(...stay.steps); } else out.push(stay);
  }
  return out;
}

/** 그의 곁에서 몸을 둘 만한 데: 보통의 시점에서 가리지 않는 옆과 앞이 먼저다. */
const BESIDE: ReadonlyArray<readonly [number, number]> = [[0.78, 0.14], [-0.78, 0.14], [0.6, 0.5], [-0.6, 0.5], [0.95, -0.25], [-0.95, -0.25], [0.1, 0.8], [1.15, 0.3], [-1.15, 0.3]];
const cent = (value: number): number => Math.round(value * 100) / 100;
/** 그가 찾아간 사람에게서 이만큼(칸)은 떨어져 앉는다: 사람 뒤에 가리지 않는다. */
const ROOM = 0.62;
/** 사람에게 온 뒤 이만큼(ms)은 딴 데로 새지 않는다. */
const COMPANY = 15_000;
/** 그 자리 곁의 바닥. 높은 데 있으면 그가 뛰어오른 바닥의 곁이다. r 은 어느 쪽 옆일지, who 는 비킬 사람. */
export function kittenSeat(land: CatLand, at: CatPlace, spot: CatSpot | null, r: number, who: CatPoint | null = null): CatPoint {
  const foot = at.y > 0.02 ? spot?.stand ?? land.near(at.x, at.z, 3) ?? at : at, flip = catDraw(r, 'seat') < 0.5 ? 1 : -1, space = land.space(foot.x, foot.z);
  for (const [dx, dz] of BESIDE) {
    const to = { x: cent(foot.x + dx * flip), z: cent(foot.z + dz) };
    if ((!who || catFar(to.x, to.z, who.x, who.z) > ROOM) && land.clear(to.x, to.z) && land.ground(Math.floor(to.x), Math.floor(to.z)) && land.space(to.x, to.z) === space && land.straight(foot, to)) return to;
  }
  return { x: foot.x, z: foot.z };
}

/** 칸 k 를 시작하는 아기 고양이의 자리: 까만 고양이의 자리 곁이다. 자리가 하나도 없는 배치면 null. */
export function kittenHome(world: CatWorld, n: number, k: number): CatPoint | null {
  const spot = catHome(world, n, k);
  return spot && kittenSeat(catToday(world.land, n), spot, spot, catSeed(KITTEN_RULES, 'home', n, k));
}

// ─── 하는 짓 ───

interface Kid { route: CatRoute; dice: CatDice; land: CatLand; /** 까만 고양이가 찾아간 사람의 자리. */ who: CatPoint | null; /** 마지막으로 돈 때 · 매달린 공을 친 때. */ spun: number; batted: number }
/** 그가 머무는 데의 곁. */
const seatBy = ({ land, who }: Kid, stay: CatStay): CatPoint => kittenSeat(land, stay, stay.spot, stay.t0, who);

const flip = (dice: CatDice): 1 | -1 => (dice() < 0.5 ? 1 : -1);
const between = (dice: CatDice, low: number, high: number): number => low + dice() * (high - low);
const toward = (route: CatRoute, at: CatPoint, fallback: CatDir = 0): CatDir => catDirOf(at.x - route.x, at.z - route.z, fallback);
/** 거기까지 가는 길. 땅의 길찾기는 칸에서 칸으로만 가므로 한 칸 안에서 옮길 때는 곧장 간다. */
function kittenWay(land: CatLand, from: CatPoint, to: CatPoint): CatPath | null {
  const at = { x: from.x, z: from.z };
  return Math.floor(at.x) === Math.floor(to.x) && Math.floor(at.z) === Math.floor(to.z) && land.straight(at, to) ? catLine(at, to) : land.path(at, to);
}
/** 거기까지 걷는 시간(ms). 길이 없으면 Infinity. */
export function kittenCost(land: CatLand, from: CatPoint, to: CatPoint, fast = false): number {
  const path = kittenWay(land, from, to);
  return path ? path.far / KITTEN_GAIT[fast ? 'run' : 'walk'] * 1000 : Infinity;
}
/** 뒤뚱뒤뚱(fast 면 허둥지둥) 그 자리까지 간다. 길이 없으면 false. */
export function kittenTotter(route: CatRoute, to: CatPoint, fast = false): boolean {
  const path = kittenWay(route.land, route, to);
  if (!path) return false;
  route.spot = null;
  if (path.far > 0.03) route.along(path, fast ? 'run' : 'walk', path.far / KITTEN_GAIT[fast ? 'run' : 'walk'] * 1000);
  return true;
}
/** 픽 쓰러져 ms 동안 있다가 일어난다. */
export function kittenFlop(route: CatRoute, ms: number, side: 1 | -1, emotes?: CatStep['emotes']): void {
  route.act('belly', ms, { opts: { awake: 1 }, kid: { side, hold: (ms - 320) / 1000 }, ...(emotes ? { emotes } : {}) });
}
/** 제자리에서 돌다가 어지러워 쓰러진다. */
export function kittenSpin(route: CatRoute, dice: CatDice, most = 2_200): void {
  route.act('chase', between(dice, 1_000, most), { dir: 0 });
  kittenFlop(route, between(dice, 2_400, 4_600), flip(dice), [['dots', 700]]);
}

/** 돈 지 얼마 되지 않았으면 false. */
function whirl(kid: Kid, most?: number): boolean {
  if (kid.route.t - kid.spun < GIDDY) return false;
  kid.spun = kid.route.t;
  kittenSpin(kid.route, kid.dice, most);
  return true;
}

/** 곁에서 하는 자잘한 짓 하나. */
function fiddle(kid: Kid, left: number, stay: CatStay | null): void {
  const { route, dice } = kid, u = dice(), here = stay && route.t < stay.t1 ? stay : null, spin = KITTEN_ODDS.spin, rub = spin + KITTEN_ODDS.rub;
  if (u < spin && left > 7_000 && whirl(kid)) return;
  if (u < rub && here && here.y < 0.02 && left > 7_500 && catFar(route.x, route.z, here.x, here.z) < 1.3) {
    // 그에게 다가가 얼굴을 비빈다. 그는 모르는 척한다.
    const back = { x: route.x, z: route.z }, far = catFar(back.x, back.z, here.x, here.z), k = Math.max(0, (far - 0.5) / far), to = { x: cent(back.x + (here.x - back.x) * k), z: cent(back.z + (here.z - back.z) * k) };
    if (route.land.clear(to.x, to.z) && kittenTotter(route, to)) { route.act('gaze', 2_400, { dir: toward(route, here), way: 'rub', emotes: [['heart', 500]] }); kittenTotter(route, back); return; }
  }
  if (u < rub + KITTEN_ODDS.flop && left > 4_000) { kittenFlop(route, Math.min(left, between(dice, 3_000, 6_000)), flip(dice)); return; }
  if (u < rub + KITTEN_ODDS.flop + KITTEN_ODDS.hop && left > 2_600) { route.leap({ x: route.x, z: route.z, y: 0 }, 380, 0.26, 'leap', { dir: FACES[Math.floor(dice() * FACES.length)] }).act('gaze', Math.min(left - 380, between(dice, 1_600, 3_000))); return; }
  route.act('gaze', Math.min(left, between(dice, 4_500, 12_000)), { dir: here && dice() < 0.3 ? toward(route, here) : FACES[Math.floor(dice() * FACES.length)] });
}

/** 매달린 공을 세 번 치고, 돌아온 공에 맞아 쓰러진다. 그러고는 가끔 구멍에 들어가 내다본다. */
function towerPlay(kid: Kid, tower: CatTower, left: number): boolean {
  const { route, dice } = kid;
  if (route.t - kid.batted < BORED || kittenCost(route.land, route, tower.bat) + 9_000 > left || !kittenTotter(route, tower.bat)) return false;
  kid.batted = route.t;
  const dir = toward(route, tower.ball), at = { x: route.x, z: route.z, y: 0 };
  route.act('gaze', 420, { dir });
  for (let i = 0; i < 3; i++) route.leap(at, 550, 0.3, 'leap', { dir, kid: { bat: [300] } }).act('gaze', i < 2 ? 150 : 200, { dir });
  kittenFlop(route, 1_950, flip(dice), [['dots', 550]]);
  const rest = left - 9_000 - kittenCost(route.land, route, tower.door) * 2;
  if (rest > 6_000 && dice() < 0.6 && kittenTotter(route, tower.door)) {
    const out = { x: route.x, z: route.z, y: 0 };
    route.leap(tower.den, 300, 0.2, 'leap', { kid: { den: true } }).act('gaze', Math.min(rest, between(dice, 5_000, 16_000)), { dir: tower.dir, kid: { den: true } }).leap(out, 300, 0.2, 'leap', { dir: tower.dir, kid: { den: true } });
  }
  return true;
}

/** 딴 데로 샌다: 보러 갔다가 무엇을 보러 왔는지 잊고 허둥지둥 돌아온다. */
function stray(kid: Kid, left: number, stay: CatStay | null): boolean {
  const { route, dice, land } = kid, space = land.space(route.x, route.z), u = dice(), pick = dice(), what = dice(), fast = dice() < 0.5;
  const tower = u < 0.35 ? land.towers.find((one) => catFar(one.bat.x, one.bat.z, route.x, route.z) < 7) : undefined;
  if (tower && towerPlay(kid, tower, left - 9_000)) { if (stay) kittenTotter(route, seatBy(kid, stay), fast); return true; }
  const list = land.spots.filter((spot) => { const far = catFar(spot.x, spot.z, route.x, route.z); return spot.y === 0 && spot.space === space && far > 1.8 && far < 6.5; }), to = list[Math.floor(pick * list.length)];
  if (!to || kittenCost(land, route, to) * 2 + 7_000 > left || !kittenTotter(route, to)) return false;
  if (what < 0.45 && whirl(kid, 1_800)) { /* 무엇을 보러 왔는지 벌써 잊었다 */ } else if (what < 0.8) route.act('gaze', between(dice, 2_600, 5_200), { dir: to.kind === 'tank' || to.kind === 'window' || to.kind === 'rail' ? to.dir : 4, kid: { tilt: 0.3 * flip(dice) } });
  else route.leap({ x: route.x, z: route.z, y: 0 }, 380, 0.3, 'leap', { dir: 0 });
  route.act('gaze', 1_500, { dir: 0, emotes: [['ask', 200]] });
  if (stay) kittenTotter(route, seatBy(kid, stay), fast);
  return true;
}

/** 등에 올라가 잘 수 있는 자리인가: 상자 안 · 러닝머신 · 높은 데 · 도넛 방석(자리가 없다)이 아니다. */
const nests = (now: CatStep): boolean => now.y <= KITTEN_NEST.high && now.spot?.bed !== 'donut' && !['box', 'belt', 'keys', 'chair'].includes(now.spot?.kind ?? '');

/** 갸웃거리다 그의 등에 뛰어올라, 한 바퀴 돌고, 누워 눈을 감는다. 그가 뒤척이면 굴러떨어진다. */
function nest({ route, dice, land }: Kid, now: CatStep, until: number): void {
  const foot = now.y > 0.02 ? now.spot?.stand ?? null : null;
  if (catFar(route.x, route.z, now.x, now.z) > 1.25) kittenTotter(route, foot ?? kittenSeat(land, now, null, now.t0));
  const back = { x: route.x, z: route.z, y: 0 }, spot = now.spot ? { spot: now.spot } : {};
  route.act('gaze', 1_100, { dir: toward(route, now), kid: { tilt: 0.36 * flip(dice) } }).leap({ x: now.x, z: now.z, y: now.y }, 500, 0.42, 'leap', { kid: { on: 'climb' }, ...spot });
  route.spot = now.spot ?? null;
  route.act('chase', 1_600, { dir: 0, kid: { on: 'stay' } }).act('curl', Math.max(1_000, Math.min(until - 2_400, now.t1 + 250) - route.t), { dir: 0, kid: { on: 'stay' } });
  route.leap(back, 340, 0.12, 'leap', { kid: { on: 'fall' }, ...spot });
  route.spot = null;
  kittenFlop(route, 1_700, flip(dice), [['dots', 500]]);
}

/** 도넛 방석에는 자리가 없다: 머리만 고리에 얹고 눕는다. */
function headrest({ route, land }: Kid, now: CatStep, until: number): boolean {
  const aside = [[-0.74, 0.23], [0.74, 0.23]].map(([dx, dz]) => ({ x: cent(now.x + dx), z: cent(now.z + dz) })).find((at) => land.clear(at.x, at.z) && land.ground(Math.floor(at.x), Math.floor(at.z)));
  if (!aside || !kittenTotter(route, aside)) return false;
  route.act('gaze', 1_100, { dir: toward(route, now), emotes: [['dots', 100]], kid: { nod: 0.2 } }).act('curl', Math.max(1_000, Math.min(until, now.t1 + 900) - route.t), { dir: 0, kid: { lean: { x: now.x, z: now.z } } });
  return true;
}

/** 낚싯대를 구경하는 자리: 끝이 떨어진 데의 옆과 앞. */
const WATCH: ReadonlyArray<readonly [number, number]> = [[1.05, 0.35], [-1.05, 0.35], [0.75, 0.8], [-0.75, 0.8], [1.25, -0.2], [-1.25, -0.2]];
/** 낚싯대: 허둥지둥 와서 구경하다가, 그가 뛰면 덩달아 제자리에서 돌다 쓰러진다. 달아나던 끝이 품에 들어오면 얼결에 끌어안는다. */
function tease({ route, dice, land }: Kid, { moves: [{ to }], leaps, held }: CatBait): void {
  const way = flip(dice), seat = WATCH.map(([dx, dz]) => ({ x: cent(to.x + dx * way), z: cent(to.z + dz) })).find((at) => land.clear(at.x, at.z) && land.ground(Math.floor(at.x), Math.floor(at.z)) && land.straight(to, at)), hugs = held?.who === 1 ? held : null;
  if (seat && kittenCost(land, route, seat, true) < 7_000) kittenTotter(route, seat, true);
  for (const leap of leaps) {
    if (route.t > leap + 300) continue;
    if (leap > route.t) route.act('gaze', leap - route.t, { dir: toward(route, to) });
    // 곧 품에 들어올 것이 있으면 돌지 않고 지켜본다(돌고 쓰러졌다 일어나는 데 6초쯤 든다).
    if (hugs && hugs.from < leap + 7_000) break;
    kittenSpin(route, dice, 1_400);
  }
  if (!hugs || route.t > hugs.from + 300) return;
  if (hugs.from > route.t) route.act('gaze', hugs.from - route.t, { dir: 0, kid: { nod: -0.2 } });
  route.act('gaze', hugs.until - route.t, { dir: 0, way: 'rub', emotes: [['bang', 0], ['heart', 700], ['heart', 1_150]] });
  kittenFlop(route, 1_300, flip(dice));
}

/** 그가 책상에서 무엇을 떨어뜨리는 때(그 뒤 0.5초쯤에 바닥에 닿는다). most(ms) 안에 없으면 null. */
function dropAt(stay: CatStay, from: number, most: number): number | null {
  for (const { tap, t0 } of stay.steps) for (const beat of tap && !tap.stare && tap.desk ? tap.beats : []) if (t0 + beat > from + 300 && t0 + beat < from + most) return t0 + beat;
  return null;
}

/** 그의 곁에서 until 까지 지낸다. stay 가 없으면(그가 돌아다니는 중) 있던 데서 논다. */
function live(kid: Kid, stay: CatStay | null, until: number): void {
  const { route, dice, land } = kid, tower = stay?.spot?.bed === 'tower' ? land.towers.find((one) => one.id === stay.spot?.prop) : undefined, came = kid.who ? route.t + COMPANY : route.t;
  let rests = 0;
  for (let guard = 0; guard < 120; guard++) {
    const left = until - route.t;
    if (left < 1_400) break;
    const now = stay && route.t < stay.t1 ? catStepAt({ t0: stay.t0, t1: stay.t1, steps: stay.steps }, route.t) : null;
    if (stay && now) {
      const deep = now.move === 'curl' && now.t1 - route.t > KITTEN_NEST.least && left > KITTEN_NEST.least;
      if (deep && nests(now)) { nest(kid, now, until); continue; }
      if (deep && now.spot?.bed === 'donut' && rests++ < 3 && headrest(kid, now, until)) continue;
      const drop = dropAt(stay, route.t, 9_000);
      if (drop !== null && drop + 3_200 < until && dice() < KITTEN_ODDS.startle) {
        // 떨어지는 것을 올려다보다가, 바닥에 닿는 소리에 놀라 넘어진다.
        route.act('gaze', drop + 480 - route.t, { dir: toward(route, stay), kid: { nod: -0.34 } });
        kittenFlop(route, 1_900, flip(dice), [['bang', 0]]);
        continue;
      }
      if (tower && dice() < 0.55 && towerPlay(kid, tower, left - 3_000)) { kittenTotter(route, seatBy(kid, stay)); continue; }
      if (stay.spot?.kind === 'tank' && dice() < 0.6) { route.act('gaze', Math.min(left, between(dice, 6_000, 14_000)), { dir: stay.spot.dir, watch: 'tank' }); continue; }
      // 그가 자고 있으면 곁에서 잔다. 몸을 말면 곧 깨어 올라간다.
      if (catAsleep(now) && left > 16_000 && dice() < 0.7) {
        const curl = stay.steps.find((step) => step.move === 'curl' && step.t0 > route.t && nests(step)), ms = Math.min(left, between(dice, 30_000, 90_000), curl ? Math.max(6_000, curl.t0 + 1_800 - route.t) : Infinity);
        route.act('curl', ms, { dir: 0, kid: { side: flip(dice) } });
        if (until - route.t > 2_000) route.act('gaze', 1_500, { dir: 0 });
        continue;
      }
    }
    if (left > 16_000 && dice() < KITTEN_ODDS.stray && route.t >= came && stray(kid, left, stay)) continue;
    fiddle(kid, left, stay);
  }
  if (until > route.t) route.act('gaze', until - route.t);
}

// ─── 계획 ───

/** 어디서부터 이어 짓나: 그 시각과 그 자리. */
export interface KittenFrom extends CatPoint { t: number; dir?: CatDir }

/**
 * 까만 고양이의 계획 big 을 따라가는 아기 고양이의 계획. salt 는 이 계획을 짓게 한 일의 씨앗이다(칸이면 칸의 것, 누가 만졌으면 그 소식의 것).
 * tied 면 큰 계획이 사람에게 붙는 데서 끝난다: 돌아갈 자리 없이 그의 곁에서 끝난다(그 뒤로는 화면이 그의 뒤를 따르게 한다). bait 는 그가 쫓는 낚싯대,
 * who 는 그가 찾아간 사람의 자리다.
 */
export function kittenAlong(world: CatWorld, big: CatPlan, from: KittenFrom, salt: number, tied = false, bait: CatBait | null = null, who: CatPoint | null = null): CatPlan {
  const land = catToday(world.land, catDayOf(from.t)), dice = catDice(catSeed(KITTEN_RULES, 'kid', salt)), route = new CatRoute(land, from.t, { x: from.x, z: from.z, y: 0, dir: from.dir ?? 0 }), kid: Kid = { route, dice, land, who, spun: -Infinity, batted: -Infinity };
  const lure = bait?.moves[0].to;
  if (bait && lure && from.t < bait.end - 1_500 && land.space(lure.x, lure.z) === land.space(from.x, from.z) && catFar(from.x, from.z, lure.x, lure.z) < 9) tease(kid, bait);
  const end = big.t1, home = tied ? null : kittenHome(world, catDayOf(end), catSlotOf(end)), stays = catStays(big).filter((stay) => stay.t1 > route.t + 1_500);
  /** 그 자리에 있다가 끝에 맞춰 돌아가려면 언제 떠나야 하나. */
  const leave = (at: CatPoint) => { const cost = home ? kittenCost(land, at, home) : 0; return end - (Number.isFinite(cost) ? cost : 0) - 500; };
  if (stays.length === 0) live(kid, null, leave(route));
  else if (stays[0].t0 - route.t > 2_500) live(kid, null, stays[0].t0 - 800);
  stays.forEach((stay, i) => {
    const next = stays[i + 1], seat = seatBy(kid, stay), far = catFar(route.x, route.z, seat.x, seat.z), lag = between(dice, LAG[0], LAG[1]);
    // 벌써 떠났을 데는 건너뛰고 그다음으로 간다.
    if (next && route.t + kittenCost(land, route, seat) > stay.t1 - 1_500) return;
    if (far > (i === 0 ? 1.7 : 0.3)) kittenTotter(route, seat, far > 5 || route.t - stay.t0 > 6_000);
    const until = next ? Math.max(stay.t1 + lag, next.t0 - stay.t1 > ZOOM ? next.t0 - 1_500 : 0) : leave(route);
    live(kid, stay, Math.min(until, leave(route)));
  });
  if (home) kittenTotter(route, home, route.t + kittenCost(land, route, home) > end);
  if (route.t < end) route.act('gaze', end - route.t, { dir: 0 });
  return route.plan();
}
