import assert from 'node:assert/strict';
import {
  OFFICE_MAX_RECTS_PER_ROOM, OFFICE_MAX_ROOMS, OFFICE_MAX_WALL_SKINS, isOfficeFloorArtId, officeSavedLayoutProblem, parseOfficeFloorPattern, parseOfficeSavedLayout,
  parseOfficeWallSkins,
} from '../../src/shared/officeLayout.ts';
import { officePruneWallSkins, officeWallEdgeStands, officeWallLooks, officeWallSpotOnRail } from '../../src/features/office/domain/officeWallSkins.ts';
import { sanitizeOfficeDeco } from '../../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../../src/features/office/domain/officeDeco.ts';
import { buildOfficeGrid, officeEdgePassable, officeHits, officeRoomAt } from '../../src/features/office/domain/officeGrid.ts';
import { officeWallLooksShown } from '../../src/features/office/domain/officeSpaces.ts';
import type { OfficeGrid } from '../../src/features/office/domain/officeGrid.ts';
import { officeWallItemFits, officeWallItemRun } from '../../src/features/office/domain/officeRooms.ts';
import { OFFICE_WALL_THICKNESS, officeWallAt, officeWallPlan } from '../../src/features/office/domain/officeWalls.ts';
import type { OfficeWallPlan } from '../../src/features/office/domain/officeWalls.ts';

/**
 * What must be true of every office, however it was put together — laid, lifted, joined, merged, doors on and off, undone.
 * Walking (the cell map) and drawing (the wall plan) are checked against each other edge by edge, so "blocked but nothing is
 * drawn" and "drawn but walked through" cannot come back unnoticed.
 *
 *  (a) two cells of one room that touch can always be stepped between (furniture aside), and no wall is drawn between them
 *  (b) a blocked edge has a wall drawn along all of it, a door has a clear opening, and where a wall is drawn nobody can stand
 *  (c) wall pieces never overlap, and stand only where two different rooms (or a room and bare ground) meet
 *  (d) written to a file and read back, the layout is the same
 *  (e) every room has floor and no cell belongs to two rooms; everything on a wall is on a wall that takes it
 *  (f) a floor's pattern is kept the way the file keeps it, and with every pattern taken off the cells and the walls are the same
 */

const T = OFFICE_WALL_THICKNESS;
/** five spots across a cell, one in the middle of each stretch a wall band can begin or end at (0, t/2, t, 1-t, 1-t/2, 1) */
const SPOTS = [0.075, 0.225, 0.5, 0.775, 0.925];
const INNER = [0.225, 0.5, 0.775];
/** how far from the middle of a wall's band it is sampled (well inside the half thickness) */
const OFF = 0.04;

/** How many wall boxes stand on each spot (door openings are not taken out: the wall above a door is a box too). */
function footprints(grid: OfficeGrid, plan: OfficeWallPlan): { each(visit: (x: number, z: number, count: number) => void): void } {
  const x0 = grid.x0 - 1, z0 = grid.z0 - 1, w = grid.w + 2, d = grid.d + 2, n = SPOTS.length;
  const counts = new Uint8Array(w * n * d * n);
  const mark = (bx0: number, bx1: number, bz0: number, bz1: number) => {
    for (let cz = Math.max(z0, Math.floor(bz0)); cz < Math.min(z0 + d, Math.ceil(bz1)); cz++) for (let j = 0; j < n; j++) {
      const z = cz + SPOTS[j];
      if (!(z > bz0 && z < bz1)) continue;
      for (let cx = Math.max(x0, Math.floor(bx0)); cx < Math.min(x0 + w, Math.ceil(bx1)); cx++) for (let i = 0; i < n; i++) {
        const x = cx + SPOTS[i];
        if (x > bx0 && x < bx1) counts[((cz - z0) * n + j) * w * n + (cx - x0) * n + i] += 1;
      }
    }
  };
  for (const piece of plan.pieces) {
    const lo = piece.across - piece.thick / 2, hi = piece.across + piece.thick / 2;
    if (piece.alongX) mark(piece.a, piece.b, lo, hi); else mark(lo, hi, piece.a, piece.b);
  }
  for (const post of plan.posts) mark(post.x0, post.x1, post.z0, post.z1);
  return {
    each: (visit) => {
      for (let cz = z0; cz < z0 + d; cz++) for (let j = 0; j < n; j++) for (let cx = x0; cx < x0 + w; cx++) for (let i = 0; i < n; i++) {
        const count = counts[((cz - z0) * n + j) * w * n + (cx - x0) * n + i];
        if (count) visit(cx + SPOTS[i], cz + SPOTS[j], count);
      }
    },
  };
}

