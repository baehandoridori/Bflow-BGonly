/**
 * 남의 걷기 — 내가 움직인 것을 언제 알리고(OfficeMoveReporter), 받은 것으로 다른 사람을 어떻게 걷게 하는지(OfficeRemote). three 도 DOM 도
 * 통로도 모른다: 안에서 나가는 것은 OfficeLiveMove 하나, 밖에서 들어오는 것도 그것 하나다(모양은 shared/officeLive.ts).
 *
 * 자리를 되풀이해 보내지 않는다. 보내는 것은 '하는 일'(이 방향으로 · 저기로 · 섰다 · 앉았다)이고, 받는 쪽이 **같은 계산**(officeMove.ts 의
 * stepOfficeWalker · sendOfficeWalker — 빠르기 · 벽 · 가구 · 길 찾기)으로 그 사람을 걷게 한다. 소식마다 그때의 자리가 함께 오므로, 하나를
 * 놓치거나 늦게 받아도 다음 소식에서 맞는다.
 */
import type { OfficeProp, OfficeSpawn } from '../../../shared/officeLayout.ts';
import { OFFICE_LIVE_V } from '../../../shared/officeLive.ts';
import type { OfficeLiveMove, OfficeLivePerson } from '../../../shared/officeLive.ts';
import { officeFurniture } from './officeFurniture.ts';
import type { OfficeSeat } from './officeFurniture.ts';
import { officeCellWalkable, officeHits, officeSameRoom } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { OFFICE_RUN_SPEED, OFFICE_STRIDE, OFFICE_WALK_SPEED, createOfficeWalker, officeFacingFrom, officeMoveAxis, rerouteOfficeWalker, sendOfficeWalker, stepOfficeWalker } from './officeMove.ts';
import type { OfficeMoveInput, OfficeWalker } from './officeMove.ts';
import { officeCanStep } from './officePath.ts';

export const OFFICE_REMOTE = {
  /**
   * 받은 자리와 그려 둔 자리의 차이를 없애는 시간(초). 이보다 멀면(칸) 걸어간 척하지 않고 바로 옮긴다.
   * 보내는 쪽이 소식을 모으므로(OFFICE_LIVE.gather) 한 번에 고칠 것이 조금 커졌다 — 0.15 이면 가끔 제 빠르기의 두 배 넘게 튀어 보인다.
   */
  settle: 0.2, jump: 1.5,
  /** 걷는다는 소식 뒤로 이만큼(초) 아무 말이 없으면 그 자리에 세운다. */
  silence: 12,
  /** 보내는 쪽: 같은 일을 이어서 하는데 자리가 정말 옮겨지고 있으면 이만큼(ms)마다 한 번 더 알린다(12초에 걸려 길 한가운데 서지 않게). */
  again: 10_000,
  /** 받는 쪽이 걷는 계산을 나누는 시간(초). 벽에 얼마나 다가가 서는지가 한 장의 길이에 달려 있어서, 창이 뒤에 있어 드물게 그려도 같은 자리에 선다. */
  stride: OFFICE_STRIDE,
  /** 들어오는 자리를 나누는 범위: 시작 자리에서 이만큼(칸) 안. */
  entry: 2,
} as const;

// ─── 보내는 쪽 ───

/** 무대의 지금: 내 걷기, 누르고 있는 방향(세계의 방향), 앉은 자리. 한 장의 걷기를 계산한 **뒤의** 값이다. */
export interface OfficeMoveState { walker: Pick<OfficeWalker, 'x' | 'z' | 'dir' | 'path' | 'goal' | 'speed'>; input: OfficeMoveInput; seat: string | null; boost?: number; running?: boolean }
export const officeBoost = (tier = 0) => 1 + tier * 0.28;

/** 좌표는 소수 둘째 자리까지. 끝의 + 0 은 -0 을 없앤다. */
const spot = (value: number): number => Math.round(value * 100) / 100 + 0;
/** 한 장에 가는 것보다 크게 옮겨졌으면(다른 공간으로 가는 문을 지났다 · 빈칸으로 빠져나왔다) 걸은 것이 아니다. 한 장(0.1초까지)에 걸으면 0.36칸, 달리면 0.63칸이다. */
const LEAP = 0.7;

