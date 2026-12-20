/**
 * 시험용 인물 — 한솔이 혼자 있을 때 장난(인사 · 하이파이브 · 손잡기 · 들기 · 던지기)을 시험하려고 부르는 가짜 사람. **이 PC 의 화면에만 있다.**
 * 통로(domain/officeLiveLink.ts)와 무대 사이에 낀 얇은 층이다: 통로의 소식에 이 사람들을 더해 무대에 넘기고, 무대가 이 사람들에게 한 일은
 * 여기서 받아 답한다 — 통로로도 서버로도 나가지 않는다. three 도 DOM 도 React 도 모른다.
 *
 * - 무대는 이 사람들을 진짜와 같은 소식(applyLive)으로 걷게 하고 놀게 한다. 이름과 모습만 따로 준다(setDummies) — 명단 · 책상 · 자리 이름표 ·
 *   계기 · 채팅은 이 사람들을 모른다.
 * - 자리를 여기서 기억해 두고 쓰지 않는다. 걷기도 놀이도 무대가 계산하므로 늘 무대의 지금(dummyWorld)에서 이어 간다 — 던져졌던 사람이 옛 자리로
 *   튀지 않는다. 무대가 사람을 비울 때(통로가 끊겼다)와 무대를 새로 세울 때만 바로 앞의 자리를 적어 두었다가 거기에 다시 세운다.
 * - 놀이 중이거나 들려 있는 사람은 움직이게 하지 않는다(걷는다는 소식은 '벌써 빠져나왔다'로 읽힌다).
 * - 진짜 사람과 시험용 인물은 서로 부딪히지 않는다: 던질 때 둘레에 싣는 사람을 officePlay.ts 의 throwTo 와 여기의 toss 가 dummy 표로 가른다.
 * - 타이머는 모두 한 번짜리다. 부른 사람이 없거나 창이 가려졌으면 하나도 돌지 않는다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { OFFICE_DEED, officeDeedDirection, parseOfficeDeed } from '../../../shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThrowNear } from '../../../shared/officeDeed.ts';
import type { OfficeLiveEvent, OfficeLiveMove, OfficeLivePerson } from '../../../shared/officeLive.ts';
import type { OfficeTitle } from '../../../shared/officeTogether.ts';
import type { OfficeChatTimers } from './officeChat.ts';
import { OFFICE_GAS_COLORS, officeFart } from './officeGas.ts';
import { officeCellWalkable, officeHits, officeNearestFree, officeSameRoom } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import type { OfficeLiveLinkStage } from './officeLiveLink.ts';
import { OFFICE_RUN_SPEED, OFFICE_WALK_SPEED, officeFacingFrom } from './officeMove.ts';
import { findOfficePath } from './officePath.ts';
import type { OfficePoint } from './officePath.ts';
import { OFFICE_PLAY } from './officePlay.ts';
import type { OfficeMyPlay, OfficePlayPerson, OfficePose } from './officePlayTypes.ts';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';
import { officeTurnPoint } from './officeTurn.ts';
import type { OfficeTurn } from './officeTurn.ts';

/** 거리는 칸, 시간은 ms. */
export const OFFICE_DUMMY = {
  /** 부를 수 있는 수. 부르면 내 곁 이만큼 떨어진 칸에 선다. */
  most: 3, beside: [1.5, 2.5],
  /** 돌아다니기: 이만큼마다 한 번, 이만큼 떨어진 칸으로, 넷에 한 번은 달린다. 내가 이 안에 있으면 걷지 않고 나를 본다. */
  roam: [4000, 9000], stroll: [1.2, 4.2], run: 0.25, meet: 1.8,
  /** 내가 움직인 뒤 돌아보기까지, 인사를 돌려주기까지, 손잡기 · 들기를 받아들이기까지. */
  look: 150, hi: 600, answer: 350,
  /** 시킨 일: 이만큼 다가와서(칸) 한다. 들거나 손을 잡은 뒤 잠깐 있다가, 이만큼 걷는다(칸 — 걷는 빠르기로 2초쯤). 다가오기를 이만큼 해 본다. */
  close: 1.6, ready: 450, carry: [5, 7.5], lead: [4, 7], tries: 8, leap: 5,
} as const;

