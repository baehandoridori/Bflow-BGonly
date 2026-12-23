/**
 * 걷기 · 모퉁이 미끄러짐 · 블록 밀기.
 *
 * 몸은 한 칸짜리 네모다. 앞으로 갈 때 내 줄의 앞칸과 걸친 옆줄의 앞칸을 함께 본다:
 *  - 둘 다 열렸으면 그대로 나아가고,
 *  - 내 줄만 열렸으면 줄 가운데로 먼저 미끄러진 뒤 나아가고(모퉁이에서 걸리지 않는다),
 *  - 옆줄만 열렸고 거기에 어지간히(SLIP) 걸쳤으면 옆줄로 미끄러진다.
 * 이미 걸쳐 있던 칸 안에서만 옆으로 움직이므로 막힌 칸으로 새로 들어가는 일이 없다.
 */
import { CRAZY_MAPS, nextToilet } from './maps.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_STEP, CRAZY_TPS, CRAZY_W, FLOOR, beltOf, cellOf, inCrazy, onBoard } from './types.ts';
import type { CrazyDir, CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer, CrazyPoop } from './types.ts';

const EPS = 1e-9;
/** 옆줄로 새는 문턱: 이보다 조금 걸쳤으면 딴 길로 새지 않는다. */
const SLIP = 0.18;
/** 몸이 그 칸에서 벗어난 것으로 치는 거리(풍선 지나가기). */
const CLEAR = 0.98;

/** 산데비스탄이 켜져 있는지. */
export const quickened = (match: CrazyMatch): boolean => match.players.some((p) => match.tick < p.sandeUntil);
/** 남이 켠 산데비스탄에 느려졌으면 그 배수, 아니면 1. 켠 사람은 모두 제 빠르기다. */
export const dragOf = (match: CrazyMatch, seat: number): number => (match.tick >= match.players[seat].sandeUntil && quickened(match) ? CRAZY_FIXED.sandeSlow : 1);

export function speedOf(match: CrazyMatch, p: CrazyPlayer): number {
  const { tune } = match;
  if (p.state === 'caught') return tune.trapped;
  const own = p.ride === 1 ? tune.mh : p.ride === 2 ? tune.pirate : (tune.walk + tune.slipper * p.slippers) * (p.kit === 'mask' ? CRAZY_FIXED.maskSlow : 1);
  const base = match.tick < p.colaUntil ? Math.max(own, CRAZY_FIXED.colaSpeed) : own;
  return (p.aim > 0 ? base / 2 : base) * dragOf(match, p.seat);
}

export function poopAt(match: CrazyMatch, x: number, z: number): CrazyPoop | undefined {
  return match.poops.find((poop) => poop.x === x && poop.z === z);
}

/** 그 칸에 몸이 걸쳐 있는지. */
export function overlapsCell(p: CrazyPlayer, x: number, z: number, reach = CLEAR): boolean {
  return Math.abs(p.x - x) < reach && Math.abs(p.z - z) < reach;
}

/** 그 칸에 그 사람이 들어갈 수 있는지. 풍선 · 막 떨어진 응가는 걸쳐 있던 사람만 지나간다. */
export function canEnter(match: CrazyMatch, seat: number, x: number, z: number): boolean {
  if (!inCrazy(x, z)) return false;
  const kind = match.blocks[cellOf(x, z)];
  if (kind !== BLOCK.none) return kind === BLOCK.poop && ((poopAt(match, x, z)?.pass ?? 0) & (1 << seat)) !== 0;
  for (const b of match.balloons) if (b.x === x && b.z === z) return (b.pass & (1 << seat)) !== 0;
  return true;
}

/** 그 칸의 바닥에 있던 아이템과 껍질이 깔려 사라진다. */
export function bury(match: CrazyMatch, cell: number): void {
  match.items[cell] = 0;
  match.peels = match.peels.filter((peel) => cellOf(peel.x, peel.z) !== cell);
}

/** 그 칸이 비었는지: 블록도 풍선도 사람도 없다. */
const vacant = (match: CrazyMatch, x: number, z: number): boolean => inCrazy(x, z) && match.blocks[cellOf(x, z)] === BLOCK.none
  && !match.balloons.some((b) => b.x === x && b.z === z) && bodiesOn(match, x, z) === 0;

/** 그 칸의 블록을 dir 쪽으로 밀 수 있는지. 아직 굳지 않은 응가 · 누가 걸쳐 있는 응가는 못 민다. */
function pushable(match: CrazyMatch, x: number, z: number, dir: CrazyDir): boolean {
  if (!inCrazy(x, z)) return false;
  const kind = match.blocks[cellOf(x, z)];
  if (kind === BLOCK.poop) {
    const poop = poopAt(match, x, z);
    if (!poop || match.tick < poop.until || poop.pass !== 0) return false;
  } else if (kind !== BLOCK.drawer) return false;
  return vacant(match, x + CRAZY_STEP[dir][0], z + CRAZY_STEP[dir][1]);
}

