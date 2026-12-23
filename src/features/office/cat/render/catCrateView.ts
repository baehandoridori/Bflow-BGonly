/**
 * 상자의 몸짓 — 계획(언제 뛰어들고 어디까지 걸어가나)에서 상자가 지금 어떤 모습인지와, 안의 고양이를 얼마나 내려 그릴지를 셈한다. three 도 DOM 도 없다.
 *
 * 고양이는 상자의 앞벽 뒤로 내려가 눈만 내놓는다: 그림을 화면의 판에서 내리면 발이 상자 앞의 바닥에 나타나므로, 세계의 높이를 바닥 아래로 내린다(앞벽과 바닥이
 * 저절로 가린다). 상자째 걸을 때는 상자가 들리고 뒤뚱거리며, 밑으로 나온 앞발 둘이 번갈아 딛는다 — 딛는 발은 바닥에서 미끄러지지 않는다.
 */
import { CAT_DOTS, catHeadOf } from '../art/catArt.ts';
import { CAT_BOX } from '../art/catBox.ts';
import type { CatCrate } from '../catCrate.ts';
import { catClamp, catFar, catLerp, catSoft } from '../catDice.ts';
import { catDirOf } from '../catLand.ts';
import type { CatDir, CatPoint } from '../catLand.ts';
import type { CatPlan, CatStep } from '../catPlan.ts';
import type { CatBoxPaw, CatBoxView } from './CatBox.ts';
import { catSpotOn } from './catFrames.ts';

export interface CatCrateSeen {
  view: CatBoxView;
  /** 안의 고양이를 이만큼(칸) 낮게 그린다. */
  sink: number;
  /** 머리를 상자의 한가운데로 옮길 몫(0~1): 숨어서 내다보는 동안 1 이다. */
  mid: number;
  /** 상자 안의 고양이가 보는 쪽. 옆으로 걸어갈 때도 두 눈이 보이게 비스듬히 돌린다. 상자 밖이면 null. */
  dir: CatDir | null;
  /** 상자의 모습이 다음에 달라질 때까지(ms). 움직이는 중이면 0. */
  next: number;
}
export interface CatCrateSense { yaw: number; flat: number; reduce: boolean }

/** 날개가 쉬는 각도 · 덮은 각도(뒤 · 왼쪽 · 오른쪽). 덮으면 두 날개가 머리 양옆에 지붕처럼 기댄다(머리보다 좁게 오므리면 얼굴이 네모나게 잘린다). */
const OPEN = [1, 1.7, 1.7] as const, SHUT = [-0.3, -0.85, -0.85] as const;
/** 눈이 앞벽의 윗변에서 이만큼(도트) 위에 보인다. */
const PEEP = { eyes: 5, lid: 3 } as const;
/** 앉아 있을 때는 엉덩이까지만 상자 안이다(칸). */
const SEAT = 0.16;
/** 뚜껑을 덮고 숨어 있는 동안 가끔 까딱하는 때(초): 이만큼마다, 이때부터 이때까지. */
const FLICK = { every: 3.4, from: 2.9, to: 3.2 } as const;
/** 넘어가는 몸짓이 모두 끝나는 때(초): 숨고 나오기 · 뛰어든 뒤. */
const TUCKED = 0.36, SETTLED = 0.9;
/** 상자째 걷는 한 걸음(칸)과, 걸음마다 들리는 높이(칸) · 뒤뚱거리는 각도. */
const PACE = 0.19, LIFT = { low: 0.1, hop: 0.05 } as const, ROLL = 0.055;
/** 고양이가 빠져나간 상자가 제자리로 돌아가는 빠르기(초당 칸). */
const BACK = 1.7;
/** 기본 시점에서 내려다보는 각도(47도)의 사인. */
const SIN47 = 0.7313537;
/** 비스듬히 돌린 쪽: 옆은 앞쪽 비스듬히. */
const SHOWN: readonly CatDir[] = [0, 1, 1, 3, 4, 5, 7, 7];

/** 상자 안에 있는 줄인가(뛰어들고 나오는 줄은 아니다). */
const inside = (step: CatStep | null | undefined): boolean => step?.spot?.kind === 'box' && !step.to;
const ramp = (t: number, a: number, b: number): number => catSoft(catClamp((t - a) / (b - a), 0, 1));

