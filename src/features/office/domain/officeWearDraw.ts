/**
 * 표정과 쓰는 것을 그리는 화면의 계산(ui/OfficeWearTab.tsx) — 그림판에 여는 그림, 보관하는 그림, 눈 감기 만들기, 기본 그림에서 떼어 오기.
 * 순수 계산만 있다. 그림은 모두 64×64 넓은 그림이고, 머리 상자는 서 있는 그림(32×48) 안의 네모다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { EyePair } from './eyeStore.ts';
import { officeHeadAnchor, officeHeadGuess } from './officeHead.ts';
import type { OfficeHeadBox, OfficeHeads } from './officeHead.ts';
import { cloneOfficePixels, officeHexToRgba, officePixelsBlank } from './officePixelEdit.ts';
import type { OfficePixelRect } from './officePixelEdit.ts';
import { createOfficePixels, mirrorOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H, OFFICE_SPRITE_W } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import type { OfficeWearStore } from './officeWear.ts';
import { OFFICE_FACE_DIRS } from './officeWearDoc.ts';
import type { OfficeWearArt, OfficeWearPicture } from './officeWearDoc.ts';
import { OFFICE_BODY_X, OFFICE_BODY_Y, OFFICE_WIDE } from './officeWide.ts';

/** 머리 둘레를 보이는 정사각형(넓은 그림의 자리). margin: 머리에서 사방으로 몇 점까지. */
export function officeHeadView(box: OfficeHeadBox, margin: number): OfficePixelRect {
  const side = Math.min(OFFICE_WIDE, Math.max(box.w, box.h) + margin * 2);
  const from = (start: number, size: number) => Math.max(0, Math.min(OFFICE_WIDE - side, start + Math.floor((size - side) / 2)));
  return { x: from(OFFICE_BODY_X + box.x, box.w), y: from(OFFICE_BODY_Y + box.y, box.h), w: side, h: side };
}
/** 보관한 그림이 이 머리에 놓이는 모습(그림판에 여는 새 그림). 없으면 빈 그림이다. */
export function officeWearOpened(one: OfficeWearPicture | undefined, box: OfficeHeadBox): OfficePixels {
  const out = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE);
  if (!one) return out;
  const anchor = officeHeadAnchor(box), dx = anchor.x - one.x, dy = anchor.y - one.y, { data } = one.pixels;
  if (!dx && !dy) { out.data.set(data); return out; }
  for (let y = Math.max(0, -dy); y < Math.min(OFFICE_WIDE, OFFICE_WIDE - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(OFFICE_WIDE, OFFICE_WIDE - dx); x++) {
    const i = (y * OFFICE_WIDE + x) * 4;
    if (data[i + 3]) out.data.set(data.subarray(i, i + 4), ((y + dy) * OFFICE_WIDE + x + dx) * 4);
  }
  return out;
}
/** 그림판의 그림을 보관할 꼴로(베낀다). 점이 하나도 없으면 null. */
export const officeWearKept = (pixels: OfficePixels, box: OfficeHeadBox): OfficeWearPicture | null => (officePixelsBlank(pixels) ? null : { pixels: cloneOfficePixels(pixels), ...officeHeadAnchor(box) });
/** 옆모습을 뒤집어 반대쪽에 두는 꼴. */
export const officeWearTwin = (pixels: OfficePixels, box: OfficeHeadBox): OfficeWearPicture | null => officeWearKept(mirrorOfficePixels(pixels), box);

// ─── 눈 감기 ───

