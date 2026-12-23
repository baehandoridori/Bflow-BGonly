/**
 * 캐릭터 동작의 편집과 재생. 프레임 번호는 0부터 세며, 그림은 수정하지 않고 교체한다.
 *
 * 칸 줄(슬롯)의 차례는 domain/officeActs.ts 의 OFFICE_CLIPS 다(서 있기 · 동작 1~4 · 앉아 있기의 세 토막 · 앉아서 동작 1~4 · 걷기 등 나머지 행동).
 * 키 그림은 모두 넓은 그림(64×64 — domain/officeWide.ts)으로 든다. base 로 받는 캐릭터 그림은 32×48 그대로이고, 여기서 가운데 아래에 놓아 쓴다.
 * 되돌리기는 칸 줄마다 따로 50단계다: 통째를 참조로 기억한다(키 그림은 고치지 않고 갈아 끼우므로 복사하지 않는다).
 * 칸 · 방향을 옮겨도 기록은 남고, 켜고 끄기(체크 칸)는 기록하지 않는다.
 * 숨쉬기(automatic)는 지금 캐릭터 그림을 따라간다 — 캐릭터 그림은 한 획마다 같은 객체가 제자리에서 고쳐지므로 객체가 아니라 점으로 비교한다.
 * 옷을 갈아입으면 예시 그대로인 동작도 새 옷으로 다시 만든다(officeRestyled — 부르는 쪽은 domain/officeActsBook.ts).
 *
 * 표정 줄(face) · 쓰는 것 줄(gear)은 모든 방향에 한 줄이고 키는 그림이 아니라 글자다(무엇이 되는지는 domain/officeLook.ts). 줄만 있고 몸을 그리지
 * 않은 행동도 돈다(made) — 몸은 원래 그림 그대로다. 머리의 자리를 손으로 맞춘 것(head)은 키 그림에 붙어 있어 옮기고 복사해도 따라간다.
 *
 * 저장은 여기서 하지 않는다: 바뀔 때마다 keeper(domain/officeActsBook.ts — 옷마다의 문서)에 알린다.
 * encode/decodeOfficeAnimation 은 옛 앱의 모양(앞의 다섯 · 32×48)이다 — 옛 저장본을 옮겨 올 때와 옛 앱에게 보낼 때만 쓴다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { createOfficePixels, mirrorOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_CLIP, OFFICE_CLIPS, OFFICE_OLD_CLIPS, officeClipsOf, officeMainClip } from './officeActs.ts';
import type { OfficeSample } from './officeActs.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeDefaultArt } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { packOfficeAnimationPixels, unpackOfficeAnimationPixels } from './officeAnimationCodec.ts';
import { OFFICE_WIDE, isOfficeBody, isOfficeWide, officeNarrow, officeRise, officeSpills, officeTrimsTo, officeWideArt, officeWiden } from './officeWide.ts';

export const OFFICE_ANIMATION_FPS = 12;
export const OFFICE_ANIMATION_MAX = 48;
/** 옛 앱의 동작이 이 PC 의 저장소에 있던 열쇠(옮겨 올 때 한 번 읽는다 — 지우지도 고치지도 않는다). */
export const OFFICE_ANIMATION_STORAGE = 'bflow:office-animation:1';
export const officeAnimationKey = (account: string) => OFFICE_ANIMATION_STORAGE + ':' + account;
export type OfficeAnimationKind = 'hold' | 'key' | 'blank';
/** 복사하지 않은 상태와 투명 키(null)를 구별한다. 고정된 픽셀은 도트 편집기의 클립보드와 공유하지 않는다. */
export interface OfficeAnimationClip {
  /** 고른 칸의 수. 붙인 자리에서 이만큼이 복사한 것으로 바뀐다. */
  span: number;
  /** at: 고른 첫 칸에서 몇 칸 뒤인가. 첫 칸은 늘 들어 있다(키가 아니었으면 그 칸에 보이던 그림). */
  keys: { at: number; pixels: OfficeKeyPixels | null }[];
}
/** 손으로 맞춘 머리의 자리: 서 있는 그림의 머리에서 옮겨 간 점의 수. */
export interface OfficeHeadPlace { x: number; y: number }
/** 키 그림. head: 표정 · 모자를 놓을 자리를 손으로 맞춘 것 — null 이면 이 그림에는 감춘다. 없으면 그림에서 찾는다(domain/officeHead.ts). */
export interface OfficeKeyPixels extends OfficePixels { head?: OfficeHeadPlace | null }
/** 없는 번호는 직전 그림을 유지하고 null은 투명한 키다. */
export type OfficeAnimationTrack = Record<number, OfficeKeyPixels | null>;
/** 표정 줄 · 쓰는 것 줄: 칸 → 글자. 없는 번호는 앞의 것 그대로, 첫 키 앞은 지금 상태 그대로다. */
export type OfficeAnimationRow = Record<number, string>;
export type OfficeRowKind = 'face' | 'gear';
export const OFFICE_ROWS: readonly OfficeRowKind[] = ['face', 'gear'];
export interface OfficeAnimationSlot {
  enabled: boolean;
  length: number;
  tracks: Record<OfficeFacing, OfficeAnimationTrack>;
  /** 처음 열 때의 숨쉬기는 현재 옷과 머리색을 따라간다. 편집하면 일반 키로 바뀐다. */
  automatic?: boolean;
  /** 표정 줄(표정의 id · '' 기본 · '*' 지금대로)과 쓰는 것 줄('*' 지금대로 · '+id' 쓰기 · '-id' 벗기). 비면 칸 자체가 없다. */
  face?: OfficeAnimationRow;
  gear?: OfficeAnimationRow;
}
/** 이 줄에 길이 안의 키가 있나. */
export const officeHasRow = (slot: OfficeAnimationSlot, row?: OfficeRowKind): boolean => (row ? [row] : OFFICE_ROWS).some((one) => { for (const at in slot[one]) if (Number(at) < slot.length) return true; return false; });
export interface OfficeAnimationState { slots: OfficeAnimationSlot[]; error: string }
/** 되돌리기로 돌아간 곳(그 방향 · 칸). 슬롯 통째가 바뀐 일(예시 · 비우기 · 길이 · 옷 따라가기)이면 null. */
export interface OfficeAnimationPlace { dir: OfficeFacing; frame: number }
export const OFFICE_ANIMATION_UNDO_LIMIT = 50;
interface AnimationStep { slot: OfficeAnimationSlot; at: OfficeAnimationPlace | null }
const EMPTY = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE);
const copy = (p: OfficeKeyPixels): OfficeKeyPixels => placed({ w: p.w, h: p.h, data: p.data.slice() }, p.head);
/** 맞춘 자리를 붙인 그림(맞춘 것이 없으면 그대로). */
const placed = (p: OfficePixels, head: OfficeHeadPlace | null | undefined): OfficeKeyPixels => (head === undefined ? p : { ...p, head });
const sameHead = (a: OfficeKeyPixels, b: OfficeKeyPixels) => a.head === b.head || (!!a.head && !!b.head && a.head.x === b.head.x && a.head.y === b.head.y);
const sameData = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
/** 그림 넷의 지금 점(같은 객체를 제자리에서 고쳐도 알아본다). */
const stampOf = (art: OfficeArt) => OFFICE_FACINGS.map((dir) => art[dir].data.slice());
const sameStamp = (art: OfficeArt, stamp: readonly ArrayLike<number>[]) => OFFICE_FACINGS.every((dir, i) => sameData(art[dir].data, stamp[i]));
/** 키의 자리와 그림이 모두 같은 트랙인가(그림은 점으로 비교한다). */
const sameTrack = (a: OfficeAnimationTrack, b: OfficeAnimationTrack) => {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => {
    const x = a[Number(key)], y = b[Number(key)];
    if (x === undefined || y === undefined) return false;
    return x === null || y === null ? x === y : sameHead(x, y) && sameData(x.data, y.data);
  });
};
/**
 * 제자리에서 고치지 않는 그림: 재생기가 캐릭터 그림이 바뀔 때마다 새로 떠 두는 사본(render/BaeMotion.ts). 이런 그림이면 숨쉬기를 다시
 * 만들지 볼 때 같은 객체인지만 본다(한 장마다 네 방향의 점을 모두 견주지 않게). 그림판이 그리는 내 캐릭터 그대로는 넣지 않는다 — 한 획마다
 * 같은 객체가 제자리에서 고쳐진다.
 */
