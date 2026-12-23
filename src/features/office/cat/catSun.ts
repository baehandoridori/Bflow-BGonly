/**
 * 창으로 드는 볕 — 어느 창에서 어디까지 드는지와, 고양이가 누워서 볕을 따라 옮겨 갈 자리들. three 도 DOM 도 시계도 없다.
 *
 * 화면의 볕은 render/OfficeDaylight.ts(lightSources · paintBeams)가 그린다. 그 셈에서 고양이가 누울 자리를 고르는 데 드는 것만 같은 숫자로 옮겼다
 * (사인 대신 포물선이다 — 시간표에는 삼각함수를 쓰지 않는다). 고른 자리가 정말 그려진 볕 안인지는 tests/officeCatDay.test.ts 가 그 그림에 대고 본다.
 * 사람마다 내린 블라인드는 모른다: 그 화면에서도 고양이는 따뜻한 데에 눕는다.
 */
import type { OfficeLayout, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeWallItemRun } from '../domain/officeRooms.ts';
import { OFFICE_INDOOR } from '../domain/officeSpaces.ts';
import { catClamp, catFar } from './catDice.ts';
import type { CatDir, CatLand, CatSpot } from './catLand.ts';

/** 볕이 드는 한 줄: 벽의 자리(from~to)와 아래 끝의 높이, 볕이 뻗는 몫, 볕이 드는 방. */
export interface CatPane { side: OfficeWallSide; line: number; from: number; to: number; sill: number; deep: number; room: number }

/** 밖으로 난 창과, 테라스에 닿은 유리벽 · 유리문. 나란히 붙은 것은 한 줄로 잇고, 블라인드를 다 내린 것과 나무 문은 뺀다. */
export function catPanes(grid: OfficeGrid, layout: Pick<OfficeLayout, 'wallItems' | 'wallSkins'>): CatPane[] {
  const outdoor = (room: number) => grid.rooms[room]?.kind === 'terrace', panes: CatPane[] = [];
  for (const item of layout.wallItems) {
    if ((item.kind !== 'window' && item.kind !== 'terrace') || item.blind === 2 || item.leaf === 'wood') continue;
    const run = officeWallItemRun(grid, item);
    if (run && !outdoor(run.room)) panes.push({ side: item.side, line: item.line, from: item.from, to: item.to, sill: item.y0, deep: 0.84, room: run.room });
  }
  for (const { kind, dir, line, from, to, blind } of layout.wallSkins ?? []) {
    if (kind === 'rail' || blind === 2) continue;
    const flat = dir === 'h';
    let open: CatPane | null = null;
    for (let at = from; at < to; at++) {
      const first = officeRoomAt(grid, flat ? at : line - 1, flat ? line - 1 : at), second = officeRoomAt(grid, flat ? at : line, flat ? line : at), left = first >= 0 && outdoor(first), right = second >= 0 && outdoor(second);
      const door = layout.wallItems.find((item) => item.kind === 'door' && (item.side === 'N' || item.side === 'S') === flat && item.line === line && item.from <= at && item.to >= at + 1);
      if (first < 0 || second < 0 || left === right || (door && door.leaf !== 'glass' && door.leaf !== 'frost')) { open = null; continue; }
      const side: OfficeWallSide = flat ? (left ? 'N' : 'S') : left ? 'W' : 'E', room = left ? second : first;
      if (open && open.side === side && open.room === room) { open.to = at + 1; continue; }
      panes.push(open = { side, line, from: at, to: at + 1, sill: 0, deep: 0.72, room });
    }
  }
  const rows: CatPane[] = [];
  for (const pane of panes.sort((a, b) => (a.side < b.side ? -1 : a.side > b.side ? 1 : a.line - b.line || a.from - b.from))) {
    const last = rows[rows.length - 1];
    if (last && last.side === pane.side && last.line === pane.line && last.room === pane.room && last.sill === pane.sill && last.deep === pane.deep && Math.abs(last.to - pane.from) < 1e-6) last.to = pane.to; else rows.push({ ...pane });
  }
  return rows;
}

/** 서울의 달마다 해가 뜨고 지는 분(render/terraceSky.js 의 districtLight 와 같다). */
const RISE = [463, 438, 402, 355, 322, 312, 326, 350, 376, 404, 434, 458] as const, SET = [1055, 1092, 1123, 1153, 1181, 1196, 1192, 1164, 1121, 1076, 1044, 1036] as const;
/** 해가 뜬 뒤 · 지기 전 이만큼(분)은 볕이 옅다. */
const DIM = 70;

/** 한국 날짜 번호(catDayOf)의 달(0~11). */
export function catMonthOf(n: number): number {
  const z = n + 719_468, era = Math.floor(z / 146_097), doe = z - era * 146_097, yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const month = Math.floor((5 * (doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))) + 2) / 153);
  return month < 10 ? month + 2 : month - 10;
}

/** 맑은 날 그 시각(분)의 볕: 바닥으로 뻗는 길이와, 벽에서 한 칸 멀어질 때마다 옆으로 밀리는 만큼. 볕이 옅은 때면 null. */
export function catSunbeam(n: number, minute: number): { long: number; slant: number; low: number } | null {
  const month = catMonthOf(n), rise = RISE[month], set = SET[month];
  if (minute < rise + DIM || minute > set - DIM) return null;
  const hour = (minute - rise) / (set - rise), low = 1 - 4 * hour * (1 - hour);
  return { long: 1.65 + low * 2.75, slant: (hour - 0.5) * 0.95, low };
}

