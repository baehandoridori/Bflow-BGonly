/**
 * 사무실 배치 자료의 모양 — 메인(저장)과 화면(그리기)이 같이 쓴다. three 도 DOM 도 모른다.
 *
 * 좌표: 한 칸 = 가로세로 1 = 도트 32점. x 는 동쪽(오른쪽), z 는 남쪽(카메라 쪽)으로 커진다. 칸 (cx, cz) 는
 * x∈[cx, cx+1], z∈[cz, cz+1] 을 차지한다. 처음 방의 북서쪽 모서리가 (0, 0) 이고, 서쪽·북쪽으로 넓히면 음수가 된다.
 *
 * - 방: 네모 여러 개를 이어 붙인 바닥 + 바닥색·벽색. 벽은 자료에 없다 — 바닥의 가장자리와 방과 방의 경계에서
 *   계산으로 선다(domain/officeGrid.ts).
 * - 벽에 붙이는 것: 문·테라스 문·창문·보드. 어느 벽 선(line)의 어디부터 어디까지(from~to)인지로 적는다.
 *   어디에 붙을 수 있는지(문은 방 사이 벽, 창문·테라스 문은 바깥벽, 보드는 북쪽 벽)는 domain/officeRooms.ts 가 정한다.
 * - 가구: 종류 이름과 자리만 담는다. 차지하는 칸과 그림은 가구 템플릿(features/office/domain/officeFurniture.ts)이 정한다.
 *
 * 파일에서 읽은 값은 남이 만든 데이터처럼 parseOfficeLayout 으로 검사한 뒤에만 쓴다.
 *
 * 이 PC 에 저장하는 파일(1단계): 계정마다 office-layout.<계정>.json 하나에 OfficeSavedLayout 을 담는다(이 파일의 끝).
 */

/** 한 칸의 도트 수. 캐릭터(32×48)는 가로 1칸, 세로 1.5칸이다. */
export const OFFICE_TEXEL = 32;
/** 벽 높이(칸). */
export const OFFICE_WALL_HEIGHT = 3;
export const OFFICE_LAYOUT_VERSION = 1;
/** 사무실 전체의 가로세로 한계(칸). 모든 방을 두르는 네모가 이보다 클 수 없다. */
export const OFFICE_MAX_EXTENT = 64;
/**
 * 칸 좌표의 절댓값 한계. 사무실은 처음 방(0, 0)에서 서쪽·북쪽으로도 넓힐 수 있어 좌표가 음수가 된다.
 * 넓히고 걷어 내기를 되풀이해도 이 밖으로는 나가지 못한다.
 */
export const OFFICE_MAX_COORD = 1024;

export const OFFICE_MAX_ROOMS = 64;
/** 방 하나를 이루는 네모의 수. 넘으면 배치 모양 검사에서 떨어지므로, 공간 편집에서도 여기서 멈춘다. */
export const OFFICE_MAX_RECTS_PER_ROOM = 32;
export const OFFICE_MAX_WALL_ITEMS = 256;
/** 가구는 이만큼까지. 넘으면 배치 모양 검사에서 떨어져 저장되지 않으므로, 꾸미기에서도 여기서 멈춘다. */
export const OFFICE_MAX_PROPS = 1024;
const MAX_ID_LENGTH = 48;

/** 보는 쪽. D 앞(남), U 뒤(북), L 왼쪽(서), R 오른쪽(동). */
export type OfficeFacing = 'D' | 'U' | 'L' | 'R';
/** 방에서 본 벽의 방향. N 은 북쪽 벽(카메라를 마주 본다). */
export type OfficeWallSide = 'N' | 'S' | 'W' | 'E';

/** 칸 단위 네모(정수). */
export interface OfficeRect { x: number; z: number; w: number; d: number }

/**
 * 바닥 무늬의 종류. wood(나무 널)가 기본이고, art 는 직접 그린 바닥 그림(그림 파일의 `art-f…` 한 장)을 이어 깐 것이다.
 * 이름을 더할 때는 domain/officeFloorArt.ts 의 그리는 법도 같이 더한다(테스트가 둘이 짝인지 본다).
 * deck(데크 널) · paver(바깥 타일)는 3차에 더했다 — 그 이름을 모르는 옛 버전(v1.155.0 까지)은 그 방의 무늬만 버려 나무 널로 보인다.
 */
export const OFFICE_FLOOR_PATTERN_KINDS = ['wood', 'plain', 'check', 'tile', 'mosaic', 'herringbone', 'carpet', 'deck', 'paver', 'art'] as const;
export type OfficeFloorPatternKind = typeof OFFICE_FLOOR_PATTERN_KINDS[number];
/** 무늬의 크기 단계: 1 작게 · 2 보통 · 3 크게. */
export type OfficeFloorPatternSize = 1 | 2 | 3;

