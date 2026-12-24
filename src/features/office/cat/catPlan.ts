/**
 * 고양이의 계획 — '언제부터 언제까지 어디에서 무엇을 한다'의 목록과, 어느 시각의 모습을 바로 읽는 법, 그 목록을 짓는 길잡이(CatRoute).
 *
 * 앞에서부터 따라 계산하지 않는다: 시각 하나를 넣으면 그때의 자리와 자세가 나온다. 그래서 창이 가려졌다 돌아와도, PC 가 잠들었다 깨도,
 * 나중에 들어온 사람도 바로 맞는 자리를 본다. 계획은 모두 순수한 값이고 모든 PC 가 같은 것을 짓는다(catDay.ts · catAnchor.ts).
 */
import type { CatMove, CatPoseOptions } from './art/catArt.ts';
import { catClamp, catDraw, catFar, catHop, catLerp, catSoft } from './catDice.ts';
import { catAlong, catDirOf, catSpotAt } from './catLand.ts';
import type { CatDir, CatLand, CatPath, CatPoint, CatSpot } from './catLand.ts';
import { CAT_GAIT } from './catOften.ts';

export interface CatPlace { x: number; z: number; y: number }
/** 머리 위에 뜨는 작은 그림: 하트 · 잠 · 느낌표 · 말줄임 · 물음표. */
export type CatEmoteName = 'heart' | 'z' | 'bang' | 'dots' | 'ask';

/** 책상 물건을 톡톡 치는 한 번(시간표의 툭툭 · 빤히 보며 하나씩). */
export interface CatTap {
  /** 어느 때의 몇 번째인지. 같은 툭툭이면 모든 PC 에서 같은 이름이다. */
  key: string;
  /** 책상의 가구 id. */
  desk: string;
  /** 물건이 떨어지는 때들(그 줄이 시작한 뒤 ms). */
  beats: readonly number[];
  /** 씨앗(고를 물건 · 떨어질 자리 · 잡동사니의 길). */
  r: number;
  /** 물건 대신 사람을 빤히 본다 · 책장 위에서 책을 민다. */
  stare?: true; books?: true;
}

/** 소리 내어 우는 것: 야옹 · 짧은 대답 · 하악. 어느 목소리인지는 화면 쪽(sound/catCries.ts)이 안다. */
export type CatCry = 'meow' | 'ask' | 'hiss';

/** 덧씌우는 몸짓(고개 · 귀): 고개 비비기 · 손 냄새 맡기 · 겁내기 · 귀 까딱 · 입에 물기 · 새침. 셈은 화면 쪽(render/catManner.ts)이다. */
export type CatManner = 'rub' | 'sniff' | 'shy' | 'twitch' | 'carry' | 'proud';

/** 아기 고양이의 줄에만 적는 것(kittenDay.ts · kittenPlay.ts). 몸짓은 CatMove 를 같이 쓰고, 화면이 아기 고양이의 것으로 옮긴다(render/kittenManner.ts). */
export interface CatKid {
  /** 까만 고양이의 등에 올라간다 · 있다 · 굴러떨어진다. 어디에 놓을지는 화면이 정한다: 그의 얼굴과 귀를 가리지 않는 등 너머다. */
  on?: 'climb' | 'stay' | 'fall';
  /** 캣타워 밑동의 구멍 속에서 내다본다. */
  den?: true;
  /** 쓰러지는 쪽(-1 이면 머리가 왼쪽)과, 누워 있다 일어나는 때(그 줄이 시작한 뒤 초). */
  side?: 1 | -1; hold?: number;
  /** 여기에 머리를 얹고 눕는다(도넛 방석의 가운데): 화면에서 그쪽으로 쓰러진다. */
  lean?: CatPoint;
  /** 갸웃 · 끄덕(위를 보면 -). */
  tilt?: number; nod?: number;
  /** 매달린 공을 치는 때들(그 줄이 시작한 뒤 ms). */
  bat?: readonly number[];
  /** 헬리콥터: 이 줄이 시작할 때까지 돌고 있던 시간(초). */
  whirl?: number;
  /** 높이가 바뀌는 모양: 스르르 떠오르기 · 뚝 떨어지기. */
  ease?: 'soft' | 'drop';
}

/** 테라스의 작은 일: 난간에 새가 앉았다 간다. 화면이 그린다(알리지 않는다). */
export interface CatBird { t0: number; x: number; z: number; y: number; r: number }

