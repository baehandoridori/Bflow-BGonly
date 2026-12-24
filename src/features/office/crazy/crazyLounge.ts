/**
 * 방의 무대: 고른 맵의 진짜 판 위에 사람들이 저마다 자기 시작 자리에 서 있다(설계 §7.2). 규칙은 돌리지 않는다 — 판 하나를 만들어 두고 때만 흘리며,
 * 사람의 자리와 몸짓을 여기서 정해 CrazyBoard 로 그린다. 누가 어느 자리인지는 crazyRoom.ts 가 정하고, 이름표와 누르기는 ui/CrazyRoom.tsx 가 한다.
 */
import type { OfficeArt } from '../domain/officeSprite.ts';
import type { CrazyStyle } from './crazyStyles.ts';
import { eachBeat, headSpot, lookToward, loungeJet, settle, underPointer } from './crazyStage.ts';
import { JET, readCrazyWear } from './crazyWear.ts';
import { CrazyBoard, boardLayout } from './render/CrazyBoard.ts';
import type { CrazyStride } from './render/CrazyBoard.ts';
import type { CrazyAngle } from './render/crazyArt.ts';
import { styleHue } from './render/gasHues.ts';
import { NapGas } from './render/gasNap.ts';
import { createCrazyMatch } from './rules/create.ts';
import { CRAZY_MAPS, CRAZY_SIDES } from './rules/maps.ts';
import { CRAZY_TUNE } from './rules/tune.ts';
import { CRAZY_TPS } from './rules/types.ts';
import type { CrazyBoss, CrazyDir, CrazyEvent, CrazyMapId, CrazyMatch, CrazyMode } from './rules/types.ts';

export interface CrazyGuest {
  /** 생김새의 번호. 방 안에서 겹치지 않아 그 사람을 알아보는 데 쓴다. */
  look: number;
  at: number;
  name: string;
  art: OfficeArt;
  style: CrazyStyle;
  ready: boolean;
  /** 빈자리에 비쳐 보이기만 하는 사람(아직 부르지 않았다). */
  ghost: boolean;
  /** 나. 바닥을 누르면 내 방귀가 샌다. */
  mine?: boolean;
}

/** 한 번 폴짝: 어디에서 언제부터 얼마 동안, 얼마나 높이. far 는 자리를 옮기는 것이라 입은 샤샤샥이 남는지다. */
interface Hop { x: number; z: number; lift: number; from: number; span: number; high: number; far?: boolean }
interface Actor extends CrazyGuest { x: number; z: number; lift: number; face: CrazyDir; want: CrazyDir; since: number; walked: number; hop: Hop | null; landed: boolean; /** 준비하며 풍선을 든 틱. 들지 않았으면 null. */ ball: number | null }

/** 마우스가 이만큼 가만히 있으면 다시 앞을 본다(ms). */
const BORED = 5000;
/** 집어 든 사람이 뜬 높이(도트). */
const HELD = 13;
/** 뿜은 방귀 줄기와 그 조각이 다 사라질 때까지(ms). 그동안은 부지런히 그린다. */
const BLAST = 2200;
/** 아무 일도 없으면 이 간격으로만 다시 그린다(ms). 입은 것이 있으면 그것이 매끄럽게 움직이도록 조금 더 자주. */
const IDLE = 50, IDLE_DRESSED = 30;
/** 이보다 느리면(칸/ms) 서 있는 것으로 친다. 집어 든 사람은 손에 다가갈수록 느려질 뿐 아주 멈추지는 않는다. */
const CREEP = 0.0006;
/** 재우기를 고르면 거대 명훈카와가 하늘에서 떨어지는 틱. */
const PLUNGE = 40;

export class CrazyLounge {
  reduce = false;
  /** 사람이 있는 화면의 자리(css 점, 놀이판의 왼쪽 위에서). up 은 머리 위로 든 풍선만큼 이름표가 더 올라갈 높이다. 움직일 때마다 부른다. */
  onMove: (look: number, x: number, foot: number, up: number) => void = () => undefined;
  /** 준비하며 뀌었다: 그 사람의 소리로. */
  onToot: (toot: number) => void = () => undefined;
  /** 소리로 낼 일. */
  onEvents: (match: CrazyMatch, events: readonly CrazyEvent[]) => void = () => undefined;
  private readonly board: CrazyBoard;
  private actors: Actor[] = [];
  private map: CrazyMapId;
  private angle: CrazyAngle = 'a';
  private match: ReturnType<typeof createCrazyMatch>;
  private width = 1;
  private pointer: { x: number; z: number; at: number } | null = null;
  private held: { look: number; x: number; z: number } | null = null;
  /** 다음 장에 방귀 줄기를 뿜을 사람. 옷을 갈아입으며 뀌면 새로 입은 것이 방에 닿은 뒤에 뿜어야 그 무늬가 나온다. */
  private readonly due = new Set<number>();
  /** 맵이 바뀐 때, 무언가 움직여 부지런히 그려야 하는 때까지, 마지막으로 그린 때. */
  private changed = 0;
  private busy = 0;
  private dressy = false;
  private painted = 0;
  private last = performance.now();
  private handle = 0;
  private told = '';

