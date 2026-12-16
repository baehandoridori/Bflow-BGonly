/**
 * 내 캐릭터 그림과 직접 그린 그림을 쥔 자리 — 무대(render/OfficeStage.ts)와 편집기·꾸미기 패널이 같이 본다. three·DOM·React 가 없다.
 *
 * 그림판(OfficePixels)은 한 번 만들면 같은 객체로 남고, 편집기가 그 점을 그 자리에서 바꾼다. 바꾼 쪽이 touchAvatar·touchArt 로
 * 알리면 여기서 듣는 쪽에 전한다.
 *  - subscribe: 패널이 그릴 값(getState)이 바뀌었을 때. 값은 바뀔 때마다 새 객체다(React 의 useSyncExternalStore 용).
 *  - watch: 무엇이 바뀌었는지와 함께(내 캐릭터 · 그림 하나 · 그림이 지워짐). 무대가 듣고 그 그림만 다시 올린다.
 * 한 획이 끝날 때마다(save) onCommit 을 부른다 — 저장은 그쪽이 한다.
 *
 * 직접 그린 그림의 종류와 크기는 id 에 적혀 있고(shared/officeArt.ts) 만든 뒤에는 바뀌지 않는다. 배치의 가구가 그 id 를
 * 종류 이름(kind)으로 쓴다. 그림을 지울 때 놓아 둔 가구를 함께 지우는 일은 부르는 쪽이 한다(OfficeDecoStore.dropKind).
 *
 * 받기(같이 있기): 다른 곳에서 저장한 그림이 오면 receive 로 바꾼다 — 듣는 쪽에는 바뀐 것만 종류별로 알리고 onCommit 은 부르지 않는다.
 */
import {
  OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_DESK_ART_SIZE, OFFICE_DESK_FINE_DRAW, OFFICE_MAX_ARTS, OFFICE_MAX_DESK_ARTS, OFFICE_MAX_MY_COLORS,
  OFFICE_SAVED_ART, officeArtFaces, officeArtId, officeArtShape, officeBase64ToBytes, officeBytesToBase64, officeDeskArtId, officeDeskArtNumber, officeDeskFinePack,
  officeDeskFineSmall, officeDeskFineUnpack,
} from '../../../shared/officeArt.ts';
import type { OfficeArtKind, OfficeSavedArt, OfficeSavedArtPiece, OfficeSavedAvatar, OfficeSavedDeskArt } from '../../../shared/officeArt.ts';
import { officeDeskFewColors } from './officeDeskPicture.ts';
import { officePixelsBlank } from './officePixelEdit.ts';
import { partProjections, validOfficeParts, type OfficeParts } from './officeParts.ts';
import { blockProjections, validOfficeBlocks, type OfficeBlocks } from './officeBlocks.ts';
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import type { OfficePixelDoc } from './officePixelEditor.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';

export interface OfficeArtPiece {
  /** 종류·크기·번호가 적힌 id. 배치의 가구가 kind 로 쓴다. */
  id: string;
  kind: OfficeArtKind;
  /** 차지하는 칸(가로 × 세로). */
  tw: 1 | 2;
  th: 1 | 2;
  /** 앞면. */
  pixels: OfficePixels;
  /**
   * 세워 두기만(v1.164.0): 옆면(그림의 오른쪽에서 본 모습 — 왼쪽에서는 뒤집어 보인다)과 뒷면. 세워 두기에는 늘 있고(앞면과 같은 크기),
   * **비어 있으면 없는 면이다** — 파일과 서버에 적지 않고 무대에서는 그쪽에서도 앞면이 보인다(officeArtFacesShown).
   */
  side?: OfficePixels;
  back?: OfficePixels;
}

/** 편집기에서 면을 가르는 장의 이름: 앞 A(예전 그대로) · 옆 S · 뒤 B. */
export const OFFICE_ART_FACE_LAYERS = { front: 'A', side: 'S', back: 'B' } as const;

/** 무대에 올릴 옆면 · 뒷면: 그린 것만(빈 면은 null — 그쪽에서도 앞면이 보인다). 바닥 그림은 둘 다 null. */
export function officeArtFacesShown(piece: Pick<OfficeArtPiece, 'side' | 'back'>): { side: OfficePixels | null; back: OfficePixels | null } {
  return { side: piece.side && !officePixelsBlank(piece.side) ? piece.side : null, back: piece.back && !officePixelsBlank(piece.back) ? piece.back : null };
}