/** 앞으로 간다. 조금이라도 움직였으면 참. */
function go(match: CrazyMatch, p: CrazyPlayer, dir: CrazyDir, distance: number): boolean {
  const [sx, sz] = CRAZY_STEP[dir], along = sx !== 0, s = along ? sx : sz;
  let left = distance;
  for (let guard = 0; guard < 6 && left > EPS; guard++) {
    const a = along ? p.x : p.z, b = along ? p.z : p.x;
    const lane = Math.round(b), off = b - lane, side = off > 0 ? lane + 1 : lane - 1;
    const next = s > 0 ? Math.floor(a + EPS) + 1 : Math.ceil(a - EPS) - 1;
    const open = (l: number) => (along ? canEnter(match, p.seat, next, l) : canEnter(match, p.seat, l, next));
    const straight = Math.abs(off) <= EPS, mine = open(lane), beside = straight || open(side);
    if (mine && beside) {
      const step = Math.min(left, Math.abs(next - a)), to = step === Math.abs(next - a) ? next : a + s * step;
      if (along) p.x = to; else p.z = to;
      left -= step;
    } else if (mine || (beside && Math.abs(off) >= SLIP)) {
      const target = mine ? lane : side, gap = Math.abs(target - b), step = Math.min(left, gap);
      const to = step === gap ? target : b + Math.sign(target - b) * step;
      if (along) p.z = to; else p.x = to;
      left -= step;
    } else break;
  }
  p.walked += distance - left;
  return left < distance - EPS;
}

/** 안전화를 신었으면 앞의 풍선을 찬다. 찼으면 참. 너머가 막혀 있거나 이미 그쪽으로 굴러가고 있으면 차지 않는다. */
function kick(match: CrazyMatch, p: CrazyPlayer, dir: CrazyDir, events: CrazyEvent[]): boolean {
  const [sx, sz] = CRAZY_STEP[dir], a = sx !== 0 ? p.x : p.z;
  if (!p.boot || Math.abs(a - Math.round(a)) > EPS) return false;
  const x = Math.round(p.x) + sx, z = Math.round(p.z) + sz, b = match.balloons.find((one) => one.x === x && one.z === z);
  if (!b || b.roll === dir || !vacant(match, x + sx, z + sz)) return false;
  // 칸 가운데에서 떠나므로 첫 칸은 반 칸만큼이다.
  b.roll = dir; b.hop = match.tick + Math.ceil(CRAZY_FIXED.kick / 2);
  events.push({ t: 'kick', seat: p.seat, id: b.id, x, z, dir });
  return true;
}

/** 앞의 블록에 대고 민다. 민 것으로 치면 참(움직이지 않아도 다른 길로 새지 않는다). */
function lean(match: CrazyMatch, p: CrazyPlayer, dir: CrazyDir, distance: number, events: CrazyEvent[]): boolean {
  const [sx, sz] = CRAZY_STEP[dir], along = sx !== 0;
  const a = along ? p.x : p.z, b = along ? p.z : p.x, lane = Math.round(b);
  if (Math.abs(a - Math.round(a)) > EPS) return false;
  const x = along ? Math.round(a) + sx : lane, z = along ? lane : Math.round(a) + sz;
  if (!pushable(match, x, z, dir)) return false;
  // 어긋나 있으면 줄 가운데로 맞추며 민다.
  const gap = Math.abs(lane - b), step = Math.min(distance, gap), to = step === gap ? lane : b + Math.sign(lane - b) * step;
  if (along) p.z = to; else p.x = to;
  p.push = p.pushDir === dir ? p.push + 1 : 1;
  p.pushDir = dir;
  if (p.push < Math.round(match.tune.push * CRAZY_TPS)) return true;
  p.push = 0;
  const from = cellOf(x, z), next = cellOf(x + sx, z + sz), kind = match.blocks[from];
  match.blocks[from] = BLOCK.none; match.blocks[next] = kind; bury(match, next);
  const poop = kind === BLOCK.poop ? poopAt(match, x, z) : undefined;
  if (poop) { poop.x += sx; poop.z += sz; }
  events.push({ t: 'push', x, z, dir, block: kind });
  return true;
}