/**
 * 방 하나의 바닥 무늬. 바탕색은 방의 floor 그대로다. **없어도 되는 칸이다** — 없으면 예전 그대로의 나무 널이고,
 * 기본값(나무 널 · 보통 · 둘째 색 없음)은 파일에 적지 않는다(domain/officeDeco.ts 의 officeDecoRoomPattern).
 * 이 칸을 모르는 옛 버전(v1.154.0)은 읽을 때 이 칸만 버린다: 무늬가 나무 널로 돌아갈 뿐 방은 그대로다.
 */
export interface OfficeFloorPattern {
  kind: OfficeFloorPatternKind;
  /** 둘째 색(#rrggbb): 체크의 다른 칸, 타일의 줄눈, 널의 이음매, 카펫의 점. 없으면 바탕색에서 계산한다. */
  second?: string;
  /** 크기 단계. 없으면 2(보통). */
  size?: OfficeFloorPatternSize;
  /** kind 가 art 일 때만: 이어 깔 바닥 그림의 id(`art-f11-2`). 그 그림이 없으면 나무 널로 그린다. */
  art?: string;
}

export interface OfficeRoom {
  id: string;
  name: string;
  /** 이어 붙인 네모들. 겹쳐도 된다(합친 모양이 바닥이다). */
  rects: OfficeRect[];
  /** 바닥색·벽색(#rrggbb). 나무판의 톤 차이, 벽 아래 띠, 걸레받이 색은 여기서 계산으로 만든다. */
  floor: string;
  wall: string;
  /** 바닥 무늬. 없으면 나무 널(예전 그대로). */
  pattern?: OfficeFloorPattern;
  /**
   * 방의 종류. **없어도 되는 칸이다** — 없으면 실내이고, 실내는 파일에 적지 않는다. 'terrace' 는 바깥(테라스)이다: 안에서는 보이지 않고
   * 나가야 보인다(domain/officeSpaces.ts). 이 칸을 모르는 옛 버전(v1.155.0 까지)은 읽을 때 이 칸만 버린다: 그 방이 보통 방으로 보일 뿐이다.
   */
  kind?: OfficeRoomKind;
}

/** 파일에 적히는 방의 종류. 실내는 적지 않는다(칸이 없으면 실내). */
export type OfficeRoomKind = 'terrace';

/** 모르는 값을 방의 종류로 읽는다. 테라스가 아니면(없음 · 모르는 이름 · 글자가 아님) undefined — 칸째 두지 않는다. */
export function parseOfficeRoomKind(value: unknown): OfficeRoomKind | undefined {
  return value === 'terrace' ? 'terrace' : undefined;
}

export const OFFICE_WALL_ITEM_KINDS = ['door', 'terrace', 'window', 'whiteboard', 'notice', 'calendar'] as const;
/** door 만 걸어서 지나간다(방과 방 사이). terrace·window 는 바깥벽의 여닫는 곳, 나머지는 보드다. */
export type OfficeWallItemKind = typeof OFFICE_WALL_ITEM_KINDS[number];

/** 문짝의 종류(문 · 테라스 문). 없으면 예전 모양이다: 문은 문짝 없이 뚫린 문틀, 테라스 문은 가운데 띠가 있는 유리문. */
export const OFFICE_DOOR_LEAVES = ['wood', 'glass', 'frost'] as const;
export type OfficeDoorLeaf = typeof OFFICE_DOOR_LEAVES[number];
/** 창문의 모양. 없으면 보통 창. wide 넓은 창 · full 통창(바닥 가까이부터 천장 가까이까지). 크기는 from~to · y0~y1 이 그대로 말한다. */
export const OFFICE_WINDOW_FORMS = ['wide', 'full'] as const;
export type OfficeWindowForm = typeof OFFICE_WINDOW_FORMS[number];
/** 블라인드: 1 반쯤 내림 · 2 다 내림. 걷어 둔 것은 적지 않는다. */
export type OfficeBlind = 1 | 2;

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
  /**
   * 아래 셋은 **없어도 되는 칸**이다(3차). 이 칸을 모르는 옛 버전(v1.154.0 · v1.155.0)은 읽을 때 이 칸만 버린다 — 문짝이 없어지고
   * 창이 보통 창의 그림으로 돌아갈 뿐 벽붙이는 그 자리 · 그 크기로 남는다. 종류(kind)에는 새 이름을 더하지 않는다.
   */
  /** 문짝(door · terrace 만). */
  leaf?: OfficeDoorLeaf;
  /** 창의 모양(window 만). */
  form?: OfficeWindowForm;
  /** 블라인드(window 만). */
  blind?: OfficeBlind;
}

