/**
 * 낚싯대 — 손에서 뻗은 대, 출렁이는 줄, 끝에 단 것(컴퓨터 마우스 · 깃털 · 물고기 인형). 끝이 언제 어디로 가고 누가 붙드는지는 모든 PC 가 같고
 * (catBait.ts), 여기서는 그 사이를 잇는 모양만 화면마다 정한다: 줄은 마디마다 제 무게로 흔들리고, 대는 당기는 만큼 휜다. 그림과 숫자는 시안
 * (docs/superpowers/mockups/2026-12-24-office-kitten/rod.js)의 것이다.
 *
 * 내 것은 들고 있는 동안 늘 보이고, 남의 것은 휘두르는 동안에만 손에서 뻗어 나왔다가 들어간다 — 들고만 있는 것은 아무에게도 알리지 않는다.
 */
import type { Object3D } from 'three';
import type { OfficeCatDeed } from '../../../../shared/officeCat.ts';
import type { OfficeFacing } from '../../../../shared/officeLayout.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import { kittenBit } from '../art/kittenBits.ts';
import type { CatBrain } from '../catBrain.ts';
import { catCast } from '../catBait.ts';
import type { CatBait, CatLure } from '../catBait.ts';
import { catClamp, catFar, catHop, catLerp, catSoft } from '../catDice.ts';
import type { CatPoint } from '../catLand.ts';
import type { CatPlace } from '../catPlan.ts';
import type { CatBit } from './catExtras.ts';
import type { CatLook, CatRgb } from './catLight.ts';
import { CatThread } from './CatThread.ts';
import type { OfficeCatPort } from './OfficeCat.ts';

/**
 * 끝에 다는 것마다: 그림 · 줄의 길이(칸) · 무게 · 공기에 걸리는 정도 · 줄에 끌려오는 정도 · 팔랑임 · 바닥에 닿았을 때 매인 데의 높이(칸) · 매인 데보다 위로
 * 올라온 줄 수 · 줄의 빛깔 · 그림에 가려질 점의 빛깔. 차례는 OFFICE_CAT_TIPS 와 같다.
 */
interface Tip { art: string; long: number; g: number; drag: number; give: number; flutter: number; low: number; up: number; line: CatRgb; tint: CatRgb }
const TIPS: readonly Tip[] = [
  { art: 'mouse', long: 1.7, g: 15, drag: 0.3, give: 0.16, flutter: 0, low: 0.05, up: 8, line: [74, 79, 104], tint: [236, 238, 244] },
  { art: 'feather', long: 1.2, g: 3.6, drag: 3.1, give: 0.8, flutter: 1, low: 0.24, up: 0, line: [242, 234, 216], tint: [95, 165, 230] },
  { art: 'fish', long: 1.26, g: 9.5, drag: 0.5, give: 0.4, flutter: 0, low: 0.25, up: 0, line: [242, 234, 216], tint: [255, 154, 61] },
];
/** 대의 빛깔(손잡이 · 나무 · 그 아래 그늘)과, 마디의 수 · 그 가운데 굵은 것 · 손잡이인 것. */
const GRIP: CatRgb = [196, 88, 74], WOOD: CatRgb = [236, 200, 135], SHADE: CatRgb = [77, 47, 26];
const POLE = { joints: 14, thick: 6, grip: 3, bend: 0.16, near: 0.1, behind: -0.05 } as const;
/** 줄의 마디 · 셈의 한 걸음(초) · 한 걸음에 길이를 맞추는 횟수. */
const NODES = 9, BEAT = 1 / 120, PASSES = 12;
/** 손: 높이(칸)와 화면에서 옆으로. 쉴 때 대의 끝: 손에서 화면의 옆 · 앞으로(칸)와 높이. */
const HAND: Readonly<Record<OfficeFacing, number>> = { D: 0.24, R: 0.2, U: -0.24, L: -0.2 }, REST: Readonly<Record<OfficeFacing, readonly [side: number, near: number]>> = { D: [0.62, 0.4], R: [1.1, 0.06], U: [-0.62, -0.4], L: [-1.1, 0.06] };
const HIGH = { hand: 0.86, rest: 1.62, back: 2.12, cast: 1.3, held: 1.66 } as const;
/** 대의 끝을 당기는 용수철 · 손에서 자라나는 시간(초) · 줄이 감기는 빠르기(칸/초) · 끝이 정해진 자리를 쫓는 데 걸리는 시간(초). */
const SPRING = { k: 190, c: 25 } as const, GROW = 0.16, REEL = 3.4, CHASE = 0.03;
/** 남의 낚싯대는 끝나고 이만큼(ms) 더 보인다 · 고양이가 못 본 낚싯대질은 이만큼(ms) 보인다 · 달아나던 끝이 품으로 날아드는 시간(ms, catBait.ts 의 움직임과 같다). */
const LINGER = 1_000, CASTING = 1_900, FLIGHT = 300;
/** 사람과 끝이 이보다 멀면(칸) 줄이 풀려 돌아온다 · 이만큼(초) 가만있으면 더 그리지 않는다. */
const SNAP = 5.4, QUIET = 0.6;

