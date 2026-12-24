/**
 * 화면의 몸짓 — 계획이 정한 자세에, 보는 사람의 화면에만 있는 것(고개 비비기 · 겁내기 · 귀 까딱 · 물고기 따라 보기 · 누구의 품에 늘어져 있기)을 덧씌우고
 * 1초에 몇 장으로 끊을지 정한다. three 도 DOM 도 없다. 알리지도 저장하지도 않는다.
 */
import type { CatMove, CatPoseMod, CatPoseOptions } from '../art/catArt.ts';
import type { CatShown } from '../catFollow.ts';
import { CAT_STEP } from '../catLand.ts';
import type { CatDir } from '../catLand.ts';
import { catClamp, catSoft } from '../catDice.ts';
import { CAT_CLING } from '../catOften.ts';
import { catAsleep } from '../catPlan.ts';
import type { CatSinging } from '../sound/catCries.ts';
import { catFrameOf, catScreenDir } from './catFrames.ts';
import type { CatFrame } from './catFrames.ts';

/** 품에 있으면 안은 사람이 화면에서 보는 쪽(0 앞 · 2 오른쪽 · 4 뒤 · 6 왼쪽), 던지려던 사람의 얼굴에 달라붙어 있으면 'face'. */
export type CatHeld = CatDir | 'face';

export interface CatSense {
  /** 화면이 돌아간 만큼(90도 단위, 돌리는 중이면 소수). */
  yaw: number;
  /** 수조 앞에서 좇는 물고기나 낚싯대의 끝: 고개를 얼마나 돌려 올려야 하나(라디안, 왼쪽이 +)와 코앞인가. 볼 것이 없으면 null(천천히 좌우로 본다). */
  fish: { side: number; up: number; close: boolean } | null;
  /** 이름을 불리거나 자다가 쓰다듬어져 귀가 까딱한 지(초). 아니면 null. */
  twitch: number | null;
  /** 울고 있으면 그 입과 눈. */
  sing: CatSinging | null;
  held: CatHeld | null;
  /** 움직임 '최소': 자세가 바뀔 때만 그림이 바뀐다. */
  reduce: boolean;
}

export interface CatPosed {
  frame: CatFrame;
  /** 세계에서 비켜 서는 만큼(칸). */
  dx: number; dz: number;
  /** 화면의 판에서 옮긴 만큼(도트)과 카메라 쪽으로 당긴 만큼(칸). */
  u: number; v: number; lead: number;
}

/** 귀가 까딱하는 시간(초). */
export const CAT_TWITCH = 1.5;
/** 안은 고양이: 안은 사람의 발에서 위로(도트), 옆을 볼 때 그쪽으로(도트), 사람보다 앞으로(칸). */
const HOLD = { up: 31, side: 22, lead: 0.2 } as const;
/** 얼굴에 달라붙은 고양이: 그 사람의 발에서 위로(도트). 가슴에 부딪혀 이때(초)까지는 조금 낮다. */
const FACE = { up: 28, low: 22, climb: (CAT_CLING.wind + 250) / 1000 } as const;
/** '최소'에서 자세마다 보이는 한 순간(초). 적지 않은 것은 3초(눈을 뜨고 있는 때다). */
const STILL: Partial<Record<CatMove, number>> = { stretch: 1.6, swat: 0.85, yawn: 1.2, groom: 0.35, dizzy: 0.5, spot: 1, walk: 0, run: 0, chase: 0 };

/** 누운 몸 · 가는 몸 · 앉은 몸. */
const LYING: ReadonlySet<CatMove> = new Set(['belly', 'curl']), GOING: ReadonlySet<CatMove> = new Set(['walk', 'run']), SITTING: ReadonlySet<CatMove> = new Set(['sit', 'gaze', 'groom', 'loaf']);
/** 자세와 자세 사이를 지나는 시간(ms). 두 장쯤이다. */
export const CAT_BETWEEN = 150;
/** 한 번에 바뀌면 튀어 보이는 두 자세 사이에 잠깐 지나는 자세: 누울 때와 일어날 때는 웅크리고, 걷다가 앉을 때는 멈춰 선다. 없으면 null. */
export function catBetween(from: CatMove | null, to: CatMove): 'loaf' | 'stand' | null {
  if (from === null || from === to) return null;
  if (LYING.has(from) !== LYING.has(to)) return from === 'loaf' || to === 'loaf' ? null : 'loaf';
  return GOING.has(from) && SITTING.has(to) ? 'stand' : null;
}

const ears = (flat: number, turn: number): CatPoseMod => ({ earL: { flat, turn }, earR: { flat, turn } });
const flick = (t: number): CatPoseMod => ({ earR: { flat: 0.1, turn: Math.round(Math.abs(Math.sin(t * 7)) * 9) / 10 } });

/** 이 자세를 1초에 몇 장으로 보나. 없으면 그리개가 정한 대로(11 · 14). */
function paceOf({ move, step }: CatShown): number | undefined {
  if (step && catAsleep(step)) return 2;
  if (move === 'sit' || move === 'stand' || move === 'loaf') return 6;
  if (move === 'gaze') return step && (step.look !== undefined || step.watch || step.way) ? 11 : 6;
  if (move === 'belly' || move === 'peek' || move === 'dangle') return 8;
  return undefined;
}

