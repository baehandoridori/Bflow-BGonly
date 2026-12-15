/**
 * 내 책상 — 어느 책상이 내 것인지, 그 위에 무엇을 어디에 올릴 수 있는지의 규칙. three 도 DOM 도 없다.
 *
 * 내 책상 = 내 자리(의자)가 바라보는 쪽에 맞닿은 책상이다(officeMyDeskOf). 소품은 책상의 id 에 붙지 않는다 — '내 자리 앞의 책상'을
 * 따라간다: 내 자리를 다른 의자로 옮기면 그 앞의 책상에 놓이고, 내 책상을 복제해도 복제본에는 없고, 책상이나 의자를 치우면
 * 그려지지 않을 뿐 적어 둔 것은 남는다(다시 짝이 생기면 다시 보인다).
 *
 * 소품의 자리는 책상의 템플릿 좌표다(가운데가 원점, +x 오른쪽, +z 앞 = 앉는 쪽). 파일에는 1/16칸 눈금의 수로 적는다
 * (shared/officeLayout.ts 의 OfficeMyDeskItem). 책상을 돌려도 같은 자리다 — 바닥의 자리는 officePropPoint 가 바꿔 준다.
 *
 * 모니터가 있는 책상은 뒤쪽 줄(모니터가 서는 곳)에 소품을 놓지 않는다: 소품은 모니터 앞에만 놓이고, 그래서 평소 시점에서는
 * 늘 모니터보다 앞에 그려진다. 모니터가 없으면 윗면 전체에 놓는다. 적어 둔 자리는 바꾸지 않고 **그릴 때만** 앞으로 당긴다
 * (모니터를 다시 없애면 제자리로 돌아간다).
 *
 * 모니터 수: 배치가 정한 값(가구의 look.screens — 꾸미기 권한자의 것) 위에 내가 고른 값이 덮인다(OfficeMyDesk.look).
 * 배치의 값과 같은 것을 고르면 덮어쓴 것을 지운다 — 그 뒤로는 배치를 따라간다.
 *
 * 남의 책상(2단계 '같이 있기'): 같은 규칙을 사람마다 부른다 — 그 사람의 자리는 주인 칸(seat.owner)에 그 사람의 id 가 적힌 의자다
 * (officeOtherDeskViews). 직접 그린 소품의 이름은 사람마다 `drawn-1` 부터라 그리는 쪽에서는 열쇠로 부른다(officeDeskArtKey).
 */
import { officeDeskArtNumber } from '../../../shared/officeArt.ts';
import { OFFICE_MY_DESK_MAX_ITEMS, OFFICE_MY_DESK_STEP, OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeMyDesk, OfficeMyDeskItem, OfficeProp } from '../../../shared/officeLayout.ts';
import type { OfficePersonDesk } from '../../../shared/officeTogether.ts';
import {
  OFFICE_FURNITURE, OFFICE_SCREEN_FACE_Z, OFFICE_SEAT_FACES, officeFurniture, officeFurnitureOption, officeLookWith, officePropOption, officePropPoint, officePropRect, officePropTop, officeScreenSpots,
} from './officeFurniture.ts';
import { officeRayIntoBox, officeSameRoom } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';

/** 내 책상이 될 수 있는 가구. */
export const OFFICE_MY_DESK_KIND = 'desk';

/** '내 책상'을 눌렀는데 내 자리가 지금 보이지 않는 공간에 있을 때(테라스에서 눌렀다): 화면이 그리로 넘어간 까닭을 알리는 한 줄. */
export const OFFICE_MYDESK_AWAY_NOTICE = '내 자리로 돌아와 앉았어요.';
/** 내 책상 패널이 열려 있는 동안의 아래 안내 줄: 내 책상이 있을 때와 없을 때(그때는 소품을 올릴 수 없다 — 할 수 있는 것만 적는다). */
export const OFFICE_MYDESK_HINT = '소품을 올리거나 옮기면 사무실의 내 책상이 바로 바뀝니다';
export const OFFICE_MYDESK_NONE_HINT = '내 자리와 그 앞의 책상이 있어야 꾸밀 수 있어요';