const fixedArts = new WeakSet<OfficeArt>();
/** 이 그림을 '제자리에서 고치지 않는 그림'으로 적고 그대로 돌려준다. */
export function officeAnimationFixedArt(art: OfficeArt): OfficeArt {
  fixedArts.add(art);
  return art;
}

/** 동작 탭의 그림판 위에 놓이는 것(패널 머리 · 탭 · 켜기 · 예시 · 방향 · 시간 줄 · 알림 줄 · 도구 · 굵기)과 그림판 테두리의 높이(화면 점, 어림). */
export const OFFICE_ANIMATION_BOARD_ABOVE = 600;
/** 크게 볼 때는 시간 줄부터 센다: 패널 머리 · 행동 고르기는 내려서 지나가고, 시간 줄과 큰 그림판이 함께 보인다. */
export const OFFICE_ANIMATION_BOARD_ABOVE_ROOMY = 400;
/** 동작 탭 그림판의 가장 작은 크기: 64×64 그림의 점 하나가 4점. */
export const OFFICE_ANIMATION_BOARD_MIN = { w: 256, h: 256 } as const;
/**
 * 동작 탭의 그림판 크기(정사각형 — 64×64 그림): 패널 안에서 그림판이 쓸 수 있는 가로(room — 크게 보면 커진다)를 따르되, 사무실 화면이 낮으면(viewHeight)
 * 그림판 위의 시간 줄 · 단추들을 뺀 높이까지 줄인다 — 창이 낮아도 패널을 내리지 않고 시간 줄과 그림판을 함께 본다. 가장 작아도 256(그보다 낮은
 * 창에서는 패널을 내려 본다). 세로를 아직 모르면(0 · 틀린 값) 가로만 본다. 창의 높이(innerHeight)가 아니라 사무실 화면의 높이를 본다.
 */
export function officeAnimationBoard(room: number, viewHeight: number, roomy = false): { w: number; h: number } {
  const full = Math.max(OFFICE_ANIMATION_BOARD_MIN.w, Number.isFinite(room) ? Math.floor(room) : 0);
  if (!Number.isFinite(viewHeight) || viewHeight <= 0) return { w: full, h: full };
  const side = Math.max(OFFICE_ANIMATION_BOARD_MIN.w, Math.min(full, Math.floor(viewHeight) - (roomy ? OFFICE_ANIMATION_BOARD_ABOVE_ROOMY : OFFICE_ANIMATION_BOARD_ABOVE)));
  return { w: side, h: side };
}

const freshHistory = () => OFFICE_CLIPS.map((): AnimationStep[] => []);
/** 받을 수 있는 그림: 넓은 그림, 또는 몸만 그린 32×48(가운데 아래에 놓는다). */
const fits = (pixels: OfficePixels) => isOfficeWide(pixels) || isOfficeBody(pixels);
const held = (pixels: OfficeKeyPixels): OfficeKeyPixels => (isOfficeWide(pixels) ? copy(pixels) : officeWiden(pixels));
const frameOK = (i: number) => Number.isInteger(i) && i >= 0 && i < OFFICE_ANIMATION_MAX;
const duration = (n: number) => Math.min(OFFICE_ANIMATION_MAX, Math.max(1, Math.round(n)));
const freshTracks = () => ({ D: {}, U: {}, L: {}, R: {} }) as OfficeAnimationSlot['tracks'];
/** 아무것도 그리지 않은 처음의 칸 줄들: 모두 꺼져 있고, 서 있기는 지금 캐릭터를 따라가는 숨쉬기다. */
export const officeFreshSlots = (): OfficeAnimationSlot[] => OFFICE_CLIPS.map(({ length }, i): OfficeAnimationSlot => ({
  enabled: false, length, tracks: freshTracks(), automatic: i === 0,
}));

/** 이 프레임을 덮는 키 번호. -1이면 원래 캐릭터를 쓴다. */
export function officeAnimationExposure(track: OfficeAnimationTrack | OfficeAnimationRow, frame: number): number {
  for (let i = Math.min(OFFICE_ANIMATION_MAX - 1, Math.floor(frame)); i >= 0; i--) if (track[i] !== undefined) return i;
  return -1;
}