/** 시켜 보는 일. */
export type OfficeDummyAct = 'hi' | 'hand' | 'throw' | 'fart' | 'smoke' | 'lighter' | 'say';

/** 패널의 한 줄. */
export const OFFICE_DUMMY_NOTES = {
  busy: '지금은 다른 것을 하는 중이에요. 끝난 뒤에 다시 눌러 주세요.',
  noPlay: '내가 ‘장난 받지 않기’를 켜 두어서 거절됐어요.',
  seated: '앉아 있어서 거절됐어요. 일어나서 다시 눌러 주세요.',
  refused: '지금은 장난을 받을 수 없어서 거절됐어요.',
  lost: '다가오지 못했어요. 잠깐 서 있다가 다시 눌러 주세요.',
  unseen: '화면 밖에 있어서 말풍선이 안 보여요.',
} as const;

const SAYS = ['안녕하세요, 시험용 인물이에요.', '제 말은 이 화면에만 떠요.', '저를 들어서 던져 보셔도 돼요.', '오늘 점심은 뭐 드세요?'] as const;

/** 저마다의 모습: 윗옷 색이 서로 멀고, 그리지 않은 내 캐릭터(첫 벌)와도 다르다. */
const LOOKS = [{ palette: 1, gas: 1 }, { palette: 3, gas: 4 }, { palette: 6, gas: 2 }] as const;
const NAME = /^office-dummy-([1-3])$/;

/** 무대에 주는 이름과 모습(render/officePeople.ts 의 OfficeShownPerson). */
export interface OfficeDummyPerson { id: string; name: string; avatar: OfficeArt; title: OfficeTitle; dummy: true }

/** 이 계정 id 가 시험용 인물인지. 진짜 계정 id 와 겹치지 않는다. */
export const isOfficeDummy = (u: string): boolean => NAME.test(u);
/** 시험용 인물의 이름. 아니면 null. */
export const officeDummyName = (u: string): string | null => { const at = NAME.exec(u); return at ? `더미 ${at[1]}` : null; };

const numberOf = (u: string): number => Number(NAME.exec(u)![1]) - 1;
const linkOf = (u: string): string => `dummy-${numberOf(u) + 1}`;
const arts: OfficeArt[] = [];
/** 무대에 줄 한 사람. 같은 사람이면 그림도 같은 객체다(무대가 다시 만들지 않는다). */
export function officeDummyPerson(u: string): OfficeDummyPerson {
  const n = numberOf(u);
  return { id: u, name: officeDummyName(u)!, avatar: arts[n] ??= officeArtFromPalette(OFFICE_DEFAULT_PALETTES[LOOKS[n].palette]), title: { text: '시험용', tone: 5 }, dummy: true };
}

/** 무대의 지금. 부를 때마다 새로 묻는다. */
export interface OfficeDummyWorld {
  grid: OfficeGrid;
  /** 보는 방향. 부르면 나보다 앞(화면 아래)이 아닌 곳에 먼저 세운다 — 앞벽에 가려지지 않게. */
  turn: OfficeTurn;
  /** 사무실에 있는 모두의 걷기 계산의 자리. 첫째가 나다. */
  people: readonly OfficePlayPerson[];
  mine: { state: OfficeMyPlay; who: string | null };
  /** 놀이 중인 사람의 모습. 아니면 null. */
  poseOf(u: string): OfficePose | null;
  /** 그 접속에서 마지막으로 들은 소식. 모르는 접속이면 null. */
  told(s: string): OfficeLiveMove | null;
}
/** 무대에서 쓰는 것(render/OfficeStage.ts). */
export interface OfficeDummyStage extends OfficeLiveLinkStage {
  setDummies(list: readonly OfficeDummyPerson[]): void;
  dummyWorld(): OfficeDummyWorld | null;
}
export interface OfficeDummiesOptions { timers?: OfficeChatTimers; random?: () => number }
/** 패널이 보는 것. note 는 시킨 일이 안 된 까닭 한 줄(없으면 빈 글). */
export interface OfficeDummyState { count: number; roam: boolean; note: string }

