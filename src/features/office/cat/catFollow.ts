/**
 * 화면의 고양이 — 계산한 자리를 그대로 그리지 않고 따라가게 한다. 배치가 바뀐 순간, 시계가 조금 다른 PC, 늦게 도착한 소식이 모두 여기서 흡수된다.
 *
 * 어긋남이 작으면 0.3초에 잇고, 여섯 칸 안이고 길이 있으면 달려가고, 더 멀면 0.2초에 사라졌다 나타난다. 사람을 졸졸 따라가는 동안의 걸음(CatHeel)도
 * 여기 있다: 자리가 그 사람이 화면에 보이는 자리에서 나오므로 PC 마다 조금 다르고, 그래도 된다.
 */
import type { CatMove, CatPoseOptions } from './art/catArt.ts';
import { catClamp, catFar, catSoft } from './catDice.ts';
import { catAlong, catDirOf } from './catLand.ts';
import type { CatDir, CatLand, CatPath, CatPoint } from './catLand.ts';
import { CAT_GAIT } from './catOften.ts';
import { CAT_RUN_BEAT, CAT_WALK } from './catPlan.ts';
import type { CatSeen, CatStep } from './catPlan.ts';

/** 화면에 그릴 고양이. alpha 는 사라졌다 나타나는 동안만 1 보다 작다. */
export interface CatShown {
  x: number; z: number; y: number; ground: number;
  dir: CatDir; move: CatMove; t: number; opts?: CatPoseOptions;
  alpha: number;
  /** 지금 따르는 계획의 줄. 뒤쫓아 달리거나 있던 데서 사라지는 중이면 null(그 줄의 몸짓 · 하트를 그리지 않고, 상자에 내려앉지도 않는다). */
  step: CatStep | null;
}

/** 어긋남이 이 안이면 부드럽게 잇는다 · 이 안이면 달려간다(칸). 뒤쫓는 빠르기(초당 칸). */
const NEAR = 1.3, RUN = 6.5, FAST = 7.5;
/** 제멋대로 있던 데서 이 안에 있는 제자리로는 걸어서 돌아간다: 거리(칸)와 빠르기(초당 칸). 이만큼 안이면 온 것이다. */
const STROLL = { far: 2.6, speed: 1.9, near: 0.1 } as const;
/** 이만큼 만에 다시 그리면(창이 가려졌다 돌아왔다) 이을 것 없이 바로 그 자리다(ms). */
const SLEPT = 1200;
const VANISH = 100;
/** 안아 들 때 있던 데서 품까지, 내려놓을 때 품에서 바닥까지 가는 시간(ms). */
export const CAT_SCOOP = 140;

export class CatFollow {
  private last: { x: number; z: number; y: number; at: number } | null = null;
  private goal: { x: number; z: number; y: number } | null = null;
  /** 화면의 자리 - 계산한 자리. */
  private off = { x: 0, z: 0, y: 0 };
  private chase: { path: CatPath; far: number; end: CatPoint; t: number; walk: boolean } | null = null;
  private fade: { at: number; x: number; z: number; y: number; shown: CatShown } | null = null;
  /** 품에 안긴 때. 안겨 있지 않으면 null. */
  private held: number | null = null;
  /** 앞 장까지 계획을 떠나 있었다(stay). */
  private strayed = false;

  /** 지금 화면의 자리(붙어 있기를 끝낼 때 쓴다). */
  get at(): { x: number; z: number; y: number } | null { return this.last && { x: this.last.x, z: this.last.z, y: this.last.y }; }
  /** 계산한 자리로 가는 중인가(잇기 · 달려가기 · 사라졌다 나타나기 · 안아 드는 순간). 그동안은 같은 자세여도 자꾸 그린다. */
  get busy(): boolean { return !!this.chase || !!this.fade || this.off.x !== 0 || this.off.z !== 0 || this.off.y !== 0; }

  reset(): void { this.last = this.goal = this.chase = this.fade = this.held = null; this.off = { x: 0, z: 0, y: 0 }; this.strayed = false; }

  /** 화면의 고양이가 계획을 떠나 이 자리에서 이러고 있다(사이렌에 놀랐다 — render/catScare.ts). 다시 step 을 부르면 여기서부터 계획을 따라잡는다. */
  stay(shown: CatShown, now: number): void {
    this.reset();
    this.shown = { ...shown, y: shown.ground };
    this.last = { x: shown.x, z: shown.z, y: shown.ground, at: now };
    this.strayed = true;
  }