/** 맑은 하늘(render/terraceWeather.ts 의 이름)인가. */
export const catBright = (sky: string): boolean => sky === 'sun' || sky === 'petal' || sky === 'leaf';

/** 볕의 한 자리에서 다음 자리까지(칸 — 넓은 것부터 맞춰 본다)와, 누울 데가 볕의 시작에서 얼마나 들어간 데인지(가운데부터: 볕의 길이에 곱하는 몫 · 칸). */
const STEPS = [0.8, 0.55, 0.4] as const, DEPTHS = [[0.45, 0], [0.28, 0], [0, 0.28], [0.66, 0]] as const;
/** 볕의 양 끝에서 비워 두는 만큼(칸): 바닥 · 소파. */
const EDGE = 0.4, SOFA_EDGE = 0.25;
/** 볕 조각의 너비(칸): 바닥에서는 한 걸음보다 조금 넓고, 소파에서는 앉는 데의 폭이다. */
const RAY = { more: 0.35, most: 1.1, sofa: 0.95 } as const;
/** 한 곳에서 볕을 따라 옮겨 갈 자리의 수. */
export const CAT_SUN_TURNS = 5;
/** 볕 한 곳: 볕이 옮겨 가는 쪽으로 늘어선 다섯 자리. 창가의 소파면 그 위의 자리들이고, 같은 자리가 되풀이될 수 있다. */
export type CatSunPlace = readonly CatSpot[];

/** 땅마다 담아 두는 몇 번의 답(시간표가 한 칸을 지으며 여러 번 묻는다). */
const known = new WeakMap<CatLand, Map<string, readonly CatSunPlace[]>>();
/** 그 시각(분)에 볕에 누울 수 있는 곳들. 자리의 이름은 벽의 자리라 시각이 달라져도 같다. */
export function catSunny(land: CatLand, n: number, minute: number): readonly CatSunPlace[] {
  let all = known.get(land);
  if (!all) known.set(land, all = new Map());
  const key = `${n}/${minute}`, had = all.get(key);
  if (had) return had;
  const made = sunny(land, n, minute);
  if (all.size >= 12) all.delete(all.keys().next().value as string);
  all.set(key, made);
  return made;
}
function sunny(land: CatLand, n: number, minute: number): CatSunPlace[] {
  const beam = catSunbeam(n, minute), out: CatSunPlace[] = [], mid = (CAT_SUN_TURNS - 1) / 2;
  if (!beam) return out;
  for (const { side, line, from, to, sill, deep, room } of land.panes) {
    const flat = side === 'N' || side === 'S', sign = side === 'N' || side === 'W' ? 1 : -1, near = 0.15 + sill * (0.44 + beam.low * 0.42), depth = beam.long * deep, on = flat ? 1 : -1, lean = beam.slant * (flat ? 1 : -0.86), pane = `${side}${line}/${from}`;
    // 볕이 드는 푹신한 자리.
    const lit = land.by.soft.filter((spot) => {
      const far = sign * ((flat ? spot.z : spot.x) - line), along = (flat ? spot.x : spot.z) - lean * far;
      return spot.room === room && far > near && far < near + depth && along > from + SOFA_EDGE && along < to - SOFA_EDGE && !land.veiled(spot.x, spot.z);
    }).sort((a, b) => on * (flat ? a.x - b.x : a.z - b.z) || (a.id < b.id ? -1 : 1));
    if (lit.length) out.push(Array.from({ length: CAT_SUN_TURNS }, (_, turn): CatSpot => ({ ...lit[Math.floor(turn * lit.length / CAT_SUN_TURNS)], kind: 'sun', say: '볕 드는 소파', ray: { pane: `${pane}/sofa`, side, lean, wide: RAY.sofa } })));
    // 바닥: 다섯 자리가 모두 볕 안의 빈 바닥이어야 한다.
    const fits = (spots: readonly CatSpot[]) => spots.every((spot, i) => land.clear(spot.x, spot.z) && land.ground(Math.floor(spot.x), Math.floor(spot.z)) && officeRoomAt(land.grid, Math.floor(spot.x), Math.floor(spot.z)) === room
      && !land.veiled(spot.x, spot.z) && (i === 0 || land.straight(spots[i - 1], spot)) && !land.doors.some((door) => catFar(door.x, door.z, spot.x, spot.z) < 1));
    const half = (to - from) / 2 - EDGE;
    for (const step of STEPS) {
      const slack = Math.floor((half - step * mid) / 0.5 + 1e-6), had = out.length;
      for (let i = -slack; i <= slack; i++) for (const [part, more] of DEPTHS) {
        // 벽에 몸이 닿지 않게, 볕의 끝을 벗어나지 않게.
        const far = catClamp(near + depth * part + more, 0.5, Math.max(0.5, near + depth - 0.25)), center = (from + to) / 2 + i * 0.5, across = line + sign * far;
        const spots = Array.from({ length: CAT_SUN_TURNS }, (_, turn): CatSpot => {
          const along = center + lean * far + (turn - mid) * step * on, x = flat ? along : across, z = flat ? across : along;
          return { id: `sun:${side}${line}/${center}/${turn}`, kind: 'sun', x, z, y: 0, stand: { x, z }, dir: (turn % 2 ? 7 : 1) as CatDir, room, space: OFFICE_INDOOR, prop: '', say: '볕 드는 창가', ray: { pane, side, lean, wide: Math.min(RAY.most, step + RAY.more) } };
        });
        if (fits(spots)) { out.push(spots); break; }
      }
      if (out.length > had) break;
    }
  }
  return out;
}
