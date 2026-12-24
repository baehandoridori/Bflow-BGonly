/**
 * 첫 만남 — 아직 만나지 않은 사람의 화면에만 놓이는 상자와, 그것을 열었을 때 거기서 나오는 아기 고양이. 상자는 늘 화면을 보고 서며 걸음을 막지 않는다.
 *
 * 정대준이 달려와 지켜보다가 빈 상자를 차지하는 것은 모두의 화면에서 같은 일이고(소식 meet — catAnchor.ts), 여기서는 그가 상자 속으로 내려앉는 깊이만
 * 보탠다. 때와 자리는 catParcel.ts, 모양은 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/gift.js)의 숫자다. 다시 정하지 않는다.
 */
import { CAT_DOTS } from '../art/catArt.ts';
import { CAT_PARCEL_BOX, CAT_PARCEL_HOLE, CAT_PARCEL_SCRAPS } from '../art/catParcel.ts';
import type { CatBrain, CatSelf } from '../catBrain.ts';
import { catClamp, catFar, catHop, catLerp, catSoft } from '../catDice.ts';
import type { CatShown } from '../catFollow.ts';
import type { CatLand, CatPoint } from '../catLand.ts';
import { CAT_MEET, CAT_MEET_AT, CAT_PARCEL, catParcelAt, catParcelDir, catParcelSpot } from '../catParcel.ts';
import type { CatStep } from '../catPlan.ts';
import type { CatCue } from '../sound/catCries.ts';
import { officeHexToRgb } from '../../domain/officePixels.ts';
import { catDust, catEmoteBit } from './catExtras.ts';
import type { CatBit } from './catExtras.ts';
import { CatParcel } from './CatParcel.ts';
import { kittenPose } from './kittenManner.ts';
import type { KittenPosed } from './kittenManner.ts';
import type { OfficeCatHome, OfficeCatPort } from './OfficeCat.ts';

/** 장면 속의 아기 고양이: 화면의 자리와 몸짓 · 그림자를 놓는 높이(상자 안이거나 막 뛰어나왔으면 null) · 만질 수 있나. */
export interface KittenScene { shown: CatShown; posed: KittenPosed; ground: number | null; reach: boolean }
/** 한 장의 답: 그림이 달라졌나 · 얼마 뒤에(ms) 다시 부르면 되나 · 곁의 작은 것들 · 장면 속의 아기 고양이. */
export interface CatMeetingTurn { moved: boolean; next: number; bits: CatBit[]; kitten: KittenScene | null }

const NONE: CatMeetingTurn = { moved: false, next: Infinity, bits: [], kitten: null };
/** 기다리는 상자: 이만큼(초)마다 두 번 들썩이고 구멍으로 앞발이 나왔다 들어간다. 손잡이 구멍에서 도리질하는 폭(도트). */
const WAIT = { every: 4.6, stir: [[0.3, 0.75], [1, 1.3]], out: [1.7, 2.1], back: [4, 4.3], wag: 3, long: 12 } as const;
/** 들썩이는 폭(칸)과 빠르기(1초에 라디안) · 뚜껑이 열리기 직전의 들썩임과 그때 튀는 높이(칸) · 정대준이 오는 동안의 들썩임(초). */
const STIR = { by: 0.014, speed: 38, last: 1.6, hop: 0.05, every: 0.9, on: 0.42 } as const;
/** 뚜껑이 열리는 동안(초): 활짝 · 되튀어 자리 잡기. */
const LID = [0.6, 0.86, 1.05] as const;
/** 상자 속의 정대준: 앉으면 이만큼(칸) 내려앉고 식빵을 구울 때는 벽 위로 이만큼 올라온다 · 그 사이를 잇는 시간(ms). */
const SUNK = { sit: 0.16, loaf: -0.1, ease: 260 } as const;
/** 아기 고양이가 상자 속에 서 있을 때의 높이(칸). */
const DEEP = -0.86;
/** 정대준이 나가면 상자가 납작해진다(ms). 그가 오지 않았으면 장면이 끝나고 이만큼(ms) 뒤에. */
const FLAT = { long: 320, alone: 4_000 } as const;
/** 정대준이 올 수 없을 때 뚜껑이 들썩이기까지(ms). */
const ALONE = 700;
/** 내 상자에서 이만큼(칸) 안에 남이 연 상자가 있거나 정대준이 거기를 지켜볼 자리가 있으면 겹친 것이다. */
const CROSS = { box: 1.3, watch: 0.85 } as const;
/** 사람 머리 위에 뜨는 하트: 때(ms)와 떠 있는 시간. */
const HEART = { at: 7_100, long: 1_400 } as const;

