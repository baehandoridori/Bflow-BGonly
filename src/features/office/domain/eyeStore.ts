/** 계정별 눈 레이어. 옷장과 원본 캐릭터 그림은 읽기만 한다. */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { fillOfficeRect } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H as H, OFFICE_SPRITE_W as W, officePoseEmpty } from './officeSprite.ts';

export type EyeArea = {
  x: number; y: number; w: number; h: number;
  /** 영역 안에서의 (y * w + x) → 눈동자의 색. */
  pupil: Record<number, string>;
  rangeX: number; rangeY: number;
  fill: string | null;
};
export type EyePair = [EyeArea | null, EyeArea | null];
export type OfficeEyes = { enabled: boolean; poses: Record<OfficeFacing, EyePair> };
type State = OfficeEyes & { rev: number; error: string };
const KEY = 'bflow:office-eyes:1';
const defaults = (): OfficeEyes => ({ enabled: false, poses: { D: [null, null], L: [null, null], R: [null, null], U: [null, null] } });
const color = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const integer = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;
export function eyesOverlap(a: EyeArea, b: EyeArea) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
export function decodeOfficeEyes(raw: string | null): OfficeEyes {
  if (raw === null) return defaults();
  const data: OfficeEyes = JSON.parse(raw);
  if (typeof data.enabled !== 'boolean') throw new Error();
  for (const dir of OFFICE_FACINGS) {
    const pair = data.poses[dir];
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error();
    for (const area of pair) {
      if (area === null) continue;
      const { x, y, w, h, fill, pupil, rangeX, rangeY } = area;
      if (!Number.isInteger(w) || !Number.isInteger(h) || !integer(w - 1, W - 1) || !integer(h - 1, H - 1) || !integer(x, W - w) || !integer(y, H - h)
        || !integer(rangeX, w - 1) || !integer(rangeY, h - 1) || !(fill === null || color(fill))
        || !pupil || typeof pupil !== 'object' || Array.isArray(pupil)
        || Object.entries(pupil).some(([k, c]) => String(Number(k)) !== k || !integer(Number(k), w * h - 1) || !color(c))) throw new Error();
    }
    if (pair[0] && pair[1] && eyesOverlap(pair[0], pair[1])) throw new Error();
  }
  return data;
}

class EyeStore {
  private state: State = { ...defaults(), rev: 0, error: '' };
  private unreadable = false;
  private listeners = new Set<() => void>();
  private key = KEY;
  selectAccount(id: string) {
    const key = KEY + ':' + id;
    if (this.key === key) return;
    this.key = key;
    this.unreadable = false;
    try { this.update(decodeOfficeEyes(window.localStorage.getItem(key))); }
    catch { this.unreadable = true; this.update(defaults(), '시선 설정을 읽지 못했어요.'); }
  }
  constructor() {
    if (typeof window === 'undefined') return;
    try { this.state = { ...decodeOfficeEyes(window.localStorage.getItem(this.key)), rev: 0, error: '' }; }
    catch { this.unreadable = true; this.state.error = '시선 설정을 읽지 못했어요. 초기화 전에는 덮어쓰지 않아요.'; }
  }
  readonly getState = () => this.state;
  readonly subscribe = (fn: () => void) => {
    if (!this.listeners.size && typeof window !== 'undefined') {
      window.addEventListener('storage', this.sync);
      try {
        const config = decodeOfficeEyes(window.localStorage.getItem(this.key));
        this.state = { ...config, rev: this.state.rev + 1, error: '' };
      } catch { this.state = { ...this.state, error: '시선 설정을 읽지 못했어요. 초기화 전에는 덮어쓰지 않아요.' }; }
    }
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
      if (!this.listeners.size && typeof window !== 'undefined') window.removeEventListener('storage', this.sync);
    };
  };
  private readonly sync = (event: StorageEvent) => {
    if (event.key !== this.key) return;
    try {
      const next = decodeOfficeEyes(event.newValue);
      this.unreadable = false;
      this.update(next);
    } catch { this.unreadable = true; this.update(this.state, '다른 창의 시선 설정을 읽지 못했어요.'); }
  };
  private update({ enabled, poses }: OfficeEyes, error = '') {
    this.state = { enabled, poses, error, rev: this.state.rev + 1 };
    for (const fn of this.listeners) fn();
  }
  private commit({ enabled, poses }: OfficeEyes, reset = false) {
    if (this.unreadable && !reset) return false;
    try {
      window.localStorage.setItem(this.key, JSON.stringify({ enabled, poses }));
      this.unreadable = false;
      this.update({ enabled, poses });
      return true;
    } catch {
      this.update({ enabled, poses }, '브라우저 저장 공간을 확인한 뒤 시선 저장을 다시 눌러 주세요.');
      return false;
    }
  }
  setEnabled(enabled: boolean) { return this.commit({ ...this.state, enabled }); }
  setArea(dir: OfficeFacing, index: 0 | 1, eye: EyeArea | null) {
    const pair: EyePair = [...this.state.poses[dir]];
    if (eye && pair[1 - index] && eyesOverlap(eye, pair[1 - index]!)) return false;
    pair[index] = eye;
    return this.commit({ ...this.state, poses: { ...this.state.poses, [dir]: pair } });
  }
  save() { return this.commit(this.state); }
  reset() { return this.commit(defaults(), true); }
  dispose() { if (typeof window !== 'undefined') window.removeEventListener('storage', this.sync); }
}
export const eyeStore = new EyeStore();

