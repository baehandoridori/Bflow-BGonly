import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_TEXEL } from '../src/shared/officeLayout.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';
import {
  OFFICE_FRONT_FACES, OFFICE_FURNITURE, OFFICE_FURNITURE_GROUPS, OFFICE_FURNITURE_KINDS, OFFICE_SEAT_FACES, OFFICE_TINT_CEIL, OFFICE_TINT_FLOOR, officeFurniture, officeFurnitureInk,
  officeFurnitureOption, officeFurnitureRaise, officeFurnitureSolids, officeLookWith, officeNearestOpenSeat, officePropOption, officePropPoint, officePropRect, officePropSize,
  officePropSolid, officePropTint, officePropTop, officeSeats,
} from '../src/features/office/domain/officeFurniture.ts';
import { createOfficePixels, fillOfficeRect, officeShade } from '../src/features/office/domain/officePixels.ts';
import {
  officeCabinetPixels, officeCounterPixels, officeDrawerPixels, officeFridgePixels, officeGridPixels, officeParasolPixels, officePlantPixels, officeRugPixels, officeScreenPixels,
  officeShelfPixels, officeShowcasePixels, officeTreePixels,
} from '../src/features/office/domain/officeFurnitureArt.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { OFFICE_SEAT_REACH } from '../src/features/office/domain/officeInput.ts';
import { OFFICE_FURNITURE_BUILDERS } from '../src/features/office/render/officeFurnitureMesh.ts';

const prop = (kind: string, x: number, z: number, rot: OfficeProp['rot'] = 0, id = 'p-1'): OfficeProp => ({ id, kind, x, z, rot });
/** The four sides of a rectangle, to a millionth of a cell (0.02 margins do not add up exactly in binary). */
function sides(actual: { x0: number; z0: number; x1: number; z1: number } | null, expected: [number, number, number, number], note?: string): void {
  assert.ok(actual, note);
  assert.deepEqual([actual.x0, actual.z0, actual.x1, actual.z1].map((v) => Math.round(v * 1e6) / 1e6), expected, note);
}

/** The nine kinds that were there from the start. Saved layouts are full of them: their names, sizes and first colours never move. */
const NINE = ['desk', 'chair', 'sofa', 'table', 'shelf', 'cabinet', 'partition', 'plant', 'rug'];

test('thirty furniture templates in five groups, each with a name, a footprint, colours and a way to draw it — the first nine as they always were', () => {
  assert.deepEqual(OFFICE_FURNITURE_GROUPS.map((group) => `${group.key}:${group.name}`), ['work:사무', 'rest:휴게', 'pantry:탕비', 'toilet:화장실', 'outdoor:야외']);
  const byGroup = (key: string) => OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].group === key).map((kind) => OFFICE_FURNITURE[kind].name);
  assert.deepEqual(byGroup('work'), ['책상', '의자', '서랍장', '책장', '수납장', '칸막이', '복합기']);
  assert.deepEqual(byGroup('rest'), ['소파', '2인 소파', '1인 소파', '스툴', '탁자', '낮은 탁자', '바 테이블', '화분', '러그']);
  assert.deepEqual(byGroup('pantry'), ['냉장고', '음료 냉장고', '싱크대', '전자레인지', '커피 머신', '정수기', '쓰레기통']);
  assert.deepEqual(byGroup('toilet'), ['변기', '세면대']);
  assert.deepEqual(byGroup('outdoor'), ['벤치', '야외 테이블', '파라솔', '재떨이', '큰 화분']);
  assert.equal(OFFICE_FURNITURE_KINDS.length, 30);
  assert.equal(new Set(OFFICE_FURNITURE_KINDS).size, 30);
  // the list is in group order: the panel shows each group as one run of it
  const order = OFFICE_FURNITURE_GROUPS.map((group) => group.key as string);
  const groups = OFFICE_FURNITURE_KINDS.map((kind) => order.indexOf(OFFICE_FURNITURE[kind].group ?? ''));
  assert.ok(groups.every((at, index) => at >= 0 && (index === 0 || at >= groups[index - 1])), groups.join(''));
  assert.deepEqual(Object.keys(OFFICE_FURNITURE).sort(), [...OFFICE_FURNITURE_KINDS].sort());
  assert.deepEqual(NINE.filter((kind) => !OFFICE_FURNITURE_KINDS.includes(kind)), []);
  assert.deepEqual(NINE.map((kind) => OFFICE_FURNITURE[kind].name), ['책상', '의자', '소파', '탁자', '책장', '수납장', '칸막이', '화분', '러그']);
  assert.deepEqual(NINE.map((kind) => `${OFFICE_FURNITURE[kind].w}x${OFFICE_FURNITURE[kind].d}`), ['2x1', '1x1', '3x1', '1x1', '2x1', '2x1', '2x1', '1x1', '4x4']);
  assert.deepEqual(NINE.map((kind) => OFFICE_FURNITURE[kind].solid), ['full', 0.3, 'full', 0.45, 'full', 'full', 'thin', 0.3, null], 'what blocks the way did not change either');
  // a kind is an id in the saved file: short, lowercase, nothing a released version would refuse
  for (const kind of OFFICE_FURNITURE_KINDS) assert.match(kind, /^[a-z][a-z0-9]{1,15}$/, kind);
  for (const kind of OFFICE_FURNITURE_KINDS) {
    const template = OFFICE_FURNITURE[kind];
    assert.equal(template.kind, kind);
    assert.ok(template.colors.length >= 3, kind);
    for (const colour of template.colors) assert.match(colour, /^#[0-9a-f]{6}$/, kind);
    // the table and the drawing go together: a template with no builder would be an invisible obstacle
    assert.equal(typeof OFFICE_FURNITURE_BUILDERS[kind], 'function', kind);
  }
  assert.deepEqual(Object.keys(OFFICE_FURNITURE_BUILDERS).sort(), [...OFFICE_FURNITURE_KINDS].sort());
  // only a chair or a stool can be my seat, only the two plants stand upright, only the rug is walked over
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].seat), ['chair', 'stool']);
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].upright), ['plant', 'tree']);
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].solid === null), ['rug']);
  // anyone sits on these (F): as many spots as it seats
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].rest).map((kind) => `${kind}:${OFFICE_FURNITURE[kind].rest!.spots.length}`),
    ['sofa:3', 'sofa2:2', 'armchair:1', 'stool:1', 'toilet:1', 'bench:2']);
  // only the desk has a shape option, and its base is the one monitor every desk had before there was a choice
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].options), ['desk']);
  assert.deepEqual(OFFICE_FURNITURE.desk.options, [{ key: 'screens', name: '모니터', base: 1, choices: [{ value: 0, name: '없음' }, { value: 1, name: '하나' }, { value: 2, name: '둘' }, { value: 3, name: '셋' }] }]);
  // an unknown kind, an inherited name, a non-string: no template
  for (const unknown of ['bed', 'toString', 'constructor', '__proto__', '', 3, null, undefined]) assert.equal(officeFurniture(unknown), null, String(unknown));
  assert.equal(officePropTint({ kind: 'desk' }), '#d8b98f');
  assert.equal(officePropTint({ kind: 'desk', tint: '#55597a' }), '#55597a');
});