const colorAt = ({ w, data }: OfficePixels, x: number, y: number) => { const i = (y * w + x) * 4; return data[i + 3] ? (data[i] << 16) | (data[i + 1] << 8) | data[i + 2] : -1; };
const light = (color: number) => (color >> 16) + ((color >> 8) & 255) + (color & 255);
function most(colors: readonly number[]): number {
  const count = new Map<number, number>();
  for (const color of colors) if (color >= 0) count.set(color, (count.get(color) ?? 0) + 1);
  return [...count].reduce((best, one) => (one[1] > best[1] ? one : best), [-1, 0])[0];
}
/** 속눈썹 줄의 색: 눈에 쓴 색이 살색과 거의 같으면 이 색이다. */
const LASH = 0x2f2a35;
/** 시선 탭에서 잡아 둔 눈 자리로 만든 '눈 감기' 그림: 눈 자리를 둘레의 색으로 덮고 줄 하나를 긋는다. 눈 자리가 있는 방향에만 있다. */
export function officeClosedEyes(art: OfficeArt, poses: Record<OfficeFacing, EyePair>, heads: OfficeHeads): OfficeWearArt {
  const out: OfficeWearArt = {};
  for (const dir of OFFICE_FACE_DIRS) {
    const areas = poses[dir].flatMap((area) => (area ? [area] : [])), box = heads[dir], base = art[dir];
    if (!areas.length || !box) continue;
    const pixels = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE), eye = (x: number, y: number) => areas.some((area) => x >= area.x && y >= area.y && x < area.x + area.w && y < area.y + area.h);
    for (const area of areas) {
      const around: number[] = [], inside: number[] = Object.values(area.pupil).map((hex) => parseInt(hex.slice(1), 16));
      for (let y = Math.max(0, area.y - 1); y <= Math.min(base.h - 1, area.y + area.h); y++) for (let x = Math.max(0, area.x - 1); x <= Math.min(base.w - 1, area.x + area.w); x++) (eye(x, y) ? inside : around).push(colorAt(base, x, y));
      const skin = most(around), dark = inside.filter((color) => color >= 0).reduce((low, color) => (light(color) < light(low) ? color : low), 0xffffff);
      const lash = skin < 0 || light(skin) - light(dark) > 150 ? dark : LASH, line = area.y + Math.floor(area.h * 0.6);
      for (let y = area.y; y < area.y + area.h; y++) for (let x = area.x; x < area.x + area.w; x++) {
        const color = y === line ? lash : skin;
        if (color < 0 || colorAt(base, x, y) < 0) continue;
        pixels.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], ((y + OFFICE_BODY_Y) * OFFICE_WIDE + x + OFFICE_BODY_X) * 4);
      }
    }
    const kept = officeWearKept(pixels, box);
    if (kept) out[dir] = kept;
  }
  return out;
}
/** 눈 감기를 만들 수 있나(앞 · 옆 가운데 눈 자리를 잡아 둔 방향이 있나). */
export const officeHasEyes = (poses: Record<OfficeFacing, EyePair>): boolean => OFFICE_FACE_DIRS.some((dir) => poses[dir].some(Boolean));

// ─── 기본 그림에서 떼어 오기 ───