/** 벽의 재질(보통 벽이 아닌 것만 적는다). glass 투명 유리 · frost 젖빛 유리 · rail 난간(허리 높이의 낮은 벽). */
export const OFFICE_WALL_SKIN_KINDS = ['glass', 'frost', 'rail'] as const;
export type OfficeWallSkinKind = typeof OFFICE_WALL_SKIN_KINDS[number];
/** 유리가 비치는 정도: 1 맑음 · 2 옅음 · 3 흐림 · 4 짙음(거의 안 비침). */
export type OfficeGlassDim = 1 | 2 | 3 | 4;
/** 재질 기록은 이만큼까지(이어진 같은 재질은 한 줄이다). */
export const OFFICE_MAX_WALL_SKINS = 512;

/**
 * 벽 한 구간의 재질. 벽은 자료에 없으므로(칸 지도가 계산한다) '어느 선의 몇째 칸부터 몇째 칸까지'로 적는다 — 그 칸의 변에 벽이
 * 서 있는 동안에만 뜻이 있고, 벽이 사라지면 기록도 지운다(domain/officeWallSkins.ts 의 officePruneWallSkins).
 * 걷기 · 가스 · 벽붙이의 규칙은 재질과 상관없다(유리도 난간도 벽이다).
 */
export interface OfficeWallSkin {
  /** 벽이 뻗은 방향. h 가로 벽(z = line 선 위, from~to 는 x) · v 세로 벽(x = line 선 위, from~to 는 z). */
  dir: 'h' | 'v';
  line: number;
  /** 칸 단위(정수). from 칸부터 to 칸 앞까지. */
  from: number;
  to: number;
  kind: OfficeWallSkinKind;
  /** 유리(glass · frost)만: 비치는 정도. 맑음(1)은 적지 않는다. */
  dim?: 2 | 3 | 4;
  /** 유리(glass · frost)만: 블라인드. 걷어 둔 것은 적지 않는다. */
  blind?: OfficeBlind;
}

/** 자리 이름표에 적을 수 있는 글자 수(파일이 받는 한도). 꾸미기의 칸은 더 짧게 받는다(domain/officeDeco.ts 의 OFFICE_SEAT_NAME_INPUT). */
export const OFFICE_SEAT_NAME_MAX = 24;

/**
 * 자리(의자)에 적어 둔 것. **없어도 되는 칸이다** — 이 칸을 모르는 옛 버전(v1.154.0 · v1.155.0)은 읽을 때 이 칸만 버린다
 * (가구는 그대로다). 지금 쓰는 것은 이름표의 글자(name)뿐이다. owner 는 2단계에서 자리의 주인(계정 id)을 적을 자리로,
 * 이 버전은 쓰지 않지만 적혀 있으면 읽고 다시 쓸 때 지키기만 한다. 둘 다 없으면 칸 자체를 두지 않는다.
 */
export interface OfficeSeatTag {
  /** 이름표에 적은 글자. 없으면 이름표가 없다(내 자리는 내 이름이 뜬다). */
  name?: string;
  /** 자리의 주인(계정 id). 2단계의 자리 — 지금은 아무도 적지 않는다. */
  owner?: string;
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
  /** 모양 옵션(책상의 모니터 수 같은 것). 없으면 그 가구의 기본 모습. 기본값과 같은 옵션은 적지 않는다. */
  look?: OfficePropLook;
  /** 자리에 적어 둔 것(이름표). 없어도 되는 칸. */
  seat?: OfficeSeatTag;
}

/**
 * 가구의 모양 옵션: 옵션 이름 → 고른 값(0~99 의 정수). **없어도 되는 칸이다** — 없으면 그 가구의 예전 모습 그대로다.
 * 어떤 가구가 어떤 옵션을 받는지와 기본값은 가구 템플릿이 정한다(features/office/domain/officeFurniture.ts 의 options).
 * 여기서는 모양만 본다: 이 버전이 모르는 이름도 모양이 맞으면 남긴다(새 버전에서 고른 옵션이 이 버전을 거쳤다고 사라지지 않게).
 * 이 칸을 모르는 옛 버전(v1.154.0 · v1.155.0)은 읽을 때 이 칸만 버린다: 가구는 그대로 있고 기본 모습으로 돌아간다.
 */
export type OfficePropLook = Readonly<Record<string, number>>;
/** 가구 하나가 지닐 수 있는 옵션의 수. */
export const OFFICE_MAX_LOOK_KEYS = 8;
/** 옵션 값의 위 한도. */
export const OFFICE_MAX_LOOK_VALUE = 99;
const LOOK_KEY = /^[a-z][a-z0-9]{0,15}$/;

export interface OfficeSpawn { x: number; z: number; dir: OfficeFacing }