const breathKeys = [0, 4, 8, 14, 18, 22];
/** 걷기 예시의 키와 그 다리(0 서 있음 · 1 · 2). 여섯 칸 = 0.5초로, 그리지 않았을 때의 걸음과 같은 빠르기다. */
const walkKeys = [0, 1, 3, 4], walkLegs = [0, 1, 0, 2] as const;
/** 예시: 32×48 캐릭터 그림에서 만들어 넓은 그림에 놓는다(옛 앱이 만들던 것과 점까지 같다). */
function motion(slot: OfficeSample, base: OfficeArt): Pick<OfficeAnimationSlot, 'length' | 'tracks'> {
  const tracks = freshTracks();
  const spin: OfficeFacing[] = ['D', 'L', 'U', 'R'];
  const keys = slot === 0 ? breathKeys : slot === 5 ? walkKeys : slot === 4 ? [0, 2, 4, 6, 8, 10] : Array.from({ length: 12 }, (_, t) => t);
  for (const dir of OFFICE_FACINGS) {
    const src = base[dir];
    let top = 0;
    while (top < src.h && !src.data.subarray(top * src.w * 4, (top + 1) * src.w * 4).some((v, i) => i % 4 === 3 && v > 0)) top++;
    for (const [index, frame] of keys.entries()) {
      if (slot === 5) { tracks[dir][frame] = officeWiden(deriveOfficeWalkFrame(src, dir, walkLegs[index])); continue; }
      if (slot === 4) {
        const turn = [0, 1, 2, 3, 0, 0][index];
        tracks[dir][frame] = officeWiden(base[spin[(spin.indexOf(dir) + turn) % 4]]);
        continue;
      }
      const lift = slot === 1 ? Math.min(top, [0, 0, 1, 3, 5, 6, 6, 5, 3, 1, 0, 0][index]) : 0;
      const drop = slot === 0 ? [0, 1, 2, 1, 0, 0][index]
        : slot === 1 ? [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0][index]
        : slot === 3 ? [0, 1, 3, 6, 8, 8, 8, 7, 5, 2, 0, 0][index] : 0;
      const sway = slot === 2 ? [0, 2, 3, 4, 3, 2, 0, -2, -3, -4, -3, -2][index]
        : slot === 3 ? (dir === 'R' ? 1 : dir === 'L' ? -1 : 0) * drop / 2 : 0;
      const out = createOfficePixels(src.w, src.h);
      // 발은 바닥에 두고 몸통부터 위로 움직인다. 양 끝을 반올림해 점의 경계를 유지한다.
      for (let y = 0; y < src.h; y++) {
        const upper = Math.max(0, Math.min(1, (38 - y) / 16));
        const sy = y + lift - Math.round(drop * upper);
        if (sy < 0 || sy >= src.h) continue;
        const dx = Math.round(sway * Math.max(0, Math.min(1, (43 - y) / 26)));
        const from = sy * src.w + Math.max(0, -dx), to = y * src.w + Math.max(0, dx);
        out.data.set(src.data.subarray(from * 4, (from + src.w - Math.abs(dx)) * 4), to * 4);
      }
      tracks[dir][frame] = officeWiden(out);
    }
  }
  return { length: slot === 0 ? 24 : slot === 5 ? 6 : 12, tracks };
}

/** 이 칸 줄에서 손으로 그린 방향들: 예시 그대로가 아닌 키가 있는 방향. 예시의 첫 칸은 늘 그때의 서 있는 그림이라 그것으로 예시를 다시 만들어 견준다. */
function handDirs(index: number, slot: OfficeAnimationSlot): OfficeFacing[] {
  if (slot.automatic) return [];
  const dirs = OFFICE_FACINGS.filter((dir) => Object.keys(slot.tracks[dir]).length > 0), { sample } = OFFICE_CLIPS[index];
  if (!dirs.length || sample === null) return dirs;
  const then = sampleArt(slot);
  if (!then) return dirs;
  const was = motion(sample, then).tracks;
  return dirs.filter((dir) => !slot.tracks[dir][0] || !sameTrack(slot.tracks[dir], was[dir]));
}
/** 첫 칸들로 되살린 그때의 서 있는 그림(첫 칸이 없는 방향은 빈 그림). 첫 칸이 몸 밖까지 그려져 있으면 예시가 아니다 — null. */
function sampleArt(slot: OfficeAnimationSlot): OfficeArt | null {
  const then = {} as OfficeArt;
  for (const dir of OFFICE_FACINGS) {
    const first = slot.tracks[dir][0] ?? EMPTY;
    if (officeSpills(first)) return null;
    then[dir] = officeNarrow(first);
  }
  return then;
}
/** 직접 그린 것(표정 줄 · 쓰는 것 줄도)이 있는 칸 줄의 번호들(손대지 않은 예시 · 저절로 만드는 숨쉬기는 세지 않는다). */
export const officeHandDrawn = (slots: readonly OfficeAnimationSlot[]): number[] => slots.flatMap((slot, index) => (handDirs(index, slot).length || OFFICE_ROWS.some((row) => slot[row]) ? [index] : []));

// 한 그림을 여러 방향·프레임·슬롯에서 써도 한 번만 적는다. 일반 칸에는 그림을 저장하지 않는다.
/** 옛 앱의 모양으로: 앞의 다섯 칸 줄만, 그림은 몸의 자리(32×48)만 잘라서. */
export function encodeOfficeAnimation(all: readonly OfficeAnimationSlot[]): string {
  const slots = all.slice(0, OFFICE_OLD_CLIPS);
  const images = new Map<string, number>();
  const clips = slots.map(slot => ({
    enabled: slot.enabled, length: slot.length, automatic: !!slot.automatic,
    tracks: OFFICE_FACINGS.map(dir => Object.entries(slot.tracks[dir]).map(([key, pixels]) => {
      if (!pixels) return [Number(key), -1];
      const data = packOfficeAnimationPixels(officeNarrow(pixels));
      if (!images.has(data)) images.set(data, images.size);
      return [Number(key), images.get(data)];
    })),
  }));
  return JSON.stringify({ version: 1, clips, images: [...images.keys()] });
}