  constructor(canvas: HTMLCanvasElement, map: CrazyMapId) {
    this.map = map;
    this.board = new CrazyBoard(canvas, [], CRAZY_MAPS[map], new NapGas());
    this.board.tags = false;
    this.match = this.stage('solo');
    this.changed = this.last;
    this.handle = requestAnimationFrame(this.frame);
  }

  dispose(): void { cancelAnimationFrame(this.handle); this.board.dispose(); }

  private stage(mode: CrazyMode): CrazyLounge['match'] {
    const match = createCrazyMatch({ seed: 1, mode, map: this.map, tune: CRAZY_TUNE, players: this.actors.map(({ at }) => ({ team: CRAZY_SIDES[at], kit: 'none', spot: at })) });
    match.tick = this.match?.tick ?? 60;
    match.nextId = Math.max(match.nextId, this.match?.nextId ?? 1); // 줄기의 번호가 되풀이되면 이미 터진 것으로 안다
    return match;
  }

  /** 방의 사람들과 맵. 달라진 만큼만 움직인다: 자리가 바뀌면 폴짝 건너가고, 준비하면 풍선을 번쩍 들고, 새로 온 사람은 떨어져 내려오고, 나간 사람은 날아간다. */
  show(guests: readonly CrazyGuest[], map: CrazyMapId, mode: CrazyMode, angle: CrazyAngle): void {
    const now = performance.now(), moved = map !== this.map, first = this.actors.length === 0, { actors: before, match: { tick: at } } = this;
    /** 저마다 앞에서는 몇 번째였는지. 새로 온 사람은 -1 이다. */
    const was = guests.map(({ look }) => before.findIndex((one) => one.look === look));
    this.wake(); this.told = '';
    if (moved) { this.map = map; this.changed = now; this.board.setSize(CRAZY_MAPS[map]); }
    if (angle !== this.angle) { this.angle = angle; this.board.setAngle(angle); }
    for (const { look, art, x, z, ghost, style } of before) if (!ghost && !guests.some((one) => one.look === look)) this.board.eject(this.match.tick, art, x, z, styleHue(style));
    this.actors = guests.map((guest, i): Actor => {
      const [x, z] = CRAZY_MAPS[map].spawns[guest.at], old = before[was[i]], ball = guest.ready ? old?.ball ?? at : null;
      if (!old || (old.ghost && !guest.ghost)) {
        const drop: Hop = { x, z, lift: 90, from: now + (first ? i * 90 : 0), span: 300, high: 0 };
        return { ...guest, x, z, lift: guest.ghost ? 0 : 90, face: 2, want: 2, since: 0, walked: 0, hop: guest.ghost ? null : drop, landed: guest.ghost, ball };
      }
      const next: Actor = { ...old, ...guest, ball };
      if (this.held?.look === guest.look) return next;
      if (old.at !== guest.at || moved) next.hop = { x: old.x, z: old.z, lift: old.lift, from: now + (moved ? i * 25 : 0), span: 340, high: 26, far: true };
      else if (guest.ready && !old.ready) { next.hop = { x: old.x, z: old.z, lift: 0, from: now, span: 280, high: 15 }; this.board.poof(this.match.tick, x, z, styleHue(guest.style)); this.onToot(guest.style.toot); this.due.add(guest.look); }
      return next;
    });
    this.board.setPeople(this.actors, was);
    this.dressy = !this.reduce && this.actors.some(({ style }) => readCrazyWear(style.wear).some((set) => set > 0));
    const { boss: old, jets } = this.match;
    this.match = this.stage(mode);
    if (!moved) this.match.jets = jets.flatMap((jet) => { const owner = was.indexOf(jet.owner); return owner < 0 ? [] : [{ ...jet, owner }]; });
    const { boss, tick } = this.match;
    if (boss && old) Object.assign(boss, { act: old.act, from: old.from, until: old.until });
    else if (boss && !first && !this.reduce) Object.assign(boss, { act: 'leap', from: tick - PLUNGE, until: tick + PLUNGE });
  }

