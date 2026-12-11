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
 */
import {
  OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_MAX_ARTS, OFFICE_MAX_MY_COLORS, OFFICE_SAVED_ART, officeArtId, officeArtShape,
  officeBase64ToBytes, officeBytesToBase64,
} from '../../../shared/officeArt.ts';
import type { OfficeArtKind, OfficeSavedArt, OfficeSavedAvatar } from '../../../shared/officeArt.ts';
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
  pixels: OfficePixels;
}

/** 파일 한 개에 담기는 것을 그릴 수 있는 모양으로 푼 것. avatar 가 null 이면 한 번도 고치지 않은 기본 캐릭터다. */
export interface OfficeArtLibrary {
  avatar: OfficeArt | null;
  arts: OfficeArtPiece[];
  colors: string[];
  /** 내 방구 색(#rrggbb). 고른 적이 없으면 없다(기본 색). */
  gas?: string;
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
    const shape = officeArtShape(item.id), data = shape ? officeBase64ToBytes(item.data, shape.w * shape.h * 4) : null;
    if (shape && data) arts.push({ id: item.id, kind: shape.kind, tw: shape.tw, th: shape.th, pixels: { w: shape.w, h: shape.h, data } });
  }
  return saved.gas ? { avatar, arts, colors: [...saved.colors], gas: saved.gas } : { avatar, arts, colors: [...saved.colors] };
}

export function officeArtLibraryToSaved(library: OfficeArtLibrary): OfficeSavedArt {
  let avatar: OfficeSavedAvatar | null = null;
  if (library.avatar) {
    avatar = {} as OfficeSavedAvatar;
    for (const pose of OFFICE_AVATAR_POSES) avatar[pose] = officeBytesToBase64(library.avatar[pose].data);
  }
  return {
    version: OFFICE_SAVED_ART.version, avatar,
    arts: library.arts.map((piece) => ({ id: piece.id, data: officeBytesToBase64(piece.pixels.data) })),
    colors: [...library.colors],
    ...(library.gas ? { gas: library.gas } : {}),
  };
}

export type OfficeArtChange = { type: 'avatar' } | { type: 'art'; id: string } | { type: 'removed'; id: string } | { type: 'gas' };

export interface OfficeArtState {
  /** 내 캐릭터의 서 있는 그림 네 장. 고친 적이 없으면 기본 캐릭터다. */
  avatar: OfficeArt;
  /** 내 캐릭터를 한 번이라도 고쳤는지(고친 뒤에만 파일에 담는다). */
  custom: boolean;
  arts: readonly OfficeArtPiece[];
  colors: readonly string[];
  /** 내 방구 색(#rrggbb). 고른 적이 없으면 null(기본 색). */
  gas: string | null;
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
}

export const OFFICE_ART_LIMIT_NOTE = `그림은 ${OFFICE_MAX_ARTS}개까지 만들 수 있어요.`;
export const OFFICE_ART_LOCKED_NOTE = '지금은 그림을 저장할 수 없어 새 그림을 만들지 않아요.';

export class OfficeArtStore {
  private state: OfficeArtState;
  /** 그린 것을 저장할 수 있는지. 아니면 새 그림을 만들지 않는다. */
  readonly writable: boolean;
  private readonly onCommit: ((library: OfficeArtLibrary) => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<(change: OfficeArtChange) => void>();

  constructor(options: OfficeArtStoreOptions) {
    this.onCommit = options.onCommit;
    this.writable = options.writable !== false;
    const { avatar, arts, colors, gas } = options.initial;
    this.state = {
      avatar: avatar ?? officeArtFromPalette(OFFICE_DEFAULT_PALETTE), custom: avatar !== null,
      arts: arts.slice(0, OFFICE_MAX_ARTS), colors: colors.slice(0, OFFICE_MAX_MY_COLORS), gas: gas ?? null, rev: 0,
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
    const { avatar, custom, arts, colors, gas } = this.state;
    return gas ? { avatar: custom ? avatar : null, arts: [...arts], colors: [...colors], gas } : { avatar: custom ? avatar : null, arts: [...arts], colors: [...colors] };
  }

  piece(id: string): OfficeArtPiece | null {
    return this.state.arts.find((item) => item.id === id) ?? null;
  }

  /** 편집기에 넘길 내 캐릭터(네 포즈). */
  avatarDoc(pose = 'D'): OfficePixelDoc {
    return { kind: 'char', layers: this.state.avatar, cur: pose };
  }

  /** 편집기에 넘길 직접 그린 그림. 없는 id 면 null. */
  artDoc(id: string): OfficePixelDoc | null {
    const piece = this.piece(id);
    return piece ? { kind: 'art', layers: { A: piece.pixels }, cur: 'A' } : null;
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
  createArt(kind: OfficeArtKind, tw: number, th: number): OfficeArtPiece | null {
    const { arts } = this.state;
    if (!this.writable || arts.length >= OFFICE_MAX_ARTS) return null;
    let n = 1;
    for (const item of arts) n = Math.max(n, (officeArtShape(item.id)?.n ?? 0) + 1);
    const id = officeArtId(kind, tw, th, n), shape = id ? officeArtShape(id) : null;
    if (!id || !shape) return null;
    const piece: OfficeArtPiece = { id, kind: shape.kind, tw: shape.tw, th: shape.th, pixels: createOfficePixels(shape.w, shape.h) };
    this.put({ ...this.state, arts: [...arts, piece], rev: this.state.rev + 1 }, { type: 'art', id }, true);
    return piece;
  }

  /** 그림을 지운다. 놓아 둔 가구는 부르는 쪽이 먼저 지운다. 없는 id 면 false. */
  removeArt(id: string): boolean {
    if (!this.piece(id)) return false;
    this.put({ ...this.state, arts: this.state.arts.filter((item) => item.id !== id), rev: this.state.rev + 1 }, { type: 'removed', id }, true);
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

  private put(state: OfficeArtState, change: OfficeArtChange, save: boolean): void {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
    for (const watcher of [...this.watchers]) watcher(change);
    if (save) this.onCommit?.(this.library());
  }
}
