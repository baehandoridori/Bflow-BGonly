/**
 * 엉뚱한 버릇 — 시간표에 드는 것: 상자 · 햇볕 따라가기 · 러닝머신 · 키보드에 눕기 · 냉장고 앞의 배고픈 야옹. 저마다 그 자리에 있는 고양이가 할 일 한
 * 토막을 계획에 붙인다. 언제 어디로 가는지는 catDay.ts 가 정한다. 여기도 시계 · Math.random · 삼각함수가 없다(어느 PC 에서나 같은 답).
 */
import { officeSameRoom } from '../domain/officeGrid.ts';
import { catClamp, catDice, catFar } from './catDice.ts';
import type { CatDice } from './catDice.ts';
import { CAT_STEP } from './catLand.ts';
import type { CatDir, CatLand, CatPoint, CatSpot } from './catLand.ts';
import { CAT_WALK, CatRoute, catLine } from './catPlan.ts';
import type { CatSunPlace } from './catSun.ts';

/** 이 칸에 아직 할 수 있는 큰 짓: 상자째 걷기 · 러닝머신을 타는 횟수. */
export interface CatTricks { creep: boolean; rides: number }

const pickOf = <T>(dice: CatDice, list: ReadonlyArray<readonly [T, number]>): T => {
  let u = dice() * list.reduce((sum, [, much]) => sum + much, 0);
  for (const [value, much] of list) { if (u < much) return value; u -= much; }
  return list[list.length - 1][0];
};
const between = (dice: CatDice, low: number, high: number): number => low + dice() * (high - low);

// ─── 상자 ───

/** 상자째 걷는 빠르기(초당 칸): 나갈 때 · 돌아올 때. */
const CREEP = { out: 0.42, home: 0.55 } as const;
/** 상자째 걷기에 드는 시간(ms)의 어림(가는 길이 long 칸일 때). */
const creepLong = (long: number): number => long / CREEP.out * 1000 + long / CREEP.home * 1000 + 22_000;

/** 상자째 그 자리까지 살금살금 간다. */
function creepTo(route: CatRoute, box: CatSpot, to: CatPoint, speed: number): void {
  const path = catLine(route, to);
  route.along(path, 'gaze', path.far / speed * 1000, { tuck: 'eyes', spot: route.spot ?? box, opts: { up: 0.06 } });
  route.spot = to === box ? box : away(route.land, box, to);
}

/** 상자째 걷기: 두리번거리다 살금살금 가고, 멈칫 숨었다가 마저 가고, 한참 숨어 있다 돌아온다. */
function creep(route: CatRoute, dice: CatDice, box: CatSpot, out: CatPoint): void {
  const mid = between(dice, 0.4, 0.62), half = { x: box.x + (out.x - box.x) * mid, z: box.z + (out.z - box.z) * mid };
  route.act('gaze', 2200, { dir: 0, tuck: 'eyes', look: Math.floor(dice() * 0x7fffffff) });
  creepTo(route, box, half, CREEP.out);
  route.act('gaze', between(dice, 1500, 2600), { dir: 0, tuck: 'lid' }).act('gaze', 1700, { dir: 0, tuck: 'eyes', look: Math.floor(dice() * 0x7fffffff) });
  creepTo(route, box, out, CREEP.out);
  route.act('gaze', between(dice, 4000, 8000), { dir: 0, tuck: 'lid' }).act('gaze', 2600, { dir: 0, tuck: 'eyes', look: Math.floor(dice() * 0x7fffffff) });
  creepTo(route, box, box, CREEP.home);
  route.act('gaze', 1300, { dir: 0, tuck: 'lid' });
}

