/**
 * 사람끼리 하는 일의 상태 — 누가 누구를 들었고, 누가 날아가고 누워 있는지, 그래서 지금 어떤 모습인지. three 도 DOM 도 통로도 모른다:
 * 나가고 들어오는 것은 OfficeLiveDeed 하나, 무대의 지금은 OfficePlayWorld 로 묻는다(모양과 규격은 officePlayTypes.ts).
 *
 * - **각자 자기 캐릭터는 자기 PC 가 정한다.** 들기 · 손잡기는 들리는 사람의 PC 가 '됐다'(y)고 알린 때부터이고, 모두가 그것을 보고 이어 그린다.
 *   y 의 보낸 사람이 곧 들린 사람이라 남이 대신 말할 수 없다.
 * - 던지기는 알림 한 번이다. 그것을 받은 PC 마다 같은 계산(officeThrow.ts)을 처음부터 끝까지 해 두고 시간만 흘려 읽는다.
 * - 걷기 계산(무대의 나 · domain/officeRemote.ts 의 남)은 그대로 있고, 놀이가 끝나는 때에 place 로 그 자리에 세운다.
 * 누가 사라지거나 앉으면 알림 없이도 모두의 화면에서 저절로 끝난다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { OFFICE_DEED, officeDeedDirection, parseOfficeDeed } from '../../../shared/officeDeed.ts';
import type { OfficeDeedAsk, OfficeLiveDeed, OfficeThrowNear } from '../../../shared/officeDeed.ts';
import { officeHits, officeNearestFree, officeSameRoom, officeSegmentHits } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { officeFacingFrom } from './officeMove.ts';
import type { OfficeMyPlay, OfficePlayApi, OfficePlayOptions, OfficePlayPerson, OfficePlayRole, OfficePose } from './officePlayTypes.ts';
import { OFFICE_THROW, officeThrow, officeThrowAt } from './officeThrow.ts';
import type { OfficeThrowResult, OfficeThrowTrack } from './officeThrow.ts';

export const OFFICE_PLAY = {
  /** F 로 닿는 거리(칸). 메뉴를 고르는 사이에 · 소식이 오는 사이에 벌어져도 되는 거리. */
  reach: 1.25, menuReach: 2, farthest: 3,
  /** 답을 기다리는 시간, 던지고 쉬는 시간(초). */
  wait: 2.5, rest: 3,
  /** 던질 때 싣는 사람들의 거리(칸). */
  near: 14,
  /** 들린 높이, 누운 높이(칸), 누워 있는 시간(초). */
  carry: 1.3, lie: -0.25, down: 1,
  /** 손잡은 사람: 뒤 · 옆으로 떨어진 거리, 따라붙는 빠르기(초당 몫), 벌어져도 되는 거리, 이보다 멀면 바로 옮긴다(칸). */
  behind: 0.78, beside: 0.72, follow: 10, slack: 0.4, leap: 2.5,
  /**
   * 앞서 하던 일의 소식이 늦게 온 것으로 치는 시간(초)과 거리(칸). lateHit 은 맞기 바로 전에 걷던 소식이다: 움직임은 모았다 나가고(OFFICE_LIVE.gather)
   * 하루 몫이 얼마 안 남으면 0.5초에 한 번만 나가므로(slowGap) 그만큼 더 늦을 수 있다.
   */
  late: 0.3, lateNear: 0.75, lateHit: 0.6,
  /** 자리와 자세가 바뀔 때 이어 주는 시간, 하이파이브의 시간(초)과 높이(칸), 휘청이 가라앉는 빠르기(초당). */
  settle: 0.15, five: 0.45, hop: 0.3, calm: 1.3,
} as const;

/** 머리 위의 말. */
const SAYS = { hi: '안녕하세요!', five: '짝!', hand: '어디 가요?', lift: '어어?', bye: '다음에 또 봐요', thrown: '으아아', thud: '쿵', hit: '으악', shake: '앗', up: '어지러워요', flush: '꼬르륵…' } as const;
const FLAT = Math.PI / 2;
const TOWARD: Readonly<Record<OfficeFacing, readonly [number, number]>> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

type People = ReadonlyMap<string, OfficePlayPerson>;
interface Spot { x: number; z: number }
type Stand = Spot & { dir: OfficeFacing };

