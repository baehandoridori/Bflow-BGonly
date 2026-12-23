/**
 * 고양이가 떨어뜨리는 것 — 무엇이, 언제, 어디에서, 바닥의 어디로. three 도 DOM 도 시계도 없다.
 *
 * 두 가지다. **책상 물건**(주인이 놓은 소품)은 소식(drop · crash)에 적힌 것만 떨어지고 서버의 바닥 목록(office_loose)에 남는다. **잡동사니**(종이 ·
 * 펜 · 책 …)는 주인이 없고 어디에도 저장하지 않는다: 씨앗에서 나오므로 알리지 않아도 모든 PC 가 같은 것을 본다.
 *
 * 떨어진 자리: 물건마다 책상 둘레의 걸을 수 있는 바닥에서 열두 점을 뽑아 둔다(catTwelve). 사고의 씨앗이 그 가운데 하나를 고른다. 그래서 바닥의
 * 물건이 제 열두 점 가운데 하나에 있으면 고양이가 떨어뜨린 것이라고, 나중에 들어온 사람도 따로 묻지 않고 안다(catDropped).
 */
import type { OfficeThingKey } from '../../../shared/officeDeed.ts';
import { catDice, catDraw, catFar, catHop, catLerp, catMix, catSeed, catSoft } from './catDice.ts';
import type { CatCrashDone } from './catCrash.ts';
import { catBesideThing } from './catCrash.ts';
import { CAT_STEP } from './catLand.ts';
import type { CatDesk, CatLand, CatPoint } from './catLand.ts';
import { catLine } from './catPlan.ts';
import type { CatPlan, CatStep } from './catPlan.ts';
import { CAT_MESS } from './catOften.ts';

/** 책상 위에 지금 있는 물건 하나: 이름과 세계의 자리. */
export interface CatDeskThing { of: OfficeThingKey; x: number; z: number; y: number }

/** 떨어지는 것 하나. name 이 있으면 잡동사니, of 가 있으면 책상 물건이다. */
export interface CatFall {
  id: string;
  /** 떨어지기 시작하는 때(ms)와 떨어지는 데 걸리는 시간(초). */
  at: number; long: number;
  from: { x: number; z: number; y: number };
  to: CatPoint;
  /** 떠나며 솟는 높이(칸) · 도는 박자의 처음(0~1) · 멈춘 뒤의 방향(90도 단위). */
  up: number; turn: number; rest: 0 | 1 | 2 | 3;
  name?: string; of?: OfficeThingKey;
}

const cent = (value: number): number => Math.round(value * 100) / 100 + 0;
export const CAT_POINTS = 12;
/** 떨어진 자리가 제 열두 점과 이만큼 안이면 고양이가 떨어뜨린 것이다(서버와 통로가 소수 둘째 자리까지 적는다). */
const SAME = 0.011;

/** 물건 하나가 떨어질 수 있는 열두 점: 책상 둘레의 걸을 수 있는 바닥. 책상이 옮겨지면 점도 달라진다. */
export function catTwelve(land: CatLand, desk: CatDesk, of: OfficeThingKey): CatPoint[] {
  const dice = catDice(catSeed('twelve', desk.id, cent(desk.x0), cent(desk.z0), ...of)), points: CatPoint[] = [], [fx, fz] = CAT_STEP[desk.front];
  for (let tries = 0; tries < 140 && points.length < CAT_POINTS; tries++) {
    // 앞쪽(앉는 쪽)으로 더 많이 떨어진다.
    const x = cent(catLerp(desk.x0 - 1.1, desk.x1 + 1.1, dice()) + fx * 0.45), z = cent(catLerp(desk.z0 - 1.1, desk.z1 + 1.1, dice()) + fz * 0.45);
    if (land.clear(x, z) && land.space(x, z) === desk.space && land.grid.rooms.length > 0 && inRoom(land, x, z, desk.room)) points.push({ x, z });
  }
  return points;
}
const inRoom = (land: CatLand, x: number, z: number, room: number): boolean => land.near(x, z, 0.75) !== null && land.grid.cells[(Math.floor(z) - land.grid.z0) * land.grid.w + Math.floor(x) - land.grid.x0] === room;

/** 바닥의 그 물건이 고양이가 떨어뜨린 것인가. */
export const catDropped = (land: CatLand, desk: CatDesk | null, of: OfficeThingKey, at: CatPoint): boolean =>
  !!desk && catTwelve(land, desk, of).some((one) => Math.abs(one.x - at.x) < SAME && Math.abs(one.z - at.z) < SAME);