/** 앞 · 옆 · 뒤가 모두 비었는가(아무것도 그리지 않은 그림). */
export function officeArtPieceBlank(piece: Pick<OfficeArtPiece, 'pixels' | 'side' | 'back'>): boolean {
  return officePixelsBlank(piece.pixels) && (!piece.side || officePixelsBlank(piece.side)) && (!piece.back || officePixelsBlank(piece.back));
}

/** 책상 위에 올리는 내가 만든 소품 한 장. 내 책상의 소품이 id 를 종류 이름으로 쓴다(domain/officeDeskTop.ts). */
export interface OfficeDeskArtPiece {
  /** `drawn-번호`. */
  id: string;
  /** 가진 것 가운데 가장 또렷한 그림: 한 변이 16(예전에 그린 것) · 64(손으로 그린 것) · 128(넣은 그림). 크기를 바꾸면 새 그림판이 된다. */
  pixels: OfficePixels;
}

/** 파일 한 개에 담기는 것을 그릴 수 있는 모양으로 푼 것. avatar 가 null 이면 한 번도 고치지 않은 기본 캐릭터다. */
export interface OfficeArtLibrary {
  avatar: OfficeArt | null;
  arts: OfficeArtPiece[];
  colors: string[];
  /** 내 방구 색(#rrggbb). 고른 적이 없으면 없다(기본 색). */
  gas?: string;
  /** 책상 위에 올리는 직접 그린 소품. 하나도 없으면 없다. */
  deskArts?: OfficeDeskArtPiece[];
}

export function emptyOfficeArtLibrary(): OfficeArtLibrary {
  return { avatar: null, arts: [], colors: [] };
}

/** 파일에서 읽은 값(이미 모양 검사를 지난 것)을 그림판으로 푼다. 풀리지 않는 그림은 건너뛴다. */
export function officeArtLibraryFromSaved(saved: OfficeSavedArt): OfficeArtLibrary {
  let avatar: OfficeArt | null = null;
  if (saved.avatar) {
    const poses = {} as OfficeArt;
    let ok = true;
    for (const pose of OFFICE_AVATAR_POSES) {
      const data = officeBase64ToBytes(saved.avatar[pose], OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4);
      if (!data) { ok = false; break; }
      poses[pose] = { w: OFFICE_AVATAR_W, h: OFFICE_AVATAR_H, data };
    }
    if (ok) avatar = poses;
  }
  const arts: OfficeArtPiece[] = [];
  for (const item of saved.arts) {
    const shape = officeArtShape(item.id), bytes = shape ? shape.w * shape.h * 4 : 0, data = shape ? officeBase64ToBytes(item.data, bytes) : null;
    if (!shape || !data) continue;
    const piece: OfficeArtPiece = { id: item.id, kind: shape.kind, tw: shape.tw, th: shape.th, pixels: { w: shape.w, h: shape.h, data } };
    // 세워 두기는 옆면 · 뒷면 판을 늘 둔다: 적힌 것이 없거나 풀리지 않으면 빈 판(없는 면)이다.
    if (shape.kind === 'stand') {
      const faces = officeArtFaces(item), board = (text: string | undefined) => ({ w: shape.w, h: shape.h, data: officeBase64ToBytes(text, bytes) ?? new Uint8ClampedArray(bytes) });
      piece.side = board(faces.side);
      piece.back = board(faces.back);
    }
    arts.push(piece);
  }
  const library: OfficeArtLibrary = { avatar, arts, colors: [...saved.colors] };
  if (saved.gas) library.gas = saved.gas;
  const deskArts: OfficeDeskArtPiece[] = [];
  for (const item of saved.deskArts ?? []) {
    const pixels = officeDeskArtNumber(item.id) === null ? null : officeDeskArtPixels(item);
    if (pixels) deskArts.push({ id: item.id, pixels });
  }
  if (deskArts.length > 0) library.deskArts = deskArts;
  return library;
}