export interface OfficeLayout {
  version: typeof OFFICE_LAYOUT_VERSION;
  rooms: OfficeRoom[];
  wallItems: OfficeWallItem[];
  props: OfficeProp[];
  /** 처음 서 있는 자리. */
  spawn: OfficeSpawn;
  /**
   * 벽의 재질(3차). **없어도 되는 칸이다** — 보통 벽뿐이면 칸 자체를 적지 않아, 옛 파일은 읽고 다시 써도 글자 하나 다르지 않다.
   * 이 칸을 모르는 옛 버전은 읽을 때 이 칸만 버린다: 유리 · 난간이 보통 벽으로 보일 뿐 방 · 가구 · 벽붙이는 그대로다.
   */
  wallSkins?: OfficeWallSkin[];
}

/** 맛보기의 방 하나(16×11)와 그 처음 가구. 앱에 처음 들어 있는 배치다. 저장한 것이 없으면 이것으로 시작한다. */
export const DEFAULT_OFFICE_LAYOUT: OfficeLayout = {
  version: OFFICE_LAYOUT_VERSION,
  rooms: [{ id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 16, d: 11 }], floor: '#8a6f5a', wall: '#cfc8ba' }],
  wallItems: [
    { id: 'terrace-1', kind: 'terrace', side: 'N', line: 0, from: 2.6, to: 4.0, y0: 0, y1: 2.4 },
    // 화이트보드는 '보통' 크기(가로 5칸 · 세로 2.2칸). 1번 보드가 기존 공유 화이트보드다(shared/officeBoards.ts).
    { id: 'whiteboard-1', kind: 'whiteboard', side: 'N', line: 0, from: 5, to: 10, y0: 0.6, y1: 2.8 },
    { id: 'notice-1', kind: 'notice', side: 'N', line: 0, from: 10.5, to: 12.5, y0: 1.0, y1: 2.5 },
    { id: 'calendar-1', kind: 'calendar', side: 'N', line: 0, from: 13, to: 14.5, y0: 1.0, y1: 2.5 },
    { id: 'window-1', kind: 'window', side: 'N', line: 0, from: 14.8, to: 15.8, y0: 1.05, y1: 2.4 },
  ],
  props: [
    { id: 'p-1', kind: 'shelf', x: 0, z: 0, rot: 0 }, { id: 'p-2', kind: 'cabinet', x: 14, z: 0, rot: 0 },
    { id: 'p-3', kind: 'plant', x: 4, z: 0, rot: 0 }, { id: 'p-4', kind: 'plant', x: 0, z: 10, rot: 0 }, { id: 'p-5', kind: 'plant', x: 15, z: 10, rot: 0 },
    { id: 'p-6', kind: 'desk', x: 2, z: 4, rot: 2 }, { id: 'p-7', kind: 'desk', x: 4, z: 4, rot: 2 },
    { id: 'p-8', kind: 'desk', x: 2, z: 5, rot: 0 }, { id: 'p-9', kind: 'desk', x: 4, z: 5, rot: 0 },
    { id: 'p-10', kind: 'desk', x: 8, z: 4, rot: 2 }, { id: 'p-11', kind: 'desk', x: 8, z: 5, rot: 0 },
    { id: 'p-12', kind: 'chair', x: 2.5, z: 3, rot: 2 }, { id: 'p-13', kind: 'chair', x: 4.5, z: 3, rot: 2 },
    { id: 'p-14', kind: 'chair', x: 2.5, z: 6, rot: 0 }, { id: 'p-15', kind: 'chair', x: 4.5, z: 6, rot: 0 },
    { id: 'p-16', kind: 'chair', x: 8.5, z: 3, rot: 2 }, { id: 'p-17', kind: 'chair', x: 8.5, z: 6, rot: 0 },
    { id: 'p-18', kind: 'sofa', x: 12, z: 6, rot: 0 }, { id: 'p-19', kind: 'table', x: 13, z: 8, rot: 0 }, { id: 'p-20', kind: 'rug', x: 11.5, z: 6, rot: 0 },
  ],
  spawn: { x: 7.5, z: 8.5, dir: 'U' },
};
/** 처음 배치에서 내 자리인 의자(가구 id). */
export const DEFAULT_OFFICE_MY_SEAT = 'p-17';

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
/** 칸의 자리(정수). 음수도 된다. */
function isCell(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= OFFICE_MAX_COORD;
}
/** 네모의 가로·세로 칸 수. */
function isExtent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= OFFICE_MAX_EXTENT;
}
/** 바닥 위의 자리(소수 가능, 음수도 된다). */
function isSpan(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= OFFICE_MAX_COORD + OFFICE_MAX_EXTENT;
}
/** 바닥에서의 높이. */
function isHeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= OFFICE_WALL_HEIGHT;
}

function parseRect(value: unknown): OfficeRect | null {
  if (!isRecord(value)) return null;
  const { x, z, w, d } = value;
  if (!isCell(x) || !isCell(z) || !isExtent(w) || !isExtent(d)) return null;
  return { x, z, w, d };
}

