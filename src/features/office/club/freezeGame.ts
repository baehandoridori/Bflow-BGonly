import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { officeHits, officeNearestFree, officeRoomAt, officeSegmentHits } from '../domain/officeGrid.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeCanStep } from '../domain/officePath.ts';
import { officeThrow, officeThrowAt, OFFICE_THROW } from '../domain/officeThrow.ts';
import type { OfficeThrowTrack, OfficeThrowTune } from '../domain/officeThrow.ts';
import { officeFlushPose } from '../domain/officeFlush.ts';
import type { OfficeSink } from '../domain/officeFlush.ts';
import { officeFacingFrom } from '../domain/officeMove.ts';
import type { FreezeWinner } from './clubRules.ts';

/** SLIDE 는 술래가 밀어 미끄러지는 얼음, PIPE 는 변기로 뛰어들어 다른 곳으로 솟는 중(둘은 기믹이 있는 판에만 — v1.177.0). */
export const RUN = 0, ICE = 1, OUT = 2, CARRIED = 3, FLYING = 4, SLIDE = 5, PIPE = 6;
export const FREEZE_MS = 60_000;
/** 시작하고 술래가 눈을 감고 세는 시간(ms, v1.175.0). 도망자는 그동안 흩어진다. 판의 1분은 그 뒤부터 센다. */
export const FREEZE_LEAD = 4000;
/** 정기 소식의 간격(ms). 얼음 · 땡 · 잡힘은 기다리지 않고 바로 나간다. */
export const FREEZE_BEAT = 450;
export type Point = { x: number; z: number };
export type Body = Point & { index: number; dir: OfficeFacing; walkT: number; moving: boolean };
type Launch = Point & { dir: OfficeFacing };
export type Player = Body & {
  status: typeof RUN | typeof ICE | typeof OUT | typeof CARRIED | typeof FLYING | typeof SLIDE | typeof PIPE;
  since: number; safeUntil: number; ice: number; launch?: Launch;
  /** 한 판에 한 번 쓰는 것을 썼나(DASHED · PIPED). */
  used: number;
  /** 방장의 화면에만: 곁의 얼음이 풀려 덩달아 풀릴 때 · 유령이 다시 구름을 뿌릴 수 있는 때. */
  thawAt?: number; puffAt?: number;
};
/**
 * 기믹(v1.177.0). 모두가 새 앱인 방에서만 켠다(ClubRoom.tricks) — 꺼진 판의 규칙과 소식은 v1.176.0 과 한 글자도 다르지 않다.
 * 판정은 모두 방장이 하고, 하고 싶은 일은 F 와 같은 요청 번호에 무엇(ACT)을 붙여 청한다.
 */
export const DASHED = 1, PIPED = 2;
export const ACT = { main: 0, dash: 1, dive: 2, push: 3, puff: 4 } as const;
export type Act = typeof ACT[keyof typeof ACT];
export const TRICK = {
  /** 방구 가속: 튀어 나가는 시간. 구름이 남아 있는 시간과 넓이(칸), 술래가 콜록거리는 시간과 그 뒤로 다시 걸리지 않는 시간. */
  dash: 450, stink: 6000, radius: 1.15, cough: 2000, relief: 2500,
  /** 잡힌 뒤 유령으로 일어나기까지, 유령이 구름을 다시 뿌리기까지. */
  ghost: 1300, puff: 9000,
  /** 변기로 뛰어들어 솟기까지, 그 변기가 막혀 있는 시간, 던져 넣은 사람이 빨려 내려가는 시간. */
  pipe: 2100, clog: 30_000, dunk: 1500,
  /** 나란한 얼음으로 치는 거리(칸)와 하나씩 풀리는 간격. */
  domino: 1.3, ripple: 130,
  /** 불이 꺼지는 때(남은 초). */
  dark: 10,
} as const;
export const SMOG = 0, GHOST_SMOG = 1, CLOG = 2;
/** 바닥에 남은 것: 도망자의 구름 · 유령의 구름 · 막힌 변기(자리는 그 변기의 가운데). */
export type Mark = Point & { kind: typeof SMOG | typeof GHOST_SMOG | typeof CLOG; at: number };
/** slow: 술래가 이때까지 콜록거린다(달리지 못한다). */
export type Tricks = { marks: Mark[]; slow: number };
/** 통로에 실을 수 있는 자국의 수. 넘치면 오래된 구름부터 버린다. */
export const MARKS_MAX = 9;
export type Packet = { id: string; started: number; seq: number } & (
  | { type: 'walk'; pose: Body; ice: number; act?: number }
  | ({ type: 'state'; players: Player[]; end: number; at: number } & Partial<Tricks>));