type Stand = OfficePoint & { dir: OfficeFacing };
/** 시켜서 하는 일 하나: 다가온다 → 하자고 한다 → (들거나 손을 잡고) 걷는다. */
interface Task { u: string; act: 'hi' | 'hand' | 'throw'; step: 'come' | 'ask' | 'hold'; tries: number }

const REAL_TIMERS: OfficeChatTimers = {
  set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>), now: () => Date.now(),
};
const QUIET: OfficeDummyState = { count: 0, roam: true, note: '' };
const two = (value: number): number => Math.round(value * 100) / 100 + 0;
const apart = (a: OfficePoint, b: OfficePoint): number => Math.hypot(a.x - b.x, a.z - b.z);
const lengthOf = (from: OfficePoint, path: readonly OfficePoint[]): number => path.reduce((sum, at, i) => sum + apart(i ? path[i - 1] : from, at), 0);

export class OfficeDummies {
  private readonly timers: OfficeChatTimers;
  private readonly random: () => number;
  private stage: OfficeDummyStage | null = null;
  private ids: string[] = [];
  private visible = true;
  /** 통로가 마지막으로 알린 진짜 사람들. 이어져 있지 않으면 null. */
  private real: readonly OfficeLivePerson[] | null = null;
  /** 무대가 사람을 비우기 바로 앞의 자리(다시 세울 때만 쓴다). */
  private readonly spots = new Map<string, Stand>();
  private readonly waiting = new Map<string, unknown>();
  private task: Task | null = null;
  /** 내가 바닥을 눌러 가고 있는 곳. */
  private goal: OfficePoint | null = null;
  /** 지금 무대에 넣는 소식은 이 층이 지어낸 것이다. */
  private making = false;
  private said = 0;
  private state: OfficeDummyState = QUIET;
  private readonly listeners = new Set<() => void>();

  constructor({ timers = REAL_TIMERS, random = Math.random }: OfficeDummiesOptions = {}) { this.timers = timers; this.random = random; }

  getState = (): OfficeDummyState => this.state;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private put(next: Partial<OfficeDummyState>): void {
    if ((Object.keys(next) as Array<keyof OfficeDummyState>).every((key) => this.state[key] === next[key])) return;
    this.state = { ...this.state, ...next };
    for (const listener of [...this.listeners]) listener();
  }

  // ─── 통로와 무대 사이 ───

  /** 무대를 세운 바로 뒤(통로보다 먼저)와 치운 바로 앞(null — 통로보다 나중에). 통로에는 돌려준 것을 준다. */
  attach(stage: OfficeDummyStage | null): OfficeLiveLinkStage | null {
    if (!stage) { this.keep(); this.stop(); this.stage = null; return null; }
    this.stage = stage;
    this.real = null;
    this.show();
    this.roamAll();
    return { applyLive: (event) => this.pass(stage, event), sayOf: (u, text) => stage.sayOf(u, text), liveSpot: () => stage.liveSpot(), parting: () => stage.parting?.() ?? null };
  }

  /** 통로의 소식 하나. 부른 사람이 없으면 받은 그대로 넘긴다. */
  private pass(stage: OfficeDummyStage, event: OfficeLiveEvent): void {
    if (event.t === 'here') this.real = event.people;
    const cut = event.t === 'status' && !event.on;
    if (cut) this.real = null;
    if (this.ids.length === 0) { stage.applyLive(event); return; }
    if (event.t === 'here') { stage.applyLive({ t: 'here', people: [...event.people, ...this.links()] }); return; }
    if (cut) { this.keep(); this.endTask(); }
    stage.applyLive(event);
    if (cut) this.show();
  }

  /** 내가 한 번 한 일(무대의 onDeed). 시험용 인물에게 한 것이면 여기서 받고 true — 통로로 보내지 않는다. */
  deed(deed: OfficeLiveDeed): boolean {
    // 이 사람들이 나타난 것을 새 사람이 온 것으로 여겨 알리는 것('지금 열린 창문' · '아직 피우고 있다')은 보낼 까닭이 없다.
    if (deed.k === 'n' || deed.k === 'k') return this.making;
    if ((deed.k !== 'a' && deed.k !== 'y' && deed.k !== 'l' && deed.k !== 't') || !isOfficeDummy(deed.to)) return false;
    if (this.ids.includes(deed.to)) this.hear(deed.to, deed);
    return true;
  }