/** 바닥 그림(바닥에 깔기)의 id. shared/officeArt.ts 의 규칙과 같다(src/shared 끼리는 서로 가져오지 않는다 — 테스트가 둘을 견준다). */
const FLOOR_ART_ID = /^art-f[12][12]-[1-9][0-9]{0,5}$/;

/** 바닥 그림의 id 인지(무늬로 이어 깔 수 있는 그림). */
export function isOfficeFloorArtId(value: unknown): value is string {
  return typeof value === 'string' && FLOOR_ART_ID.test(value);
}

/**
 * 모르는 값을 바닥 무늬로 읽는다. 아는 칸만 정해진 순서로 옮겨 담는다. **틀려도 방을 버리지 않는다**: 종류를 모르거나
 * (그림 무늬인데) 그림 id 가 아니면 무늬 없이(undefined = 나무 널), 둘째 색·크기가 이상하면 그 값만 뺀다.
 * 기본값과 같은 무늬(나무 널 · 둘째 색 없음 · 보통)도 undefined 다 — 파일에 적힌 모양이 하나뿐이게.
 */
export function parseOfficeFloorPattern(value: unknown): OfficeFloorPattern | undefined {
  if (!isRecord(value)) return undefined;
  const { kind, second, size, art } = value;
  if (typeof kind !== 'string' || !(OFFICE_FLOOR_PATTERN_KINDS as readonly string[]).includes(kind)) return undefined;
  if (kind === 'art' && !isOfficeFloorArtId(art)) return undefined;
  const pattern: OfficeFloorPattern = { kind: kind as OfficeFloorPatternKind };
  if (isOfficeHexColor(second)) pattern.second = second;
  if (size === 1 || size === 3) pattern.size = size;
  if (kind === 'art') pattern.art = art as string;
  return pattern.kind === 'wood' && pattern.second === undefined && pattern.size === undefined ? undefined : pattern;
}

function parseRoom(value: unknown): OfficeRoom | null {
  if (!isRecord(value)) return null;
  const { id, name, rects, floor, wall } = value;
  if (!isId(id) || typeof name !== 'string' || name.length > MAX_ID_LENGTH) return null;
  if (!isOfficeHexColor(floor) || !isOfficeHexColor(wall)) return null;
  if (!Array.isArray(rects) || rects.length < 1 || rects.length > OFFICE_MAX_RECTS_PER_ROOM) return null;
  const parsed: OfficeRect[] = [];
  for (const rect of rects) {
    const next = parseRect(rect);
    if (!next) return null;
    parsed.push(next);
  }
  // 무늬는 없어도 되는 칸이다: 없거나 틀리면 칸 자체를 두지 않는다(예전 파일을 읽은 값이 예전과 글자 하나 다르지 않게).
  const pattern = parseOfficeFloorPattern(value.pattern);
  const room: OfficeRoom = pattern ? { id, name, rects: parsed, floor, wall, pattern } : { id, name, rects: parsed, floor, wall };
  // 방의 종류도 없어도 되는 칸이다: 테라스일 때만, 늘 맨 뒤에 적는다.
  const kind = parseOfficeRoomKind(value.kind);
  if (kind) room.kind = kind;
  return room;
}