/** 이어진 두 사람. at 은 들린(이끌려 가는) 사람의 자리, last 는 든 사람이 마지막으로 서 있던 자리다. */
interface Tie {
  a: 'hand' | 'lift'; holder: string; held: string; age: number;
  at: Stand & { moving: boolean; walkT: number }; last: Stand; slip: Spot; settled: boolean;
}
/** by 는 던진 사람과 그때 서 있던 자리. */
interface Flight { by: Stand & { u: string }; age: number; air: number; result: OfficeThrowResult; until: number; started: number; heard: number }
/** 넘어지는(날아가는) 사람. slip 은 화면에 있던 자리와 궤적의 첫 자리의 차이, told 는 그사이 온 그 사람의 소식. */
interface Fall { flight: Flight; track: OfficeThrowTrack; dir: OfficeFacing; slip: Spot; told: Stand | null }

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const between = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
/** 곁의 그 자리에 설 수 있는지: 벽 · 가구에 닿지 않고, 그 사이에 벽이 없다. */
const opens = (grid: OfficeGrid, from: Spot, to: Spot): boolean => {
  const half = between(from, to);
  return !officeHits(grid, to.x, to.z) && !officeHits(grid, half.x, half.z);
};
const same = (a: OfficePose | undefined, b: OfficePose): boolean => !!a && a.x === b.x && a.z === b.z && a.dir === b.dir && a.moving === b.moving
  && a.walkT === b.walkT && a.lift === b.lift && a.roll === b.roll;

type PlayOptions = OfficePlayOptions & { onActivity?: (key: 'throw' | 'thrown' | 'out' | 'sunk' | 'plumb') => void };

export class OfficePlay implements OfficePlayApi {
  private readonly options: PlayOptions;
  private pending: { a: 'hand' | 'lift'; to: string; left: number } | null = null;
  /** 기다리다 만 사람: 그 사람의 승낙이 이제야 오면 바로 놓아 준다. */
  private gaveUp: string | null = null;
  private resting = 0;
  /** 들린(이끌려 가는) 사람마다 하나. */
  private readonly ties = new Map<string, Tie>();
  private flights: Flight[] = [];
  private readonly falls = new Map<string, Fall>();
  /**
   * 둘 가운데 아직 보이지 않는 사람이 있어 미뤄 둔 '들렸다 · 손을 잡혔다'(보낸 사람마다 하나). 내가 막 들어온 때에는 들린 사람의 알림(greet)이
   * 든 사람의 모습보다 먼저 올 수 있다. 둘이 다 보이면 그때 듣는다.
   */
  private readonly early = new Map<string, Extract<OfficeLiveDeed, { k: 'y' }>>();
  private fives: Array<{ a: string; b: string; age: number }> = [];
  /** 휘청하는 사람과 남은 세기(1 → 0). */
  private readonly shakes = new Map<string, number>();
  private reduce = false;
  private poses = new Map<string, OfficePose>();
  private drawn = new Map<string, OfficePose>();

  constructor(options: PlayOptions) { this.options = options; }

  // ─── 들어오는 것 ───

  hear(from: string, deed: OfficeLiveDeed): void {
    // 방구 · 담배 · 창문 · 책상 위 물건은 무대가 따로 듣는다.
    if (deed.k !== 'a' && deed.k !== 'y' && deed.k !== 'l' && deed.k !== 't') return;
    const people = this.people(), me = this.options.world.me();
    if (from === me || deed.to === from) return;
    this.early.delete(from);
    if (deed.k !== 'a' && this.early.get(deed.to)?.to === from) this.early.delete(deed.to);
    if (!people.has(from) || !people.has(deed.to)) { if (deed.k === 'y' && deed.ok) this.early.set(from, deed); return; }
    if (deed.k === 'a') this.asked(from, deed.a, deed.to, people);
    else if (deed.k === 'y') this.answered(from, deed, people);
    else if (deed.k === 'l') {
      const tie = this.tieOf(from), fall = this.falls.get(from);
      if (tie && (tie.holder === deed.to || tie.held === deed.to)) this.part(tie, people, from === tie.holder);
      // 던지는 소식과 빠져나온 소식이 엇갈렸다: 들렸던 사람의 PC 에서는 던져진 적이 없다.
      else if (!tie && fall?.track.thrown && fall.flight.by.u === deed.to) this.unthrow(fall.flight, people);
    } else {
      const tie = this.ties.get(deed.to), by = people.get(from)!;
      if (tie?.a !== 'lift' || tie.holder !== from) return;
      if (apart(by, deed) > OFFICE_PLAY.farthest) this.part(tie, people);
      else this.launch(from, deed, people);
    }
    this.refresh();
  }

  private asked(from: string, a: OfficeDeedAsk, to: string, people: People): void {
    const { world, send, say, note } = this.options, me = world.me(), by = people.get(from)!, one = people.get(to)!;
    if (a === 'hi') {
      say(from, SAYS.hi);
      this.options.did?.(from, 'hi');
      if (to === me) note({ kind: 'hi', u: from });
      return;
    }
    if (a === 'five') {
      if (by.seated || one.seated || !by.plays || !one.plays || this.playing(from) || this.playing(to)) return;
      this.five(from, to);
      if (to === me && !one.moving) this.face(one, by);
      return;
    }
    if (to !== me) return;
    const tie = this.ties.get(me), again = tie?.holder === from && tie.a === a;   // 답이 가지 못해 다시 물었다
    // 내가 PC 두 대로 보고 있으면 남에게는 한쪽의 나만 보인다. 멀리 있는 쪽은 답하지 않는다 — 곁에 있는 쪽이 답한다.
    if (!again && apart(by, one) > OFFICE_PLAY.farthest) return;
    const ok = again || (one.plays && by.plays && !one.seated && !by.seated && world.free() && !this.pending && !this.playing(me) && !this.playing(from)
      && this.reaches(by, one, OFFICE_PLAY.farthest));
    send({ v: 1, k: 'y', a, to: from, ok: ok ? 1 : 0 });
    if (ok && !again) this.tie(a, from, me, people);
  }