  /** 품에 안겨 있다: 안은 사람이 그려진 자리가 곧 고양이의 자리다. 안아 드는 순간만 있던 데서 미끄러져 온다. */
  carry(target: CatSeen, now: number): CatShown {
    const { last } = this;
    if (this.held === null) {
      const near = last && now - last.at <= SLEPT && catFar(last.x, last.z, target.x, target.z) < 3 ? last : null;
      this.chase = this.fade = null;
      this.held = now;
      this.off = near ? { x: near.x - target.x, z: near.z - target.z, y: near.y - target.y } : { x: 0, z: 0, y: 0 };
    }
    const keep = 1 - catSoft(catClamp((now - this.held) / CAT_SCOOP, 0, 1));
    if (keep === 0) this.off = { x: 0, z: 0, y: 0 };
    this.goal = { x: target.x, z: target.z, y: target.y };
    return this.put(target, { x: target.x + this.off.x * keep, z: target.z + this.off.z * keep, y: target.y + this.off.y * keep }, now, 1, target.step);
  }

  /** now 는 뒤로 가지 않는 시계(ms). 품에 안겨 있는 동안에는 carry 를 부른다. */
  step(target: CatSeen | null, now: number, land: CatLand): CatShown | null {
    if (!target) { this.reset(); return null; }
    if (this.held !== null) { this.held = null; this.off = { x: 0, z: 0, y: 0 }; }
    const { last } = this, dt = last ? Math.min(0.2, Math.max(0, now - last.at) / 1000) : 0;
    if (!last || now - last.at > SLEPT) { this.reset(); return this.put(target, target, now, 1, target.step); }

    // 계산한 자리가 걸음보다 크게 뛰었다: 계획이 바뀐 것이다.
    const from = this.strayed ? last : this.goal, { strayed } = this;
    if (from) {
      const jump = catFar(from.x, from.z, target.x, target.z), stepped = CAT_GAIT.run * 1.3 * dt + 0.22;
      if (strayed || jump > stepped || Math.abs(from.y - target.y) > 0.5 + dt * 6) { this.off = { x: last.x - target.x, z: last.z - target.z, y: last.y - target.y }; this.chase = null; this.settle(target, last, now, land, strayed); }
    }
    this.strayed = false;
    this.goal = { x: target.x, z: target.z, y: target.y };

    if (this.fade) {
      const age = now - this.fade.at;
      if (age < VANISH) return this.hold(this.fade.shown, now, 1 - age / VANISH);
      if (age >= VANISH * 2) this.fade = null;
      this.off = { x: 0, z: 0, y: 0 };
      return this.put(target, target, now, this.fade ? (age - VANISH) / VANISH : 1, target.step);
    }
    if (this.chase) return this.run(target, last, now, dt, land);
    const keep = Math.max(0, 1 - dt / 0.09), rest = Math.hypot(this.off.x, this.off.z, this.off.y);
    this.off = rest < 0.012 ? { x: 0, z: 0, y: 0 } : { x: this.off.x * keep, z: this.off.z * keep, y: this.off.y * keep };
    return this.put(target, { x: target.x + this.off.x, z: target.z + this.off.z, y: target.y + this.off.y }, now, 1, target.step);
  }

  /** 어긋난 만큼 어떻게 이을지 정한다. strayed 면 화면에서만 떠나 있던 것이라, 가까우면 걸어서 돌아간다. */
  private settle(target: CatSeen, last: { x: number; z: number; y: number }, now: number, land: CatLand, strayed: boolean): void {
    const far = Math.hypot(this.off.x, this.off.z), walk = strayed && far < STROLL.far && !target.step.to && !target.step.path && target.y < 0.05;
    if (far <= (walk ? STROLL.near : NEAR)) return;
    const from = land.near(last.x, last.z, 2), to = walk ? { x: target.x, z: target.z } : land.near(target.x, target.z, 2), path = far <= RUN && from && to ? land.path({ x: last.x, z: last.z }, to) ?? land.path(from, to) : null;
    if (path && path.far < RUN * 1.7) { this.chase = { path, far: 0, end: to as CatPoint, t: 0, walk }; return; }
    if (far <= NEAR) return;
    this.fade = { ...last, at: now, shown: { ...this.shown, alpha: 1 } as CatShown };
  }
  private shown: CatShown | null = null;