function parseWallItem(value: unknown): OfficeWallItem | null {
  if (!isRecord(value)) return null;
  const { id, kind, side, line, from, to, y0, y1 } = value;
  if (!isId(id) || typeof kind !== 'string' || !(OFFICE_WALL_ITEM_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof side !== 'string' || !SIDES.includes(side) || !isCell(line)) return null;
  if (!isSpan(from) || !isSpan(to) || to <= from) return null;
  if (!isHeight(y0) || !isHeight(y1) || y1 <= y0) return null;
  const item: OfficeWallItem = { id, kind: kind as OfficeWallItemKind, side: side as OfficeWallSide, line, from, to, y0, y1 };
  // 없어도 되는 칸: 그 종류의 것이고 아는 값일 때만 옮겨 담는다. 틀리면 그 칸만 버린다(벽붙이는 산다).
  const { leaf, form, blind } = value;
  if ((kind === 'door' || kind === 'terrace') && typeof leaf === 'string' && (OFFICE_DOOR_LEAVES as readonly string[]).includes(leaf)) item.leaf = leaf as OfficeDoorLeaf;
  if (kind === 'window' && typeof form === 'string' && (OFFICE_WINDOW_FORMS as readonly string[]).includes(form)) item.form = form as OfficeWindowForm;
  if (kind === 'window' && (blind === 1 || blind === 2)) item.blind = blind;
  return item;
}

/**
 * 모르는 값을 벽 재질 한 줄로 읽는다. 틀리면 null(그 줄만 버린다). 아는 칸만 정해진 순서로 옮겨 담고,
 * 기본값(맑음 · 블라인드 걷음)과 유리가 아닌 재질의 비침 · 블라인드는 적지 않는다 — 파일에 적힌 모양이 하나뿐이게.
 */
export function parseOfficeWallSkin(value: unknown): OfficeWallSkin | null {
  if (!isRecord(value)) return null;
  const { dir, line, from, to, kind, dim, blind } = value;
  if ((dir !== 'h' && dir !== 'v') || !isCell(line) || !isCell(from) || !isCell(to) || to <= from || to - from > OFFICE_MAX_EXTENT) return null;
  if (typeof kind !== 'string' || !(OFFICE_WALL_SKIN_KINDS as readonly string[]).includes(kind)) return null;
  const skin: OfficeWallSkin = { dir, line, from, to, kind: kind as OfficeWallSkinKind };
  if (kind !== 'rail') {
    if (dim === 2 || dim === 3 || dim === 4) skin.dim = dim;
    if (blind === 1 || blind === 2) skin.blind = blind;
  }
  return skin;
}

/** 벽 재질 목록을 읽는다. 목록이 아니면 없는 것이고, 틀린 줄은 그 줄만 빠진다. 남은 것이 없으면 undefined(칸을 두지 않는다). */
export function parseOfficeWallSkins(value: unknown): OfficeWallSkin[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: OfficeWallSkin[] = [];
  for (const item of value) {
    const skin = parseOfficeWallSkin(item);
    if (skin) out.push(skin);
    if (out.length >= OFFICE_MAX_WALL_SKINS) break;
  }
  return out.length ? out : undefined;
}

/** 줄 바꿈 같은 조종 글자. 이름표 · 방 이름에는 들어가지 않는다. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * 모르는 값을 자리에 적어 둔 것으로 읽는다. 아는 칸만 정해진 순서로 옮겨 담는다. **틀려도 가구를 버리지 않는다**: 이름이 글자가
 * 아니거나 비었거나 너무 길거나 조종 글자가 들었으면 이름만, 주인이 id 모양이 아니면 주인만 뺀다. 남은 것이 없으면 undefined.
 */
export function parseOfficeSeatTag(value: unknown): OfficeSeatTag | undefined {
  if (!isRecord(value)) return undefined;
  const { name, owner } = value, tag: OfficeSeatTag = {};
  if (typeof name === 'string' && name.length > 0 && name.length <= OFFICE_SEAT_NAME_MAX && name.trim() === name && !CONTROL_CHARS.test(name)) tag.name = name;
  if (isId(owner) && !CONTROL_CHARS.test(owner)) tag.owner = owner;
  return tag.name === undefined && tag.owner === undefined ? undefined : tag;
}

/**
 * 모르는 값을 모양 옵션으로 읽는다. **틀려도 가구를 버리지 않는다**: 이름이나 값이 이상한 옵션은 그것만 빼고, 남는 것이 없으면
 * 칸 자체를 두지 않는다(undefined). 이름은 가나다순으로 적는다 — 파일에 적힌 모양이 하나뿐이게.
 */
export function parseOfficePropLook(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const look: Record<string, number> = {};
  let count = 0;
  for (const key of Object.keys(value).sort()) {
    const picked = value[key];
    if (!LOOK_KEY.test(key) || typeof picked !== 'number' || !Number.isInteger(picked) || picked < 0 || picked > OFFICE_MAX_LOOK_VALUE) continue;
    if (count >= OFFICE_MAX_LOOK_KEYS) break;
    look[key] = picked;
    count += 1;
  }
  return count > 0 ? look : undefined;
}

function parseProp(value: unknown): OfficeProp | null {
  if (!isRecord(value)) return null;
  const { id, kind, x, z, rot, tint } = value;
  if (!isId(id) || !isId(kind) || !isSpan(x) || !isSpan(z)) return null;
  if (rot !== 0 && rot !== 1 && rot !== 2 && rot !== 3) return null;
  // 칸의 순서는 늘 같다(id · kind · x · z · rot · tint · look · seat) — 예전 파일을 읽고 다시 쓴 글이 글자 하나 다르지 않게.
  const prop: OfficeProp = { id, kind, x, z, rot };
  if (tint !== undefined) {
    if (!isOfficeHexColor(tint)) return null;
    prop.tint = tint;
  }
  // 모양 옵션은 없어도 되는 칸이다: 없거나 틀리면 칸 자체를 두지 않는다(예전 파일을 읽은 값이 예전과 글자 하나 다르지 않게).
  const look = parseOfficePropLook(value.look);
  if (look) prop.look = look;
  // 자리에 적어 둔 것(이름표)도 없어도 되는 칸이다: 없거나 틀리면 칸 자체를 두지 않는다.
  const seat = parseOfficeSeatTag(value.seat);
  if (seat) prop.seat = seat;
  return prop;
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
  const rooms = parseList(value.rooms, OFFICE_MAX_ROOMS, parseRoom, (room) => room.id);
  const wallItems = parseList(value.wallItems, OFFICE_MAX_WALL_ITEMS, parseWallItem, (item) => item.id);
  const props = parseList(value.props, OFFICE_MAX_PROPS, parseProp, (prop) => prop.id);
  if (!rooms || rooms.length < 1 || !wallItems || !props) return null;
  // 모든 방을 두르는 네모가 한계를 넘으면 받지 않는다(칸 지도의 크기가 여기서 정해진다).
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const room of rooms) for (const r of room.rects) {
    minX = Math.min(minX, r.x); minZ = Math.min(minZ, r.z); maxX = Math.max(maxX, r.x + r.w); maxZ = Math.max(maxZ, r.z + r.d);
  }
  if (maxX - minX > OFFICE_MAX_EXTENT || maxZ - minZ > OFFICE_MAX_EXTENT) return null;
  const spawn = value.spawn;
  if (!isRecord(spawn) || !isSpan(spawn.x) || !isSpan(spawn.z)) return null;
  if (typeof spawn.dir !== 'string' || !FACINGS.includes(spawn.dir)) return null;
  const layout: OfficeLayout = { version: OFFICE_LAYOUT_VERSION, rooms, wallItems, props, spawn: { x: spawn.x, z: spawn.z, dir: spawn.dir as OfficeFacing } };
  // 벽 재질은 없어도 되는 칸이다: 없거나 다 틀렸으면 칸 자체를 두지 않는다(예전 파일을 읽은 값이 예전과 글자 하나 다르지 않게).
  const wallSkins = parseOfficeWallSkins(value.wallSkins);
  if (wallSkins) layout.wallSkins = wallSkins;
  return layout;
}