export type Event = { who: number; kind: '얼음!' | '잡힘!' | '땡!' | '들기' | '던지기' | '뿡!' | '콜록!' | '밀기' | '놓침!' | '변기로!' | '푸하!' | '퐁당!' };

/** 새 요청 번호는 재사용하지 않는다. 확인이 끊기면 마지막으로 확인한 번호로 돌아가
 * 나중에 걷는 신호가 유실된 얼음 요청을 다시 실행하지 않도록 한다. */
export class FreezeRequest {
  private issued = 0;
  private confirmed = 0;
  private started: number | null = null;
  private retries = 0;
  private ghost = false;
  get waiting() { return this.started !== null; }
  get number() { return this.waiting ? this.issued : this.confirmed; }
  /** ghost: 탈락한 뒤 유령으로 청한 일. 탈락해도 답을 기다린다(산 채로 청한 일은 탈락하면 버린다). */
  begin(now: number, ghost = false) {
    this.issued++;
    this.ghost = ghost;
    this.started = now;
    this.retries = 0;
  }
  accept(p: Player): boolean {
    if (this.waiting && p.ice < this.issued && (p.status !== OUT || this.ghost)) return false;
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
  return { ...at, index, moving: false, walkT: 0, dir: 'D', status: RUN, since: 0, safeUntil: 0, ice: 0, used: 0 };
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
  delete p.thawAt;
}
/** 스스로 돌아다니는가: 뛰는 도망자, 그리고 기믹이 있는 판에서 유령이 된 사람. */
export function roams(p: Player, now: number, tricks: boolean) {
  return p.status === RUN || (tricks && p.status === OUT && now - p.since >= TRICK.ghost);
}
/** 통로가 적는 만큼만 남긴다 — 방장과 참가자가 같은 자리에서 던져야 같은 곳(변기)에 빠진다. */
const round = (v: number) => Math.round(v * 100) / 100 + 0;
const launched = (at: Point, dir: OfficeFacing): Launch => ({ x: round(at.x), z: round(at.z), dir });
export const middle = (s: OfficeSink): Point => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 });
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
export function liftOrThrow(grid: OfficeGrid, all: Player[], to: number, now: number, sinks: readonly OfficeSink[] = []): Event | null {
  if (to <= 0 || targetOf(grid, all) !== to) return null;
  const p = all[to], { x, z, dir } = all[0];
  if (p.status === CARRIED) {
    const launch = throwAim(grid, all[0], sinks);
    stop(p, FLYING, now);
    p.launch = launch;
    return { who: to, kind: '던지기' };
  }
  stop(p, CARRIED, now);
  Object.assign(p, { x, z, dir });
  return { who: to, kind: '들기' };
}

