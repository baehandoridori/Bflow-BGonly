/** 고양이 수첩(CatBook.tsx)의 그림 셋 — 움직이는 고양이 · 사람의 얼굴 · 선물. 캔버스는 비워져 있고 한 점이 화면의 한 점이다: 도트는 정수 배로만 찍는다. */
import type { OfficePixels } from '../../domain/officePixels';
import { officeArtFromPalette, officeArtShown, officeDefaultPaletteFor } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import { CAT_CHASE_VIEW, CAT_SIZE, drawCat } from '../art/catArt';
import type { CatDir, CatMove } from '../art/catArt';
import { catGift } from '../art/catBits';
import type { CatFeeling } from '../catDoing';

let sheet: HTMLCanvasElement | null = null;
/** 도트 그림의 한 부분(part — 없으면 전부)을 dot 배로 찍는다. */
function stamp(canvas: HTMLCanvasElement, { w, h, data }: OfficePixels, x: number, y: number, dot: number, part = { x: 0, y: 0, w, h }): void {
  const from = (sheet ??= document.createElement('canvas')), under = from.getContext('2d'), over = canvas.getContext('2d');
  if (!under || !over) return;
  from.width = w; from.height = h;
  const image = under.createImageData(w, h);
  image.data.set(data);
  under.putImageData(image, 0, 0);
  over.imageSmoothingEnabled = false;
  over.drawImage(from, part.x, part.y, part.w, part.h, x, y, part.w * dot, part.h * dot);
}

type Act = readonly [move: CatMove, dir: CatDir, seconds: number];
/** 기분마다 되풀이하는 몸짓. 움직임 '최소'면 맨 앞의 첫 장만 보인다. */
const ACTS: Readonly<Record<CatFeeling, readonly Act[]>> = {
  bored: [['sit', 1, 4.6], ['yawn', 1, 1.8], ['loaf', 1, 3]],
  sleepy: [['curl', 1, 7], ['yawn', 1, 1.8], ['loaf', 1, 3]],
  excited: [['chase', 1, 3.2], ['sit', 1, 2.6], ['wiggle', 0, 1.6]],
  aloof: [['groom', 1, 4], ['sit', 3, 4.5]],
  relaxed: [['loaf', 1, 5], ['belly', 1, 4.5], ['sit', 1, 3]],
};
/** 칸의 너비는 도트 74점이고, 발은 칸의 바닥에서 7점 위에 선다. */
const WIDE = 74, FLOOR = 7;

export function paintCatMood(canvas: HTMLCanvasElement, seconds: number, feeling: CatFeeling): void {
  const acts = ACTS[feeling], dot = Math.max(1, Math.round(canvas.width / WIDE));
  let at = seconds % acts.reduce((sum, [, , long]) => sum + long, 0), [move, dir] = acts[0];
  for (const [next, side, long] of acts) { [move, dir] = [next, side]; if (at < long) break; at -= long; }
  // 배를 보이고 누우면 꼬리와 머리가 발 자리보다 길게 나간다.
  const lying = move === 'belly';
  stamp(canvas, drawCat(move, Math.floor(at * 11) / 11, dir, {}, null, move === 'chase' ? CAT_CHASE_VIEW : undefined), (canvas.width >> 1) - (CAT_SIZE.ox - (lying ? 5 : 0)) * dot, canvas.height - (FLOOR + CAT_SIZE.oy + (lying ? 3 : 0)) * dot, dot);
}

/** 그 사람이 그린 캐릭터의 앞모습에서 얼굴만. 안 그렸으면 계정마다 정해진 기본 캐릭터다(사무실에서 보이는 모습과 같다). */
export function paintCatFace(canvas: HTMLCanvasElement, userId: string, art: OfficeArt | null): void {
  const front = officeArtShown(art ?? officeArtFromPalette(officeDefaultPaletteFor(userId))).D, unit = front.w / 32, side = 24 * unit, dot = Math.max(1, Math.floor(canvas.width / side));
  stamp(canvas, front, (canvas.width - side * dot) >> 1, canvas.height - side * dot, dot, { x: 4 * unit, y: unit, w: side, h: side });
}

/** 못 받은 선물은 윤곽만 보인다. */
const SHADE = [43, 47, 64] as const;
export function paintCatGift(canvas: HTMLCanvasElement, index: number, owned: boolean): void {
  const gift = catGift(index), dot = Math.max(1, Math.floor(canvas.width / 15)), data = owned ? gift.data : gift.data.map((value, i) => (i % 4 < 3 ? SHADE[i % 4] : value));
  stamp(canvas, { w: gift.w, h: gift.h, data }, Math.round((canvas.width - gift.w * dot) / 2), Math.round((canvas.height - gift.h * dot) / 2), dot);
}
