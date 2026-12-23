/**
 * 몸(기본 그림 · 걷는 그림 · 동작) 위에 표정과 쓰는 것을 얹는다. 순수 계산만 있다 — 사무실 · 어항 · 얼굴 그림 · 게임방이 같은 것을 부른다.
 *
 * 겹치는 차례는 아래부터 몸 → 시선 → 표정 → 쓰는 것이고, 쓰는 것끼리는 목록의 뒤쪽이 위다. 시선까지 얹은 그림을 받는다.
 * 얹을 것이 하나도 없으면 받은 그림을 그대로(같은 객체로) 돌려준다 — 표정 · 모자를 만들지 않은 사람의 화면은 점까지 예전과 같다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeWearNow } from '../../../shared/officeActs.ts';
import { officeAnimationExposure } from './officeAnimation.ts';
import type { OfficeAnimationSlot } from './officeAnimation.ts';
import { officeHeadAnchor, officeHeadGuess } from './officeHead.ts';
import type { OfficeHeadAt, OfficeHeads } from './officeHead.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import type { OfficeWearDoc, OfficeWearPicture } from './officeWearDoc.ts';
import { OFFICE_NO_WEAR } from './officeWearDoc.ts';
import { OFFICE_BODY_Y, OFFICE_WIDE, officeNarrow, officeTrim, officeWiden } from './officeWide.ts';

/** 한 사람의 표정과 쓰는 것: 그림들 · 지금 고른 것 · 지금 옷에서 고친 머리 상자. */
export interface OfficeWorn { doc: OfficeWearDoc; now: OfficeWearNow; heads: OfficeHeads }
export const OFFICE_BARE: OfficeWearNow = Object.freeze({ face: '', gear: [] });
export const OFFICE_UNWORN: OfficeWorn = Object.freeze({ doc: OFFICE_NO_WEAR, now: OFFICE_BARE, heads: {} });

/** 쓰는 것 하나의 상태: 쓰고 있다 '+' · 벗었다 '-' · 빼 두었다 ''. */
export const officeGearState = ({ gear }: OfficeWearNow, id: string): '+' | '-' | '' => { const one = gear.find((state) => state.slice(1) === id); return one ? (one[0] as '+' | '-') : ''; };
/** 하나의 상태만 바꾼 것. 차례는 그대로 둔다(같은 상태면 같은 객체). */
export function officeGearSet(now: OfficeWearNow, id: string, state: '+' | '-' | ''): OfficeWearNow {
  if (officeGearState(now, id) === state) return now;
  const gear = now.gear.flatMap((one) => (one.slice(1) !== id ? [one] : state ? [state + id] : []));
  return { ...now, gear: state && !now.gear.some((one) => one.slice(1) === id) ? [...gear, state + id] : gear };
}
/** 동작의 이 칸에서 무엇을 짓고 쓰나. 줄이 없으면(걷기 · 서 있기) 지금 고른 것 그대로다. */
export function officeWearIn(now: OfficeWearNow, slot: Pick<OfficeAnimationSlot, 'face' | 'gear'> | null | undefined, frame: number): OfficeWearNow {
  let next = now;
  const at = slot?.face ? officeAnimationExposure(slot.face, frame) : -1, on = slot?.gear ? officeAnimationExposure(slot.gear, frame) : -1;
  if (at >= 0 && slot!.face![at] !== '*' && slot!.face![at] !== now.face) next = { ...next, face: slot!.face![at] };
  const gear = on >= 0 ? slot!.gear![on] : '*';
  return gear === '*' ? next : officeGearSet(next, gear.slice(1), gear[0] as '+' | '-');
}

