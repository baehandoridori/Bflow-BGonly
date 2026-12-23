/**
 * 고양이의 상자 — 사흘에 하루쯤 사무실 어딘가에 있는 골판지 상자. 그날의 자리와, 고양이가 상자째 걸어갔다 오는 길을 날짜와 배치만으로 정한다.
 *
 * 상자가 있는 날의 땅(catToday)은 보통 땅에 상자 하나를 가구처럼 더한 것이다: 고양이는 상자를 돌아서 다니고, 뛰어들어 안에 앉는다. 사람의 걷기와 가스는
 * 막지 않는다. 상자는 자정에 나타나고 자정에 사라진다 — 자정에 있을 자리(catMidnight)는 앞날과 새날 어느 쪽의 상자에도 걸리지 않는 곳이다.
 */
import { catDraw } from './catDice.ts';
import type { CatLand, CatPoint, CatSpot } from './catLand.ts';
import { CAT_BOX_DAYS, CAT_RULES } from './catOften.ts';
import { OFFICE_INDOOR } from '../domain/officeSpaces.ts';

/** 바닥에서 차지하는 반폭 · 반깊이(칸)와 안쪽 바닥의 높이. 그림은 art/catBox.ts 의 CAT_BOX 다. */
export const CAT_CRATE = { half: 0.44, deep: 0.33, floor: 0.02 } as const;

/** 상자의 자리(바닥의 가운데)와, 상자째 걸어갔다 오는 곳. */
export interface CatCrate extends CatPoint { out: CatPoint }

/** 그날 상자가 있나. */
export const catBoxDay = (n: number): boolean => catDraw(CAT_RULES, 'box', n) < CAT_BOX_DAYS;

/** 상자가 서거나 지나갈 만큼 비어 있나. */
const roomy = (land: CatLand, x: number, z: number): boolean => [[-0.2, -0.1], [0.2, -0.1], [-0.2, 0.1], [0.2, 0.1]].every(([dx, dz]) => land.clear(x + dx, z + dz)) && land.ground(Math.floor(x), Math.floor(z));

/** 상자째 걸어갈 곳: 네 쪽 가운데 곧게 가장 멀리(1칸 넘게, 2.6칸까지) 비어 있는 쪽. 같은 거리면 화면에서 옆으로 가는 쪽이 먼저다. */
function wander(land: CatLand, x: number, z: number, n: number): CatPoint | null {
  let best: CatPoint | null = null, high = 0;
  for (const [dx, dz, more] of [[1, 0, 0.5], [-1, 0, 0.5], [0, 1, 0], [0, -1, 0]] as const) {
    let far = 0;
    while (far < 2.6 && roomy(land, x + dx * (far + 0.2), z + dz * (far + 0.2)) && land.space(x + dx * (far + 0.2), z + dz * (far + 0.2)) === OFFICE_INDOOR) far += 0.2;
    const score = far + more + catDraw(CAT_RULES, 'boxway', n, dx, dz) * 0.4;
    if (far > 1 && score > high) { high = score; best = { x: Math.round((x + dx * far) * 100) / 100, z: Math.round((z + dz * far) * 100) / 100 }; }
  }
  return best;
}

/** 그날의 상자: 열에 일곱은 책상이 있는 방에 있다. 문 앞과 앉는 자리 곁은 피하고, 걸어갈 데가 있는 곳에 둔다. 놓을 데가 없으면 null. */
export function catCrateOf(land: CatLand, n: number): CatCrate | null {
  const work = new Set(catDraw(CAT_RULES, 'boxroom', n) < 0.7 ? land.desks.map((desk) => desk.room) : []);
  let best: CatCrate | null = null, high = -1;
  for (const { x, z, id, room } of land.nooks) {
    const score = catDraw(CAT_RULES, 'boxat', n, id) + (work.has(room) ? 1 : 0);
    if (score <= high || land.doors.some((door) => Math.abs(door.x - x) < 1.6 && Math.abs(door.z - z) < 1.6) || land.seats.some((seat) => Math.abs(seat.x - x) < 1.25 && Math.abs(seat.z - z) < 1.25)) continue;
    const out = roomy(land, x, z) ? wander(land, x, z, n) : null;
    if (out) { high = score; best = { x, z, out }; }
  }
  return best;
}

/** 땅마다 담아 두는 며칠. */
const days = new WeakMap<CatLand, Map<string, CatLand>>();
function kept(land: CatLand, key: string, make: () => CatLand): CatLand {
  let all = days.get(land);
  if (!all) days.set(land, all = new Map());
  const had = all.get(key);
  if (had) return had;
  const made = make();
  if (all.size >= 8) all.delete(all.keys().next().value as string);
  all.set(key, made);
  return made;
}

/** 그날의 땅. 상자가 없는 날이면 보통 땅 그대로다. */
export function catToday(land: CatLand, n: number): CatLand {
  if (!catBoxDay(n) || !land.alive) return land;
  return kept(land, `day${n}`, () => { const crate = catCrateOf(land, n); return crate ? land.with(crate) : land; });
}

/** 자정의 땅(새날 n 의 첫 자리를 고를 때): 앞날과 새날의 상자에 걸리는 자리를 뺀다. */
export function catMidnight(land: CatLand, n: number): CatLand {
  const crates = [n - 1, n].flatMap((day) => catToday(land, day).crate ?? []);
  if (!crates.length) return land;
  return kept(land, `eve${n}`, () => {
    const free = ({ stand }: CatSpot) => crates.every((crate) => Math.abs(crate.x - stand.x) > 0.9 || Math.abs(crate.z - stand.z) > 0.9);
    return { ...land, spots: land.spots.filter(free), by: Object.fromEntries(Object.entries(land.by).map(([kind, list]) => [kind, list.filter(free)])) as unknown as CatLand['by'] };
  });
}
