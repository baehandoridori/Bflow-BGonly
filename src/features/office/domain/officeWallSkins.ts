/**
 * 벽의 재질(보통 벽 · 투명 유리 · 젖빛 유리 · 난간)과, 벽붙이의 고르는 옵션(문짝 · 창의 모양과 폭 · 블라인드)의 규칙. three 도 DOM 도 없다.
 *
 * 재질은 '칸의 변' 하나마다 정한다: 가로 변 (h, line = z, at = x) 은 칸 (at, line - 1) 과 (at, line) 사이, 세로 변 (v, line = x, at = z) 은
 * 칸 (line - 1, at) 과 (line, at) 사이다. 파일에는 같은 재질이 이어진 변들을 한 줄로 묶어 적는다(OfficeWallSkin).
 *  - 재질은 그림일 뿐이다: 걷기 · 가스 · 벽붙이가 붙는 자리는 달라지지 않는다(유리도 난간도 벽이다).
 *  - 벽이 서 있는 변에만 뜻이 있다. 방을 합치거나 바닥을 걷어 내 벽이 사라지면 그 변의 기록도 지운다(officePruneWallSkins) —
 *    나중에 그 자리에 벽이 다시 생겨도 옛 재질이 되살아나지 않게.
 *  - 적는 모양은 하나뿐이다(officeWallSkinsOf): 방향(h 먼저) · 선 · 자리 순서, 이어진 같은 재질은 한 줄, 기본값(맑음 · 블라인드 걷음)은 적지 않는다.
 */
