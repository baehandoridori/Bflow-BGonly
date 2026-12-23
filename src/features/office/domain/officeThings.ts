/**
 * 책상 위 물건 들기 · 던지기의 셈 — 어느 물건이 책상을 떠나 누구의 손에 · 공중에 · 바닥의 어디에 있는지. three 도 DOM 도 시계도 난수도 없다
 * (지금이 언제인지는 now() 로 받는다). 무대의 일(걷기 · 누르기 · 그리기)은 render/OfficeStage.ts 의 '책상 위 물건' 묶음이 한다.
 *
 * **저장된 책상은 고치지 않는다.** 여기에 없는 물건은 제자리(주인의 책상)다 — 무슨 일이 있어도 잃어버리는 물건은 없고, 같은 물건이 둘로 보이지도
 * 않는다(이름 하나에 있는 곳이 하나다). 바닥에 있는 것은 서버의 목록(office_loose — 그날 것만)으로 남고, 든 것과 나는 것은 통로의 소식으로만 안다.
 * 한 일은 한 사람의 PC 만 적는다: put(놓은 자리) · toss(멈출 자리) · home(바닥 자리가 적혀 있던 것만 지운다). 집은 것(up)은 적지 않는다.
 *
 * 둘이 거의 같이 집었으면(thingTie) 계정 id 가 앞선 쪽이 든 것이다 — 모든 화면이 같은 답을 낸다. 든 사람이 사라지면 집기 전 자리로 돌아간다.
 * 던진 물건은 사람 던지기와 같은 계산(officeThrow — 물건의 성질로)이라 어느 화면에서나 같은 자리에 멈추고, 배치가 어긋난 화면을 위해 마지막에
 * 던진 사람이 알려 준 자리(e)로 맞춘다. 던진 때부터의 시간으로 읽기만 하므로, 창이 가려졌다가 돌아오면 벌써 바닥에 있다.
 *
 * 고양이가 떨어뜨리는 것(fall)과 제자리로 돌리는 것(tidy)은 여기서 알리지도 적지도 않는다 — 고양이의 소식 하나와 서버 요청 하나가 여러 개를 함께
 * 맡는다(cat/catBrain.ts). 떨어질 때가 되기 전까지는 아직 책상 위의 물건이다.
 */
import { OFFICE_DEED, officeDeedDirection, officeThingKeyOf, parseOfficeDeed } from '../../../shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThingKey, OfficeThrowNear } from '../../../shared/officeDeed.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeLooseRow } from '../../../shared/officeTogether.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { OFFICE_THROW_THING, officeThrow, officeThrowAt } from './officeThrow.ts';
import type { OfficeThrowResult } from './officeThrow.ts';
import { officeTurnFacing, officeTurnPoint, officeTurnPointBack } from './officeTurn.ts';
import type { OfficeTurn } from './officeTurn.ts';

export const OFFICE_THINGS = {
  /** 손이 닿는 거리(칸): 바닥의 물건까지, 책상은 네모의 가장자리까지(반 칸에 걸친 책상은 곁의 칸 가운데에서 한 칸이다). 내려놓는 자리는 내 앞 이만큼. */
  reach: 1.1, ahead: 0.4,
  /** 이 시간(ms) 안에 달라진 것은 서버의 목록보다 이 화면이 새것이다. */
  trust: 10_000,
  /** 던진 물건이 멈추기 전 이 시간(ms, 어긋난 1칸마다 drift 만큼 더) 동안 알려 준 자리로 맞춘다. late 보다 늦게 안 부딪힘은 넘긴다(창이 가려져 있었다). */
  settle: 150, drift: 600, late: 500,
  /** 든 물건의 자리: 옆(등을 보이면 몸에 가리지 않게 더 옆 — back) · 앞 · 높이(칸). 날아가는 동안 이만큼 더 솟는다. */
  hand: { side: 0.32, back: 0.42, front: 0.12, up: 0.45 }, arc: 0.35,
} as const;