test('the colours to pick from: ten or so for cloth, six or more wood tones — and the first of each kind is the colour it always had', () => {
  // a piece saved with no colour of its own is drawn in the first one: these nine must never move
  assert.deepEqual(NINE.map((kind) => OFFICE_FURNITURE[kind].colors[0]),
    ['#d8b98f', '#55597a', '#7a70d8', '#d8b98f', '#7d6858', '#d8b98f', '#bdb5a7', '#b9684a', '#4b4a6a']);
  // every colour that could be picked before is still there to pick (a saved piece still finds its swatch pressed)
  const before: Record<string, string[]> = {
    desk: ['#d8b98f', '#e9e4d8', '#8a6f5a', '#55597a'], chair: ['#55597a', '#7a70d8', '#b9684a', '#2f8f86'], sofa: ['#7a70d8', '#b9684a', '#4f8a5b', '#55597a'],
    table: ['#d8b98f', '#e9e4d8', '#8a6f5a', '#55597a'], shelf: ['#7d6858', '#d8b98f', '#55597a'], cabinet: ['#d8b98f', '#e9e4d8', '#8a6f5a'],
    partition: ['#bdb5a7', '#7a70d8', '#4b4a6a', '#2f8f86'], plant: ['#b9684a', '#e9e4d8', '#55597a'], rug: ['#4b4a6a', '#7b5a4a', '#3c6f49', '#55597a'],
  };
  for (const kind of NINE) for (const colour of before[kind]) assert.ok(OFFICE_FURNITURE[kind].colors.includes(colour), `${kind} lost ${colour}`);
  for (const kind of ['chair', 'sofa', 'partition', 'rug', 'sofa2', 'armchair', 'stool', 'parasol']) assert.equal(OFFICE_FURNITURE[kind].colors.length, 10, `${kind}: cloth comes in ten`);
  for (const kind of ['desk', 'table', 'shelf', 'cabinet', 'lowtable', 'bartable', 'drawer', 'bench']) assert.equal(OFFICE_FURNITURE[kind].colors.length, 8, `${kind}: wood tones and two painted ones`);
  assert.ok(OFFICE_FURNITURE.plant.colors.length >= 6);
  // appliances and porcelain start white, metal starts as metal: what a pantry looks like before anyone picks a colour
  assert.deepEqual(['fridge', 'printer', 'water', 'toilet'].map((kind) => OFFICE_FURNITURE[kind].colors[0]), ['#e9e6df', '#e9e6df', '#e9e6df', '#e9e6df']);
  assert.deepEqual(['bin', 'ashtray', 'patiotable'].map((kind) => OFFICE_FURNITURE[kind].colors[0]), ['#8f93a6', '#8f93a6', '#8f93a6']);
  for (const kind of OFFICE_FURNITURE_KINDS) {
    const colours = OFFICE_FURNITURE[kind].colors;
    assert.equal(new Set(colours).size, colours.length, `${kind}: a colour twice`);
    for (const colour of colours) {
      // muted, like the rest of the pixel art: nothing fluorescent (no channel at full blast next to one near nothing)…
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
      const max = Math.max(r, g, b), min = Math.min(r, g, b), luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      assert.ok(max === 0 || (max - min) / max <= 0.72, `${kind} ${colour}: too loud`);
      assert.ok(!(max > 235 && max - min > 90), `${kind} ${colour}: too bright and too coloured at once`);
      // …and none so dark or so light that the faces of a piece run together (these are drawn exactly as picked)
      assert.ok(luma >= OFFICE_TINT_FLOOR && luma <= OFFICE_TINT_CEIL, `${kind} ${colour}: ${luma.toFixed(2)}`);
      assert.equal(officeFurnitureInk(colour), colour, `${kind} ${colour} is drawn as it is`);
      assert.equal(officeFurnitureRaise(colour, 0.12), officeShade(colour, 0.12));
    }
  }
});