export function catPose(shown: CatShown, sense: CatSense): CatPosed {
  const { step, move, t } = shown, since = t, face = catScreenDir(shown.dir, sense.yaw);
  let dir: CatDir = face, opts: CatPoseOptions = { ...shown.opts }, mod: CatPoseMod = {}, back = 0, u = 0, v = 0, lead = 0;

  if (sense.held === 'face') {
    // 등을 보이고 온몸으로 감싼다: 그 사람의 얼굴이 보이지 않는다.
    dir = 4; mod = { hy: 0 }; v = t < FACE.climb ? FACE.low : FACE.up; lead = HOLD.lead;
  } else if (sense.held !== null) {
    // 앞을 보고 선 사람은 비스듬히, 옆이면 그쪽으로 조금 비켜, 등을 보이면 뒷모습으로 매달린다.
    dir = sense.held === 4 ? 4 : sense.held === 6 ? 7 : 1;
    if (dir === 4) mod = { hy: 0 };
    u = sense.held === 2 ? HOLD.side : sense.held === 6 ? -HOLD.side : 0; v = HOLD.up; lead = HOLD.lead;
  } else if (step) {
    switch (step.way) {
      case 'shy': {
        // 귀를 눕히고 뒤로 조금 물러났다 돌아온다.
        const long = (step.t1 - step.t0) / 1000;
        mod = ears(0.7, 0.4);
        back = 0.34 * catSoft(catClamp(since / 0.25, 0, 1)) * (1 - catSoft(catClamp((since - long + 0.5) / 0.45, 0, 1)));
        break;
      }
      case 'sniff': mod = { hp: -0.26 + (since % 2.5 < 1.4 ? Math.sin(since * 7) * 0.05 : 0) }; break;
      // 고개를 비비고, 가르랑거리느라 떤다.
      case 'rub': opts = { ...opts, eyes: { style: 'happy' } }; mod = { hr: Math.sin(since * 3.2) * 0.4, hy: Math.sin(since * 3.2 + 0.5) * 0.35 }; u = sense.reduce ? 0 : Math.floor(since * 11 + 1e-6) % 2; break;
      case 'twitch': if (since < CAT_TWITCH) mod = flick(since); break;
      case 'proud': opts = { ...opts, eyes: { open: 0.5 } }; mod = { hp: 0.16 }; break;
      case 'carry': mod = { hp: -0.3 }; break;
      default:
    }
    if (step.watch === 'tank' && move === 'gaze') {
      const { fish } = sense, up = Number(step.opts?.up ?? 0.2);
      opts = { ...opts, side: fish ? catClamp(fish.side, -0.66, 0.66) : Math.sin(since * 0.7) * 0.5, up: up + (fish ? catClamp(fish.up, -0.1, 0.14) : 0) };
      // 코앞까지 오면 갸웃한다.
      if (fish?.close) mod = { ...mod, hr: 0.3 };
    } else if (step.watch === 'bait' && move === 'gaze') {
      // 낚싯대의 끝은 고개를 끊어 가며 좇는다(시안 rod.js 의 watch).
      const { fish } = sense, cut = (value: number, by: number, low: number, high: number) => Math.round(catClamp(value, low, high) / by) * by;
      if (fish) opts = { ...opts, side: cut(fish.side, 0.15, -0.9, 0.9), up: cut(fish.up, 0.08, -0.24, 0.46) };
    } else if (step.watch === 'window' && move === 'gaze') opts = { ...opts, side: Math.sin(since * 0.45) * 0.3, up: 0.3 + Math.sin(since * 0.9) * 0.08 };
  }
  if (sense.twitch !== null && sense.twitch < CAT_TWITCH) mod = { ...mod, ...flick(sense.twitch) };
  if (sense.sing) { const { mouth, eyes } = sense.sing; opts = { ...opts, ...(mouth === 'w' ? {} : { mouth }), ...(eyes ? { eyes: { ...(opts.eyes as object | undefined), ...eyes } } : {}) }; }

  let time = t, pace = paceOf(shown);
  if (sense.reduce) {
    time = STILL[move] ?? 3;
    if ('side' in opts && step?.watch) opts.side = 0;
    if ('k' in opts) opts.k = 0.5;
    if ('reach' in opts && move === 'tap') { opts.reach = Math.round(Number(opts.reach)); opts.lift = Math.round(Number(opts.lift)); }
    if (step?.look !== undefined) { opts.up = 0.1; opts.side = 0; }
    if (mod.hr) mod = { ...mod, hr: 0.3, hy: 0.2 };
  } else if (sense.twitch !== null && sense.twitch < CAT_TWITCH) pace = 11;
  const frame = catFrameOf(move, time, dir, opts, Object.keys(mod).length ? mod : null, pace), [fx, fz] = CAT_STEP[shown.dir];
  return { frame: sense.reduce ? { ...frame, next: Infinity } : frame, dx: -fx * back, dz: -fz * back, u, v, lead };
}