/** 한 틱 걷는다. 마지막에 누른 방향이 막혔으면 함께 누르고 있던 앞의 방향으로 간다. 껍질을 밟았으면 막힐 때까지 미끄러지기만 한다. */
export function walkCrazy(match: CrazyMatch, p: CrazyPlayer, input: CrazyInput, events: CrazyEvent[]): void {
  const distance = speedOf(match, p) / CRAZY_TPS, dir = input.dir, pushed = p.push;
  p.moving = false;
  if (p.slide !== 0) { p.push = 0; if (!go(match, p, p.slide, (CRAZY_FIXED.slide / CRAZY_TPS) * dragOf(match, p.seat))) p.slide = 0; return; }
  if (dir === 0) { p.push = 0; return; }
  p.face = dir;
  if (go(match, p, dir, distance)) p.moving = true;
  else if (p.state === 'on' && (kick(match, p, dir, events) || lean(match, p, dir, distance, events))) return;
  else if (input.alt !== 0 && input.alt !== dir && go(match, p, input.alt, distance)) { p.moving = true; p.face = input.alt; }
  if (p.push === pushed) p.push = 0;
}

/**
 * 벨트에 실려 간다. 줄에서 어긋나 있으면 가운데로 모이며 가고(모퉁이도 이렇게 돈다), 앞이 막혔으면 칸 가운데에서 멈춘다. 가로질러 걷는 사람은 모으지
 * 않는다 — 내리려는 걸음을 붙잡지 않게.
 */
function carry(match: CrazyMatch, p: CrazyPlayer): void {
  const x = Math.round(p.x), z = Math.round(p.z), dir = beltOf(CRAZY_MAPS[match.map].floor[cellOf(x, z)]);
  if (dir === 0) return;
  const [sx, sz] = CRAZY_STEP[dir], along = sx !== 0, s = along ? sx : sz, pull = 1 / CRAZY_FIXED.belt, a = along ? p.x : p.z, [mid, lane] = along ? [x, z] : [z, x];
  const going = p.slide !== 0 ? p.slide : p.moving ? p.face : 0;
  let b = along ? p.z : p.x, to = a + s * pull;
  if (going === 0 || (CRAZY_STEP[going][0] !== 0) === along) {
    b = Math.abs(lane - b) <= pull ? lane : b + Math.sign(lane - b) * pull;
    if (along) p.z = b; else p.x = b;
  }
  if (Math.abs(to - mid) <= EPS) to = mid;
  else if ((to - mid) * s > 0) {
    // 줄 사이에 걸쳐 있으면 두 줄이 모두 열려 있어야 한다.
    const open = (row: number) => (along ? canEnter(match, p.seat, mid + s, row) : canEnter(match, p.seat, row, mid + s));
    if (!open(Math.floor(b + EPS)) || !open(Math.ceil(b - EPS))) to = (a - mid) * s > 0 ? a : mid;
  }
  if (along) p.x = to; else p.z = to;
}

/** 변기 한가운데에 이만큼 가까이 오면 내려간다(칸). 한 틱에 가는 거리보다 넉넉하다. */
const BOWL = 0.2;

/** 변기에 들어가면 시계 방향으로 다음 변기에서 솟아난다. 다음 변기가 막혀 있으면(블록 · 풍선) 내려가지 않는다. */
function flush(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const { floor, toilets } = CRAZY_MAPS[match.map], x = Math.round(p.x), z = Math.round(p.z), cell = cellOf(x, z);
  if (floor[cell] !== FLOOR.toilet) { p.flushed = -1; return; }
  if (p.flushed === cell || Math.abs(p.x - x) > BOWL || Math.abs(p.z - z) > BOWL) return;
  const to = nextToilet(toilets, cell), toX = to % CRAZY_W, toZ = Math.floor(to / CRAZY_W);
  if (match.blocks[to] !== BLOCK.none || match.balloons.some((b) => b.x === toX && b.z === toZ)) return;
  Object.assign(p, { x: toX, z: toZ, flushed: to });
  events.push({ t: 'flush', seat: p.seat, x, z, toX, toZ });
}

/** 바닥이 하는 일: 벨트가 실어 가고 변기가 삼킨다. 갇힌 방울도 똑같다. */
export function rideFloor(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  carry(match, p);
  flush(match, p, events);
}

/** 칸에서 완전히 벗어난 사람은 그 풍선 · 응가를 더 지나가지 못하고, 그 껍질에 미끄러진다. */
export function settlePasses(match: CrazyMatch): void {
  for (const thing of [...match.balloons, ...match.poops, ...match.peels]) {
    if (thing.pass === 0) continue;
    for (const p of match.players) {
      if ((thing.pass & (1 << p.seat)) !== 0 && (!onBoard(p) || !overlapsCell(p, thing.x, thing.z))) thing.pass &= ~(1 << p.seat);
    }
  }
}

/** 지금 그 칸에 걸쳐 있는 사람들의 비트. */
export function bodiesOn(match: CrazyMatch, x: number, z: number): number {
  let bits = 0;
  for (const p of match.players) if (onBoard(p) && overlapsCell(p, x, z)) bits |= 1 << p.seat;
  return bits;
}