/** 방향마다 고른 점(32×48, 1 이면 골랐다). */
export type OfficeTearMarks = Partial<Record<OfficeFacing, Uint8Array>>;
/** 네모 안(끄는 선이면 그 둘레)의 점을 고르거나 뺀 새 표. 그림이 없는 점은 고르지 않는다. */
export function officeTearMark(marks: Uint8Array | undefined, base: OfficePixels, { x, y, w, h }: OfficePixelRect, on: boolean): Uint8Array {
  const next = marks ? marks.slice() : new Uint8Array(OFFICE_SPRITE_W * OFFICE_SPRITE_H);
  for (let py = Math.max(0, y); py < Math.min(OFFICE_SPRITE_H, y + h); py++) for (let px = Math.max(0, x); px < Math.min(OFFICE_SPRITE_W, x + w); px++) {
    const at = py * OFFICE_SPRITE_W + px;
    next[at] = on && base.data[at * 4 + 3] ? 1 : 0;
  }
  return next;
}
export const officeTearCount = (marks: Uint8Array | undefined): number => (marks ? marks.reduce((sum, one) => sum + one, 0) : 0);
/** 고른 점을 쓰는 것으로 옮긴다: 그 점이 빠진 기본 그림과, 그 점이 얹힌(있던 그림 위에) 쓰는 것 그림. 고른 것이 없는 방향은 그대로다. */
export function officeTorn(art: OfficeArt, marks: OfficeTearMarks, had: OfficeWearArt, heads: OfficeHeads): { art: OfficeArt; on: OfficeWearArt } {
  const rest = { ...art }, on: OfficeWearArt = {};
  for (const dir of OFFICE_FACINGS) {
    const mark = marks[dir], box = heads[dir];
    if (!mark || !box || !officeTearCount(mark)) continue;
    const from = art[dir], left = cloneOfficePixels(from), piece = officeWearOpened(had[dir], box);
    for (let i = 0; i < mark.length; i++) {
      if (!mark[i] || !from.data[i * 4 + 3]) continue;
      piece.data.set(from.data.subarray(i * 4, i * 4 + 4), ((Math.floor(i / OFFICE_SPRITE_W) + OFFICE_BODY_Y) * OFFICE_WIDE + i % OFFICE_SPRITE_W + OFFICE_BODY_X) * 4);
      left.data.fill(0, i * 4, i * 4 + 4);
    }
    const kept = officeWearKept(piece, box);
    if (!kept) continue;
    rest[dir] = left;
    on[dir] = kept;
  }
  return { art: rest, on };
}
/** 고른 점에 덧칠한 넓은 그림(고르는 화면). */
export function officeTearShown(mark: Uint8Array | undefined, hex: string): OfficePixels {
  const out = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE), color = officeHexToRgba(hex);
  if (mark) for (let i = 0; i < mark.length; i++) if (mark[i]) out.data.set(color, ((Math.floor(i / OFFICE_SPRITE_W) + OFFICE_BODY_Y) * OFFICE_WIDE + i % OFFICE_SPRITE_W + OFFICE_BODY_X) * 4);
  return out;
}

// ─── 머리 상자 지키기 ───

/**
 * 표정과 쓰는 것은 머리 상자에 맞춰 놓이고, 고치지 않은 상자는 그림에서 어림한다. 그래서 머리 위에 점 하나만 더 그려도 얼굴이 따라 올라간다.
 * 만들어 둔 것이 있는 사람이 캐릭터를 고치면, 고치기 앞의 상자를 그 옷의 것으로 못 박아 그 자리에 그대로 있게 한다.
 */
export class OfficeHeadPins {
  private readonly wear: OfficeWearStore;
  private readonly outfit: () => string;
  private before: { outfit: string; heads: OfficeHeads };
  private mine = false;
  constructor(wear: OfficeWearStore, outfit: () => string, art: OfficeArt) {
    this.wear = wear;
    this.outfit = outfit;
    this.before = { outfit: outfit(), heads: officeHeadGuess(art) };
  }
  /** 여기서 그린 것을 그림 보관함에 알리는 동안이다(received 가 이것을 받은 그림으로 여기지 않게). */
  drawing(work: () => void): void { this.mine = true; try { work(); } finally { this.mine = false; } }
  /** 그림 보관함의 캐릭터가 바뀌었다. 여기서 그린 것이 아니면(다른 PC 에서 왔다) 그 그림에서 새로 시작한다. */
  received(art: OfficeArt): void { if (!this.mine) this.before = { outfit: this.outfit(), heads: officeHeadGuess(art) }; }
  /** 캐릭터 그림을 고쳤다(한 획이 끝날 때마다). 옷을 갈아입은 것이면 그 옷에서 새로 시작한다. */
  edited(art: OfficeArt): void {
    const outfit = this.outfit();
    if (outfit === this.before.outfit) this.wear.pin(this.before.heads);
    this.before = { outfit, heads: officeHeadGuess(art) };
  }
}

/** 캐릭터 네 방향의 사본(그림은 제자리에서 고쳐진다). */
export const officeArtCopy = (art: OfficeArt): OfficeArt => ({ D: cloneOfficePixels(art.D), U: cloneOfficePixels(art.U), L: cloneOfficePixels(art.L), R: cloneOfficePixels(art.R) });
export const officeArtEqual = (a: OfficeArt, b: OfficeArt): boolean => OFFICE_FACINGS.every((dir) => a[dir].data.length === b[dir].data.length && a[dir].data.every((one, i) => one === b[dir].data[i]));
