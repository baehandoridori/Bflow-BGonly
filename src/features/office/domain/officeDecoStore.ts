/**
 * 꾸미기 상태를 쥔 자리 — 지금의 배치, 되돌리기 기록, 꾸미기 모드(어느 도구인지, 무엇을 놓는 중인지, 고른 것, 끄는 중인 것)를
 * 한곳에서 쥐고, 무대(render/OfficeStage.ts)와 패널(ui/OfficeDecoPanel.tsx)이 같이 본다. three 도 DOM 도 React 도 없다.
 *
 * 도구가 넷이다(edit.tool).
 *  - prop: 가구 놓기·고르기·끌기(기본). 놓을 것을 고르지 않았을 때는 빈 바닥을 끌어 네모 안의 가구를 여러 개 고른다
 *    (Shift+누르기로 더하고 빼기, pickAll 로 방의 가구 전부). 여럿을 고르면 끌기 · nudge · 돌리기 · 지우기 · 복제 · 색이 덩어리째 된다.
 *    고른 것의 목록은 getState().picked 다. edit.selectedId 는 '꼭 하나를 골랐을 때만' 그 id 다(여럿이면 null) — 가구 하나에만
 *    해당하는 일(내 자리로, 한 개 돌리기)은 예전처럼 selectedId 만 보면 된다.
 *  - floor: 네모를 끌어 바닥 깔기. 기본은 '이어 붙이기'(edit.floorMode 'join') — 깔린 바닥에 닿으면 그 방이 넓어지고 벽이 생기지
 *    않는다. '새 방으로'('new')를 고르면 닿아 있어도 벽으로 나뉜 새 방이 된다. 방을 한 번 누르면 그 방을 고르고, 깔린 바닥 옆의
 *    빈칸 하나를 누르면 그 칸만 이어 붙는다. 이미 나뉜 방은 mergeRoom 으로 합친다(되돌리기 한 단계).
 *  - erase: 네모를 끌어 바닥 걷어 내기.
 *  - wall: 벽에 붙이는 것(문·창문·테라스 문·보드) 붙이기·고르기·끌어 옮기기.
 * 규칙은 officeDeco.ts(가구)와 officeRooms.ts(바닥·벽붙이)에 있고, 여기서는 그 결과를 되돌리기에 남기고 알린다.
 *
 * 듣는 길이 둘이다.
 *  - subscribe: 패널이 그릴 값(getState)이 바뀌었을 때만. 값은 바뀔 때마다 새 객체다(React 의 useSyncExternalStore 용).
 *  - watch: 위에 더해, 마우스가 가리키는 자리처럼 화면에만 영향을 주는 것이 바뀌었을 때도. 무대가 듣고 한 장 다시 그린다.
 *
 * 배치가 한 번 바뀔 때마다(가구 놓기 한 번, 끌어 옮기기 한 번, 바닥 깔기 한 번…) onCommit 을 부른다 — 저장은 그쪽이 한다.
 * 꾸미기를 켤 수 있는지는 만들 때 받은 canEdit 하나로 정한다(화면은 canEditOffice 의 값을 넘긴다).
 *
 * 내 자리(deco.mySeat)는 만들 때 내 계정(me)을 받았으면 의자의 주인 칸에서 셈한다 — 배치가 바뀌는 길(commit · 되돌리기 · 다시 하기 ·
 * replace …)이 모두 seated 를 거친다. me 를 주지 않으면 예전 그대로 mySeat 만 본다.
 */
import { OFFICE_MAX_PROPS, OFFICE_MAX_WALL_ITEMS, OFFICE_WALL_HEIGHT, isOfficeHexColor } from '../../../shared/officeLayout.ts';
import type { OfficeBlind, OfficeDoorLeaf, OfficeGlassDim, OfficeProp, OfficeWallItemKind, OfficeWallSkinKind, OfficeWindowForm } from '../../../shared/officeLayout.ts';
import {
  OFFICE_SEAT_SET, emptyOfficeHistory, officeGroupApart, officeDecoAdd, officeDecoDropFloorArt, officeDecoMySeat, officeDecoPatchProp, officeDecoPatchProps, officeDecoRemove, officeDecoRemoveKind,
  officeDecoRemoveMany, officeDecoRoomColor, officeDecoRoomKind, officeDecoRoomName, officeDecoRoomPattern, officeDecoSeatName, officeDecoSeatOwner, officeDecoSeated, officeDefaultDeco, officeDragSpot, officeFitField, officeGroupCopySpot, officeGroupFits, officeGroupTurn,
  officeHistoryPush, officeHistoryRedo, officeHistoryUndo, officePickProp, officePlaceOrigin, officePlaceParts, officePlaceShape, officePropFits, officePropsInBox, officePropsInRoom,
  officeRotatedProp, officeDecoPropOption, officeCanRotate, type OfficeModelCheck,
} from './officeDeco.ts';
import type { OfficeDeco, OfficeDraftProp, OfficeFitField, OfficeFloorPatternPatch, OfficeFloorPoint, OfficeHistory, OfficePlaceShape } from './officeDeco.ts';
import { OFFICE_FLOOR_PATTERNS, officeFloorPatternOf, officeFloorSecondOf } from './officeFloorArt.ts';
import { OFFICE_FURNITURE_GROUPS, OFFICE_ACTIVITY_GROUPS, officeFurniture, officeFurnitureOption, officeFurnitureSolids, officeLookWith, officePropOption, officePropRect } from './officeFurniture.ts';
import { officeDeskHit } from './officeDeskTop.ts';
import { OFFICE_MAX_BOARD_NUMBER, officeNextBoardNumber } from '../../../shared/officeBoards.ts';
import { buildOfficeGrid, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid, OfficeSolid } from './officeGrid.ts';
import {
  OFFICE_WALL_ITEM_SHAPES, officeCellRect, officeFloorErase, officeFloorPaint, officePickWallItem, officeRoomsMerge, officeWallAlongAim, officeWallEdgeAim,
  officeWallItemAdd, officeWallItemFits, officeWallItemMove, officeWallItemOption, officeWallItemRemove, officeWallItemShape, officeWallSnap, officeWhiteboardResize,
  officeWhiteboardSizeOf, officeWindowReshape,
  OFFICE_FLOOR_REFUSAL, OFFICE_WHITEBOARD_SIZES,
} from './officeRooms.ts';
import type { OfficeAim, OfficeFloorMode, OfficeWallSpot, OfficeWhiteboardSize } from './officeRooms.ts';
import {
  OFFICE_BLIND_NAMES, OFFICE_DOOR_LEAF_NAMES, OFFICE_GLASS_DIM_NAMES, OFFICE_WALL_SKIN_NAMES, OFFICE_WINDOW_MAX_WIDTH, OFFICE_WINDOW_MIN_WIDTH, OFFICE_WINDOW_SHAPES,
  officeWallEdgeStands, officeWallSkinPaint, officeWallSkinStretch, officeWallSpanTo, officeWallSpotOnRail, officeWindowFormOf,
} from './officeWallSkins.ts';
import type { OfficeWallSpan } from './officeWallSkins.ts';

export type OfficeEditTool = 'prop' | 'floor' | 'erase' | 'wall';
/** 벽 도구의 두 갈래: 벽에 붙이기(item — 문 · 창 · 보드)와 벽의 재질 칠하기(skin). */
export type OfficeWallMode = 'item' | 'skin';

export interface OfficeEditState {
  /** 꾸미기 모드가 켜져 있는지. */
  on: boolean;
  /** 지금 쥔 도구. */
  tool: OfficeEditTool;
  /** 지금 놓으려는 것: 가구 종류 이름, OFFICE_SEAT_SET, 또는 ''(없음). */
  place: string;
  /** 놓으려는 것을 돌린 횟수. */
  rot: OfficeProp['rot'];
  /** 놓으려는 것의 색. 없으면 템플릿의 첫 색. */
  tint: string | undefined;
  /** 놓으려는 것의 모양 옵션(책상의 모니터 수). 기본 모습이면 칸이 없다. 놓는 중일 때만 있다. */
  look?: OfficeProp['look'];
  /** 고른 가구의 id. */
  selectedId: string | null;
  /** 벽에 붙이려는 것의 종류. 없으면 ''(벽붙이를 고르고 옮기는 중). */
  wallKind: OfficeWallItemKind | '';
  /** 고른 벽붙이의 id. */
  wallId: string | null;
  /** 새로 붙일 화이트보드의 크기. */
  wallSize: OfficeWhiteboardSize;
  /** 새로 붙일 문 · 테라스 문의 문짝과, 새로 붙일 창의 모양. */
  wallLeaf: OfficeDoorLeaf | 'none';
  wallForm: OfficeWindowForm | 'normal';
  /** 벽 도구의 갈래: 붙이기(item) 또는 재질 칠하기(skin). */
  wallMode: OfficeWallMode;
  /** 칠하려는 재질(재질 칠하기에서). 없으면 ''(칠한 벽을 눌러 고르는 중). */
  skinKind: OfficeWallSkinKind | 'plain' | '';
  /** 고른 벽 구간(방금 칠했거나 눌러 고른 것): 비침 · 블라인드를 고칠 대상. */
  skinSpan: OfficeWallSpan | null;
  /** 고른 방(목록의 순서): 색을 바꾸고, 옆방을 합쳐 넣을 방. 바닥 도구로 방을 누르면 바뀐다. */
  roomIndex: number;
  /** 바닥을 까는 방식. join(기본): 닿은 방에 이어 붙인다. new: 닿아 있어도 새 방으로 깐다. 꾸미기를 켤 때마다 join 으로 돌아온다. */
  floorMode: OfficeFloorMode;
  /** 한 줄 안내(무엇이 됐는지, 왜 안 됐는지). */
  message: string;
}

export interface OfficeDecoState {
  deco: OfficeDeco;
  edit: OfficeEditState;
  canUndo: boolean;
  canRedo: boolean;
  /**
   * '직접 고르기'로 고른 색(가장 최근 것이 앞). 가구 · 벽 · 바닥 · 무늬의 둘째 색이 같이 쓴다 — 어디서 고른 색이든 다른 곳에
   * 다시 쓰기 쉽게 패널이 견본으로 보여 준다.
   */
  recentTints: readonly string[];
  /** 고른 가구들의 id(고른 순서). 하나만 골랐으면 [edit.selectedId], 없으면 빈 목록. 내용이 같으면 같은 배열이다. */
  picked: readonly string[];
  /** 가구 고르기에서 펼쳐 둔 묶음(OFFICE_FURNITURE_GROUPS 의 key, 직접 그린 그림은 'art'). 모두 접었으면 ''. 이 화면에 있는 동안만 기억한다. */
  group: string;
}

/** 가구 고르기에서 '직접 그린 그림' 묶음의 이름. */
export const OFFICE_ART_GROUP = 'art';

/** 최근에 쓴 색은 이만큼까지 보여 준다. */
export const OFFICE_RECENT_TINTS = 6;

/**
 * 직접 고른 색을 기억해 두는 곳. 화면은 그림 파일의 '내 색'(domain/officeArtStore.ts)을 넘긴다 — 도트 편집기의 내 색과 한 벌이고,
 * 껐다 켜도 남는다. 넘기지 않으면 이 가게가 화면에 있는 동안만 기억한다.
 */
export interface OfficeRecentColors {
  /** 가장 최근 것이 앞. */
  list(): readonly string[];
  /** 맨 앞에 둔다(이미 있으면 앞으로 옮긴다). */
  remember(hex: string): void;
}

function memoryRecentColors(): OfficeRecentColors {
  let colors: readonly string[] = [];
  return { list: () => colors, remember: (hex) => { colors = [hex, ...colors.filter((item) => item !== hex)].slice(0, OFFICE_RECENT_TINTS); } };
}

export interface OfficeDecoStoreOptions {
  initial: OfficeDeco;
  /** 꾸미기를 켤 수 있는 계정인지. */
  canEdit: boolean;
  /** 배치가 바뀌었다(편집 한 번이 끝날 때마다). */
  onCommit?: (deco: OfficeDeco) => void;
  /** 참을 주는 동안에는 꾸미기가 켜지지 않는다(받은 배치를 이 PC 의 파일에 쓰는 짧은 사이 — 켜자마자 화면이 통째로 바뀌지 않게). */
  held?: () => boolean;
  /** 직접 고른 색을 기억해 두는 곳. 없으면 화면에 있는 동안만 기억한다. */
  recent?: OfficeRecentColors;
  /**
   * 내 계정 id(같이 있기). 주면 '내 자리'는 주인이 나인 의자다. 꾸밀 수 있는 계정이면 받은 배치(initial)의 mySeat 의자에 주인이 없을 때 나로
   * 채운다 — 주인 칸을 쓰기 전의 파일이다. 여는 것만으로는 저장하지 않는다(다음에 저장할 때 함께 적힌다).
   */
  me?: string;
  /** 고를 수 없는 가구인가(손님 그림 놓기 v1.164.0 — 사무실의 가구와 다른 사람이 놓은 것). 놓을 때 겹치지 않게만 본다. */
  fixed?: (id: string) => boolean;
}

/** 놓으려는 것이 지금 가리킨 자리에 놓였을 때의 모습. */
export interface OfficePlacement {
  shape: OfficePlaceShape;
  origin: OfficeFloorPoint;
  parts: OfficeDraftProp[];
  box: OfficeSolid;
  ok: boolean;
  /** 모니터를 책상에 놓을 때는 바닥에 별개 가구를 만들지 않는다. */
  monitorDesk?: { id: string; screens: number };
}

/** 고른 가구(끄는 중이면 끌려간 자리의 모습). */
export interface OfficeSelection {
  prop: OfficeProp;
  box: OfficeSolid;
  ok: boolean;
  dragging: boolean;
}

/**
 * 여럿을 고른 덩어리(둘 이상), 또는 네모로 고르는 중에 그 안에 걸린 가구들(하나여도). 끄는 중이면 끌려간 자리의 모습이다.
 * 하나만 고른 것은 getSelection 이 예전처럼 준다.
 */
export interface OfficeGroup {
  /** 가구마다: 차지하는 네모와 그 가운데(무대가 movePropTo 로 옮길 자리). */
  items: ReadonlyArray<{ id: string; box: OfficeSolid; cx: number; cz: number }>;
  /** 옮긴 자리에 덩어리가 통째로 놓이는지. 하나라도 못 놓으면 false(전체가 못 놓는 표시). */
  ok: boolean;
  dragging: boolean;
  /** 아직 고른 것이 아니다: 네모로 고르는 중에 미리 보여 주는 것. */
  preview: boolean;
}

/** 바닥 도구가 지금 잡고 있는 네모(끌지 않을 때는 마우스 아래의 한 칸). */
export interface OfficeFloorArea { box: OfficeSolid; ok: boolean; erase: boolean; dragging: boolean }

