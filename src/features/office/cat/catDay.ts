/**
 * 고양이의 하루 — 날짜와 시각으로 정해지는 시간표. 시계 · Math.random · 삼각함수를 쓰지 않으므로 어느 PC 에서나 같은 답이다.
 *
 * 하루를 10분씩 144칸으로 나눈다. 칸 k 는 정해진 자리 S(k)(catHome)에서 시작해, 그 칸의 일(catSlotKind)과 툭툭(catTaps)을 하고, S(k+1) 에 가서
 * 끝난다. 앞 칸을 되짚지 않고 어느 칸이든 바로 지을 수 있다. 사람이 만진 뒤에 '그 자리 · 그 시각'에서 이어 짓는 것도 같은 함수다(from).
 *
 * 자리는 `씨앗 + 자리의 이름` 의 난수가 가장 높은 것을 고른다: 가구 하나를 옮겨도 그 가구가 끼지 않은 시간표는 그대로다.
 * 여기의 셈을 바꾸면 catOften.ts 의 CAT_RULES 를 하나 올린다.
 */
import type { OfficeCatTune } from '../../../shared/officeCat.ts';
import { OFFICE_RAIL_HEIGHT } from '../domain/officeWallSkins.ts';
import { OFFICE_WALL_THICKNESS } from '../domain/officeWalls.ts';
import { catMidnight, catToday } from './catCrate.ts';
import { catClamp, catCount, catDice, catDraw, catFar, catSeed } from './catDice.ts';
import type { CatDice } from './catDice.ts';
import { CAT_BOX_BACK, atMill, begging, catBoxHome, inBox, inSun, lying } from './catHabits.ts';
import type { CatTricks } from './catHabits.ts';
import type { CatDir, CatLand, CatPoint, CatSpot, CatSpotKind } from './catLand.ts';
import {
  CAT_BIG_FROM, CAT_BIG_KINDS, CAT_BIG_MOST, CAT_BIG_SPAN, CAT_BIG_WAIT, CAT_BOX_CREEP, CAT_GAIT, CAT_HUNGRY, CAT_MINUTE, CAT_MUCH, CAT_NEARBY_MOST, CAT_RULES, CAT_SLOT, CAT_SLOTS, CAT_SUN_SOFA, CAT_TAP_MOST, CAT_TEMPERS, CAT_VISITS,
  catBoxShare, catGymShare, catKeysShare, catNearby, catPace, catSunShare, catTapRate, catTapSize, catVisitOdds,
} from './catOften.ts';
import { CatRoute, catLine } from './catPlan.ts';
import type { CatPlace, CatPlan } from './catPlan.ts';
import { catBright, catSunny } from './catSun.ts';
import type { CatSunPlace } from './catSun.ts';

/** 시간표에 드는 것: 땅(배치에서) · 빈도 · 그 시각의 날씨. 모든 PC 가 이미 같이 갖고 있는 것뿐이다. */
export interface CatWorld {
  land: CatLand; tune: OfficeCatTune; sky(at: number): string;
  /** 주인이 고정해 둔 테라스의 시각(분). 볕의 자리에만 쓴다. 흐르는 시각 그대로면 null. */
  clock?: number | null;
}

const DAY = CAT_SLOTS * CAT_SLOT, KST = 9 * 60 * CAT_MINUTE;
/** 한국 날짜의 번호와 그날의 칸. */
export const catDayOf = (at: number): number => Math.floor((at + KST) / DAY);
export const catSlotOf = (at: number): number => Math.floor((at + KST - catDayOf(at) * DAY) / CAT_SLOT);
export const catSlotStart = (n: number, k: number): number => n * DAY - KST + k * CAT_SLOT;
/** 칸 번호를 하루 안으로 접는다(144 면 다음 날의 0). */
const fold = (n: number, k: number): [number, number] => (k >= CAT_SLOTS ? [n + 1, k - CAT_SLOTS] : k < 0 ? [n - 1, k + CAT_SLOTS] : [n, k]);
const seed = (...parts: ReadonlyArray<string | number>): number => catSeed(CAT_RULES, ...parts);
const draw = (...parts: ReadonlyArray<string | number>): number => catDraw(CAT_RULES, ...parts);
/** 비 · 눈 · 뇌우면 테라스에 나가지 않는다. */
export const catWet = (sky: string): boolean => sky === 'rain' || sky === 'snow' || sky === 'storm';

// ─── 그날의 기분 ───

export type CatBigKind = 'dash' | 'shelf' | 'stare';
/** 우당탕탕을 칠 마음 하나: 드는 때(ms) · 그날의 몇 번째 · 종류 · 개수 · 씨앗 · 누가 나타난 뒤 참는 시간(ms). */
export interface CatBig { at: number; index: number; kind: CatBigKind; count: number; r: number; wait: number }
export interface CatMood { name: string; tap: number; walk: number; big: readonly CatBig[] }

/** 그 종류로 칠 때 몇 개를 떨어뜨리나. 소식에는 종류와 씨앗만 실리므로 씨앗에서 뽑는다. */
export function catBigCount(kind: CatBigKind, r: number): number {
  const u = catDraw(r, 'count');
  return kind === 'dash' ? 6 + Math.floor(u * 5) : kind === 'shelf' ? 4 + Math.floor(u * 2) : 3 + Math.floor(u * 2);
}

