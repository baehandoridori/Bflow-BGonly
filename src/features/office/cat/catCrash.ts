/**
 * 우당탕탕 — 칠 자리를 찾고, 달려와서 치고 나서의 짓까지의 차례를 짓는다. 시안(crash.js)의 박자 그대로다.
 *
 * 셋 가운데 하나: 책상을 가로질러 뛰기(dash) · 책장 위에서 책 밀기(shelf) · 빤히 보면서 하나씩(stare). 어디서 칠지는 돌아다니는 사람의 PC 가
 * 고르고(catCrashSpot), 그 자리의 이름과 씨앗만 알리면 모든 PC 가 같은 차례를 짓는다(catCrashSteps). 물건이 떨어지는 때도 여기서 나온다.
 */
import { catDice, catDraw, catFar, catPick } from './catDice.ts';
import { CAT_STEP, catDirOf } from './catLand.ts';
import type { CatDesk, CatDir, CatLand, CatPoint, CatSpot } from './catLand.ts';
import type { CatBigKind } from './catDay.ts';
import { catLine } from './catPlan.ts';
import type { CatRoute } from './catPlan.ts';

/** 앞뒤가 맞는 책상 줄: 고양이가 달리는 길은 책상의 앞쪽(모니터 앞)이다. */
export interface CatRow {
  id: string;
  /** 달리는 축. */
  along: 'x' | 'z';
  /** 축과 직각인 자리(달리는 선). */
  lane: number;
  y: number;
  /** 줄을 이루는 책상들(축을 따라 작은 쪽부터)과 저마다의 윗면이 차지하는 구간. */
  desks: readonly CatDesk[];
  spans: ReadonlyArray<readonly [number, number]>;
  room: number; space: number;
}

/** 줄로 이어 보는 책상 사이의 가장 넓은 틈(칸)과 한 줄의 책상 수. */
const GAP = 2.2, MOST = 4;
/** 달리는 선은 윗면의 가운데에서 앞으로 이만큼. */
const LANE = 0.2;

/** 배치에서 뛸 수 있는 책상 줄을 모두 찾는다. 책상 하나도 한 줄이다. */
export function catRows(land: CatLand): CatRow[] {
  const rows: CatRow[] = [], used = new Set<string>();
  const wide = (desk: CatDesk): 'x' | 'z' => (desk.x1 - desk.x0 >= desk.z1 - desk.z0 ? 'x' : 'z');
  const low = (desk: CatDesk, axis: 'x' | 'z') => (axis === 'x' ? desk.x0 : desk.z0), high = (desk: CatDesk, axis: 'x' | 'z') => (axis === 'x' ? desk.x1 : desk.z1);
  const mid = (desk: CatDesk, axis: 'x' | 'z') => (axis === 'x' ? (desk.x0 + desk.x1) / 2 : (desk.z0 + desk.z1) / 2);
  const sorted = land.desks.slice().sort((a, b) => low(a, wide(a)) - low(b, wide(b)) || (a.id < b.id ? -1 : 1));
  for (const first of sorted) {
    if (used.has(first.id)) continue;
    const along = wide(first), across = along === 'x' ? 'z' : 'x', desks = [first];
    used.add(first.id);
    for (let grown = true; grown && desks.length < MOST;) {
      const tail = desks[desks.length - 1];
      const next = sorted.find((desk) => !used.has(desk.id) && wide(desk) === along && desk.front === first.front && desk.room === first.room && Math.abs(mid(desk, across) - mid(first, across)) < 0.3
        && low(desk, along) - high(tail, along) > -0.1 && low(desk, along) - high(tail, along) < GAP);
      grown = !!next;
      if (next) { desks.push(next); used.add(next.id); }
    }
    const [fx, fz] = CAT_STEP[first.front];
    rows.push({ id: first.id, along, lane: mid(first, across) + (along === 'x' ? fz : fx) * LANE, y: first.y, desks, spans: desks.map((desk) => [low(desk, along) + 0.08, high(desk, along) - 0.08] as const), room: first.room, space: first.space });
  }
  return rows;
}

const onRow = (row: CatRow, a: number, side = 0): CatPoint => (row.along === 'x' ? { x: a, z: row.lane + side } : { x: row.lane + side, z: a });

