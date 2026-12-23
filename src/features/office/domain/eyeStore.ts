/**
 * 계정별 눈 레이어. 옷장과 원본 캐릭터 그림은 읽기만 한다.
 * 바꿀 때마다 이 PC 에 바로 적는다. 쓰지 못하면(failed: 'write') 화면의 '다시 저장'이 다시 쓰고, 읽지 못하면(failed: 'read')
 * 읽지 못한 저장본을 덮어쓰지 않는다 — '처음으로'(reset)만 그것 대신 새로 시작한다.
 * 되돌리기는 50단계(바꾸기 전의 네 방향 통째를 참조로 기억한다). 막대를 끄는 동안처럼 이어진 바꿈은 한 단계로 모은다(group).
 * 움직이는 그림(동작) 위의 눈은 officeEyesShift 가 머리가 옮겨 간 만큼 함께 옮긴다 — 찾지 못하면 그 그림에는 그리지 않는다.
 * 넓은 그림(64×64 — domain/officeWide.ts)이면 몸의 자리(가운데 아래)만큼 옮겨 찾고 그린다. 옮긴 만큼(EyeOffset)은 늘 몸을 기준으로 센다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { fillOfficeRect } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H as H, OFFICE_SPRITE_W as W, officePoseEmpty } from './officeSprite.ts';
import { officeKitNoteEdit } from './officeKitEdits.ts';
import { OFFICE_BODY_X, OFFICE_BODY_Y, isOfficeWide } from './officeWide.ts';

export type EyeArea = {
  x: number; y: number; w: number; h: number;
  /** 영역 안에서의 (y * w + x) → 눈동자의 색. */
  pupil: Record<number, string>;
  rangeX: number; rangeY: number;
  fill: string | null;
};
export type EyePair = [EyeArea | null, EyeArea | null];
export type OfficeEyes = { enabled: boolean; poses: Record<OfficeFacing, EyePair> };
/** 무엇이 실패했나: 읽기면 '처음으로', 쓰기면 '다시 저장'이 푼다. */
export type OfficeEyesFailure = 'read' | 'write';
type State = OfficeEyes & { rev: number; error: string; failed?: OfficeEyesFailure };
/** 되돌리기로 돌아간 곳(방향과 눈). */
export type OfficeEyesPlace = { dir: OfficeFacing; index: 0 | 1 };
type EyeStep = { poses: OfficeEyes['poses']; at: OfficeEyesPlace };
export const OFFICE_EYES_UNDO_LIMIT = 50;
export const OFFICE_EYES_READ_ERROR = '저장해 둔 시선을 읽지 못했어요. 읽지 못한 것은 그대로 두었어요 — ‘처음으로’를 두 번 누르면 그것 대신 새로 시작해요.';
export const OFFICE_EYES_SYNC_ERROR = '다른 창에서 바꾼 시선을 읽지 못했어요. ‘처음으로’를 두 번 누르면 새로 시작해요.';
export const OFFICE_EYES_WRITE_ERROR = '시선을 이 PC에 저장하지 못했어요. ‘다시 저장’을 눌러 주세요. 저장하지 못한 채 앱을 끄거나 사무실 새 창을 닫으면 방금 바꾼 시선이 사라져요.';
const KEY = 'bflow:office-eyes:1';
/** 그 계정의 시선이 이 PC 의 저장소에 있는 열쇠(계정 맞추기 — domain/officeKitLocal.ts 가 같은 것을 읽는다). */
export const officeEyesKey = (account: string) => KEY + ':' + account;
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

/** 저장 공간: 앱에서는 이 PC 의 저장 공간(localStorage), 시험에서는 넘겨 준 것. */
type EyeStorage = Pick<Storage, 'getItem' | 'setItem'>;
const browserStorage = (): EyeStorage | null => (typeof window === 'undefined' ? null : window.localStorage);