  /** 내가 하는 일이 달라졌다(무대의 onMove): 곁에 있거나 곁으로 오는 중이면 멈춰서 나를 본다. 무대가 한 장을 계산하는 중이라 조금 뒤에 한다. */
  moved(move: OfficeLiveMove): void {
    if (this.ids.length === 0) return;
    this.goal = move.k === 'p' ? { x: move.t[0], z: move.t[1] } : null;
    this.later('look', OFFICE_DUMMY.look, () => { for (const u of this.ids) if (this.task?.u !== u && this.meets(u)) this.look(u); });
  }

  /** 화면 밖에 있는 사람의 말(무대의 onSpeechAway). 시험용 인물의 것이면 여기서 끝낸다 — 채팅의 '화면 밖의 말'에 섞지 않는다. */
  spokeAway(u: string): boolean {
    if (!isOfficeDummy(u)) return false;
    this.put({ note: OFFICE_DUMMY_NOTES.unseen });
    return true;
  }

  /** 창이 보이는지. 가려지면 하던 것을 놓고 모두 쉰다. */
  setVisible(on: boolean): void {
    if (on === this.visible) return;
    if (!on) this.stop();
    this.visible = on;
    if (on) this.roamAll();
  }

  /** 모두 보내고 처음으로 돌아간다(사무실을 나갔다 · 계정이 바뀌었다). */
  reset(): void {
    this.stop();
    this.spots.clear();
    if (this.ids.length > 0) { this.ids = []; this.show(); }
    this.put(QUIET);
  }

  // ─── 패널 ───

  setCount(count: number): void {
    const want = Math.max(0, Math.min(OFFICE_DUMMY.most, Math.round(count))), gone = this.ids.slice(want);
    if (want === this.ids.length) return;
    for (const u of gone) {
      if (this.task?.u === u) this.endTask();
      this.spots.delete(u);
      for (const key of [...this.waiting.keys()]) if (key.startsWith(u)) this.unlater(key);
    }
    const come = Array.from({ length: want }, (_, i) => `office-dummy-${i + 1}`).slice(this.ids.length);
    this.ids = [...this.ids.slice(0, want), ...come];
    if (want === 0) this.stop();
    this.put({ count: want, note: '' });
    this.show();
    for (const u of come) this.roam(u);
  }

  setRoam(on: boolean): void {
    if (on === this.state.roam) return;
    this.put({ roam: on });
    if (on) { this.roamAll(); return; }
    const world = this.world();
    for (const u of this.ids) {
      this.unlater(`${u} roam`);
      const one = world && this.personOf(u, world);
      if (world && one?.moving && this.task?.u !== u && !this.playing(u, world)) this.stand(u, one);
    }
  }

  /** 시킨다. 하던 것이 없는 사람 가운데 가장 가까운 사람이 한다. */
  order(act: OfficeDummyAct): void {
    const world = this.world();
    this.put({ note: '' });
    if (!world || this.ids.length === 0) return;
    const me = world.people[0], own = act === 'hand' || act === 'throw';
    const [one] = this.ids.flatMap((u) => (this.task?.u === u || this.playing(u, world) ? [] : this.personOf(u, world) ?? [])).sort((a, b) => apart(a, me) - apart(b, me));
    if (!one || (own && (this.task || world.mine.state !== 'none'))) { this.put({ note: OFFICE_DUMMY_NOTES.busy }); return; }
    if (act === 'say') this.stage?.sayOf(one.u, SAYS[this.said++ % SAYS.length]);
    else if (act === 'smoke') this.tell(one.u, { v: 1, k: 'k', t: OFFICE_DEED.smoke });
    else if (act === 'lighter') this.tell(one.u, { v: 1, k: 'r' });
    else if (act === 'fart') {
      const { x, z, dir, color } = officeFart(one, OFFICE_GAS_COLORS[LOOKS[numberOf(one.u)].gas]), deed = parseOfficeDeed({ v: 1, k: 'f', x, z, d: dir, h: color });
      if (deed) this.tell(one.u, deed);
    } else if (act === 'hi' && (this.task || apart(one, me) <= OFFICE_PLAY.farthest)) this.greet(one.u);
    else { this.task = { u: one.u, act, step: 'come', tries: 0 }; this.come(this.task); }
  }

