/**
 * 이동 계산 — 한 사람의 자리·보는 쪽·걷는 장면을 시간만큼 진행시킨다. three 도 DOM 도 없다.
 * 키를 누르고 있으면 그 방향으로 걷고(벽에 닿으면 벽을 따라 미끄러진다), 아니면 찍어 둔 길을 따라간다.
 */
import type { OfficeFacing, OfficeSpawn } from '../../../shared/officeLayout.ts';
import { officeHits, officeNearestFree } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { findOfficePath } from './officePath.ts';
import type { OfficePoint } from './officePath.ts';

/** 걷는 빠르기(초당 칸). */
export const OFFICE_WALK_SPEED = 3.6;
/** 달리는 빠르기(초당 칸) — Shift 를 누르고 있는 동안. */
export const OFFICE_RUN_SPEED = 6.3;
/** 걷는 그림이 넘어가는 빠르기(초당 장). 달리면 빠르기만큼 빨리 넘어간다(walkT). */
export const OFFICE_WALK_FRAMES_PER_SECOND = 8;
/**
 * 걷는 계산을 나누는 시간(초). 한 장이 길어도(초당 15장 · 버벅임) 이만큼씩 나눠 걷는다: 달리면 한 장(0.1초)에 0.63칸을 가서 몸의 폭
 * (0.54칸)보다 길고, 한 번에 옮기면 얇은 벽과 울타리를 건너뛴다. 벽에 얼마나 다가가 서는지도 이 길이에 달려 있어, 나와 남의 화면이
 * 같은 길이를 쓴다(officeRemote.ts).
 */
export const OFFICE_STRIDE = 1 / 60;
/** 바닥을 눌렀을 때, 누른 자리에서 이만큼 안에 설 수 있는 칸이 없으면 가지 않는다(칸). */
export const OFFICE_CLICK_REACH = 1.6;

export interface OfficeWalker {
  x: number;
  z: number;
  dir: OfficeFacing;
  moving: boolean;
  /** 걷기 시작한 뒤 흐른 시간(초 — 달리는 동안에는 빠르기만큼 빨리 흐른다). 멈추면 0. */
  walkT: number;
  /** 앞으로 거쳐 갈 자리들. */
  path: OfficePoint[];
  /** 지금 향하는 자리. */
  goal: OfficePoint | null;
  /** 지금의 빠르기(초당 칸): 걷기 아니면 달리기. 언제 바꿔도 다음 걸음부터 그 빠르기다. */
  speed: number;
}

/** 세계 좌표의 이동 방향. 보통은 각 축이 -1·0·1이고, 1인칭(relative)은 시선으로 돌린 벡터의 각도를 그대로 쓴다. */
export interface OfficeMoveInput { x: number; z: number; relative?: true }

/** 90도 회전에서 남는 삼각함수의 오차는 벽을 따라 조금씩 움직이는 입력으로 세지 않는다. */
export function officeMoveAxis(value: number, relative?: true): number {
  if (!relative) return Math.sign(value);
  return Number.isFinite(value) && Math.abs(value) > 1e-9 ? value : 0;
}

export function createOfficeWalker(spawn: OfficeSpawn): OfficeWalker {
  return { x: spawn.x, z: spawn.z, dir: spawn.dir, moving: false, walkT: 0, path: [], goal: null, speed: OFFICE_WALK_SPEED };
}

/** 움직인 방향에서 보는 쪽을 정한다. 가로가 더 크면 좌우, 아니면 앞뒤(대각선은 앞뒤). */
export function officeFacingFrom(dx: number, dz: number): OfficeFacing {
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'R' : 'L') : (dz > 0 ? 'D' : 'U');
}

function follow(walker: OfficeWalker, dt: number): boolean {
  if (!walker.goal) {
    const next = walker.path.shift();
    if (!next) return false;
    walker.goal = next;
  }
  const dx = walker.goal.x - walker.x, dz = walker.goal.z - walker.z, distance = Math.hypot(dx, dz), step = walker.speed * dt;
  if (distance > 0.001) walker.dir = officeFacingFrom(dx, dz);
  if (distance <= step) {
    walker.x = walker.goal.x; walker.z = walker.goal.z; walker.goal = null;
    return walker.path.length > 0;
  }
  walker.x += dx / distance * step; walker.z += dz / distance * step;
  return true;
}

/**
 * dt 초만큼 한 걸음에 진행한다(긴 시간은 walkOffice 가 나눠 부른다). 키 입력이 있으면 찍어 둔 길은 버린다.
 * 서 있는 자리가 막혀 있으면(가구가 내 위에 놓였을 때) 가장 가까운 빈 칸으로 빠져나온다.
 */