// 사무실 던지기와 같은 벽 반동·감속. 다른 사람은 밀치지 않는다.
const vectors: Record<OfficeFacing, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const tracks = new WeakMap<Launch, OfficeThrowTrack>();
/** 밀린 얼음: 뜨지 않고 바닥을 길게 미끄러진다(막힘이 없으면 일곱 칸쯤). 벽 반동은 던지기와 같다. */
const SLIDE_TUNE: OfficeThrowTune = { ...OFFICE_THROW, speed: 8.5, air: 0, hand: 0, dragGround: 0.9905, longest: 2.4 };
function throwTrack(grid: OfficeGrid, { x, z, dir }: Launch, sinks: readonly OfficeSink[], slide = false) {
  return officeThrow(grid, 'hunter', { v: 1, k: 't', to: 'ice', x, z, i: vectors[dir], near: [] }, slide ? SLIDE_TUNE : OFFICE_THROW, slide ? [] : sinks).tracks[0];
}
function trackFor(grid: OfficeGrid, launch: Launch, sinks: readonly OfficeSink[], slide: boolean) {
  const old = tracks.get(launch);
  if (old) return old;
  const track = throwTrack(grid, launch, sinks, slide);
  tracks.set(launch, track);
  return track;
}
const opposite: Record<OfficeFacing, OfficeFacing> = { U: 'D', D: 'U', L: 'R', R: 'L' };
/**
 * 던질 자리와 쪽. 보는 쪽 그대로 던지되, 변기가 바로 곁(2.2칸)이면 구멍에 맞춰 준다 — 네 쪽으로만 던질 수 있어서 반 칸만 비켜 서도
 * 빗나가기 때문이다. 등진 변기로는 맞추지 않는다.
 */
export function throwAim(grid: OfficeGrid, hunter: Launch, sinks: readonly OfficeSink[]): Launch {
  const straight = launched(hunter, hunter.dir);
  if (!sinks.length || throwTrack(grid, straight, sinks).sunk) return straight;
  for (const sink of sinks) {
    const hole = middle(sink);
    if (distance(hunter, hole) > 2.2) continue;
    for (const dir of [hunter.dir, 'U', 'D', 'L', 'R'] as OfficeFacing[]) {
      if (dir === opposite[hunter.dir]) continue;
      const at = dir === 'U' || dir === 'D' ? { x: hole.x, z: hunter.z } : { x: hunter.x, z: hole.z };
      if (distance(at, hunter) > .9 || officeHits(grid, at.x, at.z) || officeSegmentHits(grid, hunter.x, hunter.z, at.x, at.z)) continue;
      const launch = launched(at, dir);
      if (throwTrack(grid, launch, sinks).sunk) return launch;
    }
  }
  return straight;
}
/** 지금 던지면 변기에 빠지는가(단추의 글). */
export const aimsAtToilet = (grid: OfficeGrid, hunter: Launch, sinks: readonly OfficeSink[]) =>
  sinks.length > 0 && !!throwTrack(grid, throwAim(grid, hunter, sinks), sinks).sunk;

/** 변기에 빠지는 장면은 사무실의 것(officeFlushPose)을 조금 빨리 돌린다 — 한 판이 1분이다. */
export const FLUSH_RATE = 1.5;
/**
 * 발사 지점과 시각만으로 각 화면이 중간 장면을 그린다. 높이는 손에서 출발해 중력으로 떨어진다.
 * landed 면 이 장면이 끝났다: 바닥이면 다시 얼음이고, sunk(변기의 id)면 탈락이다.
 */