/** 옛 앱의 모양을 읽는다(그림은 넓은 그림의 가운데 아래에 놓고, 옛 앱이 모르는 칸 줄은 빈 채로 둔다). */
export function decodeOfficeAnimation(raw: string): OfficeAnimationSlot[] {
  const bad = () => new Error('애니메이션 파일의 형식이 맞지 않아요.');
  if (raw.length > 9_000_000) throw bad();
  const data = JSON.parse(raw);
  if (!data || data.version !== 1 || !Array.isArray(data.clips) || data.clips.length !== OFFICE_OLD_CLIPS
    || !Array.isArray(data.images) || data.images.length > OFFICE_ANIMATION_MAX * OFFICE_FACINGS.length * OFFICE_OLD_CLIPS) throw bad();
  const pictures: OfficePixels[] = data.images.map((image: unknown) => officeWiden(unpackOfficeAnimationPixels(image)));
  const slots = officeFreshSlots();
  for (const [index, slot] of slots.slice(0, OFFICE_OLD_CLIPS).entries()) {
    const clip = data.clips[index];
    if (!clip || typeof clip.enabled !== 'boolean' || !frameOK(clip.length - 1) || typeof clip.length !== 'number'
      || typeof clip.automatic !== 'boolean' || (clip.automatic && index !== 0)
      || !Array.isArray(clip.tracks) || clip.tracks.length !== OFFICE_FACINGS.length) throw bad();
    slot.enabled = clip.enabled; slot.length = clip.length; slot.automatic = clip.automatic;
    for (const [lane, dir] of OFFICE_FACINGS.entries()) {
      const keys = clip.tracks[lane];
      if (!Array.isArray(keys) || keys.length > OFFICE_ANIMATION_MAX || (clip.automatic && keys.length)) throw bad();
      for (const entry of keys) {
        if (!Array.isArray(entry) || entry.length !== 2) throw bad();
        const [frame, reference] = entry;
        if (!frameOK(frame) || slot.tracks[dir][frame] !== undefined || !Number.isInteger(reference)
          || reference < -1 || reference >= pictures.length) throw bad();
        slot.tracks[dir][frame] = reference === -1 ? null : pictures[reference];
      }
    }
  }
  return slots;
}

/** 바뀐 동작을 적는 쪽(domain/officeActsBook.ts). edited: 바뀌었다(적는 때는 그쪽이 정한다). flush: 지금 적는다 — 적지 못했으면 false. */
export interface OfficeAnimationKeeper { edited(): void; flush(): boolean }
/** 지금 캐릭터 그림을 넓은 판에 놓은 것과, 그 그림을 따라가는 숨쉬기(물어볼 때 만든다). */
interface WideBase { base: OfficeArt; stamp: Uint8ClampedArray[]; art: OfficeArt; breathing: OfficeAnimationSlot['tracks'] | null }

export class OfficeAnimationStore {
  private state: OfficeAnimationState = { slots: officeFreshSlots(), error: '' };
  private listeners = new Set<() => void>();
  private base: OfficeArt = officeDefaultArt();
  private widened: WideBase | null = null;
  private shown: { slot: OfficeAnimationSlot; base: OfficeArt; frame: number; tracks: OfficeAnimationSlot['tracks']; art: OfficeArt } | null = null;
  private past = freshHistory();
  private future = freshHistory();
  /** 마지막 기록이 길이 바꾸기였던 슬롯: 길이 막대를 끄는 동안의 여러 값을 한 번으로 되돌린다. */
  private lengthRun = -1;
  /** 키보드로 이어서 옮기는 중인 키들(moveKeys 의 run). after 가 지금 동작이 아니면 끝난 것이다. */
  private moveRun: { before: OfficeAnimationSlot; after: OfficeAnimationSlot; dir: OfficeFacing; keys: number[]; by: number } | null = null;
  /** 바뀐 동작을 적는 쪽. 없으면(읽기 전용 재생 · 시험) 어디에도 적지 않는다. */
  keeper: OfficeAnimationKeeper | null = null;