export function stepOfficeWalker(walker: OfficeWalker, grid: OfficeGrid, input: OfficeMoveInput, dt: number): void {
  const idle = !walker.goal && walker.path.length === 0;
  if (idle && officeHits(grid, walker.x, walker.z)) {
    const free = officeNearestFree(grid, walker.x, walker.z);
    if (free) { walker.x = free.x; walker.z = free.z; }
  }
  const ix = officeMoveAxis(input.x, input.relative), iz = officeMoveAxis(input.z, input.relative);
  if (ix || iz) {
    const length = Math.hypot(ix, iz), vx = ix / length * walker.speed * dt, vz = iz / length * walker.speed * dt;
    walker.path.length = 0; walker.goal = null;
    if (!officeHits(grid, walker.x + vx, walker.z)) walker.x += vx;
    if (!officeHits(grid, walker.x, walker.z + vz)) walker.z += vz;
    walker.dir = officeFacingFrom(ix, iz);
    walker.moving = true;
  } else {
    walker.moving = follow(walker, dt);
  }
  walker.walkT = walker.moving ? walker.walkT + dt * walker.speed / OFFICE_WALK_SPEED : 0;
}

/**
 * 한 장의 시간(dt 초)만큼 걷는다: OFFICE_STRIDE 를 넘지 않는 같은 길이의 걸음으로 나눈다(한 장이 조금 늦은 것은 한 걸음이다 — 끝에
 * 짧은 자투리를 남기지 않는다). 다 왔으면 거기서 그친다.
 */
export function walkOffice(walker: OfficeWalker, grid: OfficeGrid, input: OfficeMoveInput, dt: number): void {
  const steps = Math.max(1, Math.ceil(dt / OFFICE_STRIDE - 0.1));
  for (let i = 0; i < steps; i++) {
    stepOfficeWalker(walker, grid, input, dt / steps);
    if (!walker.moving) return;
  }
}

/** 지금 보여 줄 그림의 이름: 보는 쪽 + 장면(0 서 있음, 1·2 걷는 중). 걷는 동안 1 → 0 → 2 → 0 으로 돈다. */
export function officeWalkerFrame(walker: Pick<OfficeWalker, 'dir' | 'moving' | 'walkT'>): string {
  const frame = walker.moving ? [1, 0, 2, 0][Math.floor(walker.walkT * OFFICE_WALK_FRAMES_PER_SECOND) % 4] : 0;
  return walker.dir + frame;
}

/**
 * 바닥의 (x, z) 를 눌렀을 때: 그 칸(설 수 없으면 가까운 칸)까지 길을 찾아 걷기 시작한다.
 * 갈 곳을 돌려준다. 갈 수 없으면 null 이고 하던 일은 그대로 둔다.
 */
export function sendOfficeWalker(walker: OfficeWalker, grid: OfficeGrid, x: number, z: number): OfficePoint | null {
  const target = officeNearestFree(grid, x, z, OFFICE_CLICK_REACH);
  if (!target) return null;
  const path = findOfficePath(grid, walker.x, walker.z, Math.floor(target.x), Math.floor(target.z));
  if (!path) return null;
  walker.path = path; walker.goal = null;
  return target;
}

/**
 * 배치가 바뀌었다: 찍어 둔 길은 옛 배치로 찾은 것이라 버리고, 가던 바로 그 칸까지 새 배치로 다시 찾는다. 이어 걸으면 true.
 * 그 칸에 더는 설 수 없거나 갈 길이 없어졌으면 멈춘다 — 곁의 다른 칸을 대신 고르지 않는다. 가장 가까운 칸은 벽 너머(옆방 · 테라스)의
 * 것일 수 있어, 누르지 않은 문을 지나 그리로 걸어 들어가게 된다. 선 자리가 막혔거나 바닥이 사라졌으면 다시 찾지 않는다 — 멈춘 채 다음
 * 걸음에 가장 가까운 빈칸으로 빠져나온다(stepOfficeWalker).
 */
export function rerouteOfficeWalker(walker: OfficeWalker, grid: OfficeGrid): boolean {
  const target = walker.path.length > 0 ? walker.path[walker.path.length - 1] : walker.goal;
  walker.path = []; walker.goal = null;
  if (!target || officeHits(grid, walker.x, walker.z)) return false;
  const path = findOfficePath(grid, walker.x, walker.z, Math.floor(target.x), Math.floor(target.z));
  if (!path) return false;
  // 이미 그 칸에 들어섰으면 찾은 길이 비어 있다: 칸의 가운데까지 남은 걸음은 마저 걷는다.
  walker.path = path.length > 0 ? path : [target];
  return true;
}

/** 아직 할 일이 남았는지(길이 남았거나 걷는 중). 다시 그릴지 정할 때 쓴다. */
export function officeWalkerBusy(walker: OfficeWalker): boolean {
  return walker.moving || walker.goal !== null || walker.path.length > 0;
}
