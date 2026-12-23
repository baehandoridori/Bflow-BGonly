/**
 * 머리의 자리 — 표정과 쓰는 것을 어디에 얹을지. 순수 계산만 있다(화면 · three 를 모른다).
 *
 * 1. 서 있는 그림의 머리 상자(방향마다): 그림에서 어림한다 — 맨 위 점부터 목까지, 목이 보이지 않으면 키의 절반. 사람이 고친 방향은 그것을 쓴다.
 * 2. 움직이는 그림(걷기 · 동작)에서의 머리: 상자 안의 점이 가장 많이 맞는 자리를 사방 16점 안에서 찾는다. 조금 가려져도(흔드는 손) 찾는다.
 *    잘 맞지 않으면 다른 방향의 머리인지 본다 — 한 바퀴 도는 그림에서 모자도 함께 돈다.
 * 3. 손으로 맞춘 자리가 있는 키는 그것을 쓰고, 찾지 못한 키는 앞 키의 자리를 쓴다(그리는 화면이 그 칸에 표시한다).
 *
 * 시선의 officeEyesShift 와 다르다: 그쪽은 사용자가 잡은 눈 자리가 점까지 같아야 하고, 뒷모습과 시선을 만들지 않은 사람에게는 쓸 수 없다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { officeAnimationExposure } from './officeAnimation.ts';
import type { OfficeAnimationStore, OfficeAnimationTrack } from './officeAnimation.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { OFFICE_BODY_X, OFFICE_BODY_Y, isOfficeWide } from './officeWide.ts';

/** 서 있는 그림(32×48) 안의 네모. */
export interface OfficeHeadBox { x: number; y: number; w: number; h: number }
export type OfficeHeads = Partial<Record<OfficeFacing, OfficeHeadBox>>;
/** 이 그림에 보이는 머리: 어느 방향의 머리이고, 서 있는 그림의 그 머리에서 몇 점 옮겨 갔나. */
export interface OfficeHeadAt { dir: OfficeFacing; x: number; y: number }
/** still: 서 있는 그림 그대로 · found: 찾았다 · set: 손으로 맞췄다 · hidden: 감췄다(빈 키도) · lost: 못 찾아 앞 키의 자리를 쓴다. */
export type OfficeHeadHow = 'still' | 'found' | 'set' | 'hidden' | 'lost';
export interface OfficeHeadFound { at: OfficeHeadAt | null; how: OfficeHeadHow }

export const OFFICE_HEAD_REACH = 16;
/** 이만큼 맞으면 더 찾지 않는다 · 이만큼은 맞아야 머리로 본다. */
const SURE = 0.9, ENOUGH = 0.45;
const SHIFTS: ReadonlyArray<{ x: number; y: number }> = (() => {
  const list: { x: number; y: number }[] = [];
  for (let y = -OFFICE_HEAD_REACH; y <= OFFICE_HEAD_REACH; y++) for (let x = -OFFICE_HEAD_REACH; x <= OFFICE_HEAD_REACH; x++) list.push({ x, y });
  return list.sort((a, b) => (Math.abs(a.x) + Math.abs(a.y)) - (Math.abs(b.x) + Math.abs(b.y)));
})();

// ─── 어림 ───

/** 줄마다의 점의 수와, 점이 있는 첫 줄 · 마지막 줄(빈 그림이면 null). */
function rowsOf({ w, h, data }: OfficePixels) {
  const counts = Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) n++; return n; });
  const top = counts.findIndex((n) => n > 0);
  return top < 0 ? null : { counts, top, bottom: counts.length - 1 - [...counts].reverse().findIndex((n) => n > 0) };
}
/** 네 방향의 머리 상자를 어림한다. 목은 좁아지는 줄로 찾고, 한 방향에서라도 보이면 네 방향이 함께 쓴다(앞모습은 몸이 머리만큼 넓어 목이 안 보인다). */
export function officeHeadGuess(art: OfficeArt): OfficeHeads {
  const rows = Object.fromEntries(OFFICE_FACINGS.map((dir) => [dir, rowsOf(art[dir])])) as Record<OfficeFacing, ReturnType<typeof rowsOf>>;
  let tall = 0;
  for (const dir of OFFICE_FACINGS) {
    const row = rows[dir];
    if (!row) continue;
    const { counts, top, bottom } = row, height = bottom - top + 1;
    let widest = 0;
    for (let y = top; y <= top + height * 0.62; y++) {
      if (y - top >= height * 0.32 && counts[y] <= widest * 0.8) { tall = tall ? Math.min(tall, y - top) : y - top; break; }
      widest = Math.max(widest, counts[y]);
    }
  }
  const heads: OfficeHeads = {};
  for (const dir of OFFICE_FACINGS) {
    const row = rows[dir], { w, data } = art[dir];
    if (!row) continue;
    const { top, bottom } = row, h = Math.max(1, Math.min(tall || Math.round((bottom - top + 1) / 2), bottom - top + 1));
    let left = w, right = -1;
    for (let y = top; y < top + h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) { left = Math.min(left, x); right = Math.max(right, x); }
    heads[dir] = { x: left, y: top, w: right - left + 1, h };
  }
  return heads;
}
/** 상자의 윗변 가운데: 표정과 쓰는 것의 기준점. */
export const officeHeadAnchor = (box: OfficeHeadBox): { x: number; y: number } => ({ x: box.x + Math.floor(box.w / 2), y: box.y });

// ─── 찾기 ───

