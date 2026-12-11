/**
 * 벽을 어디에 어떻게 세울지 — 칸 지도의 벽 구간(grid.walls)에서 '벽 조각'의 평면도를 만든다. three 도 DOM 도 없다.
 * 그리는 쪽(render/OfficeScene.ts)은 이 평면도만 보고 상자를 세운다. 걷는 규칙(officeGrid.ts)과 같은 칸 지도·같은 문 규칙에서
 * 나오므로 막힌 경계에는 반드시 조각이 있고, 조각이 선 경계는 반드시 막혀 있다(tests/officeWalls.test.ts 가 무작위 배치로 고정한다).
 *
 * 띠(벽 선에 수직인 쪽으로 차지하는 자리)
 *  - 바깥벽은 바닥 밖에 선다: 북 [line - t, line], 남(낮은 턱) [line, line + t], 서 [line - t, line], 동 [line, line + t].
 *  - 방 사이 벽은 경계선 위에 선다: [line - t/2, line + t/2]. 양쪽 방에 한 번씩 적혀 있지만 한 번만 세운다(북·서로 적힌 쪽).
 *
 * 만나는 자리(칸의 꼭짓점)
 *  - 가로 벽과 세로 벽이 만나는 꼭짓점마다 '만나는 네모'(세로 벽들의 띠 × 가로 벽들의 띠)를 정하고, 조각들은 그 네모 앞에서 끊는다.
 *    네모는 한 조각만 채운다: ① 같은 띠로 곧게 지나가는 한 쌍(가로 먼저) ② 띠가 네모에 꼭 맞는 높은 가로 벽 ③ 높은 세로 벽
 *    ④ 낮은 턱 ⑤ 아무도 못 채우면 기둥. 그래서 조각끼리 겹치지 않고(겹친 면이 깜빡이지 않는다) 모서리가 비지도 않는다.
 *  - 두 방이 모서리로만 닿은 자리(대각선)는 ㄱ자 둘로 따로 본다 — 바닥 귀퉁이에 기둥이 서지 않게.
 */