/** 앉았거나 선 채의 지금. */
function restingMove({ walker, seat }: Omit<OfficeMoveState, 'input'>): OfficeLiveMove {
  const at = { v: OFFICE_LIVE_V as 1, x: spot(walker.x), z: spot(walker.z) };
  return seat === null ? { ...at, k: 's', d: walker.dir } : { ...at, k: 'c', d: walker.dir, p: seat };
}

/** 통로는 기존 8방향 그대로다. 22.5도 경계에서 흔들려도 앞서 알린 방향에서 약 26.6도까지는 유지한다. */
function liveHeading(x: number, z: number, told: OfficeLiveMove | null): [number, number] {
  if (told?.k === 'g') {
    const [dx, dz] = told.i;
    if (Math.abs(x * dz - z * dx) * 2 < x * dx + z * dz) return told.i;
  }
  const edge = Math.SQRT2 - 1;
  return [Math.abs(x) <= edge * Math.abs(z) ? 0 : Math.sign(x), Math.abs(z) <= edge * Math.abs(x) ? 0 : Math.sign(z)];
}

function moveOf(state: OfficeMoveState, told: OfficeLiveMove | null): OfficeLiveMove {
  const { walker, input, seat } = state, ix = officeMoveAxis(input.x, input.relative), iz = officeMoveAxis(input.z, input.relative);
  const target = walker.path.length > 0 ? walker.path[walker.path.length - 1] : walker.goal;
  if (seat !== null || (!ix && !iz && !target)) return restingMove(state);
  const boost = state.boost ? { boost:state.boost } : {};
  const at = { v: OFFICE_LIVE_V as 1, x: spot(walker.x), z: spot(walker.z) }, run = (state.running ?? walker.speed > OFFICE_WALK_SPEED) ? { r: 1 as const, ...boost } : boost;
  if (ix || iz) return { ...at, k: 'g', i: input.relative ? liveHeading(ix, iz, told) : [ix + 0, iz + 0], ...run };
  return { ...at, k: 'p', t: [spot(target!.x), spot(target!.z)], ...run };
}

/** 같은 일인지: 걷는 중이면 방향 · 목적지와 달리는지만, 서 있거나 앉아 있으면 자리까지 본다. */
function doing(move: OfficeLiveMove): string {
  if (move.k === 'g') return `g ${move.i} ${move.r ?? 0} ${move.boost ?? 0}`;
  if (move.k === 'p') return `p ${move.t} ${move.r ?? 0} ${move.boost ?? 0}`;
  return `${move.k} ${move.d} ${move.x} ${move.z} ${move.k === 'c' ? move.p : ''}`;
}

/**
 * 내가 하는 일이 앞서 알린 것과 달라졌을 때만 알릴 것 하나를 준다. 무대가 한 장마다 부른다.
 * 벽에 대고 걷는 동안과 서 있는 동안에는 아무것도 주지 않는다(받는 쪽도 같은 계산으로 벽에 막혀 있다).
 */
export class OfficeMoveReporter {
  private told: OfficeLiveMove | null = null;
  private toldAt = 0;
  private last = { x: 0, z: 0 };

  /** now 는 ms. 처음 부른 것은 여기서부터 세겠다는 것이라 알리지 않는다(처음 자리는 붙을 때 프레즌스가 알린다). */
  update(state: OfficeMoveState, now: number): OfficeLiveMove | null {
    const { told, last } = this, move = moveOf(state, told), { x, z } = state.walker, moved = Math.hypot(x - last.x, z - last.z);
    this.last = { x, z };
    if (told && doing(move) === doing(told) && moved <= LEAP * officeBoost(state.boost)) {
      const onward = moved > 0 && (move.k === 'g' || move.k === 'p') && now - this.toldAt >= OFFICE_REMOTE.again;
      // 시선이 8방향 사이면 남의 화면은 직선에서 벗어난 만큼 틀어진다. 한 칸 가까이 벌어질 때만, 최대 초당 두 번 맞춘다.
      let drifted = false;
      if (state.input.relative && moved > 0 && told.k === 'g' && now - this.toldAt >= 500) {
        const [dx, dz] = told.i;
        // 정확히 같은 방향이면 벽에 닿아 옆으로 밀려도 받는 쪽에서 그대로 걷는다.
        drifted = Math.abs(state.input.x * dz - state.input.z * dx) > 1e-9
          && Math.abs((x - told.x) * dz - (z - told.z) * dx) >= .9 * Math.hypot(dx, dz);
      }
      if (!onward && !drifted) return null;
    }
    this.told = move;
    this.toldAt = now;
    return told ? move : null;
  }