  constructor(slots?: OfficeAnimationSlot[]) { if (slots) this.state = { slots, error: '' }; }
  /** 옛 앱이 보낸 동료의 동작: 읽기 전용 재생에만 쓰고 내 것이나 저장에는 닿지 않는다. */
  static playback(raw: string): OfficeAnimationStore { return new OfficeAnimationStore(decodeOfficeAnimation(raw)); }
  /** 다른 문서로 바꾼다(옷을 갈아입었다 · 다른 PC 의 것을 받았다 · 계정이 바뀌었다). 앞 문서의 되돌리기 기록은 비운다. 적지 않는다. */
  load(slots: OfficeAnimationSlot[], error = '') {
    this.shown = null;
    this.forget();
    this.state = { slots, error };
    this.emit();
  }
  /** 적지 못했다는 알림을 보이거나('' 이면) 지운다. */
  setError(error: string) {
    if (error === this.state.error) return;
    this.state = { ...this.state, error };
    this.emit();
  }
  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  readonly getState = (): OfficeAnimationState => this.state;
  private emit() { for (const fn of this.listeners) fn(); }
  /** at 을 주면 되돌리기 기록에 남긴다(undefined 면 남기지 않는다 — 켜고 끄기, 되돌리기 자신). */
  private replace(index: number, slot: OfficeAnimationSlot, at?: OfficeAnimationPlace | null) {
    const before = this.state.slots[index];
    if (!before) return;
    if (at !== undefined) this.record(index, before, at);
    const slots = this.state.slots.slice();
    slots[index] = slot;
    this.state = { ...this.state, slots };
    this.emit();
    this.keeper?.edited();
  }
  private record(index: number, before: OfficeAnimationSlot, at: OfficeAnimationPlace | null) {
    const past = this.past[index];
    if (!past) return;
    past.push({ slot: before, at });
    if (past.length > OFFICE_ANIMATION_UNDO_LIMIT) past.shift();
    this.future[index] = [];
    this.lengthRun = -1;
  }
  private forget() { this.past = freshHistory(); this.future = freshHistory(); this.lengthRun = -1; this.moveRun = null; }
  canUndo(index: number): boolean { return (this.past[index]?.length ?? 0) > 0; }
  canRedo(index: number): boolean { return (this.future[index]?.length ?? 0) > 0; }
  /** 이 동작의 마지막 바꿈을 되돌린다. 되돌린 것이 없으면 null, 있으면 그 바꿈이 있던 곳(슬롯 통째였으면 at: null). */
  undo(index: number): { at: OfficeAnimationPlace | null } | null { return this.travel(index, this.past, this.future); }
  redo(index: number): { at: OfficeAnimationPlace | null } | null { return this.travel(index, this.future, this.past); }
  private travel(index: number, from: AnimationStep[][], to: AnimationStep[][]) {
    const step = from[index]?.pop(), now = this.state.slots[index];
    if (!step || !now) return null;
    to[index].push({ slot: now, at: step.at });
    if (to[index].length > OFFICE_ANIMATION_UNDO_LIMIT) to[index].shift();
    this.lengthRun = -1;
    // 켜고 끄기는 기록하지 않으므로 지금 값을 둔다(되돌리기로 동작이 꺼지거나 켜지지 않는다).
    this.replace(index, { ...step.slot, enabled: now.enabled });
    return { at: step.at };
  }
  /** 캐릭터 그림을 넓은 판에 놓은 것. 재생기의 사본(officeAnimationFixedArt)을 같은 것으로 다시 물으면 점을 보지 않는다. 그 밖에는 점으로 본다(그림판의 그림은 제자리에서 고쳐진다). */
  private wide(base: OfficeArt): WideBase {
    this.base = base;
    const held = this.widened;
    if (held && held.base === base && fixedArts.has(base)) return held;
    if (held && sameStamp(base, held.stamp)) {
      if (held.base !== base) { held.base = base; for (const dir of OFFICE_FACINGS) officeTrimsTo(held.art[dir], base[dir]); }
      return held;
    }
    const art = officeWideArt(base);
    for (const dir of OFFICE_FACINGS) officeTrimsTo(art[dir], base[dir]);
    return this.widened = { base, stamp: stampOf(base), art, breathing: null };
  }
  private tracks(slot: OfficeAnimationSlot, base: OfficeArt) {
    const wide = this.wide(base);
    return slot.automatic ? wide.breathing ??= motion(0, base).tracks : slot.tracks;
  }
  kind(index: number, dir: OfficeFacing, frame: number): OfficeAnimationKind {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame)) return 'hold';
    if (slot.automatic) return breathKeys.includes(frame) ? 'key' : 'hold';
    const key = slot.tracks[dir][frame];
    return key === undefined ? 'hold' : key === null ? 'blank' : 'key';
  }
  /** 그 칸에 보이는 그림(늘 64×64). 키가 없으면 서 있는 그림이다. */
  pixels(index: number, dir: OfficeFacing, frame: number, base: OfficeArt): OfficePixels {
    const slot = this.state.slots[index];
    if (!slot) return this.wide(base).art[dir];
    const track = this.tracks(slot, base)[dir];
    const key = officeAnimationExposure(track, Math.min(frame, slot.length - 1));
    return key < 0 ? this.wide(base).art[dir] : track[key] ?? EMPTY;
  }
  art(index: number, frame: number, base: OfficeArt): OfficeArt {
    const slot = this.state.slots[index], cache = this.shown;
    if (!slot) return this.wide(base).art;
    // 숨쉬기의 그림은 캐릭터를 고치면 새로 만들어지므로 그 트랙까지 같아야 같은 그림이다.
    const tracks = this.tracks(slot, base);
    if (cache && cache.slot === slot && cache.frame === frame && cache.base === base && cache.tracks === tracks) return cache.art;
    const art = {} as OfficeArt;
    for (const dir of OFFICE_FACINGS) art[dir] = this.pixels(index, dir, frame, base);
    this.shown = { slot, frame, base, tracks, art };
    return art;
  }
  /** 그 방향의 키들(숨쉬기면 지금 캐릭터로 만든 것). 머리를 찾을 때 쓴다. */
  track(index: number, dir: OfficeFacing, base: OfficeArt): OfficeAnimationTrack {
    const slot = this.state.slots[index];
    return slot ? this.tracks(slot, base)[dir] : {};
  }
  onion(index: number, dir: OfficeFacing, frame: number, base: OfficeArt): { previous: OfficePixels | null; next: OfficePixels | null } {
    const slot = this.state.slots[index];
    if (!slot) return { previous: null, next: null };
    const track = this.tracks(slot, base)[dir];
    const earlier = officeAnimationExposure(track, frame - 1);
    let after = frame + 1;
    while (after < slot.length && track[after] === undefined) after++;
    return {
      previous: earlier < 0 ? frame > 0 ? this.wide(base).art[dir] : null : track[earlier],
      next: after < slot.length ? track[after] : null,
    };
  }
  /** 켜고 끄기. 토막이 여럿인 행동(앉아 있기 · 담배)은 시작 · 반복 · 끝이 함께다. */
  setEnabled(index: number, enabled: boolean) {
    const clip = OFFICE_CLIPS[index];
    if (clip) for (const one of officeClipsOf(clip.act)) {
      const slot = this.state.slots[one];
      if (slot.enabled !== enabled) this.replace(one, { ...slot, enabled });
    }
  }
  /** 이 칸 줄에 그린 것이 있나(저절로 만드는 숨쉬기도 센다). dir 을 주면 그 방향의, 길이 안에 있는 것만. */
  drawn(index: number, dir?: OfficeFacing): boolean {
    const slot = this.state.slots[index];
    if (!slot || slot.automatic) return !!slot;
    if (!dir) return OFFICE_FACINGS.some((one) => Object.keys(slot.tracks[one]).length > 0);
    for (const at in slot.tracks[dir]) if (Number(at) < slot.length) return true;
    return false;
  }
  /** 돌릴 것이 있나: 그 방향에 그린 것, 또는 어느 방향에서나 나오는 표정 줄 · 쓰는 것 줄. */
  made(index: number, dir?: OfficeFacing): boolean {
    const slot = this.state.slots[index];
    return !!slot && (officeHasRow(slot) || this.drawn(index, dir));
  }
  /** 재생이 frame 에서 몇 칸 뒤에 그림을 바꾸나(되풀이할 때 — 어느 방향이든). 바뀌지 않으면 0: 깨울 까닭이 없다. */
  nextChange(index: number, frame: number): number {
    const slot = this.state.slots[index];
    if (!slot) return 0;
    let marks = this.changes.get(slot);
    if (!marks) {
      const tracks = slot.automatic ? null : slot.tracks;
      marks = Array.from({ length: slot.length }, (_, at) => at).filter((at) => {
        const before = at ? at - 1 : slot.length - 1;
        if (at !== before && OFFICE_ROWS.some((row) => slot[row] && officeAnimationExposure(slot[row]!, at) !== officeAnimationExposure(slot[row]!, before))) return true;
        if (!tracks) return at !== before && (at ? breathKeys.includes(at) : slot.length > breathKeys[1]);
        return at !== before && OFFICE_FACINGS.some((dir) => officeAnimationExposure(tracks[dir], at) !== officeAnimationExposure(tracks[dir], before));
      });
      this.changes.set(slot, marks);
    }
    if (!marks.length) return 0;
    const next = marks.find((at) => at > frame);
    return next === undefined ? slot.length - frame + marks[0] : next - frame;
  }
  private readonly changes = new WeakMap<OfficeAnimationSlot, number[]>();
  /** 이 동작이 도는 동안 몸의 맨 위보다 가장 높이 올라가는 점의 수(이름표 · 말풍선의 자리). */
  rise(index: number, dir: OfficeFacing): number {
    const slot = this.state.slots[index];
    if (!slot || slot.automatic) return 0;
    let top = 0;
    for (const [key, pixels] of Object.entries(slot.tracks[dir])) if (Number(key) < slot.length && pixels) top = Math.max(top, officeRise(pixels));
    return top;
  }
  setLength(index: number, length: number) {
    const slot = this.state.slots[index];
    if (!slot || !Number.isFinite(length) || slot.length === duration(length)) return;
    // 막대를 끄는 동안 이어진 길이 바꾸기는 한 번으로 되돌린다.
    const run = this.lengthRun === index;
    this.replace(index, { ...slot, length: duration(length) }, run ? undefined : null);
    this.lengthRun = index;
  }
  /** end: 바꾼 뒤 동작이 적어도 이만큼은 길어야 한다(칸의 수). */
  private edit(index: number, dir: OfficeFacing, frame: number, change: (track: OfficeAnimationTrack) => void, base = this.base, end = frame + 1) {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || !OFFICE_FACINGS.includes(dir)) return;
    const tracks = this.tracks(slot, base), track = { ...tracks[dir] };
    change(track);
    this.replace(index, { ...slot, automatic: false, length: Math.max(slot.length, duration(end)), tracks: { ...tracks, [dir]: track } }, { dir, frame });
  }
  setPixels(index: number, dir: OfficeFacing, frame: number, pixels: OfficePixels) {
    if (!fits(pixels)) return;
    this.edit(index, dir, frame, track => { track[frame] = this.kept(track, frame, pixels); });
  }
  /** 이 칸을 새로 그린 그림: 보이던 그림에 손으로 맞춰 둔 머리의 자리가 있으면 이어 받는다. */
  private kept(track: OfficeAnimationTrack, frame: number, pixels: OfficePixels): OfficeKeyPixels {
    const from = officeAnimationExposure(track, frame), head = from < 0 ? undefined : track[from]?.head;
    return placed(held(pixels), head);
  }
  /**
   * 옆모습의 '반대쪽에도 같이'(동작 탭 — 한솔 결정 11): 왼쪽 · 오른쪽의 이 칸에 그림(null 이면 빈 키)을 두고, 반대쪽 같은 칸에는 그것을 좌우로 뒤집은
   * 것을 둔다. 되돌리기는 한 번이다. 앞 · 뒤면 setPixels · blank 와 같다.
   */
  setSides(index: number, dir: OfficeFacing, frame: number, pixels: OfficePixels | null) {
    const twin: OfficeFacing | null = dir === 'L' ? 'R' : dir === 'R' ? 'L' : null;
    if (pixels && !fits(pixels)) return;
    if (!twin) { if (pixels) this.setPixels(index, dir, frame, pixels); else this.blank(index, dir, frame); return; }
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame)) return;
    const tracks = this.tracks(slot, this.base), mine = { ...tracks[dir] }, other = { ...tracks[twin] };
    const kept = pixels && this.kept(mine, frame, pixels);
    mine[frame] = kept;
    other[frame] = kept && placed(mirrorOfficePixels(kept), kept.head && { x: -kept.head.x || 0, y: kept.head.y });
    this.replace(index, { ...slot, automatic: false, length: Math.max(slot.length, frame + 1), tracks: { ...tracks, [dir]: mine, [twin]: other } }, { dir, frame });
  }
  /** 이 구간에 있는 키들(빈 키도). 동작 길이 안에서만 본다. 순서를 바꿔 주어도 같다. */
  keysIn(index: number, dir: OfficeFacing, from: number, to: number): number[] {
    const last = Math.min(Math.max(from, to), (this.state.slots[index]?.length ?? 0) - 1), found: number[] = [];
    for (let i = Math.max(0, Math.min(from, to)); i <= last; i++) if (this.kind(index, dir, i) !== 'hold') found.push(i);
    return found;
  }
  /** 이 칸의 앞(-1) · 뒤(1)에 있는 가장 가까운 키. 없으면 null. */
  nextKey(index: number, dir: OfficeFacing, frame: number, way: -1 | 1): number | null {
    return (way > 0 ? this.keysIn(index, dir, frame + 1, OFFICE_ANIMATION_MAX) : frame > 0 ? this.keysIn(index, dir, 0, frame - 1).reverse() : [])[0] ?? null;
  }
  /** 고른 칸들을 보이는 그대로 담는다: 첫 칸은 키가 아니어도 그 칸에 보이는 그림으로, 나머지는 그 안의 키만. 길이 밖에서 시작하면 null. */
  copyKeys(index: number, dir: OfficeFacing, from: number, to: number, base: OfficeArt): OfficeAnimationClip | null {
    const slot = this.state.slots[index], first = Math.min(from, to), last = Math.min(Math.max(from, to), (slot?.length ?? 0) - 1);
    if (!slot || !frameOK(first) || first > last || !OFFICE_FACINGS.includes(dir)) return null;
    const track = this.tracks(slot, base)[dir], source = officeAnimationExposure(track, first);
    const kept = (pixels: OfficeKeyPixels | null) => (pixels === null ? null : copy(pixels));
    const keys = [{ at: 0, pixels: kept(source < 0 ? this.wide(base).art[dir] : track[source]) }];
    for (let i = first + 1; i <= last; i++) if (track[i] !== undefined) keys.push({ at: i - first, pixels: kept(track[i]) });
    return { span: last - first + 1, keys };
  }
  /** 복사한 칸들을 이 칸부터 놓는다. 그 길이 안에 있던 키는 새것으로 바뀐다. 마지막 칸을 넘어 놓지 못한 키의 수를 돌려준다. */
  pasteKeys(index: number, dir: OfficeFacing, frame: number, clip: OfficeAnimationClip, base: OfficeArt): number {
    const fits = clip.keys.filter((key) => frameOK(frame + key.at));
    this.edit(index, dir, frame, (track) => {
      for (let i = 0; i < clip.span; i++) delete track[frame + i];
      for (const { at, pixels } of fits) track[frame + at] = pixels === null ? null : held(pixels);
    }, base, frame + clip.span);
    return clip.keys.length - fits.length;
  }
  key(index: number, dir: OfficeFacing, frame: number, base: OfficeArt) {
    if (this.kind(index, dir, frame) === 'key') return;
    const current = this.pixels(index, dir, frame, base);
    this.edit(index, dir, frame, track => { track[frame] = copy(current); }, base);
  }
  blank(index: number, dir: OfficeFacing, frame: number) {
    this.edit(index, dir, frame, track => { track[frame] = null; });
  }
  /**
   * 표정 · 모자를 놓을 머리의 자리를 이 칸에 보이는 키에 맞춘다. null: 감춘다 · undefined: 다시 저절로 찾는다. group 이 참이면 앞의 맞추기에 이어진 것이라
   * 되돌리기 한 번으로 모은다(끄는 동안). 키가 없는 칸(서 있는 그림)에는 이 칸에 키를 만든다.
   */
  setHead(index: number, dir: OfficeFacing, frame: number, head: OfficeHeadPlace | null | undefined, base: OfficeArt, group = false) {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame)) return;
    const track = this.tracks(slot, base)[dir], from = officeAnimationExposure(track, Math.min(frame, slot.length - 1)), at = from < 0 ? frame : from;
    const picture = from < 0 ? this.wide(base).art[dir] : track[from];
    if (!picture) return;
    const next: OfficeKeyPixels = { w: picture.w, h: picture.h, data: picture.data, ...(head === undefined ? {} : { head: head && { x: Math.round(head.x), y: Math.round(head.y) } }) };
    if (from >= 0 && sameHead(next, picture)) return;
    const tracks = this.tracks(slot, base);
    this.replace(index, { ...slot, automatic: false, tracks: { ...tracks, [dir]: { ...tracks[dir], [at]: next } } }, group && this.headRun === slot ? undefined : { dir, frame: at });
    this.headRun = this.state.slots[index];
  }
  /** 앞의 맞추기가 만든 동작(그 뒤에 다른 것을 고치지 않았으면 지금 동작이다). */
  private headRun: OfficeAnimationSlot | null = null;
  /** 표정 줄 · 쓰는 것 줄의 이 칸에 키를 둔다. null 이면 이 칸의 키를 지운다(앞의 것이 이어진다). 길이 밖의 칸이면 그만큼 늘린다. dir: 되돌릴 때 보여 줄 방향. */
  setRow(index: number, row: OfficeRowKind, frame: number, value: string | null, dir: OfficeFacing = 'D') {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || (slot[row]?.[frame] ?? null) === value) return;
    const next = { ...slot[row] };
    if (value === null) delete next[frame]; else next[frame] = value;
    const { [row]: _old, ...more } = slot;
    this.replace(index, { ...more, ...(Object.keys(next).length ? { [row]: next } : {}), length: value === null ? slot.length : Math.max(slot.length, frame + 1) }, { dir, frame });
  }
  /** 고른 칸들의 키를 지운다. 지운 수를 돌려주고, 지울 것이 없으면 기록하지 않는다. */
  removeKeys(index: number, dir: OfficeFacing, frames: readonly number[], base = this.base): number {
    const keys = frames.filter((frame) => this.kind(index, dir, frame) !== 'hold');
    if (keys.length) this.edit(index, dir, keys[0], (track) => { for (const key of keys) delete track[key]; }, base);
    return keys.length;
  }
  /**
   * 고른 키들을 함께 by 칸 옮긴다. 0칸 · 마지막 칸에서 멈추므로 묶음의 간격은 그대로다. 옮긴 자리의 키는 새것으로 바뀐다.
   * 실제로 옮긴 칸 수를 돌려주고, 옮긴 것이 없으면 기록하지 않는다.
   * run: 바로 앞의 옮기기에 이어서 옮긴다(Alt+방향키). 처음 자리에서 한 번에 옮긴 것과 같다 — 지나간 칸의 키는 그대로 있고, 되돌리기도 한 번이다.
   */
  moveKeys(index: number, dir: OfficeFacing, frames: readonly number[], by: number, base = this.base, run = false): number {
    const slot = this.state.slots[index], held = this.moveRun;
    const going = run && held && held.after === slot && held.dir === dir ? held : null;
    const keys = going?.keys ?? frames.filter((frame) => this.kind(index, dir, frame) !== 'hold'), done = going?.by ?? 0;
    if (!slot || !keys.length) return 0;
    const first = Math.min(...keys), last = Math.max(...keys);
    const step = Math.max(-first, Math.min(OFFICE_ANIMATION_MAX - 1 - last, done + Math.round(by)));
    if (step === done) return 0;
    const before = going?.before ?? slot;
    if (going) {
      if (done) this.past[index].pop();
      this.replace(index, before);
    }
    if (step) this.edit(index, dir, first, (track) => {
      const moved = keys.map((key) => track[key]);
      for (const key of keys) delete track[key];
      keys.forEach((key, i) => { track[key + step] = moved[i]; });
    }, base, last + step + 1);
    this.moveRun = { before, after: this.state.slots[index], dir, keys, by: step };
    return step - done;
  }
  hold(index: number, dir: OfficeFacing, frame: number) {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || !frameOK(frame + 1) || !OFFICE_FACINGS.includes(dir)) return false;
    // F5는 현재 노출을 한 칸 늘린다. 뒤 키는 한 칸 밀되 마지막 키는 잘라내지 않는다.
    const tracks = this.tracks(slot, this.base), before = tracks[dir];
    if (before[OFFICE_ANIMATION_MAX - 1] !== undefined) return false;
    const track: OfficeAnimationTrack = {};
    let length = Math.max(slot.length, frame + 2);
    for (const [key, pixel] of Object.entries(before)) {
      const at = Number(key);
      track[at > frame ? at + 1 : at] = pixel;
      if (at === slot.length - 1 && at > frame) length++;
    }
    this.replace(index, { ...slot, automatic: false, length: duration(length), tracks: { ...tracks, [dir]: track } }, { dir, frame });
    return true;
  }
  /**
   * 이 칸 하나를 빼고 뒤의 키를 한 칸씩 당긴다(hold 의 반대). 이 칸이 키이고 바로 뒤도 키면 뒤의 것이 자리를 차지한다.
   * 길이를 줄여 가려 둔 끝 칸 뒤의 키는 당기지 않는다(당기면 줄인 동작 끝에 되살아난다).
   * 길이는 끝 칸을 뺐거나 이 방향의 끝 칸에 있던 키가 당겨졌을 때만 준다 — 다른 방향의 키가 끝 칸에 있으면 그 키가 보이지 않게 되므로 두고 본다.
   */
  pull(index: number, dir: OfficeFacing, frame: number): boolean {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || frame >= slot.length || !OFFICE_FACINGS.includes(dir)) return false;
    const tracks = this.tracks(slot, this.base), before = tracks[dir], end = slot.length - 1;
    const shorter = end > 0 && (frame === end || before[end] !== undefined) && OFFICE_FACINGS.every((other) => other === dir || tracks[other][end] === undefined)
      && OFFICE_ROWS.every((row) => slot[row]?.[end] === undefined);
    if (frame === end ? !shorter : !this.keysIn(index, dir, frame + 1, end).length) return false;
    const track: OfficeAnimationTrack = {};
    for (const [key, pixel] of Object.entries(before)) {
      const at = Number(key);
      if (at === frame && (frame === end || before[frame + 1] !== undefined)) continue;
      track[at > frame && at <= end ? at - 1 : at] = pixel;
    }
    this.replace(index, { ...slot, automatic: false, length: shorter ? end : slot.length, tracks: { ...tracks, [dir]: track } }, { dir, frame });
    return true;
  }
  sample(index: number, base: OfficeArt) {
    const slot = this.state.slots[index], kind = OFFICE_CLIPS[index]?.sample ?? null;
    if (!slot || kind === null) return;
    // 서 있기의 예시는 처음과 같은 '지금 옷을 따라가는 숨쉬기'로 돌아간다.
    if (index === 0) {
      if (!slot.automatic || slot.length !== 24) this.replace(index, { ...slot, length: 24, tracks: freshTracks(), automatic: true }, null);
    } else this.replace(index, { ...slot, ...motion(kind, base), automatic: false }, null);
  }
  clear(index: number) {
    const slot = this.state.slots[index];
    // 이미 빈 동작은 그대로 둔다(되돌리기 기록에 빈 단계를 남기지 않는다).
    if (slot && (slot.automatic || OFFICE_ROWS.some((row) => slot[row]) || OFFICE_FACINGS.some((dir) => Object.keys(slot.tracks[dir]).length > 0))) {
      this.replace(index, { enabled: slot.enabled, length: slot.length, tracks: freshTracks(), automatic: false }, null);
    }
  }
  /** 여러 칸 줄을 한꺼번에 바꾼다(색 맞춰 가져오기). 바뀐 칸 줄마다 되돌리기 한 단계가 남는다. */
  assign(changed: ReadonlyMap<number, OfficeAnimationSlot>) {
    const slots = this.state.slots.slice();
    let any = false;
    for (const [index, slot] of changed) {
      if (!slots[index] || slots[index] === slot) continue;
      this.record(index, slots[index], null);
      slots[index] = slot;
      any = true;
    }
    if (!any) return;
    this.state = { ...this.state, slots };
    this.emit();
    this.keeper?.edited();
  }
  /** 지금 적는다(적는 쪽이 없으면 할 일이 없다). 적지 못했으면 false. */
  flush(): boolean { return this.keeper?.flush() ?? true; }
  dispose() {
    this.flush();
    this.listeners.clear();
  }
}

