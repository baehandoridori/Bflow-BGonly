/**
 * 공간 편집의 규칙 — 바닥 깔기·걷어 내기와, 벽에 붙이는 것(문·창문·테라스 문·보드)의 자리. three 도 DOM 도 없다.
 *
 * 바닥
 *  - 네모를 끌어 깐다. 기본은 '이어 붙이기'다: 깔린 바닥에 닿게(또는 겹치게) 깔면 그 방이 넓어지고 벽이 생기지 않는다.
 *    방 안에서 끌기 시작했으면 그 방, 빈 곳에서 시작했으면 새로 깔린 칸이 닿은 방(둘 이상이면 끌기 시작한 칸에 가까운 쪽)에
 *    붙는다. 어느 바닥에도 닿지 않으면 새 방이다. '새 방으로'(mode: 'new')를 고르면 닿아 있어도 벽으로 나뉜 새 방이 된다.
 *    이미 바닥인 칸은 주인이 바뀌지 않는다.
 *  - 이미 나뉜 두 방은 officeRoomsMerge 로 합친다: 사이 벽이 없어지고 남기는 방의 이름과 색을 따른다. 그 벽에 붙어 있던
 *    문·보드는 설 벽이 없어져 함께 떼어지고, 가구와 내 자리는 그대로다. 저장된 배치를 읽을 때 저절로 합치지는 않는다.
 *  - 한 방이 바닥을 걷어 내 둘로 끊겨도 한 방이다(이름·색이 하나). 사이를 다시 이어 깔면 벽 없이 붙는다. 칸이 하나도 남지
 *    않은 방은 목록에서 빠진다.
 *  - 걷어 내면 그 위의 가구와, 설 벽이 없어진 벽붙이도 함께 지워진다(되돌리기 한 번으로 모두 돌아온다).
 *    사람이 서 있는 칸은 걷어 낼 수 없고, 바닥을 전부 걷어 낼 수도 없다.
 *  - 바뀐 방의 네모는 칸에서 다시 만든다(겹치지 않는 네모 몇 개). 벽은 자료에 없다 — 칸 지도(officeGrid.ts)가 계산한다.
 *
 * 벽에 붙이는 것
 *  - 문: 방과 방 사이의 벽에만. 칸에 딱 맞춰 한 칸씩 움직인다(반 칸 걸친 문은 뚫리지 않는다 — officeGrid.ts).
 *  - 창문·테라스 문: 바깥벽에만. 반 칸씩.
 *  - 보드(화이트보드·공지·일정표): 카메라를 마주 보는 북쪽 벽에만. 반 칸씩.
 *  - 화이트보드는 크기가 세 가지다(작게·보통·크게 — OFFICE_WHITEBOARD_SIZES). 붙일 때 고르고, 붙인 뒤에도 바꾼다.
 *    번호(id 의 숫자)는 비어 있는 가장 작은 수를 받는다 — 번호가 곧 그 보드의 그림이 저장되는 자리다(shared/officeBoards.ts).
 *  - 한 벽 구간 안에 통째로 들어가야 하고, 같은 벽 선의 다른 것과 겹치지 않는다.
 */