/** 벽 위에 표시할 자리: 붙이려는 것이 놓일 자리, 또는 고른 벽붙이(끄는 중이면 끌려간 자리). */
export interface OfficeWallTarget extends OfficeWallSpot { y0: number; y1: number; ok: boolean }

interface Drag { id: string; offsetX: number; offsetZ: number; fromX: number; fromZ: number; x: number; z: number; ok: boolean }
/** 여럿을 함께 끄는 중: 잡은 가구가 제 규칙대로 반 칸에 맞춰 간 만큼(dx, dz) 모두가 같이 간다. */
interface GroupDrag {
  /** 잡은 가구(끌기 전의 모습)와, 잡은 곳이 그 모서리에서 떨어진 만큼. */
  grabbed: OfficeProp; offsetX: number; offsetZ: number;
  /** 덩어리의 가구들(끌기 전의 모습)과, 덩어리 밖의 가구가 막는 자리. */
  members: OfficeProp[]; field: OfficeFitField;
  dx: number; dz: number; ok: boolean;
  /** 한 번이라도 다른 자리로 갔는지. 끌지 않고 눌렀다 뗀 것은 '그 하나만 고르기'다. */
  moved: boolean;
}
/** 빈 바닥에서 끌어 잡는 고르기 네모(바닥의 자리). add 면(Shift) 고른 것에 더한다. */
/**
 * press: 바닥에 깔린 것(러그 · 바닥 그림) 위에서 누르기 시작했으면 그것의 id — 끌지 않고 떼면 그것을 고른다.
 * under: 누른 자리 밑에 깔린 것들의 id(겹쳐 깔린 러그까지) — 그 위에서 시작한 네모는 이것들을 통째로 둘렀을 때만 고른다.
 */
interface Band { ax: number; az: number; bx: number; bz: number; add: boolean; base: readonly string[]; press?: string; under?: readonly string[] }

/** 고른 것이 없을 때 돌려 쓰는 빈 목록. */
const NO_PICKS: readonly string[] = Object.freeze([]) as readonly string[];
/** 고르기 네모는 누른 자리에서 이만큼(칸) 벗어나야 끌기로 친다. 그 안에서 뗀 것은 그냥 누른 것이다. */
const BAND_SLOP = 0.2;

/** 고르기 네모를 반 칸 눈금에 맞춘 것(바깥쪽으로). 아직 끌지 않았으면 null. */
function bandBox(band: Band): OfficeSolid | null {
  if (Math.abs(band.bx - band.ax) < BAND_SLOP && Math.abs(band.bz - band.az) < BAND_SLOP) return null;
  return {
    x0: Math.floor(Math.min(band.ax, band.bx) * 2) / 2 + 0, z0: Math.floor(Math.min(band.az, band.bz) * 2) / 2 + 0,
    x1: Math.ceil(Math.max(band.ax, band.bx) * 2) / 2 + 0, z1: Math.ceil(Math.max(band.az, band.bz) * 2) / 2 + 0,
  };
}
interface Area { ax: number; az: number; bx: number; bz: number; fromRoom: number; erase: boolean; ok: boolean }
interface WallDrag { id: string; spot: OfficeWallSpot; ok: boolean }
/** 재질을 칠하려고 벽을 따라 끄는 중: 누른 변과 지금까지 잡힌 구간. */
interface SkinDrag { start: { dir: 'h' | 'v'; line: number; at: number }; span: OfficeWallSpan }

const IDLE_EDIT: OfficeEditState = {
  on: false, tool: 'prop', place: '', rot: 0, tint: undefined, selectedId: null, wallKind: '', wallId: null, wallSize: 'normal',
  wallLeaf: 'none', wallForm: 'normal', wallMode: 'item', skinKind: '', skinSpan: null, roomIndex: 0, floorMode: 'join', message: '',
};

/** 재질 칠하기의 한 줄 안내. */
export const OFFICE_SKIN_HINT = '재질을 고르고 벽을 따라 끌면 칠해집니다. 칠한 벽을 누르면 비침과 블라인드를 고칩니다.';

/** 바닥 도구의 한 줄 안내(까는 방식마다). */
export const OFFICE_FLOOR_MODE_HINTS: Readonly<Record<OfficeFloorMode, string>> = {
  join: '네모를 끌어 바닥을 깝니다. 깔린 바닥에 닿으면 벽 없이 그 방에 이어 붙어요.',
  new: '네모를 끌면 벽으로 나뉜 새 방이 됩니다. 깔린 바닥에 닿아 있어도요.',
};

export const OFFICE_TOOL_HINTS: Readonly<Record<OfficeEditTool, string>> = {
  prop: '가구를 고르고 바닥을 누르면 놓입니다. 빈 바닥을 끌면 놓인 가구를 여러 개 고릅니다.',
  floor: OFFICE_FLOOR_MODE_HINTS.join,
  erase: '끌어서 잡은 네모 안의 바닥을 걷어 냅니다. 그 위의 가구도 함께 지워집니다.',
  wall: '붙일 것을 고르고 벽을 누르세요. 붙인 것은 끌어서 옮깁니다.',
};

const WALL_NEEDS: Readonly<Record<OfficeWallItemKind, string>> = {
  door: '문은 방과 방 사이의 벽에 붙여요.',
  terrace: '테라스 문은 바깥벽에 붙여요.',
  window: '창문은 바깥벽에 붙여요.',
  whiteboard: '보드는 방의 북쪽 벽(화면 위쪽 벽)에 걸어요.',
  notice: '보드는 방의 북쪽 벽(화면 위쪽 벽)에 걸어요.',
  calendar: '보드는 방의 북쪽 벽(화면 위쪽 벽)에 걸어요.',
};

/** 이름 뒤에 붙는 '으로 / 로': 받침이 없거나 ㄹ 받침이면 '로'. 한글로 끝나지 않으면 '(으)로'. */
export function officeRoWord(name: string): string {
  const code = name.trim().slice(-1).charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code < 11172)) return '(으)로';
  const tail = code % 28;
  return tail === 0 || tail === 8 ? '로' : '으로';
}

const FLOOR_NEEDS_DRAG = '빈 곳에서는 끌어서 네모를 잡아 주세요. 깔린 바닥 바로 옆의 빈칸은 한 번 눌러도 이어 붙어요.';
const FLOOR_NEW_NEEDS_DRAG = '새 방은 끌어서 네모를 잡아 주세요.';

function roomName(deco: OfficeDeco, index: number): string {
  return deco.layout.rooms[index]?.name || `방 ${index + 1}`;
}

const GROUP_HINT = '끌거나 방향키로 함께 옮깁니다.';
/** 복제한 것이 화면 밖에 놓였을 때(보이는 빈자리가 없었다) 알리는 말. */
export const OFFICE_COPY_HIDDEN_HINT = '화면 밖에 놓였어요. 마우스 휠로 물러나면 보입니다.';

/**
 * 색 고르기 창에서 끄는 것 하나 — 고른 가구의 색, 방의 바닥색 · 벽색, 방 무늬의 둘째 색.
 * 앱의 엔진(Electron 33)에서 창이 보내는 소식은 이렇다(진짜 창으로 쟀다): 끄는 동안 값마다 한 번씩(live), 새 색으로 닫히면
 * '닫혔다' 한 번 — 창을 닫은 그 누름이 무대에 닿고 나서 10ms 쯤 뒤에 온다. Esc 는 처음 색을 한 번 더 보낼 뿐 '닫혔다'가 없다.
 */
interface LiveTarget {
  /** 무엇을 끄는가. 다른 것을 끌기 시작하면 앞의 것은 거기서 끝난다. */
  key: string;
  /** 그것이 지금 보이는 색(가구는 제 색이 없으면 기본 색, 둘째 색은 고른 것이 없으면 바닥색에서 계산한 색). */
  value: (deco: OfficeDeco) => string | undefined;
  /** 패널이 아직 그것을 보여 주는가(그 가구를 고른 채인가, 그 방을 고른 채인가). 아니면 '닫혔다'는 오지 않거나 다른 것의 색을 들고 온다. */
  shown: (edit: OfficeEditState) => boolean;
  /** 직접 고르는 색이면 그 색(가구 · 벽 · 바닥 · 무늬의 둘째 색). 끝날 때 '최근에 쓴 색'에 남긴다. */
  tint?: string;
  /**
   * 끌기 시작할 때 색 칸이 보여 주던 색(창이 Esc 로 다시 보내는 색). 여럿을 고른 덩어리의 색이 섞여 있으면 칸은 견본의 첫 색을
   * 보여 주는데, 그 색 하나를 모두에게 칠해서는 처음 모습이 되지 않는다 — 이 색이 다시 오면 끌기 전의 배치를 그대로 돌려준다.
   */
  from?: string;
}

interface LiveColor extends LiveTarget {
  /** 끌기 전의 배치와 되돌리기 기록. 처음 색이 다시 오면(Esc) 이것으로 고스란히 돌아간다. */
  base: OfficeDeco;
  back: OfficeHistory<OfficeDeco>;
}

export class OfficeDecoStore {
  private state: OfficeDecoState;
  private history: OfficeHistory<OfficeDeco> = emptyOfficeHistory();
  private grid: OfficeGrid;
  /** 마우스가 가리키는 곳. 바닥 밖이면 null. */
  private aim: OfficeAim | null = null;
  private drag: Drag | null = null;
  /** 여럿을 함께 끄는 중이면 그것(가구 고르기의 펼친 묶음 group 과는 다른 것이다). */
  private haul: GroupDrag | null = null;
  private band: Band | null = null;
  /** 고른 가구들의 id(고른 순서). 하나면 edit.selectedId 와 같고, 여럿이면 edit.selectedId 는 null 이다 — put 이 맞춘다. */
  private picks: readonly string[] = NO_PICKS;
  private area: Area | null = null;
  private wallDrag: WallDrag | null = null;
  private skinDrag: SkinDrag | null = null;
  private shape: OfficePlaceShape | null = null;
  private personalMonitor: { id: string; screens: number; clear: () => void } | null = null;
  /** 색 고르기 창에서 끄는 중인 것(없으면 null): 화면에는 바로 보이지만 저장과 되돌리기 기록은 한 번만 남긴다. */
  private live: LiveColor | null = null;
  /** '직접 고르기'로 고른 색(가장 최근 것이 앞)과 그것을 기억해 두는 곳. 배치 파일에는 적지 않는다. */
  private recent: OfficeRecentColors;
  private recentTints: readonly string[];
  private remembering = false;
  /** 가구 고르기에서 펼쳐 둔 묶음. 꾸미기를 껐다 켜도 남는다(이 화면에 있는 동안) — 파일에 적지 않는다. */
  private group: string = OFFICE_FURNITURE_GROUPS[0].key;
  /** 테라스에서 꾸미기를 켜 '야외' 묶음을 대신 펼쳐 줬을 때, 그 전에 펼쳐 두었던 묶음(실내에서 다시 켜면 돌려놓는다). 아니면 null. */
  private groupBefore: string | null = null;
  private here: () => OfficeFloorPoint | null = () => null;
  private standers: () => readonly OfficeFloorPoint[] = () => [];
  private seen: ((box: OfficeSolid) => boolean) | null = null;
  private isModel?: OfficeModelCheck;
  private readonly canEdit: boolean;
  private readonly held: (() => boolean) | undefined;
  private readonly me: string | undefined;
  private readonly fixed: ((id: string) => boolean) | undefined;
  /** '처음 배치로'가 돌아갈 곳. 내 계정을 알면 그 배치의 내 자리에 주인이 채워진 것이다. */
  private readonly home: OfficeDeco;
  private readonly onCommit: ((deco: OfficeDeco) => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<() => void>();

  constructor(options: OfficeDecoStoreOptions) {
    this.canEdit = options.canEdit;
    this.held = options.held;
    this.me = options.me;
    this.fixed = options.fixed;
    this.onCommit = options.onCommit;
    const first = officeDefaultDeco(), given = options.initial;
    this.home = this.seated(first, this.canEdit);
    // 처음 배치로 열었으면 '처음 배치로'가 돌아갈 곳과 같은 것이다(눌러도 되돌리기 칸이 늘지 않게).
    const initial = this.me !== undefined && given.layout === first.layout && given.mySeat === first.mySeat ? this.home : this.seated(given, this.canEdit);
    this.recent = options.recent ?? memoryRecentColors();
    this.recentTints = this.recent.list().slice(0, OFFICE_RECENT_TINTS);
    this.state = { deco: initial, edit: IDLE_EDIT, canUndo: false, canRedo: false, recentTints: this.recentTints, picked: this.picks, group: this.group };
    this.grid = OfficeDecoStore.gridOf(initial);
  }

  /** 고를 수 있는 가구만(fixed 를 뺀 것). */
  private pickable(props: readonly OfficeProp[]): readonly OfficeProp[] {
    const fixed = this.fixed;
    return fixed ? props.filter((prop) => !fixed(prop.id)) : props;
  }

  /** 내 자리를 주인 칸에서 다시 셈한 것. 내 계정을 모르면 받은 것 그대로다. */
  private seated(deco: OfficeDeco, fill = false): OfficeDeco {
    return this.me === undefined ? deco : officeDecoSeated(deco, this.me, fill);
  }

  private static gridOf(deco: OfficeDeco): OfficeGrid {
    return buildOfficeGrid(deco.layout, officeFurnitureSolids(deco.layout.props));
  }

  // ─── 읽기 ───

  readonly getState = (): OfficeDecoState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  readonly watch = (listener: () => void): (() => void) => {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  };

  /** 지금 배치의 칸 지도(가구가 막는 자리까지). 배치가 바뀔 때만 새로 만든다. */
  getGrid(): OfficeGrid {
    return this.grid;
  }

  /** 서 있는 사람들의 자리를 알려 줄 곳. 그 위에는 가구를 놓지 않고, 그 발밑의 바닥은 걷어 내지 않는다. */
  setStanders(read: () => readonly OfficeFloorPoint[]): void {
    this.standers = read;
  }

  /**
   * 바닥의 네모가 지금 화면에 다 보이는지 알려 줄 곳(무대가 준다 — 없으면 따지지 않는다). 복제한 것을 보이는 자리에 놓는 데 쓴다.
   */
  setSeen(test: ((box: OfficeSolid) => boolean) | null): void {
    this.seen = test;
  }

  /** 손님 그림의 계정 접두어까지 포함해서, 무대에서 실제 입체로 읽은 가구인지 확인한다. */
  setModelCheck(test: OfficeModelCheck | null): void {
    this.isModel = test ?? undefined;
  }

  canRotate(kind: string): boolean {
    return officeCanRotate(kind, this.isModel);
  }

  placeName(kind: string): string {
    if (this.isModel?.(kind)) return '3D 가구';
    return kind === OFFICE_SEAT_SET ? '자리 세트' : officeFurniture(kind)?.name ?? '';
  }

  /** 내가 있는 자리를 알려 줄 곳(앉아 있어도). 테라스에서 꾸미기를 켜면 가구 고르기가 '야외' 묶음부터 열린다. */
  setHere(read: () => OfficeFloorPoint | null): void {
    this.here = read;
  }

  /** '내 책상' 화면에서 바꾼 모니터 수도 현재 보이는 대수에 포함한다. */
  setPersonalMonitor(preference: { id: string; screens: number; clear: () => void } | null): void {
    this.personalMonitor = preference;
  }

  private monitorDeskAtAim() {
    if (!this.aim || this.state.edit.place !== 'monitor') return null;
    let nearest = Infinity, target: { id: string; screens: number; box: OfficeSolid } | null = null;
    for (const prop of this.state.deco.layout.props) {
      if (prop.kind !== 'desk') continue;
      const screens = this.personalMonitor?.id === prop.id ? this.personalMonitor.screens : officePropOption(prop, 'screens');
      const hit = officeDeskHit(prop, screens, this.aim);
      if (!hit || hit.far >= nearest) continue;
      const box = officePropRect(prop);
      if (!box) continue;
      target = { id: prop.id, screens, box };
      nearest = hit.far;
    }
    return target;
  }

  /** 놓으려는 것의 모양(마우스가 어디에 있든). 놓는 중이 아니면 null. 고른 것·돌림·색이 같으면 같은 객체다. */
  getPlaceShape(): OfficePlaceShape | null {
    // 책상 위에서는 이동식 받침대 대신 대상 책상의 테두리를 보여 준다.
    return this.state.edit.on && !this.monitorDeskAtAim() ? this.shape : null;
  }

  /** 놓으려는 것이 지금 가리킨 자리에 놓였을 때의 모습. 놓는 중이 아니거나 마우스가 바닥 밖이면 null. */
  getPlacement(): OfficePlacement | null {
    const shape = this.state.edit.on ? this.shape : null, point = this.aim;
    if (!shape || !point) return null;
    const desk = this.monitorDeskAtAim();
    if (desk) {
      const { box, id, screens } = desk;
      return { shape, box, origin: { x: box.x0, z: box.z0 }, parts: [], ok: screens < 3, monitorDesk: { id, screens } };
    }
    const origin = officePlaceOrigin(this.grid, shape, point), parts = officePlaceParts(shape, origin);
    const props = this.state.deco.layout.props, standers = this.standers();
    return {
      shape, origin, parts,
      box: { x0: origin.x, z0: origin.z, x1: origin.x + shape.w, z1: origin.z + shape.d },
      ok: parts.every((part) => officePropFits(this.grid, props, part, { standers })),
    };
  }

  /** 고른 가구. 끄는 중이면 끌려간 자리와 거기 놓을 수 있는지를 담는다. */
  getSelection(): OfficeSelection | null {
    const { edit, deco } = this.state;
    if (!edit.on || edit.place || !edit.selectedId) return null;
    const found = deco.layout.props.find((prop) => prop.id === edit.selectedId);
    if (!found) return null;
    const drag = this.drag && this.drag.id === found.id ? this.drag : null;
    const prop = drag ? { ...found, x: drag.x, z: drag.z } : found, box = officePropRect(prop);
    return box ? { prop, box, ok: drag ? drag.ok : true, dragging: !!drag } : null;
  }

  /** 여럿을 고른 것의 가구들(끌기 전의 모습). 가구 도구에서 둘 이상을 골랐을 때만. */
  private pickedProps(): OfficeProp[] | null {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'prop' || edit.place || this.picks.length < 2) return null;
    const ids = new Set(this.picks), members = deco.layout.props.filter((prop) => ids.has(prop.id) && officePropRect(prop));
    return members.length > 1 ? members : null;
  }