/** 사고의 씨앗이 고른 떨어질 자리. 둘레가 꽉 막혔으면 null(떨어뜨리지 않는다). */
export function catLandsAt(land: CatLand, desk: CatDesk, of: OfficeThingKey, r: number): CatPoint | null {
  const points = catTwelve(land, desk, of);
  return points.length ? points[Math.floor(catDraw(r, ...of) * points.length)] : null;
}

const SMALL = ['paper', 'pen', 'eraser', 'clip', 'cup', 'receipt', 'button'] as const, BOOKS = ['bookR', 'bookB', 'bookG'] as const;
/** 잡동사니의 이름 모두(그림은 art/catBits.ts 의 catClutter). */
export const CAT_FALL_NAMES: readonly string[] = [...SMALL, ...BOOKS];
/** 종이처럼 나풀거리며 내려오는 것과 그 시간(초). */
const FLUTTER: Readonly<Record<string, number>> = { paper: 1.9, receipt: 1.7, feather: 2.1, leaf: 1.8 };

/** 책상 물건 하나의 떨어지는 길. */
export function catThingFall(land: CatLand, desk: CatDesk, thing: CatDeskThing, r: number, at: number): CatFall | null {
  const to = catLandsAt(land, desk, thing.of, r), dice = catDice(catSeed(r, ...thing.of));
  return to && { id: thing.of.join('|'), at, long: 0.85 + dice() * 0.4, from: { x: thing.x, z: thing.z, y: thing.y }, to, up: 0.12 + dice() * 0.26, turn: dice(), rest: 0, of: thing.of };
}

/** 잡동사니 하나: 떠나는 자리 둘레의 바닥으로. */
function scrap(land: CatLand, key: string, name: string, from: CatFall['from'], at: number, r: number, way: CatPoint): CatFall {
  const dice = catDice(catSeed(r, key)), space = land.space(from.x, from.z);
  let to: CatPoint = { x: from.x + way.x * 0.9, z: from.z + way.z * 0.9 };
  for (let tries = 0; tries < 24; tries++) {
    const wide = 0.7 + tries * 0.03, one = { x: cent(from.x + way.x * (0.55 + dice() * 1.15) + (dice() - 0.5) * wide * 1.4), z: cent(from.z + way.z * (0.55 + dice() * 1.15) + (dice() - 0.5) * wide * 1.4) };
    if (land.clear(one.x, one.z) && land.space(one.x, one.z) === space) { to = one; break; }
  }
  const book = name.startsWith('book');
  return { id: key, at, long: FLUTTER[name] ?? (book ? 1.15 + dice() * 0.3 : 0.85 + dice() * 0.4), from, to, up: (book ? 0.16 : 0.12) + dice() * 0.2, turn: dice(), rest: book ? (dice() < 0.66 ? 0 : 1) : ([0, 1, 3] as const)[Math.floor(dice() * 3)], name };
}

/** 툭툭(또는 빤히 보며 하나씩) 한 줄에서 떨어지는 것 모두: 앞의 것부터 책상 물건, 모자라는 만큼 잡동사니. */
export function catTapFalls(land: CatLand, step: CatStep, things: readonly CatDeskThing[]): CatFall[] {
  const { tap } = step, desk = land.desks.find((one) => one.id === tap?.desk);
  if (!tap || !desk) return [];
  const names = catMix(catDice(catSeed('names', tap.r)), SMALL), [dx, dz] = CAT_STEP[step.dir];
  return tap.beats.flatMap((beat, i) => {
    const thing = things[i], at = step.t0 + beat;
    if (thing) { const fall = catThingFall(land, desk, thing, tap.r, at); return fall ? [fall] : []; }
    return [scrap(land, `${tap.key}/${i}`, names[i % names.length], { x: Math.min(desk.x1 - 0.05, Math.max(desk.x0 + 0.05, step.x + dx * 0.42)), z: Math.min(desk.z1 - 0.05, Math.max(desk.z0 + 0.05, step.z + dz * 0.42)), y: desk.y }, at, tap.r, { x: dx, z: dz })];
  });
}