export interface OfficeDeskItemTemplate {
  kind: string;
  name: string;
  /** 윗면에서 차지하는 넓이(칸): 가로 × 앞뒤. 윗면 밖으로 나가지 않게 다듬을 때와 빈자리를 찾을 때 쓴다. */
  w: number;
  d: number;
}

/** 도트 한 점(칸). 사무실은 한 칸을 32점으로 그린다 — 소품이 차지하는 넓이는 이 점의 정수 배다(그린 모양은 더 잘다 — render/officeDeskItemMesh.ts). */
const DOT = 1 / OFFICE_TEXEL;

/**
 * 미리 그려 둔 소품. 그리는 법은 render/officeDeskItemMesh.ts 의 OFFICE_DESK_ITEM_BUILDERS 에 같은 이름으로 있다
 * (tests/officeDeskTop.test.ts 가 둘이 짝인지 본다). 이름을 더할 때는 소문자 · 숫자 · - 로 24자까지(파일의 규칙).
 */
export const OFFICE_DESK_ITEMS: Readonly<Record<string, OfficeDeskItemTemplate>> = {
  mug: { kind: 'mug', name: '머그컵', w: 5 * DOT, d: 4 * DOT },
  tumbler: { kind: 'tumbler', name: '텀블러', w: 3 * DOT, d: 3 * DOT },
  pot: { kind: 'pot', name: '작은 화분', w: 6 * DOT, d: 6 * DOT },
  books: { kind: 'books', name: '책 더미', w: 9 * DOT, d: 7 * DOT },
  lamp: { kind: 'lamp', name: '스탠드', w: 6 * DOT, d: 5 * DOT },
  frame: { kind: 'frame', name: '액자', w: 7 * DOT, d: 3 * DOT },
  laptop: { kind: 'laptop', name: '노트북', w: 12 * DOT, d: 9 * DOT },
  figure: { kind: 'figure', name: '피규어', w: 4 * DOT, d: 3 * DOT },
  calendar: { kind: 'calendar', name: '탁상 달력', w: 6 * DOT, d: 3 * DOT },
  tissue: { kind: 'tissue', name: '휴지', w: 8 * DOT, d: 4 * DOT },
  snack: { kind: 'snack', name: '간식', w: 8 * DOT, d: 4 * DOT },
};
/** 고르기 화면에 보이는 순서. */
export const OFFICE_DESK_ITEM_KINDS: readonly string[] = ['mug', 'tumbler', 'pot', 'books', 'lamp', 'frame', 'laptop', 'figure', 'calendar', 'tissue', 'snack'];

/** 직접 그린 소품(16×16점)이 책상 위에 서는 크기(칸): 반 칸 × 반 칸의 세워 둔 그림(한 칸 = 32점 그대로). */
export const OFFICE_DESK_ART_CELLS = 0.5;
// 차지하는 넓이는 그림보다 좁게 잡는다: 그림판의 가운데에 작게 그린 것도 책상 가장자리 가까이 놓을 수 있게.
const DRAWN: OfficeDeskItemTemplate = { kind: 'drawn', name: '직접 그린 소품', w: 10 * DOT, d: 3 * DOT };

/** 소품의 템플릿. 직접 그린 소품의 id(`drawn-3`)도 받는다. 모르는 이름이면 null — 그리지 않고 지나갈 뿐 파일에는 남긴다. */
export function officeDeskItem(kind: unknown): OfficeDeskItemTemplate | null {
  if (typeof kind !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(OFFICE_DESK_ITEMS, kind)) return OFFICE_DESK_ITEMS[kind];
  return officeDeskArtNumber(kind) !== null ? DRAWN : null;
}

/**
 * 직접 그린 소품을 **그리는 쪽에서** 부르는 이름(열쇠). 파일과 서버에 적는 이름은 사람마다 `drawn-1` 부터라 여럿의 책상을 함께 그리면
 * 겹친다: 내 것(personId 가 null)은 적힌 이름 그대로, 남의 것은 `<사람 id>/drawn-N` 이다. 미리 그려 둔 소품(mug …)은 누구의 것이든 같다.
 */
export function officeDeskArtKey(personId: string | null, kind: string): string {
  return personId === null || officeDeskArtNumber(kind) === null ? kind : `${personId}/${kind}`;
}