/** 그날의 기분과, 칠 마음이 드는 때들(시각 순). */
export function catMood(n: number, tune: OfficeCatTune): CatMood {
  const dice = catDice(seed('mood', n)), u = dice(), temper = CAT_TEMPERS.find((one) => u < one.odds) ?? CAT_TEMPERS[CAT_TEMPERS.length - 1], [low, high] = temper.big;
  const many = Math.min(CAT_BIG_MOST, Math.round((low + Math.floor(dice() * (high - low + 1))) * CAT_MUCH[tune[1]])), start = catSlotStart(n, 0);
  const wants = Array.from({ length: many }, () => {
    const at = CAT_BIG_FROM + dice() * CAT_BIG_SPAN, w = dice(), r = Math.floor(dice() * 0x7fffffff), wait = dice();
    const kind: CatBigKind = w < CAT_BIG_KINDS[0] ? 'dash' : w < CAT_BIG_KINDS[1] ? 'shelf' : 'stare';
    return { at: start + Math.floor(at * 60 * CAT_MINUTE), kind, count: catBigCount(kind, r), r, wait: Math.floor(CAT_BIG_WAIT[0] + wait * (CAT_BIG_WAIT[1] - CAT_BIG_WAIT[0])) };
  });
  wants.sort((a, b) => a.at - b.at || a.r - b.r);
  return { name: temper.name, tap: temper.tap, walk: temper.walk * 1000, big: wants.map((want, i) => ({ ...want, index: i + 1 })) };
}

// ─── 툭툭 ───

export interface CatTapAt { key: string; at: number; size: number; r: number }
/** 그 칸의 툭툭들(시각 순). 칸마다 따로 뽑으므로 앞을 되짚지 않는다. */
export function catTaps(n: number, k: number, tune: OfficeCatTune): CatTapAt[] {
  const dice = catDice(seed('tap', n, k)), count = catCount(dice, catTapRate(k / 6) / 6 * catMood(n, tune).tap * CAT_MUCH[tune[0]], CAT_TAP_MOST), start = catSlotStart(n, k);
  const taps = Array.from({ length: count }, () => ({ at: start + Math.floor(dice() * CAT_SLOT), size: catTapSize(dice()), r: Math.floor(dice() * 0x7fffffff) }));
  taps.sort((a, b) => a.at - b.at || a.r - b.r);
  return taps.map((tap, i) => ({ ...tap, key: `${n}.${k}.${i}` }));
}

/** 오늘 이 시각까지 툭툭이 떨어뜨린 개수(수첩의 '오늘 떨어뜨린 물건'). 오를 책상이 없으면 0. */
export function catTapped(world: CatWorld, at: number): number {
  if (!world.land.desks.length) return 0;
  const n = catDayOf(at), last = catSlotOf(at);
  let sum = 0;
  for (let k = 0; k <= last; k++) for (const tap of catTaps(n, k, world.tune)) if (tap.at <= at) sum += tap.size;
  return sum;
}

// ─── 누구한테 갈까 ───

export interface CatVisitAt { at: number; r: number }
/** 그 칸에서 고양이가 '누구한테 갈까' 하는 때들. 정하는 것은 저마다의 PC 다(친한 만큼 빨리 말한다). */
export function catVisits(n: number, k: number): CatVisitAt[] {
  const h = k / 6, dice = catDice(seed('visit', n, k)), start = catSlotStart(n, k), out: CatVisitAt[] = [], part = CAT_SLOT / CAT_VISITS;
  for (let i = 0; i < CAT_VISITS; i++) {
    const odds = dice(), at = start + Math.floor((i + 0.1 + dice() * 0.75) * part), r = Math.floor(dice() * 0x7fffffff);
    if (odds < catVisitOdds(h)) out.push({ at, r });
  }
  return out;
}

// ─── 칸의 일과 자리 ───

export type CatSlotKind = 'tank' | 'deck' | 'window' | 'box' | 'sun' | 'gym' | 'sleep' | 'roam' | 'zoom' | 'sit';

/** 낮잠 · 밤잠의 때: 세 칸(30분)을 한 묶음으로 뽑아 길게 잔다. */
const nappy = (k: number): boolean => { const h = k / 6; return h < 7 || (h >= 13 && h < 15) || h >= 20; };
const bunch = (k: number): number => (nappy(k) ? Math.floor(k / 3) * 3 : k);

/** 그 칸에 누울 볕(옮겨 갈 다섯 자리). 묶음 안에서는 같은 곳이다(볕은 묶음의 한가운데 시각으로 본다). 흐리거나 볕이 옅은 때면 null. */
function sunPlace(world: CatWorld, n: number, k: number): CatSunPlace | null {
  const first = bunch(k);
  if (!catBright(world.sky(catSlotStart(n, first)))) return null;
  // 창을 먼저 고르고(넓은 창이라고 더 자주 고르지 않는다) 그 창의 볕에서 자리를 고른다.
  let best: CatSunPlace | null = null, high = -1, spot = -1;
  for (const place of catSunny(catToday(world.land, n), n, world.clock ?? (first + (nappy(k) ? 1.5 : 0.5)) * 10)) {
    const u = draw('sunny', n, first, place[0].ray?.pane ?? '') + (place[0].y > 0 ? CAT_SUN_SOFA : 0), v = draw('sunspot', n, first, place[0].id);
    if (u > high || (u === high && v > spot)) { high = u; spot = v; best = place; }
  }
  return best;
}