const seg = (t: number, a: number, b: number): number => catClamp((t - a) / (b - a), 0, 1);
const rise = (t: number, a: number, b: number): number => catSoft(seg(t, a, b));
const within = (t: number, [a, b]: readonly [number, number]): boolean => t >= a && t < b;
const SCRAPS = CAT_PARCEL_SCRAPS.map(officeHexToRgb);

export class CatMeeting {
  private readonly port: OfficeCatPort;
  private readonly home: OfficeCatHome;
  private readonly brain: CatBrain;
  private box: CatParcel | null = null;
  /** 상자가 놓인 자리와, 거기를 고를 때의 땅과 화면의 방향. */
  private spot: { at: CatPoint; land: CatLand; turn: number } | null = null;
  /** 열었다: 누른 때(performance.now) · 뚜껑이 들썩이기 시작하는 때(고양이의 시계) · 그때 화면이 돌아가 있던 만큼 · 정대준 없이 여나 · 만났다고 적었나 · 정대준이 들어왔었나. */
  private opened: { perf: number; zero: number; turn: number; alone: boolean; told: boolean; came: boolean } | null = null;
  /** 상자가 납작해지기 시작한 때(고양이의 시계). */
  private flat: number | null = null;
  private said = false;
  /** 남이 연 상자로 정대준이 뛰어드는 데가 내 닫힌 상자와 겹치나: 그동안 내 상자는 감춘다(저마다의 상자가 한자리에 놓일 수 있다). */
  private crossed = false;

  constructor(port: OfficeCatPort, home: OfficeCatHome, brain: CatBrain) { this.port = port; this.home = home; this.brain = brain; }

  /** 아직 열지 않은 상자의 자리. 보이지 않으면 null. */
  get closed(): CatPoint | null { return this.spot && !this.opened && !this.crossed && this.port.shows(this.spot.at.x, this.spot.at.z) && !this.port.dressing() ? this.spot.at : null; }
  /** 장면이 도는 중인가 · 화면에 상자가 있나. */
  get playing(): boolean { return this.opened !== null; }
  get visible(): boolean { return !!this.box?.group.visible; }