/** 우당탕탕에서 떨어지는 것 모두. of 의 물건은 고양이가 그 앞을 지날 때, 모자라는 만큼은 잡동사니(책장이면 책)가. */
export function catCrashFalls(land: CatLand, crash: CatCrashDone, r: number, books: boolean, things: readonly CatDeskThing[]): CatFall[] {
  const deskOf = (at: CatPoint) => land.desks.find((desk) => at.x > desk.x0 - 0.1 && at.x < desk.x1 + 0.1 && at.z > desk.z0 - 0.1 && at.z < desk.z1 + 0.1), falls: CatFall[] = [];
  things.forEach((thing, i) => {
    const desk = deskOf(thing), at = crash.swept ? crash.swept(thing.x, thing.z) : crash.hits[Math.min(i, crash.hits.length - 1)]?.at, fall = desk && at !== undefined ? catThingFall(land, desk, thing, r, at) : null;
    if (fall) falls.push(fall);
  });
  const names = catMix(catDice(catSeed('names', r)), books ? BOOKS : SMALL), middle = crash.hits.length ? crash.hits[crash.hits.length >> 1] : null;
  // 책상 물건이 채운 만큼은 고르게 비우고 나머지를 잡동사니로 채운다.
  const left = catMix(catDice(catSeed('left', r)), crash.hits.map((_, i) => i)).slice(falls.length).sort((a, b) => a - b);
  for (const i of left) {
    const hit = crash.hits[i], desk = deskOf(hit), [fx, fz] = desk ? CAT_STEP[desk.front] : [0, 0], shelf = !desk && middle ? land.shelves.find((spot) => Math.abs(spot.x - hit.x) < 1.2 && Math.abs(spot.z - hit.z) < 1.2) : null, [sx, sz] = shelf ? CAT_STEP[shelf.dir] : [fx, fz];
    falls.push(scrap(land, `crash.${r}/${i}`, names[i % names.length], { x: hit.x, z: hit.z, y: hit.y }, hit.at, r, { x: sx, z: sz }));
  }
  return falls;
}

/** 떨어지는 것의 지금 모습. turn 은 90도 단위로 돈 횟수, hit 은 방금 바닥에 닿은 때(0~1, 아니면 -1). */
export interface CatFallSeen { x: number; y: number; z: number; turn: 0 | 1 | 2 | 3; done: boolean; hit: number }
export function catFallAt(fall: CatFall, now: number): CatFallSeen {
  const u = Math.max(0, now - fall.at) / 1000, k = Math.min(1, u / fall.long), { from, to } = fall;
  if (fall.name && FLUTTER[fall.name]) {
    const sway = Math.sin(k * 11 + fall.turn * 6) * 0.17 * (1 - k);
    return { x: catLerp(from.x, to.x, k) + sway, z: catLerp(from.z, to.z, catSoft(k)), y: from.y * (1 - k) ** 0.9, turn: k < 1 ? (Math.floor(k * 5 + fall.turn * 4) % 2 as 0 | 1) : 0, done: k >= 1, hit: -1 };
  }
  // 떨어져 두 번 튄다.
  const run = 1 - (1 - k) ** 1.7, first = 0.44, second = 0.72, third = 0.86;
  const y = k < first ? from.y * (1 - (k / first) ** 2) + fall.up * catHop(k / first) : k < second ? catHop((k - first) / (second - first)) * 0.2 : k < third ? catHop((k - second) / (third - second)) * 0.06 : 0;
  return { x: catLerp(from.x, to.x, run), z: catLerp(from.z, to.z, run), y, turn: k < third ? (Math.floor(u * 11 + fall.turn * 4) % 4 as 0 | 1 | 2 | 3) : fall.rest, done: k >= 1, hit: k >= first && k < first + 0.16 ? (k - first) / 0.16 : -1 };
}

/**
 * 떨어뜨릴 물건을 아는 PC 의 계획: 책상 끝에 앉은 고양이가 물건 곁으로 걸어가 하나씩 치고, 다 친 뒤 내려다보는 동안(peek) 앉았던 끝으로 돌아온다.
 * 모르는 PC(소식을 놓쳤다)는 그 끝에서 잡동사니를 민다 — 그 앞과 뒤는 모든 PC 가 같다.
 */
export function catTapSeated(plan: CatPlan, land: CatLand, key: string, things: readonly CatDeskThing[]): CatPlan {
  const at = plan.steps.findIndex((step) => step.tap?.key === key), step = plan.steps[at], desk = land.desks.find((one) => one.id === step?.tap?.desk), after = plan.steps[at + 1];
  if (!step?.tap || !desk || !things.length || after?.move !== 'peek') return plan;
  const { tap, spot } = step, made: CatStep[] = [];
  let t = step.t0, here: CatPoint & { dir: CatStep['dir'] } = { x: step.x, z: step.z, dir: step.dir };
  /** 책상 위를 걸어 옮긴다(1초에 두 칸, 길어도 most). */
  const stroll = (to: CatPoint & { dir: CatStep['dir'] }, most: number) => {
    const path = catLine(here, to), ms = path.far > 0.04 ? Math.min(most, path.far / 2 * 1000) : 0;
    if (ms) { made.push({ t0: t, t1: t + ms, move: 'walk', x: here.x, z: here.z, y: step.y, dir: here.dir, path, ...(spot ? { spot } : {}) }); t += ms; }
    here = to;
  };
  tap.beats.forEach((beat, i) => {
    if (things[i]) stroll(catBesideThing(desk, things[i], tap.r), 560);
    const until = i === tap.beats.length - 1 ? step.t1 : step.t0 + beat + 330;
    made.push({ ...step, t0: t, t1: until, x: here.x, z: here.z, dir: here.dir, tap: { ...tap, key: `${tap.key}#${i}`, beats: [step.t0 + beat - t] } });
    t = until;
  });
  const home = Math.min(640, catFar(here.x, here.z, step.x, step.z) / 2 * 1000);
  made.push({ ...after, x: here.x, z: here.z, dir: here.dir, t1: after.t1 - home });
  t = after.t1 - home;
  stroll({ x: step.x, z: step.z, dir: step.dir }, 640);
  // 걸을 만큼이 아니었으면(0.04칸 안) 내려다보기를 끝까지 한다.
  const last = made[made.length - 1];
  if (last.t1 < after.t1) made[made.length - 1] = { ...last, t1: after.t1 };
  return { ...plan, steps: [...plan.steps.slice(0, at), ...made, ...plan.steps.slice(at + 2)] };
}

