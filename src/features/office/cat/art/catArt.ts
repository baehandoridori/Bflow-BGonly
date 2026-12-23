/**
 * 까만 도트 고양이 '정대준'의 그리개 — 밖에서는 이 파일만 부른다. 자세(catPoses.ts) → 살과 깊이(catKit.ts) → 도트와 얼굴(catFlat.ts).
 * three · DOM · 시계 · 난수가 없는 순수 계산이라 같은 자세 · 방향 · 시각이면 늘 같은 그림이다.
 *
 * 그림은 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-23-office-cat/)과 점 하나까지 같다. 다시 그리거나 숫자를 바꾸지 않는다 —
 * tests/officeCatArt.test.ts 가 시안의 소스를 직접 불러 견준다.
 */
import { onPicture, paintCat } from './catFlat.ts';
import type { CatAngle } from './catFlat.ts';
import type { CatFace, CatPose } from './catKit.ts';
import { CAT_POSES } from './catPoses.ts';
import type { CatPoseInput } from './catPoses.ts';

export { CAT_SIZE } from './catKit.ts';

export type CatMove = 'stand' | 'walk' | 'run' | 'sit' | 'groom' | 'swat' | 'yawn' | 'loaf' | 'curl' | 'belly' | 'stretch' | 'wiggle' | 'leap' | 'dangle' | 'spot'
  | 'chase' | 'dizzy' | 'tap' | 'peek' | 'puff' | 'dig' | 'stink' | 'eat' | 'gaze' | 'skid';
/** 보는 쪽: 0 앞(남) · 1 남동 · 2 동 · 3 북동 · 4 뒤(북) · 5 북서 · 6 서 · 7 남서. */
export type CatDir = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** 자세에 넘기는 것(시안의 o 와 같다): reach · lift · stare(tap), k(leap), up · side(gaze), awake, eyes, mouth … 모두는 catPoses.ts 의 CatPoseInput. */
export type CatPoseOptions = Record<string, unknown>;
/** 자세를 만든 뒤 덧씌우는 것(시안 stage.js 의 mod 와 같은 규칙으로 합친다): hy · hp · hr 고개, earL · earR 귀, face.eyes 눈 … */
export type CatPoseMod = Record<string, unknown>;

/** 한 칸이 몇 점인가. */
export const CAT_DOTS = 64;

const QUICK: readonly CatMove[] = ['run', 'leap', 'chase', 'wiggle', 'dig', 'eat', 'puff', 'skid'];
/** 자세마다 1초에 몇 장. */
export const catMoveFps = (move: CatMove): number => (QUICK.includes(move) ? 14 : 11);

export interface CatPicture {
  w: number; h: number;
  /** RGBA, 위에서 아래로(왼쪽 위부터). OfficePixels 와 같은 모양이다. */
  data: Uint8ClampedArray;
  /** 눈의 점 번호(y*w+x). 어두운 방에서 눈만 따로 그릴 때 쓴다. 감은 눈 · 빙글빙글 도는 눈 · 안 보이는 얼굴이면 비어 있다. */
  glow: readonly number[];
  /** 점마다의 살 방향(오른쪽 · 위 · 보는 사람 쪽)과 살 번호(빈 점과 바깥 테두리는 own 이 -1). 물빛을 입힐 때 쓴다. */
  nx: Float32Array; ny: Float32Array; nz: Float32Array; own: Int16Array;
}

const POSES: Record<CatMove, (t: number, o: CatPoseInput) => CatPose> = CAT_POSES;

/** 시안의 꼬리잡기 장면이 보는 각도. 고리처럼 휜 몸과 꼬리가 보이게 더 위에서 내려다본다(여덟 방향으로 그리면 고리가 6 · 7 에서만 조금 보인다). */
export const CAT_CHASE_VIEW: CatAngle = { yaw: 1, pitch: 0.7 };

/** 자세 하나를 여덟 방향 가운데 하나로 그린다. t 는 초(부르는 쪽이 장 단위로 끊어 준다). view 를 주면 dir 대신 그 각도에서 그린다(chase 에 CAT_CHASE_VIEW). */
export function drawCat(move: CatMove, t: number, dir: CatDir, opts: CatPoseOptions = {}, mod: CatPoseMod | null = null, view?: CatAngle): CatPicture {
  const pose = POSES[move](t, opts);
  if (!mod) return paintCat(pose, dir, view);
  // 겉의 칸은 통째로 바꾸고, 얼굴과 눈만 한 겹씩 합친다.
  const face = mod.face as Partial<CatFace> | null | undefined;
  return paintCat({ ...pose, ...mod, face: face ? { ...pose.face, ...face, eyes: { ...pose.face.eyes, ...face.eyes } } : pose.face }, dir, view);
}

/** 그 자세의 머리 한가운데(고양이 좌표의 앞 · 위 · 왼쪽, 도트). 머리 위에 뜨는 것의 자리에 쓴다. 그리지는 않는다. */
export const catHeadOf = (move: CatMove, t: number, opts: CatPoseOptions = {}): readonly [number, number, number] => { const [x, y, z] = POSES[move](t, opts).head; return [x, y, z]; };
/** 고양이 좌표의 한 점이 그림에서 발밑의 점에서 오른쪽 · 위 · 보는 쪽으로 몇 점인지. */
export const catOnPicture = (dir: CatDir, [x, y, z]: readonly [number, number, number]): readonly [number, number, number] => { const [u, v, w] = onPicture(dir, [x, y, z]); return [u, v, w]; };

/** 수조의 물빛처럼 한쪽에서 오는 빛을 세 단으로 입힌다(빛이 오는 쪽을 보는 점만 — 귀 끝과 등줄기에 든다). picture.data 를 고치므로 한 그림에 한 번만 부른다. */
export function shineCat(
  { data, nx, ny, nz, own }: CatPicture,
  { dir, color, power = 1, from = 0.12, gain = 5 }: { dir: readonly [number, number, number]; color: readonly [number, number, number]; power?: number; from?: number; gain?: number },
): void {
  const far = Math.hypot(...dir), lx = dir[0] / far, ly = dir[1] / far, lz = dir[2] / far;
  for (let at = 0; at < own.length; at++) {
    if (own[at] < 0) continue;
    const facing = (nx[at] * lx + ny[at] * ly + nz[at] * lz) / (Math.hypot(nx[at], ny[at], nz[at]) || 1);
    if (facing < from) continue;
    const lit = Math.min(3, 1 + Math.floor((facing - from) * gain)) / 3 * power;
    for (let k = 0; k < 3; k++) data[at * 4 + k] += color[k] * lit;
  }
}
