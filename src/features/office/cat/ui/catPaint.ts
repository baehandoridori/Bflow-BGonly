/** 고양이 수첩(CatBook.tsx)의 그림 — 움직이는 고양이 · 쪽지를 물고 가는 고양이 · 아기 고양이의 몸짓 · 사람의 얼굴 · 선물 · 낚싯대의 끝. 캔버스는 비워져 있고 한 점이 화면의 한 점이다: 도트는 정수 배로만 찍는다. */
import { OFFICE_CAT_TIPS } from '@/shared/officeCat';
import type { OfficeCatPaper } from '@/shared/officeCat';
import type { OfficePixels } from '../../domain/officePixels';
import { officeArtFromPalette, officeArtShown, officeDefaultPaletteFor } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import { CAT_CHASE_VIEW, CAT_SIZE, drawCat } from '../art/catArt';
import type { CatDir, CatMove } from '../art/catArt';
import { catGift } from '../art/catBits';
import { kittenBit } from '../art/kittenBits';
import type { CatFeeling } from '../catDoing';
import { CAT_WALK } from '../catPlan';
import { catMouthOn } from '../render/CatLetters';
import type { KittenPose } from '../render/KittenModel';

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

/** 되풀이하는 몸짓 가운데 지금 것과, 그 몸짓이 시작한 뒤로 흐른 시간. */
function actAt(acts: readonly Act[], seconds: number): { move: CatMove; dir: CatDir; at: number } {
  let at = seconds % acts.reduce((sum, [, , long]) => sum + long, 0), [move, dir] = acts[0];
  for (const [next, side, long] of acts) { [move, dir] = [next, side]; if (at < long) break; at -= long; }
  return { move, dir, at };
}

/** 쪽지를 맡은 고양이가 칸을 가로지르는 차례: 물고 가다가 내려놓고 세수하고, 조금 더 가다가 자고, 나간다. 몇 초 · 길의 몇 몫을 가나(걸을 때는 가는 만큼 걸린다). */
const ERRAND: readonly (readonly [move: CatMove, seconds: number, share: number])[] = [['walk', 0, 0.38], ['groom', 3.6, 0], ['walk', 0, 0.17], ['curl', 4.6, 0], ['stretch', 1.7, 0], ['walk', 0, 0.45]];
/** 걷는 빠르기(1초에 몇 점)와, 다리가 바닥에서 미끄러지지 않게 하는 걸음의 박자(한 점에 몇 초). */
const STROLL = 52, PACE = CAT_WALK.perCell / 64;
export function paintCatPost(canvas: HTMLCanvasElement, seconds: number, color: OfficeCatPaper): void {
  const dot = Math.max(1, Math.round(canvas.height / WIDE)), wide = canvas.width / dot, way = wide + 80, long = ERRAND.map(([, rest, share]) => rest || (share * way) / STROLL), total = long.reduce((sum, one) => sum + one, 0);
  // 처음 장이 빈 칸이 아니게, 걸어 들어온 데서 시작한다.
  let at = (seconds + (0.62 * long[0])) % total, x = -40, step = 0;
  while (at >= long[step]) { at -= long[step]; x += ERRAND[step][2] * way; step++; }
  const [move, , share] = ERRAND[step], walks = share > 0, gone = walks ? at * STROLL : 0, t = walks ? Math.floor((x + gone) * PACE * 14) / 14 : Math.floor(at * 11) / 11, dir = walks ? 2 : 1, paper = kittenBit(`note-${color}`);
  const left = Math.round(x + gone) * dot, floor = canvas.height - FLOOR * dot;
  stamp(canvas, drawCat(move, t, dir, {}), left - CAT_SIZE.ox * dot, floor - CAT_SIZE.oy * dot, dot);
  if (!paper) return;
  // 걸을 때는 입에, 딴청을 피우는 동안에는 앞발 옆 바닥에.
  const { u, v } = walks ? catMouthOn({ move, t, dir, opts: {}, mod: null }) : { u: 30, v: -3 };
  stamp(canvas, paper, left + (Math.round(u) - (paper.w >> 1)) * dot, floor - (Math.round(v) + paper.h) * dot, dot);
}