/** 던지는 물건의 이름(officeThrow 에 '던져진 사람'으로 넣는다). 계정 id 에는 없는 글자다. */
const THROWN = '~thing';

export type OfficeThingSpot = Readonly<{ x: number; z: number }>;
export type OfficeThingDeed = Extract<OfficeLiveDeed, { k: 'o' }>;

export interface OfficeThingsOptions {
  throwPower?:(by:string)=>number;
  me(): string;
  /** 지금(ms). 뒤로 가지 않는 시계다. */
  now(): number;
  grid(): OfficeGrid;
  /** 멈출(놓을) 자리를 다듬는다: 난간에 가려 보이지 않는 자리를 피한다. 놓는 사람의 화면만 부르고, 남들은 소식에 실린 자리를 따른다. 없으면 그대로. */
  lay?(at: OfficeThingSpot): OfficeThingSpot;
  /** 이 이름의 물건이 지금 그 사람의 책상에 적혀 있는가. 아닌 것은 보이지 않는다. */
  known(of: OfficeThingKey): boolean;
  send(deed: OfficeLiveDeed): void;
  /** 바닥의 자리를 서버에 적는다. null 이면 제자리로 돌아갔다. */
  save(of: OfficeThingKey, at: OfficeThingSpot | null): void;
  /** 들고 있던 것을 놓쳤다: 거의 같이 집은 u 가 먼저다(lost) · 주인이 불러 갔다(called). */
  note(kind: 'lost' | 'called', u: string): void;
  /** 날아온 물건에 맞았다. */
  hit(u: string): void;
}

/** 떨어지는 동안의 모습: 떠난 뒤 age(ms)의 자리와 화면에서 돈 각. */
export type OfficeThingFall = (age: number) => { x: number; y: number; z: number; roll: number };

/** 그릴 물건 하나. roll 은 화면에서 돈 각(라디안, 왼쪽으로 도는 쪽이 +). */
export interface OfficeThingShown { readonly of: OfficeThingKey; readonly x: number; readonly y: number; readonly z: number; readonly roll: number }

type Place =
  | { readonly is: 'held'; readonly u: string; readonly since: number; readonly from: OfficeThingSpot | null }
  | { readonly is: 'air'; readonly since: number; readonly air: number; readonly result: OfficeThrowResult; readonly i: readonly [number, number]; readonly end: OfficeThingSpot; heard: number }
  /** 고양이가 떨어뜨린다: since 가 되면 책상을 떠나(out) long(ms) 동안 떨어져 end 에 멈춘다. */
  | { readonly is: 'fall'; readonly since: number; readonly long: number; readonly end: OfficeThingSpot; readonly look: OfficeThingFall; out: boolean }
  | { readonly is: 'floor'; readonly at: OfficeThingSpot };
interface Thing { readonly of: OfficeThingKey; place: Place; touched: number }
const flightTime = (power = 0) => OFFICE_THROW_THING.air + .05 * power;

export const officeThingId = (of: OfficeThingKey): string => of.join('|');
/** 이름을 다시 읽는다. 어긋나면 null. */
export function officeThingOf(id: string): OfficeThingKey | null {
  const [u, kind, x, z, ...more] = id.split('|');
  return more.length > 0 ? null : officeThingKeyOf([u, kind, Number(x), Number(z)]);
}

/** 몇 번을 읽어도 그대로인 방향: 통로의 양쪽이 다시 읽을 때 끝자리가 달라지면 궤적이 갈린다. */
function steady(i: readonly [number, number]): [number, number] | null {
  let way = officeDeedDirection([...i]);
  for (let n = 0; way && n < 8; n++) {
    const again = officeDeedDirection(way)!;
    if (again[0] === way[0] && again[1] === way[1]) break;
    way = again;
  }
  return way;
}

