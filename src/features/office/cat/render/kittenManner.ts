/**
 * 아기 고양이의 몸짓 — 계획에 빌려 적은 까만 고양이의 자세(CatMove)를 아기 고양이의 것(KittenModel 의 일곱 가지)으로 옮기고, 1초에 몇 장으로 끊을지
 * 정한다. three 도 DOM 도 없다. 빠르기와 각도는 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/ 의 scenes.js · fresh.js ·
 * play3.js)의 숫자다. 다시 정하지 않는다.
 */
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { CatShown } from '../catFollow.ts';
import { catClamp, catSoft } from '../catDice.ts';
import type { CatDir } from '../catLand.ts';
import { CAT_RUN_BEAT, CAT_WALK } from '../catPlan.ts';
import type { CatStep } from '../catPlan.ts';
import type { KittenPose } from './KittenModel.ts';

/** 사람이 데리고 있는 모습: 품인가 머리 위인가 · 화면에서 보는 쪽(0 앞 · 2 오른쪽 · 4 뒤 · 6 왼쪽) · 걷고 있나 · 그러기 시작한 지(초). */
export interface KittenBorne { how: 'arms' | 'head'; face: CatDir; going: boolean; since: number }
export interface KittenSense {
  /** 화면이 돌아간 만큼(90도 단위, 돌리는 중이면 소수). */
  yaw: number;
  borne: KittenBorne | null;
  /** 까만 고양이의 등에 있으면 그가 화면에서 보는 쪽. */
  under: CatDir | null;
  /** 움직임 '최소'. */
  reduce: boolean;
}
export interface KittenPosed {
  pose: KittenPose;
  shut: boolean;
  /** 옆으로 쓰러져 있다(누르는 자리와 머리의 자리가 다르다). side 는 머리가 있는 쪽(화면의 오른쪽이 1). */
  lying: boolean; side: 1 | -1;
  /** 제 몸의 회전을 부드럽게 잇지 않는다(도는 중이다). */
  spins: boolean;
  /** 1초에 몇 장으로 보나. */
  pace: number;
}

/** 자는 숨 · 앉아 있기 · 움직이기를 1초에 몇 장으로 보나. */
const PACE = { sleep: 4, sit: 11, move: 30 } as const;
/** 제자리에서 도는 빠르기(1초에 라디안) · 쓰러진 뒤 눈을 감기까지 · 자다가 일어나는 시간(초). */
const WHIRL = 7.8, DOZE = 1, RISE = 0.32;

/** 온몸이 도는 각도. 화면 밖을 보고 있어도 얼굴이 보이게 눌러 두고, 등을 돌리면 그대로 뒷모습이다. */
export function kittenTurn(dir: CatDir, yaw: number): number {
  const raw = dir * Math.PI / 4 - yaw * Math.PI / 2, a = Math.atan2(Math.sin(raw), Math.cos(raw));
  return Math.abs(a) > 2.2 ? a : catClamp(a, -0.9, 0.9);
}
/** 헬리콥터: 돌기 시작한 지 t 초에 돌아간 각도(점점 빨라진다). */
export const kittenWhirl = (t: number): number => t * 2 + t * t * 3.4;

/** 줄의 앞뒤에서 스르르 들고 난다(0~1). */
const inside = (since: number, long: number): number => catSoft(catClamp(since / 0.18, 0, 1)) * (1 - catSoft(catClamp((since - long + 0.2) / 0.18, 0, 1)));
/** 갸웃거리기가 고개를 빠르게 넘기는 때인가(5.4초의 되풀이 안에서). */
const tilting = (t: number): boolean => { const c = (t % 5.4) / 5.4; return (c > 0.41 && c < 0.47) || (c > 0.73 && c < 0.79); };