/** 쪽지의 귀퉁이에 앉아 기다리는 고양이: 적은 것이 있으면 글을 들여다보고, 없으면 딴 데를 보다가 하품한다. */
const WAITS: readonly Act[] = [['sit', 7, 5.2], ['yawn', 7, 1.8], ['sit', 7, 4], ['groom', 7, 3.6]];
export function paintCatWait(canvas: HTMLCanvasElement, seconds: number, reads: boolean): void {
  const { move, dir, at } = reads ? { move: 'gaze' as const, dir: 7 as const, at: seconds } : actAt(WAITS, seconds), dot = Math.max(1, Math.round(canvas.width / WIDE));
  stamp(canvas, drawCat(move, Math.floor(at * 11) / 11, dir, reads ? { up: 0.3, side: -0.2 + Math.sin(seconds * 0.9) * 0.25 } : {}), (canvas.width >> 1) - CAT_SIZE.ox * dot, canvas.height - (4 + CAT_SIZE.oy) * dot, dot);
}

/** 수첩 속 아기 고양이의 하루 열여섯 초: 갸웃거리다가, 돌다가, 쓰러진다. 움직임 '최소'면 앉은 모습 하나다. */
export function kittenIdle(seconds: number): KittenPose {
  const t = seconds % 16;
  return t < 9 || t >= 13.6 ? { mode: 'idle', t: t < 9 ? t : t - 13.6 } : t < 10.4 ? { mode: 'spin', t: t - 9, h: (t - 9) * 7.8 } : { mode: 'flop', t: t - 10.4, side: 1, hold: 2.6 };
}
/** 일기를 쓰는 아기 고양이: 다 쓸 때까지(writing 초) 고개를 박고 끄적이고, 발도장을 찍고 나면 흐뭇해한다. 시안 fresh.js 의 diary 그대로. */
export function kittenWrites(seconds: number, writing: number): KittenPose {
  if (seconds < writing) return { mode: 'idle', t: 0.2, h: -0.62, nod: 0.24 + Math.abs(Math.sin(seconds * 11)) * 0.12 };
  return seconds > 0 && seconds < writing + 4 ? { mode: 'pet', t: (seconds - writing) * 0.6, h: -0.2 } : { mode: 'idle', t: Math.max(0.2, seconds - writing - 4), h: -0.3 };
}
/** 무대가 그려 준 사진 한 장을 그대로 놓는다. */
export function paintKitten(canvas: HTMLCanvasElement, photo: OfficePixels | null): void { if (photo) stamp(canvas, photo, 0, 0, 1); }

export function paintCatMood(canvas: HTMLCanvasElement, seconds: number, feeling: CatFeeling): void {
  const { move, dir, at } = actAt(ACTS[feeling], seconds), dot = Math.max(1, Math.round(canvas.width / WIDE));
  // 배를 보이고 누우면 꼬리와 머리가 발 자리보다 길게 나간다.
  const lying = move === 'belly';
  stamp(canvas, drawCat(move, Math.floor(at * 11) / 11, dir, {}, null, move === 'chase' ? CAT_CHASE_VIEW : undefined), (canvas.width >> 1) - (CAT_SIZE.ox - (lying ? 5 : 0)) * dot, canvas.height - (FLOOR + CAT_SIZE.oy + (lying ? 3 : 0)) * dot, dot);
}

/** 그 사람이 그린 캐릭터의 앞모습에서 얼굴만. 안 그렸으면 계정마다 정해진 기본 캐릭터다(사무실에서 보이는 모습과 같다). */
export function paintCatFace(canvas: HTMLCanvasElement, userId: string, art: OfficeArt | null): void {
  const front = officeArtShown(art ?? officeArtFromPalette(officeDefaultPaletteFor(userId))).D, unit = front.w / 32, side = 24 * unit, dot = Math.max(1, Math.floor(canvas.width / side));
  stamp(canvas, front, (canvas.width - side * dot) >> 1, canvas.height - side * dot, dot, { x: 4 * unit, y: unit, w: side, h: side });
}

/** 낚싯대의 끝에 다는 것. 칸은 도트 16점이다. */
export function paintCatLure(canvas: HTMLCanvasElement, tip: number): void {
  const bit = kittenBit(OFFICE_CAT_TIPS[tip].key), dot = Math.max(1, Math.floor(canvas.width / 16));
  if (bit) stamp(canvas, bit, (canvas.width - bit.w * dot) >> 1, (canvas.height - bit.h * dot) >> 1, dot);
}

/** 못 받은 선물은 윤곽만 보인다. */
const SHADE = [43, 47, 64] as const;
export function paintCatGift(canvas: HTMLCanvasElement, index: number, owned: boolean): void {
  const gift = catGift(index), dot = Math.max(1, Math.floor(canvas.width / 15)), data = owned ? gift.data : gift.data.map((value, i) => (i % 4 < 3 ? SHADE[i % 4] : value));
  stamp(canvas, { w: gift.w, h: gift.h, data }, Math.round((canvas.width - gift.w * dot) / 2), Math.round((canvas.height - gift.h * dot) / 2), dot);
}