  private answered(from: string, { a, to, ok }: Extract<OfficeLiveDeed, { k: 'y' }>, people: People): void {
    const { world, send, note } = this.options, known = this.ties.get(from);
    if (known?.holder === to && known.a === a) return;   // 새로 온 사람에게 한 번 더 알린 것
    if (to === world.me()) {
      const asked = this.pending?.to === from && this.pending.a === a;
      if (asked) this.pending = null;
      if (!ok) { if (asked) note({ kind: 'no', u: from }); return; }
      if (!asked && this.gaveUp !== from) return;   // 이 PC 가 청한 적이 없다: 내 다른 PC 의 일이니 끼어들지 않는다
      // 기다리다 만 뒤에 온 답이거나 그사이 다른 놀이를 시작했다: 바로 놓는다.
      if (!asked || this.playing(to)) { this.gaveUp = null; send({ v: 1, k: 'l', to: from }); return; }
    }
    if (ok && people.get(from)!.plays && people.get(to)!.plays) this.tie(a, to, from, people);
  }

  /** 미뤄 둔 것 가운데 이제 둘이 다 보이는 것을 듣는다. */
  private catchUp(): void {
    const people = this.people();
    for (const [from, deed] of [...this.early]) if (people.has(from) && people.has(deed.to)) this.hear(from, deed);
  }

  moved(u: string, spot: Stand, going: boolean): void {
    if (going) this.early.delete(u);
    const tie = this.ties.get(u), fall = this.falls.get(u);
    if (tie && going && tie.age > OFFICE_PLAY.late) this.ties.delete(u);   // 벌써 빠져나와 걷고 있다(들리기 바로 앞의 소식은 아니다)
    if (fall) {
      // 맞기 전에 하던 일의 소식이 이제야 온 것: 아직 구르는 중이고, 말한 자리가 맞은 자리 곁이다. 막 맞은 사람이 걷는다는 소식은 맞은 자리에서
      // farthest 안이면 다 그렇다 — 그보다 멀리 비켜 간 사람만 안 넘어지고 제 자리를 알린다(knocked).
      const { track, flight } = fall, far = apart(spot, { x: track.path[0], z: track.path[1] });
      const stale = (flight.age < track.to && far < OFFICE_PLAY.lateNear) || (going && !track.thrown && flight.age - track.from < OFFICE_PLAY.lateHit && far <= OFFICE_PLAY.farthest);
      if (!stale && going) this.falls.delete(u);   // 그 사람의 PC 에서는 벌써 일어나 걷는다
      else if (!stale) fall.told = { x: spot.x, z: spot.z, dir: spot.dir };
    }
    if (tie || fall) this.refresh();
  }

  // ─── 내가 하는 것 ───

  target(skip?: (u: string) => boolean): string | null {
    const people = this.people(), me = people.get(this.options.world.me());
    if (!me || me.seated || this.mine().state !== 'none') return null;
    let best: string | null = null, nearest: number = OFFICE_PLAY.reach;
    for (const one of people.values()) {
      const far = apart(one, me);
      if (one.u === me.u || far > nearest || (far === nearest && best !== null && best < one.u) || this.playing(one.u) || !this.reaches(me, one, OFFICE_PLAY.reach) || skip?.(one.u)) continue;
      best = one.u; nearest = far;
    }
    return best;
  }

  acts(u: string): readonly OfficeDeedAsk[] {
    const people = this.people(), me = people.get(this.options.world.me()), one = people.get(u);
    if (!me || !one || one.u === me.u || me.seated || this.mine().state !== 'none') return [];
    return one.seated || !one.plays || !me.plays || this.playing(u) ? ['hi'] : ['hi', 'five', 'hand', 'lift'];
  }

  ask(a: OfficeDeedAsk, to: string): boolean {
    if (!this.acts(to).includes(a)) return false;
    const { world, send, say } = this.options, people = this.people(), me = people.get(world.me())!, one = people.get(to)!;
    if (a !== 'hi' && !this.reaches(me, one, OFFICE_PLAY.menuReach)) return false;
    send({ v: 1, k: 'a', a, to });
    this.face(me, one);
    if (a === 'hi') { say(me.u, SAYS.hi); this.options.did?.(me.u, 'hi'); }
    else if (a === 'five') this.five(me.u, to);
    else { this.gaveUp = null; this.pending = { a, to, left: OFFICE_PLAY.wait }; }
    this.refresh();
    return true;
  }