import {
  OFFICE_MAX_COORD, OFFICE_MAX_EXTENT, OFFICE_MAX_RECTS_PER_ROOM, OFFICE_MAX_ROOMS, OFFICE_WALL_HEIGHT,
} from '../../../shared/officeLayout.ts';
import type { OfficeRect, OfficeRoom, OfficeWallItem, OfficeWallItemKind, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { officeNextBoardNumber } from '../../../shared/officeBoards.ts';
import type { OfficeDeco, OfficeFloorPoint } from './officeDeco.ts';
import { OFFICE_FLOOR_SWATCHES, OFFICE_WALL_SWATCHES, officePropOnFloor } from './officeDeco.ts';
import { officeFurniture, officeFurnitureSolids } from './officeFurniture.ts';
import { OFFICE_BODY_RADIUS, buildOfficeGrid, officeDoorRun, officeNearestFree, officeRoomAt, officeWallRunAt } from './officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from './officeGrid.ts';
import { OFFICE_WINDOW_MAX_WIDTH, OFFICE_WINDOW_MIN_WIDTH, OFFICE_WINDOW_SHAPES, officeDecoPruneWallSkins, officeWallItemWith } from './officeWallSkins.ts';
import type { OfficeWindowForm } from '../../../shared/officeLayout.ts';
import { officeTurnAim, officeTurnPointBack, officeTurnWallItem } from './officeTurn.ts';
import type { OfficeTurn } from './officeTurn.ts';

const EPS = 1e-6;

// ─── 바닥 ───

/** 두 칸(끌기 시작한 칸과 지금 가리키는 칸)을 모서리로 하는 네모. */
export function officeCellRect(ax: number, az: number, bx: number, bz: number): OfficeRect {
  const x = Math.min(ax, bx), z = Math.min(az, bz);
  return { x, z, w: Math.abs(ax - bx) + 1, d: Math.abs(az - bz) + 1 };
}

/** 칸마다 어느 방의 바닥인지 적은 판. 없으면 -1. */
interface Canvas { x0: number; z0: number; w: number; d: number; cells: Int16Array }

/** 방들이 덮은 칸. 두 방이 겹치면 목록에서 앞선 방의 것이다(칸 지도와 같은 규칙). extra 는 판에 함께 담을 네모. */
function ownership(rooms: readonly OfficeRoom[], extra?: OfficeRect): Canvas {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  const cover = (r: OfficeRect) => { minX = Math.min(minX, r.x); minZ = Math.min(minZ, r.z); maxX = Math.max(maxX, r.x + r.w); maxZ = Math.max(maxZ, r.z + r.d); };
  for (const room of rooms) room.rects.forEach(cover);
  if (extra) cover(extra);
  if (!Number.isFinite(minX)) { minX = 0; minZ = 0; maxX = 1; maxZ = 1; }
  const w = maxX - minX, d = maxZ - minZ, cells = new Int16Array(w * d).fill(-1);
  rooms.forEach((room, index) => {
    for (const r of room.rects) for (let cz = r.z; cz < r.z + r.d; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
      const i = (cz - minZ) * w + (cx - minX);
      if (cells[i] < 0) cells[i] = index;
    }
  });
  return { x0: minX, z0: minZ, w, d, cells };
}

/**
 * 한 방의 칸들을 겹치지 않는 네모로 나눈다: 줄마다 이어진 칸을 한 토막으로 묶고, 바로 윗줄의 같은 폭 토막과 붙인다.
 * 네모를 끌어 만든 모양(ㄱ·ㄷ·ㅁ 꼴)은 몇 개로 끝난다.
 */
function rectsOf(canvas: Canvas, room: number): OfficeRect[] {
  const done: OfficeRect[] = [];
  let open: OfficeRect[] = [];
  for (let z = 0; z < canvas.d; z++) {
    const next: OfficeRect[] = [];
    for (let x = 0; x < canvas.w; x++) {
      if (canvas.cells[z * canvas.w + x] !== room) continue;
      let end = x + 1;
      while (end < canvas.w && canvas.cells[z * canvas.w + end] === room) end++;
      const above = open.find((r) => r.x === canvas.x0 + x && r.w === end - x);
      if (above) { above.d += 1; next.push(above); } else next.push({ x: canvas.x0 + x, z: canvas.z0 + z, w: end - x, d: 1 });
      x = end - 1;
    }
    for (const r of open) if (!next.includes(r)) done.push(r);
    open = next;
  }
  return [...done, ...open].sort((a, b) => a.z - b.z || a.x - b.x);
}

function isCellRect(rect: OfficeRect): boolean {
  return [rect.x, rect.z, rect.w, rect.d].every(Number.isInteger) && rect.w >= 1 && rect.d >= 1;
}

/** 새 방의 id 와 이름에 쓸 번호: 'room-숫자' 꼴 가운데 가장 큰 수의 다음. */
function nextRoomNumber(rooms: readonly OfficeRoom[]): number {
  let max = 0;
  for (const room of rooms) {
    const match = /^room-(\d{1,9})$/.exec(room.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return Math.max(max, rooms.length) + 1;
}

export const OFFICE_FLOOR_REFUSAL = {
  shape: '바닥을 깔 자리를 다시 끌어 주세요.',
  extent: `사무실은 가로세로 ${OFFICE_MAX_EXTENT}칸까지 넓힐 수 있어요.`,
  rooms: `방은 ${OFFICE_MAX_ROOMS}개까지 만들 수 있어요.`,
  complex: '방 모양이 너무 복잡해요. 네모를 크게 깔거나 걷어 내 모양을 단순하게 해 주세요.',
  covered: '이미 바닥이 깔린 자리예요.',
  bare: '걷어 낼 바닥이 없어요.',
  stander: '사람이 서 있는 자리의 바닥은 걷어 낼 수 없어요.',
  last: '바닥을 전부 걷어 낼 수는 없어요. 방이 하나는 있어야 해요.',
} as const;

/** 바닥을 까는 방식. join(기본): 닿은 방에 이어 붙인다. new: 닿아 있어도 벽으로 나뉜 새 방으로 깐다. */
export type OfficeFloorMode = 'join' | 'new';

export interface OfficeFloorPaintOptions {
  mode?: OfficeFloorMode;
  /** 끌기 시작한 칸. 빈 곳에서 시작해 두 방에 함께 닿았을 때 어느 방에 붙을지를 정한다(가까운 쪽). 없으면 네모의 첫 칸. */
  start?: { x: number; z: number };
}

export type OfficeFloorPaintResult =
  | {
    ok: true; deco: OfficeDeco;
    /** 넓어졌거나 새로 생긴 방의 번호. */
    room: number;
    /** 새 바닥을 받은 방들(room 이 맨 앞). 옆방을 건너가 깐 덩어리가 있을 때만 둘 이상이다. */
    joined: number[];
    created: boolean;
    /** 새로 깔린 칸 수. */
    cells: number;
    /** 설 벽이 없어져 함께 사라진 벽붙이 수. */
    lostItems: number;
    /** 새로 깔린 칸과 맞닿았지만 다른 방이라 사이에 벽이 선 방들의 번호. */
    walled: number[];
  }
  | { ok: false; reason: string };

/** 판 위의 칸들(번호)이 변을 맞댄 방마다: 맞닿은 변의 수와, start 칸에서 가장 가까운 맞닿은 칸까지의 걸음 수. */
function touching(canvas: Canvas, fresh: readonly number[], start: { x: number; z: number }): Map<number, { edges: number; distance: number }> {
  const found = new Map<number, { edges: number; distance: number }>();
  for (const i of fresh) {
    const x = i % canvas.w, z = (i - x) / canvas.w;
    const distance = Math.abs(canvas.x0 + x - start.x) + Math.abs(canvas.z0 + z - start.z);
    for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
      if (nx < 0 || nz < 0 || nx >= canvas.w || nz >= canvas.d) continue;
      const room = canvas.cells[nz * canvas.w + nx];
      if (room < 0) continue;
      const entry = found.get(room);
      if (entry) { entry.edges += 1; entry.distance = Math.min(entry.distance, distance); } else found.set(room, { edges: 1, distance });
    }
  }
  return found;
}

/** 판 위의 칸들(번호)을 변으로 이어진 덩어리로 나눈다. */
function patches(canvas: Canvas, cells: readonly number[]): number[][] {
  const left = new Set(cells), groups: number[][] = [];
  for (const seed of cells) {
    if (!left.delete(seed)) continue;
    const group = [seed];
    for (let k = 0; k < group.length; k++) {
      const i = group[k], x = i % canvas.w;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < canvas.w ? i + 1 : -1, i - canvas.w, i + canvas.w]) if (left.delete(j)) group.push(j);
    }
    groups.push(group);
  }
  return groups;
}

/**
 * 네모를 끌어 바닥을 깐다. 이미 바닥인 칸은 그대로 두고 빈칸만 깐다. fromRoom 은 끌기 시작한 칸의 방 번호(빈 곳이면 -1).
 *  - 이어 붙이기(기본): 방 안에서 시작했으면 그 방이 넓어진다. 빈 곳에서 시작했으면 새로 깔린 칸이 변을 맞댄 방에 붙는다 —
 *    둘 이상이면 끌기 시작한 칸에서 가까운 방(같으면 더 길게 맞닿은 방, 그래도 같으면 목록에서 앞선 방). 닿은 방이 없으면 새 방.
 *    새로 깔린 칸 가운데 그 방에 닿지 않는 덩어리(옆방을 건너가 깐 것)는 자기가 실제로 맞닿은 방에 붙는다 —
 *    '닿게 깐 바닥은 벽 없이 그 방'이라는 약속이 덩어리마다 지켜지고, 시작한 방의 떨어진 섬이 생기지 않는다.
 *  - 새 방으로(mode: 'new'): 어디서 시작했든 새로 깔린 칸이 새 방이 된다.
 */