/** 머리의 점들(드문 색부터 — 틀린 자리를 빨리 알아보게). */
interface Points { x: Int16Array; y: Int16Array; color: Uint32Array }
const colors = ({ data }: OfficePixels) => new Uint32Array(data.byteOffset % 4 ? data.slice().buffer : data.buffer, data.byteOffset % 4 ? 0 : data.byteOffset, data.length / 4);
function pointsOf(pixels: OfficePixels, box: OfficeHeadBox): Points {
  const all = colors(pixels), list: { x: number; y: number; color: number }[] = [], count = new Map<number, number>();
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    if (!pixels.data[(y * pixels.w + x) * 4 + 3]) continue;
    const color = all[y * pixels.w + x];
    list.push({ x, y, color });
    count.set(color, (count.get(color) ?? 0) + 1);
  }
  list.sort((a, b) => count.get(a.color)! - count.get(b.color)!);
  return { x: Int16Array.from(list, (one) => one.x), y: Int16Array.from(list, (one) => one.y), color: Uint32Array.from(list, (one) => one.color) };
}
/** 점들이 가장 많이 맞는 자리와 맞은 몫(0~1). least 보다 적게 맞으면 null. 똑같이 맞으면 덜 옮긴 자리다. */
function match({ x, y, color }: Points, picture: OfficePixels, least: number): { x: number; y: number; share: number } | null {
  const total = color.length, { w, h } = picture, to = colors(picture), wide = isOfficeWide(picture), left = wide ? OFFICE_BODY_X : 0, up = wide ? OFFICE_BODY_Y : 0;
  let best = Math.ceil(total * least) - 1, found: { x: number; y: number } | null = null;
  if (!total) return null;
  for (const shift of SHIFTS) {
    const dx = shift.x + left, dy = shift.y + up;
    let may = total - best - 1;
    for (let i = 0; i < total && may >= 0; i++) {
      const tx = x[i] + dx, ty = y[i] + dy;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h || to[ty * w + tx] !== color[i]) may--;
    }
    if (may < 0) continue;
    best += may + 1;
    found = shift;
    if (best === total) break;
  }
  return found && { ...found, share: best / total };
}

/**
 * 한 사람의 머리 찾기. base 는 제자리에서 고치지 않는 서 있는 그림이다(render/BaeMotion.ts 의 사본) — 그림이 바뀌면 새로 만든다.
 * 찾은 답은 그림마다 기억한다(동작의 그림은 고칠 때 새 객체로 바뀐다).
 */
export class OfficeHeadFinder {
  readonly base: OfficeArt;
  private readonly guess: OfficeHeads;
  private boxes: { mine: OfficeHeads; heads: OfficeHeads } | null = null;
  private points = new Map<OfficeFacing, Points>();
  private found = new WeakMap<OfficePixels, Partial<Record<OfficeFacing, OfficeHeadAt | null>>>();

  constructor(base: OfficeArt) {
    this.base = base;
    this.guess = officeHeadGuess(base);
  }
  /** 네 방향의 머리 상자(고친 방향은 고친 대로). */
  heads(mine: OfficeHeads): OfficeHeads {
    if (this.boxes?.mine !== mine) {
      this.boxes = { mine, heads: { ...this.guess, ...mine } };
      this.points.clear();
      this.found = new WeakMap();
    }
    return this.boxes.heads;
  }
  private look(dir: OfficeFacing, picture: OfficePixels, heads: OfficeHeads, least: number) {
    const box = heads[dir];
    if (!box) return null;
    let points = this.points.get(dir);
    if (!points) this.points.set(dir, points = pointsOf(this.base[dir], box));
    return match(points, picture, least);
  }
  /** dir 쪽에 보이는 그림 하나에서 머리를 찾는다. 못 찾으면 null. */
  find(dir: OfficeFacing, picture: OfficePixels, mine: OfficeHeads): OfficeHeadAt | null {
    const heads = this.heads(mine);
    if (picture === this.base[dir]) return { dir, x: 0, y: 0 };
    let kept = this.found.get(picture);
    if (!kept) this.found.set(picture, kept = {});
    if (kept[dir] !== undefined) return kept[dir]!;
    const own = this.look(dir, picture, heads, ENOUGH);
    let at: OfficeHeadAt | null = own && { dir, x: own.x, y: own.y };
    if (!own || own.share < SURE) {
      let best = Math.max(SURE, own?.share ?? 0);
      for (const other of OFFICE_FACINGS) {
        const turned = other === dir ? null : this.look(other, picture, heads, best);
        if (turned && turned.share > (own?.share ?? 0)) { best = turned.share; at = { dir: other, x: turned.x, y: turned.y }; }
      }
    }
    return kept[dir] = at;
  }
  /** 동작의 한 칸에 보이는 머리. */
  at(animation: OfficeAnimationStore, clip: number, dir: OfficeFacing, frame: number, mine: OfficeHeads): OfficeHeadFound {
    const slot = animation.getState().slots[clip];
    return this.keyed(animation.track(clip, dir, this.base), Math.min(frame, (slot?.length ?? 1) - 1), dir, mine);
  }
  private keyed(track: OfficeAnimationTrack, frame: number, dir: OfficeFacing, mine: OfficeHeads): OfficeHeadFound {
    const key = officeAnimationExposure(track, frame);
    if (key < 0) return { at: { dir, x: 0, y: 0 }, how: 'still' };
    const picture = track[key];
    if (!picture) return { at: null, how: 'hidden' };
    if (picture.head !== undefined) return picture.head ? { at: { dir, ...picture.head }, how: 'set' } : { at: null, how: 'hidden' };
    const at = this.find(dir, picture, mine);
    if (at) return { at, how: 'found' };
    // 빈 키는 건너뛰고 그 앞의 그림을 본다.
    let before = officeAnimationExposure(track, key - 1);
    while (before >= 0 && !track[before]) before = officeAnimationExposure(track, before - 1);
    return { at: before < 0 ? { dir, x: 0, y: 0 } : this.keyed(track, before, dir, mine).at, how: 'lost' };
  }
}