/** 든 사람의 손 자리(세계의 칸). 화면에서 어느 쪽을 보는지로 정한다 — 앞 · 뒤를 보면 몸의 옆, 옆을 보면 몸의 앞쪽(카메라 쪽)이라 늘 보인다. */
export function officeThingHand(at: { x: number; z: number; dir: OfficeFacing }, turn: OfficeTurn = 0): { x: number; y: number; z: number } {
  const { side, back, front, up } = OFFICE_THINGS.hand, dir = officeTurnFacing(turn, at.dir);
  const [x, z] = dir === 'D' ? [-side, front] : dir === 'U' ? [back, -front] : [dir === 'R' ? side : -side, front], by = officeTurnPointBack(turn, x, z);
  return { x: at.x + by.x, y: up, z: at.z + by.z };
}

export class OfficeThings {
  private readonly options: OfficeThingsOptions;
  /** 책상을 떠난 것들. */
  private readonly things = new Map<string, Thing>();
  /** 막 제자리로 돌아간 것과 그때: 아직 목록에 남아 있어도 바닥에 다시 놓지 않는다(trust). */
  private readonly rested = new Map<string, number>();
  private dirty = false;
  /** 무엇이 나가 있고 누가 들었는지가 달라질 때마다 1 씩 는다(날다가 바닥에 닿은 것은 세지 않는다). */
  rev = 0;

  constructor(options: OfficeThingsOptions) { this.options = options; }

  // ─── 내가 하는 일: 소식 하나를 보내고, 서버에 적을 것이 있으면 save 를 부른다 ───

  /** 집는다. 남이 들고 있거나 · 내가 벌써 무엇을 들고 있거나 · 없는 물건이면 false. */
  grab(of: OfficeThingKey): boolean {
    const me = this.options.me(), id = officeThingId(of);
    if (this.mineThing() || this.things.get(id)?.place.is === 'held' || !this.options.known(of)) return false;
    this.hold(of, me, this.options.now());
    this.options.send({ v: 1, k: 'o', of, a: 'up', t: 0 });
    return true;
  }

  /** 든 것을 바닥에 내려놓는다. */
  put(x: number, z: number): boolean {
    const thing = this.mineThing(), deed = thing && parseOfficeDeed({ v: 1, k: 'o', of: thing.of, a: 'put', ...this.laid({ x, z }) });
    if (!thing || deed?.k !== 'o' || deed.a !== 'put') return false;
    this.move(thing, { is: 'floor', at: { x: deed.x, z: deed.z } });
    this.options.send(deed);
    this.options.save(thing.of, { x: deed.x, z: deed.z });
    return true;
  }

  /** 든 것을 던진다. near 는 맞을 수 있는 사람들. 내보낸 그 값(반올림된 것)으로 나도 계산한다. */
  toss(x: number, z: number, i: readonly [number, number], near: readonly OfficeThrowNear[]): boolean {
    const thing = this.mineThing(), way = steady(i);
    if (!thing || !way) return false;
    const draft = parseOfficeDeed({ v: 1, k: 'o', of: thing.of, a: 'toss', x, z, i: way, near, e: [0, 0], power: this.options.throwPower?.(this.options.me()) });
    if (draft?.k !== 'o' || draft.a !== 'toss') return false;
    const result = this.fly(this.options.me(), draft), end = this.laid(result.tracks[0].end), deed = parseOfficeDeed({ ...draft, e: [end.x, end.z] });
    if (deed?.k !== 'o' || deed.a !== 'toss') return false;
    this.launch(thing, deed, result);
    this.options.send(deed);
    this.options.save(thing.of, { x: deed.e[0], z: deed.e[1] });
    return true;
  }

  /** 든 것을 제자리에 둔다. */
  home(): boolean {
    const thing = this.mineThing();
    if (!thing) return false;
    this.giveBack(thing);
    return true;
  }