  throwTo(dx: number, dz: number): boolean {
    const { world, send } = this.options, people = this.people(), me = people.get(world.me()), tie = me && this.tieOf(me.u);
    if (!me || !tie || tie.holder !== me.u || tie.a !== 'lift' || this.resting > 0) return false;
    // 방향은 몇 번을 읽어도 그대로인 값으로 고른다: 통로의 양쪽이 다시 읽을 때 끝자리가 달라지면 궤적이 갈린다.
    let i = officeDeedDirection([dx, dz]) ?? [...TOWARD[me.dir]] as [number, number];
    for (let n = 0; n < 8; n++) {
      const again = officeDeedDirection(i)!;
      if (again[0] === i[0] && again[1] === i[1]) break;
      i = again;
    }
    // 시험용 인물(dummy)은 이 화면에만 있다: 진짜 사람을 던질 때는 진짜 사람만, 시험용 인물을 던질 때는 시험용 인물만 싣는다.
    const near = [...people.values()]
      .filter((one) => one.u !== me.u && one.u !== tie.held && this.ties.get(one.u)?.a !== 'lift' && !!one.dummy === !!people.get(tie.held)?.dummy)
      .map((one) => ({ one, at: this.poses.get(one.u) ?? one }))
      .map(({ one, at }) => ({ one, at, far: apart(at, me) }))
      .filter(({ far }) => far <= OFFICE_PLAY.near)
      .sort((a, b) => a.far - b.far || (a.one.u < b.one.u ? -1 : 1))
      .slice(0, OFFICE_DEED.near)
      .map(({ one, at }): OfficeThrowNear => [one.u, at.x, at.z, one.seated || !one.plays ? 1 : 0]);
    // 내보낸 그 값(반올림된 것)으로 나도 계산한다.
    const deed = parseOfficeDeed({ v: 1, k: 't', to: tie.held, x: me.x, z: me.z, i, near, power: this.options.throwPower?.(me.u) });
    if (deed?.k !== 't') return false;
    this.resting = OFFICE_PLAY.rest;
    this.launch(me.u, deed, people);
    send(deed);   // 던진 뒤에 알린다: 하루 몫을 다 썼으면 통로가 '빠져나왔다'로 되돌려 준다(officeLive.ts 의 flushDeeds)
    if (!me.moving) this.face(me, { x: me.x + i[0], z: me.z + i[1] });
    this.refresh();
    return true;
  }

  letGo(): boolean {
    const { world, send } = this.options, me = world.me(), tie = this.tieOf(me);
    if (tie) {
      send({ v: 1, k: 'l', to: tie.holder === me ? tie.held : tie.holder });
      this.part(tie, this.people(), tie.holder === me);
    } else if (this.pending) this.unask();
    else return false;
    this.refresh();
    return true;
  }

  greet(): void {
    const me = this.options.world.me(), tie = this.ties.get(me);
    if (tie) this.options.send({ v: 1, k: 'y', a: tie.a, to: tie.holder, ok: 1 });
  }

  clear(): void {
    const me = this.options.world.me(), tie = this.tieOf(me), people = this.people();
    if (tie) this.options.send({ v: 1, k: 'l', to: tie.holder === me ? tie.held : tie.holder });
    else if (this.pending) this.unask();
    for (const one of [...this.ties.values()]) this.part(one, people);
    for (const u of [...this.falls.keys()]) this.rise(u, people);
    this.flights = []; this.fives = []; this.shakes.clear(); this.early.clear(); this.resting = 0;
    this.refresh();
  }

  /** 날아온 것에 맞았다(책상 위 물건): 그 자리에서 휘청하고 한마디 한다. 놀이 중이거나 장난을 받지 않으면 아무 일도 없다. */
  bump(u: string, text: string): void {
    if (!this.people().get(u)?.plays || this.playing(u)) return;
    this.shakes.set(u, 1);
    this.refresh();
    this.options.say(u, text);
  }

  /** 의자에 부딪히면 공중으로 던져지는 구간 없이 바닥에서 구른다. 던지기 전적과 장외 판정은 건드리지 않는다. */
  chairHit(by: string, u: string, vx: number, vz: number): boolean {
    const people = this.people(), one = people.get(u), driver = people.get(by);
    const speed = Math.hypot(vx, vz);
    if (!driver || !one?.plays || one.seated || this.playing(u) || !(speed > 0) || !Number.isFinite(speed)) return false;
    if (speed < 1.4) { this.bump(u, SAYS.shake); return true; }
    const ground = officeThrow(this.options.world.grid(), by,
      { v: 1, k: 't', to: u, x: one.x, z: one.z, i: [vx / speed, vz / speed], near: [] },
      { ...OFFICE_THROW, hand: 0, air: 0, speed, wall: .34, dragGround: .973 });
    const track = { ...ground.tracks[0], thrown: false };
    const flight: Flight = { by: driver, age: 0, air: 0, started: 1, heard: 0,
      result: { tracks: [track], sounds: ground.sounds }, until: track.to + OFFICE_PLAY.down };
    this.knocked(flight, track, people);
    if (this.falls.get(u)?.flight !== flight) return false;
    this.flights.push(flight);
    this.options.say(u, SAYS.hit);
    this.refresh();
    return true;
  }