/** 넓은 그림 한 장과, 넓은 판 위에서 옮길 만큼. */
interface Layer { pixels: OfficePixels; x: number; y: number }
/** 이 머리에 얹을 그림들(아래부터). heads: 네 방향의 머리 상자 — domain/officeHead.ts 의 OfficeHeadFinder.heads. */
export function officeWearLayers({ doc }: OfficeWorn, wear: OfficeWearNow, at: OfficeHeadAt | null, heads: OfficeHeads): Layer[] {
  const box = at && heads[at.dir];
  if (!at || !box) return [];
  const anchor = officeHeadAnchor(box), layers: Layer[] = [];
  const put = (one: OfficeWearPicture | undefined) => { if (one) layers.push({ pixels: one.pixels, x: anchor.x + at.x - one.x, y: anchor.y + at.y - one.y }); };
  if (wear.face) put(doc.faces.find((face) => face.id === wear.face)?.art[at.dir]);
  if (wear.gear.length) for (const gear of doc.gears) { const state = officeGearState(wear, gear.id); if (state) put((state === '+' ? gear.on : gear.off)[at.dir]); }
  return layers;
}

const kept = new WeakMap<OfficePixels, { layers: Layer[]; pixels: OfficePixels }[]>();
const sameLayers = (a: Layer[], b: Layer[]) => a.length === b.length && a.every((one, n) => one.pixels === b[n].pixels && one.x === b[n].x && one.y === b[n].y);
/** 그림 위에 차례로 얹은 새 그림(몸 밖에 그린 것이 있을 때만 64×64). 얹을 것이 없으면 받은 그림 그대로다. 제자리에서 고치지 않는 그림만 받는다(답을 기억한다). */
export function officeLayered(pixels: OfficePixels, layers: Layer[]): OfficePixels {
  if (!layers.length) return pixels;
  const known = kept.get(pixels) ?? [], last = known.find((one) => sameLayers(one.layers, layers));
  if (last) return last.pixels;
  const wide = officeWiden(pixels), out = { w: OFFICE_WIDE, h: OFFICE_WIDE, data: wide === pixels ? wide.data.slice() : wide.data };
  for (const { pixels: { data }, x: dx, y: dy } of layers) {
    for (let y = Math.max(0, -dy); y < Math.min(OFFICE_WIDE, OFFICE_WIDE - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(OFFICE_WIDE, OFFICE_WIDE - dx); x++) {
      const i = (y * OFFICE_WIDE + x) * 4;
      if (!data[i + 3]) continue;
      const j = ((y + dy) * OFFICE_WIDE + x + dx) * 4;
      out.data[j] = data[i]; out.data[j + 1] = data[i + 1]; out.data[j + 2] = data[i + 2]; out.data[j + 3] = data[i + 3];
    }
  }
  const done = officeTrim(out);
  kept.set(pixels, [{ layers, pixels: done }, ...known].slice(0, 4));
  return done;
}

/** 이 그림들이 몸의 맨 위보다 올라가는 점의 수(이름표 · 말풍선이 그만큼 비킨다). */
export function officeLayersRise(layers: readonly Layer[]): number {
  let rise = 0;
  for (const { pixels, y } of layers) { const top = topOf(pixels); if (top < OFFICE_WIDE) rise = Math.max(rise, Math.min(OFFICE_BODY_Y, OFFICE_BODY_Y - top - y)); }
  return rise;
}
const tops = new WeakMap<OfficePixels, number>();
/** 점이 있는 첫 줄(빈 그림이면 OFFICE_WIDE). */
function topOf(pixels: OfficePixels): number {
  let top = tops.get(pixels);
  if (top === undefined) {
    top = OFFICE_WIDE;
    for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i]) { top = Math.floor(i / 4 / pixels.w); break; }
    tops.set(pixels, top);
  }
  return top;
}

/** 서 있는 네 방향에 지금 것을 얹은 32×48 그림(얼굴 그림 · 게임방 · 아케이드). 얹을 것이 없으면 받은 그림 그대로다. */
export function officeWornArt(art: OfficeArt, worn: OfficeWorn | null | undefined): OfficeArt {
  if (!worn || (!worn.now.face && !worn.now.gear.length)) return art;
  const heads = { ...officeHeadGuess(art), ...worn.heads }, out = { ...art };
  let any = false;
  for (const dir of OFFICE_FACINGS) {
    const layers = officeWearLayers(worn, worn.now, { dir, x: 0, y: 0 }, heads);
    if (!layers.length) continue;
    any = true;
    // 내 그림은 제자리에서 고쳐지므로 답을 기억하지 않게 사본에 얹는다.
    out[dir] = officeNarrow(officeLayered({ ...art[dir] }, layers));
  }
  return any ? out : art;
}