/** 열쇠가 가리키는 그린 소품의 적힌 이름(`drawn-N`). 그린 소품의 열쇠가 아니면 null. 크기와 놓는 규칙은 이 이름으로 본다. */
export function officeDeskArtKind(key: string): string | null {
  const kind = key.slice(key.lastIndexOf('/') + 1);
  return officeDeskArtNumber(kind) === null ? null : kind;
}

// ─── 어느 책상이 내 책상인가 ───

const FACING_STEP: Readonly<Record<OfficeFacing, { x: number; z: number }>> = { U: { x: 0, z: -1 }, D: { x: 0, z: 1 }, L: { x: -1, z: 0 }, R: { x: 1, z: 0 } };
/** 의자 가운데에서 이만큼 앞을 본다: 0.75 는 맞닿은 책상, 1.25 는 반 칸 떨어진 책상(그 틈으로는 사람이 지나가지 못한다). */
const DESK_PROBES = [0.75, 1.25] as const;

/**
 * 내 자리와 짝인 책상. 의자는 **바라보는 쪽**의 책상 하나(맞닿았거나 반 칸 떨어진 것), 보는 쪽이 없는 스툴은 북 · 동 · 남 · 서의
 * 차례로 맞닿은 책상을 찾는다. 내 자리가 없거나, 그 앞에 책상이 없으면 null. grid 를 주면 벽 너머의 책상은 치지 않는다.
 */
export function officeMyDeskOf(props: readonly OfficeProp[], mySeat: string | null, grid?: OfficeGrid | null): OfficeProp | null {
  if (!mySeat) return null;
  const chair = props.find((prop) => prop.id === mySeat), template = chair ? officeFurniture(chair.kind) : null, rect = chair ? officePropRect(chair) : null;
  if (!chair || !template?.seat || !rect) return null;
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const faces: readonly OfficeFacing[] = template.rest?.face === 'keep' ? ['U', 'R', 'D', 'L'] : [OFFICE_SEAT_FACES[chair.rot]];
  for (const reach of DESK_PROBES) for (const face of faces) {
    const step = FACING_STEP[face], px = cx + step.x * reach, pz = cz + step.z * reach;
    const desk = props.find((prop) => {
      if (prop.kind !== OFFICE_MY_DESK_KIND) return false;
      const at = officePropRect(prop);
      return !!at && px > at.x0 && px < at.x1 && pz > at.z0 && pz < at.z1;
    });
    if (desk && (!grid || officeSameRoom(grid, { x: cx, z: cz }, { x: px, z: pz }))) return desk;
  }
  return null;
}

/** 모니터의 두께와, 윗변에 붙인 쪽지가 화면 위로 솟는 높이(칸). */
const SCREEN_DEPTH = 0.05, PAPER_ABOVE = 0.1;

/**
 * 마우스가 그 책상을 가리키는지: 시선이 모니터(윗변의 쪽지까지)나 윗면(책상 높이의 네모)을 지나거나, 가리킨 바닥이 책상이 차지한 칸 안이면 그렇다.
 * far 는 시선이 처음 닿는 거리 — 책상 여럿이 걸리면 가장 작은 것이 화면에서 앞에 보이는 책상이다(모니터를 지난 시선은 그 뒤 책상의 윗면이나 바닥에
 * 떨어진다). screen 은 모니터에 먼저 닿았는지. screens 는 그려진 모니터 수다(officeMyDeskView). 가리키지 않으면 null.
 * 시선(ray)이 없으면 바닥의 자리만 본다. 책상 앞에 선 것(의자 · 사람)을 누른 것까지 가리지는 않는다 — 책상이 보이는 곳을 누른 것이면 된다.
 */