/**
 * 다른 옷으로: 예시를 넣은 그대로인 방향은 새 옷(base)으로 다시 만들고, 손으로 그린 방향은 그대로 둔다(또는 drop 이면 비운다 — 새 옷의 첫 벌).
 * 첫 칸들로 그때의 옷을 되살려 예시를 다시 만들어 보고 점까지 같은지 본다. 숨쉬기는 스스로 지금 옷을 따라간다. 바뀐 것이 없는 칸 줄은 같은 객체다.
 */
export function officeRestyled(slots: readonly OfficeAnimationSlot[], base: OfficeArt, drop = false): OfficeAnimationSlot[] {
  const next = slots.map((slot, index) => {
    // 표정 줄 · 쓰는 것 줄도 이 옷의 것이다: 새 옷의 첫 벌에는 가져가지 않는다.
    if (drop && OFFICE_ROWS.some((row) => slot[row]) && !handDirs(index, slot).length) { const { face: _face, gear: _gear, ...plain } = slot; slot = plain; }
    if (slot.automatic) return slot;
    const dirs = OFFICE_FACINGS.filter((dir) => Object.keys(slot.tracks[dir]).length > 0);
    if (!dirs.length) return slot;
    const hand = handDirs(index, slot), { sample } = OFFICE_CLIPS[index];
    // 손으로 그린 서 있기 자리에는 저절로 만드는 숨쉬기가 들어간다(켜 두었으면 켜진 채로).
    if (drop && hand.length) return { ...officeFreshSlots()[index], enabled: index === OFFICE_CLIP.STAND && slot.enabled };
    if (sample === null || hand.length === dirs.length) return slot;
    const now = motion(sample, base).tracks, tracks = { ...slot.tracks };
    let moved = false;
    for (const dir of dirs) if (!hand.includes(dir) && !sameTrack(slot.tracks[dir], now[dir])) { tracks[dir] = now[dir]; moved = true; }
    return moved ? { ...slot, tracks } : slot;
  });
  // 한 행동의 토막들은 함께 켜고 끈다.
  return next.map((slot, index) => {
    const { enabled } = next[officeMainClip(OFFICE_CLIPS[index].act)];
    return slot.enabled === enabled ? slot : { ...slot, enabled };
  });
}

/** 내 캐릭터의 동작(지금 입은 옷의 것 — domain/officeActsBook.ts 가 채우고 적는다). */
export const officeAnimation = new OfficeAnimationStore();