type Node = CatPlace & { a: number; b: number; c: number };
/** 고양이를 꾀는 살랑거림: 0.62초마다 한 번 톡 튄다. */
const tempt = (t: number): number => Math.max(0, Math.sin(t * 10.13)) ** 3;
const apart = (a: CatPlace, b: CatPlace): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** 끝을 붙든(곧 붙들) 앞발. */
interface Paw { at: CatPlace; side: number }
/** 한 장에 낚싯대가 알아야 할 것. */
interface Sight {
  hand: CatPlace; rest: CatPlace; back: CatPlace;
  /** 대를 사람보다 앞에 그리나. */
  front: boolean;
  moves: readonly CatLure[] | null;
  /** 끝을 붙든 앞발의 자리와, 그 고양이가 화면에서 보는 옆 · 지금 날아드는 품(가려던 데 대신 그리로 간다). */
  paw: Paw | null;
  into: CatPlace | null;
  shown: boolean;
}

/** 낚싯대 하나. */
class CatRod {
  readonly tip: number;
  /** 줄의 끝(단 것이 매인 데). */
  get end(): CatPlace { return this.line[NODES - 1]; }
  gone = false;
  private readonly tie: Tip;
  private readonly art: ReadonlyArray<{ i: number; j: number; color: CatRgb }>;
  private readonly size: { w: number; h: number };
  private readonly pole: CatThread;
  private readonly lure: CatThread;
  private readonly top: CatPlace & { vx: number; vy: number; vz: number };
  private readonly line: Node[];
  private grown = 0;
  /** 채어 올린 만큼 · 당겨진 만큼 · 비스듬한 만큼 · 지금 풀려 있는 줄의 길이. */
  private lift = 0.3;
  private tug = 0;
  private lean = 0;
  private reach: number;
  /** 지금 따르는 움직임과, 그것이 시작한 자리. */
  private move: { all: readonly CatLure[]; i: number; from: CatPlace } | null = null;
  private quiet = 0;
  private hand: CatPlace;

  constructor(tip: number, sight: Sight, fine: OfficeFineView, parent: Object3D) {
    this.tip = tip;
    this.tie = TIPS[tip] ?? TIPS[0];
    const { rest } = sight, bit = kittenBit(this.tie.art), art: Array<{ i: number; j: number; color: CatRgb }> = [];
    if (bit) for (let j = 0; j < bit.h; j++) for (let i = 0; i < bit.w; i++) { const at = (j * bit.w + i) * 4; if (bit.data[at + 3]) art.push({ i, j, color: [bit.data[at], bit.data[at + 1], bit.data[at + 2]] }); }
    this.art = art;
    this.size = { w: bit?.w ?? 0, h: bit?.h ?? 0 };
    this.reach = this.tie.long * 0.5;
    this.hand = sight.hand;
    this.top = { ...rest, vx: 0, vy: 0, vz: 0 };
    this.line = Array.from({ length: NODES }, (_, i) => { const y = rest.y - i * this.reach / (NODES - 1); return { x: rest.x, y, z: rest.z, a: rest.x, b: y, c: rest.z }; });
    this.pole = new CatThread(fine, parent);
    this.lure = new CatThread(fine, parent);
  }

  /** 톡 챈다: 끝이 정해져 있는 동안에도 대만 까딱인다. */
  nod(): void { this.lift = 0.5; this.quiet = 0; }

