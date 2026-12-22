import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { officeHits, officeRoomAt, officeSegmentHits } from '../domain/officeGrid.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeCanStep } from '../domain/officePath.ts';
import { officeThrow, officeThrowAt, OFFICE_THROW } from '../domain/officeThrow.ts';
import type { OfficeThrowTrack } from '../domain/officeThrow.ts';
import type { FreezeWinner } from './clubRules.ts';

export const RUN = 0, ICE = 1, OUT = 2, CARRIED = 3, FLYING = 4;
export const FREEZE_MS = 60_000;
/** 시작하고 술래가 눈을 감고 세는 시간(ms, v1.175.0). 도망자는 그동안 흩어진다. 판의 1분은 그 뒤부터 센다. */
export const FREEZE_LEAD = 4000;
/** 정기 소식의 간격(ms). 얼음 · 땡 · 잡힘은 기다리지 않고 바로 나간다. */
export const FREEZE_BEAT = 450;
export type Point = { x: number; z: number };
export type Body = Point & { index: number; dir: OfficeFacing; walkT: number; moving: boolean };
type Launch = Point & { dir: OfficeFacing };
export type Player = Body & {
  status: typeof RUN | typeof ICE | typeof OUT | typeof CARRIED | typeof FLYING;
  since: number; safeUntil: number; ice: number; launch?: Launch;
};
export type Packet = { id: string; started: number; seq: number } & (
  | { type: 'walk'; pose: Body; ice: number }
  | { type: 'state'; players: Player[]; end: number; at: number });
export type Event = { who: number; kind: '얼음!' | '잡힘!' | '땡!' | '들기' | '던지기' };

/** 새 요청 번호는 재사용하지 않는다. 확인이 끊기면 마지막으로 확인한 번호로 돌아가
 * 나중에 걷는 신호가 유실된 얼음 요청을 다시 실행하지 않도록 한다. */
export class FreezeRequest {
  private issued = 0;
  private confirmed = 0;
  private started: number | null = null;
  private retries = 0;
  get waiting() { return this.started !== null; }
  get number() { return this.waiting ? this.issued : this.confirmed; }
  begin(now: number) {
    this.issued++;
    this.started = now;
    this.retries = 0;
  }
  accept(p: Player): boolean {
    if (this.waiting && p.ice < this.issued && p.status !== OUT) return false;
    this.started = null;
    this.confirmed = p.ice;
    this.issued = Math.max(this.issued, p.ice);
    return true;
  }
  poll(now: number) {
    if (this.started === null) return null;
    const age = now - this.started;
    if (age >= 4200) {
      this.started = null;
      return 'timeout';
    }
    if (age >= [650, 1450, 2600][this.retries]) {
      this.retries++;
      return 'retry';
    }
    return age >= 1200 ? 'waiting' : null;
  }
}

/**
 * 얼음땡 판의 순서(v1.170.0): 술래가 0번, 나머지는 방의 참가 순서 그대로다. 판의 계산(all[0] 이 술래)과 출발 자리 · 방장의 판 소식(9)의
 * 사람 순서가 모두 이 순서다. 술래가 방장이면(없으면) 방의 순서와 같다 — 옛 앱(v1.169.0 이하)과 같은 판이다.
 */