/** 그 칸에 할 일. 수족관 앞과 테라스를 먼저 뽑고(조절판이 곱한다), 아니면 그 때의 모습대로. */
export function catSlotKind(world: CatWorld, n: number, k: number): CatSlotKind {
  const { land, tune } = world, h = k / 6, [a, b] = catNearby(h), tank = land.tanks.length ? a * CAT_MUCH[tune[2]] : 0, deck = b * CAT_MUCH[tune[3]], sum = Math.max(1, (tank + deck) / CAT_NEARBY_MOST), u = draw('near', n, k);
  if (u < tank / sum) return 'tank';
  if (u < (tank + deck) / sum) {
    const outside = land.by.rail.length || land.by.bench.length, wet = catWet(world.sky(catSlotStart(n, k)));
    if (outside && !wet) return 'deck';
    if (land.by.window.length || land.by.high.length) return 'window';
  }
  if (draw('inbox', n, bunch(k)) < catBoxShare(h) && catToday(land, n).crate) return 'box';
  if (draw('insun', n, bunch(k)) < catSunShare(h) && sunPlace(world, n, k)) return 'sun';
  if (draw('ingym', n, k) < catGymShare(h) && catToday(land, n).by.mill.length) return 'gym';
  const pace = catPace(h), v = draw('pace', n, bunch(k));
  return v < pace.sleep ? 'sleep' : v < pace.sleep + pace.roam ? 'roam' : v < pace.sleep + pace.roam + pace.zoom ? 'zoom' : 'sit';
}

/** 볕을 쬐는 칸이면 그 볕의 어느 자리에 있나. 바닥의 볕 자리는 땅의 자리에 들어 있지 않다(시각마다 다르다). */
export function catSunAt(world: CatWorld, at: number, x: number, z: number, y: number): CatSpot | null {
  const n = catDayOf(at), k = catSlotOf(at);
  if (catSlotKind(world, n, k) !== 'sun') return null;
  return sunPlace(world, n, k)?.find((spot) => Math.abs(spot.x - x) < 0.06 && Math.abs(spot.z - z) < 0.06 && Math.abs(spot.y - y) < 0.06) ?? null;
}

/** 난수가 가장 높은 자리. from 을 주면 가까운 곳이 잘 뽑힌다(열 칸 떨어지면 거의 지지 않는 난수라야 뽑힌다). */
function choose(list: readonly CatSpot[], s: number, from: CatPoint | null = null): CatSpot | null {
  let best: CatSpot | null = null, high = -Infinity;
  for (const spot of list) { const u = catDraw(s, spot.id) + (spot.lure ?? 0) - (from ? catFar(spot.x, spot.z, from.x, from.z) / 10 : 0); if (u > high) { high = u; best = spot; } }
  return best;
}
type Mix = ReadonlyArray<readonly [CatSpotKind, number]>;
/** 갈래를 먼저 뽑고 그 안에서 자리를 고른다. 그 갈래에 자리가 없으면 다음 갈래. */
function chooseOf(land: CatLand, mix: Mix, s: number, room: number | null, from: CatPoint | null = null): CatSpot | null {
  let u = catDraw(s, 'kind') * mix.reduce((sum, [, much]) => sum + much, 0), first = 0;
  while (first < mix.length - 1 && u >= mix[first][1]) { u -= mix[first][1]; first++; }
  for (const near of room === null ? [null] : [room, null]) for (let i = 0; i < mix.length; i++) {
    const list = land.by[mix[(first + i) % mix.length][0]], here = near === null ? list : list.filter((spot) => spot.room === near), got = choose(here, s, from);
    if (got) return got;
  }
  return null;
}

const NAPS: Mix = [['soft', 0.4], ['high', 0.28], ['rug', 0.18], ['floor', 0.14]];
const sits = (h: number): Mix => (h < 7 || (h >= 13 && h < 15) ? [['floor', 0.4], ['rug', 0.3], ['soft', 0.3]]
  : h < 10 ? [['floor', 0.45], ['rug', 0.2], ['window', 0.2], ['high', 0.15]]
    : h < 12 ? [['desk', 0.4], ['floor', 0.35], ['table', 0.15], ['window', 0.1]]
      : h < 13 ? [['high', 0.3], ['soft', 0.3], ['floor', 0.25], ['table', 0.15]]
        : h < 17 ? [['floor', 0.5], ['desk', 0.25], ['rug', 0.25]]
          : h < 20 ? [['desk', 0.5], ['floor', 0.3], ['soft', 0.2]]
            : [['rug', 0.35], ['soft', 0.35], ['floor', 0.3]]);

/** 그 시간대에 주로 있는 방: 점심에는 냉장고가 있는 방, 그 밖에는 책상이 많은 방이 잘 뽑힌다. */
function homeRoom(land: CatLand, n: number, k: number): number | null {
  const h = Math.floor(k / 6), rooms = new Map<number, number>();
  for (const spot of land.spots) if (spot.space === 0) rooms.set(spot.room, (rooms.get(spot.room) ?? 0) + (spot.kind === 'desk' ? 1.5 : spot.kind === 'floor' ? 0.2 : 1));
  const cold = h === 12 ? new Set(land.by.high.filter((spot) => spot.say.includes('냉장고')).map((spot) => spot.room)) : null;
  let best: number | null = null, high = -1;
  for (const [room, much] of rooms) {
    if (cold?.size && !cold.has(room)) continue;
    const score = draw('room', n, h, room) * Math.sqrt(much + 4);
    if (score > high) { high = score; best = room; }
  }
  return best;
}