/** Whether a wall piece (its doorways included) or a post covers this spot. */
function standsAt(plan: OfficeWallPlan, x: number, z: number): boolean {
  return plan.pieces.some((piece) => {
    const along = piece.alongX ? x : z, cross = piece.alongX ? z : x;
    return along > piece.a && along < piece.b && cross > piece.across - piece.thick / 2 && cross < piece.across + piece.thick / 2;
  }) || plan.posts.some((post) => x > post.x0 && x < post.x1 && z > post.z0 && z < post.z1);
}

export interface OfficeChecked { grid: OfficeGrid; plan: OfficeWallPlan; edges: { blocked: number; doors: number; open: number } }

/** Throws (assert) on the first thing that is wrong. Returns what it built, for tests that look closer. */
export function checkOffice(deco: OfficeDeco): OfficeChecked {
  const layout = deco.layout, rooms = layout.rooms;
  // walking is judged with no furniture in the way: this is about floors and walls
  const grid = buildOfficeGrid(layout), plan = officeWallPlan(grid, layout.wallItems, layout.wallSkins);
  const roomAt = (cx: number, cz: number) => officeRoomAt(grid, cx, cz);
  const at = (x: number, z: number) => `(${+x.toFixed(3)}, ${+z.toFixed(3)})`;

  // (e) rooms
  assert.ok(rooms.length >= 1 && rooms.length <= OFFICE_MAX_ROOMS, `${rooms.length} rooms`);
  assert.equal(new Set(rooms.map((room) => room.id)).size, rooms.length, 'room ids are unique');
  const owned = new Array<number>(rooms.length).fill(0);
  for (let k = 0; k < grid.cells.length; k++) if (grid.cells[k] >= 0) owned[grid.cells[k]] += 1;
  rooms.forEach((room, index) => {
    assert.ok(room.rects.length >= 1 && room.rects.length <= OFFICE_MAX_RECTS_PER_ROOM, `${room.id}: ${room.rects.length} rectangles`);
    const area = room.rects.reduce((sum, rect) => sum + rect.w * rect.d, 0);
    assert.ok(owned[index] > 0, `${room.id} has no floor left but is still in the list`);
    assert.equal(owned[index], area, `${room.id}: its rectangles overlap each other or another room's`);
  });
  layout.wallItems.forEach((item) => {
    assert.ok(officeWallItemRun(grid, item), `${item.id} is not on a wall that takes it`);
    assert.ok(officeWallItemFits(grid, layout.wallItems, item, item.id), `${item.id} overlaps another thing on the wall`);
  });
  assert.equal(new Set(layout.wallItems.map((item) => item.id)).size, layout.wallItems.length, 'wall item ids are unique');
  assert.equal(sanitizeOfficeDeco(deco), deco, 'nothing to repair on reading: furniture on the floor, my seat a chair that is there');

  // (a) (b) every edge between two cells
  const edges = { blocked: 0, doors: 0, open: 0 };
  const doorOn = (vertical: boolean, line: number, from: number) => layout.wallItems.some((item) => item.kind === 'door'
    && (item.side === 'W' || item.side === 'E') === vertical && item.line === line && item.from <= from + 1e-9 && item.to >= from + 1 - 1e-9);
  const edge = (vertical: boolean, cx: number, cz: number) => {
    const a = vertical ? roomAt(cx - 1, cz) : roomAt(cx, cz - 1), b = roomAt(cx, cz);
    if (a < 0 && b < 0) return;
    const line = vertical ? cx : cz, from = vertical ? cz : cx;
    const spot = (across: number, along: number) => (vertical ? { x: across, z: from + along } : { x: from + along, z: across });
    const passable = officeEdgePassable(grid, cx, cz, vertical), mid = spot(line, 0.5);
    const name = `${vertical ? 'x' : 'z'} = ${line} at ${from}`;
    if (a === b) {
      edges.open += 1;
      assert.equal(passable, true, `inside one room, blocked: ${name}`);
      assert.equal(officeHits(grid, mid.x, mid.z), false, `inside one room, a body cannot stand across ${name}`);
      for (const along of INNER) { const p = spot(line, along); assert.equal(officeWallAt(plan, p.x, p.z), null, `a wall is drawn inside one room at ${at(p.x, p.z)}`); }
      return;
    }
    // where the wall's band lies: outside the floor for an outer wall, on the line between two rooms
    const across = a < 0 ? line - T / 2 : b < 0 ? line + T / 2 : line;
    if (passable) {
      edges.doors += 1;
      assert.ok(doorOn(vertical, line, from), `passable between two rooms with no door there: ${name}`);
      const p = spot(across, 0.5);
      assert.equal(officeWallAt(plan, p.x, p.z), null, `a door that is walked through but drawn shut: ${name}`);
      assert.equal(officeHits(grid, mid.x, mid.z), false, `a door nobody fits through: ${name}`);
      return;
    }
    edges.blocked += 1;
    assert.equal(doorOn(vertical, line, from) && a >= 0 && b >= 0, false, `a door that does not open: ${name}`);
    assert.equal(officeHits(grid, mid.x, mid.z), true, `two rooms (or the edge of the floor) with nothing to stop a body: ${name}`);
    // either side of the middle of the band (the middle itself can be the seam where two pieces of a crossing wall meet end to end).
    // The last stretch before a corner belongs to the wall that crosses there; if that wall has a door right at the corner, the
    // doorway reaches into it — so at the two end spots a wall with a door in it counts, in between only solid wall does.
    for (const along of SPOTS) for (const off of [-OFF, OFF]) {
      const p = spot(across + off, along), solid = officeWallAt(plan, p.x, p.z) !== null;
      assert.ok(INNER.includes(along) ? solid : solid || standsAt(plan, p.x, p.z), `blocked but nothing is drawn at ${at(p.x, p.z)} — ${name}`);
    }
  };
  for (let cz = grid.z0; cz <= grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx <= grid.x0 + grid.w; cx++) {
    if (cz < grid.z0 + grid.d) edge(true, cx, cz);
    if (cx < grid.x0 + grid.w) edge(false, cx, cz);
  }

  // (c) the pieces themselves
  const drawn = grid.walls.filter((run) => run.other < 0 || run.side === 'N' || run.side === 'W');
  assert.equal(plan.pieces.length, drawn.length, 'one piece for every wall that is drawn');
  for (const piece of plan.pieces) {
    assert.ok(grid.walls.includes(piece.run));
    assert.ok(piece.b > piece.a + 0.1, `a wall piece of no length on ${piece.run.side} ${piece.run.line} ${piece.run.from}~${piece.run.to}`);
    assert.ok(piece.a >= piece.run.from - T - 1e-9 && piece.b <= piece.run.to + T + 1e-9);
    let last = piece.a;
    for (const door of piece.doors) { assert.ok(door.from >= last - 1e-9 && door.to > door.from && door.to <= piece.b + 1e-9); last = door.to; }
  }
  const differ = (vertical: boolean, cx: number, cz: number) => (vertical ? roomAt(cx - 1, cz) : roomAt(cx, cz - 1)) !== roomAt(cx, cz);
  const nearEdge = (x: number, z: number) => {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let ez = cz - 1; ez <= cz + 2; ez++) for (let ex = cx - 1; ex <= cx + 2; ex++) {
      if (differ(true, ex, ez) && Math.max(Math.abs(x - ex), ez - z, z - ez - 1) <= T + 1e-9) return true;
      if (differ(false, ex, ez) && Math.max(Math.abs(z - ez), ex - x, x - ex - 1) <= T + 1e-9) return true;
    }
    return false;
  };
  footprints(grid, plan).each((x, z, count) => {
    assert.equal(count, 1, `${count} wall pieces overlap at ${at(x, z)}`);
    assert.ok(nearEdge(x, z), `a wall stands at ${at(x, z)}, away from any edge between rooms`);
    if (officeWallAt(plan, x, z)) assert.equal(officeHits(grid, x, z), true, `a wall is drawn at ${at(x, z)} but a body can stand there`);
  });

  // (d) saved and read again
  const written = JSON.stringify({ version: 1, layout, mySeat: deco.mySeat });
  assert.equal(officeSavedLayoutProblem(JSON.parse(written)), null);
  const again = parseOfficeSavedLayout(JSON.parse(written));
  assert.ok(again, 'what was saved is read');
  assert.deepEqual(again.layout, layout);
  assert.equal(again.mySeat, deco.mySeat);
  const regrid = buildOfficeGrid(again.layout);
  assert.deepEqual([regrid.x0, regrid.z0, regrid.w, regrid.d, [...regrid.cells], regrid.walls, [...regrid.openEdges].sort()],
    [grid.x0, grid.z0, grid.w, grid.d, [...grid.cells], grid.walls, [...grid.openEdges].sort()]);

  // (f) a floor's pattern is a picture and nothing more
  rooms.forEach((room) => {
    if (!('pattern' in room)) return;
    // written the one way the file keeps it: a known kind, the usual size and the plain planks never spelled out
    assert.deepEqual(parseOfficeFloorPattern(room.pattern), room.pattern, `${room.id}: a pattern the file would change or drop`);
    assert.notDeepEqual(room.pattern, { kind: 'wood' }, `${room.id}: plain planks are written as no pattern at all`);
    if (room.pattern!.kind === 'art') assert.ok(isOfficeFloorArtId(room.pattern!.art), `${room.id}: tiled with something that is not a floor picture`);
  });
  // taken off every room, the office is walked and walled exactly the same
  const bare = buildOfficeGrid({ rooms: rooms.map(({ pattern: _pattern, ...room }) => room), wallItems: layout.wallItems });
  assert.deepEqual([bare.x0, bare.z0, bare.w, bare.d, [...bare.cells], [...bare.walkable], bare.walls, [...bare.openEdges].sort()],
    [grid.x0, grid.z0, grid.w, grid.d, [...grid.cells], [...grid.walkable], grid.walls, [...grid.openEdges].sort()], 'a pattern changed what is walked on');
  const barePlan = officeWallPlan(bare, layout.wallItems);
  const flat = (it: OfficeWallPlan) => [it.pieces.map((piece) => [piece.alongX, piece.across, piece.thick, piece.a, piece.b, piece.doors]), it.posts];
  assert.deepEqual(flat(barePlan), flat(plan), 'a pattern or a wall material changed the walls');

  // (g) a wall's material is a picture and nothing more
  const skins = layout.wallSkins;
  assert.notDeepEqual(skins, [], 'no materials is written as no key at all');
  if (skins) {
    assert.ok(skins.length <= OFFICE_MAX_WALL_SKINS);
    // written the one way the file keeps it, and only where a wall stands
    assert.deepEqual(parseOfficeWallSkins(JSON.parse(JSON.stringify(skins))), skins, 'a material the file would change or drop');
    assert.equal(officePruneWallSkins(grid, skins), skins, 'a material on an edge with no wall, or not written the one way');
    const looks = officeWallLooks(skins);
    assert.equal(looks.size, skins.reduce((sum, skin) => sum + skin.to - skin.from, 0), 'two materials written for one edge');
    for (const key of looks.keys()) { const [dir, line, at] = key.split(':'); assert.ok(officeWallEdgeStands(grid, dir as 'h' | 'v', Number(line), Number(at)), `a material where no wall stands: ${key}`); }
    // nothing hangs in the air: a board, a window or a terrace door is never on a railing
    for (const item of layout.wallItems) if (item.kind !== 'door') assert.equal(officeWallSpotOnRail(skins, item), false, `${item.id} hangs on a railing`);
    // taken off, the office is walked exactly the same (the grid never reads the materials)
    const { wallSkins: _off, ...plainLayout } = layout;
    const plainGrid = buildOfficeGrid(plainLayout);
    assert.deepEqual([[...plainGrid.cells], [...plainGrid.walkable], plainGrid.walls, [...plainGrid.openEdges].sort()], [[...grid.cells], [...grid.walkable], grid.walls, [...grid.openEdges].sort()]);
  }
  // what is drawn is what was painted — plus, on a terrace's outer edge where nothing was painted and nothing hangs, a railing
  // (3차 3-2: a default look that is never written to the file). Indoors nothing is added.
  const painted = officeWallLooks(skins), shown = officeWallLooksShown(grid, layout.wallItems, skins);
  for (const [key, look] of painted) assert.deepEqual(shown.get(key), look, `a painted edge is shown as something else: ${key}`);
  for (const [key, look] of shown) {
    if (painted.has(key)) continue;
    const [dir, line, at] = key.split(':'), flatEdge = dir === 'h';
    assert.deepEqual(look, { kind: 'rail', dim: 1, blind: 0 }, `an edge nobody painted is shown as ${look.kind}: ${key}`);
    const run = grid.walls.find((one) => (one.side === 'N' || one.side === 'S') === flatEdge && one.line === Number(line) && one.from <= Number(at) && one.to > Number(at));
    assert.ok(run && run.other < 0 && layout.rooms[run.room].kind === 'terrace', `a railing nobody painted, not on a terrace's outer edge: ${key}`);
    for (const item of layout.wallItems) {
      assert.ok((item.side === 'N' || item.side === 'S') !== flatEdge || item.line !== Number(line) || item.to <= Number(at) + 1e-9 || item.from >= Number(at) + 1 - 1e-9, `${item.id} hangs on a terrace's railing`);
    }
  }
  if (!layout.rooms.some((one) => one.kind === 'terrace')) assert.equal(shown.size, painted.size);
  // every edge that is shown as a material is carried by exactly one piece of the plan, and the plan's spans tile each piece end to end
  let carried = 0;
  for (const piece of plan.pieces) {
    let last = piece.a;
    for (const span of piece.skins) {
      assert.ok(span.from >= last - 1e-9 && span.to > span.from && span.to <= piece.b + 1e-9, 'a material span outside its piece or over the one before');
      last = span.to;
      // (a piece's first and last cell reach to the piece's own ends, which a corner may have cut short or let run on)
      for (let cell = piece.run.from; cell < piece.run.to; cell++) if (cell + 1 > span.from + 1e-6 && cell < span.to - 1e-6) carried += 1;
    }
  }
  assert.equal(carried, shown.size, 'every edge with a material is drawn by one wall piece');
  // a door's leaf, a window's shape and blind are written only on the kinds that have them
  for (const item of layout.wallItems) {
    if (item.kind !== 'door' && item.kind !== 'terrace') assert.equal('leaf' in item, false, `${item.id}: a leaf on something that is not a door`);
    if (item.kind !== 'window') assert.equal('form' in item || 'blind' in item, false, `${item.id}: a window's option on something that is not a window`);
    assert.ok(item.y0 >= 0 && item.y1 <= 3 && item.y1 > item.y0, `${item.id}: out of the wall's height`);
  }
  return { grid, plan, edges };
}

/** Every cell that can be walked to from this one, by the edges a body may cross. */
export function officeReach(grid: OfficeGrid, cx: number, cz: number): Set<string> {
  const seen = new Set<string>(), queue: Array<[number, number]> = [];
  if (officeRoomAt(grid, cx, cz) >= 0) { seen.add(`${cx},${cz}`); queue.push([cx, cz]); }
  while (queue.length) {
    const [x, z] = queue.pop()!;
    const next: Array<[number, number, boolean]> = [
      [x - 1, z, officeEdgePassable(grid, x, z, true)], [x + 1, z, officeEdgePassable(grid, x + 1, z, true)],
      [x, z - 1, officeEdgePassable(grid, x, z, false)], [x, z + 1, officeEdgePassable(grid, x, z + 1, false)],
    ];
    for (const [nx, nz, ok] of next) if (ok && !seen.has(`${nx},${nz}`)) { seen.add(`${nx},${nz}`); queue.push([nx, nz]); }
  }
  return seen;
}