  /**
   * 여럿을 고른 덩어리. 끄는 중이면 끌려간 자리와 거기 통째로 놓을 수 있는지를 담는다. 네모로 고르는 중에는 그 안에 걸린 가구들을
   * 미리 보여 준다(preview). 고른 것이 하나 이하이고 네모도 없으면 null — 하나는 getSelection 이 준다.
   */
  getGroup(): OfficeGroup | null {
    const band = this.band ? bandBox(this.band) : null;
    let members: readonly OfficeProp[] | null, dx = 0, dz = 0;
    if (this.band && band) {
      // 고르는 중: 네모에 걸린 것과(Shift 면 이미 고른 것까지) — 뗐을 때 골라질 것들.
      const props = this.state.deco.layout.props, base = new Set(this.band.base), inside = new Set(this.bandInside(this.band, band));
      members = props.filter((prop) => (base.has(prop.id) || inside.has(prop.id)) && officePropRect(prop));
      if (!members.length) return null;
    } else if (this.haul) {
      members = this.haul.members; dx = this.haul.dx; dz = this.haul.dz;
    } else members = this.pickedProps();
    if (!members) return null;
    const items: Array<{ id: string; box: OfficeSolid; cx: number; cz: number }> = [];
    for (const member of members) {
      const rect = officePropRect(member);
      if (!rect) continue;
      const box = { x0: rect.x0 + dx, z0: rect.z0 + dz, x1: rect.x1 + dx, z1: rect.z1 + dz };
      items.push({ id: member.id, box, cx: (box.x0 + box.x1) / 2, cz: (box.z0 + box.z1) / 2 });
    }
    return { items, ok: this.haul ? this.haul.ok : true, dragging: !!this.haul, preview: !!band };
  }

  /**
   * 고른 것이 차지하는 바닥의 네모: 가구(여럿이면 모두를 담는 네모), 벽 도구에서는 고른 벽붙이 · 고른 벽 구간(벽 선 위라 한쪽 폭이 0 이다).
   * 고른 것이 없으면 null. 마우스를 따라다니는 미리 보기와 아직 끌고 있는 고르기 네모는 고른 것이 아니다.
   */
  getPickedBox(): OfficeSolid | null {
    const { edit, deco } = this.state;
    if (!edit.on) return null;
    if (edit.tool === 'wall') {
      const item = deco.layout.wallItems.find((found) => found.id === edit.wallId), span = item ?? edit.skinSpan;
      if (!span) return null;
      const across = item ? item.side === 'N' || item.side === 'S' : edit.skinSpan?.dir === 'h';
      return across ? { x0: span.from, z0: span.line, x1: span.to, z1: span.line } : { x0: span.line, z0: span.from, x1: span.line, z1: span.to };
    }
    const one = this.getSelection();
    if (one) return one.box;
    const group = this.band ? null : this.getGroup();
    if (!group?.items.length) return null;
    const boxes = group.items.map((item) => item.box);
    return {
      x0: Math.min(...boxes.map((box) => box.x0)), z0: Math.min(...boxes.map((box) => box.z0)),
      x1: Math.max(...boxes.map((box) => box.x1)), z1: Math.max(...boxes.map((box) => box.z1)),
    };
  }

  /** 끌어 잡고 있는 고르기 네모(반 칸 눈금에 맞춘 바닥의 자리). 끌지 않았으면 null. */
  getBand(): OfficeSolid | null {
    return this.band ? bandBox(this.band) : null;
  }