  resize(width: number): void { this.width = width; this.board.resize(width, window.devicePixelRatio); this.told = ''; this.wake(); }

  /** 화면의 자리(놀이판 그림의 몫)가 어느 칸인지. */
  cellAt(px: number, py: number): { x: number; z: number } { return underPointer(boardLayout(this.angle, CRAZY_MAPS[this.map]), px, py); }

  /** 마우스가 있는 곳. 사람들이 그쪽을 바라본다. */
  look(at: { x: number; z: number } | null): void { this.pointer = at && { ...at, at: performance.now() }; this.wake(); }

  /** 바닥이나 거대 명훈카와를 눌렀다. */
  poke(x: number, z: number): void {
    const { match, match: { boss } } = this;
    if (boss?.act === 'sit' && Math.abs(x - boss.x) <= 1.5 && Math.abs(z - boss.z) <= 1.5) { this.board.tickle(match); this.onEvents(match, [{ t: 'lull', seat: 0, n: 0 }]); }
    else { const seat = this.actors.findIndex(({ mine }) => mine); this.board.poof(match.tick, x, z, styleHue(this.actors[seat]?.style)); this.blast(seat, x, z); }
    this.wake();
  }

  /** 방귀 줄기를 입은 사람이면 그 자리에 뿜는다. */
  private blast(seat: number, x: number, z: number): void {
    const { match } = this, wear = readCrazyWear(this.actors[seat]?.style.wear), jet = wear[JET] > 0 && !this.reduce ? loungeJet(match, seat, x, z) : null;
    if (jet) { match.jets.push(jet); this.busy = Math.max(this.busy, performance.now() + BLAST); }
  }

  /** 그 사람이 시원하게 한 번 뀐다(방귀 색 · 소리 · 치장을 골랐을 때). */
  toot(look: number): void {
    const seat = this.actors.findIndex((one) => one.look === look), actor = this.actors[seat];
    if (!actor || this.held?.look === look) return;
    this.board.gush(this.match.tick, seat, actor.x, actor.z, actor.face);
    actor.hop ??= { x: actor.x, z: actor.z, lift: 0, from: performance.now(), span: 240, high: 9 };
    this.due.add(look);
    this.wake();
  }

  /** 거대 명훈카와가 떨어지면 쿵 하고 울리고, 가까운 사람부터 들썩인다. */
  private thump(boss: CrazyBoss, now: number): void {
    const { match, match: { tick } } = this, slam: CrazyEvent[] = [{ t: 'slam', x: boss.x, z: boss.z }];
    Object.assign(boss, { act: 'sit', from: tick, slam: { x: boss.x, z: boss.z, from: tick, until: tick + 30 } });
    this.board.afterStep(match, slam); this.onEvents(match, slam);
    for (const actor of this.actors) if (!actor.hop && !actor.ghost) actor.hop = { x: actor.x, z: actor.z, lift: 0, from: now + 24 * Math.hypot(actor.x - boss.x, actor.z - boss.z), span: 280, high: 16 };
  }

  grab(look: number, x: number, z: number): void { this.held = { look, x, z }; this.wake(); }
  drag(x: number, z: number): void { if (this.held) Object.assign(this.held, { x, z }); this.wake(); }
  /** 손을 놓는다. 자리가 그대로면 제자리로 돌아간다. */
  drop(): void {
    const actor = this.actors.find(({ look }) => look === this.held?.look);
    this.held = null;
    if (actor) actor.hop = { x: actor.x, z: actor.z, lift: actor.lift, from: performance.now(), span: 300, high: 12, far: true };
    this.wake();
  }

  private wake(): void { this.busy = Math.max(this.busy, performance.now() + 900); }

