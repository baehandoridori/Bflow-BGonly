/**
 * 무대 위의 아기 고양이 — 조종(kittenBrain)이 정한 것을 화면에 보인다. 까만 고양이의 문(OfficeCat.ts)이 장마다 부르고, 누르기 · F · 이름표 · 심부름은
 * 그쪽이 두 마리를 함께 맡는다.
 *
 * 화면에서만 정하는 것(PC 마다 조금 달라도 되는 것): 까만 고양이가 사람을 따라가거나 안겨 있는 동안 그 뒤를 졸졸 따르는 걸음, 멈춘 그의 엉덩이에
 * 부딪히는 것, 그의 등에 올라갔을 때의 자리(얼굴과 귀를 가리지 않는 등 너머), 몸을 돌리는 부드러움.
 */
import type { WebGLRenderer } from 'three';
import type { OfficeFacing } from '../../../../shared/officeLayout.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import type { CatBrain, CatOther, CatSelf } from '../catBrain.ts';
import { catClamp, catFar, catSoft } from '../catDice.ts';
import { CAT_SCOOP, CatFollow, CatHeel } from '../catFollow.ts';
import type { CatShown } from '../catFollow.ts';
import type { CatDir, CatPoint, CatTower } from '../catLand.ts';
import type { CatPlan, CatStep } from '../catPlan.ts';
import { KittenBrain } from '../kittenBrain.ts';
import { kittenRides, kittenSeenAt } from '../kittenPlay.ts';
import { catEmoteBit, catEmoting, catSnoring } from './catExtras.ts';
import type { CatBit } from './catExtras.ts';
import { catScreenDir } from './catFrames.ts';
import type { CatLook } from './catLight.ts';
import type { KittenScene } from './CatMeeting.ts';
import { CatThread } from './CatThread.ts';
import { KITTEN_STRING, kittenBall, kittenBallBit, kittenBits, kittenDusty, kittenHits } from './kittenExtras.ts';
import { kittenCrown, kittenHeadOn, kittenPose } from './kittenManner.ts';
import type { KittenBorne, KittenPosed } from './kittenManner.ts';
import type { KittenPose } from './KittenModel.ts';
import { KittenSprite } from './KittenSprite.ts';
import type { OfficeCatHome, OfficeCatPort } from './OfficeCat.ts';

type Spot = { x: number; y: number };

/** 까만 고양이의 문이 주는 것. */
export interface KittenAsk { now(): number; self(): CatSelf; others(): readonly CatOther[] }
/** 한 장의 답: 그림이 달라졌나 · 얼마 뒤에(ms) 다시 부르면 되나 · 곁의 작은 것들. */
export interface KittenTurn { moved: boolean; next: number; bits: CatBit[] }

const ALWAYS = { t0: 0, t1: Infinity, x: 0, z: 0, y: 0, dir: 0 } as const;
const HANGING: CatStep = { ...ALWAYS, move: 'dangle' }, HEELING: CatStep = { ...ALWAYS, move: 'gaze' };
const FACES: Readonly<Record<OfficeFacing, CatDir>> = { D: 0, R: 2, U: 4, L: 6 };
/** 품: 발에서 위로 · 옆을 볼 때 그쪽으로 · 사람보다 앞으로(칸). 머리 위: 사람보다 앞으로 · 걸을 때 들썩이는 높이와 한 칸에 들썩이는 빠르기. */
const ARMS = { up: 0.42, side: 0.3, lead: 0.2 } as const, HEAD = { lead: 0.1, bob: 2 / 32, stride: 0.62 * 7 * Math.PI / 2 } as const;
/** 정수리의 높이를 다시 재는 간격(ms). */
const MEASURE = 500;
/** 까만 고양이의 등 너머: 화면의 옆으로 · 카메라에서 멀리 · 위로(칸). 그의 얼굴과 귀는 늘 앞에 있다. */
const BACK = { side: 0.15, away: 0.16, up: 0.55 } as const;
/** 몸을 돌리는 데 걸리는 시간(초) · 사진을 찍는데 등을 돌린 각도. */
const TURN = 0.07, SHY = -2.4;
/** 따라다니는 거리(칸): 까만 고양이가 멈추면 엉덩이에 닿을 때까지 온다. */
const HEEL = { go: 0.98, near: 0.6 } as const;
/** 엉덩이에 부딪히기: 되풀이하지 않는 동안 · 밀리는 시간 · 고개를 돌리는 동안 · 어이없어하기 시작하는 때(ms)와 밀리는 만큼(칸). */
const BUMP = { rest: 6_000, push: 400, turn: [400, 1_400], dots: 500, far: 0.1 } as const;
/** 하트가 떠 있는 시간 · 이만큼 움직임이 없으면 멈춘 것이다 · 할 일이 없을 때 다시 보는 간격(ms). */
const HEART = 1_250, STEADY = 160, IDLE = 250;