/** 지금 더 떨어뜨려도 되는 책상 물건의 수: 한 번에 여덟, 고양이 몫의 바닥 열둘, 바닥 전체 스물여덟. */
export function catRoomLeft(land: CatLand, floor: ReadonlyArray<{ of: OfficeThingKey; at: CatPoint }>, most: number): number {
  const mine = floor.filter(({ of, at }) => catDropped(land, catDeskOfOwner(land, of[0]), of, at)).length;
  return Math.max(0, Math.min(CAT_MESS.once, CAT_MESS.cat - mine, most - floor.length));
}
export const catDeskOfOwner = (land: CatLand, owner: string): CatDesk | null => land.desks.find((desk) => desk.owner === owner) ?? null;

/** 떨어뜨릴 물건을 고른다: 씨앗으로 뽑고, 책상을 따라 놓인 차례로 세운다(왔다 갔다 하지 않게). */
export function catPickThings(things: readonly CatDeskThing[], most: number, r: number): CatDeskThing[] {
  const picked = things.slice().sort((a, b) => catDraw(r, 'pick', ...a.of) - catDraw(r, 'pick', ...b.of)).slice(0, Math.max(0, most));
  const wide = picked.length > 1 && Math.max(...picked.map((one) => one.x)) - Math.min(...picked.map((one) => one.x)) >= Math.max(...picked.map((one) => one.z)) - Math.min(...picked.map((one) => one.z));
  return picked.sort((a, b) => (wide ? a.x - b.x : a.z - b.z));
}

/** 사라지기 전에 흐려지는 시간(ms). */
const FADE = 4_000;

/** 바닥의 잡동사니들. 이 PC 의 화면에만 있고 어디에도 저장하지 않는다. */
export class CatLitter {
  private list: CatFall[] = [];
  /** 놓인 것이 달라질 때마다 1 씩 는다. */
  rev = 0;

  add(falls: readonly CatFall[]): void {
    const fresh = falls.filter((fall) => fall.name && !this.list.some((one) => one.id === fall.id));
    if (!fresh.length) return;
    this.list = [...this.list, ...fresh].sort((a, b) => a.at - b.at).slice(-CAT_MESS.clutter);
    this.rev++;
  }

  /** 누른 것을 치운다. */
  drop(id: string): boolean {
    const left = this.list.filter((one) => one.id !== id);
    if (left.length === this.list.length) return false;
    this.list = left; this.rev++;
    return true;
  }

  clear(): void { if (this.list.length) { this.list = []; this.rev++; } }

  /** 지금 보이는 것들. 아직 떨어지기 전인 것은 빠진다(책상 위의 잡동사니는 톡 치는 순간 나타난다). fade 는 1 이 또렷한 것이다. */
  seen(now: number): Array<CatFallSeen & { fall: CatFall; fade: number }> {
    if (this.list.length && this.list[0].at + CAT_MESS.clutterFor < now) { this.list = this.list.filter((one) => one.at + CAT_MESS.clutterFor >= now); this.rev++; }
    return this.list.filter((one) => one.at <= now).map((fall) => ({ ...catFallAt(fall, now), fall, fade: Math.min(1, (fall.at + CAT_MESS.clutterFor - now) / FADE) }));
  }

  /** 떨어지는 중이거나 곧 떨어질 것이 있나. */
  busy(now: number): boolean { return this.list.some((one) => one.at + one.long * 1000 > now && one.at - now < 1000); }

  /** 그 바닥을 눌렀을 때 닿는 것(가장 가까운 것). */
  at(x: number, z: number, now: number, reach = 0.24): string | null {
    let best: string | null = null, far = reach;
    for (const one of this.seen(now)) { const d = Math.hypot(one.x - x, one.z - z); if (one.done && d < far) { far = d; best = one.fall.id; } }
    return best;
  }
}