export function officeFloorPaint(deco: OfficeDeco, rect: OfficeRect, fromRoom: number, options: OfficeFloorPaintOptions = {}): OfficeFloorPaintResult {
  const layout = deco.layout, rooms = layout.rooms;
  if (!isCellRect(rect)) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.shape };
  // 판을 만들기 전에 크기부터 본다(아주 먼 데를 가리킨 네모로 큰 판을 잡지 않게).
  let x0 = rect.x, z0 = rect.z, x1 = rect.x + rect.w, z1 = rect.z + rect.d;
  for (const room of rooms) for (const r of room.rects) { x0 = Math.min(x0, r.x); z0 = Math.min(z0, r.z); x1 = Math.max(x1, r.x + r.w); z1 = Math.max(z1, r.z + r.d); }
  if (x1 - x0 > OFFICE_MAX_EXTENT || z1 - z0 > OFFICE_MAX_EXTENT) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent };
  if (Math.max(Math.abs(x0), Math.abs(z0), Math.abs(x1), Math.abs(z1)) > OFFICE_MAX_COORD) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent };
  const canvas = ownership(rooms, rect);
  const fresh: number[] = [];
  for (let cz = rect.z; cz < rect.z + rect.d; cz++) for (let cx = rect.x; cx < rect.x + rect.w; cx++) {
    const i = (cz - canvas.z0) * canvas.w + (cx - canvas.x0);
    if (canvas.cells[i] < 0) fresh.push(i);
  }
  const cells = fresh.length;
  if (cells === 0) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.covered };
  const start = options.start ?? { x: rect.x, z: rect.z };
  const touched = touching(canvas, fresh, start);
  /** 맞닿은 방들 가운데 붙을 방: 끌기 시작한 칸에서 가까운 방(같으면 더 길게 맞닿은 방, 그래도 같으면 앞선 방). 없으면 새 방. */
  const nearest = (found: Map<number, { edges: number; distance: number }>): number => {
    let best: { edges: number; distance: number } | null = null, room = rooms.length;
    for (const [index, entry] of [...found].sort((a, b) => a[0] - b[0])) {
      if (!best || entry.distance < best.distance || (entry.distance === best.distance && entry.edges > best.edges)) { best = entry; room = index; }
    }
    return room;
  };
  let target = rooms.length;
  if (options.mode !== 'new') target = fromRoom >= 0 && fromRoom < rooms.length && touched.has(fromRoom) ? fromRoom : nearest(touched);
  const created = target === rooms.length;
  if (created && rooms.length >= OFFICE_MAX_ROOMS) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.rooms };
  // 덩어리마다 붙을 방을 정한다. 거의 늘 target 하나다. target 에 닿지 않는 덩어리(옆방을 건너가 깐 것)만 자기가 닿은 방으로 간다 —
  // 그것까지 target 의 것으로 두면 닿은 방과는 벽으로 갈리고 target 과는 떨어진 섬이 된다.
  const joined = [target], walledSet = new Set<number>(), assigned: Array<{ group: readonly number[]; room: number }> = [];
  for (const group of created ? [fresh] : patches(canvas, fresh)) {
    const near = created ? touched : touching(canvas, group, start);
    const room = created || near.has(target) || near.size === 0 ? target : nearest(near);
    if (!joined.includes(room)) joined.push(room);
    for (const other of near.keys()) if (other !== room) walledSet.add(other);
    assigned.push({ group, room });
  }
  for (const { group, room } of assigned) for (const i of group) canvas.cells[i] = room;
  const walled = [...walledSet].sort((a, b) => a - b);
  const rectsBy = new Map<number, OfficeRect[]>();
  for (const room of joined) {
    const rects = rectsOf(canvas, room);
    if (rects.length > OFFICE_MAX_RECTS_PER_ROOM) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.complex };
    rectsBy.set(room, rects);
  }
  let next: OfficeRoom[];
  if (created) {
    const n = nextRoomNumber(rooms);
    // 새 방은 옆방과 다른 견본색으로 시작한다(어디까지가 어느 방인지 바로 보이게). 색은 뒤에 바꿀 수 있다.
    const floor = OFFICE_FLOOR_SWATCHES[rooms.length % OFFICE_FLOOR_SWATCHES.length], wall = OFFICE_WALL_SWATCHES[rooms.length % OFFICE_WALL_SWATCHES.length];
    next = [...rooms, { id: `room-${n}`, name: `방 ${n}`, rects: rectsBy.get(target) ?? [], floor, wall }];
  } else {
    next = rooms.map((room, index) => { const rects = rectsBy.get(index); return rects ? { ...room, rects } : room; });
  }
  // 바깥벽이 방 사이 벽으로 바뀌면 거기 붙어 있던 창문은 설 자리를 잃는다.
  const relaid = buildOfficeGrid({ rooms: next, wallItems: layout.wallItems }), kept = officePruneWallItems(relaid, layout.wallItems);
  return {
    ok: true, room: target, joined, created, cells, lostItems: layout.wallItems.length - kept.length, walled,
    // 벽이 없어진 변에 적혀 있던 재질도 지운다(그 자리에 벽이 다시 생겨도 옛 재질이 되살아나지 않게).
    deco: officeDecoPruneWallSkins({ ...deco, layout: { ...layout, rooms: next, wallItems: kept } }, relaid),
  };
}

/** 이 방과 맞닿은(칸의 변을 나눠 가진) 다른 방들의 번호. 모서리만 닿은 방은 세지 않는다. */
export function officeRoomNeighbors(rooms: readonly OfficeRoom[], index: number): number[] {
  const canvas = ownership(rooms), found = new Set<number>();
  const pair = (a: number, b: number) => { if (a >= 0 && b >= 0 && a !== b) { if (a === index) found.add(b); else if (b === index) found.add(a); } };
  for (let z = 0; z < canvas.d; z++) for (let x = 0; x < canvas.w; x++) {
    const here = canvas.cells[z * canvas.w + x];
    if (x + 1 < canvas.w) pair(here, canvas.cells[z * canvas.w + x + 1]);
    if (z + 1 < canvas.d) pair(here, canvas.cells[(z + 1) * canvas.w + x]);
  }
  return [...found].sort((a, b) => a - b);
}