// ─── 이 PC 에 저장하는 파일 (1단계: 꾸미기는 한솔 계정만. 서버에는 2단계 시작 전에 올린다) ───

// 내 책상(3차 3-5): 내 자리와 짝인 책상 위에 올려 둔 소품과, 그 책상에서만 덮어쓰는 모양 옵션(모니터 수).
// 배치(layout — 나중에 서버로 올라가 모두가 같이 보는 것)가 아니라 계정의 것이라 mySeat 옆에 둔다.

/** 책상 하나에 올려 둘 수 있는 소품의 수. */
export const OFFICE_MY_DESK_MAX_ITEMS = 10;
/** 소품의 자리 눈금(칸): 책상 가운데에서 1/16칸씩(도트 두 점). 파일에는 눈금의 수(정수)를 적는다. */
export const OFFICE_MY_DESK_STEP = 1 / 16;
/** 자리 값(눈금의 수)의 한도. 책상 윗면보다 넉넉하게 받는다 — 윗면 안으로 다듬는 일은 그리는 쪽이 한다(domain/officeDeskTop.ts). */
export const OFFICE_MY_DESK_REACH = 64;
const DESK_ITEM_KIND = /^[a-z][a-z0-9-]{0,23}$/;

/**
 * 책상 위의 소품 하나. kind 는 미리 그려 둔 소품의 이름(`mug`)이거나 직접 그린 소품의 id(`drawn-3` — 그림 파일의 deskArts).
 * x · z 는 책상의 가운데에서 잰 자리(눈금의 수, 정수): +x 는 책상을 앞에서 볼 때 오른쪽, +z 는 앞(앉는 쪽)이다 — 책상을 돌려도,
 * 내 자리를 다른 책상으로 옮겨도 같은 자리에 놓인다.
 */
export interface OfficeMyDeskItem { kind: string; x: number; z: number }

/**
 * 내 책상에 내가 해 둔 것. **없어도 되는 칸이다** — 소품이 하나도 없고 덮어쓴 옵션도 없으면 칸 자체를 두지 않는다.
 * 이 칸을 모르는 옛 버전(v1.154.0 · v1.155.0)은 읽을 때 이 칸만 버린다(배치와 내 자리는 그대로다).
 * look 은 가구의 모양 옵션과 같은 모양이고, 내 책상을 그릴 때 배치의 값 위에 덮인다(지금은 `screens` 하나).
 */
export interface OfficeMyDesk {
  items: OfficeMyDeskItem[];
  look?: OfficePropLook;
}

/**
 * 모르는 값을 내 책상으로 읽는다. **틀려도 파일을 버리지 않는다**: 모양이 틀린 소품은 그것만 빼고, 한도를 넘는 것은 앞에서부터
 * 한도까지만, 옵션은 가구의 look 과 같은 규칙으로 읽는다. 남는 것이 없으면 undefined(칸 자체를 두지 않는다).
 * 모르는 종류의 소품은 모양이 맞으면 남긴다 — 새 버전에서 올린 소품이 이 버전을 거쳤다고 사라지지 않게(그리지 않을 뿐이다).
 */