// 눈동자 전체를 한 덩어리로 옮긴다. 가장 먼 점까지 포함하도록 가로와 세로의 여백을 따로 구한다.
function shift(area: EyeArea | null, dx: number, dy: number) {
  if (!area) return null;
  let left = area.w, right = 0, up = area.h, down = 0;
  for (const key in area.pupil) {
    const x = +key % area.w, y = Math.floor(+key / area.w);
    left = Math.min(left, x); right = Math.max(right, x);
    up = Math.min(up, y); down = Math.max(down, y);
  }
  if (left === area.w) return null;
  const travel = (offset: number, range: number, negative: number, positive: number) => {
    const scale = Math.min(1, Math.abs(offset) || 0);
    return Math.sign(offset || 0) * Math.round(scale * Math.min(range, offset < 0 ? negative : positive));
  };
  return {
    area, x: travel(dx, area.rangeX, left, area.w - 1 - right),
    y: travel(dy, area.rangeY, up, area.h - 1 - down),
  };
}

type Moved = ReturnType<typeof shift>;
function paint(source: OfficePixels, moves: Moved[]) {
  if (!moves.some(Boolean)) return source;
  const out = { w: source.w, h: source.h, data: source.data.slice() };
  for (const move of moves) {
    if (!move) continue;
    const { area, x, y } = move;
    if (area.fill) fillOfficeRect(out, area.fill, area.x, area.y, area.w, area.h);
    for (const k in area.pupil) {
      fillOfficeRect(out, area.pupil[+k], area.x + (+k % area.w) + x, area.y + Math.floor(+k / area.w) + y, 1, 1);
    }
  }
  return out;
}
export function previewEyes(pixels: OfficePixels, pair: EyePair, dx: number, dy: number) {
  return paint(pixels, pair.map((area) => shift(area, dx, dy)));
}

type Cache = { config: OfficeEyes; dir: OfficeFacing; offset: string; original: Uint8ClampedArray; rendered: OfficePixels };
const cache = new WeakMap<OfficePixels, Cache>();
function unchanged(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
/** 무대용. 화면 오른쪽/아래가 양수이고, 시선은 각 축 -1~1에서만 움직인다. */
export function eyesPixels(pixels: OfficePixels, dir: OfficeFacing, dx: number, dy: number, config: OfficeEyes = eyeStore.getState()): OfficePixels {
  const { enabled, poses } = config;
  if (!enabled || pixels.w !== W || pixels.h !== H || !poses[dir]?.some(Boolean)) return pixels;
  const moves = poses[dir].map((area) => shift(area, dx, dy));
  if (!moves.some(Boolean)) return pixels;
  const offset = moves.map((move) => move ? move.x + ',' + move.y : '').join('/');
  const last = cache.get(pixels);
  // 기존 편집기가 같은 배열을 계속 수정할 수 있어 객체가 같아도 원본 픽셀까지 확인한다.
  if (last && last.config === config && last.dir === dir && last.offset === offset && unchanged(last.original, pixels.data)) return last.rendered;
  if (officePoseEmpty(pixels)) return pixels;
  const rendered = paint(pixels, moves);
  cache.set(pixels, { config, dir, offset, rendered, original: pixels.data.slice() });
  return rendered;
}