  /** 한 장. self 는 나이고 cat 은 화면의 까만 고양이다. */
  step(now: number, perf: number, yaw: number, self: CatSelf, cat: CatShown | null): CatMeetingTurn {
    const { port, brain, home } = this, { land } = brain;
    if (!land || (!this.opened && !home.parcel())) { this.spot = null; return { ...NONE, moved: !!this.box?.show(null) }; }
    if (!this.opened) this.settle(land, yaw, self);
    const { spot, opened } = this, play = opened ? null : brain.playing(now), theirs = play?.anchor.a === 'meet' && now < play.busy ? play.anchor : null;
    this.crossed = !!spot && !!theirs?.to && ([[CAT_MEET_AT.in, CROSS.box], [CAT_MEET_AT.watch, CROSS.watch]] as const).some(([by, most]) => { const [x, z] = theirs.to!, at = catParcelAt({ x, z }, theirs.m ?? 0, by); return catFar(at.x, at.z, spot.at.x, spot.at.z) < most; });
    if (!spot || this.crossed || port.dressing() || !port.shows(spot.at.x, spot.at.z)) { if (opened) this.pass(now, cat); return { ...NONE, moved: !!this.box?.show(null) }; }
    if (!opened && !this.said && port.onScreen()) { this.said = true; port.note('상자가 하나 와 있어요. 눌러서 열어 보세요'); }

    const reduce = port.reduce(), u = opened ? (now - opened.zero) / 1000 : -Infinity, beat = perf / 1000 % WAIT.every, a = yaw * Math.PI / 2, right = [Math.cos(a), -Math.sin(a)] as const, front = [Math.sin(a), Math.cos(a)] as const;
    const stir = reduce ? 0 : opened ? (u >= LID[0] ? 0 : u >= 0 ? STIR.last : perf / 1000 % STIR.every < STIR.on ? 1.2 : 0) : WAIT.stir.some((one) => within(beat, one)) ? 1 : 0;
    const open = u < LID[0] ? 0 : reduce ? 1 : Math.min(1, seg(u, LID[0], LID[1]) * 1.12 - rise(u, LID[1], LID[2]) * 0.12), press = this.flat === null ? 1 : reduce ? 0 : 1 - rise(now, this.flat, this.flat + FLAT.long);
    this.box ??= this.build();
    const moved = this.box.show({ x: spot.at.x, z: spot.at.z, turn: yaw, shake: stir * Math.round(Math.sin(perf / 1000 * STIR.speed)) * STIR.by, lift: !reduce && u >= 0 && u < LID[0] ? catHop(u / 0.2 % 1) * STIR.hop : 0, open, press });
    const bits: CatBit[] = [], place = (side: number, up: number, near: number) => ({ x: spot.at.x + right[0] * side + front[0] * near, y: up, z: spot.at.z + right[1] * side + front[1] * near });

    // 구멍으로 나온 앞발. 누르면 쏙 들어간다.
    const out = (reduce ? 0.6 : rise(beat, ...WAIT.out) * (1 - rise(beat, ...WAIT.back))) * (opened ? 1 - rise(perf, opened.perf, opened.perf + 180) : 1), long = Math.round(out * WAIT.long);
    if (long > 0) { const wag = reduce ? 0 : Math.round(Math.sin(perf / 1000 * 7) * 4) / 4; bits.push({ art: `paw|${long}|${wag}`, ...place((CAT_PARCEL_HOLE.x + Math.round(wag * WAIT.wag)) / CAT_DOTS, (CAT_PARCEL_HOLE.y - long - 2) / CAT_DOTS, CAT_PARCEL_BOX.deep / CAT_DOTS + 0.012) }); }
    if (!opened) return { moved, bits, kitten: null, next: reduce ? Infinity : stir || (beat > WAIT.out[0] && beat < WAIT.back[1]) ? 0 : (beat < WAIT.stir[0][0] ? WAIT.stir[0][0] : beat < WAIT.stir[1][0] ? WAIT.stir[1][0] : beat < WAIT.out[0] ? WAIT.out[0] : WAIT.every + WAIT.stir[0][0]) * 1000 - beat * 1000 };

    if (!reduce) { bits.push(...this.burst(u - LID[0] - 0.02, right, place), ...catDust(place(0, 0.1, 0.4), right, u - LID[0] - 0.02, 0, 8)); if (this.flat !== null) bits.push(...catDust(place(0, 0, 0.3), right, (now - this.flat) / 1000 - 0.1, 0, 8, 1)); }
    const mine = port.pose(port.me), love = mine && catEmoteBit('heart', mine, { u: 0, v: 1.55 * CAT_DOTS }, (now - opened.zero - HEART.at) / HEART.long, 0, reduce);
    if (love) bits.push(love);
    const kitten = this.born(now, yaw, spot.at, opened);
    this.pass(now, cat);
    return { moved, bits, kitten, next: 0 };
  }

  private build(): CatParcel { const box = new CatParcel(this.port.fine); this.port.world.add(box.group); return box; }

  /** 상자를 놓는다: 처음에, 화면을 다 돌렸을 때, 배치가 바뀌어 그 자리가 막혔을 때, 내가 다른 공간으로 갔을 때. */
  private settle(land: CatLand, yaw: number, self: CatSelf): void {
    const turn = ((Math.round(yaw) % 4) + 4) % 4, { spot } = this, away = spot && !this.port.shows(spot.at.x, spot.at.z);
    if (spot && !away && spot.land === land && (spot.turn === turn || Math.abs(yaw - Math.round(yaw)) > 0.01)) return;
    // 이 땅과 이 방향에서 놓을 데가 없으면 다음에 다시 본다.
    if (spot && !away && !land.clear(spot.at.x, spot.at.z)) this.spot = null;
    const at = self.ready ? catParcelSpot(land, self, turn, away ? null : spot?.at ?? null, this.port.me) : null;
    if (at) this.spot = { at, land, turn }; else if (this.spot) this.spot = { ...this.spot, land, turn };
  }