  /**
   * 지금 선(앉은) 자리. 들어올 때 · 가려지거나 떠날 때 통로에 넘긴다 — 걷던 중이어도 선 것으로 친다(가려진 동안에는 걷지 않는다).
   * 넘긴 것을 앞서 알린 것으로 친다: 돌아와서 이어 걸으면 다시 알린다.
   */
  stand(state: Omit<OfficeMoveState, 'input'>, now: number): OfficeLiveMove {
    this.told = restingMove(state);
    this.toldAt = now;
    this.last = { x: state.walker.x, z: state.walker.z };
    return this.told;
  }
}

// ─── 받는 쪽 ───

/** 같이 보고 있는 접속 하나. 그릴 자리는 officeRemoteAt 으로 읽는다(계산의 자리에 아직 남은 차이를 더한 것). */
export interface OfficeRemote {
  readonly s: string;
  readonly u: string;
  /** 계산의 자리. */
  walker: OfficeWalker;
  /** 걷고 있는 방향(k 'g'). 아니면 0 · 0. */
  input: OfficeMoveInput;
  /** 앉아 있는 자리(내 배치에 있는 것만). 아니면 null. */
  seat: string | null;
  /** 마지막으로 받은 소식. */
  told: OfficeLiveMove;
  /** 아직 남은 차이와, 그것을 다 없앨 때까지 남은 시간(초). */
  lag: { x: number; z: number; left: number };
  /** 마지막 소식 뒤로 흐른 시간(초). */
  quiet: number;
}

/** 새로 온 접속을 그 자리에 세운다. 하던 일(걷기 · 앉기)은 이어서 applyOfficeMove 로 시킨다. */
export function createOfficeRemote(person: Pick<OfficeLivePerson, 's' | 'u'>, at: OfficeLiveMove): OfficeRemote {
  const dir = at.k === 's' || at.k === 'c' ? at.d : 'D';
  return { s: person.s, u: person.u, walker: createOfficeWalker({ x: at.x, z: at.z, dir }), input: { x: 0, z: 0 }, seat: null, told: at, lag: { x: 0, z: 0, left: 0 }, quiet: 0 };
}

/** 그 접속을 지금 그릴 모습. 차이를 없애는 동안에도 발은 움직인다(미끄러져 보이지 않게). */
export function officeRemoteAt({ walker, lag }: Pick<OfficeRemote, 'walker' | 'lag'>): Pick<OfficeWalker, 'x' | 'z' | 'dir' | 'moving' | 'walkT'> {
  const part = lag.left / OFFICE_REMOTE.settle;
  return { x: walker.x + lag.x * part, z: walker.z + lag.z * part, dir: walker.dir, moving: walker.moving || lag.left > 0, walkT: walker.walkT };
}

/**
 * 받은 자리는 소수 둘째 자리로 맞춘 것이라, 가구에 바짝 붙어 있던 사람이 가구의 가장자리에 걸칠 수 있다 — 그대로 두면 한 걸음도 못
 * 걷거나 가까운 빈칸으로 튕겨 나간다(stepOfficeWalker). 그만큼만 비킨 자리를 고른다. 그래도 걸리면(배치가 서로 다르다) 받은 자리 그대로다.
 */
function unstuck(grid: OfficeGrid, x: number, z: number): { x: number; z: number } {
  for (const dx of [0, 0.001, -0.001]) for (const dz of [0, 0.001, -0.001]) if (!officeHits(grid, x + dx, z + dz)) return { x: x + dx, z: z + dz };
  return { x, z };
}

function halt(remote: OfficeRemote): void {
  const { walker } = remote;
  walker.path = []; walker.goal = null; walker.moving = false; walker.walkT = 0; walker.speed = OFFICE_WALK_SPEED;
  remote.input = { x: 0, z: 0 };
}

/** 앉은 사람을 그 자리에 놓는다. 내 배치에 그 자리가 없으면 받은 자리에 선 모습이다. */
function settle(remote: OfficeRemote, move: OfficeLiveMove & { k: 'c' }, seats: readonly OfficeSeat[]): void {
  const { walker } = remote, seat = seats.find((one) => one.id === move.p);
  remote.seat = seat?.id ?? null;
  walker.x = seat?.x ?? move.x; walker.z = seat?.z ?? move.z; walker.dir = seat?.face ?? move.d;
}