export function officeDeskHit(
  desk: Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>, screens: number,
  aim: { x: number; z: number; ray?: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number } | null },
): { far: number; screen: boolean } | null {
  const rect = officePropRect(desk), top = officePropTop(desk), ray = aim.ray;
  if (!rect) return null;
  const onFloor = aim.x > rect.x0 && aim.x < rect.x1 && aim.z > rect.z0 && aim.z < rect.z1;
  if (!top || !ray || ray.dy >= 0) return onFloor ? { far: 0, screen: false } : null;
  const to = (y: number) => (y - ray.oy) / ray.dy, t = to(top.y), x = ray.ox + ray.dx * t, z = ray.oz + ray.dz * t;
  const far = t > 0 && x > top.x0 && x < top.x1 && z > top.z0 && z < top.z1 ? t : onFloor ? to(0) : Infinity;
  // 모니터는 한 줄로 서 있어 사이의 틈까지 상자 하나로 본다.
  const spots = officeScreenSpots(screens), first = spots[0], last = spots[spots.length - 1];
  const a = first && officePropPoint(desk, first.x - first.w / 2, OFFICE_SCREEN_FACE_Z - SCREEN_DEPTH), b = last && officePropPoint(desk, last.x + last.w / 2, OFFICE_SCREEN_FACE_Z);
  const face = a && b ? officeRayIntoBox(ray, Math.min(a.x, b.x), Math.max(a.x, b.x), first.y, first.y + first.h + PAPER_ABOVE, Math.min(a.z, b.z), Math.max(a.z, b.z)) : Infinity;
  return face < far ? { far: face, screen: true } : far < Infinity ? { far, screen: false } : null;
}

// ─── 모니터 수 ───

const SCREENS = 'screens';

/** 내 책상에 그릴 모양 옵션: 배치의 값 위에 내가 고른 값을 덮는다. 그 책상이 받지 않는 옵션이나 고를 수 없는 값은 건너뛴다. */
export function officeMyDeskLook(desk: Pick<OfficeProp, 'kind' | 'look'>, mine: OfficeMyDesk | null | undefined): OfficeProp['look'] {
  let look = desk.look;
  for (const key of Object.keys(mine?.look ?? {})) {
    const option = officeFurnitureOption(desk.kind, key), value = (mine as OfficeMyDesk).look?.[key];
    if (!option || value === undefined || !option.choices.some((choice) => choice.value === value)) continue;
    look = officeLookWith(desk.kind, look, key, value);
  }
  return look;
}

/** 내 책상에 보이는 모니터 수(내가 고른 값이 있으면 그것, 아니면 배치의 값). */
export function officeMyDeskScreens(desk: Pick<OfficeProp, 'kind' | 'look'>, mine: OfficeMyDesk | null | undefined): number {
  return officePropOption({ kind: desk.kind, look: officeMyDeskLook(desk, mine) }, SCREENS);
}

/**
 * 내 책상의 모니터 수를 고른다. 배치가 정한 값과 같으면 덮어쓴 것을 지운다(그 뒤로는 배치를 따라간다). 고를 수 없는 값이면
 * 받은 것을 그대로 돌려준다.
 */
export function officeMyDeskWithScreens(mine: OfficeMyDesk, desk: Pick<OfficeProp, 'kind' | 'look'>, value: number): OfficeMyDesk {
  const option = officeFurnitureOption(desk.kind, SCREENS);
  if (!option || !option.choices.some((choice) => choice.value === value)) return mine;
  const rest: Record<string, number> = {};
  for (const key of Object.keys(mine.look ?? {}).sort()) if (key !== SCREENS) rest[key] = (mine.look as Record<string, number>)[key];
  if (value !== officePropOption(desk, SCREENS)) rest[SCREENS] = value;
  const names = Object.keys(rest).sort();
  if (names.length === 0) return mine.look ? { items: mine.items } : mine;
  const look: Record<string, number> = {};
  for (const name of names) look[name] = rest[name];
  if (mine.look && JSON.stringify(mine.look) === JSON.stringify(look)) return mine;
  return { items: mine.items, look };
}

/**
 * 내가 덮어 둔 모양 옵션 하나를 지운다(그 뒤로는 배치의 값을 따라간다). 덮어 둔 것이 없으면 받은 것을 그대로 돌려준다.
 * 꾸미기에서 내 책상의 그 옵션을 다시 고를 때 쓴다 — 어디서 고르든 마지막에 고른 것이 보이게.
 */
export function officeMyDeskWithoutLook(mine: OfficeMyDesk, key: string): OfficeMyDesk {
  if (!mine.look || !Object.prototype.hasOwnProperty.call(mine.look, key)) return mine;
  const look: Record<string, number> = {};
  for (const name of Object.keys(mine.look).sort()) if (name !== key) look[name] = mine.look[name];
  return Object.keys(look).length > 0 ? { items: mine.items, look } : { items: mine.items };
}