  // ─── 한 장 ───

  step(dt: number, reduce: boolean): { busy: boolean; changed: boolean } {
    this.reduce = reduce;
    if (this.early.size > 0) this.catchUp();
    if (!this.lively() && this.drawn.size === 0) return { busy: false, changed: false };
    const people = this.people(), { say, note } = this.options;
    this.resting = Math.max(0, this.resting - dt);
    if (this.pending && (this.pending.left -= dt) <= 0) {
      note({ kind: 'no', u: this.pending.to });
      this.unask();   // 그사이 받아들였는데 답이 오다 사라졌을 수 있다: 놓았다고 알린다
    }
    for (const tie of [...this.ties.values()]) this.carry(tie, people, dt);
    for (const flight of this.flights) {
      const before = flight.age;
      flight.age += dt;
      const { tracks, sounds } = flight.result;
      // 빠져나오기와 던지기가 엇갈려 취소되는 경우를 제외한다. 연쇄로 맞은 사람은 세지 않는다.
      if (before < flight.air && flight.age >= flight.air && this.falls.get(tracks[0].u)?.flight === flight) {
        this.recordThrow(flight.by.u, tracks[0].u, false, people);
      }
      for (; flight.started < tracks.length && tracks[flight.started].from <= flight.age; flight.started++) this.knocked(flight, tracks[flight.started], people);
      for (; flight.heard < sounds.length && sounds[flight.heard].at <= flight.age; flight.heard++) {
        const { u, what } = sounds[flight.heard];
        if (what !== 'shake') { if (this.falls.get(u)?.flight === flight) say(u, SAYS[what]); }
        else if (people.get(u)?.plays && !this.playing(u)) { this.shakes.set(u, 1); say(u, SAYS.shake); }
      }
    }
    for (const [u, { flight, track }] of [...this.falls]) {
      if (people.get(u)?.seated !== false) this.falls.delete(u);   // 앉았거나 사라졌다
      else if (track.sunk && this.options.flush) {
        if (flight.age < track.to) continue;
        // 변기에 빠졌다: 여기서부터는 놀이가 아니라 무대가 맡는다(돌아올 때까지). 손을 떠나자마자 빠졌으면 전적은 여기서 센다.
        this.falls.delete(u);
        if (flight.age < flight.air) this.recordThrow(flight.by.u, u, false, people);
        say(u, SAYS.flush);
        const { x, z, roll } = officeThrowAt(track, track.to);
        this.recordFlush(flight.by.u, u, people);
        this.options.flush(u, { x, z, roll }, track.sunk);
      }
      else if (flight.age >= track.to + OFFICE_PLAY.down) { this.rise(u, people); say(u, SAYS.up); }
    }
    this.flights = this.flights.filter((one) => one.age < one.until);
    for (const one of this.fives) one.age += dt;
    this.fives = this.fives.filter((one) => one.age < OFFICE_PLAY.five);
    for (const [u, left] of [...this.shakes]) {
      if (left <= dt * OFFICE_PLAY.calm) this.shakes.delete(u);
      else this.shakes.set(u, left - dt * OFFICE_PLAY.calm);
    }
    this.refresh();
    const changed = this.poses.size !== this.drawn.size || [...this.poses].some(([u, pose]) => !same(this.drawn.get(u), pose));
    this.drawn = this.poses;
    const busy = this.resting > 0 || !!this.pending || this.flights.length > 0 || this.falls.size > 0 || this.fives.length > 0 || this.shakes.size > 0
      || [...this.ties.values()].some((tie) => !tie.settled);
    return { busy, changed };
  }

  mine(): { state: OfficeMyPlay; who: string | null } {
    const me = this.options.world.me(), tie = this.tieOf(me);
    if (this.falls.has(me)) return { state: 'tumble', who: null };
    if (tie) return tie.holder === me ? { state: tie.a === 'lift' ? 'carry' : 'hand', who: tie.held } : { state: tie.a === 'lift' ? 'carried' : 'led', who: tie.holder };
    return this.pending ? { state: 'ask', who: this.pending.to } : { state: 'none', who: null };
  }

  poseOf(u: string): OfficePose | null { return this.poses.get(u) ?? null; }

  roleOf(u: string): OfficePlayRole | null {
    const fall = this.falls.get(u), tie = fall ? null : this.tieOf(u);
    if (fall) return fall.track.thrown ? 'flung' : 'fallen';
    if (!tie) return null;
    return tie.a === 'hand' ? 'hand' : tie.held === u ? 'carried' : 'carry';
  }

