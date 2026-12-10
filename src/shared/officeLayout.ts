/**
 * 사무실 배치 자료의 모양 — 메인(저장)과 화면(그리기)이 같이 쓴다. three 도 DOM 도 모른다.
 *
 * 좌표: 한 칸 = 가로세로 1 = 도트 32점. x 는 동쪽(오른쪽), z 는 남쪽(카메라 쪽)으로 커진다. 칸 (cx, cz) 는
 * x∈[cx, cx+1], z∈[cz, cz+1] 을 차지한다.
 *
 * - 방: 네모 여러 개를 이어 붙인 바닥 + 바닥색·벽색. 벽은 자료에 없다 — 바닥의 가장자리와 방과 방의 경계에서
 *   계산으로 선다(domain/officeGrid.ts).
 * - 벽에 붙이는 것: 문·테라스 문·창문·보드. 어느 벽 선(line)의 어디부터 어디까지(from~to)인지로 적는다.
 * - 가구: 종류 이름과 자리만 담는다. 차지하는 칸과 그림은 가구 템플릿(뒤 PR)이 정한다.
 *
 * 파일에서 읽은 값은 남이 만든 데이터처럼 parseOfficeLayout 으로 검사한 뒤에만 쓴다.
 */

/** 한 칸의 도트 수. 캐릭터(32×48)는 가로 1칸, 세로 1.5칸이다. */
export const OFFICE_TEXEL = 32;
/** 벽 높이(칸). */
export const OFFICE_WALL_HEIGHT = 3;
export const OFFICE_LAYOUT_VERSION = 1;
/** 사무실 전체의 가로세로 한계(칸). */
export const OFFICE_MAX_EXTENT = 64;

const MAX_ROOMS = 64;
const MAX_RECTS_PER_ROOM = 32;
const MAX_WALL_ITEMS = 256;
const MAX_PROPS = 1024;
const MAX_ID_LENGTH = 48;

/** 보는 쪽. D 앞(남), U 뒤(북), L 왼쪽(서), R 오른쪽(동). */
export type OfficeFacing = 'D' | 'U' | 'L' | 'R';
/** 방에서 본 벽의 방향. N 은 북쪽 벽(카메라를 마주 본다). */
export type OfficeWallSide = 'N' | 'S' | 'W' | 'E';

/** 칸 단위 네모(정수). */
export interface OfficeRect { x: number; z: number; w: number; d: number }

export interface OfficeRoom {
  id: string;
  name: string;
  /** 이어 붙인 네모들. 겹쳐도 된다(합친 모양이 바닥이다). */
  rects: OfficeRect[];
  /** 바닥색·벽색(#rrggbb). 나무판의 톤 차이, 벽 아래 띠, 걸레받이 색은 여기서 계산으로 만든다. */
  floor: string;
  wall: string;
}

export const OFFICE_WALL_ITEM_KINDS = ['door', 'terrace', 'window', 'whiteboard', 'notice', 'calendar'] as const;
/** door 만 걸어서 지나간다(방과 방 사이). terrace·window 는 바깥벽의 여닫는 곳, 나머지는 보드다. */
export type OfficeWallItemKind = typeof OFFICE_WALL_ITEM_KINDS[number];

export interface OfficeWallItem {
  id: string;
  kind: OfficeWallItemKind;
  /** 이것이 붙은 방에서 본 벽의 방향. N 이면 그 벽의 남쪽 칸들이 이 방이다. */
  side: OfficeWallSide;
  /** 벽 선의 자리: N·S 벽이면 z, W·E 벽이면 x. */
  line: number;
  /** 벽을 따라 차지하는 구간: N·S 벽이면 x, W·E 벽이면 z. */
  from: number;
  to: number;
  /** 바닥에서의 높이. */
  y0: number;
  y1: number;
}

export interface OfficeProp {
  id: string;
  /** 가구 템플릿 이름. */
  kind: string;
  x: number;
  z: number;
  /** 90도씩 돌린 횟수. */
  rot: 0 | 1 | 2 | 3;
  /** 고른 색(#rrggbb). 없으면 템플릿 기본색. */
  tint?: string;
}

export interface OfficeSpawn { x: number; z: number; dir: OfficeFacing }

export interface OfficeLayout {
  version: typeof OFFICE_LAYOUT_VERSION;
  rooms: OfficeRoom[];
  wallItems: OfficeWallItem[];
  props: OfficeProp[];
  /** 처음 서 있는 자리. */
  spawn: OfficeSpawn;
}