  // ─── 나타나고 사라지기 ───

  /** 부른 사람들을 무대에 맞춘다: 아직 없는 사람은 적어 둔 자리나 내 곁에 세우고, 보낸 사람은 뺀다. */
  private show(): void {
    const { stage } = this, world = this.world();
    if (!stage || !world || (this.ids.length === 0 && !world.people.some((one) => one.dummy))) return;
    const taken: OfficePoint[] = [...world.people];
    for (const u of this.ids) {
      if (world.told(linkOf(u))) continue;
      const me = world.people[0], kept = this.spots.get(u), at = kept && !officeHits(world.grid, kept.x, kept.z) ? kept : this.besideMe(world, taken);
      this.spots.set(u, kept === at ? kept : { x: at.x, z: at.z, dir: officeFacingFrom(me.x - at.x, me.z - at.z) });
      taken.push(at);
    }
    stage.setDummies(this.ids.map(officeDummyPerson));
    // 이어져 있지 않은 동안에는 진짜 사람이 없다: 마지막 한 사람까지 보냈으면 끊긴 것과 같다.
    if (this.ids.length === 0 && !this.real) this.make({ t: 'status', on: false, pace: 'normal' });
    else this.make({ t: 'here', people: [...(this.real ?? []).map((one) => ({ ...one, at: world.told(one.s) ?? one.at })), ...this.links()] });
  }

  /** 이 사람들의 접속. 무대가 벌써 아는 사람은 마지막으로 들은 것을 그대로 준다 — 같은 소식이면 무대는 아무 일도 하지 않는다. */
  private links(): OfficeLivePerson[] {
    const world = this.world();
    return this.ids.map((u) => {
      const kept = this.spots.get(u) ?? { x: 0, z: 0, dir: 'D' as const };
      return { s: linkOf(u), u, at: world?.told(linkOf(u)) ?? { v: 1, x: two(kept.x), z: two(kept.z), k: 's', d: kept.dir }, j: 1 };
    });
  }

  /** 무대가 사람을 비우기 앞에: 지금 보이는 자리를 적어 둔다. 날아가거나 들려 있던 사람은 설 수 있는 가까운 자리다. */
  private keep(): void {
    const world = this.world();
    if (!world) return;
    for (const u of this.ids) {
      const one = this.personOf(u, world);
      if (!one) continue;
      const at = world.mine.who === u && world.mine.state === 'carry' ? this.besideMe(world, world.people) : world.poseOf(u) ?? one;
      const free = officeHits(world.grid, at.x, at.z) ? officeNearestFree(world.grid, at.x, at.z) ?? at : at;
      this.spots.set(u, { x: free.x, z: free.z, dir: one.dir });
    }
  }

  /** 내 곁 1.5 ~ 2.5칸의 빈칸 하나. 없으면 조금 더 넓게, 그래도 없으면 가장 가까운 설 수 있는 자리. */
  private besideMe(world: OfficeDummyWorld, taken: readonly OfficePoint[]): OfficePoint {
    const me = world.people[0];
    for (const [low, high] of [OFFICE_DUMMY.beside, [0.8, 4]] as const) {
      const spots = this.cells(world, me, low, high, taken).filter((at) => { const path = this.pathTo(world, me, at); return !!path && lengthOf(me, path) <= high * 2; });
      const seen = spots.filter((at) => officeTurnPoint(world.turn, at.x - me.x, at.z - me.z).z <= 0.6);
      if (spots.length > 0) return this.pick(seen.length > 0 ? seen : spots);
    }
    return officeNearestFree(world.grid, me.x, me.z) ?? { x: me.x, z: me.z };
  }

  // ─── 사는 모습 ───