// ─── 소품의 자리 ───

/** 윗면의 가장자리에서 이만큼은 비운다(칸). */
const TOP_EDGE = 0.02;
/** 모니터가 있는 책상에서 소품이 넘어가지 않는 뒤쪽 선(템플릿 z). 모니터의 받침은 z −0.39 ~ −0.21 에 선다. */
export const OFFICE_DESK_SCREEN_LINE = -0.19;

/** 소품을 놓을 수 있는 윗면의 넓이(템플릿 좌표, 칸). 모니터가 있으면 그 앞쪽만이다. */
export function officeDeskArea(screens: number): { x0: number; z0: number; x1: number; z1: number } {
  const top = OFFICE_FURNITURE[OFFICE_MY_DESK_KIND].top ?? { y: 0, w: 2, d: 1 };
  return { x0: -top.w / 2 + TOP_EDGE, z0: screens > 0 ? OFFICE_DESK_SCREEN_LINE : -top.d / 2 + TOP_EDGE, x1: top.w / 2 - TOP_EDGE, z1: top.d / 2 - TOP_EDGE };
}

/** 그 소품의 가운데가 있을 수 있는 눈금의 범위(정수). 모르는 종류면 null. */
export function officeDeskStepRange(kind: string, screens: number): { x0: number; z0: number; x1: number; z1: number } | null {
  const template = officeDeskItem(kind);
  if (!template) return null;
  const area = officeDeskArea(screens), s = OFFICE_MY_DESK_STEP, tiny = 1e-9;
  const x0 = Math.ceil((area.x0 + template.w / 2) / s - tiny), x1 = Math.floor((area.x1 - template.w / 2) / s + tiny);
  const z0 = Math.ceil((area.z0 + template.d / 2) / s - tiny), z1 = Math.floor((area.z1 - template.d / 2) / s + tiny);
  // 넓이보다 큰 소품은 없지만, 있다면 가운데에 둔다.
  return { x0: Math.min(x0, x1) + 0, z0: Math.min(z0, z1) + 0, x1: Math.max(x0, x1) + 0, z1: Math.max(z0, z1) + 0 };
}

const clampStep = (value: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(value))) + 0;

/** 소품이 실제로 놓이는 눈금: 적어 둔 자리를 윗면(모니터가 있으면 그 앞) 안으로 다듬은 것. 모르는 종류면 null. */
export function officeDeskItemSteps(item: OfficeMyDeskItem, screens: number): { x: number; z: number } | null {
  const range = officeDeskStepRange(item.kind, screens);
  return range ? { x: clampStep(item.x, range.x0, range.x1), z: clampStep(item.z, range.z0, range.z1) } : null;
}

/** 그릴 소품 하나: 종류와 템플릿 좌표의 자리(칸), 목록에서의 순서. */
export interface OfficeDeskPlaced { kind: string; x: number; z: number; index: number }

/** 그릴 소품들(모르는 종류는 건너뛴다). 자리는 템플릿 좌표의 칸이다. */
export function officeDeskPlaced(mine: OfficeMyDesk | null | undefined, screens: number): OfficeDeskPlaced[] {
  const placed: OfficeDeskPlaced[] = [];
  (mine?.items ?? []).forEach((item, index) => {
    const at = officeDeskItemSteps(item, screens);
    if (at) placed.push({ kind: item.kind, x: at.x * OFFICE_MY_DESK_STEP, z: at.z * OFFICE_MY_DESK_STEP, index });
  });
  return placed;
}

// ─── 올리고, 옮기고, 치우기 ───

export const emptyOfficeMyDesk = (): OfficeMyDesk => ({ items: [] });

/** 파일에 적을 값. 소품도 덮어쓴 옵션도 없으면 undefined(칸 자체를 두지 않는다). */
export function officeMyDeskSaved(mine: OfficeMyDesk): OfficeMyDesk | undefined {
  const look = mine.look && Object.keys(mine.look).length > 0 ? mine.look : undefined;
  if (mine.items.length === 0 && !look) return undefined;
  return look ? { items: mine.items, look } : { items: mine.items };
}