  /** 한 장. 그림이 달라졌으면 true. */
  step(sight: Sight, now: number, dt: number, right: readonly [number, number], reduce: boolean, look: CatLook): boolean {
    const { top, line, tie } = this, was = this.grown;
    this.grown = catClamp(this.grown + (sight.shown ? 1 : -1) * (reduce ? 1 : dt / GROW), 0, 1);
    if (this.grown === 0 && !sight.shown) { this.gone = true; this.hide(); return was > 0; }
    // 사람이 한꺼번에 먼 데로 갔다(문을 지났다): 줄째 옮긴다.
    if (apart(sight.hand, this.hand) > 3) {
      const dx = sight.hand.x - this.hand.x, dy = sight.hand.y - this.hand.y, dz = sight.hand.z - this.hand.z;
      for (const node of line) { node.x += dx; node.y += dy; node.z += dz; node.a += dx; node.b += dy; node.c += dz; }
      top.x += dx; top.y += dy; top.z += dz;
    }
    const stirred = apart(sight.hand, this.hand) > 0.002 || this.grown !== was || !!sight.moves || !!sight.paw;
    this.hand = sight.hand;
    if (stirred) this.quiet = 0;
    if (this.quiet > QUIET) return false;

    const goal = this.aim(sight, now);
    if (reduce) this.settle(goal);
    else { const n = Math.max(1, Math.ceil(Math.min(dt, 0.12) / BEAT)); for (let i = 0; i < n; i++) this.pull(Math.min(dt, 0.12) / n, goal, now); }
    const { end } = this, before = line[NODES - 3], lean = goal.side ? goal.side * 0.5 : catClamp(((end.x - before.x) * right[0] + (end.z - before.z) * right[1]) / 0.3, -0.9, 0.9);
    this.lean = reduce ? 0 : catLerp(this.lean, lean, 1 - Math.exp(-dt * 16));
    const pace = Math.hypot(top.vx, top.vy, top.vz) + (dt > 0 ? Math.hypot(line[NODES - 1].x - line[NODES - 1].a, line[NODES - 1].y - line[NODES - 1].b, line[NODES - 1].z - line[NODES - 1].c) * 60 : 0);
    this.quiet = reduce || pace < 0.05 ? this.quiet + Math.max(dt, 1 / 60) : 0;
    this.draw(sight, tie, look, !!goal.side);
    return true;
  }

  /** 이번 장에 대의 끝과 줄의 끝이 갈 자리. 줄의 끝이 없으면 제 무게로 흔들린다. */
  private aim({ hand, rest, back, moves, paw, into }: Sight, now: number): { top: CatPlace; end: CatPlace | null; side: number } {
    const { end, tie } = this;
    if (!moves || catFar(hand.x, hand.z, (paw?.at ?? moves[0].to).x, (paw?.at ?? moves[0].to).z) > SNAP) { this.move = null; return { top: rest, end: null, side: 0 }; }
    if (paw) {
      // 붙들렸다: 줄이 팽팽해지고, 대를 당겨 본다.
      this.move = null;
      const far = catFar(hand.x, hand.z, paw.at.x, paw.at.z) || 1, go = catClamp(far - 0.55, 0.35, 1.2) / far;
      return { top: { x: catLerp(hand.x, paw.at.x, go), y: HIGH.held + Math.sin(now * 0.009) * 0.1, z: catLerp(hand.z, paw.at.z, go) }, end: paw.at, side: paw.side };
    }
    if (now < moves[0].at) return { top: back, end: null, side: 0 };
    let i = 0;
    while (i + 1 < moves.length && moves[i + 1].at <= now) i++;
    if (this.move?.all !== moves || this.move.i !== i) this.move = { all: moves, i, from: { x: end.x, y: end.y, z: end.z } };
    const { from } = this.move, { at, ms, hop } = moves[i], to = into ? { ...into, y: into.y - tie.low } : moves[i].to, k = catClamp((now - at) / ms, 0, 1), since = (now - at - ms) / 1000, dance = k < 1 || since > 9 ? 0 : tempt(since);
    const spot = { x: catLerp(from.x, to.x, k), y: catLerp(from.y, to.y + tie.low, k) + catHop(k) * hop, z: catLerp(from.z, to.z, k) };
    if (k === 1 && since < 9) {
      // 마우스는 바닥에서 끌리고, 깃털은 떠서 살랑이고, 물고기는 폴짝인다.
      spot.x += Math.sin(since * 3.1) * (tie.up ? 0.1 : 0.12); spot.z += Math.sin(since * 2.3) * 0.05;
      spot.y += tie.up ? dance * 0.05 : tie.flutter ? 0.1 * Math.min(1, since * 3) + dance * 0.16 : dance * 0.2;
    }
    const far = catFar(hand.x, hand.z, to.x, to.z) || 1, go = catClamp(far - 0.35, 0.4, 1.5) / far, high = i === 0 && k < 1 ? catLerp(HIGH.back, HIGH.cast - 0.16, k) : Math.max(HIGH.cast, spot.y + 0.62) + dance * 0.1;
    return { top: { x: catLerp(hand.x, to.x, go), y: high, z: catLerp(hand.z, to.z, go) }, end: spot, side: 0 };
  }