export function flightAt(grid: OfficeGrid, p: Player, now: number, sinks: readonly OfficeSink[] = [], reduce = false):
  Point & { lift: number; roll: number; landed: boolean; sunk?: string; sunkFor?: number; dir?: OfficeFacing; small?: number; gone?: boolean } {
  const launch = p.launch!, slide = p.status === SLIDE, track = trackFor(grid, launch, sinks, slide);
  const t = Math.max(0, (now - p.since) / 1000), at = officeThrowAt(track, t);
  if (slide) return { x: at.x, z: at.z, lift: 0, roll: reduce ? 0 : Math.sin(t * 8) * .016 * at.speed, landed: t >= track.to };
  const hole = track.sunk ? sinks.find((s) => s.id === track.sunk) : undefined;
  if (track.sunk && t >= track.to) {
    const sunkFor = (t - track.to) * 1000;
    const pose = officeFlushPose({ ...track.end, roll: 0 }, hole ? middle(hole) : track.end, sunkFor / 1000 * FLUSH_RATE, reduce);
    return { x: pose.x, z: pose.z, lift: pose.lift, roll: pose.roll, dir: pose.dir, small: pose.small, gone: pose.gone, landed: sunkFor >= TRICK.dunk, sunk: track.sunk, sunkFor };
  }
  const duration = OFFICE_THROW.air;
  const lift = Math.max(0, (1 - t / duration) * (1.48 + 4 * t));
  const roll = Math.sin(Math.min(1, t / duration) * Math.PI) * (launch.dir === 'L' ? 0.32 : -0.32);
  return { x: at.x, z: at.z, lift, roll, landed: t >= Math.max(track.to, duration) };
}
/** 변기로 뛰어든 사람: 구멍(launch)으로 빨려 들었다가 나올 자리(p)에서 물과 함께 솟는다. out 은 솟기 시작한 뒤의 ms(그 전에는 음수). */
export function pipeAt(p: Player, now: number, reduce = false) {
  const t = Math.max(0, now - p.since), hole = p.launch ?? p, up = TRICK.dunk, out = t - up;
  if (out < 0) return { ...officeFlushPose({ x: hole.x, z: hole.z + .55, roll: 0 }, hole, t / 1000 * FLUSH_RATE, reduce), out };
  const u = Math.min(1, out / (TRICK.pipe - up));
  return { x: p.x, z: p.z, dir: 'D' as OfficeFacing, moving: false, walkT: 0, lift: (reduce ? .3 : 1.25) * 4 * u * (1 - u),
    roll: reduce ? 0 : Math.PI * 2 * u, small: Math.min(1, .35 + u * 1.5), gone: false, streetFall: false, out };
}

const clouds = (tricks: Tricks) => tricks.marks.filter((m) => m.kind !== CLOG);
function leave(tricks: Tricks, mark: Mark) {
  tricks.marks.push(mark);
  while (tricks.marks.length > MARKS_MAX) {
    const old = tricks.marks.findIndex((m) => m.kind !== CLOG);
    tricks.marks.splice(Math.max(0, old), 1);
  }
}
/** 뛰어들 수 있을 만큼 가까운 변기. clogged 면 누가 막 써서 막혀 있다. */
export function toiletNear(p: Point, sinks: readonly OfficeSink[], marks: readonly Mark[], now: number): { sink: OfficeSink; clogged: boolean } | null {
  let best: OfficeSink | null = null, reach = .85;
  for (const s of sinks) {
    const d = Math.hypot(Math.max(s.x0 - p.x, 0, p.x - s.x1), Math.max(s.z0 - p.z, 0, p.z - s.z1));
    if (d <= reach) { best = s; reach = d; }
  }
  return best && { sink: best, clogged: isClogged(best, marks, now) };
}
const isClogged = (s: OfficeSink, marks: readonly Mark[], now: number) =>
  marks.some((m) => m.kind === CLOG && now - m.at < TRICK.clog && distance(m, middle(s)) < .3);