  private roamAll(): void { for (const u of this.ids) this.roam(u); }
  /** 다음 걸음을 건다. 그때 놀이 중이거나 시킨 일을 하는 중이거나 내가 곁에 있으면 걷지 않고 그다음을 건다. */
  private roam(u: string): void {
    if (!this.state.roam) return;
    const [low, high] = OFFICE_DUMMY.roam;
    this.later(`${u} roam`, low + this.random() * (high - low), () => {
      const world = this.world(), one = world && this.personOf(u, world);
      if (world && one && this.task?.u !== u && world.mine.who !== u && !this.playing(u, world)) {
        if (this.meets(u)) this.look(u);
        else {
          const spots = this.cells(world, one, ...OFFICE_DUMMY.stroll, world.people);
          for (let i = 0; i < 6 && spots.length > 0; i++) {
            const to = this.pick(spots), path = this.pathTo(world, one, to);
            if (path && lengthOf(one, path) <= OFFICE_DUMMY.stroll[1] * 1.6) { this.walk(u, one, to, path, this.random() < OFFICE_DUMMY.run); break; }
          }
        }
      }
      this.roam(u);
    });
  }

  /** 내가 곁에 있거나 곁으로 걸어오는 중인지. */
  private meets(u: string): boolean {
    const world = this.world(), one = world && this.personOf(u, world);
    return !!world && !!one && (apart(one, world.people[0]) <= OFFICE_DUMMY.meet || (!!this.goal && apart(one, this.goal) <= OFFICE_DUMMY.meet));
  }

  /** 멈춰 서서 나를 본다. 놀이 중이면 그대로 둔다. */
  private look(u: string): void {
    const world = this.world(), one = world && this.personOf(u, world);
    if (!world || !one || this.playing(u, world)) return;
    const me = world.people[0], dir = apart(one, me) > 0.01 ? officeFacingFrom(me.x - one.x, me.z - one.z) : one.dir;
    if (one.moving || one.dir !== dir) this.stand(u, one, dir);
  }

  // ─── 받아 주기 ───

  private hear(u: string, deed: Extract<OfficeLiveDeed, { to: string }>): void {
    const mine = this.task?.u === u ? this.task : null;
    if (deed.k === 'y') {
      if (mine?.step !== 'ask') return;
      if (deed.ok) { mine.step = 'hold'; mine.tries = 0; this.later('task', OFFICE_DUMMY.ready, () => this.lead(mine)); } else this.refuse();
      return;
    }
    // 내가 먼저 무엇을 했거나, 놓았거나, 빠져나왔다: 시킨 일은 거기서 끝이다.
    if (mine) this.endTask();
    this.unlater(`${u} answer`);
    if (deed.k !== 'a') return;
    // 부른 쪽의 놀이가 아직 하자는 말을 적기 전이다: 답은 늘 조금 뒤에 한다.
    const { a } = deed;
    this.later(`${u} look`, a === 'five' ? OFFICE_PLAY.five * 1000 + 50 : 40, () => this.look(u));
    if (a === 'hi') this.later(`${u} answer`, OFFICE_DUMMY.hi, () => this.greet(u));
    else if (a !== 'five') this.later(`${u} answer`, OFFICE_DUMMY.answer, () => this.toMe(u, (to) => ({ v: 1, k: 'y', a, to, ok: 1 })));
  }

  private greet(u: string): void { this.look(u); this.toMe(u, (to) => ({ v: 1, k: 'a', a: 'hi', to })); }

  // ─── 시킨 일 ───

  /** 내 곁으로 온다. 내가 걸어가 버리면 몇 번 따라오고, 갈 길이 없거나 너무 멀어지면 곁으로 옮겨 놓는다. */
  private come(task: Task): void {
    const world = this.world(), one = world && this.personOf(task.u, world);
    if (this.task !== task) return;
    if (!world || !one || this.playing(task.u, world)) { this.endTask(); return; }
    const me = world.people[0];
    if (apart(one, me) <= OFFICE_DUMMY.close && officeSameRoom(world.grid, one, me)) { this.look(task.u); this.later('task', 250, () => this.ask(task)); return; }
    if (task.tries++ >= OFFICE_DUMMY.tries) { this.endTask(); this.put({ note: OFFICE_DUMMY_NOTES.lost }); return; }
    const spots = this.cells(world, me, 0.6, OFFICE_DUMMY.close - 0.1, world.people.filter((other) => other.u !== me.u && other.u !== task.u));
    const ways = spots.flatMap((to) => { const path = this.pathTo(world, one, to); return path ? [{ to, path, far: lengthOf(one, path) }] : []; }).sort((a, b) => a.far - b.far);
    let seconds = 0.2;
    if (ways.length > 0 && task.tries <= OFFICE_DUMMY.leap) seconds = this.walk(task.u, one, ways[0].to, ways[0].path, ways[0].far > 4);
    else { const at = spots[0] ?? this.besideMe(world, world.people); this.stand(task.u, { ...at, dir: officeFacingFrom(me.x - at.x, me.z - at.z) }); }
    this.later('task', seconds * 1000 + 120, () => this.come(task));
  }