export const OFFICE_MERGE_REFUSAL = {
  pick: '합칠 방을 다시 골라 주세요.',
  apart: '맞닿아 있는 방끼리만 합칠 수 있어요.',
} as const;

export type OfficeRoomsMergeResult =
  | { ok: true; deco: OfficeDeco; /** 합쳐진 방의 번호(새 목록에서). */ room: number; /** 옮겨 온 칸 수. */ cells: number; /** 사이 벽이 없어져 함께 떼어진 벽붙이 수. */ lostItems: number }
  | { ok: false; reason: string };

/**
 * 맞닿은 두 방을 하나로 합친다: absorb 방의 칸이 keep 방의 것이 되고 사이의 벽이 없어진다.
 *  - 이름·바닥색·벽색·id 는 keep 방의 것을 따른다.
 *  - 사이 벽에 붙어 있던 문과 보드는 설 벽이 없어져 함께 떼어진다(되돌리기 한 번으로 돌아온다). 바깥벽의 창문은 그대로다.
 *  - 가구와 내 자리, 처음 서는 자리는 건드리지 않는다.
 * 합쳐진 방은 두 방 가운데 목록에서 앞선 자리에 놓인다(겹쳐 적힌 옛 배치에서도 칸의 주인이 바뀌지 않게).
 */
export function officeRoomsMerge(deco: OfficeDeco, keep: number, absorb: number): OfficeRoomsMergeResult {
  const layout = deco.layout, rooms = layout.rooms;
  if (!Number.isInteger(keep) || !Number.isInteger(absorb) || keep === absorb || !rooms[keep] || !rooms[absorb]) return { ok: false, reason: OFFICE_MERGE_REFUSAL.pick };
  if (!officeRoomNeighbors(rooms, keep).includes(absorb)) return { ok: false, reason: OFFICE_MERGE_REFUSAL.apart };
  const canvas = ownership(rooms);
  let cells = 0;
  for (let i = 0; i < canvas.cells.length; i++) if (canvas.cells[i] === absorb) { canvas.cells[i] = keep; cells += 1; }
  const rects = rectsOf(canvas, keep);
  if (rects.length > OFFICE_MAX_RECTS_PER_ROOM) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.complex };
  const at = Math.min(keep, absorb), next: OfficeRoom[] = [];
  rooms.forEach((room, index) => {
    if (index === at) next.push({ ...rooms[keep], rects });
    else if (index !== keep && index !== absorb) next.push(room);
  });
  const relaid = buildOfficeGrid({ rooms: next, wallItems: layout.wallItems }), wallItems = officePruneWallItems(relaid, layout.wallItems);
  return {
    ok: true, room: at, cells, lostItems: layout.wallItems.length - wallItems.length,
    // 없어진 사이 벽의 재질도 함께 지운다.
    deco: officeDecoPruneWallSkins({ ...deco, layout: { ...layout, rooms: next, wallItems } }, relaid),
  };
}

export type OfficeFloorEraseResult =
  | { ok: true; deco: OfficeDeco; /** 걷어 낸 칸 수. */ cells: number; /** 함께 지워진 가구·벽붙이·방의 수. */ lostProps: number; lostItems: number; lostRooms: number }
  | { ok: false; reason: string };

/**
 * 네모 안의 바닥을 걷어 낸다. 그 위의 가구, 설 벽이 없어진 벽붙이, 칸이 하나도 남지 않은 방이 함께 지워진다.
 * standers 는 서 있는 사람들의 자리 — 그 사람의 몸이 걸친 칸은 걷어 낼 수 없다.
 */
export function officeFloorErase(deco: OfficeDeco, rect: OfficeRect, standers: readonly OfficeFloorPoint[] = []): OfficeFloorEraseResult {
  const layout = deco.layout, rooms = layout.rooms;
  if (!isCellRect(rect)) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.shape };
  const canvas = ownership(rooms), touched = new Set<number>();
  const inRect = (cx: number, cz: number) => cx >= rect.x && cx < rect.x + rect.w && cz >= rect.z && cz < rect.z + rect.d;
  const at = (cx: number, cz: number) => (cx < canvas.x0 || cz < canvas.z0 || cx >= canvas.x0 + canvas.w || cz >= canvas.z0 + canvas.d ? -1 : canvas.cells[(cz - canvas.z0) * canvas.w + (cx - canvas.x0)]);
  for (const p of standers) {
    const r = OFFICE_BODY_RADIUS;
    for (let cz = Math.floor(p.z - r); cz <= Math.floor(p.z + r); cz++) for (let cx = Math.floor(p.x - r); cx <= Math.floor(p.x + r); cx++) {
      if (inRect(cx, cz) && at(cx, cz) >= 0) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.stander };
    }
  }
  let cells = 0;
  for (let cz = Math.max(rect.z, canvas.z0); cz < Math.min(rect.z + rect.d, canvas.z0 + canvas.d); cz++) {
    for (let cx = Math.max(rect.x, canvas.x0); cx < Math.min(rect.x + rect.w, canvas.x0 + canvas.w); cx++) {
      const i = (cz - canvas.z0) * canvas.w + (cx - canvas.x0);
      if (canvas.cells[i] < 0) continue;
      touched.add(canvas.cells[i]); canvas.cells[i] = -1; cells += 1;
    }
  }
  if (cells === 0) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.bare };
  // 겹쳐 적힌 옛 배치: 걷어 낸 자리를 네모로 덮고 있던 다른 방도 네모를 다시 적는다(그대로 두면 그 칸이 그 방의 바닥으로 되살아난다).
  rooms.forEach((room, index) => {
    if (room.rects.some((r) => r.x < rect.x + rect.w && r.x + r.w > rect.x && r.z < rect.z + rect.d && r.z + r.d > rect.z)) touched.add(index);
  });
  const next: OfficeRoom[] = [];
  for (const [index, room] of rooms.entries()) {
    if (!touched.has(index)) { next.push(room); continue; }
    const rects = rectsOf(canvas, index);
    if (rects.length > OFFICE_MAX_RECTS_PER_ROOM) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.complex };
    if (rects.length) next.push({ ...room, rects });
  }
  if (next.length === 0) return { ok: false, reason: OFFICE_FLOOR_REFUSAL.last };
  const bare = buildOfficeGrid({ rooms: next, wallItems: layout.wallItems });
  // 이 버전이 모르는 종류의 가구는 건드리지 않는다(sanitizeOfficeDeco 와 같은 까닭).
  const props = layout.props.filter((prop) => officeFurniture(prop.kind) === null || officePropOnFloor(bare, prop));
  const wallItems = officePruneWallItems(bare, layout.wallItems);
  const mySeat = deco.mySeat !== null && props.some((prop) => prop.id === deco.mySeat) ? deco.mySeat : null;
  // 처음 서는 자리의 바닥이 없어졌으면 가장 가까운 설 수 있는 칸으로 옮긴다.
  let spawn = layout.spawn;
  if (officeRoomAt(bare, Math.floor(spawn.x), Math.floor(spawn.z)) < 0) {
    const grid = buildOfficeGrid({ rooms: next, wallItems }, officeFurnitureSolids(props));
    const free = officeNearestFree(grid, spawn.x, spawn.z) ?? officeNearestFree(bare, spawn.x, spawn.z);
    if (free) spawn = { ...spawn, x: free.x, z: free.z };
  }
  return {
    ok: true, cells, lostProps: layout.props.length - props.length, lostItems: layout.wallItems.length - wallItems.length, lostRooms: rooms.length - next.length,
    deco: officeDecoPruneWallSkins({ layout: { ...layout, rooms: next, wallItems, props, spawn }, mySeat }, bare),
  };
}

