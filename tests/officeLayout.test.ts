import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MAX_EXTENT, OFFICE_TEXEL, parseOfficeLayout } from '../src/shared/officeLayout.ts';

const clone = () => JSON.parse(JSON.stringify(DEFAULT_OFFICE_LAYOUT)) as Record<string, any>;

test('the first layout is the taster\'s one room, and it survives a save and a load', () => {
  assert.equal(OFFICE_TEXEL, 32);
  assert.equal(DEFAULT_OFFICE_LAYOUT.rooms.length, 1);
  assert.deepEqual(DEFAULT_OFFICE_LAYOUT.rooms[0].rects, [{ x: 0, z: 0, w: 16, d: 11 }]);
  // the taster's first furniture: twenty pieces with ids of their own, and the chair that starts as 'my seat' among them
  assert.equal(DEFAULT_OFFICE_LAYOUT.props.length, 20);
  assert.equal(new Set(DEFAULT_OFFICE_LAYOUT.props.map((prop) => prop.id)).size, 20);
  assert.deepEqual(DEFAULT_OFFICE_LAYOUT.props.find((prop) => prop.id === DEFAULT_OFFICE_MY_SEAT), { id: 'p-17', kind: 'chair', x: 8.5, z: 6, rot: 0 });
  assert.deepEqual(parseOfficeLayout(clone()), DEFAULT_OFFICE_LAYOUT);
});

test('the shape holds several rooms made of several rectangles, things on walls, and furniture', () => {
  const layout = clone();
  layout.rooms.push({ id: 'room-2', name: '회의실', rects: [{ x: 16, z: 0, w: 6, d: 5 }, { x: 16, z: 5, w: 3, d: 3 }], floor: '#4b5d7a', wall: '#ece7dc' });
  layout.wallItems.push({ id: 'door-1', kind: 'door', side: 'E', line: 16, from: 2, to: 3, y0: 0, y1: 2.2 });
  layout.props.push({ id: 'desk-1', kind: 'desk', x: 3, z: 4, rot: 1 }, { id: 'plant-1', kind: 'plant', x: 1.5, z: 1.5, rot: 0, tint: '#5d7a63' });
  const parsed = parseOfficeLayout(layout);
  assert.ok(parsed);
  assert.equal(parsed.rooms[1].rects.length, 2);
  assert.equal(parsed.wallItems.at(-1)?.kind, 'door');
  assert.deepEqual(parsed.props.at(-1), { id: 'plant-1', kind: 'plant', x: 1.5, z: 1.5, rot: 0, tint: '#5d7a63' });
});

test('a file is read like somebody else\'s data: anything off is refused whole, unknown keys are dropped', () => {
  const bad: Array<[string, (layout: Record<string, any>) => void]> = [
    ['version', (l) => { l.version = 2; }],
    ['no rooms', (l) => { l.rooms = []; }],
    ['rect outside the limit', (l) => { l.rooms[0].rects[0].w = OFFICE_MAX_EXTENT + 1; }],
    ['rooms that together span more than the limit', (l) => { l.rooms.push({ id: 'far', name: 'far', rects: [{ x: OFFICE_MAX_EXTENT, z: 0, w: 1, d: 1 }], floor: '#8a6f5a', wall: '#cfc8ba' }); }],
    ['a cell absurdly far away', (l) => { l.rooms[0].rects[0].x = 1e9; }],
    ['fractional cell', (l) => { l.rooms[0].rects[0].x = 0.5; }],
    ['empty rect', (l) => { l.rooms[0].rects[0].d = 0; }],
    ['colour that is not a hex', (l) => { l.rooms[0].floor = 'url(javascript:alert(1))'; }],
    ['upper-case hex is not the stored form', (l) => { l.rooms[0].wall = '#CFC8BA'; }],
    ['duplicate id', (l) => { l.wallItems[1].id = l.wallItems[0].id; }],
    ['unknown wall item', (l) => { l.wallItems[0].kind = 'portal'; }],
    ['backwards span', (l) => { l.wallItems[0].to = l.wallItems[0].from; }],
    ['taller than the wall', (l) => { l.wallItems[0].y1 = 9; }],
    ['NaN position', (l) => { l.props = [{ id: 'p', kind: 'desk', x: Number.NaN, z: 1, rot: 0 }]; }],
    ['rotation', (l) => { l.props = [{ id: 'p', kind: 'desk', x: 1, z: 1, rot: 4 }]; }],
    ['spawn facing', (l) => { l.spawn.dir = 'X'; }],
    ['spawn missing', (l) => { delete l.spawn; }],
  ];
  for (const [label, breakIt] of bad) {
    const layout = clone();
    breakIt(layout);
    assert.equal(parseOfficeLayout(layout), null, label);
  }
  for (const value of [null, undefined, 3, 'layout', [], { version: 1 }]) assert.equal(parseOfficeLayout(value), null);
  const extra = clone();
  extra.evil = '<script>'; extra.rooms[0].onload = 'x'; extra.spawn.extra = 1;
  assert.deepEqual(parseOfficeLayout(extra), DEFAULT_OFFICE_LAYOUT);
});

test('the office may grow to the west and north of where it started: cells below zero are fine, the whole stays within 64 by 64', () => {
  const grown = clone();
  grown.rooms.push({ id: 'room-2', name: '방 2', rects: [{ x: -48, z: -53, w: 48, d: 53 }], floor: '#8a6f5a', wall: '#cfc8ba' });
  grown.wallItems.push({ id: 'door-1', kind: 'door', side: 'W', line: 0, from: -3, to: -2, y0: 0, y1: 2.2 });
  grown.props.push({ id: 'p-99', kind: 'plant', x: -40.5, z: -20, rot: 0 });
  grown.spawn = { x: -10.5, z: -10.5, dir: 'D' };
  const read = parseOfficeLayout(grown);
  assert.ok(read, '64 wide (-48…16) and 64 deep (-53…11)');
  assert.deepEqual(read.rooms[1].rects, [{ x: -48, z: -53, w: 48, d: 53 }]);
  assert.deepEqual(read.spawn, { x: -10.5, z: -10.5, dir: 'D' });
  grown.rooms[1].rects[0].x = -49; grown.rooms[1].rects[0].w = 49;
  assert.equal(parseOfficeLayout(grown), null, 'one cell wider');
});