  /** 짧은 한 걸음: 대의 끝은 용수철로, 줄은 마디마다 제 무게로. */
  private pull(dt: number, goal: { top: CatPlace; end: CatPlace | null; side: number }, now: number): void {
    const { top, line, tie } = this, end = line[NODES - 1];
    this.lift *= Math.exp(-dt * 4.2);
    top.vx += ((goal.top.x - top.x) * SPRING.k - top.vx * SPRING.c) * dt; top.vy += ((goal.top.y + this.lift - top.y) * SPRING.k - top.vy * SPRING.c) * dt; top.vz += ((goal.top.z - top.z) * SPRING.k - top.vz * SPRING.c) * dt;
    top.x += top.vx * dt; top.y += top.vy * dt; top.z += top.vz * dt;
    line[0].x = top.x; line[0].y = top.y; line[0].z = top.z;
    const pace = Math.hypot(end.x - end.a, end.y - end.b, end.z - end.c) / dt, rise = Math.abs(end.y - end.b) / dt, last = goal.end ? NODES - 1 : NODES;
    for (let i = 1; i < last; i++) {
      const p = line[i], own = i === NODES - 1, keep = 1 - (own ? tie.drag : 0.9) * dt, { x, y, z } = p, blow = own && tie.flutter ? Math.sin(now * 0.0051) * 1.5 * Math.min(1, rise + pace * 0.3) : 0;
      p.x += (x - p.a) * keep + blow * dt * dt; p.y += (y - p.b) * keep - (own ? tie.g : 7) * dt * dt; p.z += (z - p.c) * keep;
      p.a = x; p.b = y; p.c = z;
    }
    if (goal.end) {
      const k = 1 - Math.exp(-dt / CHASE), { x, y, z } = end;
      end.x += (goal.end.x - x) * k; end.y += (goal.end.y - y) * k; end.z += (goal.end.z - z) * k;
      end.a = x; end.b = y; end.c = z;
    }
    // 던지면 줄이 풀려 나가고, 놓으면 감긴다. 정해진 자리에 있는 동안에는 조금만 늘어진다.
    const far = apart(top, end);
    this.reach = goal.end ? catClamp(this.reach, far * 1.01, far * (goal.side ? 1.02 : 1.1)) : this.reach + catClamp(tie.long - this.reach, -REEL * dt, REEL * dt);
    this.tug = goal.side ? catClamp((far - tie.long * 0.62) * 1.1, 0.25, 1.3) : 0;
    const seg = this.reach / (NODES - 1);
    for (let n = 0; n < PASSES; n++) for (let i = 0; i < NODES - 1; i++) {
      const p = line[i], q = line[i + 1], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, long = Math.hypot(dx, dy, dz);
      if (long <= seg) continue;
      const wp = i ? 1 : 0, wq = i + 1 === NODES - 1 ? (goal.end ? 0 : tie.give) : 1;
      if (wp + wq === 0) continue;
      const m = (long - seg) / long / (wp + wq);
      p.x += dx * m * wp; p.y += dy * m * wp; p.z += dz * m * wp; q.x -= dx * m * wq; q.y -= dy * m * wq; q.z -= dz * m * wq;
    }
    for (let i = 1; i < last; i++) { const p = line[i], low = i === NODES - 1 ? tie.low : 0.03; if (p.y < low) { p.y = p.b = low; p.a = catLerp(p.a, p.x, 0.16); p.c = catLerp(p.c, p.z, 0.16); } }
  }
  /** 움직임 '최소': 흔들림 없이 바로 그 자리다. */
  private settle(goal: { top: CatPlace; end: CatPlace | null; side: number }): void {
    const { top, line, tie } = this, end = goal.end ?? { x: goal.top.x, y: Math.max(tie.low, goal.top.y - tie.long), z: goal.top.z };
    Object.assign(top, goal.top, { vx: 0, vy: 0, vz: 0 });
    this.tug = goal.side ? 0.4 : 0;
    line.forEach((node, i) => { const k = i / (NODES - 1), x = catLerp(top.x, end.x, k), y = catLerp(top.y, end.y, k), z = catLerp(top.z, end.z, k); Object.assign(node, { x, y, z, a: x, b: y, c: z }); });
  }