export interface CatStep {
  t0: number; t1: number;
  move: CatMove;
  x: number; z: number; y: number;
  dir: CatDir;
  /** 걷기 · 달리기 · 미끄러지기: 이 길을 고른 빠르기로 간다(높이는 y 그대로). */
  path?: CatPath;
  /** 뛰기 · 떨어지기: 닿는 자리와 솟는 높이. */
  to?: CatPlace; hop?: number;
  /** 쉬는 자리(뛰어오르고 내리는 줄에도 적는다). 사람이 그 자리에 앉아 있으면 곁의 바닥에서 한다. */
  spot?: CatSpot;
  tap?: CatTap;
  bird?: CatBird;
  /** 자세에 넘기는 것. */
  opts?: CatPoseOptions;
  /** 자세의 시계: [처음, 빠르기]. 없으면 0초부터 제 빠르기. */
  beat?: readonly [number, number];
  /** 두리번거리기: 이 씨앗으로 고개를 돌린다(gaze). */
  look?: number;
  /** 화면이 고개를 정하는 것: 수조의 물고기 따라 보기 · 테라스의 거리 구경 · 창의 빗방울 · 낚싯대의 끝. */
  watch?: 'tank' | 'deck' | 'window' | 'bait';
  /** 머리 위의 그림들: [무엇, 그 줄이 시작한 뒤 ms]. */
  emotes?: ReadonlyArray<readonly [CatEmoteName, number]>;
  /** 하는 소리(글자). */
  say?: string;
  /** 내는 소리: [무엇, 그 줄이 시작한 뒤 ms]. 입도 그때 벌어진다. */
  voice?: ReadonlyArray<readonly [CatCry, number]>;
  /** 골골거린다(쓰다듬을 때 · 무릎에서). */
  purr?: true;
  /** 키보드를 깔고 누워 쳐지는 글자의 씨앗(catHabits.ts 의 catTyped). */
  type?: number;
  way?: CatManner;
  /** 물고 온 선물: 몇 번째 것이 어디에. 자리가 없으면 입에 물고 있다. */
  gift?: { g: number; at?: CatPoint };
  /** 상자 안에서 얼마나 숨었나: 눈만 내민다 · 뚜껑을 덮고 숨는다. 없으면 앉은 키대로 보인다(화면의 셈은 render/catCrateView.ts). */
  tuck?: 'eyes' | 'lid';
  kid?: CatKid;
}

/** end 는 칸의 계획이 끝나고 앉아 있을 자리다(다음 칸이 거기서 시작한다). */
export interface CatPlan { t0: number; t1: number; steps: readonly CatStep[]; end?: CatSpot }

/** 어느 순간의 고양이. */
export interface CatSeen {
  x: number; z: number; y: number;
  /** 발밑의 높이(그림자를 놓는다). */
  ground: number;
  dir: CatDir;
  move: CatMove;
  /** 그 자세의 시각(초). 걸을 때는 다리의 박자다(간 거리로 센다). */
  t: number;
  opts?: CatPoseOptions;
  step: CatStep;
}

/**
 * 걸음의 박자. 보폭(reach, 고양이의 도트)이 정해지면 발이 바닥에서 미끄러지지 않는 박자가 정해진다: 발은 한 바퀴의 0.62 동안 땅을 딛고
 * 그동안 2×reach 만큼 뒤로 간다. 걷는 자세는 1초에 1.25바퀴이므로 한 칸(64점)에 흐르는 자세의 시간이 아래 perCell 이다.
 */
export const CAT_WALK = { reach: 10, perCell: (0.62 * 64) / (2 * 10) / 1.25 } as const;
/** 달리는 자세의 빠르기(배). 한 바퀴에 네 장쯤 보인다. */
export const CAT_RUN_BEAT = 1.3;

export function catStepAt(plan: CatPlan, t: number): CatStep {
  const { steps } = plan;
  let low = 0, high = steps.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (steps[mid].t0 <= t) low = mid; else high = mid - 1; }
  return steps[low];
}

/** 어느 시각의 모습. 계획의 앞뒤를 벗어난 시각이면 처음 · 끝의 모습이다. */
export const catSeenAt = (plan: CatPlan, t: number): CatSeen => catStepSeen(catStepAt(plan, t), t);