const withItems = (mine: OfficeMyDesk, items: OfficeMyDeskItem[]): OfficeMyDesk => (mine.look ? { items, look: mine.look } : { items });

/** 두 소품의 차지하는 넓이가 겹치는지(눈금 단위의 자리로). */
function overlaps(a: OfficeDeskItemTemplate, ax: number, az: number, b: OfficeDeskItemTemplate, bx: number, bz: number): boolean {
  const s = OFFICE_MY_DESK_STEP;
  return Math.abs(ax - bx) * s < (a.w + b.w) / 2 && Math.abs(az - bz) * s < (a.d + b.d) / 2;
}

/** 모니터가 있는 책상에 늘 놓여 있는 것(키보드 · 마우스)의 자리: 새 소품의 빈자리를 찾을 때 피한다(끌어서 겹쳐 놓을 수는 있다). */
const DESK_FIXED: ReadonlyArray<{ x: number; z: number; w: number; d: number }> = [{ x: 0, z: 0.14, w: 0.5, d: 0.16 }, { x: 0.4, z: 0.15, w: 0.08, d: 0.12 }];

/**
 * 소품을 하나 올린다. 자리는 비어 있는 곳을 앞줄 가운데부터 찾는다(가운데에서 좌우로, 그다음 뒷줄). 빈 곳이 없으면 가운데 앞에
 * 겹쳐 놓는다(끌어서 옮기면 된다). 한도에 닿았거나 모르는 종류면 null.
 */
export function officeMyDeskAdd(mine: OfficeMyDesk, kind: string, screens: number): OfficeMyDesk | null {
  const template = officeDeskItem(kind), range = officeDeskStepRange(kind, screens);
  if (!template || !range || mine.items.length >= OFFICE_MY_DESK_MAX_ITEMS) return null;
  const taken = mine.items.map((item) => ({ template: officeDeskItem(item.kind), at: officeDeskItemSteps(item, screens) }));
  const s = OFFICE_MY_DESK_STEP;
  const clear = (x: number, z: number) => screens <= 0 || DESK_FIXED.every((fixed) => Math.abs(x * s - fixed.x) >= (template.w + fixed.w) / 2 || Math.abs(z * s - fixed.z) >= (template.d + fixed.d) / 2);
  const free = (x: number, z: number) => clear(x, z) && taken.every((other) => !other.template || !other.at || !overlaps(template, x, z, other.template, other.at.x, other.at.z));
  // 앞줄(앉는 쪽)부터 뒤로, 줄마다 가운데에서 좌우로 번갈아 넓혀 간다.
  const middle = clampStep(0, range.x0, range.x1);
  for (let z = range.z1; z >= range.z0; z--) {
    for (let off = 0; middle - off >= range.x0 || middle + off <= range.x1; off++) {
      for (const x of off === 0 ? [middle] : [middle + off, middle - off]) {
        if (x < range.x0 || x > range.x1) continue;
        if (free(x, z)) return withItems(mine, [...mine.items, { kind, x: x + 0, z: z + 0 }]);
      }
    }
  }
  return withItems(mine, [...mine.items, { kind, x: middle, z: range.z1 }]);
}

/** 소품을 옮긴다(눈금의 자리). 윗면 안으로 다듬어 적는다. 달라진 것이 없으면 받은 것을 그대로 돌려준다. */
export function officeMyDeskMove(mine: OfficeMyDesk, index: number, x: number, z: number, screens: number): OfficeMyDesk {
  const item = mine.items[index], range = item ? officeDeskStepRange(item.kind, screens) : null;
  if (!item || !range || !Number.isFinite(x) || !Number.isFinite(z)) return mine;
  const nx = clampStep(x, range.x0, range.x1), nz = clampStep(z, range.z0, range.z1);
  if (nx === item.x && nz === item.z) return mine;
  return withItems(mine, mine.items.map((other, at) => (at === index ? { kind: item.kind, x: nx, z: nz } : other)));
}