export class EyeStore {
  private state: State = { ...defaults(), rev: 0, error: '' };
  private unreadable = false;
  private listeners = new Set<() => void>();
  private key = KEY;
  private past: EyeStep[] = [];
  private future: EyeStep[] = [];
  /** 마지막 기록의 묶음 이름(막대를 끄는 동안의 바꿈들은 같은 이름으로 와서 한 단계가 된다). */
  private group = '';
  private readonly storage: () => EyeStorage | null;
  selectAccount(id: string) {
    const key = KEY + ':' + id;
    if (this.key === key) return;
    this.key = key;
    this.unreadable = false;
    this.forget();
    try { this.update(decodeOfficeEyes(this.storage()?.getItem(key) ?? null)); }
    catch { this.unreadable = true; this.update(defaults(), OFFICE_EYES_READ_ERROR, 'read'); }
  }
  constructor(storage?: EyeStorage | null) {
    this.storage = storage === undefined ? browserStorage : () => storage;
    if (!this.storage()) return;
    try { this.state = { ...decodeOfficeEyes(this.storage()!.getItem(this.key)), rev: 0, error: '' }; }
    catch { this.unreadable = true; this.state = { ...this.state, error: OFFICE_EYES_READ_ERROR, failed: 'read' }; }
  }
  readonly getState = () => this.state;
  readonly subscribe = (fn: () => void) => {
    if (!this.listeners.size && typeof window !== 'undefined') {
      window.addEventListener('storage', this.sync);
      try {
        const config = decodeOfficeEyes(this.storage()?.getItem(this.key) ?? null);
        // 다시 읽혔다: 전에 읽지 못했어도 이제는 덮어써도 된다.
        this.unreadable = false;
        this.forget();
        this.state = { ...config, rev: this.state.rev + 1, error: '' };
      } catch {
        // 읽지 못한 저장본은 '처음으로' 전에는 덮어쓰지 않는다.
        this.unreadable = true;
        this.state = { ...this.state, rev: this.state.rev + 1, error: OFFICE_EYES_READ_ERROR, failed: 'read' };
      }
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
      this.forget();
      this.update(next);
    } catch { this.unreadable = true; this.update(this.state, OFFICE_EYES_SYNC_ERROR, 'read'); }
  };
  private update({ enabled, poses }: OfficeEyes, error = '', failed?: OfficeEyesFailure) {
    this.state = { enabled, poses, error, ...(failed ? { failed } : {}), rev: this.state.rev + 1 };
    for (const fn of this.listeners) fn();
  }
  private commit({ enabled, poses }: OfficeEyes) {
    if (this.unreadable) return false;
    try {
      const storage = this.storage();
      if (!storage) throw new Error('저장 공간이 없어요.');
      storage.setItem(this.key, JSON.stringify({ enabled, poses }));
      // 계정 맞추기가 둘 다 고쳐졌을 때 늦은 쪽을 고르는 데 쓴다(domain/officeKitEdits.ts).
      officeKitNoteEdit(storage, this.key);
      this.unreadable = false;
      this.update({ enabled, poses });
      return true;
    } catch {
      this.update({ enabled, poses }, OFFICE_EYES_WRITE_ERROR, 'write');
      return false;
    }
  }
  private forget() { this.past = []; this.future = []; this.group = ''; }
  private remember(at: OfficeEyesPlace, group: string) {
    if (group && group === this.group) return;
    this.past.push({ poses: this.state.poses, at });
    if (this.past.length > OFFICE_EYES_UNDO_LIMIT) this.past.shift();
    this.future = [];
    this.group = group;
  }
  canUndo() { return !this.unreadable && this.past.length > 0; }
  canRedo() { return !this.unreadable && this.future.length > 0; }
  /** 마지막 바꿈을 되돌린다(켜고 끄기는 기록하지 않는다). 되돌린 곳을, 없으면 null 을 돌려준다. */
  undo(): OfficeEyesPlace | null { return this.travel(this.past, this.future); }
  redo(): OfficeEyesPlace | null { return this.travel(this.future, this.past); }
  private travel(from: EyeStep[], to: EyeStep[]) {
    const step = from.at(-1);
    if (!step || this.unreadable) return null;
    from.pop();
    to.push({ poses: this.state.poses, at: step.at });
    if (to.length > OFFICE_EYES_UNDO_LIMIT) to.shift();
    this.group = '';
    this.commit({ ...this.state, poses: step.poses });
    return step.at;
  }
  setEnabled(enabled: boolean) { return this.commit({ ...this.state, enabled }); }
  /** group: 막대를 끄는 동안처럼 이어서 오는 바꿈의 묶음 이름. 앞의 기록과 같으면 새로 기록하지 않는다. */
  setArea(dir: OfficeFacing, index: 0 | 1, eye: EyeArea | null, group = '') {
    const pair: EyePair = [...this.state.poses[dir]];
    if (eye && pair[1 - index] && eyesOverlap(eye, pair[1 - index]!)) return false;
    if (this.unreadable) return false;
    this.remember({ dir, index }, group);
    pair[index] = eye;
    return this.commit({ ...this.state, poses: { ...this.state.poses, [dir]: pair } });
  }
  /** 쓰지 못한 것을 다시 쓴다(화면의 '다시 저장'). 읽지 못한 상태에서는 아무것도 하지 않는다. */
  save() { return this.commit(this.state); }
  /**
   * 처음으로: 네 방향을 모두 비우고 끈다. 되돌릴 수 없다(기록도 비운다) — 읽지 못한 저장본도 이것으로만 덮어쓴다.
   * 두 번 눌러 고른 일이라 읽지 못한 저장본을 지키던 막음은 쓰기에 앞서 푼다: 쓰기마저 실패하면 보통의 '쓰지 못함'으로 남아
   * '다시 저장'이 처음 상태를 다시 쓰고 시선도 다시 그릴 수 있다(예전에는 둘 다 말없이 막혔다).
   */
  reset() {
    if (this.unreadable) { this.unreadable = false; this.forget(); }
    const done = this.commit(defaults());
    if (done) this.forget();
    return done;
  }
  /** 그 계정에 아직 적지 못한 바꿈이 있다(그동안은 계정과 맞추지 않는다 — 다시 저장이 먼저다). */
  unsaved(account: string) { return officeEyesKey(account) === this.key && this.state.failed === 'write'; }
  /**
   * 계정 맞추기(domain/officeKitSync.ts)가 이 PC 의 저장본을 raw 로 바꾼다. 지금 보고 있는 계정이면 다시 읽고 되돌리기 기록을 비운다
   * (다른 PC 의 것 위로 이 PC 의 옛 기록을 되돌리지 않게 — 다른 창이 바꿨을 때와 같다). 고친 때는 적지 않는다(부른 쪽이 서버의 것으로 적는다).
   * 모양이 틀렸거나, 적지 못한 바꿈이 있거나, 쓰지 못했으면 false — 아무것도 바뀌지 않는다.
   */
  adopt(account: string, raw: string): boolean {
    const key = officeEyesKey(account), mine = key === this.key, storage = this.storage();
    if (!storage || this.unsaved(account)) return false;
    let next: OfficeEyes;
    try { next = decodeOfficeEyes(raw); } catch { return false; }
    try { storage.setItem(key, raw); } catch { return false; }
    if (mine) { this.unreadable = false; this.forget(); this.update(next); }
    return true;
  }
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
/** 눈을 그림 위에 그린다. at: 머리가 서 있는 그림에서 옮겨 간 만큼(동작의 그림 — officeEyesShift). */
function paint(source: OfficePixels, moves: Moved[], at: EyeOffset = STILL) {
  if (!moves.some(Boolean)) return source;
  const out = { w: source.w, h: source.h, data: source.data.slice() }, body = bodyAt(source);
  for (const move of moves) {
    if (!move) continue;
    const { area, x, y } = move, left = area.x + at.x + body.x, top = area.y + at.y + body.y;
    if (area.fill) fillOfficeRect(out, area.fill, left, top, area.w, area.h);
    for (const k in area.pupil) {
      fillOfficeRect(out, area.pupil[+k], left + (+k % area.w) + x, top + Math.floor(+k / area.w) + y, 1, 1);
    }
  }
  return out;
}
export function previewEyes(pixels: OfficePixels, pair: EyePair, dx: number, dy: number) {
  return paint(pixels, pair.map((area) => shift(area, dx, dy)));
}

/** 서 있는 그림에서 머리가 옮겨 간 점의 수(오른쪽 · 아래가 양수). */
export type EyeOffset = { x: number; y: number };
const STILL: EyeOffset = Object.freeze({ x: 0, y: 0 }), WIDE: EyeOffset = Object.freeze({ x: OFFICE_BODY_X, y: OFFICE_BODY_Y });
/** 그림 안에서 몸(32×48)이 시작하는 자리. */
const bodyAt = (pixels: OfficePixels) => (isOfficeWide(pixels) ? WIDE : STILL);
/** 찾아보는 거리: 기본 동작(점프 6점 · 흔들기 4점 · 인사 8점)보다 조금 넉넉하게. */
const REACH_X = 8, REACH_Y = 10;
const SHIFTS: readonly EyeOffset[] = (() => {
  const list: EyeOffset[] = [];
  for (let y = -REACH_Y; y <= REACH_Y; y++) for (let x = -REACH_X; x <= REACH_X; x++) list.push({ x, y });
  return list.sort((a, b) => (Math.abs(a.x) + Math.abs(a.y)) - (Math.abs(b.x) + Math.abs(b.y)));
})();
type ShiftCache = { base: OfficePixels; pair: EyePair; baseData: Uint8ClampedArray; frameData: Uint8ClampedArray; at: EyeOffset | null };
const shifts = new WeakMap<OfficePixels, ShiftCache>();
/**
 * 동작의 한 그림(frame)에서 눈을 어디에 그릴지: 두 눈의 자리(둘을 함께 두른 네모에 사방 한 점씩 더)가 서 있는 그림(base)의 그 자리를
 * 그대로 옮겨 놓은 것이면 그 옮긴 만큼을, 아니면 null(그 그림에는 눈을 그리지 않는다 — 뒤돈 그림 · 얼굴을 다시 그린 키 · 크게 숙여
 * 얼굴이 눌린 그림). 숨쉬기 · 점프 · 흔들기처럼 머리가 통째로 옮겨 가는 그림은 늘 찾으므로 서 있는 동안 눈이 깜빡이지 않고,
 * 눈 둘레 밖(옷 · 머리 끝)만 고친 키에도 눈은 그대로 그린다. 가까운 옮김부터 본다.
 * 순수 함수다(같은 그림이면 기억해 둔 답을 쓴다 — 그림을 제자리에서 고쳐도 점까지 확인한다).
 */
export function officeEyesShift(base: OfficePixels, frame: OfficePixels, pair: EyePair): EyeOffset | null {
  if (frame === base) return STILL;
  if (!isOfficeWide(frame) && (frame.w !== base.w || frame.h !== base.h)) return null;
  const areas = pair.filter((area): area is EyeArea => !!area);
  if (!areas.length) return STILL;
  const last = shifts.get(frame);
  if (last && last.base === base && last.pair === pair && unchanged(last.frameData, frame.data) && unchanged(last.baseData, base.data)) return last.at;
  const top = Math.max(0, Math.min(...areas.map((area) => area.y)) - 1);
  const bottom = Math.min(base.h - 1, Math.max(...areas.map((area) => area.y + area.h - 1)) + 1);
  const left = Math.max(0, Math.min(...areas.map((area) => area.x)) - 1);
  const right = Math.min(base.w - 1, Math.max(...areas.map((area) => area.x + area.w - 1)) + 1);
  const { w } = base, body = bodyAt(frame), from = base.data, to = frame.data;
  const fits = ({ x: dx, y: dy }: EyeOffset) => {
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      const i = (y * w + x) * 4, tx = x + dx + body.x, ty = y + dy + body.y;
      if (tx < 0 || ty < 0 || tx >= frame.w || ty >= frame.h) {
        // 그림 밖으로 나간 점: 서 있는 그림에서도 비어 있어야 한다.
        if (from[i + 3]) return false;
        continue;
      }
      const j = (ty * frame.w + tx) * 4;
      if (from[i] !== to[j] || from[i + 1] !== to[j + 1] || from[i + 2] !== to[j + 2] || from[i + 3] !== to[j + 3]) return false;
    }
    return true;
  };
  const at = SHIFTS.find(fits) ?? null;
  shifts.set(frame, { base, pair, baseData: base.data.slice(), frameData: frame.data.slice(), at });
  return at;
}