  /** 주인이 제자리로 부른다(남이 들고 있어도). 나가 있지 않으면 아무 일도 없다. */
  call(of: OfficeThingKey): void {
    const thing = this.things.get(officeThingId(of));
    if (thing && of[0] === this.options.me()) this.giveBack(thing);
  }

  /** 제자리로 돌리고 알린다. 바닥의 자리가 적혀 있던 것만 서버에서 지운다. */
  private giveBack(thing: Thing): void {
    const written = thing.place.is !== 'held' || thing.place.from !== null;
    this.rest(thing);
    this.options.send({ v: 1, k: 'o', of: thing.of, a: 'home' });
    if (written) this.options.save(thing.of, null);
  }

  /**
   * 든 채로 떠날 때 남들에게 알릴 것(든 것이 없으면 null): 집기 전 자리 — 책상이었으면 제자리, 바닥이었으면 그 바닥. 알리지 않으면, 잠깐 나갔다
   * 돌아온 동안 남들은 내가 떠난 줄 모르므로 내가 계속 들고 있는 것으로 보인다. 서버에는 집기 전 자리가 그대로 적혀 있어 저장하지 않는다.
   */
  parting(): OfficeThingDeed | null {
    const thing = this.mineThing(), from = thing?.place.is === 'held' ? thing.place.from : null;
    return !thing ? null : from ? { v: 1, k: 'o', of: thing.of, a: 'put', ...from } : { v: 1, k: 'o', of: thing.of, a: 'home' };
  }

  // ─── 고양이의 일(알리지도 적지도 않는다) ───

  /** 책상에 있는 이 물건이 since(이 시계 — 앞날일 수 있다)에 떠나 end 로 떨어진다. 벌써 나가 있거나 내가 모르는 물건이면 아무 일도 없다. */
  fall(of: OfficeThingKey, since: number, long: number, end: OfficeThingSpot, look: OfficeThingFall): boolean {
    if (this.things.has(officeThingId(of)) || !this.options.known(of)) return false;
    this.add(of, { is: 'fall', since, long, end, look, out: false });
    return true;
  }

  /** 이것들을 제자리로 돌린다. 누가 들고 있는 것은 그대로다. */
  tidy(of: readonly OfficeThingKey[]): void {
    for (const key of of) { const thing = this.things.get(officeThingId(key)); if (thing && thing.place.is !== 'held') this.rest(thing); }
  }

  /** 떨어질 때를 기다리던 것 가운데 때가 된 것이 있는가: 가볍게 다시 그리던 무대가 온전한 한 장으로 돌아올 때를 안다. */
  due(): boolean {
    for (const { place } of this.things.values()) if (place.is === 'fall' && this.options.now() >= place.since) return true;
    return false;
  }

  // ─── 남의 일 ───

  /** 남의 소식 하나. */
  hear(u: string, deed: OfficeThingDeed): void {
    const { of } = deed, me = this.options.me(), thing = this.things.get(officeThingId(of)), held = thing?.place.is === 'held' ? thing.place : null;
    if (deed.a === 'up') {
      const since = this.options.now() - deed.t * 1000;
      if (held && held.u !== u) {
        // 거의 같이 집었으면 계정 id 가 앞선 쪽, 아니면 오래 든 쪽이다.
        const late = since - held.since, theirs = Math.abs(late) >= OFFICE_DEED.thingTie * 1000 ? late < 0 : u < held.u;
        if (!theirs) return;
      } else if (held) return;   // 새로 온 사람에게 한 번 더 알린 것
      this.hold(of, u, since);
      if (held?.u === me) this.options.note('lost', u);
      return;
    }
    if (deed.a === 'home') {
      if (!thing || (held && held.u !== u && of[0] !== u)) return;
      this.rest(thing);
      if (held?.u === me) this.options.note('called', u);
      return;
    }
    if (held && held.u !== u) return;
    const one = thing ?? this.add(of, { is: 'floor', at: { x: deed.x, z: deed.z } });
    if (deed.a === 'put') this.move(one, { is: 'floor', at: { x: deed.x, z: deed.z } });
    else this.launch(one, deed, this.fly(u, deed));
  }