const LOOK = 1.7;
/** 두리번거리는 고개: 1.7초마다 볼 곳을 바꾸고 0.25초에 돌린다. */
export function catLook(seed: number, since: number): { up: number; side: number } {
  const n = Math.floor(since / LOOK), k = catSoft(catClamp((since - n * LOOK) / 0.25, 0, 1));
  const at = (i: number) => (i < 0 ? { up: 0.04, side: 0 } : { up: catDraw(seed, i, 'u') * 0.3 - 0.06, side: catDraw(seed, i, 'q') < 0.3 ? 0 : catDraw(seed, i, 's') * 1.7 - 0.85 });
  const a = at(n - 1), b = at(n);
  return { up: catLerp(a.up, b.up, k), side: catLerp(a.side, b.side, k) };
}

const ramp = (t: number, a: number, b: number): number => catSoft(catClamp((t - a) / (b - a), 0, 1));
/** 톡 치는 앞발: 때(ms)마다 들었다가 민다. 물건은 그때 떨어지기 시작한다. */
export function catPaw(tap: CatTap, since: number): { reach: number; lift: number; stare: number } {
  let reach = 0, lift = 0, stare = tap.stare ? 1 : 0;
  for (const beat of tap.beats) {
    const u = (since - beat) / 1000;
    if (u > -0.3 && u < 0.5) stare = 0;
    if (u < -0.3 || u > 0.26) continue;
    lift = Math.max(lift, ramp(u, -0.3, -0.12) * (1 - ramp(u, -0.06, 0.12)));
    reach = Math.max(reach, 1.5 * ramp(u, -0.08, 0) * (1 - ramp(u, 0.08, 0.26)));
  }
  return { reach, lift, stare };
}

export function catStepSeen(step: CatStep, t: number): CatSeen {
  const long = step.t1 - step.t0, k = long > 0 ? catClamp((t - step.t0) / long, 0, 1) : 1, since = Math.max(0, Math.min(t, step.t1) - step.t0) / 1000;
  const time = step.beat ? step.beat[0] + since * step.beat[1] : since;
  if (step.path) {
    const far = step.path.far * k, at = catAlong(step.path, far), base = { x: at.x, z: at.z, y: step.y, ground: step.y, dir: step.path.far > 0 ? at.dir : step.dir, move: step.move, step };
    if (step.move === 'walk') return { ...base, t: far * CAT_WALK.perCell, opts: { reach: CAT_WALK.reach, ...step.opts } };
    return { ...base, t: step.move === 'run' ? since * CAT_RUN_BEAT : time, ...(step.opts ? { opts: step.opts } : {}) };
  }
  if (step.to) {
    const { to } = step, y = catLerp(step.y, to.y, k) + catHop(k) * (step.hop ?? 0.3);
    // 그림자는 지금 아래에 있는 것 위에: 올라갈 때는 닿기 직전까지 바닥, 내려올 때는 떠난 뒤부터 바닥이다.
    const ground = to.y > step.y ? (k > 0.72 ? to.y : step.y) : k < 0.28 ? step.y : to.y;
    return { x: catLerp(step.x, to.x, k), z: catLerp(step.z, to.z, k), y, ground, dir: step.dir, move: step.move, t: time, step, ...(step.move === 'leap' ? { opts: { ...step.opts, k } } : step.opts ? { opts: step.opts } : {}) };
  }
  const opts = step.tap ? { ...step.opts, ...catPaw(step.tap, since * 1000) } : step.look === undefined ? step.opts : { ...step.opts, ...catLook(step.look, since) };
  return { x: step.x, z: step.z, y: step.y, ground: step.y, dir: step.dir, move: step.move, t: time, step, ...(opts ? { opts } : {}) };
}

/** 자고 있는 줄인가. 자는 고양이는 만져도 깨지 않고, 부르면 하품부터 한다. */
export const catAsleep = (step: CatStep): boolean => step.move === 'curl' || ((step.move === 'loaf' || step.move === 'belly') && !step.opts?.awake);

/**
 * 사람이 앉아 있는 자리의 고양이: 같은 일을 곁의 바닥에서 한다. 뛰어오르고 내리는 줄은 바닥에 그대로 서 있는다. 누가 쓰고 있는 러닝머신이면 멈추게
 * 하지 않고 뒤에 앉아 구경한다. taken 은 지금 누가 앉아 있는 자리(의자 · 소파의 자리 id, 러닝머신이면 CAT_GYM 과 가구의 id)인가.
 */
