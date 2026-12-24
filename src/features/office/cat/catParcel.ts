/**
 * 첫 만남 — 아기 고양이가 든 상자를 어디에 놓고, 열면 누가 언제 무엇을 하나. three 도 DOM 도 시계도 없다.
 *
 * 상자는 아직 만나지 않은 사람의 화면에만 있다(그리는 것은 render/CatParcel.ts). 열면 정대준은 모두의 화면에서 정말로 달려와 지켜보고(소식 meet — catAnchor.ts),
 * 끝에는 빈 상자를 차지한다. 자리와 때는 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/gift.js)의 숫자다. 다시 정하지 않는다.
 */
import { catDraw, catFar } from './catDice.ts';
import { CAT_STEP } from './catLand.ts';
import type { CatDir, CatLand, CatPath, CatPoint } from './catLand.ts';
import { catLine } from './catPlan.ts';
import { officeSameRoom } from '../domain/officeGrid.ts';

/** 상자의 너비 · 깊이 · 높이(칸). */
export const CAT_PARCEL = { wide: 1.12, deep: 0.78, high: 0.64 } as const;
/** 상자에서 화면의 오른쪽으로 · 앞으로 몇 칸: 정대준이 지켜보는 데 · 놀라 물러난 데 · 뛰어들기 앞에 서는 데, 주니어가 내려서는 데. */
export const CAT_MEET_AT = { watch: [-1.36, 0.62], back: [-1.56, 0.62], ready: [-0.98, 0.52], land: [0.3, 1.08], in: [0, -0.04], out: [-0.5, 1.02] } as const;
/**
 * 뚜껑이 들썩이기 시작한 때(0)에서 잰 때들(ms). 정대준: 털을 세우고(puff) · 가라앉고(calm) · 고개를 숙여 살피고(peer) · 상자 앞으로 가고(go) · 엉덩이를 흔들고(wiggle) ·
 * 뛰어들고(leap) · 앉고(sit) · 좋아하고(glad) · 식빵을 굽는다(loaf). 주니어: 뚜껑이 열리고(lid) · 귀부터 올라오고(rise) · 뛰어나오고(jump) · 엎어지고(land) · 일어나 앉고(up) ·
 * 울고(say) · 상자를 돌아본다(turn). 만난 것으로 치는 때가 met 이고, end 부터는 모두와 같은 자리로 걸어간다.
 */
export const CAT_MEET = { lid: 600, puff: 620, calm: 1_900, peer: 4_400, go: 7_400, wiggle: 8_100, leap: 8_700, sit: 9_150, glad: 9_800, loaf: 11_400, rise: 1_000, jump: 4_100, land: 4_650, met: 5_200, up: 6_500, say: 6_800, turn: [9_400, 11_400], end: 12_000 } as const;
/** 달려오는 데 걸리는 가장 긴 시간과, 와서 뚜껑이 들썩일 때까지(ms). */
export const CAT_MEET_COME = { most: 6_000, ready: 600 } as const;

/** 상자에서 화면의 오른쪽 · 앞으로 그만큼 간 자리. turn 은 화면이 돌아간 만큼(90도 단위)이다. */
export function catParcelAt({ x, z }: CatPoint, turn: number, [right, front]: readonly [number, number]): CatPoint {
  const [rx, rz] = CAT_STEP[(2 + turn * 2) % 8], [fx, fz] = CAT_STEP[turn * 2 % 8], cent = (value: number) => Math.round(value * 100) / 100 + 0;
  return { x: cent(x + rx * right + fx * front), z: cent(z + rz * right + fz * front) };
}
/** 화면에서 그쪽(0 앞 · 2 오른쪽 · 4 뒤 · 6 왼쪽)을 보는 세계의 방향. */
export const catParcelDir = (turn: number, dir: number): CatDir => ((dir + turn * 2) % 8) as CatDir;

/** 지켜볼 데로 가는 길이 상자를 뚫고 지나면 대신 거치는 점들: 뒤 왼쪽 모서리 · 앞 왼쪽 모서리 · 앞으로 · 뒤로. */
const AROUND: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [[[-1.05, -0.7]], [[-0.95, 1]], [[0, 1.15], [-0.95, 1]], [[0.95, 0.95], [0, 1.15], [-0.95, 1]], [[0, -0.8], [-1.05, -0.7]], [[0.95, -0.7], [-1.05, -0.7]]];
/** 고양이가 지나면 상자와 겹치는 데(상자의 반 너비 · 반 깊이에 몸의 폭을 더한 것). */
const BODY = [CAT_PARCEL.wide / 2 + 0.24, CAT_PARCEL.deep / 2 + 0.16] as const;