  /** 지금 통로에 있는 남들. 여기 없는 사람이 들고 있던 것은 집기 전 자리로 돌아간다(바닥이었으면 그 바닥, 책상이었으면 책상). */
  here(people: ReadonlySet<string>): void {
    const me = this.options.me();
    for (const thing of [...this.things.values()]) {
      if (thing.place.is === 'held' && thing.place.u !== me && !people.has(thing.place.u)) this.letGo(thing);
    }
  }

  /** 맞추기의 목록(오늘 바닥에 있는 것 전부). */
  take(rows: readonly OfficeLooseRow[]): void {
    const me = this.options.me(), listed = new Map(rows.map(([u, kind, x, z, atX, atZ]) => [officeThingId([u, kind, x, z]), { of: [u, kind, x, z] as OfficeThingKey, at: { x: atX, z: atZ } }]));
    const fresh = (touched: number | undefined) => touched !== undefined && this.options.now() - touched < OFFICE_THINGS.trust;
    for (const [id, at] of [...this.rested]) if (!fresh(at)) this.rested.delete(id);
    for (const [id, thing] of [...this.things]) {
      const at = listed.get(id)?.at ?? null, { place } = thing;
      listed.delete(id);
      if (fresh(thing.touched)) continue;
      if (place.is === 'held') {
        // 남이 든 것: 적힌 자리가 집기 전과 다르면 놓은 소식을 놓쳤다.
        if (place.u === me || (at ? !!place.from && place.from.x === at.x && place.from.z === at.z : !place.from)) continue;
      } else if (at && (place.is === 'floor' ? place.at.x === at.x && place.at.z === at.z : place.is === 'fall')) continue;
      if (at) this.move(thing, { is: 'floor', at }); else this.rest(thing);
      thing.touched = -Infinity;
      this.rested.delete(id);
    }
    for (const [id, { of, at }] of listed) if (!this.rested.has(id)) this.add(of, { is: 'floor', at }).touched = -Infinity;
  }

  /** 날이 바뀌었다(한국): 바닥의 것은 모두 제자리다. 들고 있는 것은 그대로이고, 놓치면 책상으로 돌아간다. */
  newDay(): void {
    for (const thing of [...this.things.values()]) {
      if (thing.place.is === 'held') thing.place = { ...thing.place, from: null }; else this.rest(thing);
    }
  }

  // ─── 읽기 ───

  get size(): number { return this.things.size; }
  /** 내가 든 것. 없으면 null. */
  mine(): OfficeThingKey | null { return this.mineThing()?.of ?? null; }
  /** 내가 든 지 몇 초(정수). */
  heldFor(): number {
    const place = this.mineThing()?.place;
    return place?.is === 'held' ? Math.min(OFFICE_DEED.thingHold, Math.max(0, Math.floor((this.options.now() - place.since) / 1000))) : 0;
  }
  /** 책상을 떠나 있는가. 떨어질 때를 기다리는 것은 아직 책상 위에 있다. */
  isOut(of: OfficeThingKey): boolean {
    const place = this.things.get(officeThingId(of))?.place;
    return !!place && !(place.is === 'fall' && !place.out);
  }
  /** 그 물건을 든 사람. 아무도 안 들었으면 null. */
  holder(of: OfficeThingKey): string | null {
    const place = this.things.get(officeThingId(of))?.place;
    return place?.is === 'held' ? place.u : null;
  }
  /** 바닥에 나와 있는 것들과 그 자리(날고 있는 것은 멈출 자리). 내가 모르는 물건은 빠진다. */
  floor(): Array<{ of: OfficeThingKey; at: OfficeThingSpot }> {
    const out: Array<{ of: OfficeThingKey; at: OfficeThingSpot }> = [];
    for (const { of, place } of this.things.values()) {
      if (place.is === 'held' || (place.is === 'fall' && !place.out) || !this.options.known(of)) continue;
      out.push({ of, at: place.is === 'floor' ? place.at : place.end });
    }
    return out;
  }