export function catYield(seen: CatSeen, taken: (seat: string) => boolean): CatSeen {
  const { step } = seen, { spot, to } = step;
  if (!spot?.seat || !taken(spot.seat)) return seen;
  const at = { ...seen, x: spot.stand.x, z: spot.stand.z, y: 0, ground: 0 };
  if (spot.kind === 'belt') return { ...at, move: 'gaze', dir: spot.dir, opts: { up: 0.24 }, step: { t0: step.t0, t1: step.t1, move: 'gaze', x: at.x, z: at.z, y: 0, dir: spot.dir, spot } };
  return to ? { ...at, move: 'stand', opts: undefined } : at;
}

// ─── 짓기 ───

/** 뛰어오르기와 내리기의 시간(ms). via 는 캣타워의 가운데 칸에서 꼭대기를 올려다보는 동안이다. */
export const CAT_LEAP = { ready: 620, up: 430, down: 380, land: 160, via: 850 } as const;
type More = Partial<Pick<CatStep, 'spot' | 'opts' | 'watch' | 'tap' | 'beat' | 'look' | 'emotes' | 'say' | 'bird' | 'dir' | 'way' | 'gift' | 'tuck' | 'voice' | 'purr' | 'type' | 'kid'>>;
/** 뛰어드는 시간(ms)과 높이(칸): 상자의 벽을 넘는다. */
export const CAT_INTO_BOX = { up: 500, down: 440, hop: 0.72, out: 0.6 } as const;
export type CatGait = 'walk' | 'run';

/** 계획을 앞에서부터 지어 나간다: 지금의 시각과 자리를 들고, 한 일마다 한 줄씩 붙인다. */
export class CatRoute {
  readonly land: CatLand;
  readonly steps: CatStep[] = [];
  readonly from: number;
  t: number; x: number; z: number; y: number; dir: CatDir;
  /** 지금 앉은 자리. 아무 데나 있으면 null. */
  spot: CatSpot | null;
  /** 걷고 달린 시간(ms). */
  walked = 0;
  /** 다른 고양이가 있는 바닥(사람 곁에 갈 때 그 자리는 비킨다). */
  other: CatPoint | null = null;

  constructor(land: CatLand, t: number, at: CatPlace & { dir: CatDir; spot?: CatSpot | null }) {
    this.land = land; this.from = this.t = t;
    this.x = at.x; this.z = at.z; this.y = at.y; this.dir = at.dir; this.spot = at.spot ?? null;
  }

  /** 지금 여기에서 이어지는 다른 길잡이(걸리는 시간을 재 볼 때 쓴다). */
  probe(): CatRoute { return new CatRoute(this.land, this.t, this); }

  private push(step: Omit<CatStep, 't0' | 't1'>, ms: number): void {
    if (ms <= 0) return;
    this.steps.push({ ...step, t0: this.t, t1: this.t + ms });
    this.t += ms;
  }

  /** 그 자리에서 ms 동안 한다. */
  act(move: CatMove, ms: number, more: More = {}): this {
    const { dir = this.dir, ...rest } = more;
    this.push({ move, x: this.x, z: this.z, y: this.y, dir, ...(this.spot ? { spot: this.spot } : {}), ...rest }, ms);
    this.dir = dir;
    return this;
  }

  /** 뛰어서 (또는 떨어져) 그 자리에 닿는다. */
  leap(to: CatPlace, ms: number, hop: number, move: CatMove = 'leap', more: More & { spot?: CatSpot } = {}): this {
    const { dir = catDirOf(to.x - this.x, to.z - this.z, this.dir), ...rest } = more;
    this.push({ move, x: this.x, z: this.z, y: this.y, dir, to: { x: to.x, z: to.z, y: to.y }, hop, ...rest }, ms);
    this.dir = dir;
    this.x = to.x; this.z = to.z; this.y = to.y; this.spot = null;
    return this;
  }

  /** 정해 둔 길을 고른 빠르기로 간다(책상 위를 달릴 때도 쓴다). */
  along(path: CatPath, move: CatMove, ms: number, more: More & { spot?: CatSpot } = {}): this {
    const end = path.points[path.points.length - 1];
    this.push({ move, x: this.x, z: this.z, y: this.y, dir: this.dir, path, ...more }, ms);
    this.walked += ms;
    if (path.far > 0) this.dir = catAlong(path, path.far).dir;
    this.x = end.x; this.z = end.z; this.spot = null;
    return this;
  }