  /**
   * 가구 도구에서 마우스가 할 일을 알리는 커서: 놓인 가구 위는 'move'(끌어 옮기기), 빈 바닥은 'crosshair'(끌어 여러 개 고르기).
   * 놓을 것을 고른 동안에는 ''(미리 보기가 따라다닌다 — 누르면 놓인다). 다른 도구도 ''.
   */
  getCursor(): '' | 'move' | 'crosshair' {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'prop' || edit.place) return '';
    if (this.drag || this.haul) return 'move';
    if (this.band) return 'crosshair';
    if (!this.aim) return '';
    const hit = officePickProp(this.pickable(deco.layout.props), this.aim.x, this.aim.z);
    if (!hit) return 'crosshair';
    // 깔린 것(러그 · 바닥 그림)은 고른 뒤에야 끌린다 — 그 전에는 그 위에서 끌면 고르기 네모다(pointerDown 과 같은 규칙).
    return officeFurniture(hit.kind)?.solid === null && !this.picks.includes(hit.id) ? 'crosshair' : 'move';
  }

  /** 바닥 도구가 잡고 있는 네모. 끌지 않을 때는 마우스 아래의 한 칸. 바닥 도구가 아니면 null. */
  getFloorArea(): OfficeFloorArea | null {
    const { edit } = this.state;
    if (!edit.on || (edit.tool !== 'floor' && edit.tool !== 'erase')) return null;
    const area = this.area;
    if (area) {
      const r = officeCellRect(area.ax, area.az, area.bx, area.bz);
      return { box: { x0: r.x, z0: r.z, x1: r.x + r.w, z1: r.z + r.d }, ok: area.ok, erase: area.erase, dragging: true };
    }
    if (!this.aim) return null;
    const cx = Math.floor(this.aim.x), cz = Math.floor(this.aim.z);
    return { box: { x0: cx, z0: cz, x1: cx + 1, z1: cz + 1 }, ok: true, erase: edit.tool === 'erase', dragging: false };
  }

  /** 벽 위에 표시할 자리: 붙이려는 것이 놓일 자리, 또는 고른 벽붙이. 벽 도구가 아니거나 가리키는 벽이 없으면 null. */
  getWallTarget(): OfficeWallTarget | null {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall') return null;
    if (edit.wallMode === 'skin') {
      // 재질 칠하기: 끄는 중인 구간 > (재질을 쥐었으면) 마우스 아래의 한 칸 > 고른 구간 > 마우스 아래의 한 칸.
      const hover = this.aim ? officeWallEdgeAim(this.grid, this.aim) : null;
      const hovered = hover ? { dir: hover.dir, line: hover.line, from: hover.at, to: hover.at + 1 } : null;
      const span = this.skinDrag ? this.skinDrag.span : edit.skinKind && hovered ? hovered : edit.skinSpan ?? hovered;
      return span ? this.spanTarget(span) : null;
    }
    if (edit.wallKind) {
      if (!this.aim) return null;
      const shape = this.wallShape(edit), spot = officeWallSnap(this.grid, edit.wallKind, shape.width, this.aim);
      if (!spot) return null;
      return { ...spot, y0: shape.y0, y1: shape.y1, ok: this.wallFits(edit.wallKind, spot) };
    }
    const item = deco.layout.wallItems.find((found) => found.id === edit.wallId);
    if (!item) return null;
    const drag = this.wallDrag && this.wallDrag.id === item.id ? this.wallDrag : null;
    const spot: OfficeWallSpot = drag ? drag.spot : { side: item.side, line: item.line, from: item.from, to: item.to };
    return { ...spot, y0: item.y0, y1: item.y1, ok: drag ? drag.ok : true };
  }

  /** 새로 붙일 것의 폭과 높이: 창문은 고른 모양(보통 · 넓은 창 · 통창)을, 화이트보드는 고른 크기를 따른다. */
  private wallShape(edit: OfficeEditState): { width: number; y0: number; y1: number } {
    return edit.wallKind === 'window' ? OFFICE_WINDOW_SHAPES[edit.wallForm] : officeWallItemShape(edit.wallKind || 'door', edit.wallSize);
  }

  /** 이 자리에 붙일 수 있는지: 맞는 벽 위이고 다른 것과 겹치지 않으며, 난간이 아니다(문은 난간에도 낸다). */
  private wallFits(kind: OfficeWallItemKind, spot: OfficeWallSpot, skipId?: string): boolean {
    const layout = this.state.deco.layout;
    return officeWallItemFits(this.grid, layout.wallItems, { kind, ...spot }, skipId) && !(kind !== 'door' && officeWallSpotOnRail(layout.wallSkins, spot));
  }

  /** 벽 구간 하나를 벽 위의 표시로: 남쪽 낮은 턱이면 턱 높이로 보여 준다. */
  private spanTarget(span: OfficeWallSpan): OfficeWallTarget {
    const curb = span.dir === 'h' && officeRoomAt(this.grid, span.from, span.line) < 0 && officeRoomAt(this.grid, span.from, span.line - 1) >= 0;
    return { side: span.dir === 'v' ? 'W' : curb ? 'S' : 'N', line: span.line, from: span.from, to: span.to, y0: 0, y1: OFFICE_WALL_HEIGHT, ok: true };
  }

  /** 무엇이든 끄는 중인지(가구, 가구 덩어리, 고르기 네모, 바닥 네모, 벽붙이, 재질 칠하기). */
  isDragging(): boolean {
    return !!(this.drag || this.haul || this.band || this.area || this.wallDrag || this.skinDrag);
  }

  // ─── 꾸미기 모드 ───

  /** 꾸미기를 켜고 끈다. 꾸밀 수 없는 계정이면 켜지지 않는다. */
  setOn(on: boolean): void {
    if (on && (!this.canEdit || this.held?.())) return;
    if (on === this.state.edit.on) return;
    this.endLiveColor();
    this.dropGestures(); this.aim = null; this.shape = null;
    if (on) this.suggestGroup();
    this.put(this.state.deco, { ...IDLE_EDIT, on, message: on ? OFFICE_TOOL_HINTS.prop : '' });
  }

  /**
   * 꾸미기를 켤 때: 테라스에 서 있으면 가구 고르기의 '야외' 묶음을 펼쳐 둔다(재떨이 · 벤치 · 파라솔이 거기 있다). 실내에서 다시 켜면
   * 그 전에 펼쳐 두었던 묶음으로 돌려놓는다 — 그사이 직접 다른 묶음을 펼쳤으면 그대로 둔다.
   */
  private suggestGroup(): void {
    const at = this.here(), room = at ? officeRoomAt(this.grid, Math.floor(at.x), Math.floor(at.z)) : -1;
    const terrace = this.state.deco.layout.rooms[room]?.kind === 'terrace';
    if (terrace) {
      if (this.group !== 'outdoor') { this.groupBefore = this.group; this.group = 'outdoor'; }
    } else if (this.groupBefore !== null) {
      if (this.group === 'outdoor') this.group = this.groupBefore;
      this.groupBefore = null;
    }
  }

  /** 도구를 바꾼다. 놓던 것·고른 것은 내려놓는다. */
  setTool(tool: OfficeEditTool): void {
    const { edit } = this.state;
    if (!edit.on || tool === edit.tool) return;
    this.endLiveColor();
    this.dropGestures(); this.shape = null;
    const message = tool === 'floor' ? OFFICE_FLOOR_MODE_HINTS[edit.floorMode] : tool === 'wall' && edit.wallMode === 'skin' ? OFFICE_SKIN_HINT : OFFICE_TOOL_HINTS[tool];
    this.put(this.state.deco, { ...edit, tool, place: '', rot: 0, tint: undefined, selectedId: null, wallKind: '', wallId: null, skinKind: '', skinSpan: null, message });
  }

  /** 벽 도구의 갈래를 바꾼다: 벽에 붙이기(item) 또는 재질 칠하기(skin). 붙이던 것 · 고른 것은 내려놓는다. */
  setWallMode(mode: OfficeWallMode): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || (mode !== 'item' && mode !== 'skin') || mode === edit.wallMode) return;
    this.wallDrag = null; this.skinDrag = null;
    this.put(deco, { ...edit, wallMode: mode, wallKind: '', wallId: null, skinKind: '', skinSpan: null, message: mode === 'skin' ? OFFICE_SKIN_HINT : OFFICE_TOOL_HINTS.wall });
  }

  /** 칠할 재질을 고른다. 같은 것을 다시 고르거나 '' 를 주면 내려놓는다(칠한 벽을 눌러 고르는 쪽으로 돌아간다). */
  chooseSkin(kind: OfficeWallSkinKind | 'plain' | ''): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || edit.wallMode !== 'skin') return;
    const next = kind === edit.skinKind ? '' : kind;
    if (next && !OFFICE_WALL_SKIN_NAMES[next]) return;
    this.skinDrag = null;
    this.put(deco, { ...edit, skinKind: next, skinSpan: null, message: next ? `벽을 따라 끌어 칠하세요: ${OFFICE_WALL_SKIN_NAMES[next]}` : OFFICE_SKIN_HINT });
  }

  /** 고른 벽 구간의 유리 옵션을 고친다: 비침(dim 1~4) 또는 블라인드(0 걷음 · 1 반 · 2 내림). 되돌리기 한 단계. 유리가 아닌 칸은 그대로다. */
  setSkinOption(patch: { dim?: OfficeGlassDim; blind?: 0 | OfficeBlind }): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || !edit.skinSpan) return;
    const result = officeWallSkinPaint(deco, this.grid, edit.skinSpan, { dim: patch.dim, blind: patch.blind });
    if (!result.ok || result.changed === 0) return;
    const message = patch.dim !== undefined ? `비침을 바꿨어요: ${OFFICE_GLASS_DIM_NAMES[patch.dim]}` : `블라인드: ${OFFICE_BLIND_NAMES[patch.blind ?? 0]}`;
    this.commit(result.deco, { message });
  }

  /**
   * 문짝을 고른다(문짝 없음 · 나무 · 유리 · 젖빛). 붙여 둔 문 · 테라스 문을 골라 둔 채면 그 문의 문짝을 바꾸고(되돌리기 한 단계),
   * 그 밖에는 다음에 붙일 문의 문짝을 정한다.
   */
  chooseDoorLeaf(leaf: OfficeDoorLeaf | 'none'): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || !OFFICE_DOOR_LEAF_NAMES[leaf]) return;
    const item = edit.wallKind ? null : deco.layout.wallItems.find((found) => found.id === edit.wallId && (found.kind === 'door' || found.kind === 'terrace'));
    if (!item) { this.put(deco, { ...edit, wallLeaf: leaf, message: `문짝: ${OFFICE_DOOR_LEAF_NAMES[leaf]}` }); return; }
    const next = officeWallItemOption(deco, item.id, { leaf });
    if (next !== deco) this.commit(next, { wallLeaf: leaf, message: `문짝을 바꿨어요: ${OFFICE_DOOR_LEAF_NAMES[leaf]}` });
  }

  /**
   * 창의 모양을 고른다(보통 · 넓은 창 · 통창). 붙여 둔 창문을 골라 둔 채면 그 창을 바꾸고(되돌리기 한 단계 — 높이와 폭이 그 모양의
   * 처음 값이 된다), 그 밖에는 다음에 붙일 창의 모양을 정한다.
   */
  chooseWindowForm(form: OfficeWindowForm | 'normal'): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || !OFFICE_WINDOW_SHAPES[form]) return;
    const item = edit.wallKind ? null : deco.layout.wallItems.find((found) => found.id === edit.wallId && found.kind === 'window');
    if (!item) { this.put(deco, { ...edit, wallForm: form, message: `창의 모양: ${OFFICE_WINDOW_SHAPES[form].name}` }); return; }
    // 같은 모양이면 할 일이 없다 — 높이도 그 모양일 때만. 옛 버전(v1.155.0)이 다시 저장한 통창은 모양 칸이 떨어지고 높이만 남아
    // '보통'으로 읽히는데, 그때 '보통'을 누르면 보통 창의 높이로 돌아가야 한다.
    const shape = OFFICE_WINDOW_SHAPES[form];
    if (officeWindowFormOf(item) === form && item.y0 === shape.y0 && item.y1 === shape.y1) return;
    this.wallDrag = null;
    const next = officeWindowReshape(this.grid, deco, item.id, { form });
    if (!next || !this.itemKeepsOffRail(next, item.id)) { this.say('이 벽에서는 그 모양으로 바꿀 수 없어요. 벽이 좁거나 옆의 것과 겹쳐요.'); return; }
    this.commit(next, { wallForm: form, message: `창의 모양을 바꿨어요: ${OFFICE_WINDOW_SHAPES[form].name}` });
  }

  /** 고른 창문의 폭을 한 칸 넓히거나(1) 좁힌다(-1). 가운데를 지키고, 벽 안에서만. 되돌리기 한 단계. */
  nudgeWindowWidth(delta: 1 | -1): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || edit.wallKind) return;
    const item = deco.layout.wallItems.find((found) => found.id === edit.wallId && found.kind === 'window');
    if (!item) return;
    const width = item.to - item.from + delta;
    if (width < OFFICE_WINDOW_MIN_WIDTH - 1e-6) { this.say(`창은 ${OFFICE_WINDOW_MIN_WIDTH}칸보다 좁힐 수 없어요.`); return; }
    if (width > OFFICE_WINDOW_MAX_WIDTH + 1e-6) { this.say(`창은 ${OFFICE_WINDOW_MAX_WIDTH}칸까지 넓힐 수 있어요.`); return; }
    this.wallDrag = null;
    const next = officeWindowReshape(this.grid, deco, item.id, { width });
    if (!next || !this.itemKeepsOffRail(next, item.id)) { this.say('더 넓힐 수 없어요. 벽이 끝나거나 옆의 것과 겹쳐요.'); return; }
    if (next !== deco) this.commit(next, { message: `창의 폭: ${width}칸` });
  }

  /** 크기나 모양을 바꾼 벽붙이가 난간에 걸치지 않는지. */
  private itemKeepsOffRail(next: OfficeDeco, id: string): boolean {
    const item = next.layout.wallItems.find((found) => found.id === id);
    return !item || !officeWallSpotOnRail(next.layout.wallSkins, item);
  }

  /** 고른 창문의 블라인드를 바꾼다(0 걷음 · 1 반 · 2 내림). 되돌리기 한 단계. */
  setWindowBlind(blind: 0 | OfficeBlind): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || edit.wallKind) return;
    const item = deco.layout.wallItems.find((found) => found.id === edit.wallId && found.kind === 'window');
    if (!item) return;
    const next = officeWallItemOption(deco, item.id, { blind });
    if (next !== deco) this.commit(next, { message: `블라인드: ${OFFICE_BLIND_NAMES[blind]}` });
  }

  /** 바닥을 까는 방식을 고른다: 이어 붙이기(join) 또는 새 방으로(new). */
  setFloorMode(mode: OfficeFloorMode): void {
    const { edit, deco } = this.state;
    if (!edit.on || (mode !== 'join' && mode !== 'new') || mode === edit.floorMode) return;
    this.area = null;
    this.put(deco, { ...edit, floorMode: mode, message: OFFICE_FLOOR_MODE_HINTS[mode] });
  }

  /**
   * 고른 방(edit.roomIndex)에 옆방(other)을 합쳐 넣는다: 사이 벽이 없어지고 고른 방의 이름과 색을 따른다. 되돌리기 한 단계.
   * 그 벽에 붙어 있던 문·보드는 함께 떼어진다(되돌리면 돌아온다). 맞닿아 있지 않으면 까닭만 알린다.
   */
  mergeRoom(other: number): void {
    const { edit, deco } = this.state;
    if (!edit.on) return;
    this.endLiveColor();
    this.dropGestures();
    const keepName = roomName(deco, edit.roomIndex), otherName = roomName(deco, other);
    const result = officeRoomsMerge(deco, edit.roomIndex, other);
    if (!result.ok) { this.say(result.reason); return; }
    const lost = result.lostItems ? ` 사이 벽에 붙어 있던 것 ${result.lostItems}개는 함께 뗐어요.` : '';
    this.commit(result.deco, { roomIndex: result.room, selectedId: null, wallId: null, message: `합쳤어요: ${otherName} → ${keepName}. 사이 벽이 없어졌습니다.${lost} 되돌리기로 취소할 수 있어요.` });
  }

  /** 놓을 것을 고른다. 같은 것을 다시 고르거나 '' 를 주면 그만둔다. */
  choose(place: string): void {
    if (!this.state.edit.on || this.state.edit.tool !== 'prop') return;
    const next = place === this.state.edit.place ? '' : place;
    if (next && !officePlaceShape(next, 0)) return;
    this.drag = null;
    this.setPlace(next, 0, undefined, next === 'monitor' ? '책상에 모니터 추가 · 바닥에 이동식 모니터 놓기' : next ? `놓을 자리를 누르세요: ${this.placeName(next)}` : '');
  }

  private setPlace(place: string, rot: OfficeProp['rot'], tint: string | undefined, message: string, look?: OfficeProp['look']): void {
    this.shape = place ? officePlaceShape(place, rot, tint, look, this.isModel) : null;
    const { look: _before, ...edit } = this.state.edit;
    this.put(this.state.deco, place && look ? { ...edit, place, rot, tint, look, selectedId: null, message } : { ...edit, place, rot, tint, selectedId: null, message });
  }

  /** 가구 고르기에서 묶음을 펼친다(다른 묶음은 접힌다). 펼쳐 둔 것을 다시 누르거나 '' 를 주면 모두 접는다. */
  openGroup(key: string): void {
    const next = key === this.group ? '' : key;
    if (next !== '' && next !== OFFICE_ART_GROUP && !OFFICE_FURNITURE_GROUPS.some((group) => group.key === next) && !OFFICE_ACTIVITY_GROUPS.some((group) => group.key === next)) return;
    this.group = next; this.groupBefore = null;
    this.put(this.state.deco, this.state.edit);
  }

  /**
   * 모양 옵션을 고른다(책상의 모니터 수): 놓으려는 것의 옵션, 또는 고른 가구의 옵션(되돌리기 한 단계).
   * 자리 세트를 놓는 중이면 그 책상의 옵션이다. 그 가구가 받지 않는 옵션이나 고를 수 없는 값이면 아무 일도 없다.
   */
  setOption(key: string, value: number): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'prop') return;
    if (edit.place) {
      const kind = edit.place === OFFICE_SEAT_SET ? 'desk' : edit.place;
      if (!officeFurnitureOption(kind, key) || officePropOption({ kind, look: edit.look }, key) === value) return;
      const look = officeLookWith(kind, edit.look, key, value);
      if (look !== edit.look) this.setPlace(edit.place, edit.rot, edit.tint, edit.message, look);
      return;
    }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId), option = prop ? officeFurnitureOption(prop.kind, key) : null;
    if (!prop || !option) return;
    const next = officeDecoPropOption(deco, prop.id, key, value);
    if (next === deco) return;
    this.commit(next, { message: `${option.name}: ${option.choices.find((choice) => choice.value === value)?.name ?? ''}` });
  }

  /** 벽에 붙일 것을 고른다. 같은 것을 다시 고르거나 '' 를 주면 그만둔다(붙인 것을 고르고 옮기는 쪽으로 돌아간다). */
  chooseWall(kind: OfficeWallItemKind | ''): void {
    const { edit } = this.state;
    if (!edit.on || edit.tool !== 'wall') return;
    const next = kind === edit.wallKind ? '' : kind;
    if (next && !OFFICE_WALL_ITEM_SHAPES[next]) return;
    this.wallDrag = null; this.skinDrag = null;
    this.put(this.state.deco, {
      ...edit, wallMode: 'item', skinKind: '', skinSpan: null, wallKind: next, wallId: null,
      message: next ? `붙일 벽을 누르세요: ${OFFICE_WALL_ITEM_SHAPES[next].name}` : OFFICE_TOOL_HINTS.wall,
    });
  }

  /**
   * 화이트보드의 크기를 고른다(작게·보통·크게). 붙여 둔 화이트보드를 골라 둔 채면 그 보드의 크기를 바꾸고(되돌리기 한 단계),
   * 그 밖에는 다음에 붙일 화이트보드의 크기를 정한다.
   */
  chooseWallSize(size: OfficeWhiteboardSize): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'wall' || !OFFICE_WHITEBOARD_SIZES[size]) return;
    const item = edit.wallKind ? null : deco.layout.wallItems.find((found) => found.id === edit.wallId && found.kind === 'whiteboard');
    if (!item) { this.put(deco, { ...edit, wallSize: size, message: `화이트보드 크기: ${OFFICE_WHITEBOARD_SIZES[size].name}` }); return; }
    if (officeWhiteboardSizeOf(item) === size) return;
    this.wallDrag = null;
    const next = officeWhiteboardResize(this.grid, deco, item.id, size);
    if (!next || !this.itemKeepsOffRail(next, item.id)) { this.say('이 벽에서는 그 크기로 바꿀 수 없어요. 벽이 좁거나 옆의 것과 겹쳐요.'); return; }
    this.commit(next, { wallSize: size, message: `화이트보드 크기를 바꿨어요: ${OFFICE_WHITEBOARD_SIZES[size].name}` });
  }

  /** 색을 바꿀 방을 고른다. */
  pickRoom(index: number): void {
    const { edit, deco } = this.state;
    if (!edit.on || !Number.isInteger(index) || index < 0 || index >= deco.layout.rooms.length || index === edit.roomIndex) return;
    this.put(deco, { ...edit, roomIndex: index });
  }

  /** R: 놓으려는 것 또는 고른 가구를 90도 돌린다. */
  rotate(): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'prop') return;
    if (edit.place) {
      if (!this.canRotate(edit.place)) return;
      this.setPlace(edit.place, ((edit.rot + 1) % 4) as OfficeProp['rot'], edit.tint, edit.message, edit.look);
      return;
    }
    const members = this.pickedProps();
    if (members) { this.rotateGroup(members); return; }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop) return;
    const turned = officeRotatedProp(this.grid, prop, this.isModel);
    if (!turned) { this.say('이 가구는 돌릴 수 없어요.'); return; }
    if (!officePropFits(this.grid, deco.layout.props, turned, { skipId: prop.id, standers: this.standers() })) {
      this.say('돌리면 다른 가구와 겹쳐요. 자리를 옮긴 뒤 돌려 주세요.');
      return;
    }
    this.commit(officeDecoPatchProp(deco, prop.id, { rot: turned.rot, x: turned.x, z: turned.z }), { message: `돌렸어요: ${this.placeName(prop.kind)}` });
  }

  /** 여럿을 고른 채 R: 덩어리를 그 가운데를 축으로 90도 돌린다. 돌린 자리에 하나라도 못 놓으면 돌리지 않는다. */
  private rotateGroup(members: OfficeProp[]): void {
    const deco = this.state.deco;
    if (this.isDragging()) return;
    const turned = officeGroupTurn(members, this.isModel);
    if (!turned) return;
    const field = officeFitField(this.grid, deco.layout.props, new Set(members.map((member) => member.id)));
    if (!officeGroupFits(field, turned, 0, 0, this.standers())) {
      this.say('돌리면 벽이나 다른 가구에 걸려요. 자리를 옮긴 뒤 돌려 주세요.');
      return;
    }
    // 돌지 않는 넓은 가구가 섞이면 돌린 모양이 틀어져 고른 것끼리 겹칠 수 있다(이미 겹쳐 있던 덩어리는 막지 않는다).
    if (!officeGroupApart(turned) && officeGroupApart(members)) {
      this.say('돌리면 고른 가구끼리 겹쳐요. 돌지 않는 것을 빼고 돌려 주세요.');
      return;
    }
    const patches = new Map(turned.map((member) => [member.id, { x: member.x, z: member.z, rot: member.rot }]));
    this.commit(officeDecoPatchProps(deco, patches), { message: `돌렸어요: 가구 ${members.length}개` });
  }

  /**
   * 방향키: 여럿을 고른 덩어리를 (dx, dz) 칸만큼 옮긴다. 옮긴 자리에 하나라도 못 놓으면 옮기지 않고 까닭을 알린다.
   * 받은 키면 true(여럿을 고르지 않았으면 false — 그때 방향키는 예전처럼 걷기다).
   */
  nudge(dx: number, dz: number): boolean {
    const members = this.pickedProps();
    if (!members) return false;
    if (this.isDragging() || (!dx && !dz)) return true;
    const deco = this.state.deco, field = officeFitField(this.grid, deco.layout.props, new Set(members.map((member) => member.id)));
    if (!officeGroupFits(field, members, dx, dz, this.standers())) {
      this.say('그쪽으로는 옮길 수 없어요. 벽이나 다른 가구, 서 있는 사람에 걸려요.');
      return true;
    }
    const patches = new Map(members.map((member) => [member.id, { x: member.x + dx + 0, z: member.z + dz + 0 }]));
    this.commit(officeDecoPatchProps(deco, patches), { message: `옮겼어요: 가구 ${members.length}개` });
    return true;
  }

  /** Ctrl+A: 그 자리(내 캐릭터가 선 곳)가 든 방의 가구를 모두 고른다. 방 밖이면 놓인 가구 전부. 놓던 것은 내려놓는다. */
  pickAll(at: OfficeFloorPoint | null): void {
    const { edit, deco } = this.state;
    if (!edit.on || edit.tool !== 'prop') return;
    this.dropGestures();
    const room = at ? officeRoomAt(this.grid, Math.floor(at.x), Math.floor(at.z)) : -1;
    const ids = officePropsInRoom(this.grid, this.pickable(deco.layout.props), room).map((prop) => prop.id);
    const where = room >= 0 ? roomName(deco, room) : '사무실';
    this.shape = null;
    this.pick(ids, ids.length ? `골랐어요: ${where}의 가구 ${ids.length}개.${ids.length > 1 ? ` ${GROUP_HINT}` : ''}` : `${where}에는 고를 가구가 없어요.`, { place: '', rot: 0, tint: undefined });
  }

  /** 고른 것을 이 목록으로 바꾼다. 하나면 예전의 '한 개 고르기'와 같다. */
  private pick(ids: readonly string[], message?: string, also: Partial<OfficeEditState> = {}): void {
    this.picks = ids.length ? ids : NO_PICKS;
    const edit: OfficeEditState = { ...this.state.edit, ...also, selectedId: ids.length === 1 ? ids[0] : null };
    this.put(this.state.deco, message === undefined ? edit : { ...edit, message });
  }

  /** Delete: 고른 가구를 지우거나, 고른 벽붙이를 뗀다. */
  removeSelected(): void {
    const { edit, deco } = this.state;
    if (!edit.on) return;
    if (edit.tool === 'wall' && edit.wallMode === 'skin') {
      // 재질 칠하기에서 Delete: 고른 구간을 보통 벽으로 돌린다.
      if (!edit.skinSpan) return;
      this.skinDrag = null;
      const result = officeWallSkinPaint(deco, this.grid, edit.skinSpan, { kind: 'plain' });
      if (result.ok && result.changed > 0) this.commit(result.deco, { skinSpan: null, message: '보통 벽으로 돌렸어요. 되돌리기로 취소할 수 있어요.' });
      return;
    }
    if (edit.tool === 'wall') {
      const item = deco.layout.wallItems.find((found) => found.id === edit.wallId);
      if (!item) return;
      this.wallDrag = null;
      this.commit(officeWallItemRemove(deco, item.id), { wallId: null, message: `뗐어요: ${OFFICE_WALL_ITEM_SHAPES[item.kind].name}. 되돌리기로 취소할 수 있어요.` });
      return;
    }
    const members = this.pickedProps();
    if (members) {
      // 여럿: 한 번에 지운다(되돌리기 한 단계). 내 자리 의자가 그 안에 있으면 내 자리도 없어진다.
      this.dropGestures(); this.picks = NO_PICKS;
      this.commit(officeDecoRemoveMany(deco, new Set(members.map((member) => member.id))), { selectedId: null, message: `지웠어요: 가구 ${members.length}개. 되돌리기로 취소할 수 있어요.` });
      return;
    }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop) return;
    this.drag = null;
    this.commit(officeDecoRemove(deco, prop.id), { selectedId: null, message: `지웠어요: ${this.placeName(prop.kind)}. 되돌리기로 취소할 수 있어요.` });
  }

  /**
   * 하나 더: 고른 가구와 같은 것을 놓을 준비를 한다.
   * 여럿을 골랐으면 복제: 같은 모양의 덩어리를 옆 빈자리에 바로 놓고(되돌리기 한 단계) 새로 놓인 것을 고른다. 자리가 없으면 놓지 않는다.
   * 새 가구는 새 id 를 받는다 — 내 자리는 원래 의자 그대로다.
   */
  duplicateSelected(): void {
    const { edit, deco } = this.state;
    if (!edit.on) return;
    const members = this.pickedProps();
    if (members) {
      this.dropGestures();
      if (deco.layout.props.length + members.length > OFFICE_MAX_PROPS) { this.say(`가구는 ${OFFICE_MAX_PROPS}개까지 놓을 수 있어요.`); return; }
      // 화면에 보이는 빈자리를 먼저 찾는다(가까운 자리가 화면 밖이면 놓인 줄 모른다). 보이는 데가 없으면 가까운 데 놓고 알린다.
      const spot = officeGroupCopySpot(officeFitField(this.grid, deco.layout.props), members, this.standers(), this.seen ?? undefined);
      if (!spot) { this.say('옆에 같은 모양으로 놓을 빈자리가 없어요. 자리를 비우거나 덜 골라 주세요.'); return; }
      // 자리에 적어 둔 것(이름표 · 주인)은 그 자리의 것이라 복제한 의자에 옮기지 않는다 — '하나 더'도 종류 · 방향 · 색 · 모양만 옮긴다.
      const added = officeDecoAdd(deco, members.map(({ id: _id, seat: _seat, ...part }): OfficeDraftProp => ({ ...part, x: part.x + spot.x + 0, z: part.z + spot.z + 0 })));
      this.picks = added.ids;
      this.commit(added.deco, { selectedId: null, message: `복제했어요: 가구 ${members.length}개. ${spot.hidden ? OFFICE_COPY_HIDDEN_HINT : GROUP_HINT}` });
      return;
    }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop) return;
    this.drag = null;
    const rot: OfficeProp['rot'] = this.canRotate(prop.kind) ? prop.rot : 0;
    this.setPlace(prop.kind, rot, prop.tint, `같은 것을 놓을 자리를 누르세요: ${this.placeName(prop.kind)}`, prop.look);
  }

  /**
   * 색 바꾸기: 놓으려는 것의 색, 또는 고른 가구의 색. 아무 #rrggbb 나 받는다(견본에 없는 색도).
   * live 는 색 고르기 창에서 끄는 동안: 바로 보여 주되 되돌리기에는 처음 한 번만 남기고, 저장은 창이 닫혔을 때(live 가 아닌 호출) 한 번 한다.
   * custom 은 '직접 고르기'로 고른 색: 창이 닫히면 최근에 쓴 색에 남긴다.
   * from 은 그 소식이 올 때 색 칸이 보여 주던 색(여럿을 골랐을 때 패널이 넘긴다): 끌기를 시작할 때의 것만 기억해 두었다가,
   * 그 색이 다시 오면(창에서 Esc) 색이 섞여 있던 덩어리도 끌기 전 그대로 돌려준다.
   */
  pickTint(hex: string, options: { live?: boolean; custom?: boolean; from?: string } = {}): void {
    const { edit, deco } = this.state;
    if (!edit.on || !isOfficeHexColor(hex)) return;
    const live = !!options.live, closed = !!options.custom && !live;
    if (edit.place) {
      if (closed) this.rememberTint(hex);
      if (edit.tint !== hex) this.setPlace(edit.place, edit.rot, hex, edit.message, edit.look);
      else if (closed) this.put(deco, edit);
      return;
    }
    const shownTint = (item: OfficeProp | undefined) => (item ? item.tint ?? officeFurniture(item.kind)?.colors[0] : undefined);
    const members = this.pickedProps();
    if (members) {
      // 여럿: 색을 받는 가구만 같은 색으로(직접 그린 그림은 색이 없다). 끄는 동안의 규칙은 가구 하나일 때와 같다.
      const paintable = members.filter((member) => (officeFurniture(member.kind)?.colors.length ?? 0) > 0);
      if (!paintable.length) return;
      const ids = new Set(paintable.map((member) => member.id)), picks = this.picks, key = `tints:${paintable.map((member) => member.id).join(',')}`;
      const same = paintable.every((member) => shownTint(member) === hex);
      if (closed && (this.live?.key === key || !same)) this.rememberTint(hex);
      const patches = new Map(paintable.filter((member) => member.tint !== hex).map((member) => [member.id, { tint: hex }]));
      // 색 창에서 Esc: 창을 열 때 칸이 보여 주던 색이 한 번 더 온다. 섞여 있던 색은 그 색 하나로 돌아오지 않으니 끌기 전의 배치를 넘긴다
      // (paint 가 '처음 색이 다시 왔다'로 알아보고 되돌리기 칸까지 고스란히 돌린다).
      const session = live && this.live?.key === key ? this.live : null;
      const undone = session && session.from !== undefined && hex === session.from ? session.base : null;
      this.paint(undone ?? (same ? deco : officeDecoPatchProps(deco, patches)), live, { message: `색을 바꿨어요: 가구 ${paintable.length}개` }, {
        key, value: (at) => at.layout.props.filter((item) => ids.has(item.id)).map(shownTint).join('|'), shown: () => this.picks === picks, tint: live ? hex : undefined,
        from: live && isOfficeHexColor(options.from) ? options.from : undefined,
      });
      return;
    }
    const prop = deco.layout.props.find((item) => item.id === edit.selectedId);
    if (!prop) return;
    const id = prop.id, key = `tint:${id}`;
    const same = shownTint(prop) === hex;
    // '닫혔다'가 들고 온 색은 이 창에서 고른 것일 때만 최근에 쓴 색에 남긴다: 끌던 것이 이 가구이거나, 이 색으로 실제로 바뀐다.
    // (창을 연 채 다른 가구를 누르면 뒤늦은 '닫혔다'가 그 가구의 제 색을 들고 온다 — 아무도 고르지 않은 색이다.)
    if (closed && (this.live?.key === key || !same)) this.rememberTint(hex);
    this.paint(same ? deco : officeDecoPatchProp(deco, id, { tint: hex }), live, { message: `색을 바꿨어요: ${this.placeName(prop.kind)}` }, {
      key, value: (at) => shownTint(at.layout.props.find((item) => item.id === id)), shown: (now) => now.selectedId === id, tint: live ? hex : undefined,
    });
  }

  /** 직접 고른 색을 최근에 쓴 색의 맨 앞에 둔다(같은 색은 한 번만, 보여 주는 것은 OFFICE_RECENT_TINTS 개까지). */
  private rememberTint(hex: string): void {
    // 기억해 두는 곳이 '바뀌었다'고 되알려도(syncRecent) 그 자리에서 다시 알리지 않는다 — 하던 일이 끝날 때 한 번 알린다.
    this.remembering = true;
    try { this.recent.remember(hex); } finally { this.remembering = false; }
    this.recentTints = this.recent.list().slice(0, OFFICE_RECENT_TINTS);
  }

  /** 직접 고른 색을 기억해 두는 곳을 바꾼다(화면이 그림 파일의 '내 색'을 넘긴다). 거기 있던 색을 바로 보여 준다. */
  setRecent(recent: OfficeRecentColors): void {
    this.recent = recent;
    this.syncRecent();
  }

  /** 기억해 둔 색이 밖에서 바뀌었다(도트 편집기에서 새 색으로 그렸다): 다시 읽어 패널에 알린다. 달라진 것이 없으면 아무 일도 없다. */
  syncRecent(): void {
    if (this.remembering) return;
    const next = this.recent.list().slice(0, OFFICE_RECENT_TINTS), now = this.state.recentTints;
    if (next.length === now.length && next.every((hex, index) => hex === now[index])) return;
    this.recentTints = next;
    this.put(this.state.deco, this.state.edit);
  }

  /**
   * 색 · 무늬처럼 '끄는 동안 바로 보이는' 바꾸기 한 번. live 면 화면만 바꾸고(되돌리기에는 처음 한 번만), 아니면 끝낸다:
   * 끄는 동안 보여 준 마지막 값 그대로면 저장만 하고(되돌리기에는 이미 한 단계로 남아 있다), 다른 값이면 따로 한 단계다.
   * 끄는 것은 한 번에 하나다(what): 다른 것의 소식이 오면 앞의 것은 거기서 끝낸다.
   */
  private paint(next: OfficeDeco, live: boolean, edit: Partial<OfficeEditState>, what: LiveTarget): void {
    if (this.live && this.live.key !== what.key) this.endLiveColor();
    const before = this.state.deco, session = this.live;
    if (live) {
      if (!session) {
        // 지금 보이는 색 그대로면 끌기가 아니다(계산해서 보여 주던 색을 그 방 · 그 가구의 제 색으로 적어 넣지 않는다).
        if (next === before || what.value(next) === what.value(before)) return;
        this.live = { ...what, base: before, back: this.history };
        this.history = officeHistoryPush(this.history, before);
        this.put(next, this.state.edit);
        return;
      }
      session.tint = what.tint;
      // 처음 색이 다시 왔다(창에서 Esc): 끌기 전으로 고스란히 돌린다 — 되돌리기 칸도, 적어 넣은 색도 남기지 않는다. 저장한 적이 없으니 저장도 없다.
      if (what.value(next) === what.value(session.base)) {
        this.live = null; this.history = session.back;
        this.put(session.base, this.state.edit);
        return;
      }
      if (next !== before) this.put(next, this.state.edit);
      return;
    }
    const changed = next !== before;
    if (session) {
      this.live = null;
      if (!changed) { this.put(before, { ...this.state.edit, ...edit }); this.onCommit?.(before); return; }
    }
    if (changed) this.commit(next, edit);
    else if (this.recentTints !== this.state.recentTints) this.put(before, this.state.edit);
  }

  /** 고른 의자(나 스툴)를 내 자리로 정한다. 내 계정을 알면 '주인을 나로'의 지름길이다(setSeatOwner). */
  makeMine(): void {
    const { edit, deco } = this.state;
    if (!edit.on || !edit.selectedId) return;
    if (this.me !== undefined) { this.setSeatOwner(edit.selectedId, this.me); return; }
    const next = officeDecoMySeat(deco, edit.selectedId);
    const kind = deco.layout.props.find((item) => item.id === edit.selectedId)?.kind;
    if (next !== deco) this.commit(next, { message: kind === 'stool' ? '이 스툴을 내 자리로 정했어요.' : '이 의자를 내 자리로 정했어요.' });
  }

  /**
   * 방의 바닥색·벽색을 바꾼다. live 는 색 고르기 창에서 끄는 동안: 바로 보여 주되 되돌리기에는 처음 한 번만 남기고
   * 저장은 끝났을 때(live 가 아닌 호출 또는 endLiveColor) 한 번 한다. custom 은 '직접 고르기'로 고른 색: 창이 닫히면
   * 최근에 쓴 색에 남긴다(가구 색과 같은 규칙 — pickTint).
   */
  setRoomColor(roomIndex: number, part: 'floor' | 'wall', hex: string, live = false, custom = false): void {
    if (!this.state.edit.on) return;
    const deco = this.state.deco, key = `${part}:${roomIndex}`, room = deco.layout.rooms[roomIndex], picked = custom && !!room && isOfficeHexColor(hex);
    // '닫혔다'가 들고 온 색은 이 창에서 고른 것일 때만 남긴다: 끌던 것이 이 방의 이 색이거나, 이 색으로 실제로 바뀐다.
    if (picked && !live && (this.live?.key === key || room[part] !== hex)) this.rememberTint(hex);
    this.paint(officeDecoRoomColor(deco, roomIndex, part, hex), live, {}, {
      key, value: (at) => at.layout.rooms[roomIndex]?.[part], shown: this.samePickedRoom(), tint: picked && live ? hex : undefined,
    });
  }

  /** 방의 이름을 바꾼다(꾸미기의 '방'에서). 다듬은 이름이 비었으면 예전 이름 그대로다. 되돌리기 한 단계. 바꿨으면 true. */
  renameRoom(roomIndex: number, name: string): boolean {
    const { edit, deco } = this.state;
    if (!edit.on) return false;
    const next = officeDecoRoomName(deco, roomIndex, name);
    if (next === deco) return false;
    this.commit(next, { message: `방 이름을 바꿨어요: ${roomName(deco, roomIndex)} → ${roomName(next, roomIndex)}` });
    return true;
  }

  /**
   * 방의 종류를 바꾼다: 테라스(바깥)로, 또는 실내로. 방의 모양 · 색 · 가구는 그대로다(무늬를 고른 적이 없으면 데크 널만 깔린다).
   * 되돌리기 한 단계. 바꿨으면 true.
   */
  setRoomKind(roomIndex: number, terrace: boolean): boolean {
    const { edit, deco } = this.state;
    if (!edit.on) return false;
    const next = officeDecoRoomKind(deco, roomIndex, terrace);
    if (next === deco) return false;
    this.commit(next, { message: terrace
      ? `${roomName(deco, roomIndex)}: 테라스로 바꿨어요. 밖으로 나가야 보입니다.`
      : `${roomName(deco, roomIndex)}: 실내로 바꿨어요.` });
    return true;
  }

  /**
   * 자리(의자)의 이름표를 적는다. 빈 이름이면 지운다. 어느 의자인지는 id 로 받는다 — 글자 칸에서 손을 떼는 순간에는 고른 가구가
   * 이미 바뀌어 있을 수 있다(칸에 글자를 둔 채 무대를 누르면 그 누름이 먼저 닿는다). 되돌리기 한 단계. 바꿨으면 true.
   */
  setSeatName(id: string, name: string): boolean {
    const { edit, deco } = this.state;
    if (!edit.on) return false;
    const next = officeDecoSeatName(deco, id, name);
    if (next === deco) return false;
    const written = next.layout.props.find((item) => item.id === id)?.seat?.name;
    this.commit(next, { message: written ? `자리 이름을 적었어요: ${written}` : '자리 이름을 지웠어요.' });
    return true;
  }

  /**
   * 자리(의자 · 스툴)의 주인을 정한다. null 이면 비운다. 한 사람에 한 자리라, 그 사람이 앉던 자리에서는 함께 빠진다. 되돌리기 한 단계.
   * name 은 알리는 줄에 적을 그 사람의 이름이다(가게는 이름을 모른다). 바꿨으면 true.
   */
  setSeatOwner(id: string, userId: string | null, name = ''): boolean {
    const { edit, deco } = this.state;
    if (!edit.on) return false;
    const next = officeDecoSeatOwner(deco, id, userId);
    if (next === deco) return false;
    const stool = deco.layout.props.find((item) => item.id === id)?.kind === 'stool';
    this.commit(next, { message: userId === null ? '이 자리의 주인을 비웠어요.'
      : userId === this.me ? (stool ? '이 스툴을 내 자리로 정했어요.' : '이 의자를 내 자리로 정했어요.')
      : name ? `이 자리의 주인을 ${name}${officeRoWord(name)} 정했어요.` : '이 자리의 주인을 정했어요.' });
    return true;
  }

  /** 패널이 지금 고른 방을 그대로 보여 주는 동안 참(방의 색 고르기는 고른 방의 것이다). */
  private samePickedRoom(): (edit: OfficeEditState) => boolean {
    const picked = this.state.edit.roomIndex;
    return (edit) => edit.roomIndex === picked;
  }

  /**
   * 방의 바닥 무늬를 바꾼다: 종류를 고르거나(kind — 직접 그린 것이면 art 에 그 그림의 id), 둘째 색 · 크기를 다듬는다.
   * 바닥의 모양 · 벽 · 가구는 그대로다(그림만 바뀐다). live 는 둘째 색을 색 고르기 창에서 끄는 동안 — setRoomColor 와 같다.
   */
  setRoomPattern(roomIndex: number, patch: OfficeFloorPatternPatch, live = false, custom = false): void {
    if (!this.state.edit.on) return;
    const deco = this.state.deco, now = deco.layout.rooms[roomIndex], key = `pattern:${roomIndex}`;
    // 둘째 색만 고르는데 그 방이 이미 보여 주는 색이다: 바꿀 것이 없다(바닥색에서 계산한 색을 그 방의 제 색으로 적어 넣지 않는다).
    const tune = typeof patch.second === 'string' && patch.kind === undefined && patch.size === undefined;
    const shown = tune && !!now && officeFloorSecondOf(now) === patch.second;
    const next = shown && !live ? deco : officeDecoRoomPattern(deco, roomIndex, patch), room = next.layout.rooms[roomIndex];
    // custom: '직접 고르기'로 고른 둘째 색. 창이 닫히면 최근에 쓴 색에 남긴다(끌던 것이 이 방의 무늬이거나, 이 색으로 실제로 바뀐다).
    const picked = custom && tune && !!now && isOfficeHexColor(patch.second) ? patch.second : undefined;
    if (picked && !live && (this.live?.key === key || !shown)) this.rememberTint(picked);
    this.paint(next, live, patch.kind && room ? { message: `바닥 무늬를 바꿨어요: ${roomName(next, roomIndex)} · ${OFFICE_FLOOR_PATTERNS[room.pattern?.kind ?? 'wood'].name}` } : {}, {
      key, shown: this.samePickedRoom(), tint: live ? picked : undefined,
      value: (at) => {
        const item = at.layout.rooms[roomIndex], pattern = item && officeFloorPatternOf(item);
        return item && pattern ? `${pattern.kind}|${officeFloorSecondOf(item)}|${pattern.size ?? 2}|${pattern.art ?? ''}` : undefined;
      },
    });
  }

  /**
   * 끄던 색을 거기서 끝낸다(꾸미기를 끝낼 때, 도구를 바꿀 때, 다른 편집이 시작될 때): 끄는 동안 바뀐 색을 저장하고, 직접 고르던
   * 가구 색이면 최근에 쓴 색에 남긴다. 끄던 것이 없으면 아무 일도 없다.
   */
  endLiveColor(): void {
    if (this.closeLive() && this.recentTints !== this.state.recentTints) this.put(this.state.deco, this.state.edit);
  }

  private closeLive(): boolean {
    const session = this.live;
    if (!session) return false;
    this.live = null;
    if (session.tint) this.rememberTint(session.tint);
    this.onCommit?.(this.state.deco);
    return true;
  }

  undo(): void {
    if (!this.state.edit.on) return;
    this.endLiveColor();
    const back = officeHistoryUndo(this.history, this.state.deco);
    if (!back) return;
    this.history = back.history; this.dropGestures(); this.picks = NO_PICKS;
    const deco = this.seated(back.state);
    this.put(deco, { ...this.state.edit, selectedId: null, wallId: null, skinSpan: null, message: '한 단계 되돌렸어요.' });
    this.onCommit?.(deco);
  }

  redo(): void {
    if (!this.state.edit.on) return;
    this.endLiveColor();
    const again = officeHistoryRedo(this.history, this.state.deco);
    if (!again) return;
    this.history = again.history; this.dropGestures(); this.picks = NO_PICKS;
    const deco = this.seated(again.state);
    this.put(deco, { ...this.state.edit, selectedId: null, wallId: null, skinSpan: null, message: '다시 적용했어요.' });
    this.onCommit?.(deco);
  }

  /** 처음 배치로: 코드에 든 처음 배치와 처음 색으로 돌린다(되돌릴 수 있다). */
  reset(): void {
    if (!this.state.edit.on) return;
    this.dropGestures(); this.picks = NO_PICKS;
    this.commit(this.home, { selectedId: null, wallId: null, roomIndex: 0, message: '처음 배치와 처음 색으로 돌렸어요. 되돌리기로 취소할 수 있어요.' });
  }

  /**
   * 한 종류의 가구를 모두 지운다 — 직접 그린 그림을 지울 때 그 그림으로 놓은 것들. 지운 개수를 돌려준다.
   * 지운 그림을 가리키는 옛 배치로는 돌아갈 수 없으므로 되돌리기 기록을 비운다(지운 것이 없어도).
   */
  dropKind(kind: string): number {
    const { edit, deco } = this.state;
    if (!edit.on) return 0;
    this.endLiveColor();
    this.dropGestures();
    const cleared = officeDecoRemoveKind(deco, kind), removed = deco.layout.props.length - cleared.layout.props.length;
    // 그 그림을 바닥 무늬로 이어 깐 방은 나무 널로 돌아간다(없는 그림을 가리키는 무늬를 파일에 남기지 않는다).
    const next = this.seated(officeDecoDropFloorArt(cleared, kind));
    this.history = emptyOfficeHistory();
    if (edit.place === kind) this.shape = null;
    this.put(next, { ...edit, place: edit.place === kind ? '' : edit.place, rot: edit.place === kind ? 0 : edit.rot, selectedId: null });
    if (next !== deco) this.onCommit?.(next);
    return removed;
  }

  /** 한 줄 안내를 바꾼다(패널이 한 일을 알릴 때). */
  note(message: string): void {
    if (this.state.edit.on) this.say(message);
  }

  /** Esc: 끌던 것을 놓거나, 놓던 것을 그만두거나, 고른 것을 놓는다. 한 일이 있으면 true. */
  cancel(): boolean {
    const { edit } = this.state;
    if (!edit.on) return false;
    if (this.area || this.wallDrag || this.skinDrag) { this.area = null; this.wallDrag = null; this.skinDrag = null; this.emitWatch(); return true; }
    // 고르기 네모 · 덩어리 끌기: 끌던 것만 그만둔다(고른 것은 그대로).
    if (this.band || this.haul) { this.band = null; this.haul = null; this.emitWatch(); return true; }
    if (edit.skinKind || edit.skinSpan) { this.put(this.state.deco, { ...edit, skinKind: '', skinSpan: null, message: OFFICE_SKIN_HINT }); return true; }
    if (edit.wallKind || edit.wallId) { this.put(this.state.deco, { ...edit, wallKind: '', wallId: null, message: OFFICE_TOOL_HINTS.wall }); return true; }
    if (edit.place) { this.drag = null; this.setPlace('', 0, undefined, ''); return true; }
    if (this.picks.length > 1) { this.pick(NO_PICKS, ''); return true; }
    if (edit.selectedId || this.drag) { this.drag = null; this.put(this.state.deco, { ...edit, selectedId: null }); return true; }
    return false;
  }

  /** 읽어 온 배치로 통째로 바꾼다. 되돌리기 기록은 비운다. 저장하지 않는다. */
  replace(deco: OfficeDeco): void {
    this.history = emptyOfficeHistory(); this.dropGestures(); this.live = null; this.picks = NO_PICKS;
    this.put(this.seated(deco), { ...this.state.edit, selectedId: null, wallId: null, skinSpan: null });
  }

  // ─── 마우스 (바닥의 자리로 받는다. 벽 도구는 벽면도 가리킬 수 있게 마우스에서 뻗은 선을 함께 받는다) ───

  /**
   * 눌렀다. 무언가를 끌기 시작했으면 true(무대가 포인터를 붙잡는다).
   * mods.add(Shift): 가구 도구에서 누른 가구를 고른 것에 더하거나 빼고, 빈 바닥(과 아직 고르지 않은 깔린 것 위)에서 끄는 네모는 고른 것에 더한다.
   */
  pointerDown(point: OfficeAim, mods: { add?: boolean } = {}): boolean {
    if (!this.state.edit.on) return false;
    // 앞의 끌기가 끝나지 않은 채 다시 눌렸다('뗐다'가 오지 않았다 — 끄는 사이 창이 마우스를 놓쳤다, 손가락이 둘이다): 앞의 것은 놓지 않고
    // 끝낸다(pointerCancel 과 같다). 끌기가 둘 겹치면 뗄 때 하나만 끝나고, 남은 덩어리가 단추 없이 마우스를 따라다니다 엉뚱한 데 놓인다.
    this.pointerCancel();
    const { edit, deco } = this.state;
    this.aim = point;
    if (edit.tool === 'floor' || edit.tool === 'erase') {
      const cx = Math.floor(point.x), cz = Math.floor(point.z);
      this.area = { ax: cx, az: cz, bx: cx, bz: cz, fromRoom: officeRoomAt(this.grid, cx, cz), erase: edit.tool === 'erase', ok: true };
      this.judgeArea();
      this.emitWatch();
      return true;
    }
    if (edit.tool === 'wall') return this.wallDown(point);
    if (edit.place) {
      const placement = this.getPlacement();
      if (!placement) return false;
      if (placement.monitorDesk) {
        const { id, screens } = placement.monitorDesk;
        if (!placement.ok) { this.say('책상 한 곳에는 모니터를 세 대까지 놓을 수 있어요.'); return false; }
        const next = officeDecoPropOption(deco, id, 'screens', screens + 1);
        if (this.personalMonitor?.id === id) this.personalMonitor.clear();
        this.commit(next, { message: `책상 위에 모니터를 추가했어요. 총 ${screens + 1}대 · Esc로 놓기 끝내기` });
        return false;
      }
      if (!placement.ok) { this.say('여기에는 놓을 수 없어요. 방 밖이거나, 다른 가구나 서 있는 사람과 겹쳐요.'); return false; }
      // 저장 파일이 받는 개수를 넘기지 않는다(넘으면 그 뒤로 아무것도 저장되지 않는다).
      if (deco.layout.props.length + placement.parts.length > OFFICE_MAX_PROPS) { this.say(`가구는 ${OFFICE_MAX_PROPS}개까지 놓을 수 있어요.`); return false; }
      this.commit(officeDecoAdd(deco, placement.parts).deco, { message: `놓았어요: ${this.placeName(edit.place)}. 계속 놓거나 Esc로 그만둡니다.` });
      return false;
    }
    const add = !!mods.add, hit = officePickProp(this.pickable(deco.layout.props), point.x, point.z);
    // 바닥에 깔린 것(러그 · 바닥 그림)은 넓어서, 그 위의 가구들을 네모로 고르려면 그 위에서 끌기 시작할 수밖에 없다:
    // 깔린 것 위에서는 '끌면 고르기 네모, 누르기만 하면 그것을 고른다'. 이미 고른 깔린 것은 다른 가구처럼 끌어 옮긴다.
    // Shift 도 같다: 끌면 네모 안의 것을 고른 것에 더하고, 누르기만 하면(뗄 때) 그 깔린 것을 더한다 — Shift 일 때만 네모가
    // 안 되면 러그 위의 가구들은 네모로 더할 길이 없다. 이미 고른 깔린 것을 Shift 로 누르면 다른 가구처럼 바로 뺀다(아래).
    const laid = !!hit && officeFurniture(hit.kind)?.solid === null && !this.picks.includes(hit.id);
    if (!hit || laid) {
      // 빈 바닥: 고르기 네모를 시작한다. 고른 것은 예전처럼 누르는 순간 놓는다(Shift 면 그대로 두고 네모 안의 것을 더한다).
      const under = laid ? this.pickable(deco.layout.props).filter((prop) => {
        if (officeFurniture(prop.kind)?.solid !== null) return false;
        const rect = officePropRect(prop);
        return !!rect && point.x >= rect.x0 && point.x <= rect.x1 && point.z >= rect.z0 && point.z <= rect.z1;
      }).map((prop) => prop.id) : undefined;
      this.band = { ax: point.x, az: point.z, bx: point.x, bz: point.z, add, base: add ? this.picks : NO_PICKS, press: laid && hit ? hit.id : undefined, under };
      if (!add && this.picks.length) this.pick(NO_PICKS); else this.emitWatch();
      return true;
    }
    if (add) {
      // Shift+누르기: 고른 것에 더하거나 뺀다. 끌기는 시작하지 않는다.
      const next = this.picks.includes(hit.id) ? this.picks.filter((id) => id !== hit.id) : [...this.picks, hit.id];
      this.pick(next, next.length > 1 ? `골랐어요: 가구 ${next.length}개. ${GROUP_HINT}` : '');
      return false;
    }
    const members = this.picks.includes(hit.id) ? this.pickedProps() : null;
    if (members) {
      // 여럿을 고른 것 가운데 하나를 잡았다: 덩어리째 끈다.
      const field = officeFitField(this.grid, deco.layout.props, new Set(members.map((member) => member.id)));
      this.haul = { grabbed: hit, offsetX: point.x - hit.x, offsetZ: point.z - hit.z, members, field, dx: 0, dz: 0, ok: true, moved: false };
      this.emitWatch();
      return true;
    }
    this.drag = { id: hit.id, offsetX: point.x - hit.x, offsetZ: point.z - hit.z, fromX: hit.x, fromZ: hit.z, x: hit.x, z: hit.z, ok: true };
    if (edit.selectedId !== hit.id) this.put(deco, { ...edit, selectedId: hit.id }); else this.emitWatch();
    return true;
  }

  /** 재질 칠하기에서 눌렀다: 재질을 쥐었으면 그 변에서 끌기 시작하고, 아니면 그 변이 든 구간을 고른다. */
  private skinDown(point: OfficeAim): boolean {
    const { edit, deco } = this.state, edge = officeWallEdgeAim(this.grid, point);
    if (!edge) {
      if (edit.skinSpan) this.put(deco, { ...edit, skinSpan: null, message: OFFICE_SKIN_HINT }); else this.say('벽을 눌러 주세요. 벽면이나 벽 바로 앞의 바닥을 가리키면 됩니다.');
      return false;
    }
    if (edit.skinKind) {
      this.skinDrag = { start: edge, span: { dir: edge.dir, line: edge.line, from: edge.at, to: edge.at + 1 } };
      this.emitWatch();
      return true;
    }
    this.pickSkinAt(edge);
    return false;
  }

  /** 이 변이 든, 같은 재질이 이어진 구간을 고른다. 보통 벽이면 고른 것을 비우고 알린다. */
  private pickSkinAt(edge: { dir: 'h' | 'v'; line: number; at: number }, said?: string): void {
    const { edit, deco } = this.state, stretch = officeWallSkinStretch(deco.layout.wallSkins, edge.dir, edge.line, edge.at);
    if (!stretch) { this.put(deco, { ...edit, skinSpan: null, message: said ?? '보통 벽이에요. 재질을 고르고 벽을 따라 끌면 칠해집니다.' }); return; }
    const span: OfficeWallSpan = { dir: stretch.dir, line: stretch.line, from: stretch.from, to: stretch.to };
    const tune = stretch.kind === 'rail' ? 'Delete로 보통 벽으로 돌립니다.' : '아래에서 비침과 블라인드를 고칩니다.';
    this.put(deco, { ...edit, skinSpan: span, message: said ?? `골랐어요: ${OFFICE_WALL_SKIN_NAMES[stretch.kind]} ${stretch.to - stretch.from}칸. ${tune}` });
  }

  private skinUp(drag: SkinDrag): void {
    this.skinDrag = null;
    const { edit, deco } = this.state, kind = edit.skinKind;
    if (!kind) { this.emitWatch(); return; }
    const result = officeWallSkinPaint(deco, this.grid, drag.span, { kind });
    if (!result.ok) { this.say(result.reason); return; }
    const name = OFFICE_WALL_SKIN_NAMES[kind];
    const kept = result.kept ? ` 보드나 창이 걸린 ${result.kept}칸은 그대로 뒀어요(난간에는 걸 수 없어요).` : '';
    // 이미 그 재질이다: 누른 구간을 골라 옵션을 고칠 수 있게 한다.
    if (result.changed === 0) { this.pickSkinAt(drag.start, kept ? `바꾸지 않았어요.${kept}` : undefined); return; }
    const tune = kind === 'glass' || kind === 'frost' ? ' 아래에서 비침과 블라인드를 고칩니다.' : '';
    this.commit(result.deco, { skinSpan: kind === 'plain' ? null : drag.span, message: `칠했어요: ${name} ${result.changed}칸.${kept}${tune}` });
  }

  private wallDown(point: OfficeAim): boolean {
    const { edit, deco } = this.state, items = deco.layout.wallItems;
    if (edit.wallMode === 'skin') return this.skinDown(point);
    if (edit.wallKind) {
      const kind = edit.wallKind, target = this.getWallTarget();
      if (!target) { this.say(WALL_NEEDS[kind]); return false; }
      if (!target.ok) {
        this.say(kind !== 'door' && officeWallSpotOnRail(deco.layout.wallSkins, target) ? '난간에는 걸 수 없어요. 재질을 바꾸거나 다른 벽에 붙여 주세요.' : '여기에는 붙일 수 없어요. 벽에 붙은 다른 것과 겹쳐요.');
        return false;
      }
      if (items.length >= OFFICE_MAX_WALL_ITEMS) { this.say(`벽에는 ${OFFICE_MAX_WALL_ITEMS}개까지 붙일 수 있어요.`); return false; }
      // 화이트보드는 번호마다 저장 파일이 하나다. 번호가 다 찼으면 더 붙이지 않는다.
      if (kind === 'whiteboard' && officeNextBoardNumber(items.map((item) => item.id)) === null) { this.say(`화이트보드는 ${OFFICE_MAX_BOARD_NUMBER}개까지 붙일 수 있어요.`); return false; }
      const added = officeWallItemAdd(deco, kind, target, edit.wallSize, { leaf: edit.wallLeaf, form: edit.wallForm });
      this.commit(added.deco, { message: `붙였어요: ${OFFICE_WALL_ITEM_SHAPES[kind].name}. 계속 붙이거나 Esc로 그만둡니다.` });
      return false;
    }
    const hit = officePickWallItem(items, point);
    if (!hit) {
      if (edit.wallId) this.put(deco, { ...edit, wallId: null, message: OFFICE_TOOL_HINTS.wall }); else this.emitWatch();
      return false;
    }
    this.wallDrag = { id: hit.id, spot: { side: hit.side, line: hit.line, from: hit.from, to: hit.to }, ok: true };
    if (edit.wallId !== hit.id) this.put(deco, { ...edit, wallId: hit.id, message: `골랐어요: ${OFFICE_WALL_ITEM_SHAPES[hit.kind].name}. 끌어서 옮기거나 Delete로 뗍니다.` });
    else this.emitWatch();
    return true;
  }

  /** 마우스가 이 자리를 가리킨다. 바닥 밖이면 null. */
  pointerMove(point: OfficeAim | null): void {
    if (!this.state.edit.on) return;
    const before = this.visualKey();
    this.aim = point;
    const { deco } = this.state, drag = this.drag, area = this.area, wallDrag = this.wallDrag, skinDrag = this.skinDrag, group = this.haul, band = this.band;
    if (band && point) {
      band.bx = point.x; band.bz = point.z;
    } else if (group && point) {
      // 잡은 가구가 제 규칙대로 맞춰 간 만큼 모두가 같이 간다. 반 칸마다 한 번만 다시 따진다.
      const spot = officeDragSpot(this.grid, group.grabbed, point.x - group.offsetX, point.z - group.offsetZ);
      const dx = spot ? spot.x - group.grabbed.x + 0 : group.dx, dz = spot ? spot.z - group.grabbed.z + 0 : group.dz;
      if (dx !== group.dx || dz !== group.dz) {
        group.dx = dx; group.dz = dz; group.moved = true;
        group.ok = (!dx && !dz) || officeGroupFits(group.field, group.members, dx, dz, this.standers());
      }
    } else if (area && point) {
      const bx = Math.floor(point.x), bz = Math.floor(point.z);
      if (bx !== area.bx || bz !== area.bz) { area.bx = bx; area.bz = bz; this.judgeArea(); }
    } else if (skinDrag && point) {
      // 누른 벽 선을 따라, 벽이 끊기는 데까지만 늘어난다.
      skinDrag.span = officeWallSpanTo(this.grid, skinDrag.start, officeWallAlongAim(skinDrag.start.dir, skinDrag.start.line, point));
    } else if (wallDrag && point) {
      const item = deco.layout.wallItems.find((found) => found.id === wallDrag.id);
      // 가리키는 벽이 없으면 마지막으로 맞춰진 자리에 둔다.
      const spot = item ? officeWallSnap(this.grid, item.kind, item.to - item.from, point) : null;
      if (item && spot) { wallDrag.spot = spot; wallDrag.ok = this.wallFits(item.kind, spot, item.id); }
    } else if (drag && point) {
      const prop = deco.layout.props.find((item) => item.id === drag.id);
      const spot = prop ? officeDragSpot(this.grid, prop, point.x - drag.offsetX, point.z - drag.offsetZ) : null;
      if (prop && spot && (spot.x !== drag.x || spot.z !== drag.z)) {
        drag.x = spot.x; drag.z = spot.z;
        drag.ok = officePropFits(this.grid, deco.layout.props, { ...prop, x: spot.x, z: spot.z }, { skipId: prop.id, standers: this.standers() });
      }
    }
    if (this.visualKey() !== before) this.emitWatch();
  }

  /** 마우스를 뗐다: 끌던 것을 그 자리에 놓는다. 놓을 수 없으면 원래대로 두고 까닭을 알린다. */
  pointerUp(): void {
    if (this.area) { this.areaUp(this.area); return; }
    if (this.skinDrag) { this.skinUp(this.skinDrag); return; }
    if (this.wallDrag) { this.wallUp(this.wallDrag); return; }
    if (this.band) { this.bandUp(this.band); return; }
    if (this.haul) { this.groupUp(this.haul); return; }
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    const { deco, edit } = this.state, prop = deco.layout.props.find((item) => item.id === drag.id);
    if (!prop || (drag.x === drag.fromX && drag.z === drag.fromZ)) { this.emitWatch(); return; }
    if (!officePropFits(this.grid, deco.layout.props, { ...prop, x: drag.x, z: drag.z }, { skipId: prop.id, standers: this.standers() })) {
      this.put(deco, { ...edit, message: '놓을 수 없는 자리라 원래 자리로 돌렸어요.' });
      return;
    }
    this.commit(officeDecoPatchProp(deco, prop.id, { x: drag.x, z: drag.z }), { message: `옮겼어요: ${this.placeName(prop.kind)}` });
  }

  /** 고르기 네모를 뗐다: 네모에 걸친 가구를 고른다(Shift 면 고른 것에 더한다). 끌지 않고 뗀 것은 누른 것일 뿐이다. */
  private bandUp(band: Band): void {
    this.band = null;
    const box = bandBox(band);
    if (!box) {
      // 끌지 않고 뗐다: 깔린 것 위에서 누른 것이면 그것을 고른다(그 사이에 사라졌으면 두고). 빈 바닥이면 누른 것일 뿐이다.
      const { deco, edit } = this.state;
      const pressed = band.press && edit.on && edit.tool === 'prop' && deco.layout.props.some((prop) => prop.id === band.press) ? band.press : null;
      if (pressed && band.add) {
        // Shift 로 눌렀다: 고른 것에 더한다(가구를 Shift 로 누른 것과 같다).
        const next = [...band.base.filter((id) => id !== pressed), pressed];
        this.pick(next, next.length > 1 ? `골랐어요: 가구 ${next.length}개. ${GROUP_HINT}` : '');
      } else if (pressed) this.put(deco, { ...edit, selectedId: pressed });
      else this.emitWatch();
      return;
    }
    const inside = this.bandInside(band, box);
    const next = band.add ? [...band.base, ...inside.filter((id) => !band.base.includes(id))] : inside;
    if (!next.length) { this.pick(NO_PICKS, '네모 안에 가구가 없어요.'); return; }
    // 더할 것이 없었으면(Shift) 고른 것을 그대로 둔다.
    if (band.add && next.length === band.base.length) { this.emitWatch(); return; }
    this.pick(next, next.length > 1 ? `골랐어요: 가구 ${next.length}개. ${GROUP_HINT}` : '');
  }

  /**
   * 고르기 네모에 걸린 가구들의 id(목록의 순서). 깔린 것 위에서 끌기 시작한 네모는 누른 자리 밑에 깔린 것(겹쳐 깔린 것까지)을 통째로
   * 둘렀을 때만 그것도 고른다 — 그 위의 가구를 고르려던 것이지, 발밑의 러그를 고르려던 것이 아니다. 다른 데서 시작한 네모는 예전처럼
   * 걸친 것을 모두 고른다.
   */
  private bandInside(band: Band, box: OfficeSolid): string[] {
    const inside = officePropsInBox(this.pickable(this.state.deco.layout.props), box), under = band.under;
    if (!under || under.length === 0) return inside.map((prop) => prop.id);
    return inside.filter((prop) => {
      if (!under.includes(prop.id)) return true;
      const rect = officePropRect(prop);
      return !!rect && rect.x0 >= box.x0 && rect.z0 >= box.z0 && rect.x1 <= box.x1 && rect.z1 <= box.z1;
    }).map((prop) => prop.id);
  }

  /** 덩어리를 뗐다: 모두 놓을 수 있으면 한 번에 옮기고(되돌리기 한 단계), 하나라도 못 놓으면 모두 제자리다. */
  private groupUp(group: GroupDrag): void {
    this.haul = null;
    const { deco, edit } = this.state;
    // 끌지 않고 눌렀다 뗐다: 그 하나만 고른다.
    if (!group.moved) { this.pick([group.grabbed.id]); return; }
    if (!group.dx && !group.dz) { this.emitWatch(); return; }
    // 끄는 사이에 가구가 사라졌으면(다른 편집) 옮기지 않는다.
    const alive = new Set(deco.layout.props.map((prop) => prop.id));
    if (!group.members.every((member) => alive.has(member.id)) || !officeGroupFits(group.field, group.members, group.dx, group.dz, this.standers())) {
      this.put(deco, { ...edit, message: '놓을 수 없는 자리라 모두 원래 자리로 돌렸어요.' });
      return;
    }
    const patches = new Map(group.members.map((member) => [member.id, { x: member.x + group.dx + 0, z: member.z + group.dz + 0 }]));
    this.commit(officeDecoPatchProps(deco, patches), { message: `옮겼어요: 가구 ${group.members.length}개` });
  }

  private areaUp(area: Area): void {
    this.area = null;
    const { deco, edit } = this.state, rect = officeCellRect(area.ax, area.az, area.bx, area.bz);
    if (area.erase) {
      const result = officeFloorErase(deco, rect, this.standers());
      if (!result.ok) { this.say(result.reason); return; }
      const also = [result.lostProps ? `가구 ${result.lostProps}개` : '', result.lostItems ? `벽에 붙인 것 ${result.lostItems}개` : ''].filter(Boolean).join(', ');
      this.commit(result.deco, { selectedId: null, wallId: null, message: `바닥 ${result.cells}칸을 걷어 냈어요${also ? `(${also}도 함께)` : ''}. 되돌리기로 취소할 수 있어요.` });
      return;
    }
    const single = rect.w === 1 && rect.d === 1;
    // 끌지 않고 눌렀다 뗐다: 방 안이면 그 방을 고른다(색을 바꾸고 옆방을 합쳐 넣을 방).
    if (single && area.fromRoom >= 0) {
      this.put(deco, { ...edit, roomIndex: area.fromRoom, message: `골랐어요: ${roomName(deco, area.fromRoom)}. 아래 ‘방’에서 색을 바꾸거나 옆방과 합칩니다.` });
      return;
    }
    const result = officeFloorPaint(deco, rect, area.fromRoom, { mode: edit.floorMode, start: { x: area.ax, z: area.az } });
    // 빈 곳을 한 번 누른 것: 깔린 바닥 옆의 빈칸이면 그 칸만 이어 붙이고, 아니면 깔지 않는다(잘못 누른 한 칸짜리 방을 막는다).
    if (single && !(result.ok && !result.created)) {
      // 바닥 옆의 빈칸이 맞는데 방 모양의 한도에 걸려 못 붙였으면 그 까닭을 알린다('한 번 눌러도 붙는다'는 안내는 이때 틀린 말이다).
      const complex = !result.ok && result.reason === OFFICE_FLOOR_REFUSAL.complex;
      this.say(complex ? OFFICE_FLOOR_REFUSAL.complex : edit.floorMode === 'new' ? FLOOR_NEW_NEEDS_DRAG : FLOOR_NEEDS_DRAG);
      return;
    }
    if (!result.ok) { this.say(result.reason); return; }
    // 옆방을 건너가 깐 덩어리는 그 옆방에 붙는다: 바닥을 받은 방을 모두 적는다(거의 늘 하나).
    const name = result.joined.map((room) => roomName(result.deco, room)).join(' · ');
    const lost = result.lostItems ? ` 벽이 바뀐 자리에 붙어 있던 것 ${result.lostItems}개는 뗐어요.` : '';
    // 이어 붙였는데 다른 방과도 맞닿았다: 그쪽과는 벽이 선다는 것과, 없애는 길을 알린다(일부러 새 방으로 깔았을 때는 알리지 않는다).
    const walled = edit.floorMode === 'join' && result.walled.length
      ? ` ${result.walled.map((room) => roomName(result.deco, room)).join(', ')} 쪽과는 벽으로 나뉘어 있어요 — 아래 ‘방’에서 합칠 수 있습니다.` : '';
    const what = result.created ? '새 방을 만들었어요' : area.fromRoom >= 0 ? '넓혔어요' : '이어 붙였어요';
    this.commit(result.deco, { roomIndex: result.room, message: `${what}: ${name}(${result.cells}칸).${lost}${walled}` });
  }

  private wallUp(wallDrag: WallDrag): void {
    this.wallDrag = null;
    const { deco, edit } = this.state, item = deco.layout.wallItems.find((found) => found.id === wallDrag.id);
    if (!item) { this.emitWatch(); return; }
    const next = officeWallItemMove(deco, item.id, wallDrag.spot);
    if (next === deco) { this.emitWatch(); return; }
    if (!this.wallFits(item.kind, wallDrag.spot, item.id)) {
      this.put(deco, { ...edit, message: '붙일 수 없는 자리라 원래 자리로 돌렸어요.' });
      return;
    }
    this.commit(next, { message: `옮겼어요: ${OFFICE_WALL_ITEM_SHAPES[item.kind].name}` });
  }

  /** 끌기가 중간에 끊겼다(창이 바뀌었거나 입력이 취소됨): 옮기지도 깔지도 않고 원래대로 둔다. */
  pointerCancel(): void {
    if (!this.isDragging()) return;
    this.dropGestures();
    this.emitWatch();
  }

  /** 지금 끄는 중인 가구와 끌려간 자리. */
  getDrag(): { id: string; x: number; z: number } | null {
    return this.drag ? { id: this.drag.id, x: this.drag.x, z: this.drag.z } : null;
  }

  // ─── 안쪽 ───

  private dropGestures(): void {
    this.drag = null; this.haul = null; this.band = null; this.area = null; this.wallDrag = null; this.skinDrag = null;
  }

  /** 끌어 잡은 네모로 깔거나 걷어 낼 수 있는지 미리 본다(표시 네모의 색). */
  private judgeArea(): void {
    const area = this.area;
    if (!area) return;
    const deco = this.state.deco, rect = officeCellRect(area.ax, area.az, area.bx, area.bz);
    if (area.erase) area.ok = officeFloorErase(deco, rect, this.standers()).ok;
    else area.ok = (rect.w === 1 && rect.d === 1) || officeFloorPaint(deco, rect, area.fromRoom, { mode: this.state.edit.floorMode, start: { x: area.ax, z: area.az } }).ok;
  }

  /** 화면에 보이는 '놓일 자리'가 달라졌는지 가리는 이름표. */
  private visualKey(): string {
    const drag = this.drag, area = this.area, tool = this.state.edit.tool;
    if (this.haul) return `g:${this.haul.dx}:${this.haul.dz}:${this.haul.ok}`;
    if (this.band) { const box = bandBox(this.band); return box ? `b:${box.x0}:${box.z0}:${box.x1}:${box.z1}` : 'b'; }
    if (drag) return `d:${drag.x}:${drag.z}:${drag.ok}`;
    if (area) return `a:${area.ax}:${area.az}:${area.bx}:${area.bz}:${area.ok}`;
    if (tool === 'wall') {
      const target = this.getWallTarget();
      return target ? `w:${target.side}:${target.line}:${target.from}:${target.to}:${target.ok}` : 'w';
    }
    if (tool === 'floor' || tool === 'erase') return this.aim ? `c:${Math.floor(this.aim.x)}:${Math.floor(this.aim.z)}` : 'c';
    const placement = this.getPlacement();
    if (placement?.monitorDesk) return `monitor:${placement.monitorDesk.id}:${placement.monitorDesk.screens}`;
    return placement ? `p:${placement.origin.x}:${placement.origin.z}:${placement.ok}` : '';
  }

  private say(message: string): void {
    this.put(this.state.deco, { ...this.state.edit, message });
  }

  /** 배치를 바꾸는 편집 한 번: 앞의 값을 되돌리기에 남기고, 바꾸고, 저장을 알린다. */
  private commit(changed: OfficeDeco, edit: Partial<OfficeEditState>): void {
    this.endLiveColor();
    const before = this.state.deco, next = this.seated(changed);
    // 달라진 것이 없으면(이미 처음 배치인데 '처음 배치로') 되돌리기에 남기지 않고 저장도 하지 않는다.
    if (next.layout === before.layout && next.mySeat === before.mySeat) { this.put(before, { ...this.state.edit, ...edit }); return; }
    this.history = officeHistoryPush(this.history, before);
    this.put(next, { ...this.state.edit, ...edit });
    this.onCommit?.(next);
  }

  private put(deco: OfficeDeco, edit: OfficeEditState): void {
    edit = this.settlePicks(deco, edit);
    // '끌거나 방향키로 함께 옮깁니다'는 여럿을 골라 둔 동안에만 맞는 말이다. 고른 것이 하나 이하가 되면(빈 바닥이나 덩어리 밖의 가구를
    // 눌렀다, 고른 것 하나만 눌렀다 뗐다) 그 줄을 지운다 — 방향키는 다시 걷기다. 방금 한 일을 알리는 줄(옮겼어요 · 색을 바꿨어요)은 그대로다.
    if (this.picks.length < 2 && edit.message.endsWith(GROUP_HINT)) edit = { ...edit, message: '' };
    // 끄던 것이 패널에서 사라진다(색 창을 연 채 빈 바닥이나 다른 가구를 눌렀다, 다른 방을 골랐다): 그 창의 '닫혔다'는 오지 않거나
    // 다른 것의 색을 들고 온다. 끄던 색은 여기서 저장하고 끝낸다.
    if (this.live && !(edit.on && this.live.shown(edit))) this.closeLive();
    if (deco.layout !== this.state.deco.layout) {
      this.grid = OfficeDecoStore.gridOf(deco);
      // 고른 벽 구간의 벽이 없어졌으면(방을 합쳤다, 바닥을 걷어 냈다) 고른 것을 놓는다.
      const span = edit.skinSpan;
      if (span) for (let at = span.from; at < span.to; at++) if (!officeWallEdgeStands(this.grid, span.dir, span.line, at)) { edit = { ...edit, skinSpan: null }; break; }
    }
    // 방이 줄었으면(걷어 내기, 되돌리기) 고른 방을 남은 방 안으로 당긴다.
    const lastRoom = Math.max(0, deco.layout.rooms.length - 1);
    // 놓던 것을 내려놓으면(도구를 바꿨다, 그 그림을 지웠다) 그것의 모양 옵션도 내려놓는다.
    if (edit.look && !edit.place) { const { look: _dropped, ...rest } = edit; edit = rest; }
    this.state = {
      deco, edit: edit.roomIndex > lastRoom ? { ...edit, roomIndex: lastRoom } : edit,
      canUndo: this.history.past.length > 0, canRedo: this.history.future.length > 0, recentTints: this.recentTints, picked: this.picks, group: this.group,
    };
    for (const listener of [...this.listeners]) listener();
    this.emitWatch();
  }

  /**
   * 고른 것의 목록(picks)과 edit.selectedId 를 맞춘다 — selectedId 는 꼭 하나를 골랐을 때만 그 id 다.
   *  - selectedId 가 있다(가구 하나를 골랐다 — 예전부터의 길): 목록은 그 하나다.
   *  - selectedId 가 없는데 목록이 하나다(예전부터의 길이 고른 것을 놓았다): 목록을 비운다.
   *  - 여럿: 가구 도구에서 놓는 중이 아닐 때만 남고, 배치가 바뀌었으면 사라진 가구는 뺀다(하나만 남으면 그것이 selectedId 가 된다).
   * 여럿을 다루는 쪽(pick)은 picks 를 먼저 바꾸고 selectedId 를 그에 맞춰 넘긴다.
   */
  private settlePicks(deco: OfficeDeco, edit: OfficeEditState): OfficeEditState {
    const single = edit.selectedId, picks = this.picks;
    if (single !== null) {
      if (!(picks.length === 1 && picks[0] === single)) this.picks = [single];
      return edit;
    }
    if (picks.length < 2 || !edit.on || edit.tool !== 'prop' || edit.place) {
      this.picks = NO_PICKS;
      return edit;
    }
    if (deco.layout.props === this.state.deco.layout.props) return edit;
    const alive = new Set(deco.layout.props.map((prop) => prop.id)), kept = picks.filter((id) => alive.has(id));
    if (kept.length === picks.length) return edit;
    this.picks = kept.length ? kept : NO_PICKS;
    return kept.length === 1 ? { ...edit, selectedId: kept[0] } : edit;
  }

  private emitWatch(): void {
    for (const watcher of [...this.watchers]) watcher();
  }
}