/** 맛보기의 방 하나(16×11). 앱에 처음 들어 있는 배치다. 가구는 꾸미기 PR 에서 넣는다. */
export const DEFAULT_OFFICE_LAYOUT: OfficeLayout = {
  version: OFFICE_LAYOUT_VERSION,
  rooms: [{ id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 16, d: 11 }], floor: '#8a6f5a', wall: '#cfc8ba' }],
  wallItems: [
    { id: 'terrace-1', kind: 'terrace', side: 'N', line: 0, from: 2.6, to: 4.0, y0: 0, y1: 2.4 },
    { id: 'whiteboard-1', kind: 'whiteboard', side: 'N', line: 0, from: 5.2, to: 8.8, y0: 0.9, y1: 2.6 },
    { id: 'notice-1', kind: 'notice', side: 'N', line: 0, from: 9.4, to: 11.4, y0: 1.0, y1: 2.5 },
    { id: 'calendar-1', kind: 'calendar', side: 'N', line: 0, from: 11.9, to: 13.3, y0: 1.0, y1: 2.5 },
    { id: 'window-1', kind: 'window', side: 'N', line: 0, from: 13.8, to: 15.6, y0: 1.05, y1: 2.4 },
  ],
  props: [],
  spawn: { x: 7.5, z: 8.5, dir: 'U' },
};

const HEX = /^#[0-9a-f]{6}$/;
const FACINGS: readonly string[] = ['D', 'U', 'L', 'R'];
const SIDES: readonly string[] = ['N', 'S', 'W', 'E'];

export function isOfficeHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}
function isCell(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= OFFICE_MAX_EXTENT;
}
function isSpan(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= OFFICE_MAX_EXTENT;
}

function parseRect(value: unknown): OfficeRect | null {
  if (!isRecord(value)) return null;
  const { x, z, w, d } = value;
  if (!isCell(x) || !isCell(z) || !isCell(w) || !isCell(d) || w < 1 || d < 1) return null;
  if (x + w > OFFICE_MAX_EXTENT || z + d > OFFICE_MAX_EXTENT) return null;
  return { x, z, w, d };
}

function parseRoom(value: unknown): OfficeRoom | null {
  if (!isRecord(value)) return null;
  const { id, name, rects, floor, wall } = value;
  if (!isId(id) || typeof name !== 'string' || name.length > MAX_ID_LENGTH) return null;
  if (!isOfficeHexColor(floor) || !isOfficeHexColor(wall)) return null;
  if (!Array.isArray(rects) || rects.length < 1 || rects.length > MAX_RECTS_PER_ROOM) return null;
  const parsed: OfficeRect[] = [];
  for (const rect of rects) {
    const next = parseRect(rect);
    if (!next) return null;
    parsed.push(next);
  }
  return { id, name, rects: parsed, floor, wall };
}

function parseWallItem(value: unknown): OfficeWallItem | null {
  if (!isRecord(value)) return null;
  const { id, kind, side, line, from, to, y0, y1 } = value;
  if (!isId(id) || typeof kind !== 'string' || !(OFFICE_WALL_ITEM_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof side !== 'string' || !SIDES.includes(side) || !isCell(line)) return null;
  if (!isSpan(from) || !isSpan(to) || to <= from) return null;
  if (!isSpan(y0) || !isSpan(y1) || y1 <= y0 || y1 > OFFICE_WALL_HEIGHT) return null;
  return { id, kind: kind as OfficeWallItemKind, side: side as OfficeWallSide, line, from, to, y0, y1 };
}

function parseProp(value: unknown): OfficeProp | null {
  if (!isRecord(value)) return null;
  const { id, kind, x, z, rot, tint } = value;
  if (!isId(id) || !isId(kind) || !isSpan(x) || !isSpan(z)) return null;
  if (rot !== 0 && rot !== 1 && rot !== 2 && rot !== 3) return null;
  if (tint === undefined) return { id, kind, x, z, rot };
  return isOfficeHexColor(tint) ? { id, kind, x, z, rot, tint } : null;
}

function parseList<T>(value: unknown, max: number, parse: (item: unknown) => T | null, idOf: (item: T) => string): T[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: T[] = [], seen = new Set<string>();
  for (const item of value) {
    const next = parse(item);
    if (!next || seen.has(idOf(next))) return null;
    seen.add(idOf(next));
    out.push(next);
  }
  return out;
}

/**
 * 모르는 값을 배치 자료로 읽는다. 모양이 조금이라도 어긋나면 null(호출하는 쪽이 기본 배치로 돌아간다).
 * 모르는 칸은 버리고 아는 칸만 새 객체로 옮겨 담는다.
 */
export function parseOfficeLayout(value: unknown): OfficeLayout | null {
  if (!isRecord(value) || value.version !== OFFICE_LAYOUT_VERSION) return null;
  const rooms = parseList(value.rooms, MAX_ROOMS, parseRoom, (room) => room.id);
  const wallItems = parseList(value.wallItems, MAX_WALL_ITEMS, parseWallItem, (item) => item.id);
  const props = parseList(value.props, MAX_PROPS, parseProp, (prop) => prop.id);
  if (!rooms || rooms.length < 1 || !wallItems || !props) return null;
  const spawn = value.spawn;
  if (!isRecord(spawn) || !isSpan(spawn.x) || !isSpan(spawn.z)) return null;
  if (typeof spawn.dir !== 'string' || !FACINGS.includes(spawn.dir)) return null;
  return { version: OFFICE_LAYOUT_VERSION, rooms, wallItems, props, spawn: { x: spawn.x, z: spawn.z, dir: spawn.dir as OfficeFacing } };
}