/** 상자 곁의 지켜볼 데까지 가는 길. 상자는 연 사람의 화면에만 있지만 길은 모두의 화면에서 같아야 하므로, 뚫고 지날 길이면 누구의 화면에서나 돌아간다. */
export function catParcelWay(land: CatLand, box: CatPoint, turn: number, from: CatPoint): CatPath | null {
  const [rx, rz] = CAT_STEP[(2 + turn * 2) % 8], [fx, fz] = CAT_STEP[turn * 2 % 8], to = catParcelAt(box, turn, CAT_MEET_AT.watch), straight = land.path(from, to);
  const through = ({ points }: CatPath) => points.some((b, i) => {
    const a = points[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(catFar(a.x, a.z, b.x, b.z) / 0.1));
    for (let j = 0; j <= n; j++) { const dx = a.x + (b.x - a.x) * j / n - box.x, dz = a.z + (b.z - a.z) * j / n - box.z; if (Math.abs(dx * rx + dz * rz) < BODY[0] && Math.abs(dx * fx + dz * fz) < BODY[1]) return true; }
    return false;
  });
  if (!straight || !through(straight)) return straight;
  let best: CatPath | null = null;
  for (const way of AROUND) {
    const stops = way.map((by) => catParcelAt(box, turn, by)), first = land.path(from, stops[0]), rest = [...stops, to];
    if (!first || !rest.every((at, i) => i === 0 || (land.clear(at.x, at.z) && land.straight(rest[i - 1], at)))) continue;
    const path = catLine(...first.points, ...rest.slice(1));
    if (!through(path) && (!best || path.far < best.far - 1e-9)) best = path;
  }
  return best ?? straight;
}

/** 상자가 차지하는 바닥과 둘레의 점들(칸): 여기가 비어 있어야 한다. */
const ROOM: ReadonlyArray<readonly [number, number]> = [[0, 0], [-0.5, -0.3], [0.5, -0.3], [-0.5, 0.35], [0.5, 0.35], [0, 0.6]];
const REACH = 6;
/**
 * 처음 놓을 때 고르는 거리(칸): 이만큼에서 이만큼이면 다 좋고, 그 안에서는 사람마다 다르게 고른다(by — 문에서 한 칸 멀어지는 것은 door 만큼 싫어한다). 처음 여는
 * 날에는 모두가 같은 데에서 시작하므로, 가장 좋은 한 곳을 고르면 저마다의 상자가 한자리에 겹친다.
 */
const FROM_ME = { near: 2.4, far: 4.8, by: 3, door: 0.12 } as const;

/**
 * 상자를 놓을 자리: 그 사람과 같은 방, 문 쪽이면서 멀지 않은 빈 바닥. 정대준이 설 데와 주니어가 내려설 데까지 비어 있는 곳이 먼저고, 없으면 상자만이라도 놓을 데다.
 * from 이 있으면(화면을 돌렸다) 거기에서 가장 가까운 데다. who 는 그 사람의 id 다. 놓을 데가 없으면 null.
 */
export function catParcelSpot(land: CatLand, self: CatPoint, turn: number, from: CatPoint | null = null, who = ''): CatPoint | null {
  let best: CatPoint | null = null, low = Infinity;
  const { x, z } = from ?? self, open = (at: CatPoint, by: readonly [number, number]) => { const { x: px, z: pz } = catParcelAt(at, turn, by); return land.clear(px, pz) && officeSameRoom(land.grid, at, { x: px, z: pz }); };
  const doors = land.doors.filter((door) => catFar(door.x, door.z, self.x, self.z) < REACH * 2);
  for (let cz = Math.floor(z) - REACH; cz <= Math.floor(z) + REACH; cz++) for (let cx = Math.floor(x) - REACH; cx <= Math.floor(x) + REACH; cx++) {
    const at = { x: cx + 0.5, z: cz + 0.5 };
    if (!land.ground(cx, cz) || !officeSameRoom(land.grid, at, self) || land.veiled(at.x, at.z) || !ROOM.every((by) => open(at, by)) || !open(at, CAT_MEET_AT.land)) continue;
    const far = catFar(at.x, at.z, self.x, self.z), door = doors.reduce((least, one) => Math.min(least, catFar(one.x, one.z, at.x, at.z)), REACH);
    if (far < 1.7) continue;
    const alone = [CAT_MEET_AT.watch, CAT_MEET_AT.back, CAT_MEET_AT.ready].every((by) => open(at, by)) ? 0 : 20;
    const score = alone + (from ? catFar(at.x, at.z, from.x, from.z) : Math.max(0, FROM_ME.near - far, far - FROM_ME.far) + door * FROM_ME.door + catDraw('parcel', who, cx, cz) * FROM_ME.by);
    if (score < low - 1e-9) { low = score; best = at; }
  }
  return best;
}