/** 소품을 눈금 몇 칸만큼 민다(방향키). 지금 보이는 자리에서 민다 — 모니터에 밀려 앞으로 나와 있던 것도 보이는 데서 움직인다. */
export function officeMyDeskNudge(mine: OfficeMyDesk, index: number, dx: number, dz: number, screens: number): OfficeMyDesk {
  const item = mine.items[index], at = item ? officeDeskItemSteps(item, screens) : null;
  return at ? officeMyDeskMove(mine, index, at.x + dx, at.z + dz, screens) : mine;
}

/** 소품을 치운다. */
export function officeMyDeskRemove(mine: OfficeMyDesk, index: number): OfficeMyDesk {
  if (index < 0 || index >= mine.items.length) return mine;
  return withItems(mine, mine.items.filter((_, at) => at !== index));
}

/** 그 종류의 소품을 모두 치운다(직접 그린 소품의 그림을 지웠을 때). 치운 것이 없으면 받은 것을 그대로 돌려준다. */
export function officeMyDeskDropKind(mine: OfficeMyDesk, kind: string): OfficeMyDesk {
  const items = mine.items.filter((item) => item.kind !== kind);
  return items.length === mine.items.length ? mine : withItems(mine, items);
}

// ─── 무대가 그릴 것 ───

/** 내 책상과 그 위에 그릴 것. 내 책상이 없으면 null. */
export interface OfficeMyDeskView {
  /** 내 책상(배치의 가구 그대로). */
  desk: OfficeProp;
  /** 그릴 때의 모양 옵션(내가 고른 모니터 수를 덮은 것). */
  look: OfficeProp['look'];
  screens: number;
  items: OfficeDeskPlaced[];
}

export function officeMyDeskView(props: readonly OfficeProp[], mySeat: string | null, mine: OfficeMyDesk | null | undefined, grid?: OfficeGrid | null): OfficeMyDeskView | null {
  const desk = officeMyDeskOf(props, mySeat, grid);
  if (!desk) return null;
  const look = officeMyDeskLook(desk, mine), screens = officePropOption({ kind: desk.kind, look }, SCREENS);
  return { desk, look, screens, items: officeDeskPlaced(mine, screens) };
}

/** 내 책상을 정하는 데 든 것 넷: 가구 목록 · 내 자리 · 내 책상에 해 둔 것 · 칸 지도(방의 모양 — 벽 너머의 책상은 내 것이 아니다). */
export interface OfficeMyDeskFrom { props: readonly OfficeProp[]; seat: string | null; mine: OfficeMyDesk | null; grid: OfficeGrid | null }

/**
 * 지어 둔 내 책상이 아직 맞는지: 그때 든 것 넷이 모두 그대로일 때만 그렇다. **칸 지도도 센다** — 가구는 하나도 안 바뀌었는데
 * 방만 합쳐지거나 나뉘어도(꾸미기의 '방 합치기'와 그 되돌리기) 벽 너머의 책상이 내 책상이 되거나 내 책상이 아니게 된다.
 * 넷은 바뀔 때마다 새 객체로 오므로 같은 객체인지로 견준다(무대가 마우스를 움직일 때마다 부른다 — 내용을 훑지 않는다).
 */
export function officeMyDeskFromSame(before: OfficeMyDeskFrom | null | undefined, now: OfficeMyDeskFrom): boolean {
  return !!before && before.props === now.props && before.seat === now.seat && before.mine === now.mine && before.grid === now.grid;
}

// ─── 남의 책상(2단계) ───

/** 나를 뺀 한 사람: 계정 id 와, 그 사람이 책상에 해 둔 것(parseOfficeMyDesk 를 거친 것 — 아무것도 없으면 null). */
export interface OfficeDeskPerson { id: string; mine: OfficeMyDesk | null }

/** 누구의 책상인지까지 적은 것. 그릴 소품의 kind 는 열쇠다(officeDeskArtKey). */
export interface OfficeOtherDeskView extends OfficeMyDeskView { person: string }

/** 남들의 책상을 정하는 데 든 것 넷: 사람들 · 가구 목록 · 이미 임자가 있는 책상(내 책상의 가구 id) · 칸 지도. */
export interface OfficeOtherDesksFrom { people: readonly OfficeDeskPerson[]; props: readonly OfficeProp[]; taken: string | null; grid: OfficeGrid | null }