/** 저기로 걷게 한다. 그 칸에 갈 길이 내 배치에 없으면 곧게 간다 — 곁의 다른 칸으로 보내지 않는다(벽 너머일 수 있다). */
function send(walker: OfficeWalker, grid: OfficeGrid, [x, z]: readonly [number, number]): void {
  const to = sendOfficeWalker(walker, grid, x, z);
  if (to && Math.floor(to.x) === Math.floor(x) && Math.floor(to.z) === Math.floor(z)) return;
  walker.path = [{ x, z }]; walker.goal = null;
}

/** 소식 하나를 따른다: 그 자리에서 그 일을 한다. 지금 그린 자리와의 차이는 잠깐에 걸쳐 없애고, 멀면 바로 옮긴다. */
export function applyOfficeMove(remote: OfficeRemote, move: OfficeLiveMove, grid: OfficeGrid, seats: readonly OfficeSeat[]): void {
  const shown = officeRemoteAt(remote), { walker } = remote, walked = shown.moving ? walker.walkT : 0;
  halt(remote);
  remote.seat = null; remote.told = move; remote.quiet = 0;
  if (move.k === 'c') settle(remote, move, seats);
  else {
    const at = unstuck(grid, move.x, move.z);
    walker.x = at.x; walker.z = at.z;
    if (move.k !== 's') walker.speed = (move.r ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED) * officeBoost(move.boost);
    if (move.k === 's') walker.dir = move.d;
    else if (move.k === 'p') { send(walker, grid, move.t); walker.dir = officeFacingFrom(move.t[0] - at.x, move.t[1] - at.z); }
    else if (move.i[0] || move.i[1]) { remote.input = { x: move.i[0], z: move.i[1] }; walker.dir = officeFacingFrom(move.i[0], move.i[1]); }
  }
  // 걷다가 방향만 바꾼 것이면 걷는 장면을 이어 간다.
  if (officeRemoteGoing(remote)) { walker.moving = true; walker.walkT = walked; }
  const x = shown.x - walker.x, z = shown.z - walker.z, far = Math.hypot(x, z);
  remote.lag = far > 0.001 && far <= OFFICE_REMOTE.jump ? { x, z, left: OFFICE_REMOTE.settle } : { x: 0, z: 0, left: 0 };
}

/** 걷는 중인가(벽에 대고 걷는 것도). 차이만 없애는 중이면 아니다. */
export function officeRemoteGoing({ walker, input }: Pick<OfficeRemote, 'walker' | 'input'>): boolean {
  return input.x !== 0 || input.z !== 0 || walker.path.length > 0 || walker.goal !== null;
}

/** 달린다고 알려 온 채인가(걷는 중인지는 officeRemoteGoing). */
export const officeRemoteRunning = ({ told }: Pick<OfficeRemote, 'told'>): boolean => (told.k === 'g' || told.k === 'p') && told.r === 1;

/** 섰다(앉았다)고 알려 온 채인가 — 우리 화면에서는 아직 거기까지 가는 중일 수 있다. */
export const officeRemoteStopped = ({ told }: Pick<OfficeRemote, 'told'>): boolean => told.k === 's' || told.k === 'c';

/** dt 초만큼 걷게 한다. 아직 움직이는 중이면 true — 무대가 깨어 있어야 한다. */
export function stepOfficeRemote(remote: OfficeRemote, grid: OfficeGrid, dt: number): boolean {
  const { walker, lag } = remote;
  if (officeRemoteGoing(remote)) {
    remote.quiet += dt;
    if (remote.quiet >= OFFICE_REMOTE.silence) halt(remote);
    // 다 왔으면 거기서 그친다: 한 걸음 더 시키면 '선 자리가 막혔나'를 보는데, 그 자리는 내 배치에서만 막혀 있을 수 있다(빈칸으로 튕긴다).
    else for (let left = dt; left > 1e-9 && officeRemoteGoing(remote); left -= OFFICE_REMOTE.stride) stepOfficeWalker(walker, grid, remote.input, Math.min(OFFICE_REMOTE.stride, left));
  }
  if (lag.left > 0) {
    lag.left = Math.max(0, lag.left - dt);
    // 서 있는 사람이 차이를 없애는 동안의 걷는 장면.
    if (!walker.moving) walker.walkT = lag.left > 0 ? walker.walkT + dt : 0;
  }
  return officeRemoteGoing(remote) || lag.left > 0;
}