/** 화면의 오른쪽과 카메라에서 멀어지는 쪽(세계의 방향). */
const axes = (yaw: number): { right: readonly [number, number]; away: readonly [number, number] } => { const a = yaw * Math.PI / 2, s = Math.sin(a), c = Math.cos(a); return { right: [c, -s], away: [-s, -c] }; };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class OfficeKitten {
  readonly brain: KittenBrain;
  /** 화면의 아기 고양이와 그 몸짓. 보이지 않으면(다른 공간이다 · 아직 만나지 않았다) posed 가 null 이다. */
  shown: CatShown | null = null;
  posed: KittenPosed | null = null;
  private readonly port: OfficeCatPort;
  private readonly big: CatBrain;
  private readonly sprite: KittenSprite;
  private readonly follow = new CatFollow();
  private readonly heel = new CatHeel(HEEL);
  /** 품이나 머리 위에 오른 정도(0~1)와 그때 판에서 비킨 만큼(칸). */
  private grip = { k: 0, u: 0, v: 0, lead: 0 };
  /** 까만 고양이의 등에 오른 정도(0~1). */
  private piled = 0;
  private turn = 0;
  /** 데리고 있는 사람: 마지막 자리와 걸은 거리 · 걷고 있나 · 걷거나 멈추기 시작한 때 · 마지막으로 움직인 때 · 정수리의 높이와 잰 때(performance.now). */
  private bearer: { u: string; x: number; z: number; far: number; going: boolean; since: number; moved: number; crown: number; at: number } | null = null;
  /** 정대준이 렌즈 앞에 가 있다: 앉아 있으면 등을 돌린다(OfficeCat 이 장마다 적는다). */
  shy = false;
  private pats: number[] = [];
  private bumped = -Infinity;
  private ran = false;
  /** 첫 만남의 장면 속이라 아직 만질 수 없다. */
  private aloof = false;
  /** 그려진 자리: 발(세계)과 판에서 비킨 만큼(칸), 머리(도트). */
  private stood: { x: number; y: number; z: number; u: number; v: number } | null = null;
  private head = { u: 0, v: 0 };
  /** 매달린 공을 친 때들과, 그것을 셈한 계획. 공마다의 줄. */
  private hits: { plan: CatPlan | null; towers: readonly CatTower[]; at: number; list: Map<string, number[]> } | null = null;
  private readonly strings: CatThread[] = [];

  constructor(port: OfficeCatPort, home: OfficeCatHome, big: CatBrain, ask: KittenAsk) {
    this.port = port;
    this.big = big;
    this.sprite = new KittenSprite(port.fine);
    port.world.add(this.sprite.group);
    this.brain = new KittenBrain({
      get me() { return port.me; }, now: ask.now, random: Math.random, self: ask.self, others: ask.others, send: port.send, stage: () => home.bond().stage, earn: (what) => home.earn(what), did: (what, many) => home.did(what, many),
      shown: () => this.follow.at, patted: () => { this.pats.push(performance.now()); port.poke(); },
    }, big);
  }

  get visible(): boolean { return this.sprite.visible; }

  /** 한 장. on 이 아니면(아직 만나지 않았다) 셈은 하되 그리지 않는다. cat 은 화면의 까만 고양이이고, scene 은 상자에서 나오는 장면의 모습이다(CatMeeting — 끝나면 거기서부터 제자리로 걸어간다). */
  step(now: number, perf: number, dt: number, { yaw, flat }: { yaw: number; flat: number }, cat: CatShown | null, look: (shown: CatShown, borne: boolean) => CatLook, on: boolean, scene: KittenScene | null = null): KittenTurn {
    const { port, brain } = this, reduce = port.reduce(), { right, away } = axes(yaw), bits: CatBit[] = [];
    brain.tick();
    const swinging = this.balls(now, on, reduce, bits), { shown, borne } = scene ? { shown: scene.shown, borne: null } : this.place(now, perf, cat);
    if (scene) this.follow.stay(scene.shown, now);
    this.aloof = !!scene && !scene.reach;
    this.shown = shown;
    this.posed = this.stood = null;
    if (!shown || !(on || scene) || !port.shows(shown.x, shown.z)) return { moved: this.sprite.show(null, null), next: swinging ? 0 : IDLE, bits };

    // 그가 정말 거기 누워 있을 때만 등에 올라간다(놀라 달아났으면 그 자리에 혼자 눕는다).
    const { step } = shown, kid = borne ? undefined : step?.kid, bed = kid?.on ? step?.to ?? step : null, under = bed && cat?.move === 'curl' && catFar(cat.x, cat.z, bed.x, bed.z) < 0.4 ? catScreenDir(cat.dir, yaw) : kid?.on === 'fall' && cat && catFar(cat.x, cat.z, step?.x ?? 0, step?.z ?? 0) < 0.4 ? catScreenDir(cat.dir, yaw) : null;
    const posed = scene?.posed ?? kittenPose(shown, now, { yaw, borne, under, reduce }), h = this.shy && !borne && under === null && posed.pose.mode === 'idle' ? SHY : posed.pose.h ?? 0;
    this.turn = posed.spins || reduce ? h : this.turned(h, dt);
    this.posed = { ...posed, pose: { ...posed.pose, h: Math.round(this.turn * 50) / 50 } };

    const k = typeof shown.opts?.k === 'number' ? shown.opts.k : 1, goal = under === null ? 0 : kid?.on === 'climb' ? k : kid?.on === 'fall' ? 1 - k : 1, most = dt * 1000 / CAT_SCOOP, { grip } = this;
    this.piled = reduce || Math.abs(goal - this.piled) <= most ? goal : this.piled + Math.sign(goal - this.piled) * most;
    if (borne) Object.assign(grip, this.hold(borne));
    grip.k = catClamp(grip.k + (borne ? 1 : -1) * (reduce ? 1 : most), 0, 1);
    const { piled } = this, held = catSoft(grip.k), aside = under === null || under === 0 || under === 4 ? 0.4 : under >= 5 ? -1 : 1, sway = kid?.whirl !== undefined && !step?.to && !reduce ? Math.sin((now - (step?.t0 ?? 0)) / 200) * 0.05 : 0;
    const at = this.stood = {
      x: shown.x + (right[0] * BACK.side * aside + away[0] * BACK.away) * piled, z: shown.z + (right[1] * BACK.side * aside + away[1] * BACK.away) * piled,
      y: this.sunk(shown, now) + (BACK.up + (reduce ? 0 : Math.sin(now * 0.00135) * 0.014)) * piled + sway, u: grip.u * held, v: grip.v * held,
    };
    const spot = kittenHeadOn(posed, piled > 0.5);
    this.head = { u: spot.u + at.u * CAT_DOTS, v: spot.v + at.v * CAT_DOTS };
    // 화면에 보이는 크기만큼의 점으로 그린다.
    const foot = port.project(at.x, at.y, at.z), one = port.project(at.x, at.y, at.z, 0, 1), dots = foot && one ? Math.hypot(one.x - foot.x, one.y - foot.y) * (globalThis.devicePixelRatio || 1) : 0;
    const moved = this.sprite.show(dots ? { ...at, ground: scene ? scene.ground : borne || piled > 0.02 || kid?.den ? null : shown.ground, alpha: shown.alpha, pose: this.posed.pose, shut: posed.shut, lead: grip.lead * held, look: look(shown, !!borne), dots, flat } : null, port.renderer());

    this.pats = this.pats.filter((from) => perf - from < HEART);
    if (step && !borne) bits.push(...kittenBits(step, now, at, this.head, right, reduce));
    this.pats.forEach((from, i) => { const heart = catEmoteBit('heart', at, this.head, (perf - from) / HEART, i % 3 - 1, reduce); if (heart) bits.push(heart); });
    return { moved, next: swinging || scene ? 0 : this.wait(now, borne), bits };
  }

  /** 캣타워에 매달린 공들. 흔들리는 중이면 true. */
  private balls(now: number, on: boolean, reduce: boolean, out: CatBit[]): boolean {
    const { port, brain, big, strings } = this, towers = port.dressing() ? [] : big.land?.towers ?? [];
    for (let i = towers.length; i < strings.length; i++) strings[i].hide();
    if (!towers.length) return false;
    const plan = on ? brain.plan(now) : null;
    if (this.hits?.plan !== plan || this.hits.towers !== towers || now - this.hits.at > IDLE) this.hits = { plan, towers, at: now, list: kittenHits(plan, towers, now) };
    const { list } = this.hits;
    towers.forEach((tower, i) => {
      const string = strings[i] ??= new CatThread(port.fine, port.world);
      if (!port.shows(tower.ball.x, tower.ball.z)) { string.hide(); return; }
      const end = kittenBall(tower, now, list.get(tower.id) ?? [], reduce);
      string.begin(tower.ball).line(tower.ball, end, KITTEN_STRING).end();
      out.push(kittenBallBit(end));
    });
    return list.size > 0 && !reduce;
  }

  /** 화면의 아기 고양이를 어디에 둘까: 데리고 있는 사람 · 까만 고양이의 뒤 · 계획. */
  private place(now: number, perf: number, cat: CatShown | null): { shown: CatShown | null; borne: KittenBorne | null } {
    const { brain, big, follow, heel, port } = this, { land } = big, play = brain.playing(now), tie = play?.tie ?? null, who = tie && port.pose(tie.u);
    if (!land) { follow.reset(); return { shown: null, borne: null }; }
    if (play && tie && who) {
      const { x, z, y, face } = who, { going, since } = this.bear(tie.u, x, z, perf);
      heel.reset();
      return { shown: follow.carry({ x, z, y, ground: y, dir: 0, move: 'dangle', t: Math.max(0, now - tie.from) / 1000, step: HANGING }, now), borne: { how: kittenRides(play.anchor) ? 'head' : 'arms', face: FACES[face], going, since } };
    }
    this.bearer = null;
    const lead = brain.heeling(now), whom = lead === 'cat' ? cat : lead ? port.pose(lead.u) : null;
    if (whom) {
      const from = follow.at ?? whom, seen = heel.step(whom, { x: from.x, z: from.z, dir: this.shown?.dir }, now, land, HEELING);
      // 까만 고양이가 멈췄는데 뒤에서 오던 걸음은 멈추지 못한다.
      if (lead === 'cat' && this.ran && !heel.going && catFar(seen.x, seen.z, whom.x, whom.z) < HEEL.go && perf - this.bumped > BUMP.rest) this.bumped = perf;
      this.ran = heel.going;
      return { shown: follow.step(seen, now, land), borne: null };
    }
    this.ran = false;
    heel.reset();
    return { shown: follow.step(brain.seen(now), now, land), borne: null };
  }

  /** 데리고 있는 사람이 걷고 있나. */
  private bear(u: string, x: number, z: number, perf: number): { going: boolean; since: number } {
    const was = this.bearer?.u === u ? this.bearer : { u, x, z, far: 0, going: false, since: perf, moved: -Infinity, crown: 0, at: -Infinity }, step = catFar(was.x, was.z, x, z), moved = step > 0.004 ? perf : was.moved, going = perf - moved < STEADY;
    const art = perf - was.at > MEASURE ? this.port.crown(u) : null;
    this.bearer = { ...was, x, z, far: was.far + step, moved, going, since: going === was.going ? was.since : perf, ...(art ? { crown: kittenCrown(art.pixels, art.up), at: perf } : {}) };
    return { going, since: (perf - this.bearer.since) / 1000 };
  }
  /** 품에서 · 머리 위에서 판을 비키는 만큼. */
  private hold({ how, face, going }: KittenBorne): { u: number; v: number; lead: number } {
    if (how === 'arms') return { u: Math.sin(face * Math.PI / 4) * ARMS.side, v: ARMS.up, lead: ARMS.lead };
    const { crown, far } = this.bearer ?? { crown: 0, far: 0 };
    return { u: 0, v: crown + (going && !this.port.reduce() ? Math.abs(Math.sin(far * HEAD.stride)) * HEAD.bob : 0), lead: HEAD.lead };
  }
  /** 발의 높이. 캣타워의 구멍에 있을 때만 바닥 아래로 내려앉는다. */
  private sunk({ y, step }: CatShown, now: number): number {
    const plan = step?.kid?.den && !this.follow.busy ? this.brain.plan(now) : null;
    return plan ? Math.min(y, kittenSeenAt(plan, now).y) : y;
  }
  private turned(goal: number, dt: number): number { const gap = wrap(goal - this.turn); return Math.abs(gap) < 0.03 ? goal : wrap(this.turn + gap * (1 - Math.exp(-dt / TURN))); }

  /** 다음에 달라질 때까지(ms). */
  private wait(now: number, borne: KittenBorne | null): number {
    const { shown, posed, follow, grip, piled } = this, step = shown?.step;
    if (!shown || !posed) return IDLE;
    if (follow.busy || (grip.k > 0 && grip.k < 1) || (piled > 0 && piled < 1) || step?.to || shown.move === 'walk' || shown.move === 'run' || (step && kittenDusty(step, now) && !this.port.reduce())) return 0;
    let next = posed.pace ? 1000 / posed.pace : IDLE;
    if (this.pats.length || (step && (catEmoting(step, now) || catSnoring(step, now)))) next = Math.min(next, 80);
    if (step && step !== HEELING && !borne) next = Math.min(next, step.t1 - now);
    return Math.max(0, Math.min(IDLE, next));
  }

  /** 엉덩이를 부딪힌 까만 고양이가 이번 장에 밀리는 만큼(세계) · 고개를 돌리고 있나 · 어이없어하는 표시의 때(0~1). */
  nudge(perf: number, cat: CatPoint): { dx: number; dz: number; turned: boolean; dots: number } | null {
    const { shown } = this, since = perf - this.bumped;
    if (!shown || !this.posed || since > BUMP.dots + 1_000 || this.port.reduce()) return null;
    const far = catFar(shown.x, shown.z, cat.x, cat.z) || 1, push = since < BUMP.push ? Math.sin(since / BUMP.push * Math.PI) * BUMP.far : 0;
    return { dx: (cat.x - shown.x) / far * push, dz: (cat.z - shown.z) / far * push, turned: since > BUMP.turn[0] && since < BUMP.turn[1], dots: (since - BUMP.dots) / 1_000 };
  }

  // ─── 손대기 ───

  /** 마우스가 아기 고양이를 가리키면 카메라까지의 거리. 아니면 null. */
  aim({ clientX, clientY }: { clientX: number; clientY: number }): number | null {
    const { stood, shown, posed, port } = this;
    if (!stood || !shown || !posed || shown.alpha <= 0.5 || this.aloof) return null;
    const foot = port.project(stood.x, stood.y, stood.z), up = port.project(stood.x, stood.y, stood.z, 1, 0), right = port.project(stood.x, stood.y, stood.z, 0, 1);
    if (!foot || !up || !right || right.x <= foot.x || up.y >= foot.y) return null;
    return this.sprite.hit((clientX - foot.x) / (right.x - foot.x) - stood.u, (foot.y - clientY) / (foot.y - up.y) - stood.v, posed.lying) ? port.eyeTo(stood) : null;
  }
  /** 머리 위 한 점(브라우저 좌표). more 는 머리에서 더 위로(도트). */
  over(more: number): Spot | null {
    const { stood, head } = this;
    return stood && this.port.project(stood.x, stood.y, stood.z, (head.v + more) / CAT_DOTS, head.u / CAT_DOTS);
  }
  /** 수첩에 붙일 사진. */
  portrait(pose: KittenPose, side: number, renderer: WebGLRenderer): OfficePixels { return this.sprite.portrait(pose, false, side, renderer); }
  /** 지금 하는 말. */
  says(now: number): string { const { shown, posed } = this, step = posed && shown?.step; return step && now < step.t1 ? step.say ?? '' : ''; }

  /** 점검용. */
  peek(now: number) {
    const { shown, posed, brain, head } = this, play = brain.playing(now);
    return { at: shown && { x: shown.x, z: shown.z, y: shown.y }, move: shown?.move ?? null, pose: posed?.pose ?? null, shut: posed?.shut ?? false, visible: this.visible, act: play?.anchor.a ?? null, tie: play?.tie?.u ?? null, piled: this.piled, paints: this.sprite.paints, head: head && this.over(0), step: shown?.step ?? null };
  }
  /** 보이지 않게 한다. */
  hide(): void { this.shown = this.posed = this.stood = null; this.sprite.show(null, null); for (const string of this.strings) string.hide(); }
  dispose(): void { this.sprite.dispose(); for (const string of this.strings) string.dispose(); this.strings.length = 0; }
}