export function kittenPose(shown: CatShown, now: number, { yaw, borne, under, reduce }: KittenSense): KittenPosed {
  const { step, move } = shown, kid = step?.kid, since = step ? Math.max(0, now - step.t0) / 1000 : shown.t, long = step ? (step.t1 - step.t0) / 1000 : Infinity, h = kittenTurn(shown.dir, yaw);
  const made = (pose: KittenPose, pace: number, more: Partial<KittenPosed> = {}): KittenPosed => {
    const t = reduce ? pose.t : Math.floor(pose.t * pace + 1e-6) / pace;
    return { pose: { ...pose, t }, shut: false, lying: false, side: 1, spins: false, pace: reduce ? 0 : pace, ...more };
  };

  if (borne) {
    const { how, face, going, since: t } = borne, turned = Math.sin(face * Math.PI / 4);
    if (how === 'arms') return made({ mode: 'held', t: reduce ? 0.4 : t, h: face === 4 ? Math.PI : turned * 0.75 }, PACE.move);
    // 머리 위: 걸으면 몸을 싣고 흔들리고, 막 멈추면 좋아하다가 가만히 앉는다.
    if (going) return made({ mode: 'idle', t: reduce ? 0.3 : t, h: turned * 0.5, tilt: reduce ? 0 : Math.sin(t * 6) * 0.14 }, PACE.move);
    return t < 3 && !reduce ? made({ mode: 'pet', t: t * 0.5, h: 0 }, PACE.move) : made({ mode: 'idle', t: reduce ? 0.3 : t, h: 0 }, tilting(t) ? PACE.move : PACE.sit);
  }

  switch (move) {
    case 'walk': return made({ mode: 'walk', t: reduce ? 0 : shown.t * (1.5 / CAT_WALK.perCell), h }, PACE.move);
    case 'run': return made({ mode: 'walk', t: reduce ? 0 : shown.t / CAT_RUN_BEAT * 3.1, h }, PACE.move);
    case 'leap': return made({ mode: 'jump', t: 0, k: reduce ? 0.5 : Number(shown.opts?.k ?? 0.5), h }, PACE.move);
    case 'dangle': return made({ mode: 'held', t: reduce ? 0.4 : since, h }, PACE.move);
    case 'chase': {
      if (reduce) return made({ mode: 'spin', t: 0, h: 0 }, PACE.move);
      // 한 바퀴를 채우고 끝난다: 쓰러질 때 앞을 보고 있다. 헬리콥터는 점점 빨라진다.
      const turn = kid?.whirl === undefined ? since * (Number.isFinite(long) ? Math.max(1, Math.round(WHIRL * long / (Math.PI * 2))) * Math.PI * 2 / long : WHIRL) : kittenWhirl(kid.whirl + since), at = Math.floor(turn * 14 / (Math.PI * 2)) / 14 * Math.PI * 2;
      return made({ mode: 'spin', t: since, h: at % (Math.PI * 2) }, PACE.move, { spins: true });
    }
    case 'belly': {
      const side = kid?.side ?? 1, hold = kid?.hold ?? long - RISE;
      return made({ mode: 'flop', t: reduce ? 1 : since, side, hold: reduce ? 99 : hold, h: 0 }, since > 1 && since < hold ? PACE.sit : PACE.move, { lying: since < hold, side });
    }
    case 'curl': {
      // 정대준의 얼굴이 있는 쪽의 반대로 머리를 둔다: 등 너머로 보이되 그의 얼굴과 귀를 가리지 않는다.
      const side = under !== null ? (under >= 5 ? 1 : -1) : kid?.lean ? headTo(shown, step as CatStep, yaw) : kid?.side ?? 1, hold = under !== null ? 99 : long - RISE, shut = reduce || (since > DOZE && since < hold), lift = reduce ? 1 : catSoft(catClamp((since - 0.15) / 0.65, 0, 1));
      return made({ mode: 'flop', t: reduce ? 2 : since, side, hold: reduce ? 99 : hold, sound: shut, h: 0, ...(under !== null ? { tilt: side * lift } : {}) }, shut && since > DOZE + 0.4 ? PACE.sleep : PACE.move, { shut, lying: since < hold, side });
    }
    default: {
      const k = reduce ? 1 : inside(since, long), extra = { ...(kid?.tilt === undefined ? {} : { tilt: kid.tilt * k }), ...(kid?.nod === undefined ? {} : { nod: kid.nod * k }) };
      if (step?.way === 'rub') return made({ mode: 'pet', t: reduce ? 0 : since, h, ...extra }, PACE.move);
      const watch = step?.watch === 'tank' && !reduce ? { yaw: Math.sin(since * 0.7) * 0.45, pitch: -0.16 } : {};
      return made({ mode: 'idle', t: reduce ? 0.3 : since, h, ...watch, ...extra }, tilting(since) || (k < 1 && !!kid) ? PACE.move : PACE.sit);
    }
  }
}

/** 머리를 얹는 데(kid.lean)가 화면의 어느 쪽인가. */
function headTo(shown: CatShown, step: CatStep, yaw: number): 1 | -1 {
  const at = step.kid?.lean ?? shown, a = yaw * Math.PI / 2;
  return (at.x - shown.x) * Math.cos(a) - (at.z - shown.z) * Math.sin(a) >= 0 ? 1 : -1;
}

/** 사람 그림의 한 칸은 32점, 높이는 48점이다. 정수리로 보는 가운데의 너비(점)와, 한 줄에 이만큼(점) 넘게 찍혀 있어야 머리다. */
const PERSON = { dots: 32, middle: 20, least: 4 } as const;
const crowns = new WeakMap<object, number>();
/** 그 사람의 정수리가 발에서 몇 칸 위인가. 그린 캐릭터마다 다르므로 그림에서 잰다. up 이 1.5 를 넘으면 쓴 것이나 동작이 그림의 맨 위보다 솟아 있다는 뜻이다. */
export function kittenCrown({ w, h, data }: OfficePixels, up: number): number {
  if (up > 1.5) return up - 2 / PERSON.dots;
  let high = crowns.get(data);
  if (high === undefined) {
    let y = 0;
    for (; y < h; y++) { let count = 0; for (let x = (w - PERSON.middle) >> 1; x < (w + PERSON.middle) >> 1; x++) if (data[(y * w + x) * 4 + 3] >= 128) count++; if (count >= PERSON.least) break; }
    high = (h - y) / PERSON.dots;
    crowns.set(data, high);
  }
  // 발을 머리카락에 살짝 묻는다: 떠 보이지 않는다.
  return high - 1 / PERSON.dots;
}

/** 머리 가운데가 발에서 얼마나 떨어져 보이나(고양이의 도트). 표시와 이름표가 이 위에 뜬다. piled 면 까만 고양이의 얼굴 위에 뜨지 않게 더 옆으로 비킨다. */
export function kittenHeadOn({ pose, lying, side }: KittenPosed, piled = false): { u: number; v: number } {
  if (lying) return { u: side * (piled ? 34 : 12), v: piled ? 14 : 8 };
  return { u: 0, v: pose.mode === 'held' ? 25 : 23 };
}