export function parseOfficeMyDesk(value: unknown): OfficeMyDesk | undefined {
  if (!isRecord(value)) return undefined;
  const items: OfficeMyDeskItem[] = [];
  if (Array.isArray(value.items)) for (const item of value.items) {
    if (items.length >= OFFICE_MY_DESK_MAX_ITEMS) break;
    if (!isRecord(item)) continue;
    const { kind, x, z } = item;
    if (typeof kind !== 'string' || !DESK_ITEM_KIND.test(kind)) continue;
    if (typeof x !== 'number' || !Number.isInteger(x) || Math.abs(x) > OFFICE_MY_DESK_REACH) continue;
    if (typeof z !== 'number' || !Number.isInteger(z) || Math.abs(z) > OFFICE_MY_DESK_REACH) continue;
    // -0 은 파일에 0 으로 적힌다: 쓴 것과 읽은 것이 달라지지 않게 여기서 맞춘다.
    items.push({ kind, x: x + 0, z: z + 0 });
  }
  const look = parseOfficePropLook(value.look);
  if (items.length === 0 && !look) return undefined;
  return look ? { items, look } : { items };
}

/** 파일 한 개의 모양: 배치 한 벌(방 색 포함)과, 이 계정이 내 자리로 정한 의자(가구 id), 내 책상에 해 둔 것. */
export interface OfficeSavedLayout {
  version: typeof OFFICE_LAYOUT_VERSION;
  layout: OfficeLayout;
  mySeat: string | null;
  /** 내 책상의 소품과 모니터 수. 없어도 되는 칸. */
  myDesk?: OfficeMyDesk;
}

/** maxChars: 파일 한 개의 글자 수 상한. 평소 배치(가구 백 개)는 만 자가 안 된다. 칸마다 가장 긴 값으로 채운 배치만 넘는다. */
export const OFFICE_SAVED_LAYOUT = { version: OFFICE_LAYOUT_VERSION, maxChars: 200_000 } as const;
export const OFFICE_SAVED_LAYOUT_REFUSAL = {
  shape: '저장할 사무실 배치의 모양이 올바르지 않아요.',
  size: '저장할 사무실 배치가 너무 커요.',
} as const;

/**
 * 모르는 값을 저장 파일로 읽는다. 모양이 어긋나면 null(호출하는 쪽이 처음 배치로 시작한다). 아는 칸만 새 객체로 옮겨 담는다.
 * 가구 종류를 아는지는 여기서 보지 않는다 — 화면 쪽이 모르는 종류를 건너뛴다(domain/officeDeco.ts 의 sanitizeOfficeDeco).
 */
export function parseOfficeSavedLayout(value: unknown): OfficeSavedLayout | null {
  if (!isRecord(value) || value.version !== OFFICE_SAVED_LAYOUT.version) return null;
  const layout = parseOfficeLayout(value.layout);
  if (!layout) return null;
  const mySeat = value.mySeat === null ? null : isId(value.mySeat) ? value.mySeat : undefined;
  if (mySeat === undefined) return null;
  // 내 책상은 없어도 되는 칸이다: 없거나 틀리면 칸 자체를 두지 않는다(예전 파일을 읽은 값이 예전과 글자 하나 다르지 않게).
  const myDesk = parseOfficeMyDesk(value.myDesk);
  return myDesk ? { version: OFFICE_SAVED_LAYOUT.version, layout, mySeat, myDesk } : { version: OFFICE_SAVED_LAYOUT.version, layout, mySeat };
}

/** 저장해도 되는 값인지. 되면 null, 안 되면 까닭. */
export function officeSavedLayoutProblem(value: unknown): string | null {
  const parsed = parseOfficeSavedLayout(value);
  if (!parsed) return OFFICE_SAVED_LAYOUT_REFUSAL.shape;
  return JSON.stringify(parsed).length > OFFICE_SAVED_LAYOUT.maxChars ? OFFICE_SAVED_LAYOUT_REFUSAL.size : null;
}

/**
 * 한 계정의 파일 이름. 소문자·숫자·-·_ 밖의 글자가 든 id 는 UTF-8 16진수로 적는다 — 폴더 밖으로 나가지 못하고,
 * 대소문자만 다른 두 id 가 한 파일을 쓰지 않는다(Windows 는 둘을 가리지 않는다).
 */
export function officeLayoutFileName(userId: string): string {
  const name = /^[a-z0-9_-]{1,64}$/.test(userId) ? userId : '=' + Array.from(new TextEncoder().encode(userId), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `office-layout.${name}.json`;
}