  private move(actor: Actor, now: number, dt: number): void {
    const [x, z] = CRAZY_MAPS[this.map].spawns[actor.at], { held, pointer } = this, { hop } = actor;
    if (held?.look === actor.look) {
      const near = 1 - Math.exp(-0.018 * dt), dx = held.x - actor.x;
      actor.x += dx * near; actor.z += (held.z + 0.9 - actor.z) * near; actor.lift += (HELD - actor.lift) * near;
      actor.walked += dt * 0.006; actor.face = Math.abs(dx) > 0.25 ? (dx > 0 ? 4 : 3) : 2;
      return;
    }
    if (hop && !this.reduce) {
      const t = Math.max(0, (now - hop.from) / hop.span), ease = t * t * (3 - 2 * t);
      if (t < 1) {
        // 떨어져 내려올 때는 점점 빨라지고, 건너뛸 때는 둥글게 난다.
        actor.x = hop.x + (x - hop.x) * ease; actor.z = hop.z + (z - hop.z) * ease; actor.lift = hop.lift * (1 - t * t) + Math.sin(t * Math.PI) * hop.high;
        this.wake();
        return;
      }
      if (!actor.ghost) this.board.poof(this.match.tick, x, z, null);
    }
    Object.assign(actor, { x, z, lift: 0, hop: null, landed: true });
    const want = !pointer || actor.ghost || now - pointer.at > BORED ? 2 : lookToward(pointer.x - x, pointer.z - (z - 0.6));
    if (want !== actor.want) { actor.want = want; actor.since = now; }
    // 가까운 사람부터 돌아본다.
    if (actor.face !== want && now - actor.since > (pointer ? 40 + 16 * Math.hypot(pointer.x - x, pointer.z - z) : 90)) actor.face = want;
  }

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    const dt = Math.min(100, Math.max(0, now - this.last)), { board, match, actors } = this, before = match.tick, spots = actors.map((actor) => ({ ...actor }));
    this.last = now; match.tick += (dt * CRAZY_TPS) / 1000;
    const { boss, tick } = match;
    if (boss?.act === 'leap') { this.wake(); if (tick >= boss.until) this.thump(boss, now); }
    if (boss?.slam && tick >= boss.slam.until) boss.slam = null;
    match.jets = match.jets.filter(({ until }) => tick < until);
    for (const actor of actors) this.move(actor, now, dt);
    actors.forEach(({ look, x, z, face, walked }, i) => Object.assign(match.players[i], { x, z, face, walked, moving: this.held?.look === look }));
    for (const look of this.due) { const seat = actors.findIndex((one) => one.look === look); if (seat >= 0) this.blast(seat, ...CRAZY_MAPS[this.map].spawns[actors[seat].at]); }
    this.due.clear();
    eachBeat(before, tick, (beat, k) => board.beat(match, beat, actors.map((actor, i) => this.stride(spots[i], actor, k, dt))));
    const landing = !this.reduce && now - this.changed < 900;
    this.tell();
    if (now > this.busy && !landing && now - this.painted < (this.dressy ? IDLE_DRESSED : IDLE)) return;
    this.painted = now;
    board.poses = actors.map(({ look, lift, ghost, hop, ball }) => ({ lift, alpha: ghost ? 0.4 : hop && now < hop.from && hop.lift === 90 ? 0 : 1, held: this.held?.look === look || lift > 30, ball }));
    board.fall = landing ? (x, z) => settle(match, now - this.changed, x, z) : null;
    board.paint(match, 1, this.reduce);
  };

  /** 앞 장(from)에서 이번 장(to)까지의 k 만큼 온 자리. 자리를 옮기거나 손에 들려 가는 동안에만 움직이는 것으로 친다. 움직임을 줄였거나 비쳐 보이기만 하면 null. */
  private stride(from: Actor, to: Actor, k: number, dt: number): CrazyStride | null {
    if (to.ghost || this.reduce) return null;
    const dx = to.x - from.x, dz = to.z - from.z, going = this.held?.look === to.look || from.hop?.far === true;
    return { x: from.x + dx * k, z: from.z + dz * k, lift: from.lift + (to.lift - from.lift) * k, moving: going && Math.hypot(dx, dz) > dt * CREEP };
  }

  /** 이름표가 따라다닐 자리. 달라졌을 때만 알린다. */
  private tell(): void {
    const layout = boardLayout(this.angle, CRAZY_MAPS[this.map]), k = this.width / layout.w;
    const spots = this.actors.map(({ look, x, z, lift, ball }, i) => {
      const { left, foot } = headSpot(layout, x, z), feet = foot * layout.h - lift, crown = this.board.crown(i), grown = ball === null ? 0 : this.reduce ? 1 : Math.min(1, (this.match.tick - ball) / 8);
      return [look, Math.round(left * this.width), Math.round((feet - crown) * k), Math.round(grown * (this.board.raised(i, feet).high + 1 - 47 - crown) * k)] as const;
    }), text = spots.join();
    if (text === this.told) return;
    this.told = text;
    for (const spot of spots) this.onMove(...spot);
  }
}