test('a colour picked by hand may be anything: near black it is lifted a little to draw with, near white the raised faces go darker instead of lighter', () => {
  // the faces of a piece are shades of the colour: darker ones multiply it, lighter ones add white. Black has nothing to
  // multiply and white has nothing to add, so both ends would come out as one flat blob.
  assert.equal(officeFurnitureInk('#000000'), '#292929', 'black is drawn a little way up — still black to the eye, but with room below it');
  assert.equal(officeFurnitureInk('#ffffff'), '#ffffff');
  assert.equal(officeFurnitureInk('#3a3d52'), '#3a3d52', 'the darkest swatch is left alone');
  let last = -1;
  for (let v = 0; v <= 80; v++) {
    const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`, drawn = parseInt(officeFurnitureInk(hex).slice(1, 3), 16);
    assert.ok(drawn >= v, `${hex} is never drawn darker than picked`);
    assert.ok(drawn >= last, `${hex}: a darker pick is never drawn lighter than a lighter one (${drawn} after ${last})`);
    last = drawn;
    // three faces told apart: the top, the front and the side of a desk
    const tones = [0, -0.17, -0.29, -0.4].map((k) => parseInt(officeShade(officeFurnitureInk(hex), k).slice(1, 3), 16));
    for (let i = 1; i < tones.length; i++) assert.ok(tones[i - 1] - tones[i] >= 3, `${hex}: faces ${tones.join(', ')}`);
  }
  for (const odd of ['red', '', '#fff']) assert.equal(officeFurnitureInk(odd), '#292929', 'what is no colour is drawn as black would be, not thrown');
  // a dark colour keeps its hue: navy is lifted, not greyed out
  const navy = officeFurnitureInk('#000040');
  assert.ok(parseInt(navy.slice(5, 7), 16) - parseInt(navy.slice(1, 3), 16) > 40, navy);
  // raised faces (the top of a sofa's back, the top of a partition)
  assert.equal(officeFurnitureRaise('#7a70d8', 0.12), officeShade('#7a70d8', 0.12), 'as it always was');
  assert.equal(officeFurnitureRaise('#e9e4d8', 0.15), officeShade('#e9e4d8', 0.15), 'the lightest swatch too');
  assert.equal(officeFurnitureRaise('#ffffff', 0.12), officeShade('#ffffff', -0.06));
  for (const light of ['#ffffff', '#fdfdfd', '#f4f4ee', '#ffff00']) {
    assert.notEqual(officeFurnitureRaise(light, 0.12), light, `${light}: the raised face is told from the one beside it`);
  }
  // the pictures painted for a piece keep their lines at both ends too (the cabinet's doors, the shelf's frame, the rug's border)
  const tones = (px: { data: Uint8ClampedArray | Uint8Array }) => { const seen = new Set<number>(); for (let i = 0; i < px.data.length; i += 4) seen.add((px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2]); return seen.size; };
  const usual = { cabinet: tones(officeCabinetPixels('#d8b98f')), rug: tones(officeRugPixels('#4b4a6a')), shelf: tones(officeShelfPixels('#7d6858')) };
  assert.ok(usual.cabinet >= 3 && usual.rug >= 3 && usual.shelf >= 3, JSON.stringify(usual));
  for (const tint of ['#000000', '#101010', '#ffffff', '#ff0000', '#00ff00', '#0000ff']) {
    const ink = officeFurnitureInk(tint);
    assert.equal(tones(officeCabinetPixels(ink)), usual.cabinet, `cabinet in ${tint}`);
    assert.equal(tones(officeRugPixels(ink)), usual.rug, `rug in ${tint}`);
    assert.equal(tones(officeShelfPixels(ink)), usual.shelf, `shelf in ${tint}`);
  }
});

test('turning a piece turns the cells it takes: 2x1 becomes 1x2 on odd turns', () => {
  assert.deepEqual([0, 1, 2, 3].map((rot) => officePropSize({ kind: 'desk', rot: rot as OfficeProp['rot'] })), [{ w: 2, d: 1 }, { w: 1, d: 2 }, { w: 2, d: 1 }, { w: 1, d: 2 }]);
  assert.deepEqual([0, 1].map((rot) => officePropSize({ kind: 'sofa', rot: rot as OfficeProp['rot'] })), [{ w: 3, d: 1 }, { w: 1, d: 3 }]);
  assert.deepEqual([0, 1, 2, 3].map((rot) => officePropSize({ kind: 'chair', rot: rot as OfficeProp['rot'] })), Array(4).fill({ w: 1, d: 1 }));
  assert.deepEqual(officePropRect(prop('desk', 2, 4, 0)), { x0: 2, z0: 4, x1: 4, z1: 5 });
  assert.deepEqual(officePropRect(prop('desk', 2.5, 4, 1)), { x0: 2.5, z0: 4, x1: 3.5, z1: 6 });
  assert.deepEqual(officePropRect(prop('rug', 11.5, 6)), { x0: 11.5, z0: 6, x1: 15.5, z1: 10 });
  assert.equal(officePropSize({ kind: 'bed', rot: 0 }), null);
  assert.equal(officePropRect(prop('bed', 1, 1)), null);
});

test('what blocks the way: the whole footprint, a thin strip that turns with the partition, a core, or nothing', () => {
  sides(officePropSolid(prop('desk', 2, 4)), [2.02, 4.02, 3.98, 4.98]);
  sides(officePropSolid(prop('desk', 2, 4, 1)), [2.02, 4.02, 2.98, 5.98], 'turned: 1x2');
  sides(officePropSolid(prop('partition', 4, 2, 0)), [4.02, 2.4, 5.98, 2.6], 'a strip across the middle');
  sides(officePropSolid(prop('partition', 4, 2, 1)), [4.4, 2.02, 4.6, 3.98], 'turned: the strip runs north to south');
  sides(officePropSolid(prop('chair', 3, 3)), [3.2, 3.2, 3.8, 3.8]);
  sides(officePropSolid(prop('table', 3, 3)), [3.05, 3.05, 3.95, 3.95]);
  assert.equal(officePropSolid(prop('rug', 3, 3)), null, 'a rug is walked over');
  assert.equal(officePropSolid(prop('bed', 3, 3)), null, 'an unknown kind blocks nothing');
  assert.equal(officeFurnitureSolids([prop('desk', 2, 4), prop('rug', 3, 3), prop('bed', 1, 1), prop('plant', 0, 0)]).length, 2);
});

test('furniture changes the collision map and the route at once', () => {
  const empty = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.equal(officeHits(empty, 3, 4.5), false);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(DEFAULT_OFFICE_LAYOUT.props));
  assert.equal(officeHits(grid, 3, 4.5), true, 'inside a desk');
  assert.equal(officeCellWalkable(grid, 2, 4), false);
  assert.equal(officeHits(grid, 13.5, 7.5), false, 'a rug does not block');
  // the first spot is free, and the walk to the seat goes round the desks
  const { spawn } = DEFAULT_OFFICE_LAYOUT;
  assert.equal(officeHits(grid, spawn.x, spawn.z), false);
  const seat = officeSeats(DEFAULT_OFFICE_LAYOUT.props).find((item) => item.id === DEFAULT_OFFICE_MY_SEAT);
  assert.deepEqual(seat, { id: 'p-17', x: 9, z: 6.5, face: 'U' });
  const path = findOfficePath(grid, spawn.x, spawn.z, 9, 7);
  assert.ok(path && path.length > 0, 'a way to the cell in front of my seat');
  assert.ok(Math.hypot(9.5 - seat!.x, 7.5 - seat!.z) < OFFICE_SEAT_REACH, 'and from there the seat is within reach');
  // a wall of desks across the room cuts the route
  const wall = Array.from({ length: 8 }, (_, i) => prop('desk', i * 2, 5, 0, `w-${i}`));
  const cut = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(wall));
  assert.equal(findOfficePath(cut, 7.5, 8.5, 7, 2), null);
});

test('seats: one per chair, at its middle, facing the way the chair was turned', () => {
  assert.deepEqual(OFFICE_SEAT_FACES, ['U', 'L', 'D', 'R']);
  const seats = officeSeats([prop('chair', 2, 3, 0, 'a'), prop('chair', 4.5, 3, 1, 'b'), prop('chair', 6, 3, 2, 'c'), prop('chair', 8, 3, 3, 'd'), prop('desk', 0, 0, 0, 'e'), prop('bed', 1, 1, 0, 'f')]);
  assert.deepEqual(seats, [
    { id: 'a', x: 2.5, z: 3.5, face: 'U' }, { id: 'b', x: 5, z: 3.5, face: 'L' }, { id: 'c', x: 6.5, z: 3.5, face: 'D' }, { id: 'd', x: 8.5, z: 3.5, face: 'R' },
  ]);
  assert.equal(officeSeats(DEFAULT_OFFICE_LAYOUT.props).filter((seat) => !seat.open).length, 6);
});

test('seats anyone takes: a sofa and a bench seat as many as they hold and face their front, a stool keeps the way I was facing — and they turn with the piece', () => {
  assert.deepEqual(OFFICE_FRONT_FACES, ['D', 'R', 'U', 'L'], 'the front of a piece is south until it is turned; one turn faces it east');
  const round = (seats: Array<{ id: string; x: number; z: number; face?: string; open?: true }>) => seats.map((seat) => `${seat.id} ${Math.round(seat.x * 100) / 100},${Math.round(seat.z * 100) / 100} ${seat.face ?? '-'}${seat.open ? ' open' : ''}`);
  assert.deepEqual(round(officeSeats([prop('sofa', 2, 3, 0, 's')])), ['s#1 2.6,3.6 D open', 's#2 3.5,3.6 D open', 's#3 4.4,3.6 D open']);
  // one turn: the sofa runs north to south, its front faces east, and the first seat (its left end) is now at the south
  assert.deepEqual(round(officeSeats([prop('sofa', 2, 3, 1, 's')])), ['s#1 2.6,5.4 R open', 's#2 2.6,4.5 R open', 's#3 2.6,3.6 R open']);
  assert.deepEqual(round(officeSeats([prop('sofa', 2, 3, 2, 's')])), ['s#1 4.4,3.4 U open', 's#2 3.5,3.4 U open', 's#3 2.6,3.4 U open']);
  assert.deepEqual(round(officeSeats([prop('sofa', 2, 3, 3, 's')])), ['s#1 2.4,3.6 L open', 's#2 2.4,4.5 L open', 's#3 2.4,5.4 L open']);
  assert.deepEqual(round(officeSeats([prop('sofa2', 0, 0, 0, 't'), prop('bench', 4, 0, 0, 'b')])), ['t#1 0.55,0.6 D open', 't#2 1.45,0.6 D open', 'b#1 4.55,0.58 D open', 'b#2 5.45,0.58 D open']);
  // one seat: the id is the piece's own, so a stool can be my seat like a chair
  assert.deepEqual(round(officeSeats([prop('armchair', 0, 0, 0, 'a'), prop('stool', 2, 0, 3, 'o'), prop('toilet', 4, 0, 0, 'w')])), ['a 0.5,0.6 D open', 'o 2.5,0.5 - open', 'w 4.5,0.6 D open']);
  // every seat is inside the piece it belongs to, however it is turned
  for (const kind of ['sofa', 'sofa2', 'armchair', 'stool', 'bench', 'toilet']) for (const rot of [0, 1, 2, 3] as const) {
    const piece = prop(kind, 3, 2, rot, 'x'), rect = officePropRect(piece)!;
    for (const seat of officeSeats([piece])) assert.ok(seat.x > rect.x0 && seat.x < rect.x1 && seat.z > rect.z0 && seat.z < rect.z1, `${kind} turned ${rot}: ${seat.x},${seat.z}`);
  }
  // the nearest one within reach — chairs are not for everyone, and a taken seat can be skipped
  const seats = officeSeats([prop('sofa', 2, 3, 0, 's'), prop('chair', 2, 5, 0, 'c'), prop('stool', 8, 3, 0, 'o')]);
  assert.equal(officeNearestOpenSeat(seats, 3.4, 4.5, OFFICE_SEAT_REACH)?.id, 's#2');
  assert.equal(officeNearestOpenSeat(seats, 2.5, 5.6, OFFICE_SEAT_REACH), null, 'standing on the chair, too far from the sofa: a chair is sat on only as my seat');
  assert.equal(officeNearestOpenSeat(seats, 3.4, 4.5, OFFICE_SEAT_REACH, (seat) => seat.id === 's#2')?.id, 's#1');
  assert.equal(officeNearestOpenSeat(seats, 8.5, 4.2, OFFICE_SEAT_REACH)?.id, 'o');
  assert.equal(officeNearestOpenSeat(seats, 12, 9, OFFICE_SEAT_REACH), null);
});

test('a shape option: the desk says how many monitors; a desk with no option is the desk it always was', () => {
  assert.equal(officePropOption({ kind: 'desk' }, 'screens'), 1, 'no look at all: one monitor, as before there was a choice');
  assert.deepEqual([0, 1, 2, 3].map((n) => officePropOption({ kind: 'desk', look: { screens: n } }, 'screens')), [0, 1, 2, 3]);
  for (const odd of [4, 99, -1, 1.5]) assert.equal(officePropOption({ kind: 'desk', look: { screens: odd } }, 'screens'), 1, `${odd} is no choice: the base`);
  assert.equal(officePropOption({ kind: 'desk', look: { hasOwnProperty: 2 } as Record<string, number> }, 'screens'), 1);
  assert.equal(officePropOption({ kind: 'chair', look: { screens: 3 } }, 'screens'), 0, 'a chair has no such option');
  assert.equal(officePropOption({ kind: 'desk', look: { screens: 2 } }, 'lamp'), 0);
  assert.equal(officeFurnitureOption('desk', 'screens')?.name, '모니터');
  assert.equal(officeFurnitureOption('bed', 'screens'), null);
  // what is written: nothing for the base, the value otherwise, names in order, and what this version does not know is kept
  assert.equal(officeLookWith('desk', undefined, 'screens', 1), undefined);
  assert.deepEqual(officeLookWith('desk', undefined, 'screens', 3), { screens: 3 });
  assert.equal(officeLookWith('desk', { screens: 3 }, 'screens', 1), undefined, 'back to the base: the field goes away');
  assert.deepEqual(officeLookWith('desk', { zed: 4, screens: 2 }, 'screens', 0), { screens: 0, zed: 4 });
  assert.deepEqual(officeLookWith('desk', { zed: 4, screens: 2 }, 'screens', 1), { zed: 4 });
  assert.deepEqual(Object.keys(officeLookWith('desk', { zed: 4 }, 'screens', 2)!), ['screens', 'zed']);
  const same = { screens: 2 };
  for (const odd of [4, -1, 1.5, Number.NaN]) assert.equal(officeLookWith('desk', same, 'screens', odd), same, `${odd}: left as it was`);
  assert.equal(officeLookWith('chair', same, 'screens', 2), same);
  assert.equal(officeLookWith('desk', same, 'lamp', 1), same);
});

test('the top of a desk, a table, a drawer: how high, and where on the floor — turned with the piece', () => {
  sides(officePropTop(prop('desk', 2, 4, 0)), [2.04, 4.03, 3.96, 4.97]);
  assert.deepEqual([officePropTop(prop('desk', 2, 4, 0))!.y, officePropTop(prop('desk', 2, 4, 0))!.front], [0.77, 'D']);
  sides(officePropTop(prop('desk', 2, 4, 1)), [2.03, 4.04, 2.97, 5.96], 'one turn: the top is tall and narrow, like the cells it takes');
  assert.deepEqual([0, 1, 2, 3].map((rot) => officePropTop(prop('desk', 2, 4, rot as OfficeProp['rot']))!.front), ['D', 'R', 'U', 'L']);
  sides(officePropTop(prop('bartable', 0, 0, 3)), [0.2, 0.05, 0.8, 1.95]);
  assert.equal(officePropTop(prop('bartable', 0, 0, 3))!.y, 1.04);
  for (const kind of ['table', 'lowtable', 'drawer', 'patiotable']) assert.ok(officePropTop(prop(kind, 0, 0)), kind);
  for (const kind of ['chair', 'sofa', 'rug', 'plant', 'fridge', 'bed']) assert.equal(officePropTop(prop(kind, 0, 0)), null, kind);
  // a point of the template on the floor: the back-left corner of a desk goes round with it (the monitor stands along the back)
  const at = (rot: number) => { const p = officePropPoint(prop('desk', 2, 4, rot as OfficeProp['rot']), -0.9, -0.3)!; return [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100]; };
  assert.deepEqual([at(0), at(1), at(2), at(3)], [[2.1, 4.2], [2.2, 5.9], [3.9, 4.8], [2.8, 4.1]]);
  assert.deepEqual(officePropPoint(prop('plant', 3, 3, 2), 0.2, 0.1), { x: 3.7, z: 3.6 }, 'a standing picture never turns');
  assert.equal(officePropPoint(prop('bed', 0, 0), 0, 0), null);
});

/** Records what a builder asks for, in order: one line per box, sheet or standing picture. */
function sketch(kind: string, tint = OFFICE_FURNITURE[kind].colors[0], look?: Record<string, number>): { lines: string[]; boxes: Array<{ w: number; h: number; d: number; x: number; y: number; z: number }> } {
  const lines: string[] = [], boxes: Array<{ w: number; h: number; d: number; x: number; y: number; z: number }> = [];
  const face = (value: unknown) => (typeof value === 'string' ? value : `<${(value as { key: string }).key}>`);
  OFFICE_FURNITURE_BUILDERS[kind]<null>({
    box(_parent, w, h, d, x, y, z, top, front, side, faces) {
      boxes.push({ w, h, d, x, y, z });
      lines.push(`box ${w}x${h}x${d} @${x},${y},${z} ${face(top)} ${face(front)} ${face(side)}${faces ? ` ${Object.entries(faces).map(([at, value]) => `${at}=${face(value)}`).join(',')}` : ''}`);
    },
    flat(_parent, w, d, y, value) { lines.push(`flat ${w}x${d} @${y} ${face(value)}`); },
    upright(_parent, key, _paint, w, h, shadow) { lines.push(`upright ${w}x${h} <${key}> shadow ${shadow}`); },
  }, null, tint, 0, (key) => officePropOption({ kind, look }, key));
  return { lines, boxes };
}

test('a desk saved before there were options is built box for box as it always was, and its screen is dot for dot the same', () => {
  const always = [
    'box 1.92x0.07x0.94 @0,0.7,0 #d8b98f #b39a77 #998366',
    'box 0.07x0.7x0.86 @-0.9,0,0 #998366 #b39a77 #826f56',
    'box 0.07x0.7x0.86 @0.9,0,0 #998366 #b39a77 #826f56',
    'box 0.26x0.04x0.18 @0,0.77,-0.3 #2b2d3a #2b2d3a #1c1e27',
    'box 0.06x0.16x0.05 @0,0.81,-0.3 #2b2d3a #2b2d3a #1c1e27',
    'box 0.86x0.52x0.05 @0,0.95,-0.3 #3a3d52 <screen> #1c1e27 5=#2b2d3a',
    'box 0.5x0.03x0.16 @0,0.77,0.14 #e4ded2 #bdb5a7 #a39b8e',
    'box 0.08x0.03x0.12 @0.4,0.77,0.15 #e4ded2 #bdb5a7 #a39b8e',
  ];
  assert.deepEqual(sketch('desk').lines, always.map((line) => line.replace('#b39a77', officeShade('#d8b98f', -0.17)).replace('#998366', officeShade('#d8b98f', -0.29)).replace('#826f56', officeShade('#d8b98f', -0.4))));
  assert.deepEqual(sketch('desk', '#d8b98f', { screens: 1 }).lines, sketch('desk').lines, 'one, written out, is the same desk');
  // the screen it shows: the picture as it was painted when a desk had one monitor and no choice
  const was = createOfficePixels(28, 17);
  fillOfficeRect(was, '#23252f', 0, 0, 28, 17);
  fillOfficeRect(was, '#86cfe6', 1, 1, 26, 15);
  fillOfficeRect(was, '#a8deef', 1, 1, 26, 1);
  fillOfficeRect(was, '#e8f6fb', 3, 3, 11, 2);
  fillOfficeRect(was, '#5fb3d1', 3, 7, 15, 1);
  fillOfficeRect(was, '#5fb3d1', 3, 9, 11, 1);
  fillOfficeRect(was, '#5fb3d1', 3, 11, 13, 1);
  fillOfficeRect(was, '#6c5ce7', 19, 10, 6, 4);
  fillOfficeRect(was, '#8f83f0', 19, 10, 6, 1);
  assert.deepEqual(Array.from(officeScreenPixels().data), Array.from(was.data));
});

test('monitors on a desk: none leaves the top bare, two and three stand side by side inside the desk', () => {
  const screens = (n: number) => sketch('desk', '#d8b98f', { screens: n }).boxes.filter((box) => box.y === 0.95);
  assert.deepEqual([0, 1, 2, 3].map((n) => screens(n).length), [0, 1, 2, 3]);
  assert.equal(sketch('desk', '#d8b98f', { screens: 0 }).lines.length, 3, 'the top and two legs: no keyboard without a monitor');
  for (const n of [2, 3]) {
    const row = screens(n).sort((a, b) => a.x - b.x);
    // inside the 1.92-cell top, and not into one another
    assert.ok(row[0].x - row[0].w / 2 >= -0.96 && row[n - 1].x + row[n - 1].w / 2 <= 0.96, `${n}: ${row.map((box) => box.x).join(', ')}`);
    for (let i = 1; i < n; i++) assert.ok(row[i].x - row[i].w / 2 >= row[i - 1].x + row[i - 1].w / 2, `${n}: screens ${i - 1} and ${i} overlap`);
    assert.equal(sketch('desk', '#d8b98f', { screens: n }).lines.filter((line) => line.includes('#e4ded2')).length, 2, 'keyboard and mouse stay');
  }
  // each screen shows its own picture, sized to its face, with no holes
  for (const [w, h, show] of [[0.86, 0.52, 1], [0.6, 0.44, 0], [0.6, 0.44, 1], [0.6, 0.44, 2]] as const) {
    const px = officeScreenPixels(w, h, show);
    assert.deepEqual([px.w, px.h], [Math.round(w * 32), Math.round(h * 32)]);
    for (let i = 3; i < px.data.length; i += 4) assert.equal(px.data[i], 255);
  }
  assert.notDeepEqual(Array.from(officeScreenPixels(0.86, 0.52, 1).data), Array.from(officeScreenPixels().data));
});

test('the new pieces are solid bodies with a face on every side, sized like the real thing, and take the colour where a real one would', () => {
  for (const kind of OFFICE_FURNITURE_KINDS) {
    if (NINE.includes(kind)) continue;
    const template = OFFICE_FURNITURE[kind], { lines, boxes } = sketch(kind);
    if (template.upright) { assert.equal(lines.length, 1, kind); assert.match(lines[0], /^upright /, kind); continue; }
    // boxes only: nothing is a single sheet facing south (the view may be turned)
    assert.ok(boxes.length >= 1 && boxes.length === lines.length, `${kind}: ${lines.length - boxes.length} sheets`);
    const span = (at: 'x' | 'z', size: 'w' | 'd') => Math.max(...boxes.map((box) => box[at] + box[size] / 2)) - Math.min(...boxes.map((box) => box[at] - box[size] / 2));
    assert.ok(span('x', 'w') >= 0.25 && span('z', 'd') >= 0.25, `${kind}: no body (${span('x', 'w')} x ${span('z', 'd')})`);
    // the body stays inside its cells — only the parasol's canopy reaches over the neighbours, and only overhead
    for (const box of boxes) {
      const over = Math.abs(box.x) + box.w / 2 > template.w / 2 + 1e-9 || Math.abs(box.z) + box.d / 2 > template.d / 2 + 1e-9;
      if (over) assert.ok(kind === 'parasol' && box.y >= 2, `${kind}: a box ${box.w}x${box.d} at ${box.x},${box.z} leaves its cells`);
      assert.ok(box.y >= 0 && box.w > 0 && box.h > 0 && box.d > 0, kind);
    }
    // the colour picked changes what is drawn
    assert.notDeepEqual(sketch(kind, template.colors[1]).lines, lines, `${kind}: the colour goes nowhere`);
  }
  const tall = (kind: string) => Math.max(...sketch(kind).boxes.map((box) => box.y + box.h));
  assert.ok(tall('fridge') >= 1.8 && tall('showcase') >= 1.8, 'a fridge is taller than a person');
  assert.ok(tall('stool') < tall('chair') + 0.3 && tall('lowtable') < tall('table') && tall('bartable') > 1);
  assert.ok(tall('parasol') > 2.2, 'the canopy is overhead');
  // what blocks the way: a fridge its whole cell, a sink both cells, an ashtray and a parasol pole next to nothing
  sides(officePropSolid(prop('fridge', 3, 3)), [3.02, 3.02, 3.98, 3.98]);
  sides(officePropSolid(prop('sink', 3, 3)), [3.02, 3.02, 4.98, 3.98]);
  sides(officePropSolid(prop('toilet', 3, 3)), [3.02, 3.02, 3.98, 3.98]);
  sides(officePropSolid(prop('ashtray', 3, 3)), [3.36, 3.36, 3.64, 3.64]);
  sides(officePropSolid(prop('parasol', 3, 3)), [3.38, 3.38, 3.62, 3.62]);
  // metal and glass keep their own colour: the same handle, the same drinks, whatever the body
  const tones = (px: { data: Uint8ClampedArray }) => { const seen = new Set<number>(); for (let i = 0; i < px.data.length; i += 4) seen.add((px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2]); return seen; };
  const white = tones(officeFridgePixels('#e9e6df')), dark = tones(officeFridgePixels('#3a3d52'));
  assert.ok(white.has(0xc9ccd4) && dark.has(0xc9ccd4), 'the steel handle');
  const drinks = [...tones(officeShowcasePixels('#3a3d52'))].filter((tone) => tones(officeShowcasePixels('#a8453c')).has(tone));
  assert.ok(drinks.length >= 12, `what is behind the glass does not take the colour (${drinks.length})`);
  // faces that go on boxes have no holes; the tree is a cut-out
  const opaque = (px: { data: Uint8ClampedArray }) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i] === 255) n += 1; return n; };
  for (const px of [officeFridgePixels('#e9e6df'), officeShowcasePixels('#3a3d52'), officeCounterPixels('#d8b98f', 1.9, 0.8, 3), officeDrawerPixels('#d8b98f'), officeParasolPixels('#b9684a', 1.9)]) assert.equal(opaque(px), px.w * px.h);
  const tree = officeTreePixels('#b9684a');
  assert.deepEqual([tree.w, tree.h], [48, 80]);
  assert.ok(opaque(tree) > 1200 && opaque(tree) < 48 * 80, `a cut-out (${opaque(tree)})`);
});

test('the temporary art is drawn 32 dots to a cell, to the size of the face it goes on', () => {
  assert.equal(OFFICE_TEXEL, 32);
  const sizes = (px: { w: number; h: number }) => [px.w, px.h];
  assert.deepEqual(sizes(officeScreenPixels()), [28, 17], 'a 0.86 x 0.52 cell screen');
  assert.deepEqual(sizes(officeShelfPixels('#7d6858')), [61, 70], 'a 1.9 x 2.2 cell shelf front');
  assert.deepEqual(sizes(officeCabinetPixels('#d8b98f')), [61, 27]);
  assert.deepEqual(sizes(officeRugPixels('#4b4a6a')), [128, 128], 'four cells each way');
  assert.deepEqual(sizes(officePlantPixels('#b9684a')), [32, 48], 'the same size as a person');
  assert.deepEqual(sizes(officeGridPixels()), [32, 32], 'one cell, tiled');
  const opaque = (px: { data: Uint8ClampedArray }) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i] === 255) n += 1; return n; };
  // faces that go on boxes have no holes; the plant is a cut-out with an outline
  for (const px of [officeScreenPixels(), officeShelfPixels('#7d6858'), officeCabinetPixels('#d8b98f'), officeRugPixels('#4b4a6a')]) assert.equal(opaque(px), px.w * px.h);
  const plant = officePlantPixels('#b9684a');
  assert.ok(opaque(plant) > 300 && opaque(plant) < 32 * 48, `a cut-out (${opaque(plant)})`);
  // the colour picked goes into the picture
  assert.notDeepEqual(Array.from(officeRugPixels('#4b4a6a').data), Array.from(officeRugPixels('#3c6f49').data));
  assert.notDeepEqual(Array.from(officePlantPixels('#b9684a').data), Array.from(officePlantPixels('#55597a').data));
  assert.notDeepEqual(Array.from(officeShelfPixels('#7d6858').data), Array.from(officeShelfPixels('#55597a').data));
  // the grid is two half-transparent lines and a half-cell dot; the rest is clear
  const grid = officeGridPixels();
  let lines = 0, clear = 0;
  for (let i = 3; i < grid.data.length; i += 4) { if (grid.data[i] === 0) clear += 1; else if (grid.data[i] === 128) lines += 1; }
  assert.deepEqual([lines, clear], [63, 32 * 32 - 64]);
});

test('a picture I drew is furniture too: its id says how many cells it takes; standing it blocks a slim strip, laid flat it is walked over', () => {
  assert.equal('art-s11-1' in OFFICE_FURNITURE, false, 'not in the table: there is one per picture');
  const stand = officeFurniture('art-s21-4')!, floor = officeFurniture('art-f21-4')!;
  assert.deepEqual([stand.name, stand.w, stand.d, stand.solid, stand.upright, stand.colors.length], ['세운 그림', 2, 1, 'slim', true, 0]);
  assert.deepEqual([floor.name, floor.w, floor.d, floor.solid, floor.upright, floor.colors.length], ['바닥 그림', 2, 1, null, undefined, 0]);
  assert.equal(officeFurniture('art-s21-9'), stand, 'one template per kind and size');
  assert.deepEqual([officeFurniture('art-s12-1')!.w, officeFurniture('art-s12-1')!.d], [1, 1], 'a tall standing picture still stands on one cell');
  assert.deepEqual([officeFurniture('art-f12-1')!.w, officeFurniture('art-f12-1')!.d], [1, 2]);
  for (const id of ['art-s13-1', 'art-x11-1', 'art-s11-0', 'art-', 'art']) assert.equal(officeFurniture(id), null, id);
  // a floor picture turns like a rug; a standing one never does
  assert.deepEqual(officePropSize(prop('art-f21-1', 0, 0, 1)), { w: 1, d: 2 });
  assert.deepEqual(officePropSize(prop('art-s21-1', 0, 0, 0)), { w: 2, d: 1 });
  assert.equal(officePropSolid(prop('art-f22-1', 3, 3)), null);
  sides(officePropSolid(prop('art-s11-1', 3, 3)), [3.2, 3.3, 3.8, 3.7], 'one cell wide: a little narrower than the cell, thin front to back');
  sides(officePropSolid(prop('art-s22-1', 3, 3)), [3.2, 3.3, 4.8, 3.7], 'two cells wide');
  for (const rot of [1, 3] as const) {
    sides(officePropSolid(prop('art-s22-1', 3, 3, rot)), [3.3, 3.2, 3.7, 4.8], '3D 가구의 이동 차단 범위도 함께 돌아간다');
  }
  // it blocks the way like any other piece
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids([prop('art-s21-1', 4, 4), prop('art-f22-1', 8, 4)]));
  assert.equal(officeHits(grid, 5, 4.5), true);
  assert.equal(officeHits(grid, 5, 4.1, 0.05), false, 'the cell behind the strip is free');
  assert.equal(officeHits(grid, 9, 5), false, 'a floor picture is walked over');
});