/** 줄의 끝에서 미끄러져 떨어질 바닥. 그쪽 끝이 막혔으면 null. */
function landing(land: CatLand, row: CatRow, way: 1 | -1): CatPoint | null {
  const end = way > 0 ? row.spans[row.spans.length - 1][1] : row.spans[0][0], [fx, fz] = CAT_STEP[row.desks[0].front], front = row.along === 'x' ? fz : fx;
  for (const [far, side] of [[0.78, 0.6], [0.7, 0], [0.55, 1], [0.95, 0.3], [0.7, -0.5], [-0.5, 1.05]] as const) {
    const at = onRow(row, end + way * far, front * side);
    if (land.clear(at.x, at.z) && land.ground(Math.floor(at.x), Math.floor(at.z)) && land.space(at.x, at.z) === row.space) return at;
  }
  return null;
}

/** 칠 자리의 이름들: 줄(책상 id) · 책장 자리의 id · 책상 자리의 id. */
export interface CatCrashSpot { kind: CatBigKind; p: string; x: number; z: number; desks: readonly string[] }

/** 그 종류로 칠 수 있는 자리들. */
export function catCrashSpots(land: CatLand, kind: CatBigKind): CatCrashSpot[] {
  if (kind === 'shelf') return land.shelves.map((spot) => ({ kind, p: spot.id, x: spot.x, z: spot.z, desks: [] }));
  if (kind === 'stare') return land.by.desk.map((spot) => ({ kind, p: spot.id, x: spot.x, z: spot.z, desks: [spot.prop] }));
  return catRows(land).filter((row) => landing(land, row, 1) || landing(land, row, -1)).map((row) => {
    const at = onRow(row, (row.spans[0][0] + row.spans[row.spans.length - 1][1]) / 2);
    return { kind, p: row.id, x: at.x, z: at.z, desks: row.desks.map((desk) => desk.id) };
  });
}

/** 그 사람의 열 칸 안, 같은 공간에서 가장 가까운 자리. 그 종류가 없으면 다른 종류. 아무것도 없으면 null. */
export function catCrashNear(land: CatLand, kind: CatBigKind, at: CatPoint, reach: number): CatCrashSpot | null {
  const space = land.space(at.x, at.z);
  for (const one of [kind, ...(['dash', 'stare', 'shelf'] as const).filter((other) => other !== kind)]) {
    let best: CatCrashSpot | null = null, far = reach;
    for (const spot of catCrashSpots(land, one)) {
      const d = catFar(spot.x, spot.z, at.x, at.z);
      if (d < far && land.space(spot.x, spot.z) === space) { far = d; best = spot; }
    }
    if (best) return best;
  }
  return null;
}

/** 떨어지는 때 하나: 이 자리(줄 위의 자리 · 책장의 몇째 책)가 이 시각(ms)에. */
export interface CatHit { at: number; x: number; z: number; y: number }
/** 우당탕탕의 결과: 무엇이 어디서 언제 떨어지나. swept 는 줄 위의 한 점을 고양이가 지나는 시각, hits 는 개수만큼의 때. */
export interface CatCrashDone { hits: readonly CatHit[]; swept: ((x: number, z: number) => number) | null }

const RUN = 4;

/**
 * 그 자리에서 치는 차례를 route 에 붙인다(달려오기 → 씰룩 → 사고 → 그다음 짓). 자리가 없어졌으면 null.
 * face 는 돌아다니던 그 사람이 있던 곳이다.
 */
export function catCrashSteps(route: CatRoute, kind: CatBigKind, p: string, count: number, r: number, face: CatPoint): CatCrashDone | null {
  return kind === 'dash' ? dash(route, p, count, r, face) : kind === 'shelf' ? shelf(route, p, count, r, face) : stare(route, p, count, r, face);
}