import { OFFICE_MAX_WALL_SKINS } from '../../../shared/officeLayout.ts';
import type {
  OfficeBlind, OfficeDoorLeaf, OfficeGlassDim, OfficeWallItem, OfficeWallSkin, OfficeWallSkinKind, OfficeWindowForm,
} from '../../../shared/officeLayout.ts';
import type { OfficeDeco } from './officeDeco.ts';
import { officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';

/** 난간의 높이(칸) — 캐릭터(1.5칸)의 허리 위쯤. 난간 그림(16점 기준 14줄)과 같은 높이다. */
export const OFFICE_RAIL_HEIGHT = 0.875;

/** 변 하나의 재질(기본값을 채운 모습). */
export interface OfficeWallLook { kind: OfficeWallSkinKind; dim: OfficeGlassDim; blind: 0 | OfficeBlind }
/** 벽을 따라 잰 한 구간(칸 단위). */
export interface OfficeWallSpan { dir: 'h' | 'v'; line: number; from: number; to: number }

export const OFFICE_WALL_SKIN_NAMES: Readonly<Record<OfficeWallSkinKind | 'plain', string>> = {
  plain: '보통 벽', glass: '투명 유리', frost: '젖빛 유리', rail: '난간',
};
export const OFFICE_WALL_SKIN_ORDER: ReadonlyArray<OfficeWallSkinKind | 'plain'> = ['plain', 'glass', 'frost', 'rail'];
export const OFFICE_GLASS_DIM_NAMES: Readonly<Record<OfficeGlassDim, string>> = { 1: '맑음', 2: '옅음', 3: '흐림', 4: '짙음' };
export const OFFICE_GLASS_DIMS: readonly OfficeGlassDim[] = [1, 2, 3, 4];
export const OFFICE_BLIND_NAMES: Readonly<Record<0 | OfficeBlind, string>> = { 0: '걷음', 1: '반', 2: '내림' };
export const OFFICE_BLINDS: ReadonlyArray<0 | OfficeBlind> = [0, 1, 2];

const edgeKey = (dir: 'h' | 'v', line: number, at: number) => `${dir}:${line}:${at}`;
/** 변 하나의 이름표(officeWallLooks 가 돌려주는 표의 열쇠). */
export const officeWallEdgeKey = edgeKey;
const glassy = (kind: OfficeWallSkinKind) => kind === 'glass' || kind === 'frost';

/** 이 변에 벽이 서는지: 변의 양쪽이 같은 방이 아니다(한쪽이 빈 땅이어도 된다. 둘 다 빈 땅이면 아니다). */
export function officeWallEdgeStands(grid: OfficeGrid, dir: 'h' | 'v', line: number, at: number): boolean {
  const a = dir === 'h' ? officeRoomAt(grid, at, line - 1) : officeRoomAt(grid, line - 1, at);
  const b = dir === 'h' ? officeRoomAt(grid, at, line) : officeRoomAt(grid, line, at);
  return a !== b;
}

/** 변마다의 재질. 겹쳐 적힌 줄은 뒤의 것이 이긴다. */
export function officeWallLooks(skins: readonly OfficeWallSkin[] | undefined): Map<string, OfficeWallLook> {
  const looks = new Map<string, OfficeWallLook>();
  for (const skin of skins ?? []) {
    const look: OfficeWallLook = { kind: skin.kind, dim: glassy(skin.kind) ? skin.dim ?? 1 : 1, blind: glassy(skin.kind) ? skin.blind ?? 0 : 0 };
    for (let at = skin.from; at < skin.to; at++) looks.set(edgeKey(skin.dir, skin.line, at), look);
  }
  return looks;
}

/** 이 변의 재질. 보통 벽이면 null. */
export function officeWallLookAt(looks: ReadonlyMap<string, OfficeWallLook>, dir: 'h' | 'v', line: number, at: number): OfficeWallLook | null {
  return looks.get(edgeKey(dir, line, at)) ?? null;
}

const sameLook = (a: OfficeWallLook | null | undefined, b: OfficeWallLook | null | undefined) => (!a || !b ? !a && !b : a.kind === b.kind && a.dim === b.dim && a.blind === b.blind);

/** 변마다의 재질을 파일에 적는 모양 하나로 묶는다(방향 · 선 · 자리 순서, 이어진 같은 재질은 한 줄). */
export function officeWallSkinsOf(looks: ReadonlyMap<string, OfficeWallLook>): OfficeWallSkin[] {
  const edges = [...looks].map(([key, look]) => { const [dir, line, at] = key.split(':'); return { dir: dir as 'h' | 'v', line: Number(line), at: Number(at), look }; });
  edges.sort((p, q) => (p.dir === q.dir ? p.line - q.line || p.at - q.at : p.dir === 'h' ? -1 : 1));
  const out: OfficeWallSkin[] = [];
  let open: OfficeWallSkin | null = null, last: OfficeWallLook | null = null;
  for (const edge of edges) {
    if (open && open.dir === edge.dir && open.line === edge.line && open.to === edge.at && sameLook(last, edge.look)) { open.to = edge.at + 1; continue; }
    open = { dir: edge.dir, line: edge.line, from: edge.at, to: edge.at + 1, kind: edge.look.kind };
    if (glassy(edge.look.kind)) {
      if (edge.look.dim !== 1) open.dim = edge.look.dim;
      if (edge.look.blind !== 0) open.blind = edge.look.blind;
    }
    last = edge.look;
    out.push(open);
  }
  return out;
}

function sameSkins(a: readonly OfficeWallSkin[], b: readonly OfficeWallSkin[]): boolean {
  return a.length === b.length && a.every((skin, i) => {
    const other = b[i];
    return skin.dir === other.dir && skin.line === other.line && skin.from === other.from && skin.to === other.to && skin.kind === other.kind && skin.dim === other.dim && skin.blind === other.blind;
  });
}

function withSkins(deco: OfficeDeco, skins: readonly OfficeWallSkin[]): OfficeDeco {
  const { wallSkins: _dropped, ...bare } = deco.layout;
  return { ...deco, layout: skins.length ? { ...bare, wallSkins: skins as OfficeWallSkin[] } : bare };
}

/**
 * 벽이 서 있지 않은 변의 기록을 지우고, 적는 모양을 하나로 맞춘다. 고칠 것이 없으면 받은 목록(없으면 undefined)을 그대로 돌려준다.
 * 바닥을 깔고 걷어 내고 방을 합친 뒤, 그리고 파일을 읽은 뒤에 부른다.
 */
export function officePruneWallSkins(grid: OfficeGrid, skins: readonly OfficeWallSkin[] | undefined): OfficeWallSkin[] | undefined {
  if (!skins || skins.length === 0) return undefined;
  const looks = officeWallLooks(skins);
  for (const key of [...looks.keys()]) {
    const [dir, line, at] = key.split(':');
    if (!officeWallEdgeStands(grid, dir as 'h' | 'v', Number(line), Number(at))) looks.delete(key);
  }
  const next = officeWallSkinsOf(looks);
  if (next.length === 0) return undefined;
  return sameSkins(next, skins) ? (skins as OfficeWallSkin[]) : next;
}

/** 배치의 벽 재질을 지금의 칸 지도에 맞춰 정리한 배치. 고칠 것이 없으면 받은 값을 그대로 돌려준다. */
export function officeDecoPruneWallSkins(deco: OfficeDeco, grid: OfficeGrid): OfficeDeco {
  const now = deco.layout.wallSkins, next = officePruneWallSkins(grid, now);
  if (next === now) return deco;
  return withSkins(deco, next ?? []);
}

/** 재질을 칠하는 한 번. kind 를 주면 그 재질로(plain 은 보통 벽으로), 안 주면 이미 유리인 변의 비침 · 블라인드만 고친다. */
export interface OfficeWallSkinPatch { kind?: OfficeWallSkinKind | 'plain'; dim?: OfficeGlassDim; blind?: 0 | OfficeBlind }

export const OFFICE_WALL_SKIN_REFUSAL = {
  none: '벽이 없는 자리예요. 벽을 따라 끌어 주세요.',
  many: '재질을 너무 잘게 나눠 칠했어요. 이어진 구간으로 칠해 주세요.',
} as const;

export type OfficeWallSkinPaintResult =
  | { ok: true; deco: OfficeDeco; /** 바뀐 변의 수(0 이면 이미 그 재질). */ changed: number; /** 벽이 선 변의 수. */ walls: number; /** 보드 · 창이 걸려 있어 난간으로 바꾸지 않은 변의 수. */ kept: number }
  | { ok: false; reason: string };

/** 이 변에 걸려 있는 것(문은 빼고): 보드 · 창문 · 테라스 문. 난간은 그런 변을 건너뛴다(허공에 뜬 보드가 되지 않게). */
function hungOn(items: readonly OfficeWallItem[], dir: 'h' | 'v', line: number, at: number): boolean {
  return items.some((item) => item.kind !== 'door' && (item.side === 'N' || item.side === 'S' ? 'h' : 'v') === dir && item.line === line && item.from < at + 1 - 1e-6 && item.to > at + 1e-6);
}

/**
 * 벽을 따라 잡은 구간(span)의 재질을 바꾼다. 벽이 서 있는 변만 바뀐다(한 칸 단위).
 *  - 유리에서 유리(투명 ↔ 젖빛)로 바꾸면 비침 · 블라인드는 그대로 가져간다. 그 밖에는 그 재질의 처음 값(맑음 · 걷음)에서 시작한다.
 *  - 그 벽에 걸린 보드 · 문 · 창은 그대로다. 다만 난간은 보드 · 창이 걸린 변을 건너뛴다.
 */
export function officeWallSkinPaint(deco: OfficeDeco, grid: OfficeGrid, span: OfficeWallSpan, patch: OfficeWallSkinPatch): OfficeWallSkinPaintResult {
  const now = deco.layout.wallSkins ?? [], looks = officeWallLooks(now);
  let changed = 0, walls = 0, kept = 0;
  for (let at = span.from; at < span.to; at++) {
    if (!officeWallEdgeStands(grid, span.dir, span.line, at)) continue;
    walls += 1;
    const key = edgeKey(span.dir, span.line, at), before = looks.get(key) ?? null;
    let next: OfficeWallLook | null;
    if (patch.kind === undefined) {
      if (!before || !glassy(before.kind)) continue;
      next = { kind: before.kind, dim: patch.dim ?? before.dim, blind: patch.blind ?? before.blind };
    } else if (patch.kind === 'plain') next = null;
    else if (patch.kind === 'rail') {
      if (hungOn(deco.layout.wallItems, span.dir, span.line, at)) { kept += 1; continue; }
      next = { kind: 'rail', dim: 1, blind: 0 };
    } else {
      const carry = before && glassy(before.kind) ? before : null;
      next = { kind: patch.kind, dim: patch.dim ?? carry?.dim ?? 1, blind: patch.blind ?? carry?.blind ?? 0 };
    }
    if (sameLook(before, next)) continue;
    if (next) looks.set(key, next); else looks.delete(key);
    changed += 1;
  }
  if (walls === 0) return { ok: false, reason: OFFICE_WALL_SKIN_REFUSAL.none };
  if (changed === 0) return { ok: true, deco, changed, walls, kept };
  const next = officeWallSkinsOf(looks);
  if (next.length > OFFICE_MAX_WALL_SKINS) return { ok: false, reason: OFFICE_WALL_SKIN_REFUSAL.many };
  return { ok: true, deco: withSkins(deco, next), changed, walls, kept };
}

/** 이 변을 담은, 같은 재질이 이어진 구간(파일의 한 줄). 보통 벽이면 null. */
export function officeWallSkinStretch(skins: readonly OfficeWallSkin[] | undefined, dir: 'h' | 'v', line: number, at: number): OfficeWallSkin | null {
  return (skins ?? []).find((skin) => skin.dir === dir && skin.line === line && at >= skin.from && at < skin.to) ?? null;
}

/** 구간 안의 변들이 지금 보여 주는 재질(첫 변의 것). 재질이 없으면 null. */
export function officeWallSpanLook(skins: readonly OfficeWallSkin[] | undefined, span: OfficeWallSpan): OfficeWallLook | null {
  const looks = officeWallLooks(skins);
  for (let at = span.from; at < span.to; at++) { const look = looks.get(edgeKey(span.dir, span.line, at)); if (look) return look; }
  return null;
}

/** 칠하기 시작한 변에서 벽을 따라 along 자리까지의 구간 — 벽이 끊기는 데서 멈춘다(끊긴 너머의 벽은 따로 칠한다). */
export function officeWallSpanTo(grid: OfficeGrid, start: { dir: 'h' | 'v'; line: number; at: number }, along: number): OfficeWallSpan {
  const target = Math.floor(along);
  let from = start.at, to = start.at + 1;
  while (target < from && officeWallEdgeStands(grid, start.dir, start.line, from - 1)) from -= 1;
  while (target >= to && officeWallEdgeStands(grid, start.dir, start.line, to)) to += 1;
  return { dir: start.dir, line: start.line, from, to };
}

/** 이 자리(벽을 따라 from~to)가 난간에 걸치는지. 난간에는 보드 · 창 · 테라스 문을 걸지 않는다(허공에 뜬다). */
export function officeWallSpotOnRail(skins: readonly OfficeWallSkin[] | undefined, spot: { side: 'N' | 'S' | 'W' | 'E'; line: number; from: number; to: number }): boolean {
  if (!skins || skins.length === 0) return false;
  const dir = spot.side === 'N' || spot.side === 'S' ? 'h' : 'v';
  return skins.some((skin) => skin.kind === 'rail' && skin.dir === dir && skin.line === spot.line && skin.from < spot.to - 1e-6 && skin.to > spot.from + 1e-6);
}

/** 그려진 문의 높이: 난간으로 칠한 벽의 문은 난간 높이의 쪽문이다(그리는 쪽 render/OfficeScene.ts 와 같은 규칙 — 문 가운데의 재질을 본다). */
export function officeDoorTop(door: Pick<OfficeWallItem, 'side' | 'line' | 'from' | 'to' | 'y1'>, skins: readonly OfficeWallSkin[] | undefined): number {
  const mid = (door.from + door.to) / 2, dir = door.side === 'N' || door.side === 'S' ? 'h' : 'v';
  return officeWallLookAt(officeWallLooks(skins), dir, door.line, Math.floor(mid))?.kind === 'rail' ? OFFICE_RAIL_HEIGHT : door.y1;
}

/** 재질이 '뒤가 그대로 보이는' 것인지: 난간, 그리고 블라인드를 걷은 맑은 · 옅은 투명 유리. 그런 벽은 나를 가려도 내려가지 않는다. */
export function officeWallLookClear(look: OfficeWallLook | null): boolean {
  return !!look && (look.kind === 'rail' || (look.kind === 'glass' && look.dim <= 2 && look.blind === 0));
}

// ─── 벽붙이의 옵션: 문짝 · 창의 모양과 폭 · 블라인드 ───

export const OFFICE_DOOR_LEAF_NAMES: Readonly<Record<OfficeDoorLeaf | 'none', string>> = { none: '없음', wood: '나무', glass: '유리', frost: '젖빛' };
export const OFFICE_DOOR_LEAF_ORDER: ReadonlyArray<OfficeDoorLeaf | 'none'> = ['none', 'wood', 'glass', 'frost'];

/** 창의 모양 셋. 높이는 모양이 정하고, 폭은 처음 값에서 한 칸씩 늘리고 줄인다. 통창도 0~3 안이다. */
export const OFFICE_WINDOW_SHAPES: Readonly<Record<OfficeWindowForm | 'normal', { name: string; width: number; y0: number; y1: number }>> = {
  normal: { name: '보통', width: 2, y0: 1.05, y1: 2.4 },
  wide: { name: '넓은 창', width: 4, y0: 0.8, y1: 2.5 },
  full: { name: '통창', width: 3, y0: 0.12, y1: 2.88 },
};
export const OFFICE_WINDOW_FORM_ORDER: ReadonlyArray<OfficeWindowForm | 'normal'> = ['normal', 'wide', 'full'];
/** 창의 폭(칸)의 한도. */
export const OFFICE_WINDOW_MIN_WIDTH = 1, OFFICE_WINDOW_MAX_WIDTH = 12;

/** 문이 열리기 시작하는 거리(칸): 사람이 문 자리에서 이만큼 안에 있으면 열린다. */
export const OFFICE_DOOR_OPEN_REACH = 1.2;

/** 벽붙이의 없어도 되는 칸 하나를 바꾼 벽붙이(값이 undefined 면 칸을 뗀다). 그 종류에 없는 칸이면 받은 것을 그대로 돌려준다. */
export function officeWallItemWith(item: OfficeWallItem, patch: { leaf?: OfficeDoorLeaf | 'none'; form?: OfficeWindowForm | 'normal'; blind?: 0 | OfficeBlind }): OfficeWallItem {
  let next = item;
  const put = (key: 'leaf' | 'form' | 'blind', value: OfficeDoorLeaf | OfficeWindowForm | OfficeBlind | undefined) => {
    if (next[key] === value) return;
    const { [key]: _dropped, ...bare } = next;
    next = (value === undefined ? bare : { ...bare, [key]: value }) as OfficeWallItem;
  };
  if (patch.leaf !== undefined && (item.kind === 'door' || item.kind === 'terrace')) put('leaf', patch.leaf === 'none' ? undefined : patch.leaf);
  if (item.kind === 'window') {
    if (patch.form !== undefined) {
      const shape = OFFICE_WINDOW_SHAPES[patch.form];
      put('form', patch.form === 'normal' ? undefined : patch.form);
      if (next.y0 !== shape.y0 || next.y1 !== shape.y1) next = { ...next, y0: shape.y0, y1: shape.y1 };
    }
    if (patch.blind !== undefined) put('blind', patch.blind === 0 ? undefined : patch.blind);
  }
  return next;
}

/** 창의 모양(없는 칸이면 보통). */
export function officeWindowFormOf(item: Pick<OfficeWallItem, 'form'>): OfficeWindowForm | 'normal' {
  return item.form ?? 'normal';
}