  private ask(task: Task): void {
    if (this.task !== task) return;
    if (task.act === 'hi') { this.endTask(); this.greet(task.u); return; }
    task.step = 'ask';
    this.toMe(task.u, (to) => ({ v: 1, k: 'a', a: task.act === 'hand' ? 'hand' : 'lift', to }));
    // 답은 그 자리에서 온다(hear). 오지 않았으면 그사이 너무 멀어졌다.
    if (this.task === task && task.step === 'ask') this.refuse();
  }

  /** 거절됐다: 까닭을 패널에 적는다. */
  private refuse(): void {
    const me = this.world()?.people[0];
    this.endTask();
    this.put({ note: me && !me.plays ? OFFICE_DUMMY_NOTES.noPlay : me?.seated ? OFFICE_DUMMY_NOTES.seated : OFFICE_DUMMY_NOTES.refused });
  }

  /** 나를 들고(손을 잡고) 걷는다. 들었으면 한 번 걷고 던지고, 손을 잡았으면 두 번 걷고 놓는다. */
  private lead(task: Task): void {
    const world = this.world(), one = world && this.personOf(task.u, world);
    if (this.task !== task) return;
    if (!world || !one || world.mine.who !== task.u) { this.endTask(); return; }
    const toss = task.act === 'throw';
    if (task.tries++ >= (toss ? 1 : 2)) { if (toss) this.toss(task, world, one); else this.endTask(true); return; }
    const [low, high] = toss ? OFFICE_DUMMY.carry : OFFICE_DUMMY.lead, spots = this.cells(world, one, 1, high, world.people.slice(1));
    let best: { to: OfficePoint; path: OfficePoint[]; far: number } | null = null;
    for (let i = 0; i < 16 && spots.length > 0 && (best?.far ?? 0) < low; i++) {
      const to = this.pick(spots), path = this.pathTo(world, one, to), far = path ? lengthOf(one, path) : 0;
      if (path && far <= high && far > (best?.far ?? 0)) best = { to, path, far };
    }
    const seconds = best ? this.walk(task.u, one, best.to, best.path, false) : 0.6;
    this.later('task', seconds * 1000 + 150, () => this.lead(task));
  }

  /** 벽과 가구에서 가장 먼 쪽으로 나를 던진다. 둘레에는 다른 시험용 인물만 싣는다(진짜 사람의 화면에는 이 던지기가 없다). */
  private toss(task: Task, world: OfficeDummyWorld, one: OfficePlayPerson): void {
    let way: [number, number] = [0, 1], room = -1;
    for (let turn = Math.floor(this.random() * 16), n = 0; n < 16; n++, turn++) {
      const x = Math.cos(turn * Math.PI / 8), z = Math.sin(turn * Math.PI / 8);
      let far = 0;
      while (far < 9 && !officeHits(world.grid, one.x + x * (far + 0.25), one.z + z * (far + 0.25))) far += 0.25;
      if (far > room) { room = far; way = officeDeedDirection([x, z]) ?? way; }
    }
    const near = world.people.filter((other) => other.dummy && other.u !== task.u).map((other) => ({ u: other.u, at: world.poseOf(other.u) ?? other }))
      .filter(({ at }) => apart(at, one) <= OFFICE_PLAY.near).map(({ u, at }): OfficeThrowNear => [u, at.x, at.z, 0]);
    this.stand(task.u, one, officeFacingFrom(way[0], way[1]));
    this.endTask();
    this.toMe(task.u, (to) => parseOfficeDeed({ v: 1, k: 't', to, x: one.x, z: one.z, i: way, near }));
  }