// ─── 벽에 붙이는 것 ───

export interface OfficeWallItemShape {
  name: string;
  /** 새로 놓을 때의 폭(칸)과 높이. 이미 놓인 것은 자기 폭을 그대로 지킨다. */
  width: number;
  y0: number;
  y1: number;
  /** 벽을 따라 맞춰지는 간격(칸). 문은 한 칸, 나머지는 반 칸. */
  step: number;
}

export const OFFICE_WALL_ITEM_SHAPES: Readonly<Record<OfficeWallItemKind, OfficeWallItemShape>> = {
  door: { name: '문', width: 1, y0: 0, y1: 2.2, step: 1 },
  terrace: { name: '테라스 문', width: 1.5, y0: 0, y1: 2.4, step: 0.5 },
  window: { name: '창문', width: 2, y0: 1.05, y1: 2.4, step: 0.5 },
  whiteboard: { name: '화이트보드', width: 5, y0: 0.6, y1: 2.8, step: 0.5 },
  notice: { name: '공지 게시판', width: 2, y0: 1, y1: 2.5, step: 0.5 },
  calendar: { name: '일정표', width: 1.5, y0: 1, y1: 2.5, step: 0.5 },
};

/** 화이트보드의 크기 세 가지(칸). 보통(가로 5 · 세로 2.2)이 새로 붙일 때의 기본이다. */
export const OFFICE_WHITEBOARD_SIZES = {
  small: { name: '작게', width: 3.5, y0: 0.9, y1: 2.6 },
  normal: { name: '보통', width: 5, y0: 0.6, y1: 2.8 },
  large: { name: '크게', width: 7, y0: 0.4, y1: 2.9 },
} as const;
export type OfficeWhiteboardSize = keyof typeof OFFICE_WHITEBOARD_SIZES;
export const OFFICE_WHITEBOARD_SIZE_KEYS: readonly OfficeWhiteboardSize[] = ['small', 'normal', 'large'];

/** 새로 붙일 것의 폭과 높이. 화이트보드는 고른 크기를 따른다. */
export function officeWallItemShape(kind: OfficeWallItemKind, size: OfficeWhiteboardSize = 'normal'): Pick<OfficeWallItemShape, 'width' | 'y0' | 'y1'> {
  return kind === 'whiteboard' ? OFFICE_WHITEBOARD_SIZES[size] : OFFICE_WALL_ITEM_SHAPES[kind];
}

/** 붙어 있는 화이트보드가 세 크기 가운데 어느 것에 가장 가까운지(예전 배치의 3.6칸 보드는 '작게'). */
export function officeWhiteboardSizeOf(item: Pick<OfficeWallItem, 'from' | 'to'>): OfficeWhiteboardSize {
  const width = item.to - item.from;
  let best: OfficeWhiteboardSize = 'normal', bestOff = Infinity;
  for (const key of OFFICE_WHITEBOARD_SIZE_KEYS) {
    const off = Math.abs(OFFICE_WHITEBOARD_SIZES[key].width - width);
    if (off < bestOff) { best = key; bestOff = off; }
  }
  return best;
}

/** 벽 위의 자리 하나. line 은 N·S 벽이면 z, W·E 벽이면 x. from~to 는 벽을 따라 잰 구간. */
export interface OfficeWallSpot { side: OfficeWallSide; line: number; from: number; to: number }

const horizontal = (side: OfficeWallSide) => side === 'N' || side === 'S';

/** 이 종류가 이 벽 구간에 붙을 수 있는지(자리는 보지 않는다). */
function kindAllowedOn(kind: OfficeWallItemKind, run: OfficeWallRun): boolean {
  if (kind === 'door') return run.other >= 0;
  if (kind === 'window' || kind === 'terrace') return run.other < 0;
  return run.side === 'N';
}

/**
 * 이것이 붙어 있는 벽 구간. 붙을 수 없는 자리면 null — 벽이 없거나, 한 구간을 벗어나거나, 종류에 맞지 않는 벽이다.
 * 문은 칸에 딱 맞아야 한다.
 */
export function officeWallItemRun(grid: OfficeGrid, item: Pick<OfficeWallItem, 'kind' | 'side' | 'line' | 'from' | 'to'>): OfficeWallRun | null {
  // 문은 칸 지도가 길을 여는 조건과 한 함수를 쓴다(붙어 있는 문 = 뚫린 문).
  if (item.kind === 'door') return officeDoorRun(grid.walls, item);
  const run = officeWallRunAt(grid.walls, item);
  return run && kindAllowedOn(item.kind, run) ? run : null;
}

/** 같은 벽 선 위에서 겹치는지. 방 사이 벽은 양쪽 방에서 다르게 적히므로(N↔S, W↔E) 방향이 아니라 가로·세로로 견준다. */
function spotsOverlap(a: OfficeWallSpot, b: OfficeWallSpot): boolean {
  return horizontal(a.side) === horizontal(b.side) && a.line === b.line && a.from < b.to - EPS && a.to > b.from + EPS;
}