/** 저장한 소품 한 장을 푼다: 또렷한 그림이 있으면 그것, 없으면 16점 그림. 풀리지 않으면 null. */
export function officeDeskArtPixels(saved: Pick<OfficeSavedDeskArt, 'data' | 'fine'>): OfficePixels | null {
  const fine = officeDeskFineUnpack(saved.fine), size = OFFICE_DESK_ART_SIZE;
  if (fine) return fine;
  const data = officeBase64ToBytes(saved.data, size * size * 4);
  return data && { w: size, h: size, data };
}

const packed = new WeakMap<OfficePixels, { from: Uint8ClampedArray; saved: Pick<OfficeSavedDeskArt, 'data' | 'fine'> }>();
/**
 * 소품 한 장을 저장할 모양으로. 16점이면 예전 그대로 점 자료 하나, 또렷한 그림이면 그것을 적은 글(fine)과 옛 버전이 그릴 16점 그림(data)이다.
 * 색이 255가지를 넘으면 **적는 것만** 가까운 색으로 줄인다(그림판은 그대로다). 16점 그림도 그 줄인 색에서 만든다 — 적고 풀어서 다시 적은
 * 글이 같아야 맞추기가 맴돌지 않는다. 한 획에 여러 번 부르므로, 점이 그대로면 앞에 적은 것을 다시 준다.
 */
function officeDeskArtSaved(pixels: OfficePixels): Pick<OfficeSavedDeskArt, 'data' | 'fine'> {
  if (pixels.w === OFFICE_DESK_ART_SIZE) return { data: officeBytesToBase64(pixels.data) };
  const held = packed.get(pixels);
  if (held && held.from.every((value, at) => value === pixels.data[at])) return held.saved;
  const few = officeDeskFewColors(pixels), fine = officeDeskFinePack(few);
  const saved = { data: officeBytesToBase64(officeDeskFineSmall(few)), ...(fine ? { fine } : {}) };
  packed.set(pixels, { from: pixels.data.slice(), saved });
  return saved;
}

export function officeArtLibraryToSaved(library: OfficeArtLibrary): OfficeSavedArt {
  let avatar: OfficeSavedAvatar | null = null;
  if (library.avatar) {
    avatar = {} as OfficeSavedAvatar;
    for (const pose of OFFICE_AVATAR_POSES) avatar[pose] = officeBytesToBase64(library.avatar[pose].data);
  }
  return {
    version: OFFICE_SAVED_ART.version, avatar,
    // 옆면 · 뒷면은 그린 것만 적는다(다 지운 면은 칸을 뺀다 — 없는 면이다). 칸의 차례는 id · data · side · back.
    arts: library.arts.map((piece) => {
      const { side, back } = officeArtFacesShown(piece);
      return { id: piece.id, data: officeBytesToBase64(piece.pixels.data), ...(side ? { side: officeBytesToBase64(side.data) } : {}), ...(back ? { back: officeBytesToBase64(back.data) } : {}) };
    }),
    colors: [...library.colors],
    ...(library.gas ? { gas: library.gas } : {}),
    // 없어도 되는 칸: 직접 그린 소품이 하나도 없으면 두지 않는다(예전 파일을 다시 쓴 글이 글자 하나 다르지 않게).
    ...(library.deskArts && library.deskArts.length > 0 ? { deskArts: library.deskArts.map((piece) => ({ id: piece.id, ...officeDeskArtSaved(piece.pixels) })) } : {}),
  };
}

export type OfficeArtChange =
  | { type: 'avatar' } | { type: 'art'; id: string } | { type: 'removed'; id: string } | { type: 'gas' }
  /** 책상 위의 직접 그린 소품: 점이 바뀌었거나 새로 생겼다 / 지워졌다. */
  | { type: 'deskArt'; id: string } | { type: 'deskArtRemoved'; id: string };

export interface OfficeArtState {
  /** 내 캐릭터의 서 있는 그림 네 장. 고친 적이 없으면 기본 캐릭터다. */
  avatar: OfficeArt;
  /** 내 캐릭터를 한 번이라도 고쳤는지(고친 뒤에만 파일에 담는다). */
  custom: boolean;
  arts: readonly OfficeArtPiece[];
  colors: readonly string[];
  /** 내 방구 색(#rrggbb). 고른 적이 없으면 null(기본 색). */
  gas: string | null;
  /** 책상 위에 올리는 직접 그린 소품. */
  deskArts: readonly OfficeDeskArtPiece[];
  /** 그림의 점이 바뀔 때마다 하나씩 는다(작은 그림 목록을 다시 그릴 때를 안다). */
  rev: number;
}