  /** 연다: 정대준이 알아차리고 달려온다. 그가 누구에게 붙어 있으면 혼자 연다. */
  open(now: number, perf: number): boolean {
    const { spot, opened, port } = this;
    if (!spot || opened) return false;
    const zero = this.brain.meet(spot.at, spot.turn);
    this.opened = { perf, zero: zero ?? now + ALONE, turn: spot.turn, alone: zero === null, told: false, came: false };
    port.wake();
    return true;
  }

  /** 장면이 흘러간다: 아기 고양이가 나왔으면 만난 것이고, 정대준이 상자를 떠났으면 상자는 납작해져 사라진다. */
  private pass(now: number, cat: CatShown | null): void {
    const { opened, spot } = this;
    if (!opened || !spot) return;
    const u = now - opened.zero, inside = u >= CAT_MEET.sit && !!cat && catFar(cat.x, cat.z, spot.at.x, spot.at.z) < 0.36;
    if (!opened.told && u >= CAT_MEET.met) { opened.told = true; this.home.meet(); }
    if (inside) opened.came = true;
    if (this.flat === null && !inside && (opened.came || u > CAT_MEET.end + FLAT.alone)) this.flat = now;
    if (this.flat !== null && now - this.flat > FLAT.long + 700 && u > CAT_MEET.end) { this.opened = this.spot = null; this.flat = null; this.box?.show(null); }
  }

  /** 상자에서 나오는 아기 고양이: 귀부터 올라와 두리번거리고, 뛰어나오다 넘어지고, 앉아서 상자를 돌아본다. */
  private born(now: number, yaw: number, at: CatPoint, { zero, turn }: { zero: number; turn: number }): KittenScene | null {
    const ms = now - zero, u = ms / 1000, reduce = this.port.reduce(), dir = catParcelDir(turn, 0), land = catParcelAt(at, turn, CAT_MEET_AT.land);
    if (ms < CAT_MEET.rise || ms >= CAT_MEET.end) return null;
    const show = (shown: Omit<CatShown, 'alpha' | 'dir' | 'ground'>, ground: number | null, more: Partial<KittenPosed['pose']> = {}, reach = false): KittenScene => {
      const full: CatShown = { ...shown, dir, ground: 0, alpha: 1 }, posed = kittenPose(full, now, { yaw, borne: null, under: null, reduce });
      return { shown: full, posed: { ...posed, pose: { ...posed.pose, ...more }, spins: 'h' in more }, ground, reach };
    };
    const line = (t0: number, t1: number, move: CatStep['move'], more: Partial<CatStep> = {}): CatStep => ({ t0: zero + t0, t1: zero + t1, x: land.x, z: land.z, y: 0, dir, move, ...more });
    if (ms < CAT_MEET.jump) {
      const up = rise(u, 1.1, 1.7) * 0.7 + rise(u, 3, 3.3) * 0.2, h = reduce ? 0 : u < 1.9 ? 0 : u < 2.45 ? -0.85 * rise(u, 1.9, 2.05) : u < 3.05 ? catLerp(-0.85, 0.85, rise(u, 2.45, 2.65)) : 0.85 * (1 - rise(u, 3.05, 3.2));
      return show({ x: at.x, z: at.z, y: DEEP + (reduce ? 0.9 : up), move: 'gaze', t: 0.2, step: null }, null, { t: 0.2, h, tilt: 0.4 * rise(u, 3.4, 3.55) });
    }
    if (ms < CAT_MEET.land) {
      const k = reduce ? 1 : (ms - CAT_MEET.jump) / (CAT_MEET.land - CAT_MEET.jump);
      return show({ x: catLerp(at.x, land.x, k), z: catLerp(at.z, land.z, k), y: catLerp(0.04, 0, k) + catHop(k) * 0.72, move: 'leap', t: 0, opts: { k }, step: null }, k > 0.5 ? 0 : null);
    }
    if (ms < CAT_MEET.up) return show({ ...land, y: 0, move: 'belly', t: u, step: line(CAT_MEET.land, CAT_MEET.up, 'belly', { kid: { side: 1, hold: 1.3 } }) }, 0);
    const [back, front] = CAT_MEET.turn, look = reduce ? 0 : -2.3 * rise(ms, back, back + 300) * (1 - rise(ms, front - 400, front - 100));
    const step = line(CAT_MEET.up, CAT_MEET.end, 'gaze', { emotes: [['dots', back + 500 - CAT_MEET.up]], ...(within(ms, [CAT_MEET.say, CAT_MEET.say + 1_400]) ? { say: '삐약.' } : {}) });
    return show({ ...land, y: 0, move: 'gaze', t: u, step }, 0, { h: look }, true);
  }