/** 테라스에 나가 있는 자리: 해 질 무렵에는 벤치, 그 밖에는 난간 곁이 먼저다. */
function deckSpot(land: CatLand, n: number, k: number): CatSpot | null {
  const h = k / 6, dusk = h >= 16.5 && h < 19.5;
  return chooseOf(land, dusk ? [['bench', 0.75], ['rail', 0.25]] : [['rail', 0.8], ['bench', 0.2]], seed('deck', n, k), null);
}

/** 칸 k 를 시작하는 자리. 날짜와 칸 번호와 땅만으로 정해진다. 자리가 하나도 없으면 null. */
export function catHome(world: CatWorld, day: number, slot: number): CatSpot | null {
  const [n, k] = fold(day, slot), land = k ? catToday(world.land, n) : catMidnight(world.land, n), kind = catSlotKind(world, n, k), h = k / 6;
  if (kind === 'deck') return deckSpot(land, n, k);
  // 나가 있을 때 비가 오기 시작하면 놀라서 뛰어 들어온다: 그 칸은 나가 있던 자리에서 시작한다.
  const [pn, pk] = fold(n, k - 1);
  if (catWet(world.sky(catSlotStart(n, k))) && catSlotKind(world, pn, pk) === 'deck') return deckSpot(land, pn, pk);
  if (kind === 'box') return land.by.box[0];
  if (kind === 'gym') return choose(land.by.mill, seed('gym', n, k));
  // 낮잠이면 세 칸에 걸쳐 볕을 따라간다: 칸마다 두 자리씩.
  if (kind === 'sun') return (sunPlace(world, n, k) as CatSunPlace)[nappy(k) ? (k - bunch(k)) * 2 : 0];
  if (kind === 'tank') return choose(land.by.tank, seed('tank', n, k)) ?? choose(land.spots, seed('any', n, k));
  if (kind === 'window') return chooseOf(land, [['window', 0.8], ['high', 0.2]], seed('window', n, k), null);
  // 한 시간 동안은 정해 둔 한 자리의 둘레에서 논다(칸마다 온 사무실을 가로지르지 않게). 가끔은 딴 데로 샌다.
  const room = draw('stray', n, bunch(k)) < 0.82 ? homeRoom(land, n, k) : null, center = room === null ? null : choose(land.spots.filter((spot) => spot.room === room), seed('center', n, Math.floor(k / 6)));
  if (kind === 'sleep') return chooseOf(land, NAPS, seed('nap', n, bunch(k)), room, center) ?? choose(land.spots, seed('any', n, k));
  // 저녁에는 주인이 있는 책상 둘레에 앉아 있는다.
  if (kind === 'sit' && h >= 17 && h < 20 && draw('owned', n, k) < 0.6) {
    const owned = new Set(land.desks.filter((desk) => desk.owner).map((desk) => desk.id)), got = choose(land.by.desk.filter((spot) => owned.has(spot.prop)), seed('desk', n, k));
    if (got) return got;
  }
  return chooseOf(land, sits(h), seed('sit', n, k), room, center) ?? choose(land.spots, seed('any', n, k));
}

// ─── 칸의 계획 ───

const pickOf = <T>(dice: CatDice, list: ReadonlyArray<readonly [T, number]>): T => {
  let u = dice() * list.reduce((sum, [, much]) => sum + much, 0);
  for (const [value, much] of list) { if (u < much) return value; u -= much; }
  return list[list.length - 1][0];
};
const between = (dice: CatDice, low: number, high: number): number => low + dice() * (high - low);
/** 바닥에 앉아 보는 쪽들: 앞쪽(화면에서 얼굴이 보이는 쪽)이 많다. */
const FACES: readonly CatDir[] = [0, 0, 1, 7, 1, 7, 2, 6];

/** 깨어서 하는 짓 하나. left(ms)를 넘지 않는다. */
export function catIdle(route: CatRoute, dice: CatDice, left: number, h: number): void {
  const calm = h >= 20 || h < 7, floor = route.y === 0 && !route.spot?.prop && route.spot?.kind !== 'tank' && route.spot?.kind !== 'rail';
  const what = pickOf(dice, [['gaze', 0.32], ['sit', 0.14], ['groom', calm ? 0.12 : 0.2], ['loaf', calm ? 0.4 : 0.16], ['stretch', 0.05], ['yawn', calm ? 0.1 : 0.04], ['belly', floor ? 0.05 : 0.015], ['spot', 0.03]] as const);
  const dir = floor && dice() < 0.5 ? FACES[Math.floor(dice() * FACES.length)] : route.dir, look = Math.floor(dice() * 0x7fffffff);
  if (what === 'gaze') route.act('gaze', Math.min(left, between(dice, 5000, 14000)), { dir, look });
  else if (what === 'sit') route.act('sit', Math.min(left, between(dice, 4000, 9000)), { dir });
  else if (what === 'groom') route.act('groom', Math.min(left, 2600 * (2 + Math.floor(dice() * 3))), { dir });
  // 도넛 방석에서는 몸을 말아 구멍을 채운다.
  else if (what === 'loaf' && route.spot?.bed === 'donut') route.act('curl', Math.min(left, between(dice, 50000, 120000)), { dir: ([0, 1, 7, 6] as const)[look % 4] });
  else if (what === 'loaf') route.act('loaf', Math.min(left, between(dice, 14000, calm ? 60000 : 32000)), { dir, opts: { awake: 1 } });
  else if (what === 'stretch') route.act('stretch', Math.min(left, 3200), { dir });
  else if (what === 'yawn') route.act('yawn', Math.min(left, 2400), { dir });
  else if (what === 'spot') route.act('spot', Math.min(left, 2600), { dir });
  else route.act('belly', Math.min(left, between(dice, 4500, 9000)), { dir: dice() < 0.5 ? 1 : 7, opts: { awake: 1 } });
}

