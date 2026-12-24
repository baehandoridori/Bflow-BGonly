/**
 * 고양이가 다니는 땅 — 배치에서 갈 수 있는 바닥, 쉬는 자리, 책상 줄, 길을 뽑는다. three 도 DOM 도 시계도 없다.
 *
 * 모든 PC 가 같은 배치에서 같은 답을 내야 하므로 넣는 것은 배치(방 · 벽붙이 · 가구 · 벽의 재질)와 '오르지 않을 책상의 주인'뿐이다.
 * 자리마다 바뀌지 않는 이름(가구 id 와 번호, 바닥은 칸의 좌표)이 있다: 시간표는 `씨앗 + 이름` 의 난수가 가장 높은 자리를 고르므로, 가구 하나를
 * 옮겨도 그 가구가 끼지 않은 시간표는 그대로다(catDay.ts).
 *
 * 땅은 사람과 같은 칸 지도에서 **가장 넓게 이어진 덩어리**다: 문으로 이어진 테라스는 저절로 들어오고, 떨어진 테라스와 갇힌 칸은 빠진다.
 * 올라앉는 자리의 높이와 넓이는 render/officeFurnitureMesh.ts 가 쌓는 상자의 윗면이다(가구의 모양을 바꾸면 PERCH 의 숫자도 맞춘다).
 */