  /** 그릴 것들. 든 사람의 손은 handOf 가 준다(그 사람이 보이지 않으면 null — 물건도 보이지 않는다). turn 은 화면의 방향, still 이면 구르지도 솟지도 않는다. */
  list(handOf: (u: string) => { x: number; y: number; z: number } | null, turn: OfficeTurn = 0, still = false): OfficeThingShown[] {
    const out: OfficeThingShown[] = [];
    for (const { of, place } of this.things.values()) {
      if (!this.options.known(of)) continue;
      if (place.is === 'floor') { out.push({ of, x: place.at.x, y: 0, z: place.at.z, roll: 0 }); continue; }
      if (place.is === 'held') { const hand = handOf(place.u); if (hand) out.push({ of, ...hand, roll: 0 }); continue; }
      if (place.is === 'fall') {
        // 움직임을 줄인 화면에서는 떨어질 자리에 바로 있다.
        if (place.out) out.push({ of, ...(still ? { ...place.end, y: 0, roll: 0 } : place.look(this.options.now() - place.since)) });
        continue;
      }
      const track = place.result.tracks[0], age = this.options.now() - place.since, left = track.to * 1000 - age, at = officeThrowAt(track, age / 1000);
      // 끝에 가서 알려 준 자리로 맞춘다: 배치가 같으면 같은 자리라 아무것도 달라지지 않는다. 자리가 멀수록(난간에서 떼어 놓았다 · 배치가 다르다) 일찍 시작해 천천히.
      const { end } = track, settle = OFFICE_THINGS.settle + OFFICE_THINGS.drift * Math.hypot(place.end.x - end.x, place.end.z - end.z);
      const part = Math.min(1, Math.max(0, 1 - left / settle)), pull = part * part * (3 - 2 * part);
      const up = Math.min(1, age / 1000 / place.air), whole = track.path[track.path.length - 2], turns = Math.round(whole / (2 * Math.PI)) * 2 * Math.PI;
      out.push({
        of, x: at.x + (place.end.x - end.x) * pull, z: at.z + (place.end.z - end.z) * pull,
        y: still ? 0 : OFFICE_THINGS.hand.up * (1 - up) + OFFICE_THINGS.arc * 4 * up * (1 - up),
        // 바닥에 똑바로 서며 멈추게, 돈 각을 온 바퀴에 맞춘다. 오른쪽으로 날면 오른쪽으로 돈다.
        roll: still || whole === 0 ? 0 : at.roll * turns / whole * (officeTurnPoint(turn, place.i[0], place.i[1]).x < 0 ? 1 : -1),
      });
    }
    return out;
  }

  /** 한 장마다. busy 면 아직 나는 것이 있다, changed 면 앞 장과 달라졌다(든 사람이 걸어 옮겨진 것은 세지 않는다). */
  step(): { busy: boolean; changed: boolean } {
    const now = this.options.now(), me = this.options.me();
    let busy = false, changed = this.dirty;
    this.dirty = false;
    for (const thing of [...this.things.values()]) {
      const { place } = thing;
      if (place.is === 'held') {
        // 들고 있는 사이에 주인이 그 소품을 지우거나 옮겼다: 손에서 사라진다. 남들의 화면에서도 든 채로 남지 않게 제자리라고 알린다.
        if (place.u === me && !this.options.known(thing.of)) { this.giveBack(thing); changed = true; this.dirty = false; }
        continue;
      }
      if (place.is === 'fall') {
        const age = now - place.since;
        if (age < 0) continue;
        if (!place.out) { place.out = true; this.rev++; }
        changed = true;
        if (age >= place.long) thing.place = { is: 'floor', at: place.end }; else busy = true;
        continue;
      }
      if (place.is !== 'air') continue;
      const age = (now - place.since) / 1000, { sounds, tracks: [track] } = place.result;
      for (; place.heard < sounds.length && sounds[place.heard].at <= age; place.heard++) {
        const { what, u, at } = sounds[place.heard];
        if (what === 'shake' && age - at < OFFICE_THINGS.late / 1000) this.options.hit(u);
      }
      changed = true;
      if (age >= track.to) thing.place = { is: 'floor', at: place.end }; else busy = true;
    }
    return { busy, changed };
  }