function dash(route: CatRoute, p: string, count: number, r: number, face: CatPoint): CatCrashDone | null {
  const { land } = route, row = catRows(land).find((one) => one.id === p), dice = catDice(r);
  if (!row) return null;
  const ends = ([1, -1] as const).map((way) => ({ way, land: landing(land, row, way) })).filter((one) => one.land), pick = ends[ends.length > 1 && dice() < 0.5 ? 1 : 0];
  if (!pick?.land) return null;
  const { way } = pick, spans = way > 0 ? row.spans : row.spans.slice().reverse(), at0 = way > 0 ? spans[0][0] + 0.22 : spans[0][1] - 0.22, start = onRow(row, at0);
  const foot = land.near(start.x - (row.along === 'x' ? way * 0.8 : 0), start.z - (row.along === 'z' ? way * 0.8 : 0), 3);
  if (!foot || !route.floor(foot, 'run')) return null;
  const ahead = catDirOf(row.along === 'x' ? way : 0, row.along === 'z' ? way : 0), marks: Array<[a: number, t: number]> = [];
  route.act('wiggle', 850, { dir: catDirOf(start.x - route.x, start.z - route.z, ahead) }).leap({ ...start, y: row.y }, 300, 0.36);
  let a = at0;
  marks.push([a, route.t]);
  spans.forEach((span, i) => {
    const last = i === spans.length - 1, end = way > 0 ? span[1] : span[0], stop = last ? end - way * 0.5 : end - way * 0.12;
    if (i > 0) {
      const from = way > 0 ? span[0] + 0.12 : span[1] - 0.12, gap = Math.abs(from - a);
      // 붙어 있는 책상은 그냥 달려 지나고, 떨어져 있으면 뛰어 건넌다.
      if (gap > 0.5) route.leap({ ...onRow(row, from), y: row.y }, 200 + gap * 90, 0.18 + gap * 0.12); else route.along(catLine(route, onRow(row, from)), 'run', gap / RUN * 1000);
      a = from; marks.push([a, route.t]);
    }
    if ((stop - a) * way > 0.02) { route.along(catLine(route, onRow(row, stop)), 'run', Math.abs(stop - a) / RUN * 1000); a = stop; marks.push([a, route.t]); }
    if (last) { route.dir = ahead; route.along(catLine(route, onRow(row, end)), 'skid', 420); a = end; marks.push([a, route.t]); }
  });
  route.leap({ ...pick.land, y: 0 }, 360, 0.12, 'belly', { opts: { awake: 1, eyes: { open: 1, pupil: 1.06 } } });
  route.act('belly', 790, { opts: { awake: 1, eyes: { style: 'dizzy', open: 1 } } });
  after(route, catPick(dice, ['groom', 'flee', 'stare'] as const), dice, face, 1);
  const swept = (x: number, z: number): number => {
    const at = row.along === 'x' ? x : z;
    for (let i = 1; i < marks.length; i++) if ((marks[i][0] - at) * way >= 0) { const [u, t] = marks[i - 1], [v, s] = marks[i], k = Math.abs(v - u) > 1e-6 ? Math.max(0, (at - u) / (v - u)) : 1; return t + (s - t) * k - 40; }
    return marks[marks.length - 1][1] - 40;
  };
  // 모자라는 개수(잡동사니)가 놓여 있던 자리: 줄을 고르게 나눈 곳.
  const total = spans.reduce((sum, span) => sum + span[1] - span[0], 0), hits: CatHit[] = [];
  for (let i = 0; i < count; i++) {
    let far = (i + 0.15 + dice() * 0.7) / count * total, at = at0;
    for (const span of spans) { const wide = span[1] - span[0]; if (far <= wide) { at = way > 0 ? span[0] + far : span[1] - far; break; } far -= wide; }
    const spot = onRow(row, at, (dice() - 0.5) * 0.3);
    hits.push({ ...spot, y: row.y, at: swept(spot.x, spot.z) });
  }
  return { hits, swept };
}

/** 제 소리에 놀라 털을 세우고(1) 그다음 짓: 세수 · 도망 · 사람을 빤히. */
function after(route: CatRoute, what: 'groom' | 'flee' | 'stare', dice: () => number, face: CatPoint, fright: 0 | 1): void {
  const away = catDirOf(route.x - face.x, route.z - face.z, route.dir), toward = catDirOf(face.x - route.x, face.z - route.z, route.dir);
  if (fright) route.leap({ x: route.x, z: route.z, y: 0 }, 380, 0.32, 'puff', { dir: toward, emotes: [['bang', 0]] }).act('puff', 520, { dir: toward });
  if (what === 'flee') {
    const [dx, dz] = CAT_STEP[away], to = route.land.near(route.x + dx * 4.5, route.z + dz * 4.5, 4);
    if (to && route.floor(to, 'run')) { route.act('gaze', 1500, { dir: catDirOf(face.x - route.x, face.z - route.z, 0), opts: { up: 0.1, eyes: { open: 1, pupil: 1.02 } } }).act('groom', 5200, { dir: 1 }); return; }
  }
  if (what === 'stare') route.act('gaze', 3600, { dir: toward, opts: { up: 0.24 } });
  route.act('groom', 2600 * (2 + Math.floor(dice() * 2)), { dir: 1 });
}