  /** 높은 데 있으면 곁의 바닥으로 뛰어내린다. */
  down(): this {
    if (this.y <= 0) return this;
    const spot = this.spot ?? catSpotAt(this.land, this.x, this.z, this.y), foot = spot?.stand ?? this.land.near(this.x, this.z, 4) ?? { x: this.x, z: this.z }, box = spot?.kind === 'box';
    return this.leap({ x: foot.x, z: foot.z, y: 0 }, box ? CAT_INTO_BOX.down : CAT_LEAP.down, box ? CAT_INTO_BOX.out : 0.16, 'leap', spot ? { spot } : {}).act('stand', CAT_LEAP.land);
  }

  /** 바닥의 그 자리까지 간다. 길이 없으면 false(내려오기만 한다). */
  floor(to: CatPoint, gait: CatGait = 'walk', more: More = {}): boolean {
    this.down();
    const path = this.land.path({ x: this.x, z: this.z }, to);
    if (!path) return false;
    if (path.far > 0.02) this.along(path, gait, path.far / CAT_GAIT[gait] * 1000, more);
    return true;
  }

  /** 그 자리까지 가서(높으면 뛰어올라) 앉을 쪽을 본다. 벌써 거기면 아무 일도 없다. 길이 없으면 false. */
  goto(spot: CatSpot, gait: CatGait = 'walk'): boolean {
    if (this.spot?.id === spot.id) return true;
    // 같은 책상 · 같은 책장 위의 옆자리면 내려오지 않고 위에서 걷는다.
    if (this.spot && this.y > 0 && this.spot.prop === spot.prop && this.y === spot.y) {
      const path = catLine({ x: this.x, z: this.z }, spot);
      this.along(path, 'walk', path.far / CAT_GAIT.walk * 1000);
      this.spot = spot; this.dir = spot.dir;
      return true;
    }
    if (!this.floor(spot.stand, gait)) return false;
    const box = spot.kind === 'box', { via } = spot;
    if (spot.y > 0) this.act('wiggle', CAT_LEAP.ready, { dir: catDirOf((via ?? spot).x - this.x, (via ?? spot).z - this.z, this.dir) });
    // 캣타워의 꼭대기는 가운데 칸을 딛고 오른다.
    if (via) this.leap(via, CAT_LEAP.up, 0.34, 'leap', { spot }).act('gaze', CAT_LEAP.via, { spot, dir: catDirOf(spot.x - via.x, spot.z - via.z, this.dir), opts: { up: 0.34 } });
    if (spot.y > 0) this.leap(spot, box ? CAT_INTO_BOX.up : CAT_LEAP.up, box ? CAT_INTO_BOX.hop : 0.34, 'leap', { spot });
    this.spot = spot;
    this.dir = spot.dir;
    return true;
  }

  /** 그 자리까지 걸리는 시간(ms). 길이 없으면 Infinity. */
  cost(spot: CatSpot, gait: CatGait = 'walk'): number {
    if (this.spot?.id === spot.id) return 0;
    const probe = this.probe();
    return probe.goto(spot, gait) ? probe.t - this.t : Infinity;
  }

  /** a 에 들렀다 b 까지 가는 데 걸리는 시간(ms). */
  via(a: CatSpot, b: CatSpot): number {
    const probe = this.probe();
    return probe.goto(a) && probe.goto(b) ? probe.t - this.t : Infinity;
  }

  plan(): CatPlan {
    if (this.steps.length === 0) this.act('sit', 1);
    return { t0: this.from, t1: this.t, steps: this.steps };
  }
}

/** 곧은 선들을 길로 만든다(책상 위처럼 길찾기가 필요 없는 곳). 점은 지금의 값으로 적어 둔다 — 짓는 중인 길잡이(CatRoute)를 넘겨도 된다. */
export function catLine(...through: readonly CatPoint[]): CatPath {
  const points = through.map(({ x, z }) => ({ x, z })), at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + catFar(points[i - 1].x, points[i - 1].z, points[i].x, points[i].z));
  return { points, at, far: at[at.length - 1] };
}
