/**
 * 고양이의 그림 한 장 — 어느 순간의 자세를 '몇 번째 장'으로 끊고, 화면의 방향으로 옮기고, 그린 것을 담아 둔다. three 도 DOM 도 없다.
 *
 * 그리개(art/catArt.ts)는 한 장에 0.5ms 쯤이다. 걷는 한 바퀴는 여덟 장, 가만히 있을 때는 눈에 보이는 만큼만 끊어 같은 장이면 다시 그리지 않는다.
 * 시점을 돌리면 세계의 방향이 화면의 방향으로 옮겨지고, 그 뒤에 보이는 쪽을 고쳐야 하는 자세가 셋 있다(catFrameOf).
 */
import { CAT_CHASE_VIEW, CAT_DOTS, CAT_SIZE, catMoveFps, catOnPicture, drawCat, shineCat } from '../art/catArt.ts';
import type { CatMove, CatPoseMod, CatPoseOptions } from '../art/catArt.ts';
import type { CatDir } from '../catLand.ts';
import type { CatRim } from './catLight.ts';

/** 그림의 크기(칸)와, 그림의 아래 끝에서 발까지(칸). */
export const CAT_CELLS = { w: CAT_SIZE.w / CAT_DOTS, h: CAT_SIZE.h / CAT_DOTS, foot: (CAT_SIZE.h - CAT_SIZE.oy) / CAT_DOTS } as const;

/** 그릴 한 장. t · dir · opts · mod 는 이미 끊은 값이고, key 가 같으면 그림이 같다. */
export interface CatFrame {
  move: CatMove; t: number; dir: CatDir; opts: CatPoseOptions; mod: CatPoseMod | null;
  key: string;
  /** 다음 장까지 남은 시간(초). 걷기 · 달리기 · 뛰기처럼 자리와 함께 가는 것은 0 이다. */
  next: number;
}

/** 세계의 방향(0 남 · 2 동 …)이 화면에서 어느 쪽인가. yaw 는 화면이 돌아간 만큼(90도 단위, 돌리는 중이면 소수). */
export const catScreenDir = (dir: CatDir, yaw: number): CatDir => ((((Math.round(dir - 2 * yaw) % 8) + 8) % 8) as CatDir);

/** 걷기 · 달리기 · 꼬리잡기: 한 바퀴의 길이(자세의 초)와 처음. 걷기는 눈 깜빡임이 걸리지 않는 데서 시작한다(2.4초는 바퀴의 정수 배다). */
const TURNS: Partial<Record<CatMove, readonly [long: number, from: number]>> = { walk: [0.8, 2.4], run: [1 / 2.6, 0], chase: [0.625, 0] };
/** 한 바퀴의 장 수. */
export const CAT_TURN_FRAMES = 8;
/** 뒤를 보고 하면 보이지 않는 자세: 배 까고 눕기는 거꾸로 눕히고(k), 꼬리 발견은 보이는 쪽으로 돌린다. */
const SPOT_SIDE: Readonly<Record<number, CatDir>> = { 4: 3, 5: 3, 6: 2, 7: 1 };

const near = (value: unknown, step = 0.05): unknown => (typeof value === 'number' ? Math.round(value / step) * step : value);
/** 열쇠에 적는 값: 수는 0.05 로 끊는다(고개는 그리개가 0.1 로 끊는다). 까망의 그림을 바꾸지 않는 눈동자 크기는 뺀다. */
const said = (_: string, value: unknown): unknown => (typeof value === 'number' ? Math.round(value * 20) / 20 : value);
const rounded = (all: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(all).map(([key, value]) => [key, near(value)]));
const seenEyes = (opts: CatPoseOptions): CatPoseOptions => {
  const { eyes } = opts as { eyes?: { pupil?: number } };
  if (eyes?.pupil === undefined) return opts;
  const { pupil: _pupil, ...rest } = eyes;
  return { ...opts, eyes: rest };
};

/**
 * 자세와 시각과 화면의 방향에서 한 장을 정한다. fps 는 한 바퀴를 도는 자세가 아닌 것의 1초 장 수다(없으면 그리개가 정한 대로).
 */