export function freezeLineup<T extends { id: string }>(players: readonly T[], hunter: string | undefined): T[] {
  const at = hunter ? players.findIndex((p) => p.id === hunter) : -1;
  return at <= 0 ? players.slice() : [players[at], ...players.slice(0, at), ...players.slice(at + 1)];
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const starts = [[.5,9.5],[6,9.5],[-5,9.5],[1,1.5],[8,4],[-2,1],[12,10],[-7,-2]];
const steps = [[0,-1],[1,0],[0,1],[-1,0]];

/** 문으로 이어진 가장 넓은 실내에서 전원의 자리를 한 번에 정한다. 같은 배치와 인원은 모든 PC에서 같은 순서다. */
export function freezeStarts(grid: OfficeGrid, count: number): Point[] | null {
  if (!Number.isInteger(count) || count < 2 || count > starts.length) return null;
  const available = grid.walkable.slice();
  let floor: Point[] = [];
  for (let i = 0; i < available.length; i++) {
    if (!available[i] || grid.rooms[grid.cells[i]]?.kind === 'terrace') continue;
    const area: Point[] = [], queue = [i];
    available[i] = 0;
    for (let j = 0; j < queue.length; j++) {
      const cell = queue[j], x = grid.x0 + cell % grid.w, z = grid.z0 + Math.floor(cell / grid.w);
      area.push({ x:x + .5, z:z + .5 });
      for (const [dx,dz] of steps) {
        const next = cell + dx + dz * grid.w;
        if (!available[next] || grid.rooms[grid.cells[next]]?.kind === 'terrace' || !officeCanStep(grid,x,z,dx,dz)) continue;
        available[next] = 0;
        queue.push(next);
      }
    }
    if (area.length > floor.length) floor = area;
  }
  if (floor.length < count) return null;
  // 본래 시작점과 가까운 곳을 선호한다. 좁아도 서로 다른 칸 중심은 1칸 이상 떨어져 태그 거리(0.78) 밖이다.
  const chosen: Point[] = [];
  for (const [x,z] of starts.slice(0,count)) {
    let best = -1, clearance = -1, offset = Infinity;
    for (let i = 0; i < floor.length; i++) {
      const p = floor[i];
      let space = chosen.length ? Math.min(1, distance(p,chosen[0]) / 4) : 1;
      for (let j = 1; j < chosen.length; j++) space = Math.min(space, distance(p,chosen[j]) / 2.5);
      const d = Math.hypot(x-p.x,z-p.z);
      if (space > clearance || (space === clearance && d < offset)) {
        best = i; clearance = space; offset = d;
      }
    }
    chosen.push(floor.splice(best,1)[0]);
  }
  return chosen;
}
export function contact(grid: OfficeGrid, a: Point, b: Point, radius: number) {
  return distance(a, b) <= radius && !officeSegmentHits(grid, a.x, a.z, b.x, b.z);
}
export function body(index: number, actor: Omit<Body, 'index'>): Body {
  const { x, z, dir, walkT, moving } = actor;
  return { index, x, z, dir, walkT, moving };
}
export function spawn(at: Point, index: number): Player {
  return { ...at, index, moving: false, walkT: 0, dir: 'D', status: RUN, since: 0, safeUntil: 0, ice: 0 };
}
export function isIndoor(grid: OfficeGrid, p: Point) {
  const room = grid.rooms[officeRoomAt(grid, Math.floor(p.x), Math.floor(p.z))];
  return !!room && room.kind !== 'terrace' && !officeHits(grid, p.x, p.z);
}
/** 통신은 소수 둘째 자리까지다. 가구 끝에서 반올림으로 겹친 경우에만 반 칸 눈금 이내로 되돌린다. */
export function acceptSpot(grid: OfficeGrid, p: Point): boolean {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
  if (isIndoor(grid, p)) return true;
  const delta = 0.005001;
  for (const dx of [0, -delta, delta]) for (const dz of [0, -delta, delta]) {
    if (!dx && !dz) continue;
    const x = p.x + dx, z = p.z + dz;
    if (isIndoor(grid, { x, z })) {
      p.x = x; p.z = z;
      return true;
    }
  }
  return false;
}
function stop(p: Player, status: Player['status'], now: number) {
  p.status = status;
  p.since = now;
  p.moving = false;
  p.walkT = 0;
  delete p.launch;
}
/** 얼음은 도망자가 직접 선택한다. 이미 잡히거나 들린 뒤에는 이전 요청이 와도 무효다. */
export function freeze(p: Player, now: number): Event | null {
  if (!p.index || p.status !== RUN) return null;
  stop(p, ICE, now);
  return { who: p.index, kind: '얼음!' };
}
export function targetOf(grid: OfficeGrid, all: Player[]): number {
  const held = all.find(p => p.status === CARRIED);
  if (held) return held.index;
  let nearest = -1, reach = 1.23;
  for (const p of all) {
    if (p.status !== ICE || !contact(grid, all[0], p, reach)) continue;
    nearest = p.index;
    reach = distance(all[0], p);
  }
  return nearest;
}
export function liftOrThrow(grid: OfficeGrid, all: Player[], to: number, now: number): Event | null {
  if (to <= 0 || targetOf(grid, all) !== to) return null;
  const p = all[to], { x, z, dir } = all[0];
  if (p.status === CARRIED) {
    stop(p, FLYING, now);
    p.launch = { x, z, dir };
    return { who: to, kind: '던지기' };
  }
  stop(p, CARRIED, now);
  Object.assign(p, { x, z, dir });
  return { who: to, kind: '들기' };
}

// 사무실 던지기와 같은 벽 반동·감속. 다른 사람은 밀치지 않는다.
const vectors: Record<OfficeFacing, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const tracks = new WeakMap<Launch, OfficeThrowTrack>();
function trackFor(grid: OfficeGrid, launch: Launch) {
  const old = tracks.get(launch);
  if (old) return old;
  const { x, z, dir } = launch;
  const track = officeThrow(grid, 'hunter', { v: 1, k: 't', to: 'ice', x, z, i: vectors[dir], near: [] }).tracks[0];
  tracks.set(launch, track);
  return track;
}
/** 발사 지점과 시각만으로 각 화면이 중간 장면을 그린다. 높이는 손에서 출발해 중력으로 떨어진다. */
export function flightAt(grid: OfficeGrid, p: Player, now: number) {
  const launch = p.launch!, track = trackFor(grid, launch);
  const t = Math.max(0, (now - p.since) / 1000), at = officeThrowAt(track, t);
  const duration = OFFICE_THROW.air;
  const lift = Math.max(0, (1 - t / duration) * (1.48 + 4 * t));
  const roll = Math.sin(Math.min(1, t / duration) * Math.PI) * (launch.dir === 'L' ? 0.32 : -0.32);
  return { x: at.x, z: at.z, lift, roll, landed: t >= Math.max(track.to, duration) };
}

/** 술래 접촉은 탈락이다. 얼음은 살아 있는 동료가 직접 닿아야만 풀린다. */
export function stepFreeze(grid: OfficeGrid, all: Player[], now: number) {
  const events: Event[] = [];
  const hunter = all[0];
  for (const p of all) {
    if (!p.index) continue;
    if (p.status === CARRIED) {
      p.x = hunter.x; p.z = hunter.z; p.dir = hunter.dir;
    } else if (p.status === FLYING && p.launch) {
      const at = flightAt(grid, p, now);
      if (isIndoor(grid, at)) {
        p.x = at.x; p.z = at.z;
        if (at.landed) stop(p, ICE, now);
      } else stop(p, ICE, now);
    } else if (p.status === RUN && p.safeUntil <= now && contact(grid, hunter, p, 0.78)) {
      stop(p, OUT, now);
      events.push({ who: p.index, kind: '잡힘!' });
    }
  }
  const helpers = all.filter(p => p.index && p.status === RUN);
  for (const p of all) {
    if (p.status !== ICE || !helpers.some(friend => contact(grid, p, friend, 0.78))) continue;
    stop(p, RUN, now);
    p.safeUntil = Math.max(p.safeUntil, now + 1400);
    events.push({ who: p.index, kind: '땡!' });
  }
  return events;
}
/** 판이 끝났으면 이긴 쪽과 그 글. 이긴 쪽은 글의 앞머리로 가르지 않도록 값으로 따로 준다(방이 쓰는 것은 이 값이다). */
export function freezeOutcome(all: Player[], timeLeft: number): { winner: FreezeWinner; text: string } | null {
  const free = all.slice(1).filter(p => p.status === RUN).length;
  if (!free) return { winner: 'hunter', text: all.slice(1).every(p => p.status === OUT)
    ? '술래 승리! 도망자를 모두 잡았어요.'
    : '술래 승리! 얼음을 풀어 줄 도망자가 남지 않았어요.' };
  if (timeLeft <= 0) return { winner: 'runners', text: '도망자 승리! ' + free + '명이 끝까지 달렸어요.' };
  return null;
}
export function freezeResult(all: Player[], timeLeft: number) {
  return freezeOutcome(all, timeLeft)?.text ?? '';
}