/** 상자 안: 눈만 내놓고 둘러보기, 뚜껑 덮고 숨기, 앉아서 내다보기, 안에서 자기, 그리고 한 칸에 한 번쯤 상자째 걷기. */
export function inBox(route: CatRoute, dice: CatDice, left: number, tricks: CatTricks): void {
  const { spot, land: { crate } } = route;
  if (!spot || !crate) return;
  if (tricks.creep && left > creepLong(Math.abs(crate.out.x - crate.x) + Math.abs(crate.out.z - crate.z)) && dice() < 0.4) { tricks.creep = false; creep(route, dice, spot, crate.out); return; }
  const what = pickOf(dice, [['eyes', 0.5], ['lid', 0.18], ['up', 0.17], ['nap', 0.15]] as const), look = Math.floor(dice() * 0x7fffffff);
  if (what === 'eyes') route.act('gaze', Math.min(left, between(dice, 6000, 15000)), { dir: 0, tuck: 'eyes', look });
  else if (what === 'lid') route.act('gaze', Math.min(left, between(dice, 4000, 10000)), { dir: 0, tuck: 'lid' });
  else if (what === 'nap') route.act('curl', Math.min(left, between(dice, 50000, 140000)), { dir: 1 });
  else { const move = pickOf(dice, [['gaze', 0.5], ['groom', 0.3], ['yawn', 0.2]] as const); route.act(move, Math.min(left, move === 'gaze' ? between(dice, 4000, 9000) : move === 'groom' ? 5200 : 2400), { dir: 0, ...(move === 'gaze' ? { look } : {}) }); }
}

/** 이만큼은 남아야 상자로 돌아온다(ms). */
export const CAT_BOX_BACK = 20_000;

/** 상자가 서 있는 데(제자리 또는 걸어가다 멈춘 데)의 고양이 자리. 상자 안이 아니면 null. */
export function catBoxAt(land: CatLand, x: number, z: number, y: number): CatSpot | null {
  const { crate, by: { box: [box] } } = land;
  if (!crate || !box || Math.abs(y - box.y) > 0.015) return null;
  const { out } = crate, long = catFar(crate.x, crate.z, out.x, out.z), k = catClamp(((x - crate.x) * (out.x - crate.x) + (z - crate.z) * (out.z - crate.z)) / (long * long), 0, 1);
  if (catFar(crate.x + (out.x - crate.x) * k, crate.z + (out.z - crate.z) * k, x, z) > 0.05) return null;
  return k * long < 0.02 ? box : away(land, box, { x, z });
}
/** 상자에서 뛰어내릴 쪽(칸): 앞, 양옆, 뒤. */
const OFF = [[0, 0.9], [0.9, 0], [-0.9, 0], [0, -0.9]] as const;
/** 걸어 나간 상자의 자리: 앞쪽부터, 같은 방에서 벽이나 가구를 넘지 않고 닿는 바닥으로 뛰어내린다. 그런 데가 없으면 상자의 처음 자리 곁이다. */
function away(land: CatLand, box: CatSpot, at: CatPoint): CatSpot {
  const foot = OFF.map(([dx, dz]) => land.near(at.x + dx + 0.01, at.z + dz, 1)).find((to) => to && officeSameRoom(land.grid, at, to) && land.straight(at, to));
  return { ...box, x: at.x, z: at.z, stand: foot ?? box.stand };
}

/** 걸어 나간 데면 상자째 제자리로 돌아온다. */
export function catBoxHome(route: CatRoute): void {
  const { land: { by: { box: [box] } }, spot } = route;
  if (!box || spot?.kind !== 'box' || catFar(spot.x, spot.z, box.x, box.z) < 0.02) return;
  creepTo(route, box, box, CREEP.home);
}

// ─── 햇볕 ───

/** 볕을 따라 옮겨 가는 느긋한 걸음(초당 칸)과, 일어나며 켜는 기지개(ms), 옆 소파로 폴짝 건너가는 시간(ms)과 거리(칸). */
const SHUFFLE = 0.6, WAKE = 3200, OVER = { ms: 460, far: 2.2 } as const;

/** 볕에 눕는다: 잠깐 눈을 뜨고 뒹굴다가 잠든다. */
function bask(route: CatRoute, dice: CatDice, ms: number): void {
  const how = pickOf(dice, [['belly', 0.6], ['loaf', 0.22], ['curl', 0.18]] as const), dir: CatDir = dice() < 0.5 ? 1 : 7, first = Math.min(ms, how === 'curl' ? 2400 : 1400);
  if (how === 'curl') route.act('yawn', first, { dir }); else route.act(how, first, { dir, opts: { awake: 1 } });
  route.act(how, ms - first, { dir });
}