  private draw({ hand, front }: Sight, tie: Tip, look: CatLook, held: boolean): void {
    const { pole, lure, top, line, size } = this, out = catSoft(this.grown), bend = POLE.bend + Math.min(0.7, this.tug * 0.5), near = front ? POLE.near : POLE.behind;
    // 손에서 자라난 만큼만 뻗는다.
    const of = (at: CatPlace): CatPlace => ({ x: catLerp(hand.x, at.x, out), y: catLerp(hand.y, at.y, out), z: catLerp(hand.z, at.z, out) });
    const joints = Array.from({ length: POLE.joints + 1 }, (_, i) => { const k = i / POLE.joints; return of({ x: catLerp(hand.x, top.x, k), y: catLerp(hand.y, top.y, k) + 2 * k * (1 - k) * bend * 1.9, z: catLerp(hand.z, top.z, k) }); });
    pole.begin(hand);
    for (let i = 0; i < POLE.joints; i++) { const thick = i < POLE.thick ? 3 : 2; pole.line(joints[i], joints[i + 1], SHADE, { v: -1 - thick, size: thick, near }); }
    for (let i = 0; i < POLE.joints; i++) { const thick = i < POLE.thick ? 2 : 1; pole.line(joints[i], joints[i + 1], i < POLE.grip ? GRIP : WOOD, { v: -thick, size: thick, near: near + 0.004 }); }
    for (let i = 0; i < NODES - 1; i++) pole.line(of(line[i]), of(line[i + 1]), tie.line, { v: -1, near: near + 0.006 });
    pole.end(look);
    // 끝에 단 것은 줄마다 옆으로 밀어 비스듬히 매단다. 붙들렸으면 앞발 사이로 온다.
    const at = of(this.end), floor = at.y * CAT_DOTS, up = held ? 5 : tie.up, mid = held ? size.h / 2 : 0;
    lure.begin(at);
    for (const { i, j, color } of this.art) { const v = up - j - 1; lure.dot(at, color, { u: i - (size.w >> 1) + Math.round((j - mid) * this.lean * 0.8), v, near: (held ? 0.2 : 0.05) + Math.max(0, -v - floor) / CAT_DOTS * 1.6 }); }
    lure.end(look);
  }

  /** 끝에 단 것의 그림자(그림 뒤에 숨긴 점 하나에 딸린다). */
  shade(): CatBit { const { x, y, z } = this.end; return { art: 'dot', x, y, z, v: this.tie.up ? 0 : -6, color: this.tie.tint, fade: Math.round(catClamp(1 - y * 0.35, 0.4, 1) * 10) / 10, shade: true }; }
  hide(): void { this.pole.hide(); this.lure.hide(); }
  dispose(): void { this.pole.dispose(); this.lure.dispose(); }
}

/** 화면에 나와 있는 낚싯대들: 내가 든 것과, 남이 휘두르는 것. */
export class CatRods {
  private readonly port: OfficeCatPort;
  private readonly brain: CatBrain;
  private readonly rods = new Map<string, CatRod>();
  /** 고양이가 못 본 낚싯대질: 사람마다 마지막 것. */
  private readonly casts = new Map<string, { tip: number; moves: readonly CatLure[]; until: number }>();
  /** 남의 낚싯대를 마지막으로 휘두르던 때(끝나고 잠깐 더 보인다). */
  private readonly last = new Map<string, { tip: number; until: number }>();
  /** 내가 들고 있는 것(끝의 번호). 없으면 null. */
  mine: number | null = null;

  constructor(port: OfficeCatPort, brain: CatBrain) { this.port = port; this.brain = brain; }

  get visible(): boolean { return this.rods.size > 0; }
  /** 고양이가 못 본 낚싯대질을 보인다. t 는 그 시각. */
  cast(u: string, { t, g, to }: Extract<OfficeCatDeed, { a: 'cast' }>, now: number): void {
    const at = now - t > 2_000 || t > now + 1_000 ? now : t;
    this.casts.set(u, { tip: g, moves: [catCast(at, { x: to[0], z: to[1] })], until: at + CASTING });
  }
  /** 내 대를 까딱인다. */
  nod(): void { this.rods.get(this.port.me)?.nod(); }
  /** 그 사람의 줄 끝이 화면에서 있는 자리. 보이지 않으면 null. */
  end(u: string): CatPlace | null { return this.rods.get(u)?.end ?? null; }