/** 이 자리에 붙일 수 있는지: 맞는 벽 위이고, 다른 것과 겹치지 않는다. skipId 는 옮기는 중인 자기 자신. */
export function officeWallItemFits(grid: OfficeGrid, items: readonly OfficeWallItem[], item: Pick<OfficeWallItem, 'kind' | 'side' | 'line' | 'from' | 'to'>, skipId?: string): boolean {
  if (!officeWallItemRun(grid, item)) return false;
  return !items.some((other) => other.id !== skipId && spotsOverlap(item, other));
}

/** 벽이 바뀐 뒤에도 붙어 있을 수 있는 것만 남긴다. 빠지는 것이 없으면 받은 목록을 그대로 돌려준다. */
export function officePruneWallItems(grid: OfficeGrid, items: readonly OfficeWallItem[]): OfficeWallItem[] {
  const kept = items.filter((item) => officeWallItemRun(grid, item) !== null);
  return kept.length === items.length ? (items as OfficeWallItem[]) : kept;
}

/** 마우스에서 뻗은 선: 카메라의 자리(o)와 방향(d). */
export interface OfficeRay { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }
/**
 * 마우스가 가리키는 곳: 바닥의 자리와, (있으면) 벽면을 가리키는지 볼 선. 모두 세계의 값이다.
 * turn 은 보는 방향(domain/officeTurn.ts — 없으면 0): 어느 벽이 카메라를 마주 보는지(벽면을 가리켜도 되는지)가 여기서 정해진다.
 */
export interface OfficeAim extends OfficeFloorPoint { ray?: OfficeRay; turn?: OfficeTurn }

/** 벽 발치에서 이만큼 안의 바닥을 가리키면 그 벽을 가리킨 것으로 본다(칸). */
const WALL_REACH = 0.75;
/** 벽 구간의 양 끝에서 이만큼 벗어나도 그 벽으로 본다(칸). */
const WALL_SLACK = 0.5;

/**
 * 마우스가 이 벽 자리를 가리키는지. 가리키면 벽을 따라 잰 자리와 점수(작을수록 먼저)를 준다.
 * 카메라를 마주 보는 벽(N)은 벽면을 가리켜도 된다 — 그때는 카메라에 가까운 벽이 먼저다(앞의 벽이 뒤의 벽을 가린다).
 * 그 밖에는 벽 발치의 바닥을 가리켜야 한다. 북쪽 벽의 발치는 그 벽의 남쪽(방 안쪽)뿐이다 — 벽 뒤의 바닥은 다른 방이다.
 * 돌려 본 화면(aim.turn)에서는 벽 자리와 가리키는 곳을 화면에서 본 틀로 옮겨 같은 규칙으로 본다: 그 방향에서 카메라를 마주 보는
 * 벽이 'N' 이다. 돌려주는 자리는 세계에서 그 벽을 따라 잰 값이다.
 */
function aimOn(spot: OfficeWallSpot, y0: number, y1: number, aim: OfficeAim): { along: number; score: number } | null {
  const turn = aim.turn ?? 0;
  if (turn !== 0) {
    const seen = officeTurnWallItem(turn, spot), hit = aimOn(seen, y0, y1, officeTurnAim(turn, aim));
    if (!hit) return null;
    const back = horizontal(seen.side) ? officeTurnPointBack(turn, hit.along, seen.line) : officeTurnPointBack(turn, seen.line, hit.along);
    return { along: horizontal(spot.side) ? back.x : back.z, score: hit.score };
  }
  const lo = spot.from - WALL_SLACK, hi = spot.to + WALL_SLACK;
  if (!horizontal(spot.side)) {
    const off = Math.abs(aim.x - spot.line);
    return off <= WALL_REACH && aim.z >= lo && aim.z <= hi ? { along: aim.z, score: off } : null;
  }
  const ray = aim.ray;
  if (spot.side === 'N' && ray && Math.abs(ray.dz) > EPS) {
    const t = (spot.line - ray.oz) / ray.dz, y = ray.oy + t * ray.dy, x = ray.ox + t * ray.dx;
    if (t > 0 && y >= y0 && y <= y1 && x >= lo && x <= hi) return { along: x, score: t - 1e6 };
  }
  const off = Math.abs(aim.z - spot.line);
  if (spot.side === 'N' && aim.z < spot.line - 0.05) return null;
  return off <= WALL_REACH && aim.x >= lo && aim.x <= hi ? { along: aim.x, score: off } : null;
}

/**
 * 마우스가 가리키는 벽에서, 폭 width 의 kind 가 놓일 자리(간격에 맞추고 벽 구간 안으로 당긴다).
 * 그 종류가 붙을 수 있는 벽을 가리키지 않으면 null. 다른 것과 겹치는지는 officeWallItemFits 로 따로 본다.
 */
export function officeWallSnap(grid: OfficeGrid, kind: OfficeWallItemKind, width: number, aim: OfficeAim): OfficeWallSpot | null {
  const step = OFFICE_WALL_ITEM_SHAPES[kind].step;
  // 벽 구간의 끝을 조금 벗어나도 그 벽으로 보지만(WALL_SLACK), 가리킨 자리가 구간 안에 드는 벽이 있으면 그쪽이 먼저다 —
  // 벽 끝 근처의 바닥을 눌렀을 때 옆 벽(한 줄로 이어진 벽, 모퉁이 너머의 벽)의 끝에 붙지 않게(officeWallEdgeAim 과 같은 규칙).
  let best: OfficeWallSpot | null = null, bestScore = Infinity, bestInside = false;
  for (const run of grid.walls) {
    if (!kindAllowedOn(kind, run) || run.to - run.from < width - EPS) continue;
    // 방 사이 벽은 양쪽 방에 한 번씩 들어 있다(N↔S, W↔E — 같은 선, 같은 구간). 문은 한쪽(N·W)으로만 적지만, 가리킬 때는 두 쪽을
    // 다 본다: 어느 방향에서 보든 카메라를 마주 보는 쪽의 벽면을 가리키면 그 벽이다(뒤에서 본 화면에서는 S 쪽이 마주 본다).
    const hit = aimOn(run, 0, OFFICE_WALL_HEIGHT, aim);
    if (!hit) continue;
    const inside = hit.along >= run.from - EPS && hit.along <= run.to + EPS;
    if (best && (inside === bestInside ? hit.score >= bestScore : !inside)) continue;
    // + 0: 반올림이 -0 을 낼 수 있다(파일에는 0 으로 적혀서, 저장한 것과 읽은 것이 달라 보인다).
    const from = Math.min(run.to - width, Math.max(run.from, Math.round((hit.along - width / 2) / step) * step)) + 0;
    best = { side: kind === 'door' ? doorSide(run.side) : run.side, line: run.line, from, to: from + width }; bestScore = hit.score; bestInside = inside;
  }
  return best;
}