/** 솟아날 자리: 막히지 않은 다른 변기 가운데 술래에게서 가장 먼 것의 앞, 없으면 입구(door), 그것도 안 되면 뛰어든 자리. */
export function pipeExit(grid: OfficeGrid, all: Player[], p: Point, from: OfficeSink, sinks: readonly OfficeSink[], marks: readonly Mark[], door: Point | null, now: number): Point {
  const others = sinks.filter((s) => s !== from && !isClogged(s, marks, now)).map(middle).sort((a, b) => distance(b, all[0]) - distance(a, all[0]));
  for (const at of door ? [...others, door] : others) {
    const spot = officeNearestFree(grid, at.x, at.z);
    if (spot && isIndoor(grid, spot) && distance(spot, at) < 3) return spot;
  }
  return { x: p.x, z: p.z };
}
/** 누가 무엇을 하겠다고 했다(방장의 판에서만 부른다). 할 수 없으면 null — 요청 번호는 부르는 쪽이 이미 올렸다. */
export function perform(grid: OfficeGrid, all: Player[], i: number, what: number, now: number, tricks: Tricks | null, sinks: readonly OfficeSink[] = [], door: Point | null = null): Event | null {
  const p = all[i];
  if (what === ACT.main || !tricks) return what !== ACT.main ? null : i === 0 ? liftOrThrow(grid, all, targetOf(grid, all), now, tricks ? sinks : []) : freeze(p, now);
  if (what === ACT.push) {
    const to = i === 0 ? targetOf(grid, all) : -1;
    if (to <= 0 || all[to].status !== ICE) return null;
    const ice = all[to], dir = distance(p, ice) < .05 ? p.dir : officeFacingFrom(ice.x - p.x, ice.z - p.z);
    stop(ice, SLIDE, now);
    ice.launch = launched(ice, dir);
    return { who: to, kind: '밀기' };
  }
  if (!i) return null;
  if (what === ACT.dash && p.status === RUN && !(p.used & DASHED)) {
    p.used |= DASHED;
    leave(tricks, { kind: SMOG, x: round(p.x), z: round(p.z), at: now });
    return { who: i, kind: '뿡!' };
  }
  if (what === ACT.puff && p.status === OUT && roams(p, now, true) && now >= (p.puffAt ?? 0)) {
    // 유령의 화면은 자기 시계로 센다. 소식이 조금 일찍 닿아도 버리지 않는다.
    p.puffAt = now + TRICK.puff - 700;
    leave(tricks, { kind: GHOST_SMOG, x: round(p.x), z: round(p.z), at: now });
    return null;
  }
  if (what === ACT.dive && p.status === RUN && !(p.used & PIPED)) {
    const near = toiletNear(p, sinks, tricks.marks, now);
    if (!near || near.clogged) return null;
    const hole = middle(near.sink), exit = pipeExit(grid, all, p, near.sink, sinks, tricks.marks, door, now);
    stop(p, PIPE, now);
    p.used |= PIPED;
    p.launch = launched(hole, 'D');
    p.x = exit.x; p.z = exit.z; p.dir = 'D';
    leave(tricks, { kind: CLOG, x: round(hole.x), z: round(hole.z), at: now });
    return { who: i, kind: '변기로!' };
  }
  return null;
}
/** 방장이 알려 온 모습이 앞과 달라졌을 때 무슨 일이 있었던 것인가. */
export function eventOf(prev: Player, next: Player): Event | null {
  const who = next.index;
  if (!who) return null;
  if (prev.status === next.status) return (next.used & DASHED) && !(prev.used & DASHED) ? { who, kind: '뿡!' } : null;
  switch (next.status) {
    case OUT: return { who, kind: prev.status === FLYING ? '퐁당!' : '잡힘!' };
    case CARRIED: return { who, kind: '들기' };
    case FLYING: return { who, kind: '던지기' };
    case SLIDE: return { who, kind: '밀기' };
    case PIPE: return { who, kind: '변기로!' };
    case ICE: return prev.status === RUN ? { who, kind: '얼음!' } : prev.status === CARRIED ? { who, kind: '놓침!' } : null;
    default: return prev.status === OUT ? null : { who, kind: prev.status === PIPE ? '푸하!' : '땡!' };
  }
}

/**
 * 술래 접촉은 탈락이다. 얼음은 살아 있는 동료가 직접 닿아야만 풀린다.
 * 기믹이 있는 판(tricks): 얼음을 든 술래는 손이 없어 잡지 못하고 도망자가 닿으면 떨어뜨린다 · 변기에 던져 넣은 얼음은 탈락이다 · 미끄러지는
 * 얼음도 동료에 닿으면 풀린다 · 풀린 얼음 곁의 얼음은 차례로 따라 풀린다 · 구름을 밟은 술래는 콜록거린다.
 */