import type { OfficeWallItem, OfficeWallSkin } from '../../../shared/officeLayout.ts';
import { officeDoorRun, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from './officeGrid.ts';
import { officeWallLooksShown } from './officeSpaces.ts';
import { officeWallLookAt } from './officeWallSkins.ts';
import type { OfficeWallLook } from './officeWallSkins.ts';

/** 벽의 두께(칸). */
export const OFFICE_WALL_THICKNESS = 0.3;

/** tall: 다 올라온 벽. curb: 낮은 턱(카메라 쪽 바깥벽). */
export type OfficeWallStyle = 'tall' | 'curb';

/** 조각을 뚫는 문 하나: 벽을 따라 잰 구간(조각 안으로 잘라 둔 값). */
export interface OfficeWallOpening { item: OfficeWallItem; from: number; to: number }

/** 조각 가운데 보통 벽이 아닌 구간: 벽을 따라 잰 구간(조각의 끝에서는 조각의 끝까지 늘리거나 줄인 값)과 그 재질. */
export interface OfficeWallSkinSpan extends OfficeWallLook { from: number; to: number }

export interface OfficeWallPiece {
  /** 이 조각이 선 벽 구간(색·내려가기·문을 정한다). */
  run: OfficeWallRun;
  /** 바깥벽인지(건너편이 빈 땅). */
  outer: boolean;
  style: OfficeWallStyle;
  /** 가로 벽(동서로 뻗음)인지. */
  alongX: boolean;
  /** 벽을 따라 잰 구간 — 만나는 자리에서 끊거나 늘린 뒤의 값. alongX 면 x, 아니면 z. */
  a: number;
  b: number;
  /** 벽 선에 수직인 쪽의 가운데 자리와 두께. */
  across: number;
  thick: number;
  /** 이 조각을 뚫는 문(벽을 따라 순서대로, 서로 겹치지 않게). */
  doors: OfficeWallOpening[];
  /**
   * 보통 벽이 아닌 구간(벽을 따라 순서대로, 서로 겹치지 않게). 비어 있으면 통째로 보통 벽이다. 조각의 자리 · 두께 · 문은 재질과
   * 상관없이 같다 — 재질은 그 상자를 무엇으로 그릴지만 정한다(장면은 여기 적힌 대로 유리 · 난간을 세운다).
   */
  skins: OfficeWallSkinSpan[];
}

/**
 * 어느 조각도 채우지 못한 만나는 자리에 세우는 기둥. 보통은 다 올라온 높이다.
 * rail: 그 꼭짓점에서 만나는 벽 가운데 다 올라온 벽이 하나도 없고 난간이 있다(난간끼리, 또는 난간과 낮은 턱) — 기둥도 난간 높이로 세운다.
 */
export interface OfficeWallPost { x0: number; x1: number; z0: number; z1: number; /** 색을 따를 방. */ room: number; rail?: true }

export interface OfficeWallPlan { pieces: OfficeWallPiece[]; posts: OfficeWallPost[] }

const T = OFFICE_WALL_THICKNESS;
const EPS = 1e-6;

/** 칸 경계 하나에 서는 벽의 띠. */
interface Edge { p0: number; p1: number; style: OfficeWallStyle; room: number }
/** 꼭짓점에서 본 네 경계: 서·동은 가로 벽, 북·남은 세로 벽. */
type Member = 'W' | 'E' | 'N' | 'S';
interface Junction {
  x0: number; x1: number; z0: number; z1: number;
  /** 이 네모를 채우는 쪽. H·V 는 곧게 지나가는 한 쌍(가로·세로), post 는 기둥. */
  fill: Member | 'H' | 'V' | 'post';
  members: Partial<Record<Member, Edge>>;
}

/** 세로 경계(x = line): 서쪽 칸과 동쪽 칸 사이. */
function upright(line: number, west: number, east: number): Edge | undefined {
  if (west === east) return undefined;
  if (west < 0) return { p0: line - T, p1: line, style: 'tall', room: east };
  if (east < 0) return { p0: line, p1: line + T, style: 'tall', room: west };
  return { p0: line - T / 2, p1: line + T / 2, style: 'tall', room: east };
}

/** 가로 경계(z = line): 북쪽 칸과 남쪽 칸 사이. 남쪽이 빈 땅이면 카메라 쪽 바깥벽이라 낮은 턱이다. */
function level(line: number, north: number, south: number): Edge | undefined {
  if (north === south) return undefined;
  if (north < 0) return { p0: line - T, p1: line, style: 'tall', room: south };
  if (south < 0) return { p0: line, p1: line + T, style: 'curb', room: north };
  return { p0: line - T / 2, p1: line + T / 2, style: 'tall', room: south };
}

function resolve(members: Partial<Record<Member, Edge>>): Junction | null {
  const { W, E, N, S } = members;
  if (!(W || E) || !(N || S)) return null;
  const x0 = Math.min(N ? N.p0 : Infinity, S ? S.p0 : Infinity), x1 = Math.max(N ? N.p1 : -Infinity, S ? S.p1 : -Infinity);
  const z0 = Math.min(W ? W.p0 : Infinity, E ? E.p0 : Infinity), z1 = Math.max(W ? W.p1 : -Infinity, E ? E.p1 : -Infinity);
  const same = (a: Edge | undefined, b: Edge | undefined) => !!a && !!b && a.p0 === b.p0 && a.p1 === b.p1 && a.style === b.style;
  const fitsZ = (edge: Edge | undefined, style: OfficeWallStyle) => !!edge && edge.style === style && edge.p0 === z0 && edge.p1 === z1;
  const fitsX = (edge: Edge | undefined) => !!edge && edge.p0 === x0 && edge.p1 === x1;
  const fill: Junction['fill'] = same(W, E) ? 'H' : same(N, S) ? 'V'
    : fitsZ(W, 'tall') ? 'W' : fitsZ(E, 'tall') ? 'E'
    : fitsX(N) ? 'N' : fitsX(S) ? 'S'
    : fitsZ(W, 'curb') ? 'W' : fitsZ(E, 'curb') ? 'E' : 'post';
  return { x0, x1, z0, z1, fill, members };
}

/**
 * 벽 조각의 평면도. 문은 벽을 뚫는 것(officeDoorRun)만 자리를 비운다. wallSkins 는 벽의 재질(없으면 모두 보통 벽 —
 * 테라스의 바깥 둘레만은 칠하지 않아도 난간이다: domain/officeSpaces.ts 의 officeWallLooksShown).
 */
export function officeWallPlan(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], wallSkins?: readonly OfficeWallSkin[]): OfficeWallPlan {
  const looks = officeWallLooksShown(grid, wallItems, wallSkins);
  const cache = new Map<number, Junction[]>();
  const junctionsAt = (vx: number, vz: number): Junction[] => {
    const key = (vz - grid.z0) * (grid.w + 1) + (vx - grid.x0);
    let found = cache.get(key);
    if (found) return found;
    const nw = officeRoomAt(grid, vx - 1, vz - 1), ne = officeRoomAt(grid, vx, vz - 1), sw = officeRoomAt(grid, vx - 1, vz), se = officeRoomAt(grid, vx, vz);
    const N = upright(vx, nw, ne), S = upright(vx, sw, se), W = level(vz, nw, sw), E = level(vz, ne, se);
    // 대각선으로만 닿은 두 바닥: 빈 땅 쪽의 ㄱ자 둘로 나눠 본다.
    const sets: Array<Partial<Record<Member, Edge>>> = nw >= 0 && se >= 0 && ne < 0 && sw < 0 ? [{ N, E }, { W, S }]
      : ne >= 0 && sw >= 0 && nw < 0 && se < 0 ? [{ N, W }, { S, E }]
      : [{ N, S, W, E }];
    found = [];
    for (const members of sets) { const junction = resolve(members); if (junction) found.push(junction); }
    cache.set(key, found);
    return found;
  };
  /** 조각의 한쪽 끝: 꼭짓점에서 이 조각이 member 일 때 어디까지 가는지. at 은 꼭짓점의 자리(벽을 따라 잰 값). */
  const endAt = (vx: number, vz: number, member: Member, at: number): number => {
    const junction = junctionsAt(vx, vz).find((item) => item.members[member]);
    if (!junction) return at;
    const flat = member === 'W' || member === 'E';
    if (junction.fill === (flat ? 'H' : 'V')) return at;
    const near = member === 'W' ? junction.x0 : member === 'E' ? junction.x1 : member === 'N' ? junction.z0 : junction.z1;
    const far = member === 'W' ? junction.x1 : member === 'E' ? junction.x0 : member === 'N' ? junction.z1 : junction.z0;
    return junction.fill === member ? far : near;
  };

  const doors = wallItems.filter((item) => item.kind === 'door' && officeDoorRun(grid.walls, item) !== null);
  const pieces: OfficeWallPiece[] = [];
  for (const run of grid.walls) {
    const outer = run.other < 0, alongX = run.side === 'N' || run.side === 'S';
    // 방 사이 벽은 북·서로 적힌 쪽만 세운다(남·동으로 적힌 짝은 같은 벽이다).
    if (!outer && (run.side === 'S' || run.side === 'E')) continue;
    const across = run.side === 'N' ? run.line - (outer ? T / 2 : 0) : run.side === 'S' ? run.line + T / 2
      : run.line + (outer ? (run.side === 'W' ? -T / 2 : T / 2) : 0);
    const a = alongX ? endAt(run.from, run.line, 'E', run.from) : endAt(run.line, run.from, 'S', run.from);
    const b = alongX ? endAt(run.to, run.line, 'W', run.to) : endAt(run.line, run.to, 'N', run.to);
    const openings: OfficeWallOpening[] = [];
    let last = a;
    for (const item of doors
      .filter((door) => (door.side === 'N' || door.side === 'S') === alongX && door.line === run.line && door.from >= run.from - EPS && door.to <= run.to + EPS)
      .sort((p, q) => p.from - q.from)) {
      const from = Math.max(item.from, last), to = Math.min(item.to, b);
      if (to > from + EPS) { openings.push({ item, from, to }); last = to; }
    }
    // 재질: 칸마다 적힌 것을 이어진 구간으로 묶는다. 조각의 첫 칸 · 끝 칸은 조각의 끝(모서리를 채우거나 비운 자리)까지 간다.
    const skins: OfficeWallSkinSpan[] = [];
    if (looks.size) for (let at = run.from; at < run.to; at++) {
      const look = officeWallLookAt(looks, alongX ? 'h' : 'v', run.line, at);
      if (!look) continue;
      const from = at === run.from ? a : at, to = at + 1 === run.to ? b : at + 1, open = skins[skins.length - 1];
      if (open && open.to === from && open.kind === look.kind && open.dim === look.dim && open.blind === look.blind) open.to = to;
      else if (to > from + EPS) skins.push({ ...look, from, to });
    }
    pieces.push({ run, outer, style: run.side === 'S' ? 'curb' : 'tall', alongX, a, b, across, thick: T, doors: openings, skins });
  }

  const posts: OfficeWallPost[] = [];
  for (let vz = grid.z0; vz <= grid.z0 + grid.d; vz++) for (let vx = grid.x0; vx <= grid.x0 + grid.w; vx++) {
    for (const junction of junctionsAt(vx, vz)) {
      if (junction.fill !== 'post') continue;
      const owner = junction.members.N ?? junction.members.S ?? junction.members.W ?? junction.members.E;
      if (!owner) continue;
      const post: OfficeWallPost = { x0: junction.x0, x1: junction.x1, z0: junction.z0, z1: junction.z1, room: owner.room };
      // 만나는 벽이 난간(과 낮은 턱)뿐이면 기둥도 난간 높이다. 꼭짓점에서 본 네 경계: 북 · 남은 세로 벽의 칸, 서 · 동은 가로 벽의 칸.
      if (looks.size) {
        const at: Record<Member, OfficeWallLook | null> = {
          N: officeWallLookAt(looks, 'v', vx, vz - 1), S: officeWallLookAt(looks, 'v', vx, vz),
          W: officeWallLookAt(looks, 'h', vz, vx - 1), E: officeWallLookAt(looks, 'h', vz, vx),
        };
        let rails = 0, tall = false;
        for (const member of ['N', 'S', 'W', 'E'] as const) {
          const edge = junction.members[member];
          if (!edge) continue;
          if (at[member]?.kind === 'rail') rails += 1; else if (edge.style === 'tall') tall = true;
        }
        if (rails > 0 && !tall) post.rail = true;
      }
      posts.push(post);
    }
  }
  return { pieces, posts };
}

/**
 * 이 자리(칸, 소수)의 바닥 높이에 벽이 서 있는지 — 조각(문 자리는 빼고)이나 기둥 안이면 그것을 돌려준다.
 * 가장자리에 딱 걸친 자리는 안이 아니다. 화면에 그리는 데는 쓰지 않는다(확인용·테스트용).
 */
export function officeWallAt(plan: OfficeWallPlan, x: number, z: number): OfficeWallPiece | OfficeWallPost | null {
  for (const piece of plan.pieces) {
    const along = piece.alongX ? x : z, cross = piece.alongX ? z : x;
    if (!(along > piece.a && along < piece.b && cross > piece.across - piece.thick / 2 && cross < piece.across + piece.thick / 2)) continue;
    if (!piece.doors.some((door) => along > door.from - EPS && along < door.to + EPS)) return piece;
  }
  for (const post of plan.posts) if (x > post.x0 && x < post.x1 && z > post.z0 && z < post.z1) return post;
  return null;
}