  // ─── 안쪽 ───

  private mineThing(): Thing | null {
    const me = this.options.me();
    for (const thing of this.things.values()) if (thing.place.is === 'held' && thing.place.u === me) return thing;
    return null;
  }

  /** u 가 든다. 집기 전 자리를 적어 둔다: 바닥(날던 것 · 떨어지는 것은 멈출 자리), 책상이면 null. 남의 손에서 넘어온 것이면 그 사람이 집기 전 자리다. */
  private hold(of: OfficeThingKey, u: string, since: number): void {
    const thing = this.things.get(officeThingId(of)), was = thing?.place, from = !was ? null : was.is === 'held' ? was.from : was.is === 'floor' ? was.at : was.end;
    const place: Place = { is: 'held', u, since, from };
    // 한 사람은 하나만 든다: 앞의 것을 놓은 소식을 못 들었으면 그것은 집기 전 자리로.
    for (const other of [...this.things.values()]) if (other !== thing && other.place.is === 'held' && other.place.u === u) this.letGo(other);
    if (thing) this.move(thing, place); else this.add(of, place);
  }

  private add(of: OfficeThingKey, place: Place): Thing {
    const thing: Thing = { of, place, touched: this.options.now() };
    this.things.set(officeThingId(of), thing);
    this.rested.delete(officeThingId(of));
    this.rev++; this.dirty = true;
    return thing;
  }

  private move(thing: Thing, place: Place): void {
    thing.place = place;
    thing.touched = this.options.now();
    this.rev++; this.dirty = true;
  }

  private rest(thing: Thing): void {
    const id = officeThingId(thing.of);
    this.things.delete(id);
    this.rested.set(id, this.options.now());
    this.rev++; this.dirty = true;
  }

  /** 든 사람이 어디에 놓았는지 모른다: 집기 전 자리로. 다음 목록이 바로 고치게 한다. */
  private letGo(thing: Thing): void {
    const { place } = thing;
    if (place.is !== 'held') return;
    if (place.from) this.move(thing, { is: 'floor', at: place.from }); else this.rest(thing);
    thing.touched = -Infinity;
    this.rested.delete(officeThingId(thing.of));
  }

  private laid(at: OfficeThingSpot): OfficeThingSpot { return this.options.lay?.(at) ?? at; }

  private fly(by: string, { x, z, i, near, power: p = 0 }: Extract<OfficeThingDeed, { a: 'toss' }>): OfficeThrowResult {
    const tune = p ? { ...OFFICE_THROW_THING, speed: OFFICE_THROW_THING.speed * (1 + .23 * p),
      air: flightTime(p), push: OFFICE_THROW_THING.push + .08 * p } : OFFICE_THROW_THING;
    return officeThrow(this.options.grid(), by, { v: 1, k: 't', to: THROWN, x, z, i, near }, tune);
  }

  private launch(thing: Thing, { i, e, power }: Extract<OfficeThingDeed, { a: 'toss' }>, result: OfficeThrowResult): void {
    this.move(thing, { is: 'air', since: this.options.now(), air: flightTime(power), result, i, end: { x: e[0], z: e[1] }, heard: 0 });
  }
}