/** 잔다: 가끔 자세를 바꾼다. 떠나야 하면(wake) 끝에 하품하고 기지개를 켠다. */
export function catNap(route: CatRoute, dice: CatDice, left: number, wake: boolean): void {
  let sleep = left - (wake && left > 14000 ? 5600 : 0);
  const end = route.t + sleep, soft = route.spot?.kind === 'soft' || route.y === 0;
  if (sleep > 9000 && dice() < 0.35) { route.act('yawn', 2400); sleep -= 2400; }
  while (end - route.t > 1) {
    // 상자 안에서는 배를 까지 않는다(상자보다 길다).
    const what = pickOf(dice, [['curl', 0.62], ['loaf', 0.24], ['belly', route.spot?.kind === 'box' ? 0 : soft ? 0.14 : 0.04]] as const), rest = end - route.t;
    let ms = between(dice, 80000, 260000);
    if (rest - ms < 40000) ms = rest;
    route.act(what, ms, { dir: what === 'curl' ? ([0, 1, 7, 6] as const)[Math.floor(dice() * 4)] : what === 'belly' ? (dice() < 0.5 ? 1 : 7) : route.dir });
  }
  if (wake && left > 14000) route.act('stretch', 3200).act('yawn', 2400);
}

/** 수조 앞: 물고기를 따라 고개를 돌리다, 가끔 참지 못하고 뛰어올라 유리를 친다. 그러고는 누가 봤는지 돌아본다. */
function atTank(route: CatRoute, dice: CatDice, left: number): void {
  route.act('gaze', Math.min(left, between(dice, 9000, 26000)), { watch: 'tank', opts: { up: 0.2 } });
  left -= route.steps[route.steps.length - 1].t1 - route.steps[route.steps.length - 1].t0;
  if (left < 7000 || dice() < 0.84) return;
  const at = { x: route.x, z: route.z, y: 0 }, spot = route.spot, dir = route.dir, side = dice() < 0.5 ? -1.5 : 1.5;
  route.act('wiggle', 900).leap(at, 560, 0.62, 'swat', { dir, beat: [0.72, 0.62] });
  route.spot = spot;
  route.act('gaze', 1900, { opts: { up: 0, side, eyes: { open: 1, pupil: 1.06 } } });
  if (dice() < 0.6) route.act('groom', 2600);
}

/** 테라스: 낮에는 새, 해 질 무렵에는 벤치에서 해, 밤에는 불빛. */
function onDeck(route: CatRoute, dice: CatDice, left: number, h: number, land: CatLand): void {
  const spot = route.spot, day = h >= 8 && h < 17, dusk = h >= 16.5 && h < 19.5;
  if (day && spot?.kind === 'rail' && left > 11000 && dice() < 0.4) { birdOver(route, dice, land); return; }
  if (dusk) { route.act('gaze', Math.min(left, between(dice, 9000, 20000)), { opts: { up: 0.14, side: between(dice, -0.2, 0.2), ...(dice() < 0.5 ? { eyes: { style: 'happy', open: 1 } } : {}) } }); if (dice() < 0.4) route.act('loaf', Math.max(0, Math.min(left - 20000, between(dice, 12000, 30000))), { opts: { awake: 1 } }); return; }
  const what = pickOf(dice, [['gaze', 0.62], ['groom', 0.12], ['loaf', 0.2], ['stretch', 0.06]] as const);
  if (what === 'gaze') route.act('gaze', Math.min(left, between(dice, 9000, 24000)), { watch: 'deck', look: Math.floor(dice() * 0x7fffffff) });
  else if (what === 'groom') route.act('groom', Math.min(left, 5200));
  else if (what === 'loaf') route.act('loaf', Math.min(left, between(dice, 12000, 30000)), { opts: { awake: 1 } });
  else route.act('stretch', Math.min(left, 3200));
}