  /** 한 장. paws 는 끝을 붙드는 고양이의 앞발 자리를 준다(그 고양이가 화면에 없거나 못 붙들었으면 null). */
  step(now: number, dt: number, right: readonly [number, number], look: (at: CatPlace) => CatLook, paws: (bait: CatBait) => Paw | null): { moved: boolean; next: number; bits: CatBit[] } {
    const { port, rods, casts, last, brain } = this, reduce = port.reduce(), play = brain.playing(now), bait = play?.bait && now < play.bait.end ? play.bait : null, bits: CatBit[] = [];
    for (const [u, { until }] of casts) if (now > until) casts.delete(u);
    for (const [u, { until }] of last) if (now > until) last.delete(u);
    const wanted = new Set([...casts.keys(), ...last.keys(), ...(bait ? [bait.u] : []), ...(this.mine === null ? [] : [port.me])]);
    let moved = false, next = Infinity;
    for (const u of new Set([...wanted, ...rods.keys()])) {
      const own = u === port.me, cast = casts.get(u) ?? null, lured: CatBait | null = bait?.u === u ? bait : null, doing = lured ?? cast, tip = own ? this.mine : doing?.tip ?? last.get(u)?.tip ?? null, who = port.pose(u);
      if (doing && !own) last.set(u, { tip: doing.tip, until: ((lured ? lured.end : cast?.until) ?? now) + LINGER });
      let rod = rods.get(u) ?? null;
      if (rod && (!who || !port.shows(who.x, who.z) || (tip !== null && rod.tip !== tip))) { rod.dispose(); rods.delete(u); rod = null; moved = true; }
      if (!who || !port.shows(who.x, who.z) || (!rod && tip === null)) continue;
      // 아기 고양이의 품에는 날아 들어간다(FLIGHT 앞부터 그리로 향한다).
      const grab = lured?.held, paw = lured && grab && now >= grab.from - FLIGHT && now < grab.until ? paws(lured) : null, held = paw && grab && now >= grab.from ? paw : null;
      const sight = { ...this.sight(who, right, tip !== null, doing && (!own || doing.tip === tip) ? doing.moves : null), paw: held, into: paw && grab?.who === 1 && !held ? paw.at : null };
      if (!rod) { rod = new CatRod(tip as number, sight, port.fine, port.world); rods.set(u, rod); }
      if (rod.step(sight, now, dt, right, reduce, look(rod.end))) { moved = true; next = 0; }
      if (rod.gone) { rod.dispose(); rods.delete(u); continue; }
      if (!held) bits.push(rod.shade());
    }
    return { moved, next, bits };
  }

  /** 그 사람의 손과, 쉴 때 · 젖혔을 때 대의 끝이 있을 자리. */
  private sight({ x, y, z, face }: { x: number; y: number; z: number; face: OfficeFacing }, [rx, rz]: readonly [number, number], shown: boolean, moves: readonly CatLure[] | null): Omit<Sight, 'paw' | 'into'> {
    // 화면의 오른쪽이 (rx, rz) 이면 화면의 앞(카메라 쪽)은 (-rz, rx) 다.
    const at = (side: number, near: number, high: number): CatPlace => ({ x: x + rx * side - rz * near, y: y + high, z: z + rz * side + rx * near }), hand = at(HAND[face], face === 'U' ? -0.04 : 0.06, HIGH.hand), [side, near] = REST[face], to = moves?.[0].to, far = to ? catFar(x, z, to.x, to.z) || 1 : 1;
    return { hand, rest: at(HAND[face] + side, near, HIGH.rest), back: to ? { x: x - (to.x - x) / far * 0.35, y: y + HIGH.back, z: z - (to.z - z) / far * 0.35 } : at(HAND[face], near, HIGH.back), front: face !== 'U', moves, shown };
  }

  hide(): void { for (const rod of this.rods.values()) rod.dispose(); this.rods.clear(); }
  dispose(): void { this.hide(); this.casts.clear(); this.last.clear(); }
}

/** 낚싯대질의 끝이 정해진 자리(화면에 낚싯대가 없을 때 고양이가 볼 곳). */
export function catLureAt({ moves }: CatBait, now: number): CatPoint & { y: number } {
  let i = 0;
  while (i + 1 < moves.length && moves[i + 1].at <= now) i++;
  const { at, ms, to, hop } = moves[i], from = moves[i - 1]?.to ?? to, k = catClamp((now - at) / ms, 0, 1);
  return { x: catLerp(from.x, to.x, k), y: catLerp(from.y, to.y, k) + catHop(k) * hop, z: catLerp(from.z, to.z, k) };
}