/** 앉아서 볼 때의 머리 가운데가 발에서 화면으로 얼마나 떨어져 있나(도트). dir 은 화면의 방향이다. */
export const catCrateHead = (dir: CatDir): { u: number; v: number } => catSpotOn(dir, catHeadOf('gaze', 0, {}));
const EYES = catCrateHead(0).v - 1;

/** 지금의 상자. at 은 상자가 서 있는 자리(CatCrateWalk 가 준다). plan 은 고양이가 따르는 계획(사람에게 붙어 있거나 뒤쫓아 달리는 중이면 null). */
export function catCrateSeen(at: CatPoint, plan: CatPlan | null, now: number, { yaw, flat, reduce }: CatCrateSense): CatCrateSeen {
  const steps = plan?.steps ?? [], i = steps.findIndex((one) => now < one.t1), step = steps[i], was = steps[i - 1], since = step ? (now - step.t0) / 1000 : 0;
  const rest: CatBoxView = { x: at.x, z: at.z, lift: 0, roll: 0, pitch: 0, press: 1, flaps: OPEN, paws: null };
  if (!step) return { view: rest, sink: 0, mid: 0, dir: null, next: Infinity };
  const own = inside(step), before = inside(was), tuck = own ? step.tuck : undefined, quick = reduce ? 9 : since;
  let next = Infinity;

  // 뛰어들고 뛰어나온 뒤: 눌렸다 퍼지고, 날개가 흔들리다 멎는다.
  let press = 1, sway = 0;
  if (!reduce) for (const one of [step, was, steps[i - 2]]) {
    if (!one?.to || one.spot?.kind !== 'box') continue;
    const age = (now - (one.to.y > 0 ? one.t1 : one.t0)) / 1000;
    if (age < 0 || age > SETTLED) continue;
    next = 0;
    if (age < 0.3) press = Math.min(press, 1 - 0.15 * Math.sin(Math.PI * age / 0.3));
    sway += 0.42 * Math.exp(-age * 4.5) * Math.sin(age * 19) * (1 - age / SETTLED);
  }

  // 뚜껑: 숨을 때는 내려간 뒤에 덮고, 나올 때는 뚜껑부터 연다. 숨어 있는 동안에는 가끔 까딱한다.
  const lid = catLerp(before && was.tuck === 'lid' ? 1 : 0, tuck === 'lid' ? 1 : 0, tuck === 'lid' ? ramp(quick, 0.12, 0.34) : ramp(quick, 0, 0.16));
  if (tuck === 'lid' && !reduce) {
    const beat = since % FLICK.every;
    if (beat > FLICK.from && beat < FLICK.to) { next = 0; sway += 0.16 * Math.sin((beat - FLICK.from) / (FLICK.to - FLICK.from) * Math.PI); } else next = Math.min(next, ((beat < FLICK.from ? FLICK.from : FLICK.every + FLICK.from) - beat) * 1000);
  }
  if (!reduce && since < TUCKED && (own || before)) next = 0;
  const flaps = OPEN.map((open, n) => catLerp(open, SHUT[n], lid) + sway * (n === 2 ? 1 : n ? 0.8 : -0.7)) as unknown as CatBoxView['flaps'];

  // 앞벽의 윗변 위로 눈만 나오게: 화면을 얼마나 눕혀 보고 돌려 보는지에 따라 앞벽이 가리는 높이가 다르다.
  const sin = catClamp(flat * SIN47, 0, 0.995), cos = Math.sqrt(1 - sin * sin), turn = yaw * Math.PI / 2, reach = Math.abs(Math.cos(turn)) * CAT_BOX.deep + Math.abs(Math.sin(turn)) * CAT_BOX.half;
  const edge = CAT_BOX.high * cos - reach * sin, deep = (one: CatStep | undefined) => (!inside(one) ? 0 : one?.tuck ? Math.max(SEAT, (EYES - edge - PEEP[one.tuck]) / Math.max(0.2, cos) / CAT_DOTS) : SEAT);
  const going = tuck ? ramp(quick, 0, 0.2) : ramp(quick, own && before ? 0.08 : 0, 0.3), sink = catLerp(deep(was), deep(step), going), mid = catLerp(before && was.tuck ? 1 : 0, tuck ? 1 : 0, going);

  const path = own ? step.path : undefined;
  if (!path || path.far < 0.05) return { view: { ...rest, press, flaps }, sink, mid, dir: own ? SHOWN[step.dir] : null, next };
  const [a, b] = path.points, long = catFar(a.x, a.z, b.x, b.z) || 1, dx = (b.x - a.x) / long, dz = (b.z - a.z) / long, dir = SHOWN[catDirOf(dx, dz)];
  if (reduce) return { view: { ...rest, flaps }, sink, mid, dir, next: 0 };

  // 상자째 걷기: 걸음의 수가 거리에 딱 떨어지게 맞춘다. 들린 만큼 앞벽도 올라가므로 고양이도 같이 올라간다.
  const far = path.far * catClamp((now - step.t0) / (step.t1 - step.t0), 0, 1), count = Math.max(2, Math.round(path.far / PACE)), pace = path.far / count, n = Math.min(count - 1, Math.floor(far / pace)), k = catClamp(far / pace - n, 0, 1);
  const up = Math.min(ramp(far, 0, 0.1), 1 - ramp(far, path.far - 0.1, path.far)), hop = Math.sin(Math.PI * k), lift = up * (LIFT.low + LIFT.hop * hop), roll = up * ROLL * hop * (n % 2 ? 1 : -1), across = Math.abs(dx) > 0.5;
  // 보는 쪽의 앞발 둘(먼 쪽은 상자에 가린다): 딛는 발은 상자가 나아간 만큼 뒤로 밀려 바닥의 그 자리에 있고, 드는 발은 앞으로 나간다. 보는 쪽으로 올 때는 앞발이 상자
  // 밖으로 떨어져 나와 보이지 않게 그만큼 안쪽에서 움직인다.
  const cosT = Math.cos(turn), sinT = Math.sin(turn), near = (reach - 1.5) / CAT_DOTS - Math.abs(dx * sinT + dz * cosT) * pace * 0.22, wide = (Math.abs(cosT) * CAT_BOX.half + Math.abs(sinT) * CAT_BOX.deep) * 0.55 / CAT_DOTS;
  const paws: CatBoxPaw[] = [-1, 1].map((hand, pair) => {
    const swing = pair === n % 2, along = (swing ? k - 0.5 : 0.5 - k) * pace;
    return { x: sinT * near + cosT * wide * hand + dx * along, z: cosT * near - sinT * wide * hand + dz * along, up: swing ? up * 0.05 * hop : 0 };
  });
  return { view: { ...rest, lift, roll: across ? roll : roll * 0.6, pitch: across ? 0 : roll * 0.6, press, flaps, paws }, sink: sink - lift, mid, dir, next: 0 };
}