export function stepFreeze(grid: OfficeGrid, all: Player[], now: number, tricks: Tricks | null = null, sinks: readonly OfficeSink[] = []) {
  const events: Event[] = [];
  const hunter = all[0];
  // 들린 얼음은 이 걸음의 처음에 정한다: 둘이 한꺼번에 구하러 와도 둘 다 산다.
  const held = tricks ? all.find(q => q.status === CARRIED) : undefined;
  for (const p of all) {
    if (!p.index) continue;
    if (p.status === CARRIED) {
      p.x = hunter.x; p.z = hunter.z; p.dir = hunter.dir;
    } else if ((p.status === FLYING || p.status === SLIDE) && p.launch) {
      const at = flightAt(grid, p, now, tricks ? sinks : []);
      if (at.sunk) {
        if (!at.landed) continue;
        const spot = officeNearestFree(grid, at.x, at.z);
        if (spot && isIndoor(grid, spot)) { p.x = spot.x; p.z = spot.z; }
        stop(p, OUT, now);
        events.push({ who: p.index, kind: '퐁당!' });
      } else if (isIndoor(grid, at)) {
        p.x = at.x; p.z = at.z;
        if (at.landed) stop(p, ICE, now);
      } else stop(p, ICE, now);
    } else if (p.status === PIPE) {
      if (now - p.since < TRICK.pipe) continue;
      stop(p, RUN, now);
      p.safeUntil = now + 1200;
      events.push({ who: p.index, kind: '푸하!' });
    } else if (p.status === RUN && p.safeUntil <= now && contact(grid, hunter, p, 0.78)) {
      if (held) {
        p.safeUntil = now + 1400;
        if (held.status !== CARRIED) continue;
        held.x = hunter.x; held.z = hunter.z;
        stop(held, ICE, now);
        events.push({ who: held.index, kind: '놓침!' });
        continue;
      }
      stop(p, OUT, now);
      events.push({ who: p.index, kind: '잡힘!' });
    }
  }
  const helpers = all.filter(p => p.index && p.status === RUN);
  for (const p of all) {
    if (p.status !== ICE && p.status !== SLIDE) continue;
    // 기믹이 있는 판에서는 막 언(떨어진) 얼음이 0.35초는 얼어 있다 — 얼음이 된 것도, 떨어뜨린 것도 보이게.
    const touched = !(tricks && now - p.since < 350) && helpers.some(friend => contact(grid, p, friend, 0.78));
    if (!touched && !(p.thawAt !== undefined && p.thawAt <= now)) continue;
    stop(p, RUN, now);
    p.safeUntil = Math.max(p.safeUntil, now + 1400);
    events.push({ who: p.index, kind: '땡!' });
    if (tricks) for (const q of all) if (q.status === ICE && q.thawAt === undefined && contact(grid, p, q, TRICK.domino)) q.thawAt = now + TRICK.ripple;
  }
  if (tricks) {
    tricks.marks = tricks.marks.filter(m => now - m.at < (m.kind === CLOG ? TRICK.clog : TRICK.stink));
    if (now >= tricks.slow + TRICK.relief && clouds(tricks).some(m => contact(grid, hunter, m, TRICK.radius))) {
      tricks.slow = now + TRICK.cough;
      events.push({ who: 0, kind: '콜록!' });
    }
  }
  return events;
}
/** 판이 끝났으면 이긴 쪽과 그 글. 이긴 쪽은 글의 앞머리로 가르지 않도록 값으로 따로 준다(방이 쓰는 것은 이 값이다). */
export function freezeOutcome(all: Player[], timeLeft: number): { winner: FreezeWinner; text: string } | null {
  const free = all.slice(1).filter(p => p.status === RUN || p.status === PIPE).length;
  if (!free) return { winner: 'hunter', text: all.slice(1).every(p => p.status === OUT)
    ? '술래 승리! 도망자를 모두 잡았어요.'
    : '술래 승리! 얼음을 풀어 줄 도망자가 남지 않았어요.' };
  if (timeLeft <= 0) return { winner: 'runners', text: '도망자 승리! ' + free + '명이 끝까지 달렸어요.' };
  return null;
}
export function freezeResult(all: Player[], timeLeft: number) {
  return freezeOutcome(all, timeLeft)?.text ?? '';
}