  /** 상자에 든 정대준을 속으로 내려앉힌 만큼(칸). 상자는 내 화면에만 있으므로 여기서만 보탠다. */
  sunk(cat: CatShown | null, now: number): number {
    const { opened, spot } = this;
    if (!opened || !spot || !cat || this.flat !== null || this.brain.playing(now)?.anchor.a !== 'meet') return 0;
    const u = now - opened.zero, k = Number(cat.opts?.k ?? 1);
    if (u < CAT_MEET.leap || catFar(cat.x, cat.z, spot.at.x, spot.at.z) > 1.4) return 0;
    if (u < CAT_MEET.sit) return SUNK.sit * k;
    if (cat.move === 'leap') return SUNK.loaf * (1 - k);
    return cat.move === 'sit' || cat.move === 'loaf' ? catLerp(SUNK.sit, SUNK.loaf, rise(u, CAT_MEET.loaf, CAT_MEET.loaf + SUNK.ease)) : 0;
  }

  /** 뚜껑이 열릴 때 튀는 테이프와 종이 부스러기 열여섯. since 는 열린 뒤(초). */
  private burst(since: number, right: readonly [number, number], place: (side: number, up: number, near: number) => { x: number; y: number; z: number }): CatBit[] {
    if (since <= 0 || since > 1.5) return [];
    return Array.from({ length: 16 }, (_, i): CatBit => {
      const r = i * 0.618 % 1, side = (i / 15 - 0.5) * 2, k = since * (0.8 + r * 0.4), up = CAT_PARCEL.high + (2.7 + r * 2.1) * k - 3.8 * k * k;
      return { art: 'dot2', turn: Math.floor((since * 9 + i) % 3) === 1 ? 1 : 0, k: 2, ...place(side * (0.5 + r) * k * 2, Math.max(0.03, up), 0.3 + r * 0.5), color: SCRAPS[i % 4], fade: since > 1.1 ? (1.5 - since) / 0.4 : 1, lead: 0.1 };
    });
  }

  /** 상자의 소리: 들썩일 때와 정대준이 뛰어들 때의 부스럭. 고양이 상자의 것과 같은 소리다. */
  cues(): CatCue[] {
    const { opened, spot } = this;
    if (!opened || !spot) return [];
    const { zero, alone } = opened, from = spot.at, one = (late: number, gain: number, rate: number): CatCue => ({ key: `meet|${zero}|${late}`, at: zero + late, from, voice: 'rustle', gain, rate });
    return [one(0, 0.7, 1.1), one(300, 0.8, 1), one(CAT_MEET.lid, 1, 0.9), ...(alone ? [] : [one(CAT_MEET.sit - 90, 1, 1)])];
  }

  /** 마우스가 상자를 가리키면 카메라까지의 거리. 아니면 null. */
  aim({ clientX, clientY }: { clientX: number; clientY: number }): number | null {
    const { port, closed } = this;
    if (!closed) return null;
    const yaw = port.view().yaw * Math.PI / 2, near = CAT_PARCEL.deep / 2, foot = port.project(closed.x + Math.sin(yaw) * near, 0, closed.z + Math.cos(yaw) * near), side = port.project(closed.x, 0, closed.z, 0, CAT_PARCEL.wide / 2), mid = port.project(closed.x, 0, closed.z), top = port.project(closed.x - Math.sin(yaw) * near, CAT_PARCEL.high, closed.z - Math.cos(yaw) * near);
    if (!foot || !side || !mid || !top) return null;
    return Math.abs(clientX - mid.x) <= side.x - mid.x && clientY <= foot.y && clientY >= top.y ? port.eyeTo({ ...closed, y: 0.3 }) : null;
  }

  hide(): void { this.box?.show(null); }
  dispose(): void { this.box?.dispose(); this.box = null; }
}