/** 상자가 서 있는 자리: 안에 고양이가 있으면 고양이와 함께 가고, 걸어 나온 데서 고양이만 빠져나갔으면 스르륵 제자리로 돌아간다. */
export class CatCrateWalk {
  private at: (CatPoint & { of: string }) | null = null;
  /** 제자리로 돌아가는 중인가. */
  away = false;

  /** cat 은 화면의 고양이(계획의 줄을 따르고 있을 때만 step 이 있다). dt 는 앞 장에서 지난 시간(초) — 오래 쉬었으면 바로 그 자리다. */
  step(home: CatCrate, cat: { x: number; z: number; step: CatStep | null } | null, dt: number): CatPoint {
    const of = `${home.x},${home.z}`, was = this.at?.of === of && dt < 0.25 ? this.at : null;
    if (cat && inside(cat.step)) { this.at = { of, x: cat.x, z: cat.z }; this.away = false; return this.at; }
    const far = was ? catFar(was.x, was.z, home.x, home.z) : 0, k = !was || far < 1e-3 ? 1 : Math.min(1, dt * BACK / far);
    this.at = { of, x: catLerp(was?.x ?? home.x, home.x, k), z: catLerp(was?.z ?? home.z, home.z, k) };
    this.away = k < 1;
    return this.at;
  }
}