/** 지어 둔 남들의 책상이 아직 맞는지: 든 것 넷이 모두 그대로인가. 무대가 마우스를 움직일 때마다 부르므로 내용은 훑지 않는다. */
export function officeOtherDesksFromSame(before: OfficeOtherDesksFrom | null | undefined, now: OfficeOtherDesksFrom): boolean {
  return !!before && before.people === now.people && before.props === now.props && before.taken === now.taken && before.grid === now.grid;
}

/**
 * 남들의 책상과 그 위에 그릴 것. 자리는 주인 칸이 그 사람인 의자 가운데 배치에서 앞선 하나이고, 그 의자에서 책상을 찾는 규칙은 내 책상과
 * 같다(officeMyDeskView). **책상 하나에 임자는 하나다**: 둘이 걸리면 내 책상이 먼저이고(taken) 그다음은 배치에서 앞선 의자다 — 앞선
 * 사람이 아직 아무것도 올리지 않았어도 그렇다(누가 소품을 하나 올렸다고 책상의 임자가 바뀌지 않게).
 */
export function officeOtherDeskViews({ people, props, taken, grid }: OfficeOtherDesksFrom): OfficeOtherDeskView[] {
  const views: OfficeOtherDeskView[] = [];
  if (people.length === 0) return views;
  const waiting = new Map(people.map((person) => [person.id, person.mine])), used = new Set<string | null>([taken]);
  for (const chair of props) {
    const person = chair.seat?.owner;
    if (person === undefined || !waiting.has(person) || !officeFurniture(chair.kind)?.seat) continue;
    const view = officeMyDeskView(props, chair.id, waiting.get(person), grid);
    // 한 사람에 한 자리: 같은 주인의 다른 의자는 보지 않는다.
    waiting.delete(person);
    if (!view || used.has(view.desk.id)) continue;
    used.add(view.desk.id);
    views.push({ ...view, person, items: view.items.map((item) => ({ ...item, kind: officeDeskArtKey(person, item.kind) })) });
  }
  return views;
}

const lookText = (look: OfficeProp['look']) => JSON.stringify(look ?? null);
/** 사람이 고른 모양(모니터 수)이 배치의 것과 달라 덮어 그려야 하는 책상들. */
const overlaid = <T extends OfficeMyDeskView>(views: readonly T[]) => views.filter((view) => lookText(view.look) !== lookText(view.desk.look));

/** 그릴 가구 목록: 책상마다 그 주인이 고른 모양을 덮는다(배치의 값은 그대로다). 덮을 것이 없으면 받은 목록을 그대로 돌려준다. */
export function officePropsWithDesks(props: readonly OfficeProp[], views: readonly OfficeMyDeskView[]): readonly OfficeProp[] {
  const over = new Map(overlaid(views).map((view) => [view.desk, view.look]));
  return over.size > 0 ? props.map((prop) => (over.has(prop) ? { ...prop, look: over.get(prop) } : prop)) : props;
}

/** 덮어 그릴 모양이 같은지 — 같으면 책상 위의 소품만 바꿔 올리고 가구는 다시 짓지 않는다. */
export function officeDeskLooksSame(before: readonly OfficeMyDeskView[], now: readonly OfficeMyDeskView[]): boolean {
  const was = new Map(overlaid(before).map((view) => [view.desk.id, lookText(view.look)])), is = overlaid(now);
  return was.size === is.length && is.every((view) => was.get(view.desk.id) === lookText(view.look));
}

/** 받은 두 책상이 같은 값인지(소품 · 고른 모양 · 그린 그림). 같은 값을 새 객체로 받아도 아무 일도 하지 않으려고 본다. */
export function officePersonDeskSame(a: OfficePersonDesk | null, b: OfficePersonDesk | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.items.length !== b.items.length) return false;
  if (!a.items.every((item, at) => item.kind === b.items[at].kind && item.x === b.items[at].x && item.z === b.items[at].z)) return false;
  const look = Object.entries(a.look ?? {}), arts = a.arts ?? [], others = b.arts ?? [];
  if (look.length !== Object.keys(b.look ?? {}).length || !look.every(([key, value]) => b.look?.[key] === value)) return false;
  return arts.length === others.length && arts.every((art, at) => art.id === others[at].id && art.data === others[at].data && art.fine === others[at].fine);
}