  // ─── 안의 것 ───

  private people(): People {
    const people = new Map<string, OfficePlayPerson>();
    for (const one of this.options.world.people()) if (!people.has(one.u)) people.set(one.u, one);
    return people;
  }

  private lively(): boolean {
    return this.resting > 0 || !!this.pending || this.ties.size > 0 || this.flights.length > 0 || this.falls.size > 0 || this.fives.length > 0 || this.shakes.size > 0;
  }

  private tieOf(u: string): Tie | null {
    const held = this.ties.get(u);
    if (held) return held;
    for (const tie of this.ties.values()) if (tie.holder === u) return tie;
    return null;
  }

  /** 한 사람은 한 번에 한 놀이만. 인사 · 하이파이브 · 휘청은 놀이로 치지 않는다. */
  private playing(u: string): boolean { return this.falls.has(u) || this.tieOf(u) !== null; }

  /** 가까이 있고 벽 너머가 아니다. 앉은 사람은 의자 위라 곧은 길이 늘 막혀 있다 — 같은 방이면 된다. */
  private reaches(a: Spot, b: Spot, far: number): boolean {
    const grid = this.options.world.grid();
    return apart(a, b) <= far && (officeSameRoom(grid, a, b) || !officeSegmentHits(grid, a.x, a.z, b.x, b.z));
  }

  /** 그쪽을 보게 한다(나만 — 남은 그 사람의 소식이 온다). */
  private face(me: OfficePlayPerson, to: Spot): void {
    const dir = apart(me, to) > 0.01 ? officeFacingFrom(to.x - me.x, to.z - me.z) : me.dir;
    if (dir !== me.dir || me.moving) this.options.place(me.u, { x: me.x, z: me.z, dir });
  }

  private five(a: string, b: string): void {
    this.fives = this.fives.filter((one) => one.a !== a && one.b !== a && one.a !== b && one.b !== b);
    this.fives.push({ a, b, age: 0 });
    this.options.say(a, SAYS.five);
    this.options.say(b, SAYS.five);
    this.options.did?.(a, 'five');
    this.options.did?.(b, 'five');
  }

  private unask(): void {
    if (this.pending) { this.gaveUp = this.pending.to; this.options.send({ v: 1, k: 'l', to: this.pending.to }); }
    this.pending = null;
  }

  /** 잇는다. 둘 가운데 누가 다른 놀이 중이라고 알고 있었으면(소식이 늦었다) 그것부터 끝낸다. */
  private tie(a: 'hand' | 'lift', holder: string, held: string, people: People): void {
    const { world, say, note } = this.options, by = people.get(holder)!, one = people.get(held)!, shown = this.poses.get(held) ?? one;
    for (const u of [holder, held]) {
      this.rise(u, people);
      for (let old = this.tieOf(u); old; old = this.tieOf(u)) this.part(old, people);
    }
    this.ties.set(held, {
      a, holder, held, age: 0, settled: false, last: { x: by.x, z: by.z, dir: by.dir }, slip: { x: shown.x - by.x, z: shown.z - by.z },
      at: { x: shown.x, z: shown.z, dir: one.dir, moving: false, walkT: 0 },
    });
    say(held, SAYS[a]);
    if (held === world.me()) note({ kind: a === 'lift' ? 'lifted' : 'led', u: holder });
  }

  /** 떼어 놓는다: 들렸던 사람은 든 사람 곁의 가까운 빈자리에, 이끌려 가던 사람은 선 자리에 선다. */
  private part(tie: Pick<Tie, 'a' | 'held' | 'last'> & { at: Stand }, people: People, bye = false): void {
    const { world, say, place } = this.options, grid = world.grid(), { at, last } = tie, held = people.get(tie.held);
    this.ties.delete(tie.held);
    if (!held || held.seated) return;
    const [dx, dz] = TOWARD[last.dir], far = OFFICE_PLAY.beside, dir = tie.a === 'lift' ? 'D' : at.dir;
    const spots: Spot[] = [[dx, dz], [-dz, dx], [dz, -dx], [-dx, -dz]].map(([x, z]) => ({ x: last.x + x * far, z: last.z + z * far }));
    const spot = tie.a === 'hand' && !officeHits(grid, at.x, at.z) ? at
      : spots.find((one) => opens(grid, last, one)) ?? (officeHits(grid, last.x, last.z) ? officeNearestFree(grid, last.x, last.z) : null) ?? last;
    place(tie.held, { x: spot.x, z: spot.z, dir });
    if (bye && tie.a === 'hand') say(tie.held, SAYS.bye);
  }