/** 문을 적는 쪽: 방 사이 벽의 N · W 쪽(S 는 N 으로, E 는 W 로 — 같은 벽이다). */
function doorSide(side: OfficeWallSide): OfficeWallSide {
  return side === 'S' ? 'N' : side === 'E' ? 'W' : side;
}
/** 방 사이 벽을 건너편 방에서 부르는 쪽. */
function farSide(side: OfficeWallSide): OfficeWallSide {
  return side === 'N' ? 'S' : side === 'S' ? 'N' : side === 'W' ? 'E' : 'W';
}

/** 마우스가 가리키는 벽붙이. 없으면 null. 문은 두 방의 것이라 어느 쪽 벽면을 가리켜도 잡힌다(돌려 본 화면에서도 보이는 쪽으로). */
export function officePickWallItem(items: readonly OfficeWallItem[], aim: OfficeAim): OfficeWallItem | null {
  let best: OfficeWallItem | null = null, bestScore = Infinity;
  for (const item of items) {
    const spot = { ...item, from: item.from + WALL_SLACK, to: item.to - WALL_SLACK };
    let hit = aimOn(spot, item.y0, item.y1, aim);
    if (item.kind === 'door') {
      const far = aimOn({ ...spot, side: farSide(item.side) }, item.y0, item.y1, aim);
      if (far && (!hit || far.score < hit.score)) hit = far;
    }
    if (hit && hit.score < bestScore) { best = item; bestScore = hit.score; }
  }
  return best;
}

/** 마우스가 가리키는 벽의 한 칸(재질을 칠할 변). h 는 가로 벽(z = line), v 는 세로 벽(x = line). 벽을 가리키지 않으면 null. */
export function officeWallEdgeAim(grid: OfficeGrid, aim: OfficeAim): { dir: 'h' | 'v'; line: number; at: number } | null {
  // 벽 구간의 끝을 조금 벗어나도 그 벽으로 보지만(WALL_SLACK), 같은 선 위에 바로 그 자리의 벽이 있으면 그쪽이 먼저다 —
  // 한 줄로 이어진 두 벽(바깥벽과 방 사이 벽)의 이음매 옆 칸을 가리켰을 때 옆 벽의 끝 칸이 잡히지 않게.
  let best: { dir: 'h' | 'v'; line: number; at: number } | null = null, bestScore = Infinity, bestInside = false;
  for (const run of grid.walls) {
    const hit = aimOn(run, 0, OFFICE_WALL_HEIGHT, aim);
    if (!hit) continue;
    const inside = hit.along >= run.from && hit.along <= run.to;
    if (best && (inside === bestInside ? hit.score >= bestScore : !inside)) continue;
    best = { dir: horizontal(run.side) ? 'h' : 'v', line: run.line, at: Math.min(run.to - 1, Math.max(run.from, Math.floor(hit.along))) };
    bestScore = hit.score; bestInside = inside;
  }
  return best;
}

/**
 * 끄는 동안: 이 벽 선을 따라 마우스가 어디까지 갔는지(벽면을 가리키면 벽면의 자리, 아니면 바닥의 자리).
 * 돌려 본 화면(aim.turn)에서는 누를 때(aimOn)와 같이 벽 선과 가리키는 곳을 화면에서 본 틀로 옮겨 본다 — 그 방향에서 카메라를
 * 마주 보는 벽이면 벽면의 자리다. 돌려주는 값은 세계에서 그 벽을 따라 잰 값이다.
 */
export function officeWallAlongAim(dir: 'h' | 'v', line: number, aim: OfficeAim): number {
  const turn = aim.turn ?? 0;
  if (turn !== 0) {
    const seen = officeTurnWallItem(turn, { side: dir === 'h' ? 'N' as const : 'W' as const, line, from: 0, to: 1 }), flat = horizontal(seen.side);
    const along = officeWallAlongAim(flat ? 'h' : 'v', seen.line, officeTurnAim(turn, aim));
    const back = flat ? officeTurnPointBack(turn, along, seen.line) : officeTurnPointBack(turn, seen.line, along);
    return dir === 'h' ? back.x : back.z;
  }
  const ray = aim.ray;
  if (dir === 'h' && ray && Math.abs(ray.dz) > EPS) {
    const t = (line - ray.oz) / ray.dz, y = ray.oy + t * ray.dy;
    if (t > 0 && y >= 0 && y <= OFFICE_WALL_HEIGHT) return ray.ox + t * ray.dx;
  }
  return dir === 'h' ? aim.x : aim.z;
}

/**
 * 붙어 있는 창문의 모양(보통 · 넓은 창 · 통창)이나 폭을 바꾼다. 모양을 바꾸면 그 모양의 높이와 처음 폭이 되고(벽이 짧으면 벽에
 * 들어가는 만큼), 폭만 바꾸면 높이는 그대로다. 가운데를 지키되 반 칸 간격에 맞추고 벽 구간 안으로 당긴다.
 * 그 벽에 들어가지 않거나 옆의 것과 겹치면 null. 달라질 것이 없으면 받은 것을 그대로 돌려준다.
 */