/**
 * 내 배치가 바뀌었다: 가던 길을 새 배치로 다시 찾는다(나와 같은 함수 — 갈 수 없게 됐으면 멈춘다). 앉은 사람은 그 자리를 따라가고,
 * 몰랐던 자리가 생겼으면 앉고, 없어졌으면 선다.
 */
export function rerouteOfficeRemote(remote: OfficeRemote, grid: OfficeGrid, seats: readonly OfficeSeat[]): void {
  if (remote.told.k === 'c') { settle(remote, remote.told, seats); return; }
  if (!remote.walker.goal && remote.walker.path.length === 0) return;
  if (!rerouteOfficeWalker(remote.walker, grid)) halt(remote);
}

// ─── 누구를 어떻게 ───

/** 걸어 다니는 모습 · 자기 자리에 앉은 모습(앱만 켜 뒀다) · 그리지 않음. */
export type OfficeShownAs = 'walk' | 'seat' | 'none';

/**
 * 그 사람을 어떻게 그리는지. here 는 사무실을 보고 있는 사람들, online 은 앱을 켜 둔 사람들(계정 id), seat 은 그 사람의 자리(없으면 null),
 * taken 은 이미 누가 앉아 있는 자리들 — 걸어와 앉은 사람이 먼저다.
 */
export function officeShownAs(
  userId: string, here: { has(id: string): boolean }, online: { has(id: string): boolean }, seat: string | null, taken: { has(id: string): boolean } = new Set<string>(),
): OfficeShownAs {
  if (here.has(userId)) return 'walk';
  return online.has(userId) && seat !== null && !taken.has(seat) ? 'seat' : 'none';
}

/** 사람마다의 자리: 주인 칸이 그 사람인 의자 가운데 배치에서 앞선 하나(책상의 임자를 정하는 규칙과 같다 — officeDeskTop.ts). */
export function officeSeatsByOwner(props: readonly OfficeProp[], seats: readonly OfficeSeat[]): Map<string, OfficeSeat> {
  const own = new Map<string, OfficeSeat>();
  for (const prop of props) {
    const owner = prop.seat?.owner;
    if (owner === undefined || own.has(owner) || !officeFurniture(prop.kind)?.seat) continue;
    const seat = seats.find((one) => one.id === prop.id);
    if (seat) own.set(owner, seat);
  }
  return own;
}

/**
 * 들어와 서는 자리: 시작 자리에서 걸어 나갈 수 있는 둘레 2칸 안의 칸을 가까운 것부터, 계정 id 순서로 하나씩. 모두가 한 칸에 겹쳐 서지
 * 않는다(시작 자리 자체는 비워 둔다 — 주인이 거기서 시작한다). 같은 방의 칸만 센다. 자리가 모자라면 시작 자리다.
 * people 은 명단의 계정 id 들 — 나(me)는 들어 있어도 없어도 된다. 차례를 모든 PC 가 똑같이 세도록, 지금 누가 있는지는 보지 않는다.
 */
export function officeEntrySpot(grid: OfficeGrid, spawn: OfficeSpawn, people: readonly string[], me: string): OfficeSpawn {
  const sx = Math.floor(spawn.x), sz = Math.floor(spawn.z), order = [...new Set([...people, me])].sort().indexOf(me);
  const cells: Array<{ cx: number; cz: number }> = [{ cx: sx, cz: sz }], met = new Set([`${sx},${sz}`]);
  if (!officeCellWalkable(grid, sx, sz)) return spawn;
  for (let head = 0; head < cells.length && cells.length <= order + 1; head++) {
    const { cx, cz } = cells[head];
    for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = cx + dx, z = cz + dz, key = `${x},${z}`;
      if (met.has(key) || Math.abs(x - sx) > OFFICE_REMOTE.entry || Math.abs(z - sz) > OFFICE_REMOTE.entry) continue;
      if (!officeCanStep(grid, cx, cz, dx, dz) || !officeSameRoom(grid, spawn, { x: x + 0.5, z: z + 0.5 })) continue;
      met.add(key);
      cells.push({ cx: x, cz: z });
    }
  }
  const mine = cells[order + 1];
  return mine ? { x: mine.cx + 0.5, z: mine.cz + 0.5, dir: spawn.dir } : spawn;
}