function shelf(route: CatRoute, p: string, count: number, r: number, face: CatPoint): CatCrashDone | null {
  const { land } = route, spot = land.shelves.find((one) => one.id === p), dice = catDice(r);
  if (!spot || !route.goto(spot, 'run')) return null;
  const flat = spot.dir === 0 || spot.dir === 4, mate = land.shelves.find((one) => one.prop === spot.prop && one.id !== spot.id), side = mate ? Math.sign(flat ? mate.x - spot.x : mate.z - spot.z) || 1 : 1;
  const book = flat ? { x: spot.x + side * 0.6, z: spot.z } : { x: spot.x, z: spot.z + side * 0.6 }, dir = catDirOf(book.x - spot.x, book.z - spot.z, spot.dir);
  route.act('gaze', 1200, { dir: catDirOf(face.x - spot.x, face.z - spot.z, spot.dir), opts: { up: -0.16, eyes: { open: 1, pupil: 1.06 } } });
  const beats: number[] = [];
  for (let i = 0, at = 900, gap = 620; i < count; i++) { beats.push(Math.round(at)); at += gap; gap *= 0.62 + dice() * 0.2; }
  const t0 = route.t, last = beats[beats.length - 1];
  route.act('tap', last + 500, { dir, tap: { key: `crash.${r}`, desk: spot.prop, beats, r, books: true } });
  route.act('peek', 1600, { dir: spot.dir });
  if (dice() < 0.5) route.act('groom', 5200, { dir: spot.dir }); else route.act('belly', 26000, { dir: spot.dir === 4 ? 4 : 1 });
  const [fx, fz] = CAT_STEP[spot.dir];
  return { hits: beats.map((at, i) => ({ at: t0 + at, x: book.x + fx * 0.12, z: book.z + fz * 0.12, y: spot.y + (count - 1 - i) * 0.165 })), swept: null };
}

function stare(route: CatRoute, p: string, count: number, r: number, face: CatPoint): CatCrashDone | null {
  const spot = route.land.by.desk.find((one) => one.id === p), dice = catDice(r);
  if (!spot || !route.goto(spot, 'run')) return null;
  const toward = catDirOf(face.x - spot.x, face.z - spot.z, spot.dir), beats = Array.from({ length: count }, (_, i) => Math.round(1500 + i * 1450 + dice() * 300)), t0 = route.t;
  route.act('tap', beats[count - 1] + 900, { dir: toward, tap: { key: `crash.${r}`, desk: spot.prop, beats, r, stare: true } });
  route.act('gaze', 2600, { dir: toward, opts: { up: 0.18 } });
  if (dice() < 0.5) route.act('groom', 5200, { dir: 1 }); else route.act('loaf', 14000, { dir: toward, opts: { awake: 1 } });
  const desk = route.land.desks.find((one) => one.id === spot.prop) as CatDesk, [dx, dz] = CAT_STEP[toward];
  // 치는 물건은 보는 쪽 앞발이 닿는 자리에 하나씩 놓여 있던 것으로 본다.
  return { hits: beats.map((at, i) => ({ at: t0 + at, x: Math.min(desk.x1 - 0.06, Math.max(desk.x0 + 0.06, spot.x + dx * 0.5 + (i % 2 ? 0.12 : -0.08))), z: Math.min(desk.z1 - 0.06, Math.max(desk.z0 + 0.06, spot.z + dz * 0.4 + (i % 3) * 0.08)), y: desk.y })), swept: null };
}

/** 책상 위 한 물건을 칠 때 고양이가 설 자리: 물건의 곁(책상을 따라 0.42칸), 윗면 안. */
export function catBesideThing(desk: CatDesk, at: CatPoint, r: number): CatPoint & { dir: CatDir } {
  const wide = desk.x1 - desk.x0 >= desk.z1 - desk.z0, low = wide ? desk.x0 : desk.z0, high = wide ? desk.x1 : desk.z1, a = wide ? at.x : at.z;
  let way = catDraw(r, 'side') < 0.5 ? 1 : -1;
  if (a - way * 0.42 < low + 0.12 || a - way * 0.42 > high - 0.12) way = -way;
  const [fx, fz] = CAT_STEP[desk.front], mine = Math.min(high - 0.1, Math.max(low + 0.1, a - way * 0.42)), side = (wide ? (desk.z0 + desk.z1) / 2 + fz * 0.2 : (desk.x0 + desk.x1) / 2 + fx * 0.2);
  const spot = wide ? { x: mine, z: side } : { x: side, z: mine };
  return { ...spot, dir: catDirOf(at.x - spot.x, at.z - spot.z, wide ? (way > 0 ? 2 : 6) : way > 0 ? 0 : 4) };
}

/** 줄과 자리가 그 책상 위인가. */
export const catDeskOf = (land: CatLand, id: string): CatDesk | null => land.desks.find((desk) => desk.id === id) ?? null;
export const catSpotOf = (land: CatLand, id: string | undefined): CatSpot | null => (id ? land.spots.find((spot) => spot.id === id) ?? null : null);
