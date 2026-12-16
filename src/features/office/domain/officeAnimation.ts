/** 계정별 캐릭터 모션. 프레임 번호는 0부터 세며, 그림은 수정하지 않고 교체한다. */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H, OFFICE_SPRITE_W, officeDefaultArt } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { packOfficeAnimationPixels, unpackOfficeAnimationPixels } from './officeAnimationCodec.ts';

export const OFFICE_ANIMATION_FPS = 12;
export const OFFICE_ANIMATION_MAX = 48;
export const OFFICE_ANIMATION_SLOTS = 5;
export const OFFICE_ANIMATION_STORAGE = 'bflow:office-animation:1';
export type OfficeAnimationKind = 'hold' | 'key' | 'blank';
/** 복사하지 않은 상태와 투명 키(null)를 구별한다. 고정된 픽셀은 도트 편집기의 클립보드와 공유하지 않는다. */
export interface OfficeAnimationClip { source: number; pixels: OfficePixels | null }
/** 없는 번호는 직전 그림을 유지하고 null은 투명한 키다. */
export type OfficeAnimationTrack = Record<number, OfficePixels | null>;
export interface OfficeAnimationSlot {
  enabled: boolean;
  length: number;
  tracks: Record<OfficeFacing, OfficeAnimationTrack>;
  /** 처음 열 때의 숨쉬기는 현재 옷과 머리색을 따라간다. 편집하면 일반 키로 바뀐다. */
  automatic?: boolean;
}
export interface OfficeAnimationState { slots: OfficeAnimationSlot[]; error: string }
const EMPTY = createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H);
const copy = (p: OfficePixels): OfficePixels => ({ w: p.w, h: p.h, data: p.data.slice() });
const frameOK = (i: number) => Number.isInteger(i) && i >= 0 && i < OFFICE_ANIMATION_MAX;
const duration = (n: number) => Math.min(OFFICE_ANIMATION_MAX, Math.max(1, Math.round(n)));
const freshTracks = () => ({ D: {}, U: {}, L: {}, R: {} }) as OfficeAnimationSlot['tracks'];
const freshSlots = () => Array.from({ length: OFFICE_ANIMATION_SLOTS }, (_, i): OfficeAnimationSlot => ({
  enabled: false, length: i === 0 ? 24 : 12, tracks: freshTracks(), automatic: i === 0,
}));

/** 이 프레임을 덮는 키 번호. -1이면 원래 캐릭터를 쓴다. */
export function officeAnimationExposure(track: OfficeAnimationTrack, frame: number): number {
  for (let i = Math.min(OFFICE_ANIMATION_MAX - 1, Math.floor(frame)); i >= 0; i--) if (track[i] !== undefined) return i;
  return -1;
}