/** 볕에서 한동안: 누워 자다가 볕이 옮겨 가면 일어나 기지개를 켜고, 다음 자리로 어슬렁 걸어가 다시 눕는다. to 는 그다음에 가야 할 자리다(볕의 자리면 거기를 지나치지 않는다). */
export function inSun(route: CatRoute, dice: CatDice, left: number, place: CatSunPlace, to: CatSpot): void {
  const here = route.spot, ids = place.map((spot) => spot.id), n = ids.lastIndexOf(here?.id ?? '') + 1, end = ids.lastIndexOf(to.id), later = end >= 0 && n > end ? undefined : place[n], stay = between(dice, 110_000, 210_000), last = left - stay < 45_000, high = !!here && here.y > 0;
  // 남은 시간이 얼마 없으면 끝까지 잔다. 마지막에 옮겨 가는 것은 거기가 다음에 있을 자리일 때만이다.
  const next = later && (!last || later.id === to.id) && (high ? later.prop === here.prop || catFar(here.x, here.z, later.x, later.z) < OVER.far : route.land.straight(route, later)) ? later : null, path = next && catLine(route, next);
  const over = !!next && high && next.prop !== here.prop, move = path ? WAKE + (over ? OVER.ms : path.far / SHUFFLE * 1000) : WAKE, sleep = (last ? left : stay) - move;
  if (sleep < 5000) { route.act('gaze', left, { opts: { eyes: { style: 'happy', open: 1 }, up: 0.12 } }); return; }
  bask(route, dice, sleep);
  route.act('stretch', WAKE);
  if (!path || !next) return;
  if (over) route.leap(next, OVER.ms, 0.3, 'leap', { spot: next }); else route.along(path, 'walk', move - WAKE, { spot: next });
  route.spot = next; route.dir = next.dir;
}

// ─── 러닝머신 ───

/** 벨트 위의 단계: [몸짓, 시간(ms), 발의 빠르기]. 마지막 하나는 뒤로 실려 나가는 동안이다. */
const PACES = [['walk', 1900, 1], ['walk', 1500, 1.7], ['run', 1200, 0.9], ['run', 1200, 1.4], ['run', 1300, 1.9]] as const, CARRIED = [1050, 1.6] as const;
/** 벨트의 끝까지 실려 가는 거리(칸). */
const BELT = 0.98;
/** 한 번 타는 데 드는 시간(ms)의 어림. */
const RIDE = 26_000;

/** 러닝머신에 올라 뛰다가, 못 따라가고 뒤로 실려 나가 굴러떨어진다. 그러고는 처음부터 내릴 생각이었던 얼굴을 한다. */
function ride(route: CatRoute, dice: CatDice, mill: CatSpot, belt: CatSpot): void {
  const [dx, dz] = CAT_STEP[(belt.dir + 4) % 8], wide = { open: 1, pupil: 1.06 }, side: CatDir = dice() < 0.5 ? 1 : 7;
  if (!route.goto(belt)) return;
  route.act('stand', 420);
  PACES.forEach(([move, ms, beat], i) => route.act(move, ms, { beat: [0, beat], opts: { ...(move === 'walk' ? { reach: CAT_WALK.reach } : {}), ...(i > 2 ? { eyes: wide } : {}) } }));
  route.leap({ x: belt.x + dx * BELT, z: belt.z + dz * BELT, y: belt.y }, CARRIED[0], 0, 'run', { dir: belt.dir, spot: belt, beat: [0, CARRIED[1]], opts: { eyes: wide } });
  route.leap({ x: mill.x, z: mill.z, y: 0 }, 480, 0.36, 'belly', { dir: side, spot: belt, opts: { awake: 1, eyes: wide } });
  // 바닥에 떨어진 뒤에도 벨트의 일이다: 누가 쓰고 있으면 이 줄들까지 통째로 구경이 된다(catYield).
  route.spot = belt;
  route.act('belly', 650, { opts: { awake: 1, eyes: { style: 'dizzy', open: 1 } } }).act('dizzy', 1700, { emotes: [['dots', 500]] });
  route.spot = mill;
  route.act('gaze', 2000, { way: 'proud', opts: { up: 0.02 } }).act('groom', 2600 * (1 + Math.floor(dice() * 2)));
}