export interface OfficeArtStoreOptions {
  initial: OfficeArtLibrary;
  /**
   * 그린 것을 저장할 수 있는지(기본은 그렇다). 저장해 둔 파일을 읽지 못한 날에는 false 다 — 그날은 새 그림을 만들지 않는다:
   * 저장되지 않을 그림을 사무실에 놓으면, 배치에는 남고 그림은 없는(또는 나중에 다른 그림이 그 이름을 쓰는) 가구가 된다.
   */
  writable?: boolean;
  /** 그림이 바뀌었다(한 획이 끝날 때마다, 그림을 만들거나 지울 때, 내 색이 늘 때, 방구 색을 고를 때). */
  onCommit?: (library: OfficeArtLibrary) => void;
  /** 만들 수 있는 그림의 수(기본은 OFFICE_MAX_ARTS). 손님 그림(v1.164.0)은 더 적다. */
  maxArts?: number;
}

/** 다른 곳에서 온 그림(파일에 담기는 모양 그대로). 준 칸만 바꾼다. arts 와 deskArts 는 전부다 — 거기 없는 그림은 사라진 것이다. */
export interface OfficeArtReceived {
  /** null 이면 기본 캐릭터다. */
  avatar?: OfficeSavedAvatar | null;
  arts?: readonly OfficeSavedArtPiece[];
  deskArts?: readonly OfficeSavedDeskArt[];
}

/** 받은 점을 쥐고 있던 그림판에 옮겨 적는다(그림판 객체는 그대로다 — 무대와 편집기가 쥐고 있다). 달라진 점이 있었으면 true. */
function repaint(into: OfficePixels, from: OfficePixels): boolean {
  if (into.data.every((value, at) => value === from.data[at])) return false;
  into.data.set(from.data);
  return true;
}

/**
 * 받은 그림들로 바꾼 목록과, 점이 달라지거나 새로 온 id, 사라진 id. 같은 id 의 그림판은 쥐고 있던 것을 그대로 쓴다(크기가 달라졌으면 받은 것으로 바꾼다).
 * 세운 그림의 옆면 · 뒷면 판도 같다(같은 id 면 둘 다 있거나 둘 다 없다 — 종류가 id 에 적혀 있다).
 */
function mergePieces<T extends { id: string; pixels: OfficePixels; side?: OfficePixels; back?: OfficePixels }>(held: readonly T[], received: readonly T[]): { pieces: readonly T[]; changed: string[]; gone: string[] } {
  const before = new Map(held.map((piece) => [piece.id, piece])), changed: string[] = [], seen = new Set<string>();
  const pieces = received.map((piece) => {
    const old = before.get(piece.id);
    seen.add(piece.id);
    if (!old || old.pixels.w !== piece.pixels.w || old.pixels.h !== piece.pixels.h || !old.side !== !piece.side || !old.back !== !piece.back) { changed.push(piece.id); return piece; }
    let moved = repaint(old.pixels, piece.pixels);
    if (old.side && piece.side && repaint(old.side, piece.side)) moved = true;
    if (old.back && piece.back && repaint(old.back, piece.back)) moved = true;
    if (moved) changed.push(piece.id);
    return old;
  });
  const gone = held.filter((piece) => !seen.has(piece.id)).map((piece) => piece.id);
  const same = gone.length === 0 && pieces.length === held.length && pieces.every((piece, at) => piece === held[at]);
  return { pieces: same ? held : pieces, changed, gone };
}

export const OFFICE_ART_LIMIT_NOTE = `그림은 ${OFFICE_MAX_ARTS}개까지 만들 수 있어요.`;
export const OFFICE_ART_LOCKED_NOTE = '지금은 그림을 저장할 수 없어 새 그림을 만들지 않아요.';
export const OFFICE_DESK_ART_LIMIT_NOTE = `내가 만든 소품은 ${OFFICE_MAX_DESK_ARTS}개까지 만들 수 있어요.`;