  private run(target: CatSeen, last: { x: number; z: number; y: number }, now: number, dt: number, land: CatLand): CatShown {
    const chase = this.chase as NonNullable<CatFollow['chase']>;
    // 가려던 자리가 옮겨 갔다: 길을 다시 찾는다. 걸어가던 중이었으면 이제 뛴다.
    if (catFar(chase.end.x, chase.end.z, target.x, target.z) > (chase.walk ? 0.2 : 1.1)) {
      const to = land.near(target.x, target.z, 2), path = to && land.path({ x: last.x, z: last.z }, to);
      if (path) { chase.path = path; chase.far = 0; chase.end = to; }
      if (chase.walk) { chase.walk = false; chase.t = 0; }
    }
    const { walk } = chase;
    chase.far += (walk ? STROLL.speed : FAST) * dt; chase.t += walk ? STROLL.speed * dt * CAT_WALK.perCell : dt * CAT_RUN_BEAT;
    const at = catAlong(chase.path, chase.far);
    if (chase.far >= chase.path.far || catFar(at.x, at.z, target.x, target.z) < (walk ? STROLL.near : 0.5)) {
      this.chase = null;
      this.off = { x: at.x - target.x, z: at.z - target.z, y: -target.y };
      if (Math.hypot(this.off.x, this.off.z) > NEAR) this.off = { x: 0, z: 0, y: 0 };
      return this.put(target, { x: target.x + this.off.x, z: target.z + this.off.z, y: target.y + this.off.y }, now, 1, target.step);
    }
    return this.put({ ...target, move: walk ? 'walk' : 'run', dir: at.dir, t: chase.t, opts: walk ? { reach: CAT_WALK.reach } : undefined, ground: 0 }, { x: at.x, z: at.z, y: 0 }, now, 1, null);
  }

  private put(seen: CatSeen, at: { x: number; z: number; y: number }, now: number, alpha: number, step: CatStep | null): CatShown {
    this.last = { x: at.x, z: at.z, y: at.y, at: now };
    this.goal ??= { x: seen.x, z: seen.z, y: seen.y };
    this.shown = { x: at.x, z: at.z, y: Math.max(0, at.y), ground: Math.min(seen.ground, Math.max(0, at.y)), dir: seen.dir, move: seen.move, t: seen.t, ...(seen.opts ? { opts: seen.opts } : {}), alpha, step };
    return this.shown;
  }
  private hold(shown: CatShown, now: number, alpha: number): CatShown {
    this.last = { x: shown.x, z: shown.z, y: shown.y, at: now };
    return { ...shown, alpha, step: null };
  }
}

/** 걷기 시작하는 거리와 멈추는 거리(칸). 달리 두어 문턱에서 떨지 않는다. */
const HEEL = { go: 1.45, near: 1 } as const;

/** 사람을 졸졸 따라간다: 곁에 있으면 올려다보고, 멀어지면 걸어서 · 더 멀면 뛰어서 쫓는다. */
export class CatHeel {
  private readonly gap: { go: number; near: number };
  private at: { x: number; z: number; dir: CatDir; now: number } | null = null;
  private walked = 0;
  private ran = 0;
  private still = 0;

  constructor(gap: { go: number; near: number } = HEEL) { this.gap = gap; }

  /** 걷고 있나. */
  get going(): boolean { return this.at !== null && this.still === 0; }
  reset(): void { this.at = null; }

  step(who: CatPoint, from: CatPoint & { dir?: CatDir }, now: number, land: CatLand, step: CatStep): CatSeen {
    const was = this.at ?? { x: from.x, z: from.z, dir: from.dir ?? 0, now }, dt = Math.min(0.2, Math.max(0, now - was.now) / 1000), far = catFar(was.x, was.z, who.x, who.z);
    const base = { y: 0, ground: 0, step };
    const go = far > (this.still > 0 ? this.gap.go : this.gap.near), path = go ? land.path({ x: was.x, z: was.z }, land.near(who.x, who.z, 2) ?? who) : null;
    if (!go || !path || path.far < 0.05) {
      this.still += dt;
      const dir = catDirOf(who.x - was.x, who.z - was.z, was.dir);
      this.at = { ...was, dir, now };
      return { ...base, x: was.x, z: was.z, dir, move: 'gaze', t: this.still, opts: { up: 0.32 } };
    }
    this.still = 0;
    const gait = far > 3.2 ? 'run' : 'walk', speed = gait === 'run' ? CAT_GAIT.run : Math.min(3.4, 1.7 + Math.max(0, far - 1.2) * 1.4), at = catAlong(path, Math.min(path.far, speed * dt));
    this.at = { x: at.x, z: at.z, dir: at.dir, now };
    this.walked += speed * dt; this.ran += dt * CAT_RUN_BEAT;
    return { ...base, x: at.x, z: at.z, dir: at.dir, move: gait, t: gait === 'run' ? this.ran : this.walked * CAT_WALK.perCell, opts: gait === 'walk' ? { reach: CAT_WALK.reach } : undefined };
  }
}