import type { OfficeLayout, OfficeProp, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { officeMyDeskOf } from '../domain/officeDeskTop.ts';
import { officeFurniture, officeFurnitureSolids, officePropOption, officePropPoint, officePropRect, officePropTop, officeSeats } from '../domain/officeFurniture.ts';
import { buildOfficeGrid, officeHits, officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid, OfficeSolid } from '../domain/officeGrid.ts';
import { findOfficePath, officeCanStep } from '../domain/officePath.ts';
import { OFFICE_INDOOR, OFFICE_RAIL_CLEAR, officeSpaceOfRoom, officeSpaces, officeWallLooksShown } from '../domain/officeSpaces.ts';
import type { OfficeSpaces } from '../domain/officeSpaces.ts';
import type { OfficeSeat } from '../domain/officeFurniture.ts';
import { officeWallEdgeKey, officeWallEdgeStands, officeWallLookClear } from '../domain/officeWallSkins.ts';
import { CAT_CRATE } from './catCrate.ts';
import type { CatCrate } from './catCrate.ts';
import { catFar } from './catDice.ts';
import { catPanes } from './catSun.ts';
import type { CatPane } from './catSun.ts';

/** 보는 쪽(세계): 0 남(+z) · 1 남동 · 2 동 · 3 북동 · 4 북 · 5 북서 · 6 서 · 7 남서. 그림의 여덟 방향과 같은 번호다(시점을 돌리면 그릴 때 옮긴다). */
export type CatDir = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export interface CatPoint { x: number; z: number }

/** (dx, dz) 쪽을 보는 번호. 삼각함수 없이 기울기로 가른다(tan 22.5도 = 0.4142…). 움직이지 않았으면 fallback. */
export function catDirOf(dx: number, dz: number, fallback: CatDir = 0): CatDir {
  const ax = Math.abs(dx), az = Math.abs(dz);
  if (ax < 1e-6 && az < 1e-6) return fallback;
  const slim = 0.41421356;
  if (ax <= az * slim) return dz > 0 ? 0 : 4;
  if (az <= ax * slim) return dx > 0 ? 2 : 6;
  return dx > 0 ? (dz > 0 ? 1 : 3) : (dz > 0 ? 7 : 5);
}
const HALF = 0.70710678;
/** 번호의 쪽(길이 1). */
export const CAT_STEP: ReadonlyArray<readonly [number, number]> = [[0, 1], [HALF, HALF], [1, 0], [HALF, -HALF], [0, -1], [-HALF, -HALF], [-1, 0], [-HALF, HALF]];
const FRONT: Readonly<Record<'D' | 'R' | 'U' | 'L', CatDir>> = { D: 0, R: 2, U: 4, L: 6 };
/** 사람의 네 방향을 고양이의 번호로. */
export const catDirOfFacing = (dir: 'D' | 'R' | 'U' | 'L'): CatDir => FRONT[dir];

/**
 * 자리의 갈래: 바닥 · 러그 · 푹신한 곳(소파) · 높은 곳(책장 · 수납장 · 냉장고) · 탁자 · 책상 · 수조 앞 · 테라스 난간 곁 · 테라스 벤치 · 창가 ·
 * 상자 안(그날의 상자 — catCrate.ts). 뒤의 여섯은 저마다의 버릇에서만 고른다(CatLand.spots 에 없다): 볕(catSun.ts) · 키보드 위 · 주인 있는 의자 ·
 * 러닝머신 뒤의 바닥 · 러닝머신의 벨트 · 냉장고 앞.
 */
export type CatSpotKind = 'floor' | 'rug' | 'soft' | 'high' | 'table' | 'desk' | 'tank' | 'rail' | 'bench' | 'window' | 'box' | 'sun' | 'keys' | 'chair' | 'mill' | 'belt' | 'cold';

export interface CatSpot {
  /** 바뀌지 않는 이름. */
  id: string;
  kind: CatSpotKind;
  /** 앉는 자리와 높이. */
  x: number; z: number; y: number;
  /** 뛰어오르기 앞에 서는 바닥(바닥의 자리면 그 자리). 사람이 앉아 있으면 여기에 앉는다. */
  stand: CatPoint;
  /** 앉아서 보는 쪽. */
  dir: CatDir;
  room: number; space: number;
  /** 가구 id(바닥이면 ''). */
  prop: string;
  /** 사람이 앉는 자리와 겹치면 그 자리의 id: 누가 앉아 있으면 고양이는 stand 에 앉는다. 러닝머신이면 CAT_GYM 과 가구의 id. */
  seat?: string;
  /** 화면에 쓰는 말("소파", "책장 위", "테라스"). */
  say: string;
  /** 볕 자리: 어느 창의 볕인지(이름) · 창이 난 벽 · 벽에서 한 칸 멀어질 때마다 옆으로 밀리는 만큼 · 볕 조각의 너비(칸). */
  ray?: { pane: string; side: OfficeWallSide; lean: number; wide: number };
  /** 고양이의 가구: 캣타워 · 도넛 방석. */
  bed?: 'tower' | 'donut';
  /** 자리를 고를 때 난수에 더하는 값(고양이의 가구는 더 자주 고른다). */
  lure?: number;
  /** 한 번에 오르지 않고 먼저 딛는 자리(캣타워의 꼭대기). */
  via?: CatPoint & { y: number };
}

/** 캣타워 하나(가구의 좌표를 세계로 옮긴 것). */
export interface CatTower {
  id: string;
  /** 앞이 보는 쪽. */
  dir: CatDir;
  /** 매달린 공을 치는 바닥과, 공의 줄이 매인 곳. */
  bat: CatPoint; ball: CatPoint & { y: number };
  /** 밑동의 구멍 앞 바닥과 구멍 속(바닥 아래로 내려앉아 머리만 보인다). */
  door: CatPoint; den: CatPoint & { y: number };
}

/** 올라갈 수 있는 책상 하나. */
export interface CatDesk {
  id: string; prop: OfficeProp;
  /** 이 책상의 주인(자리의 주인 칸). 없으면 null. */
  owner: string | null;
  y: number; x0: number; z0: number; x1: number; z1: number;
  /** 앉는 쪽(앞)이 보는 방향. */
  front: CatDir;
  /** 오르기 앞에 서는 바닥. */
  stand: CatPoint;
  room: number; space: number;
  /** 주인의 의자(자리의 id). 없으면 null. */
  chair: string | null;
}

/** 한 사람의 책상: 쪽지를 물어다 줄 데. (x, z, y) 는 책상 윗면의 가운데, foot 은 그 앞의 바닥. */
export interface CatHomeDesk { owner: string; desk: string; x: number; z: number; y: number; foot: CatPoint }

/** 러닝머신에 누가 있는지 물을 때의 자리 이름: 이 글자 뒤에 가구의 id. */
export const CAT_GYM = 'gym:';

/** 곧은 길 하나: 거쳐 갈 점들(출발점도 든다)과 그때까지의 거리. */
export interface CatPath { points: readonly CatPoint[]; at: readonly number[]; far: number }

export interface CatLand {
  grid: OfficeGrid; spaces: OfficeSpaces;
  /** 갈 수 있는 칸이 하나라도 있나. 없으면 고양이를 그리지 않는다. */
  alive: boolean;
  /** 보통의 쉬는 자리들. */
  spots: readonly CatSpot[];
  /** 갈래마다의 자리들(버릇에서만 고르는 자리까지. 볕은 시각에 따라 달라 여기 없다). */
  by: Readonly<Record<CatSpotKind, readonly CatSpot[]>>;
  /** 볕이 드는 창들. */
  panes: readonly CatPane[];
  desks: readonly CatDesk[];
  /** 사람마다의 책상(우편). '장난 받지 않기'를 켠 사람의 것도 있다: 거기에는 오르지 않고 앞 바닥에서 붙인다. */
  homes: readonly CatHomeDesk[];
  /** 사람이 앉는 자리(무릎에 오를 때). */
  seats: readonly OfficeSeat[];
  /** 책장(우당탕탕의 책 밀기). */
  shelves: readonly CatSpot[];
  /** 수조들: 가구 id 와 유리의 가운데. */
  tanks: ReadonlyArray<{ id: string; x: number; z: number }>;
  /** 캣타워들. 아기 고양이가 공을 치고 구멍에 숨는다. */
  towers: readonly CatTower[];
  /** 문의 가운데들 · 벽이나 가구에 붙은 실내의 빈칸들(상자를 둘 곳). */
  doors: readonly CatPoint[];
  nooks: ReadonlyArray<CatPoint & { id: string; room: number }>;
  /** 그날의 상자(catCrate.ts 의 catToday 가 더한다). 없는 날이면 null. */
  crate: CatCrate | null;
  /** 같은 배치에 상자 하나를 더한 땅. */
  with(crate: CatCrate): CatLand;
  /** 걸어서 나갈 수 있는 테라스가 있나. */
  deck: boolean;
  /** 그 칸이 고양이의 땅인가. */
  ground(cx: number, cz: number): boolean;
  /** 가장 가까운 땅(칸 가운데). 같은 방의 칸이 먼저다(벽 너머로 뛰어내리지 않게). */
  near(x: number, z: number, most?: number): CatPoint | null;
  /** 두 바닥을 잇는 길. 닿지 않으면 null. */
  path(from: CatPoint, to: CatPoint): CatPath | null;
  /** 몸을 둘 수 있는 곳인가(벽 · 가구에 닿지 않는다). */
  clear(x: number, z: number): boolean;
  /** a 에서 b 까지 곧게 갈 수 있나(양 끝은 보지 않는다). */
  straight(a: CatPoint, b: CatPoint): boolean;
  /** 보통의 시점(남쪽에서 내려다본다)에서 그 바닥이 방 사이의 벽에 가리나. 쉬는 자리와 상자는 그런 데에 두지 않는다. */
  veiled(x: number, z: number): boolean;
  space(x: number, z: number): number;
}

/** 템플릿 좌표의 윗면: 높이, 앉는 자리들(가운데가 원점, +z 앞), 갈래, 화면에 쓰는 말. */
interface Perch { y: number; at: ReadonlyArray<readonly [number, number]>; kind: CatSpotKind; say: string; bed?: 'donut'; lure?: number }
const PERCH: Readonly<Record<string, Perch>> = {
  sofa: { y: 0.42, at: [[-0.86, 0.14], [0.86, 0.14]], kind: 'soft', say: '소파' },
  sofa2: { y: 0.42, at: [[-0.42, 0.14], [0.42, 0.14]], kind: 'soft', say: '소파' },
  armchair: { y: 0.42, at: [[0, 0.14]], kind: 'soft', say: '1인 소파' },
  bench: { y: 0.43, at: [[-0.45, 0.1], [0.45, 0.1]], kind: 'bench', say: '벤치' },
  shelf: { y: 2.2, at: [[-0.35, 0], [0.35, 0]], kind: 'high', say: '책장 위' },
  cabinet: { y: 0.85, at: [[0.45, 0]], kind: 'high', say: '수납장 위' },
  fridge: { y: 1.9, at: [[0, 0.06]], kind: 'high', say: '냉장고 위' },
  showcase: { y: 1.9, at: [[0, 0.06]], kind: 'high', say: '음료 냉장고 위' },
  meetingtable: { y: 0.77, at: [[0, 0.1]], kind: 'table', say: '회의 테이블 위' },
  lowtable: { y: 0.36, at: [[0, 0.05]], kind: 'table', say: '낮은 탁자 위' },
  table: { y: 0.42, at: [[0, 0.05]], kind: 'table', say: '탁자 위' },
  catbed: { y: 0.1, at: [[0, 0.03]], kind: 'soft', say: '도넛 방석', bed: 'donut', lure: 0.5 },
};
/** 캣타워(가구의 좌표): 꼭대기와 가운데 칸, 앞에 서는 바닥, 매달린 공과 그것을 치는 바닥, 밑동의 구멍. 그림은 render/officeFurnitureMesh.ts 의 cattower 다. */
const TOWER = { top: [-0.48, 2.21, -0.04], mid: [0.42, 1.1, 0.02], foot: [-0.5, 1], bat: [-1.12, 0.76], ball: [-0.82, 2.05, 0.3], door: [0.42, 1.05], den: [0.42, -0.18, 0.36], lure: [0.55, 0.3] } as const;
const KINDS: readonly CatSpotKind[] = ['floor', 'rug', 'soft', 'high', 'table', 'desk', 'tank', 'rail', 'bench', 'window', 'box', 'sun', 'keys', 'chair', 'mill', 'belt', 'cold'];
/** 키보드가 놓인 줄(책상의 좌표) · 의자의 앉는 높이 · 러닝머신에서 뛰는 자리와 벨트의 높이, 뒤로 실려 나와 닿는 바닥(가구의 좌표). */
const KEYS_Z = 0.15, CHAIR_Y = 0.48, MILL = { run: -0.12, y: 0.17, foot: 1.42 } as const;
/** 방 사이의 벽은 북쪽으로 이만큼(칸)의 바닥을 가린다. */
const VEIL = 2;
/** 가구 곁의 바닥은 가구의 네모에서 이만큼 안에서 찾는다(칸). */
const BESIDE = 1.55;
/** 둘레의 여덟 칸(차례로 한 바퀴): 동 · 남동 · 남 · 남서 · 서 · 북서 · 북 · 북동. */
const RING: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
/** 담아 두는 길의 수. */
const PATHS = 400;

export function buildCatLand(layout: Pick<OfficeLayout, 'rooms' | 'wallItems' | 'props' | 'wallSkins'>, refused: ReadonlySet<string> = new Set(), crate: CatCrate | null = null): CatLand {
  const box = crate && { x0: crate.x - CAT_CRATE.half, z0: crate.z - CAT_CRATE.deep, x1: crate.x + CAT_CRATE.half, z1: crate.z + CAT_CRATE.deep };
  const { props } = layout, solids = officeFurnitureSolids(props), grid = buildOfficeGrid(layout, box ? [...solids, box] : solids), spaces = officeSpaces(grid), { x0, z0, w, d } = grid;
  const index = (cx: number, cz: number) => (cz - z0) * w + (cx - x0);

  // 걸어서 이어진 칸의 묶음 가운데 가장 큰 것. 크기가 같으면 앞선 칸이 든 것이다.
  const group = new Int32Array(w * d).fill(-1);
  let main = -1, most = 0, groups = 0;
  for (let start = 0; start < w * d; start++) {
    if (group[start] !== -1 || !grid.walkable[start]) continue;
    const id = groups++, queue = [start];
    group[start] = id;
    for (let head = 0; head < queue.length; head++) {
      const cx = x0 + queue[head] % w, cz = z0 + Math.floor(queue[head] / w);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < x0 || nz < z0 || nx >= x0 + w || nz >= z0 + d || group[index(nx, nz)] !== -1 || !officeCanStep(grid, cx, cz, dx, dz)) continue;
        group[index(nx, nz)] = id;
        queue.push(index(nx, nz));
      }
    }
    if (queue.length > most) { most = queue.length; main = id; }
  }
  const ground = (cx: number, cz: number) => cx >= x0 && cz >= z0 && cx < x0 + w && cz < z0 + d && main >= 0 && group[index(cx, cz)] === main;
  const roomAt = (x: number, z: number) => officeRoomAt(grid, Math.floor(x), Math.floor(z));

  // 칸마다 곁의 가구만 모아 둔다: 길을 곧게 펴며 수천 번 묻는다.
  const bare: OfficeGrid = { ...grid, solids: [] }, close: Array<OfficeSolid[] | undefined> = new Array(w * d);
  for (const solid of grid.solids) {
    for (let cz = Math.floor(solid.z0 - 0.4); cz <= Math.floor(solid.z1 + 0.4); cz++) for (let cx = Math.floor(solid.x0 - 0.4); cx <= Math.floor(solid.x1 + 0.4); cx++) {
      if (cx >= x0 && cz >= z0 && cx < x0 + w && cz < z0 + d) (close[index(cx, cz)] ??= []).push(solid);
    }
  }
  const BODY = 0.24;
  const clear = (x: number, z: number): boolean => {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (cx < x0 || cz < z0 || cx >= x0 + w || cz >= z0 + d || officeHits(bare, x, z, BODY)) return false;
    for (const s of close[index(cx, cz)] ?? []) if (x > s.x0 - BODY && x < s.x1 + BODY && z > s.z0 - BODY && z < s.z1 + BODY) return false;
    return true;
  };
  const straight = (a: CatPoint, b: CatPoint): boolean => {
    const steps = Math.max(1, Math.ceil(catFar(a.x, a.z, b.x, b.z) / 0.22));
    for (let i = 1; i < steps; i++) if (!clear(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps)) return false;
    return true;
  };

  const near = (x: number, z: number, limit = Infinity): CatPoint | null => {
    let best: CatPoint | null = null, far = Infinity;
    const room = officeRoomAt(grid, Math.floor(x), Math.floor(z));
    const reach = Number.isFinite(limit) ? Math.ceil(limit) + 1 : Math.max(w, d);
    const lowX = Math.max(x0, Math.floor(x) - reach), highX = Math.min(x0 + w - 1, Math.floor(x) + reach), lowZ = Math.max(z0, Math.floor(z) - reach), highZ = Math.min(z0 + d - 1, Math.floor(z) + reach);
    for (let cz = lowZ; cz <= highZ; cz++) for (let cx = lowX; cx <= highX; cx++) {
      if (!ground(cx, cz)) continue;
      const far0 = catFar(x, z, cx + 0.5, cz + 0.5), at = far0 + (room < 0 || officeRoomAt(grid, cx, cz) === room ? 0 : 6);
      if (far0 <= limit && at < far) { far = at; best = { x: cx + 0.5, z: cz + 0.5 }; }
    }
    return best;
  };

  const paths = new Map<string, CatPath | null>();
  const path = (from: CatPoint, to: CatPoint): CatPath | null => {
    const key = `${from.x},${from.z},${to.x},${to.z}`, had = paths.get(key);
    if (had !== undefined) return had;
    const cells = ground(Math.floor(to.x), Math.floor(to.z)) ? findOfficePath(grid, from.x, from.z, Math.floor(to.x), Math.floor(to.z)) : null;
    let made: CatPath | null = null;
    if (cells) {
      const raw = [{ x: from.x, z: from.z }, ...cells];
      // 마지막 칸의 가운데 대신 가려던 자리에 선다(닿을 수 있을 때만 — 자리는 모두 칸의 가운데라 보통 같다). 앞 칸에서 곧게 갈 수 없으면 그 칸의 가운데를 거친다.
      if (raw.length > 1 && clear(to.x, to.z)) { if (straight(raw[raw.length - 2], to)) raw.pop(); raw.push({ x: to.x, z: to.z }); }
      const points = [raw[0]], at = [0];
      for (let i = 0; i < raw.length - 1;) {
        let next = i + 1;
        for (let far = Math.min(raw.length - 1, i + 18); far > next; far--) if (straight(raw[i], raw[far])) { next = far; break; }
        const a = raw[i], b = raw[next], step = catFar(a.x, a.z, b.x, b.z);
        if (step > 1e-6) { points.push(b); at.push(at[at.length - 1] + step); }
        i = next;
      }
      made = { points, at, far: at[at.length - 1] };
    }
    if (paths.size >= PATHS) paths.delete(paths.keys().next().value as string);
    paths.set(key, made);
    return made;
  };

  // 화장실(변기가 있는 방)은 자리로 고르지 않는다.
  const closed = new Set<number>();
  for (const prop of props) if (prop.kind === 'toilet') { const rect = officePropRect(prop); if (rect) closed.add(roomAt((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2)); }

  const looks = officeWallLooksShown(grid, layout.wallItems, layout.wallSkins);
  const veiled = (x: number, z: number): boolean => {
    const cx = Math.floor(x);
    for (let line = Math.floor(z) + 1; line - z < VEIL; line++) {
      // 바깥벽은 낮은 턱으로만 그려지고, 맑은 유리와 난간은 뒤가 보인다.
      if (officeWallEdgeStands(grid, 'h', line, cx)) return officeRoomAt(grid, cx, line) >= 0 && !officeWallLookClear(looks.get(officeWallEdgeKey('h', line, cx)) ?? null);
    }
    return false;
  };
  /** 난간에서 떨어진 거리(가장 가까운 난간까지, 세 칸까지만 본다)와 그 난간이 있는 쪽. */
  const railOf = (cx: number, cz: number): { far: number; dir: CatDir } | null => {
    let best: { far: number; dir: CatDir } | null = null;
    for (const [dx, dz, dir] of [[0, 1, 0], [1, 0, 2], [0, -1, 4], [-1, 0, 6]] as const) for (let n = 0; n < 3; n++) {
      const x = cx + dx * n, z = cz + dz * n, key = dx ? officeWallEdgeKey('v', x + (dx > 0 ? 1 : 0), z) : officeWallEdgeKey('h', z + (dz > 0 ? 1 : 0), x);
      if (looks.get(key)?.kind === 'rail') { if (!best || n + 0.5 < best.far) best = { far: n + 0.5, dir }; break; }
      if (officeRoomAt(grid, x + dx, z + dz) !== officeRoomAt(grid, cx, cz)) break;
    }
    return best;
  };

  const spots: CatSpot[] = [];
  const beside = (rect: OfficeSolid, x: number, z: number): CatPoint | null => {
    const room = roomAt((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2);
    let best: CatPoint | null = null, score = Infinity;
    for (let cz = Math.floor(rect.z0 - BESIDE); cz <= Math.floor(rect.z1 + BESIDE); cz++) for (let cx = Math.floor(rect.x0 - BESIDE); cx <= Math.floor(rect.x1 + BESIDE); cx++) {
      if (!ground(cx, cz) || officeRoomAt(grid, cx, cz) !== room) continue;
      const px = cx + 0.5, pz = cz + 0.5, gx = Math.max(0, rect.x0 - px, px - rect.x1), gz = Math.max(0, rect.z0 - pz, pz - rect.z1);
      if (gx * gx + gz * gz > BESIDE * BESIDE) continue;
      const far = catFar(px, pz, x, z);
      if (far < score - 1e-9) { score = far; best = { x: px, z: pz }; }
    }
    return best;
  };
  const add = (spot: Omit<CatSpot, 'space'>, to = spots) => { if (!closed.has(spot.room)) to.push({ ...spot, space: officeSpaceOfRoom(spaces, spot.room) }); };
  /** 버릇에서만 고르는 자리들 · 벽에 가려 잘 보이지 않는 자리들(다른 자리가 하나도 없을 때만 쓴다). */
  const odd: CatSpot[] = [], behind: CatSpot[] = [];

  const tanks: Array<{ id: string; x: number; z: number }> = [], towers: CatTower[] = [], desks: CatDesk[] = [], homes: CatHomeDesk[] = [], seats = officeSeats(props);
  const seatAt = (x: number, z: number): { seat?: string } => { const seat = seats.find((one) => catFar(one.x, one.z, x, z) < 0.4); return seat ? { seat: seat.id } : {}; };
  for (const prop of props) {
    const rect = officePropRect(prop), template = officeFurniture(prop.kind);
    if (!rect || !template) continue;
    const room = roomAt((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2), front = ([0, 2, 4, 6] as const)[prop.rot % 4], perch = PERCH[prop.kind];
    if (perch) perch.at.forEach(([lx, lz], n) => {
      const at = officePropPoint(prop, lx, lz), stand = at && beside(rect, at.x, at.z);
      if (!at || !stand) return;
      const outside = officeSpaceOfRoom(spaces, room) !== OFFICE_INDOOR;
      add({ id: `${prop.id}/${n}`, kind: perch.kind === 'bench' ? (outside ? 'bench' : 'soft') : perch.kind, x: at.x, z: at.z, y: perch.y, stand, dir: front, room, prop: prop.id, ...seatAt(at.x, at.z), ...(perch.bed ? { bed: perch.bed } : {}), ...(perch.lure ? { lure: perch.lure } : {}), say: outside ? `테라스 ${perch.say}` : perch.say });
    });
    if (prop.kind === 'cattower') {
      const spot = ([lx, y, lz]: readonly [number, number, number]) => { const at = officePropPoint(prop, lx, lz); return at && { x: at.x, z: at.z, y }; }, floor = ([lx, lz]: readonly [number, number]) => officePropPoint(prop, lx, lz);
      const top = spot(TOWER.top), mid = spot(TOWER.mid), foot = floor(TOWER.foot), stand = foot && beside(rect, foot.x, foot.z), bat = floor(TOWER.bat), ball = spot(TOWER.ball), door = floor(TOWER.door), den = spot(TOWER.den);
      if (top && mid && stand) [top, mid].forEach((at, n) => add({ id: `${prop.id}/${n}`, kind: 'high', ...at, stand, dir: front, room, prop: prop.id, bed: 'tower', lure: TOWER.lure[n], ...(n ? {} : { via: mid }), say: n ? '캣타워 가운데 칸' : '캣타워 꼭대기' }));
      if (bat && ball && door && den && clear(bat.x, bat.z) && clear(door.x, door.z) && roomAt(bat.x, bat.z) === room && roomAt(door.x, door.z) === room && !closed.has(room)) towers.push({ id: prop.id, dir: front, bat, ball, door, den });
    }
    if (prop.kind === 'rug') [[-0.7, -0.6], [0.7, -0.6], [0, 0.4], [-0.9, 1], [0.9, 1]].forEach(([lx, lz], n) => {
      const cx = Math.floor((rect.x0 + rect.x1) / 2 + lx), cz = Math.floor((rect.z0 + rect.z1) / 2 + lz);
      if (ground(cx, cz)) add({ id: `${prop.id}/${n}`, kind: 'rug', x: cx + 0.5, z: cz + 0.5, y: 0, stand: { x: cx + 0.5, z: cz + 0.5 }, dir: ([0, 1, 7, 0, 1] as const)[n], room: officeRoomAt(grid, cx, cz), prop: '', say: '러그 위' });
    });
    if (prop.kind === 'aquarium') {
      const glass = { id: prop.id, x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 };
      let any = false;
      // 유리 앞의 세 자리: 바로 앞 둘과 한 칸 물러난 가운데.
      [[-0.5, 1], [0.5, 1], [0.5, 2], [-0.5, 2]].forEach(([lx, lz], n) => {
        const at = officePropPoint(prop, lx, lz);
        if (!at || !ground(Math.floor(at.x), Math.floor(at.z)) || officeRoomAt(grid, Math.floor(at.x), Math.floor(at.z)) !== room) return;
        const x = Math.floor(at.x) + 0.5, z = Math.floor(at.z) + 0.5;
        any = true;
        add({ id: `${prop.id}/${n}`, kind: 'tank', x, z, y: 0, stand: { x, z }, dir: catDirOf(glass.x - x, glass.z - z), room, prop: '', say: '수족관 앞' });
      });
      if (any) tanks.push(glass);
    }
    if (prop.kind === 'treadmill') {
      // 조작판은 가구의 뒤쪽(-z)이고, 벨트는 앞(+z)으로 실어 낸다. 뒤에 내려설 바닥이 있을 때만.
      const foot = officePropPoint(prop, 0, MILL.foot), belt = officePropPoint(prop, 0, MILL.run), dir = ((front + 4) % 8) as CatDir, seat = CAT_GYM + prop.id;
      if (foot && belt && clear(foot.x, foot.z) && ground(Math.floor(foot.x), Math.floor(foot.z)) && roomAt(foot.x, foot.z) === room) {
        add({ id: `${prop.id}/mill`, kind: 'mill', ...foot, y: 0, stand: foot, dir, room, prop: '', seat, say: '러닝머신 뒤' }, odd);
        add({ id: `${prop.id}/belt`, kind: 'belt', ...belt, y: MILL.y, stand: foot, dir, room, prop: prop.id, seat, say: '러닝머신 위' }, odd);
      }
    }
    if (prop.kind === 'fridge' || prop.kind === 'showcase') {
      const at = officePropPoint(prop, 0, 1), cx = at && Math.floor(at.x), cz = at && Math.floor(at.z);
      if (cx !== null && cz !== null && ground(cx, cz) && officeRoomAt(grid, cx, cz) === room) add({ id: `${prop.id}/front`, kind: 'cold', x: cx + 0.5, z: cz + 0.5, y: 0, stand: { x: cx + 0.5, z: cz + 0.5 }, dir: ((front + 4) % 8) as CatDir, room, prop: '', say: '냉장고 앞' }, odd);
    }
  }
  // 책상: 자리의 주인 칸으로 주인을 안다. '장난 받지 않기'를 켠 사람의 책상에는 오르지 않는다.
  const owners = new Map<string, string>(), chairs = new Map<string, OfficeProp>();
  for (const chair of props) {
    const owner = chair.seat?.owner;
    if (!owner || [...owners.values()].includes(owner)) continue;
    const desk = officeMyDeskOf(props, chair.id, grid);
    if (desk && !owners.has(desk.id)) { owners.set(desk.id, owner); chairs.set(desk.id, chair); }
  }
  for (const prop of props) {
    if (prop.kind !== 'desk') continue;
    const top = officePropTop(prop), rect = officePropRect(prop), owner = owners.get(prop.id) ?? null, stand = rect && beside(rect, (rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2);
    if (!top || !rect || !stand) continue;
    const room = roomAt((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2);
    if (closed.has(room)) continue;
    if (owner) homes.push({ owner, desk: prop.id, x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, y: top.y, foot: stand });
    if (owner && refused.has(owner)) continue;
    const chair = chairs.get(prop.id), seat = chair && seats.find((one) => one.id === chair.id), place = chair && officePropRect(chair), aside = seat && place && beside(place, seat.x, seat.z);
    desks.push({ id: prop.id, prop, owner, y: top.y, x0: top.x0, z0: top.z0, x1: top.x1, z1: top.z1, front: FRONT[top.front], stand, room, space: officeSpaceOfRoom(spaces, room), chair: seat && aside ? seat.id : null });
    // 주인의 의자(자리 뺏기)와 모니터 앞의 키보드(그 위에 눕기).
    if (seat && aside) add({ id: `chair:${seat.id}`, kind: 'chair', x: seat.x, z: seat.z, y: CHAIR_Y, stand: aside, dir: FRONT[seat.face ?? 'D'], room, prop: seat.id, seat: seat.id, say: '의자 위' }, odd);
    const keys = officePropOption(prop, 'screens') > 0 ? officePropPoint(prop, 0, KEYS_Z) : null, under = keys && beside(rect, keys.x, keys.z);
    if (keys && under) add({ id: `${prop.id}/keys`, kind: 'keys', ...keys, y: top.y, stand: under, dir: FRONT[top.front], room, prop: prop.id, say: '키보드 위' }, odd);
    // 책상 위에 앉는 자리: 앞쪽의 두 끝.
    [-0.62, 0.62].forEach((lx, n) => {
      const at = officePropPoint(prop, lx, 0.2), foot = at && beside(rect, at.x, at.z);
      if (at && foot) add({ id: `${prop.id}/${n}`, kind: 'desk', x: at.x, z: at.z, y: top.y, stand: foot, dir: FRONT[top.front], room, prop: prop.id, say: '책상 위' });
    });
  }
  // 그날의 상자: 옆이나 앞의 바닥에서 뛰어든다.
  if (crate) {
    const cx = Math.floor(crate.x), cz = Math.floor(crate.z), room = roomAt(crate.x, crate.z), side = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([dx, dz]) => ground(cx + dx, cz + dz) && officeRoomAt(grid, cx + dx, cz + dz) === room);
    if (side) add({ id: 'box', kind: 'box', x: crate.x, z: crate.z, y: CAT_CRATE.floor, stand: { x: cx + side[0] + 0.5, z: cz + side[1] + 0.5 }, dir: 0, room, prop: 'box', say: '상자 안' });
  }
  // 바닥: 방마다의 빈칸. 문 앞과 테라스의 난간 바로 곁은 뺀다.
  const nooks: Array<CatPoint & { id: string; room: number }> = [];
  let deck = false;
  for (let cz = z0; cz < z0 + d; cz++) for (let cx = x0; cx < x0 + w; cx++) {
    if (!ground(cx, cz)) continue;
    const room = officeRoomAt(grid, cx, cz), space = officeSpaceOfRoom(spaces, room), spot = { x: cx + 0.5, z: cz + 0.5, y: 0, stand: { x: cx + 0.5, z: cz + 0.5 }, room, prop: '' };
    if (space !== OFFICE_INDOOR) {
      const rail = railOf(cx, cz);
      deck = true;
      if (rail && rail.far >= OFFICE_RAIL_CLEAR && rail.far < 2) add({ ...spot, id: `rail:${cx},${cz}`, kind: 'rail', dir: rail.dir, say: '테라스 난간 곁' });
      continue;
    }
    // 사방이 열린 칸만(가구 틈이나 문 자리에 자리 잡지 않게).
    const open = RING.map(([dx, dz]) => ground(cx + dx, cz + dz) && officeRoomAt(grid, cx + dx, cz + dz) === room);
    if (open[0] && open[2] && open[4] && open[6]) add({ ...spot, id: `floor:${cx},${cz}`, kind: 'floor', dir: ([0, 1, 7, 0] as const)[(cx * 5 + cz * 3 & 3)], say: '바닥' }, veiled(spot.x, spot.z) ? behind : spots);
    // 앞(보통의 시점에서 보이는 쪽)은 트이고 뒤나 옆이 막힌 칸. 이 칸을 막아도 둘레의 칸들이 서로 이어져 있어야 한다(좁은 길목을 막지 않게).
    else if (open[2] && !closed.has(room) && !veiled(spot.x, spot.z) && [0, 2, 4, 6].filter((i) => open[i] && !(open[i + 1] && open[(i + 2) % 8])).length <= 1) nooks.push({ x: cx + 0.5, z: cz + 0.5, id: `${cx},${cz}`, room });
  }
  // 창가: 실내에서 밖으로 난 창 바로 앞의 바닥.
  for (const item of layout.wallItems) {
    if (item.kind !== 'window') continue;
    const flat = item.side === 'N' || item.side === 'S', inward = item.side === 'N' || item.side === 'W' ? 0 : -1;
    for (let at = Math.ceil(item.from - 0.5); at < item.to; at++) {
      const cx = flat ? at : item.line + inward, cz = flat ? item.line + inward : at;
      if (!ground(cx, cz) || officeSpaceOfRoom(spaces, officeRoomAt(grid, cx, cz)) !== OFFICE_INDOOR) continue;
      add({ id: `window:${item.id}/${at}`, kind: 'window', x: cx + 0.5, z: cz + 0.5, y: 0, stand: { x: cx + 0.5, z: cz + 0.5 }, dir: ({ N: 4, S: 0, W: 6, E: 2 } as const)[item.side], room: officeRoomAt(grid, cx, cz), prop: '', say: '창가' }, veiled(cx + 0.5, cz + 0.5) ? behind : spots);
    }
  }
  if (!spots.length) spots.push(...behind);

  // 자리가 하나도 없는 작은 사무실: 아무 땅이나 하나는 있다.
  if (!spots.length && main >= 0) {
    const i = group.indexOf(main), cx = x0 + i % w, cz = z0 + Math.floor(i / w), room = officeRoomAt(grid, cx, cz);
    spots.push({ id: `floor:${cx},${cz}`, kind: 'floor', x: cx + 0.5, z: cz + 0.5, y: 0, stand: { x: cx + 0.5, z: cz + 0.5 }, dir: 0, room, space: officeSpaceOfRoom(spaces, room), prop: '', say: '바닥' });
  }

  const every = [...spots, ...odd], by = Object.fromEntries(KINDS.map((kind) => [kind, every.filter((spot) => spot.kind === kind)])) as Record<CatSpotKind, CatSpot[]>, panes = catPanes(grid, layout).filter((pane) => !closed.has(pane.room));
  const doors = layout.wallItems.filter((item) => item.kind === 'door' || item.kind === 'terrace').map(({ side, line, from, to }) => (side === 'N' || side === 'S' ? { x: (from + to) / 2, z: line } : { x: line, z: (from + to) / 2 }));
  return {
    grid, spaces, alive: main >= 0, spots, by, panes, desks, homes, seats, shelves: spots.filter((spot) => spot.kind === 'high' && spot.y > 2 && !spot.bed), tanks, towers, doors, nooks, crate, deck, ground, near, path, clear, straight, veiled,
    space: (x, z) => officeSpaceOfRoom(spaces, roomAt(x, z)), with: (one) => buildCatLand(layout, refused, one),
  };
}

/** 길의 처음에서 far 만큼 간 자리와 그때 보는 쪽. */
export function catAlong(path: CatPath, far: number): { x: number; z: number; dir: CatDir } {
  const { points, at } = path;
  if (points.length < 2) return { x: points[0].x, z: points[0].z, dir: 0 };
  let i = 1;
  while (i < points.length - 1 && at[i] < far) i++;
  const a = points[i - 1], b = points[i], long = at[i] - at[i - 1], k = long > 0 ? Math.min(1, Math.max(0, (far - at[i - 1]) / long)) : 1;
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dir: catDirOf(b.x - a.x, b.z - a.z) };
}

/** 그 자리(높이까지)에 있는 쉬는 자리. 없으면 null — 사람이 내려놓은 곳이거나 걷던 중이다. */
export function catSpotAt(land: CatLand, x: number, z: number, y = 0): CatSpot | null {
  const here = (spot: CatSpot) => Math.abs(spot.x - x) < 0.06 && Math.abs(spot.z - z) < 0.06 && Math.abs(spot.y - y) < 0.06;
  return land.spots.find(here) ?? (y > 0 ? [...land.by.keys, ...land.by.chair, ...land.by.belt].find(here) : undefined) ?? null;
}

/**
 * 사람 곁의 자리와 그 자리의 흠(칸 — 그만큼 더 걸어서라도 흠이 적은 자리로 간다). 보통의 시점(남쪽에서 본다)에서 그 사람의 그림에 가리지 않고 고양이의 얼굴이
 * 보이는 비스듬한 옆이 가장 좋고, 바로 등 뒤는 다른 데가 모두 막혔을 때뿐이다.
 */
const NEXT_TO: ReadonlyArray<readonly [number, number, number]> = [
  [0.9, -0.44, 0], [-0.9, -0.44, 0], [1, 0, 0.4], [-1, 0, 0.4], [HALF, -HALF, 1.6], [-HALF, -HALF, 1.6], [HALF, HALF, 2], [-HALF, HALF, 2], [0, 1, 2.6], [0, -1, 5],
];
/** 그 사람 곁에 설 자리: 갈 수 있는 곳 가운데 잘 보이고 from 에서 가까운 곳. 없으면 가까운 바닥. other 는 다른 고양이가 있는 데다(거기는 비킨다). */
export function catBeside(land: CatLand, who: CatPoint, from: CatPoint, far = 0.8, other: CatPoint | null = null): CatPoint | null {
  let best: CatPoint | null = null, score = Infinity;
  for (const [dx, dz, worse] of NEXT_TO) {
    const at = { x: Math.round((who.x + dx * far) * 100) / 100, z: Math.round((who.z + dz * far) * 100) / 100 }, d = catFar(at.x, at.z, from.x, from.z) + worse;
    if (d < score && (!other || catFar(at.x, at.z, other.x, other.z) > 0.62) && land.clear(at.x, at.z) && land.ground(Math.floor(at.x), Math.floor(at.z)) && land.space(at.x, at.z) === land.space(who.x, who.z)) { score = d; best = at; }
  }
  return best ?? land.near(who.x, who.z, 3);
}