export class OfficeArtStore {
  private state: OfficeArtState;
  /** 그린 것을 저장할 수 있는지. 아니면 새 그림을 만들지 않는다. */
  readonly writable: boolean;
  /** 만들 수 있는 그림의 수. */
  readonly maxArts: number;
  private readonly onCommit: ((library: OfficeArtLibrary) => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<(change: OfficeArtChange) => void>();

  constructor(options: OfficeArtStoreOptions) {
    this.onCommit = options.onCommit;
    this.writable = options.writable !== false;
    this.maxArts = Math.min(options.maxArts ?? OFFICE_MAX_ARTS, OFFICE_MAX_ARTS);
    const { avatar, arts, colors, gas, deskArts } = options.initial;
    this.state = {
      avatar: avatar ?? officeArtFromPalette(OFFICE_DEFAULT_PALETTE), custom: avatar !== null,
      arts: arts.slice(0, this.maxArts), colors: colors.slice(0, OFFICE_MAX_MY_COLORS), gas: gas ?? null,
      deskArts: (deskArts ?? []).slice(0, OFFICE_MAX_DESK_ARTS), rev: 0,
    };
  }

  readonly getState = (): OfficeArtState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  readonly watch = (listener: (change: OfficeArtChange) => void): (() => void) => {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  };

  /** 지금 가진 것을 파일에 담을 모양으로. 고치지 않은 기본 캐릭터는 담지 않는다. */
  library(): OfficeArtLibrary {
    const { avatar, custom, arts, colors, gas, deskArts } = this.state;
    const library: OfficeArtLibrary = { avatar: custom ? avatar : null, arts: [...arts], colors: [...colors] };
    if (gas) library.gas = gas;
    if (deskArts.length > 0) library.deskArts = [...deskArts];
    return library;
  }

  piece(id: string): OfficeArtPiece | null {
    return this.state.arts.find((item) => item.id === id) ?? null;
  }

  /** 편집기에 넘길 내 캐릭터(네 포즈). */
  avatarDoc(pose = 'D'): OfficePixelDoc {
    return { kind: 'char', layers: this.state.avatar, cur: pose };
  }

  /** 편집기에 넘길 직접 그린 그림. 세워 두기는 앞 · 옆 · 뒤 세 장(OFFICE_ART_FACE_LAYERS), 바닥에 깔기는 한 장. 없는 id 면 null. */
  artDoc(id: string): OfficePixelDoc | null {
    const piece = this.piece(id), { front, side, back } = OFFICE_ART_FACE_LAYERS;
    if (!piece) return null;
    return { kind: 'art', layers: piece.side && piece.back ? { [front]: piece.pixels, [side]: piece.side, [back]: piece.back } : { [front]: piece.pixels }, cur: front };
  }

  /** 편집기가 내 캐릭터의 점을 바꿨다. save 면 한 획이 끝난 것이다. */
  touchAvatar(save: boolean): void {
    this.put({ ...this.state, custom: true, rev: this.state.rev + 1 }, { type: 'avatar' }, save);
  }

  /** 편집기가 직접 그린 그림의 점을 바꿨다. */
  touchArt(id: string, save: boolean): void {
    if (!this.piece(id)) return;
    this.put({ ...this.state, rev: this.state.rev + 1 }, { type: 'art', id }, save);
  }

  /** 빈 그림을 하나 만든다. 한도에 닿았거나, 받을 수 없는 크기거나, 저장할 수 없는 날이면 null. */
  createArt(kind: OfficeArtKind, tw: number, th: number, model?: OfficeParts | OfficeBlocks): OfficeArtPiece | null {
    const { arts } = this.state;
    if (!this.writable || arts.length >= this.maxArts) return null;
    let n = 1;
    for (const item of arts) n = Math.max(n, (officeArtShape(item.id)?.n ?? 0) + 1);
    const id = officeArtId(kind, tw, th, n), shape = id ? officeArtShape(id) : null;
    if (!id || !shape) return null;
    const piece: OfficeArtPiece = { id, kind: shape.kind, tw: shape.tw, th: shape.th, pixels: createOfficePixels(shape.w, shape.h) };
    if (model) {
      if (shape.kind !== 'stand') return null;
      if ('parts' in model) {
        if (!validOfficeParts(model) || model.width !== tw * 100 || model.height !== th * 100) return null;
        Object.assign(piece, partProjections(model));
      } else {
        if (!validOfficeBlocks(model) || model.width * 4 !== shape.w || model.height * 4 !== shape.h) return null;
        Object.assign(piece, blockProjections(model));
      }
    } else if (shape.kind === 'stand') {
      piece.side = createOfficePixels(shape.w, shape.h);
      piece.back = createOfficePixels(shape.w, shape.h);
    }
    this.put({ ...this.state, arts: [...arts, piece], rev: this.state.rev + 1 }, { type: 'art', id }, true);
    return piece;
  }

  /** 그림을 지운다. 놓아 둔 가구는 부르는 쪽이 먼저 지운다. 없는 id 면 false. */
  removeArt(id: string): boolean {
    if (!this.piece(id)) return false;
    this.put({ ...this.state, arts: this.state.arts.filter((item) => item.id !== id), rev: this.state.rev + 1 }, { type: 'removed', id }, true);
    return true;
  }

  // ─── 책상 위의 내가 만든 소품(손으로 그린 64점 · 넣은 그림 128점 · 예전에 그린 16점) ───

  deskArt(id: string): OfficeDeskArtPiece | null {
    return this.state.deskArts.find((item) => item.id === id) ?? null;
  }

  /** 편집기에 넘길 직접 그린 소품. 없는 id 면 null. */
  deskArtDoc(id: string): OfficePixelDoc | null {
    const piece = this.deskArt(id);
    return piece ? { kind: 'art', layers: { A: piece.pixels }, cur: 'A' } : null;
  }

  /** 편집기가 직접 그린 소품의 점을 바꿨다. save 면 한 획이 끝난 것이다. */
  touchDeskArt(id: string, save: boolean): void {
    if (!this.deskArt(id)) return;
    this.put({ ...this.state, rev: this.state.rev + 1 }, { type: 'deskArt', id }, save);
  }

  /** 소품 그림을 하나 만든다: 넣을 그림을 주면 그것, 아니면 빈 64점 판. 한도에 닿았거나 저장할 수 없는 날이면 null. 번호는 지금 있는 것 가운데 가장 큰 번호의 다음이다. */
  createDeskArt(pixels: OfficePixels = createOfficePixels(OFFICE_DESK_FINE_DRAW, OFFICE_DESK_FINE_DRAW)): OfficeDeskArtPiece | null {
    const { deskArts } = this.state;
    if (!this.writable || deskArts.length >= OFFICE_MAX_DESK_ARTS) return null;
    let n = 1;
    for (const item of deskArts) n = Math.max(n, (officeDeskArtNumber(item.id) ?? 0) + 1);
    const id = officeDeskArtId(n);
    if (!id) return null;
    const piece: OfficeDeskArtPiece = { id, pixels };
    this.put({ ...this.state, deskArts: [...deskArts, piece], rev: this.state.rev + 1 }, { type: 'deskArt', id }, true);
    return piece;
  }

  /** 소품의 그림판을 통째로 바꾼다(다른 그림 넣기 · 16점을 64점으로). 이름도 책상에 올려 둔 것도 그대로다. 없는 id 거나 저장할 수 없는 날이면 false. */
  replaceDeskArt(id: string, pixels: OfficePixels): boolean {
    if (!this.writable || !this.deskArt(id)) return false;
    this.put({ ...this.state, deskArts: this.state.deskArts.map((item) => (item.id === id ? { id, pixels } : item)), rev: this.state.rev + 1 }, { type: 'deskArt', id }, true);
    return true;
  }

  /** 소품 그림을 지운다. 책상에 올려 둔 것은 부르는 쪽이 먼저 치운다(OfficeDeskStore.dropKind). 없는 id 면 false. */
  removeDeskArt(id: string): boolean {
    if (!this.deskArt(id)) return false;
    this.put({ ...this.state, deskArts: this.state.deskArts.filter((item) => item.id !== id), rev: this.state.rev + 1 }, { type: 'deskArtRemoved', id }, true);
    return true;
  }

  /** 기본 색에 없는 색으로 그렸다: '내 색'의 맨 앞에 둔다. 이미 있으면 그대로다. */
  noteColor(hex: string): void {
    if (!/^#[0-9a-f]{6}$/.test(hex) || this.state.colors.includes(hex)) return;
    this.state = { ...this.state, colors: [hex, ...this.state.colors].slice(0, OFFICE_MAX_MY_COLORS) };
    for (const listener of [...this.listeners]) listener();
    this.onCommit?.(this.library());
  }

  /**
   * 꾸미기에서 '직접 고르기'로 고른 색(가구 · 벽 · 바닥 · 무늬의 둘째 색): '내 색'의 맨 앞으로 옮긴다 — 가장 최근에 고른 것이 앞이다.
   * 이미 맨 앞이면 아무 일도 없다(저장도 하지 않는다). 도트 편집기의 내 색과 한 벌이라, 여기서 고른 색을 그림에도 쓸 수 있다.
   */
  rememberColor(hex: string): void {
    if (!/^#[0-9a-f]{6}$/.test(hex) || this.state.colors[0] === hex) return;
    this.state = { ...this.state, colors: [hex, ...this.state.colors.filter((item) => item !== hex)].slice(0, OFFICE_MAX_MY_COLORS) };
    for (const listener of [...this.listeners]) listener();
    this.onCommit?.(this.library());
  }

  /** 내 방구 색을 고른다(#rrggbb). 그림 파일에 함께 저장된다 — 저장할 수 없는 날에는 이번에만 쓴다. */
  setGasColor(hex: string): boolean {
    if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
    if (this.state.gas !== hex) this.put({ ...this.state, gas: hex }, { type: 'gas' }, true);
    return true;
  }

  // ─── 받기(같이 있기) ───

  /**
   * 다른 곳에서 저장한 그림으로 바꾼다. 듣는 쪽(subscribe · watch)에는 **정말 달라진 것만** 종류별로 알리고 onCommit 은 부르지 않는다
   * (받은 것을 파일에 적는 일은 부르는 쪽이 한다). 이 뒤의 library() 에는 받은 것이 들어 있다. 내 색과 방구 색은 건드리지 않는다.
   */
  receive(received: OfficeArtReceived): void {
    const given = officeArtLibraryFromSaved({
      version: OFFICE_SAVED_ART.version, avatar: received.avatar ?? null, arts: [...(received.arts ?? [])], colors: [], deskArts: [...(received.deskArts ?? [])],
    });
    const changes: OfficeArtChange[] = [], next: OfficeArtState = { ...this.state };
    if (received.avatar !== undefined) {
      const from = given.avatar ?? officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
      let moved = false;
      for (const pose of OFFICE_AVATAR_POSES) if (repaint(next.avatar[pose], from[pose])) moved = true;
      next.custom = given.avatar !== null;
      if (moved || next.custom !== this.state.custom) changes.push({ type: 'avatar' });
    }
    if (received.arts) {
      const { pieces, changed, gone } = mergePieces(this.state.arts, given.arts.slice(0, OFFICE_MAX_ARTS));
      next.arts = pieces;
      for (const id of changed) changes.push({ type: 'art', id });
      for (const id of gone) changes.push({ type: 'removed', id });
    }
    if (received.deskArts) {
      const { pieces, changed, gone } = mergePieces(this.state.deskArts, (given.deskArts ?? []).slice(0, OFFICE_MAX_DESK_ARTS));
      next.deskArts = pieces;
      for (const id of changed) changes.push({ type: 'deskArt', id });
      for (const id of gone) changes.push({ type: 'deskArtRemoved', id });
    }
    if (changes.length === 0 && next.arts === this.state.arts && next.deskArts === this.state.deskArts) return;
    this.state = { ...next, rev: this.state.rev + 1 };
    for (const listener of [...this.listeners]) listener();
    for (const change of changes) for (const watcher of [...this.watchers]) watcher(change);
  }

  private put(state: OfficeArtState, change: OfficeArtChange, save: boolean): void {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
    for (const watcher of [...this.watchers]) watcher(change);
    if (save) this.onCommit?.(this.library());
  }
}