/** 새가 난간에 앉는다: 노리다가 뛰어들고, 놓치면 처음부터 관심 없던 척 세수한다. */
function birdOver(route: CatRoute, dice: CatDice, land: CatLand): void {
  const spot = route.spot;
  if (!spot) return;
  const flat = spot.dir === 0 || spot.dir === 4, side = dice() < 0.5 ? -1 : 1, rail = railLine(land, spot);
  const perch: CatPoint = flat ? { x: spot.x + side * between(dice, 1.2, 1.7), z: rail } : { x: rail, z: spot.z + side * between(dice, 1.2, 1.7) };
  const bird = { t0: route.t + 1400, x: perch.x, z: perch.z, y: OFFICE_RAIL_HEIGHT, r: Math.floor(dice() * 0x7fffffff) }, back = spot.dir, toward = (flat ? (side > 0 ? 2 : 6) : side > 0 ? 0 : 4) as CatDir;
  // 새 쪽으로 뛰어든다. 난간 모퉁이에 걸려 곧게 돌아올 수 없으면 반만 뛰고, 그래도 걸리면 제자리에서 뛴다.
  const near = [1.05, 0.55].map((far) => ({ x: catClamp(perch.x, spot.x - far, spot.x + far), z: catClamp(perch.z, spot.z - far, spot.z + far) })).find((at) => land.clear(at.x, at.z) && land.straight(at, spot)), down = near ?? { x: spot.x, z: spot.z };
  route.act('gaze', 1600, { bird, look: bird.r }).act('gaze', 1100, { bird, dir: back, opts: { up: 0.24, side: side * -0.6, eyes: { open: 1, pupil: 1.06 } } });
  route.act('wiggle', 2020, { bird, dir: toward, say: '까까깍' }).leap({ ...down, y: 0 }, 330, 0.5, 'leap', { bird });
  route.act('gaze', 1350, { bird, dir: toward, opts: { up: 0.42, eyes: { open: 1, pupil: 1.04 } } }).act('groom', 2600, { bird, dir: 1 });
  if (near) { const way = catLine(near, spot); route.along(way, 'walk', way.far / CAT_GAIT.walk * 1000); }
  route.spot = spot; route.dir = back;
}
/** 그 자리에서 보는 쪽의 난간이 선 줄(바깥벽이라 방의 끝에서 두께의 절반만큼 밖이다). */
function railLine(land: CatLand, spot: CatSpot): number {
  const [dx, dz] = ([[0, 1], [0, 0], [1, 0], [0, 0], [0, -1], [0, 0], [-1, 0], [0, 0]] as const)[spot.dir];
  let cx = Math.floor(spot.x), cz = Math.floor(spot.z);
  for (let i = 0; i < 4 && land.space(cx + dx + 0.5, cz + dz + 0.5) === spot.space; i++) { cx += dx; cz += dz; }
  return (dx ? cx + (dx > 0 ? 1 : 0) : cz + (dz > 0 ? 1 : 0)) + (dx + dz) * OFFICE_WALL_THICKNESS / 2;
}

/** 비 오는 날의 창가: 빗방울을 세다가 존다. */
function atWindow(route: CatRoute, dice: CatDice, left: number): void {
  if (dice() < 0.6) { route.act('gaze', Math.min(left, between(dice, 14000, 34000)), { watch: 'window', opts: { up: 0.3 } }); return; }
  if (dice() < 0.5) route.act('groom', Math.min(left, 5200)); else route.act('loaf', Math.min(left, between(dice, 40000, 110000)));
}

/** 우다다: 방 안의 몇 군데를 내달리고, 제 꼬리를 쫓다가 어지러워 주저앉는다. */
function zoomies(route: CatRoute, dice: CatDice, limit: number, next: CatSpot): void {
  const { land } = route, room = route.land.spots.filter((spot) => spot.kind === 'floor' && spot.room === (route.spot?.room ?? -2)), all = room.length > 5 ? room : land.by.floor;
  route.act('wiggle', 900);
  for (let i = 3 + Math.floor(dice() * 3); i > 0 && all.length; i--) {
    const to = all[Math.floor(dice() * all.length)], probe = route.probe();
    if (!probe.goto(to, 'run') || probe.t + probe.cost(next) > limit - 12000) break;
    route.goto(to, 'run');
    route.act('skid', 260);
  }
  if (limit - route.t - route.cost(next) < 11000) return;
  route.act('spot', 1700, { dir: 1 }).act('chase', between(dice, 2200, 4200), { dir: 1 }).act('dizzy', 1900, { dir: 1, emotes: [['dots', 500]] });
  if (dice() < 0.5) route.act('belly', 3600, { dir: 7, opts: { awake: 1 } }); else route.act('groom', 2600, { dir: 1 });
}

/** 지금 자리에서 멀지 않은 갈 곳 하나: 지금 있는 방에서 먼저 고른다. */
function stroll(route: CatRoute, dice: CatDice, mix: Mix): CatSpot | null {
  const got = chooseOf(route.land, mix, Math.floor(dice() * 0x7fffffff), dice() < 0.8 ? route.spot?.room ?? null : null, route);
  return got && got.id !== route.spot?.id && got.space === (route.spot?.space ?? got.space) ? got : null;
}

/** 톡톡 치기 앞뒤의 시간(ms): 물건을 보는 동안 · 하나마다 · 다 떨어뜨리고 내려다보는 동안. */
export const CAT_TAP = { ready: 700, each: 1450, after: 1300 } as const;
/** 씨앗에서 나오는 톡톡의 때들(그 줄이 시작한 뒤 ms). 소식에는 씨앗과 개수만 실리므로, 그 줄이 없는 PC 도 같은 때를 안다. */
export function catTapBeats(r: number, size: number): number[] {
  const dice = catDice(r);
  return Array.from({ length: size }, (_, i) => Math.floor(CAT_TAP.ready + i * CAT_TAP.each + 700 + dice() * 300));
}

/** 툭툭 하나를 그 자리에서 한다. */
function tapping(route: CatRoute, spot: CatSpot, tap: CatTapAt): void {
  route.act('tap', CAT_TAP.ready + tap.size * CAT_TAP.each, { tap: { key: tap.key, desk: spot.prop, beats: catTapBeats(tap.r, tap.size), r: tap.r } });
  route.act('peek', CAT_TAP.after);
}