export function catFrameOf(move: CatMove, t: number, dir: CatDir, opts: CatPoseOptions = {}, mod: CatPoseMod | null = null, fps = catMoveFps(move)): CatFrame {
  const turn = TURNS[move];
  let time: number, at: number, next = 0, own = rounded(seenEyes(opts));
  if (turn) {
    const [long, from] = turn, one = long / CAT_TURN_FRAMES;
    at = Math.floor((((t % long) + long) % long) / one + 1e-6) % CAT_TURN_FRAMES;
    time = from + at * one;
    if (move === 'chase') next = one - ((t % long) + long) % long % one;
  } else if (move === 'leap' && typeof opts.k === 'number') {
    at = Math.round(opts.k * CAT_TURN_FRAMES);
    time = at / CAT_TURN_FRAMES / 2;
    own = { ...own, k: at / CAT_TURN_FRAMES };
  } else {
    at = Math.floor(t * fps + 1e-6);
    time = at / fps;
    next = (at + 1) / fps - t;
  }
  let shown = dir;
  if (move === 'belly') { if (dir === 4) shown = 3; if (dir > 4) own = { ...own, k: 1 }; }
  if (move === 'spot') shown = SPOT_SIDE[dir] ?? dir;
  if (move === 'chase') shown = 0;
  return { move, t: time, dir: shown, opts: own, mod, next, key: `${move}|${Math.round(time * 1000)}|${shown}|${JSON.stringify([own, mod], said)}` };
}

/** 고양이 좌표의 한 점(앞 · 위 · 왼쪽, 도트)이 그림에서 발밑의 점보다 얼마나 오른쪽 · 위인지(도트). 입에 문 것과 머리 위 표시의 자리다. */
export const catSpotOn = (dir: CatDir, point: readonly [number, number, number]): { u: number; v: number } => { const [u, v] = catOnPicture(dir, point); return { u, v }; };

// ─── 담아 두기 ───

export interface CatKept {
  /** 텍스처에 그대로 넣는 줄: 아래 줄부터, RGBA(점은 모두 꽉 차 있거나 비어 있다). */
  rows: Uint8Array;
  /** 눈빛 · 물빛의 줄(눈은 갈아 끼우므로 투명도 255, 빛은 더하므로 0). 얹을 것이 없으면 null. */
  glow: Uint8Array | null;
}
/** 한 장이 46KB 다: 이백 장이면 9MB. */
export const CAT_KEPT = 200;
/** 어두운 데서 반짝이는 눈. */
const EYE = [0xc8, 0xff, 0x9a] as const;

/** 그린 그림을 담아 두고, 넘치면 가장 오래 쓰지 않은 것부터 버린다. */
export class CatFrames {
  private readonly kept = new Map<string, CatKept>();
  /** 새로 그린 장 수(점검용). */
  drawn = 0;
  get size(): number { return this.kept.size; }

  take(frame: CatFrame, eyes = false, rim: CatRim | null = null): CatKept {
    const key = `${frame.key}|${eyes ? 1 : 0}${rim?.id ?? ''}`, had = this.kept.get(key);
    if (had) { this.kept.delete(key); this.kept.set(key, had); return had; }
    const { w, h } = CAT_SIZE, picture = drawCat(frame.move, frame.t, frame.dir, frame.opts, frame.mod, frame.move === 'chase' ? CAT_CHASE_VIEW : undefined);
    let glow: Uint8ClampedArray | null = null;
    if (rim) { glow = new Uint8ClampedArray(w * h * 4); shineCat({ ...picture, data: glow }, rim); }
    if (eyes && picture.glow.length) {
      glow ??= new Uint8ClampedArray(w * h * 4);
      for (const at of picture.glow) if (picture.own[at] >= 0) glow.set([...EYE, 255], at * 4);
    }
    const made: CatKept = { rows: flipped(picture.data, w, h), glow: glow && flipped(glow, w, h) };
    this.kept.set(key, made);
    this.drawn++;
    if (this.kept.size > CAT_KEPT) this.kept.delete(this.kept.keys().next().value as string);
    return made;
  }

  clear(): void { this.kept.clear(); }
}

/** 텍스처는 아래 줄부터다. */
function flipped(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const rows = new Uint8Array(w * h * 4), line = w * 4;
  for (let y = 0; y < h; y++) rows.set(data.subarray(y * line, (y + 1) * line), (h - 1 - y) * line);
  return rows;
}