  /** 한 장만큼: 든 사람을 따라가고, 누가 사라지거나 앉았으면 끝낸다. */
  private carry(tie: Tie, people: People, dt: number): void {
    const by = people.get(tie.holder), one = people.get(tie.held), { at } = tie;
    if (!by || by.seated || !by.plays || !one || one.seated || !one.plays) { this.part(tie, people); return; }
    tie.age += dt;
    tie.last = { x: by.x, z: by.z, dir: by.dir };
    if (tie.a === 'lift') { at.x = by.x; at.z = by.z; tie.settled = tie.age >= OFFICE_PLAY.settle; return; }
    const grid = this.options.world.grid(), [dx, dz] = TOWARD[by.dir], { behind, beside, slack, leap } = OFFICE_PLAY;
    const back = { x: by.x - dx * behind, z: by.z - dz * behind }, goal = (dx ? [back] : [{ x: by.x + beside, z: by.z }, back, { x: by.x - beside, z: by.z }]).find((spot) => opens(grid, by, spot)) ?? by;
    const from = { x: at.x, z: at.z }, far = apart(from, goal);
    // 빨리 걸어도 손이 떨어지지 않게 slack 보다 벌어지지 않는다. 다른 공간으로 가는 문을 지났으면 같이 옮겨진다.
    const left = far > leap || far < 0.005 ? 0 : Math.min(slack, far * Math.exp(-dt * OFFICE_PLAY.follow));
    at.x = goal.x + (far > 0 ? (from.x - goal.x) / far * left : 0);
    at.z = goal.z + (far > 0 ? (from.z - goal.z) / far * left : 0);
    at.dir = by.dir;
    at.moving = far <= leap && apart(at, from) > dt * 0.6;
    at.walkT = at.moving ? at.walkT + dt : 0;
    tie.settled = left === 0 && !at.moving;
  }

  private recordThrow(by: string, to: string, out: boolean, people: People) {
    const { world, onActivity } = this.options;
    if (!onActivity || !people.has(by) || !people.has(to) || people.get(by)?.dummy || people.get(to)?.dummy) return;
    if (by === world.me()) {
      onActivity('throw');
      if (out) onActivity('out');
    } else if (to === world.me()) onActivity('thrown');
  }

  /** 변기에 빠뜨린 사람과 빠진 사람. 시험용 인물이 낀 것은 던지기처럼 세지 않는다. */
  private recordFlush(by: string, to: string, people: People) {
    const { world, onActivity } = this.options;
    if (!onActivity || by === to || people.get(by)?.dummy || people.get(to)?.dummy) return;
    if (by === world.me()) onActivity('plumb');
    else if (to === world.me()) onActivity('sunk');
  }

  private launch(by: string, deed: Extract<OfficeLiveDeed, { k: 't' }>, people: People): void {
    const power = deed.power ?? 0;
    this.options.did?.(by, 'throw');
    if(this.options.flyOut?.(by,deed.to,deed.x,deed.z,deed.i[0],deed.i[1],power)){
      this.ties.delete(deed.to);
      this.recordThrow(by, deed.to, true, people);
      this.options.say(deed.to,'으아아아!');return;
    }
    const tune = power ? { ...OFFICE_THROW, speed: OFFICE_THROW.speed * (1 + .23 * power),
      push: OFFICE_THROW.push + .075 * power, air: OFFICE_THROW.air + .06 * power } : OFFICE_THROW;
    const result = officeThrow(this.options.world.grid(), by, deed, tune, this.options.flush ? this.options.sinks?.() : undefined), { x, z, dir } = people.get(by)!;
    const flight: Flight = { by: { u: by, x, z, dir }, age: 0, air: tune.air, result, started: 1, heard: 0, until: Math.max(...result.tracks.map((one) => one.to)) + OFFICE_PLAY.down };
    this.flights.push(flight);
    const shown = this.poses.get(deed.to) ?? people.get(deed.to)!, track = result.tracks[0];
    this.ties.delete(deed.to);
    this.falls.set(deed.to, { flight, track, dir: 'D', slip: { x: shown.x - track.path[0], z: shown.z - track.path[1] }, told: null });
    this.options.say(deed.to, SAYS.thrown);
  }

  /** 던지기를 없던 일로 한다: 던져진 사람은 던진 사람 곁에, 벌써 맞아 구르던 사람은 그 자리에 선다. */
  private unthrow(flight: Flight, people: People): void {
    this.flights = this.flights.filter((one) => one !== flight);
    for (const [u, { flight: of, track, dir }] of [...this.falls]) {
      if (of !== flight) continue;
      this.falls.delete(u);
      if (track.thrown) this.part({ a: 'lift', held: u, at: flight.by, last: flight.by }, people);
      else if (people.get(u)?.seated === false) { const { x, z } = officeThrowAt(track, flight.age); this.options.place(u, { x, z, dir }); }
    }
  }