  /** 시킨 일을 끝낸다. letGo 면 들고 있거나 잡고 있던 나를 놓는다. */
  private endTask(letGo = false): void {
    const { task } = this;
    this.task = null;
    this.unlater('task');
    if (task?.step === 'hold' && letGo) this.toMe(task.u, (to) => ({ v: 1, k: 'l', to }));
  }

  // ─── 무대에 넣기 ───

  private world(): OfficeDummyWorld | null { return this.stage?.dummyWorld() ?? null; }
  private personOf(u: string, world: OfficeDummyWorld): OfficePlayPerson | null { return world.people.find((one) => one.u === u) ?? null; }
  /** 무대의 놀이가 이 사람의 자리를 쥐고 있다(들려 있다 · 나를 들었다 · 날아간다 · 누워 있다 · 하이파이브). 하자고 물어만 둔 것은 아니다. */
  private playing(u: string, world: OfficeDummyWorld): boolean { return world.poseOf(u) !== null || (world.mine.who === u && world.mine.state !== 'ask'); }

  private make(event: OfficeLiveEvent): void {
    const was = this.making;
    this.making = true;
    try { this.stage?.applyLive(event); } finally { this.making = was; }
  }
  private tell(u: string, deed: OfficeLiveDeed): void { this.make({ t: 'deed', u, deed }); }
  private toMe(u: string, of: (me: string) => OfficeLiveDeed | null): void {
    const me = this.world()?.people[0].u, deed = me ? of(me) : null;
    if (deed && this.ids.includes(u)) this.tell(u, deed);
  }
  private stand(u: string, at: Stand, dir: OfficeFacing = at.dir): void { this.make({ t: 'move', s: linkOf(u), move: { v: 1, x: two(at.x), z: two(at.z), k: 's', d: dir } }); }
  /** 그 길로 걷게 하고 걸리는 시간(초)을 준다. 무대도 같은 함수로 같은 길을 찾는다. */
  private walk(u: string, from: OfficePoint, to: OfficePoint, path: readonly OfficePoint[], run: boolean): number {
    this.make({ t: 'move', s: linkOf(u), move: { v: 1, x: two(from.x), z: two(from.z), k: 'p', t: [two(to.x), two(to.z)], ...(run ? { r: 1 as const } : {}) } });
    return lengthOf(from, path) / (run ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED);
  }

  /** 같은 방에서 from 에서 low ~ high 칸 떨어진 설 수 있는 칸들. 다른 사람과 겹치는 칸은 뺀다. */
  private cells({ grid }: OfficeDummyWorld, from: OfficePoint, low: number, high: number, taken: readonly OfficePoint[]): OfficePoint[] {
    const spots: OfficePoint[] = [], wide = Math.ceil(high);
    for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) {
      const cx = Math.floor(from.x) + dx, cz = Math.floor(from.z) + dz, at = { x: cx + 0.5, z: cz + 0.5 }, far = apart(at, from);
      if (far < low || far > high || !officeCellWalkable(grid, cx, cz) || !officeSameRoom(grid, from, at)) continue;
      if (!taken.some((one) => one !== from && apart(one, at) < 0.9)) spots.push(at);
    }
    return spots;
  }
  private pathTo({ grid }: OfficeDummyWorld, from: OfficePoint, to: OfficePoint): OfficePoint[] | null { return findOfficePath(grid, from.x, from.z, Math.floor(to.x), Math.floor(to.z)); }
  /** 하나를 골라 목록에서 뺀다. */
  private pick(spots: OfficePoint[]): OfficePoint { return spots.splice(Math.min(spots.length - 1, Math.floor(this.random() * spots.length)), 1)[0]; }

  // ─── 한 번짜리 타이머 ───

  private later(key: string, ms: number, run: () => void): void {
    this.unlater(key);
    if (!this.visible || !this.stage || this.ids.length === 0) return;
    this.waiting.set(key, this.timers.set(() => { this.waiting.delete(key); run(); }, ms));
  }
  private unlater(key: string): void {
    if (!this.waiting.has(key)) return;
    this.timers.clear(this.waiting.get(key));
    this.waiting.delete(key);
  }
  private stop(): void {
    this.endTask(true);
    for (const key of [...this.waiting.keys()]) this.unlater(key);
  }
}