export function officeWindowReshape(grid: OfficeGrid, deco: OfficeDeco, id: string, change: { form?: OfficeWindowForm | 'normal'; width?: number }): OfficeDeco | null {
  const item = deco.layout.wallItems.find((found) => found.id === id);
  if (!item || item.kind !== 'window') return null;
  const run = officeWallItemRun(grid, item);
  if (!run) return null;
  const step = OFFICE_WALL_ITEM_SHAPES.window.step, room = Math.floor((run.to - run.from) / step + EPS) * step;
  const formed = change.form !== undefined ? officeWallItemWith(item, { form: change.form }) : item;
  const asked = change.width ?? (change.form !== undefined ? Math.min(OFFICE_WINDOW_SHAPES[change.form].width, room) : item.to - item.from);
  const width = Math.min(OFFICE_WINDOW_MAX_WIDTH, Math.max(OFFICE_WINDOW_MIN_WIDTH, asked));
  if (room < width - EPS) return null;
  const mid = (item.from + item.to) / 2;
  // + 0: 반올림이 -0 을 낼 수 있다(파일에는 0 으로 적혀서, 저장한 것과 읽은 것이 달라 보인다).
  const from = Math.min(run.to - width, Math.max(run.from, Math.round((mid - width / 2) / step) * step)) + 0;
  const next: OfficeWallItem = formed.from === from && formed.to === from + width ? formed : { ...formed, from, to: from + width };
  if (next === item) return deco;
  if (!officeWallItemFits(grid, deco.layout.wallItems, next, item.id)) return null;
  return withWallItems(deco, deco.layout.wallItems.map((found) => (found.id === id ? next : found)));
}

/** 벽붙이 하나의 고르는 옵션(문짝 · 블라인드)을 바꾼다. 없는 id 거나 달라질 것이 없으면 받은 것을 그대로 돌려준다. */
export function officeWallItemOption(deco: OfficeDeco, id: string, patch: Parameters<typeof officeWallItemWith>[1]): OfficeDeco {
  const item = deco.layout.wallItems.find((found) => found.id === id);
  if (!item) return deco;
  const next = officeWallItemWith(item, { leaf: patch.leaf, blind: patch.blind });
  return next === item ? deco : withWallItems(deco, deco.layout.wallItems.map((found) => (found.id === id ? next : found)));
}

/**
 * 새 벽붙이의 id: '<종류>-숫자' 꼴 가운데 가장 큰 수의 다음.
 * 화이트보드만 다르다 — 비어 있는 가장 작은 번호를 받는다(번호가 그 보드의 그림이 저장되는 자리라서, 1번을 뗐다가
 * 다시 붙이면 기존 공유 화이트보드로 돌아온다). 99개가 다 찼으면 가장 큰 수의 다음으로 간다(그 보드는 열리지 않는다).
 */
function nextWallItemId(items: readonly OfficeWallItem[], kind: OfficeWallItemKind): string {
  if (kind === 'whiteboard') {
    const free = officeNextBoardNumber(items.map((item) => item.id), 'whiteboard');
    if (free !== null) return `whiteboard-${free}`;
  }
  let max = 0;
  for (const item of items) {
    const match = /^([a-z]+)-(\d{1,9})$/.exec(item.id);
    if (match && match[1] === kind) max = Math.max(max, Number(match[2]));
  }
  let n = max + 1;
  while (items.some((item) => item.id === `${kind}-${n}`)) n += 1;
  return `${kind}-${n}`;
}

function withWallItems(deco: OfficeDeco, wallItems: OfficeWallItem[]): OfficeDeco {
  return { ...deco, layout: { ...deco.layout, wallItems } };
}

/** 벽에 하나를 붙인다. 높이는 종류가(화이트보드는 고른 크기가) 정한다. 새로 붙인 id 도 돌려준다. */
export function officeWallItemAdd(
  deco: OfficeDeco, kind: OfficeWallItemKind, spot: OfficeWallSpot, size: OfficeWhiteboardSize = 'normal',
  /** 고르는 옵션(문짝 · 창의 모양). 그 종류에 없는 것은 버린다. 창의 모양을 주면 높이는 그 모양의 것이다(폭은 spot 이 정한다). */
  extra: Parameters<typeof officeWallItemWith>[1] = {},
): { deco: OfficeDeco; id: string } {
  const shape = officeWallItemShape(kind, size), id = nextWallItemId(deco.layout.wallItems, kind);
  const item = officeWallItemWith({ id, kind, side: spot.side, line: spot.line, from: spot.from, to: spot.to, y0: shape.y0, y1: shape.y1 }, extra);
  return { deco: withWallItems(deco, [...deco.layout.wallItems, item]), id };
}

/** 벽붙이 하나를 다른 자리로 옮긴다. 없는 id 거나 자리가 같으면 그대로 돌려준다. */
export function officeWallItemMove(deco: OfficeDeco, id: string, spot: OfficeWallSpot): OfficeDeco {
  const found = deco.layout.wallItems.find((item) => item.id === id);
  if (!found || (found.side === spot.side && found.line === spot.line && found.from === spot.from && found.to === spot.to)) return deco;
  return withWallItems(deco, deco.layout.wallItems.map((item) => (item.id === id ? { ...item, side: spot.side, line: spot.line, from: spot.from, to: spot.to } : item)));
}

/**
 * 붙어 있는 화이트보드의 크기를 바꾼다(가운데를 지키되 반 칸 간격에 맞추고, 벽 구간 안으로 당긴다).
 * 그 벽에 들어가지 않거나 옆의 것과 겹치면 null. 이미 그 크기면 받은 것을 그대로 돌려준다.
 */
export function officeWhiteboardResize(grid: OfficeGrid, deco: OfficeDeco, id: string, size: OfficeWhiteboardSize): OfficeDeco | null {
  const item = deco.layout.wallItems.find((found) => found.id === id);
  if (!item || item.kind !== 'whiteboard') return null;
  const run = officeWallItemRun(grid, item), shape = OFFICE_WHITEBOARD_SIZES[size];
  if (!run || run.to - run.from < shape.width - EPS) return null;
  const step = OFFICE_WALL_ITEM_SHAPES.whiteboard.step, mid = (item.from + item.to) / 2;
  const from = Math.min(run.to - shape.width, Math.max(run.from, Math.round((mid - shape.width / 2) / step) * step));
  const next: OfficeWallItem = { ...item, from, to: from + shape.width, y0: shape.y0, y1: shape.y1 };
  if (next.from === item.from && next.to === item.to && next.y0 === item.y0 && next.y1 === item.y1) return deco;
  if (!officeWallItemFits(grid, deco.layout.wallItems, next, item.id)) return null;
  return withWallItems(deco, deco.layout.wallItems.map((found) => (found.id === id ? next : found)));
}

/** 벽붙이 하나를 뗀다. */
export function officeWallItemRemove(deco: OfficeDeco, id: string): OfficeDeco {
  if (!deco.layout.wallItems.some((item) => item.id === id)) return deco;
  return withWallItems(deco, deco.layout.wallItems.filter((item) => item.id !== id));
}