/** 이 칸의 툭툭이 벌어질 책상 자리들: 가까운 책상 두세 곳으로 묶는다(칸마다 온 사무실을 돌지 않게). */
function tapSpots(land: CatLand, n: number, k: number, taps: readonly CatTapAt[], at: CatPoint): CatSpot[] {
  const desks = land.by.desk;
  if (!desks.length) return [];
  let first: CatSpot | null = null, high = -Infinity;
  for (const spot of desks) { const score = draw('tapdesk', n, k, spot.id) - catFar(spot.x, spot.z, at.x, at.z) / 16; if (score > high) { high = score; first = spot; } }
  const home = first as CatSpot, near = desks.filter((spot) => spot.room === home.room && catFar(spot.x, spot.z, home.x, home.z) < 5.5);
  return taps.map((tap, i) => (i === 0 ? home : choose(near, seed('tapspot', tap.r, Math.floor(i / 2))) ?? home));
}

/** 칸의 어느 때에 어느 자리에서 꼭 할 일 하나: 툭툭 · 키보드에 눕기 · 냉장고 앞. up 은 그때를 기다리며 보는 높이다. */
interface CatJob { at: number; long: number; spot: CatSpot; up: number; run(route: CatRoute): void }
function job(land: CatLand, at: number, spot: CatSpot, up: number, run: (route: CatRoute) => void): CatJob {
  const probe = new CatRoute(land, 0, { x: spot.x, z: spot.z, y: spot.y, dir: spot.dir, spot });
  run(probe);
  return { at, long: probe.t, spot, up, run };
}

/** 이 칸에 키보드에 눕는다면 어느 책상인가: 가까운 데(툭툭이 있으면 그 둘레)와, 주인이 있는 책상이 잘 뽑힌다. */
function keysSpot(land: CatLand, n: number, k: number, at: CatPoint): CatSpot | null {
  let best: CatSpot | null = null, high = -Infinity;
  for (const spot of land.by.keys) { const score = draw('keysat', n, k, spot.id) - catFar(spot.x, spot.z, at.x, at.z) / 12 + (land.desks.find((desk) => desk.id === spot.prop)?.owner ? 0.3 : 0); if (score > high) { high = score; best = spot; } }
  return best;
}

/** 다시 이어 지을 때의 처음: 그 시각과 그 자리. salt 는 이어 짓게 한 일의 씨앗이다(일마다 다르게 논다). */
export interface CatFrom { t: number; at: CatPlace & { dir: CatDir; spot?: CatSpot | null }; salt: number }

/**
 * 칸 하나의 계획. from 이 있으면 그 시각 · 그 자리에서 이 칸의 끝까지(사람이 만진 뒤 시간표로 돌아가는 길).
 * 툭툭처럼 때가 있는 일(CatJob)을 먼저 놓고 나머지를 그 사이에 채운다. 끝은 늘 다음 칸이 시작하는 자리다. 자리가 하나도 없는 배치면 null.
 */