/** 러닝머신 뒤에서: 한두 번 타고, 나머지는 곁에서 쳐다보거나 털을 고른다. */
export function atMill(route: CatRoute, dice: CatDice, left: number, tricks: CatTricks): void {
  const { spot: mill, land } = route, belt = land.by.belt.find((spot) => spot.seat === mill?.seat);
  if (mill && belt && tricks.rides > 0 && left > RIDE) {
    route.act('gaze', between(dice, 1800, 5000), { dir: mill.dir, opts: { up: 0.14 } });
    tricks.rides--;
    ride(route, dice, mill, belt);
    return;
  }
  const what = pickOf(dice, [['gaze', 0.45], ['groom', 0.25], ['loaf', 0.2], ['look', 0.1]] as const);
  if (what === 'gaze') route.act('gaze', Math.min(left, between(dice, 5000, 13000)), { dir: mill?.dir, opts: { up: 0.14 } });
  else if (what === 'groom') route.act('groom', Math.min(left, 5200), { dir: 1 });
  else if (what === 'loaf') route.act('loaf', Math.min(left, between(dice, 12000, 30000)), { dir: dice() < 0.5 ? 1 : 7, opts: { awake: 1 } });
  else route.act('gaze', Math.min(left, between(dice, 5000, 9000)), { look: Math.floor(dice() * 0x7fffffff) });
}

// ─── 키보드에 눕기 ───

/** 깔고 누우면 눌리는 글자들과, 눌린 채로 있는 글자. */
const MASH = ['ㅁㄴㅇㄹ', 'ㅁㄴㅇㅎ', 'ㅂㅈㄷㄱ', 'ㅋㅌㅊㅍ', 'ㅓㅏㅣ', 'ㅛㅕㅑ', ';ㅣㅏ', 'ㅔㅐ['] as const, HELD = ['ㅎ', 'ㅎ', 'ㅋ', 'ㅇ', 'ㄹ', 'ㅠ', 'ㅡ', '.', ';'] as const;
/** 1초에 쳐지는 글자 수와, 다 친 말풍선이 떠 있는 시간(ms). */
const TYPING = 4.2, TYPED = 2600;
/** 씨앗에서 나오는 글: 'ㅁㄴㅇㄹㅎㅎㅎㅎㅎ'. */
export function catTyped(r: number): string {
  const dice = catDice(r);
  return MASH[Math.floor(dice() * MASH.length)] + HELD[Math.floor(dice() * HELD.length)].repeat(4 + Math.floor(dice() * 6));
}
/** 치기 시작한 지 ms 가 지났을 때까지 쳐진 글. */
export const catTypedBy = (r: number, ms: number): string => catTyped(r).slice(0, Math.max(0, Math.floor(ms / 1000 * TYPING)));
/** 그 글을 다 치는 데 걸리는 시간(ms). */
export const catTypingLong = (r: number): number => catTyped(r).length / TYPING * 1000;

/** 모니터 앞에 드러누워 두세 번 친다. 가끔 그대로 잠든다. */
export function lying(route: CatRoute, r: number): void {
  const dice = catDice(r), front = route.dir, dir: CatDir = dice() < 0.5 ? 1 : 7;
  route.act('gaze', 1000, { opts: { up: -0.16 } }).act('belly', between(dice, 1300, 2200), { dir, opts: { awake: 1 } });
  for (let i = 2 + Math.floor(dice() * 2); i > 0; i--) {
    const type = Math.floor(dice() * 0x7fffffff);
    route.act('belly', catTypingLong(type) + TYPED, { dir, opts: { awake: 1 }, type }).act('belly', between(dice, 3500, 9000), { dir, opts: { awake: 1 } });
  }
  if (dice() < 0.4) route.act('belly', between(dice, 15000, 40000), { dir });
  route.act('gaze', 2400, { dir: front, opts: { up: 0.24 } });
}

// ─── 냉장고 앞 ───

/** 밥때: 냉장고를 올려다보다 돌아앉아 운다. 아무도 열어 주지 않으면 처음부터 배고프지 않았던 척한다. */
export function begging(route: CatRoute, r: number): void {
  const dice = catDice(r), fridge = route.dir, room = ((fridge + 4) % 8) as CatDir;
  route.act('gaze', 2400, { opts: { up: 0.36 } });
  for (let i = 2 + Math.floor(dice() * 2); i > 0; i--) route.act('gaze', 1900, { dir: room, opts: { up: 0.3 }, say: '야옹', voice: [['meow', 150]] }).act('gaze', between(dice, 1500, 3400), { dir: i % 2 ? fridge : room, opts: { up: 0.32 } });
  route.act('sit', 2600, { dir: room, way: 'proud' });
}