  /**
   * 연쇄로 맞았다. 그사이 앉았거나 들렸거나 멀리 비켜 간 사람은 넘어지지 않는다(그 사람의 다음 소식이 자리를 맞춘다). 달리는 사람은 화면마다 자리가
   * 조금씩 달라 남의 화면에서는 맞았을 수 있다 — 비켜 간 것이 나면 지금 자리를 바로 알린다.
   */
  private knocked(flight: Flight, track: OfficeThrowTrack, people: People): void {
    const one = people.get(track.u);
    if (!one || one.seated || !one.plays || this.ties.get(track.u)?.a === 'lift') return;
    const shown = this.poses.get(track.u) ?? one, slip = { x: shown.x - track.path[0], z: shown.z - track.path[1] };
    if (Math.hypot(slip.x, slip.z) > OFFICE_PLAY.farthest) { if (track.u === this.options.world.me()) this.options.tell(); return; }
    for (let tie = this.tieOf(track.u); tie; tie = this.tieOf(track.u)) {   // 들고 있던 사람은 놓치고, 손은 떨어진다
      if (tie.held === track.u) this.ties.delete(track.u);
      else this.part(tie, people);
    }
    if (this.pending && track.u === this.options.world.me()) this.unask();
    this.shakes.delete(track.u);
    this.falls.set(track.u, { flight, track, dir: shown.dir, slip, told: null });
  }

  /** 일어난다: 멈춘 자리에 선다. 그사이 그 사람의 소식이 왔으면 그 자리다. */
  private rise(u: string, people: People): void {
    const fall = this.falls.get(u);
    if (!fall) return;
    this.falls.delete(u);
    if (people.get(u)?.seated === false) this.options.place(u, fall.told ?? { ...fall.track.end, dir: fall.dir });
  }

  // ─── 모습 ───

  private refresh(): void {
    const poses = new Map<string, OfficePose>();
    this.poses = poses;
    if (!this.ties.size && !this.falls.size && !this.fives.length && !this.shakes.size) return;
    const people = this.people(), { carry, settle, five, hop } = OFFICE_PLAY, ease = (age: number) => (this.reduce ? 1 : Math.min(1, age / settle));
    for (const [u, left] of this.shakes) {
      const one = people.get(u);
      if (one && !this.reduce) poses.set(u, { x: one.x, z: one.z, dir: one.dir, moving: one.moving, walkT: one.walkT, lift: 0, roll: Math.sin(left * 26) * 0.22 * left });
    }
    for (const { a, b, age } of this.fives) for (const [u, other] of [[a, b], [b, a]]) {
      const one = people.get(u), to = people.get(other), k = age / five;
      if (one && to && !one.seated) poses.set(u, { x: one.x, z: one.z, dir: officeFacingFrom(to.x - one.x, to.z - one.z), moving: one.moving, walkT: one.walkT, lift: this.reduce ? 0 : hop * 4 * k * (1 - k), roll: 0 });
    }
    for (const { a, held, at, age, slip } of this.ties.values()) {
      const k = ease(age);
      // 같은 자리의 두 그림이 겹쳐 떨리지 않게 아주 조금 앞에 둔다.
      poses.set(held, a === 'lift' ? { x: at.x + slip.x * (1 - k), z: at.z + slip.z * (1 - k) + 0.01, dir: 'D', moving: false, walkT: 0, lift: carry * k, roll: FLAT * k }
        : { ...at, lift: 0, roll: 0 });
    }
    for (const [u, fall] of this.falls) poses.set(u, this.fallen(fall, ease(fall.flight.age - fall.track.from)));
  }

  /** 나는 동안 포물선으로 떴다가 구르고, 멈추면 누웠다가 일어난다. 움직임 '최소'면 처음부터 멈춘 자리에 누워 있다. */
  private fallen({ flight, track, dir, slip }: Fall, k: number): OfficePose {
    const { lie, down, settle } = OFFICE_PLAY, at = officeThrowAt(track, this.reduce ? track.to : flight.age), age = flight.age - track.from, lying = flight.age - track.to;
    const pose = { x: at.x + slip.x * (1 - k), z: at.z + slip.z * (1 - k), dir, moving: false, walkT: 0 };
    if (this.reduce) return { ...pose, lift: lie, roll: FLAT };
    if (lying < 0) {
      const air = track.thrown ? Math.max(0, flight.air - age) / flight.air : 0, start = track.thrown ? 1 : k;
      const lift = air > 0 ? lie + 1.55 * air + 1.1 * Math.sin(Math.PI * air) : lie + Math.min(0.4, at.speed * 0.05) * Math.abs(Math.sin(at.roll * 1.6));
      return { ...pose, lift: lift * start, roll: (FLAT + at.roll) * start };
    }
    // 구르던 각에서 가까운 누운 각으로 눕는다(머리는 왼쪽이나 오른쪽). 다 누우면 잠깐에 걸쳐 일어난다.
    const turns = Math.round(at.roll / Math.PI), flat = turns % 2 === 0 ? FLAT : -FLAT, rest = (at.roll - turns * Math.PI) * Math.max(0, 1 - lying / 0.1);
    const up = Math.min(1, Math.max(0, down - lying) / settle) * (track.thrown ? 1 : k);
    return { ...pose, lift: lie * up, roll: (flat + rest) * up };
  }
}