export function catSlotPlan(world: CatWorld, day: number, slot: number, from?: CatFrom): CatPlan | null {
  const [n, k] = fold(day, slot), land = catToday(world.land, n), home = catHome(world, n, k), next = catHome(world, n, k + 1), t0 = catSlotStart(n, k), t1 = t0 + CAT_SLOT;
  if (!home || !next) return null;
  const h = k / 6, kind = catSlotKind(world, n, k), dice = catDice(seed('live', n, k, from?.salt ?? 0)), mood = catMood(n, world.tune);
  const route = from ? new CatRoute(land, from.t, from.at) : new CatRoute(land, t0, { x: home.x, z: home.z, y: home.y, dir: home.dir, spot: home });
  const wet = catWet(world.sky(Math.max(t0, route.t)));
  // 상자째 걷던 중이었으면 상자부터 제자리로 돌려놓는다.
  catBoxHome(route);

  // 비를 맞고 있으면 안으로 뛰어 들어간다.
  if (wet && land.space(route.x, route.z) > 0) {
    const inside = chooseOf(land, [['window', 0.5], ['soft', 0.25], ['floor', 0.25]], seed('dry', n, k), null);
    route.act('puff', 700, { emotes: [['bang', 0]] });
    if (inside && inside.space === 0 && route.goto(inside, 'run')) route.act('groom', 5200);
  }

  // 때가 있는 일들: 툭툭, 키보드에 눕기, 밥때의 냉장고 앞. 이어 지을 때는 아직 오지 않은 것만.
  const ahead = (at: number) => at > route.t + (from ? 6000 : -1), away = kind === 'tank' || kind === 'deck' || kind === 'box' || kind === 'sun' || kind === 'gym';
  const taps = catTaps(n, k, world.tune).filter((tap) => ahead(tap.at)), spots = tapSpots(land, n, k, taps, route);
  let jobs: CatJob[] = spots.map((spot, i) => job(land, taps[i].at, spot, -0.16, (on) => tapping(on, spot, taps[i])));
  const keys = !away && kind !== 'sleep' && draw('keys', n, k) < catKeysShare(h) ? keysSpot(land, n, k, spots[0] ?? route) : null, keysAt = t0 + Math.floor((0.08 + draw('keyswhen', n, k) * 0.6) * CAT_SLOT);
  if (keys && ahead(keysAt)) jobs.push(job(land, keysAt, keys, -0.1, (on) => lying(on, seed('lying', n, k))));
  const cold = CAT_HUNGRY.includes(k) ? choose(land.by.cold, seed('cold', n, k)) : null, coldAt = t0 + Math.floor((0.06 + draw('coldwhen', n, k) * 0.3) * CAT_SLOT);
  if (cold && ahead(coldAt)) jobs.push(job(land, coldAt, cold, 0.36, (on) => begging(on, seed('begging', n, k))));
  jobs.sort((a, b) => a.at - b.at);
  // 일에서 일로 옮겨 가는 시간까지 셈해, 다 하고도 다음 칸의 자리에 닿을 수 있게 앞으로 당긴다. 수족관 앞 · 테라스 · 상자 · 볕 · 러닝머신에 가 있는 칸이면 거기서 나온 뒤로 민다.
  const steps = route.probe(), moves = jobs.map((one) => { const was = steps.t; steps.goto(one.spot); return steps.t - was; });
  const need = (i: number, slack: number) => jobs.slice(i).reduce((sum, one, at) => sum + one.long + slack + (at ? moves[i + at] : 0), 0);
  if (away && jobs.length) {
    const hold = Math.min(CAT_SLOT * between(dice, 0.45, 0.65), CAT_SLOT - need(0, 9000) - 24000), open = Math.max(route.t, t0 + hold), wide = Math.max(0, t1 - 24000 - open);
    jobs = jobs.map((one) => ({ ...one, at: Math.floor(open + (one.at - t0) / CAT_SLOT * wide) }));
  }
  const crate = kind === 'box' ? land.by.box[0] : null, sun = kind === 'sun' ? sunPlace(world, n, k) : null, basks = () => !!sun?.some((spot) => spot.id === route.spot?.id);
  // 이 칸에 가 있기로 한 데로 돌아간다. 볕의 다섯 자리 가운데 하나에 벌써 있으면 거기서 이어 간다(볕은 뒤로 가지 않는다).
  if (from && away && route.t < t1 - 60000 && route.spot?.id !== home.id && !basks() && route.via(home, next) < t1 - route.t - 20000) route.goto(home);

  /** to 에 until 까지 닿게 하면서 그 사이를 채운다. 우다다는 한 칸에 한 번. */
  let zoomed = false;
  const tricks: CatTricks = { creep: draw('creep', n, k) < CAT_BOX_CREEP, rides: 1 + Math.floor(draw('rides', n, k) * 2) };
  const live = (to: CatSpot, until: number, what: CatSlotKind) => {
    let rested = true;
    for (let guard = 0; guard < 80; guard++) {
      const left = until - route.t - route.cost(to);
      if (!(left > 1500)) break;
      if (what === 'sleep') { catNap(route, dice, left, route.spot?.id !== to.id || jobs.length > 0); break; }
      if (what === 'tank' && route.spot?.kind === 'tank') { atTank(route, dice, left); continue; }
      if (what === 'deck' && route.spot && route.spot.space > 0) { onDeck(route, dice, left, h, land); continue; }
      if (what === 'window' && route.spot?.kind === 'window') { atWindow(route, dice, left); continue; }
      if (what === 'box' && route.spot?.kind === 'box') { if (nappy(k)) { catNap(route, dice, left, route.spot.id !== to.id || jobs.length > 0); break; } inBox(route, dice, left, tricks); continue; }
      if (sun && what === 'sun' && basks()) { inSun(route, dice, left, sun, to); continue; }
      if (what === 'gym' && route.spot?.kind === 'mill') { atMill(route, dice, left, tricks); continue; }
      if (crate && what === 'box' && left > CAT_BOX_BACK && route.via(crate, to) - route.cost(to) + CAT_BOX_BACK / 2 < left && route.goto(crate)) continue;
      if (what === 'zoom' && !zoomed && left > 24000) { zoomed = true; zoomies(route, dice, until, to); continue; }
      // 자리를 옮긴다: 돌아다니는 때면 자주, 앉아 있는 때면 가끔. 한 칸에 걷는 시간에는 한도가 있다.
      if (rested && left > 9000 && route.walked < mood.walk * 0.55 && dice() < (what === 'roam' ? 0.4 : 0.12)) {
        const at = stroll(route, dice, sits(h));
        if (at && route.via(at, to) - route.cost(to) + 5000 < left && route.goto(at)) { rested = false; continue; }
      }
      catIdle(route, dice, left, h);
      rested = true;
    }
    const left = until - route.t - route.cost(to);
    if (left > 0 && Number.isFinite(left)) route.act('sit', left);
  };

  jobs.forEach((one, i) => {
    const probe = route.probe();
    if (!probe.goto(one.spot)) return;
    // 마지막 것이 칸의 끝에 걸리면 다 하고 돌아갈 만큼 앞으로 당긴다.
    const last = t1 - probe.cost(next), at = Math.max(route.t, Math.min(one.at, last - need(i, 2500) - 6000));
    live(one.spot, at, i === 0 ? kind : away ? 'sit' : kind);
    route.goto(one.spot);
    if (t1 - route.t - one.long - route.cost(next) < 0) return;
    if (at > route.t) route.act('gaze', at - route.t, { opts: { up: one.up } });
    one.run(route);
  });
  live(next, t1, jobs.length && away ? 'sit' : kind);
  route.goto(next, t1 - route.t < route.cost(next) ? 'run' : 'walk');
  if (route.t < t1) route.act('sit', t1 - route.t);
  return { ...route.plan(), ...(route.spot ? { end: route.spot } : {}) };
}