const breathKeys = [0, 4, 8, 14, 18, 22];
function motion(slot: number, base: OfficeArt): Pick<OfficeAnimationSlot, 'length' | 'tracks'> {
  const tracks = freshTracks();
  const spin: OfficeFacing[] = ['D', 'L', 'U', 'R'];
  const keys = slot === 0 ? breathKeys : slot === 4 ? [0, 2, 4, 6, 8, 10] : Array.from({ length: 12 }, (_, t) => t);
  for (const dir of OFFICE_FACINGS) {
    const src = base[dir];
    let top = 0;
    while (top < src.h && !src.data.subarray(top * src.w * 4, (top + 1) * src.w * 4).some((v, i) => i % 4 === 3 && v > 0)) top++;
    for (const [index, frame] of keys.entries()) {
      if (slot === 4) {
        const turn = [0, 1, 2, 3, 0, 0][index];
        tracks[dir][frame] = copy(base[spin[(spin.indexOf(dir) + turn) % 4]]);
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
      tracks[dir][frame] = out;
    }
  }
  return { length: slot === 0 ? 24 : 12, tracks };
}

// 한 그림을 여러 방향·프레임·슬롯에서 써도 한 번만 적는다. 일반 칸에는 그림을 저장하지 않는다.
export function encodeOfficeAnimation(slots: readonly OfficeAnimationSlot[]): string {
  const images = new Map<string, number>();
  const clips = slots.map(slot => ({
    enabled: slot.enabled, length: slot.length, automatic: !!slot.automatic,
    tracks: OFFICE_FACINGS.map(dir => Object.entries(slot.tracks[dir]).map(([key, pixels]) => {
      if (!pixels) return [Number(key), -1];
      const data = packOfficeAnimationPixels(pixels);
      if (!images.has(data)) images.set(data, images.size);
      return [Number(key), images.get(data)];
    })),
  }));
  return JSON.stringify({ version: 1, clips, images: [...images.keys()] });
}

export function decodeOfficeAnimation(raw: string): OfficeAnimationSlot[] {
  const bad = () => new Error('애니메이션 파일의 형식이 맞지 않아요.');
  if (raw.length > 9_000_000) throw bad();
  const data = JSON.parse(raw);
  if (!data || data.version !== 1 || !Array.isArray(data.clips) || data.clips.length !== OFFICE_ANIMATION_SLOTS
    || !Array.isArray(data.images) || data.images.length > OFFICE_ANIMATION_MAX * OFFICE_FACINGS.length * OFFICE_ANIMATION_SLOTS) throw bad();
  const pictures: OfficePixels[] = data.images.map(unpackOfficeAnimationPixels);
  const slots = freshSlots();
  for (const [index, slot] of slots.entries()) {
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

type AnimationStorage = Pick<Storage, 'getItem' | 'setItem'>;
const readError = '저장한 모션을 읽지 못했어요. 새로 편집하면 이전 저장본을 대체해요.';
const writeError = '모션을 저장하지 못했어요. 탭을 닫으면 방금 바꾼 내용이 사라질 수 있어요.';

export class OfficeAnimationStore {
  private state: OfficeAnimationState = { slots: freshSlots(), error: '' };
  private listeners = new Set<() => void>();
  private base: OfficeArt = officeDefaultArt();
  private breathing: { base: OfficeArt; tracks: OfficeAnimationSlot['tracks'] } | null = null;
  private shown: { slot: OfficeAnimationSlot; base: OfficeArt; frame: number; art: OfficeArt } | null = null;
  private storage: AnimationStorage | null = null;
  private saving?: ReturnType<typeof setTimeout>;
  private dirty = false;

  private storageKey = OFFICE_ANIMATION_STORAGE;
  selectAccount(id: string) {
    const key = OFFICE_ANIMATION_STORAGE + ':' + id;
    if (this.storageKey === key) return;
    this.flush();
    this.dirty = false;
    this.storageKey = key;
    this.breathing = this.shown = null;
    this.base = officeDefaultArt();
    this.state = { slots: freshSlots(), error: '' };
    try {
      const raw = this.storage?.getItem(key);
      if (raw) this.state.slots = decodeOfficeAnimation(raw);
    } catch { this.state.error = readError; }
    this.emit();
  }
  /** 다른 사람의 동작은 읽기 전용 재생에만 쓰고 내 계정이나 저장소에는 닿지 않는다. */
  static playback(raw: string): OfficeAnimationStore {
    const store = new OfficeAnimationStore(null);
    store.state.slots = decodeOfficeAnimation(raw);
    return store;
  }
  constructor(storage?: AnimationStorage | null) {
    try {
      if (storage === undefined && typeof window !== 'undefined') {
        // 옷장과 같은 계정별 로컬 저장소에 보관한다.
        this.storage = window.localStorage;
        this.browser = true;
      } else this.storage = storage ?? null;
      const raw = this.storage?.getItem(this.storageKey);
      if (raw != null) this.state = { slots: decodeOfficeAnimation(raw), error: '' };
    } catch { this.state = { slots: freshSlots(), error: readError }; }
  }
  private readonly sync = (event: StorageEvent) => {
    if (event.key !== this.storageKey || this.dirty || event.storageArea !== this.storage) return;
    try {
      this.state = { slots: event.newValue === null ? freshSlots() : decodeOfficeAnimation(event.newValue), error: '' };
    } catch { this.state = { ...this.state, error: readError }; }
    this.emit();
  };
  private readonly flushOnExit = () => { this.flush(); };

  private browser = false;
  readonly subscribe = (fn: () => void) => {
    if (this.browser && this.listeners.size === 0) {
      window.addEventListener('pagehide', this.flushOnExit);
      window.addEventListener('storage', this.sync);
      if (!this.dirty) try {
        const raw = this.storage?.getItem(this.storageKey);
        this.state = { slots: raw ? decodeOfficeAnimation(raw) : freshSlots(), error: '' };
      } catch { this.state = { ...this.state, error: readError }; }
    }
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
      if (this.browser && !this.listeners.size) this.dispose();
    };
  };
  readonly getState = (): OfficeAnimationState => this.state;
  private emit() { for (const fn of this.listeners) fn(); }
  private replace(index: number, slot: OfficeAnimationSlot) {
    if (!this.state.slots[index]) return;
    const slots = this.state.slots.slice();
    slots[index] = slot;
    this.state = { ...this.state, slots };
    this.schedule();
    this.emit();
  }
  private tracks(slot: OfficeAnimationSlot, base: OfficeArt) {
    this.base = base;
    if (!slot.automatic) return slot.tracks;
    if (!this.breathing || this.breathing.base !== base) this.breathing = { base, tracks: motion(0, base).tracks };
    return this.breathing.tracks;
  }
  kind(index: number, dir: OfficeFacing, frame: number): OfficeAnimationKind {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame)) return 'hold';
    if (slot.automatic) return breathKeys.includes(frame) ? 'key' : 'hold';
    const key = slot.tracks[dir][frame];
    return key === undefined ? 'hold' : key === null ? 'blank' : 'key';
  }
  pixels(index: number, dir: OfficeFacing, frame: number, base: OfficeArt): OfficePixels {
    const slot = this.state.slots[index];
    if (!slot) return base[dir];
    const track = this.tracks(slot, base)[dir];
    const key = officeAnimationExposure(track, Math.min(frame, slot.length - 1));
    return key < 0 ? base[dir] : track[key] ?? EMPTY;
  }
  art(index: number, frame: number, base: OfficeArt): OfficeArt {
    const slot = this.state.slots[index], cache = this.shown;
    if (!slot) return base;
    if (cache && cache.slot === slot && cache.frame === frame && cache.base === base) return cache.art;
    const art = {} as OfficeArt;
    for (const dir of OFFICE_FACINGS) art[dir] = this.pixels(index, dir, frame, base);
    this.shown = { slot, frame, base, art };
    return art;
  }
  onion(index: number, dir: OfficeFacing, frame: number, base: OfficeArt): { previous: OfficePixels | null; next: OfficePixels | null } {
    const slot = this.state.slots[index];
    if (!slot) return { previous: null, next: null };
    const track = this.tracks(slot, base)[dir];
    const earlier = officeAnimationExposure(track, frame - 1);
    let after = frame + 1;
    while (after < slot.length && track[after] === undefined) after++;
    return {
      previous: earlier < 0 ? frame > 0 ? base[dir] : null : track[earlier],
      next: after < slot.length ? track[after] : null,
    };
  }
  setEnabled(index: number, enabled: boolean) {
    const slot = this.state.slots[index];
    if (slot && slot.enabled !== enabled) this.replace(index, { ...slot, enabled });
  }
  setLength(index: number, length: number) {
    const slot = this.state.slots[index];
    if (slot && Number.isFinite(length) && slot.length !== duration(length)) this.replace(index, { ...slot, length: duration(length) });
  }
  private edit(index: number, dir: OfficeFacing, frame: number, change: (track: OfficeAnimationTrack) => void, base = this.base) {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || !OFFICE_FACINGS.includes(dir)) return;
    const tracks = this.tracks(slot, base), track = { ...tracks[dir] };
    change(track);
    this.replace(index, { ...slot, automatic: false, length: Math.max(slot.length, frame + 1), tracks: { ...tracks, [dir]: track } });
  }
  setPixels(index: number, dir: OfficeFacing, frame: number, pixels: OfficePixels) {
    if (pixels.w !== EMPTY.w || pixels.h !== EMPTY.h || pixels.data.length !== EMPTY.data.length) return;
    this.edit(index, dir, frame, track => { track[frame] = copy(pixels); });
  }
  copyKey(index: number, dir: OfficeFacing, frame: number, base: OfficeArt): OfficeAnimationClip | null {
    const slot = this.state.slots[index];
    if (!slot || !frameOK(frame) || frame >= slot.length || !OFFICE_FACINGS.includes(dir)) return null;
    const track = this.tracks(slot, base)[dir];
    const source = officeAnimationExposure(track, frame);
    const pixels = source < 0 ? base[dir] : track[source];
    return { source: source < 0 ? frame : source, pixels: pixels === null ? null : copy(pixels) };
  }
  pasteKey(index: number, dir: OfficeFacing, frame: number, clip: OfficeAnimationClip, base: OfficeArt) {
    this.edit(index, dir, frame, (track) => { track[frame] = clip.pixels === null ? null : copy(clip.pixels); }, base);
  }
  key(index: number, dir: OfficeFacing, frame: number, base: OfficeArt) {
    if (this.kind(index, dir, frame) === 'key') return;
    const current = this.pixels(index, dir, frame, base);
    this.edit(index, dir, frame, track => { track[frame] = copy(current); }, base);
  }
  blank(index: number, dir: OfficeFacing, frame: number) {
    this.edit(index, dir, frame, track => { track[frame] = null; });
  }
  removeKey(index: number, dir: OfficeFacing, frame: number) {
    if (this.kind(index, dir, frame) !== 'hold') this.edit(index, dir, frame, track => { delete track[frame]; });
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
    this.replace(index, { ...slot, automatic: false, length: duration(length), tracks: { ...tracks, [dir]: track } });
    return true;
  }
  sample(index: number, base: OfficeArt) {
    const slot = this.state.slots[index];
    if (slot) this.replace(index, { ...slot, ...motion(index, base), automatic: false });
  }
  clear(index: number) {
    const slot = this.state.slots[index];
    if (slot) this.replace(index, { ...slot, tracks: freshTracks(), automatic: false });
  }
  private schedule() {
    this.dirty = true;
    if (this.saving !== undefined) clearTimeout(this.saving);
    this.saving = setTimeout(() => this.flush(), 180);
  }
  flush(): boolean {
    if (this.saving !== undefined) clearTimeout(this.saving);
    this.saving = undefined;
    if (!this.dirty) return !this.state.error;
    let error = '';
    try {
      if (!this.storage) throw new Error('저장 공간이 없어요.');
      this.storage.setItem(this.storageKey, encodeOfficeAnimation(this.state.slots));
      this.dirty = false;
    } catch { error = writeError; }
    if (error !== this.state.error) { this.state = { ...this.state, error }; this.emit(); }
    return !error;
  }
  dispose() {
    this.flush();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.flushOnExit);
      window.removeEventListener('storage', this.sync);
    }
    this.listeners.clear();
  }
}

export const officeAnimation = new OfficeAnimationStore();