type Cache = { config: OfficeEyes; dir: OfficeFacing; offset: string; original: Uint8ClampedArray; rendered: OfficePixels };
/** 그림마다 최근 둘: 어항을 보는 동안에는 사무실(그 방향의 시선)과 어항에 비친 모습(뒤집힌 시선)이 같은 그림을 번갈아 묻는다. */
const cache = new WeakMap<OfficePixels, Cache[]>();
function unchanged(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
const eyesMoves = (dir: OfficeFacing, dx: number, dy: number, { enabled, poses }: OfficeEyes) => (enabled ? poses[dir].map((area) => shift(area, dx, dy)) : []);
const movesMark = (moves: Moved[]) => moves.map((move) => move ? move.x + ',' + move.y : '').join('/');
/** 이 시선에서 두 눈이 놓이는 자리(그릴 눈이 없으면 ''). 눈이 실제로 옮겨 갔는지 볼 때 쓴다. */
export function officeEyesMark(dir: OfficeFacing, dx: number, dy: number, config: OfficeEyes): string {
  const moves = eyesMoves(dir, dx, dy, config);
  return moves.some(Boolean) ? movesMark(moves) : '';
}
/**
 * 무대용. 화면 오른쪽/아래가 양수이고, 시선은 각 축 -1~1에서만 움직인다.
 * at: 머리가 서 있는 그림에서 옮겨 간 만큼(동작의 그림이면 officeEyesShift 의 답). 주지 않으면 서 있는 그림 그대로의 자리다.
 */
export function eyesPixels(pixels: OfficePixels, dir: OfficeFacing, dx: number, dy: number, config: OfficeEyes = eyeStore.getState(), at: EyeOffset = STILL): OfficePixels {
  if ((pixels.w !== W || pixels.h !== H) && !isOfficeWide(pixels)) return pixels;
  const moves = eyesMoves(dir, dx, dy, config);
  if (!moves.some(Boolean)) return pixels;
  const offset = movesMark(moves) + '@' + at.x + ',' + at.y, kept = cache.get(pixels) ?? [];
  // 기존 편집기가 같은 배열을 계속 수정할 수 있어 객체가 같아도 원본 픽셀까지 확인한다.
  const last = kept.find((one) => one.config === config && one.dir === dir && one.offset === offset);
  if (last && unchanged(last.original, pixels.data)) return last.rendered;
  if (officePoseEmpty(pixels)) return pixels;
  const rendered = paint(pixels, moves, at);
  cache.set(pixels, [{ config, dir, offset, rendered, original: pixels.data.slice() }, ...kept.filter((one) => one !== last)].slice(0, 2));
  return rendered;
}
