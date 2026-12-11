import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MAX_LOOK_KEYS, OFFICE_MAX_LOOK_VALUE, parseOfficeLayout, parseOfficePropLook, parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { OFFICE_SEAT_SET, officeDecoAdd, officeDecoMySeat, officeDecoPropOption, officePlaceParts, officePlaceShape, sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OFFICE_ART_GROUP, OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OFFICE_FURNITURE, OFFICE_FURNITURE_GROUPS, OFFICE_FURNITURE_KINDS, officeNearestOpenSeat, officePropOption, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { OFFICE_SKETCH_H, OFFICE_SKETCH_W, officeFurnitureSketch } from '../src/features/office/render/officeFurnitureSketch.ts';
import { officeFAction, officeFPrompt } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';

// Round three: a piece may carry a shape option (the desk's monitors) in a new field of its own, `look`; stools, sofas and
// benches are sat on; the panel shows furniture in groups. What is saved, what an older file looks like, and what the panel drives.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const empty: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [] };
const prop = (kind: string, x: number, z: number, rot: OfficeProp['rot'] = 0, id = 'p-1'): OfficeProp => ({ id, kind, x, z, rot });

function open(initial: OfficeDeco = { layout: empty, mySeat: null }) {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true);
  return { store, saved };
}
const props = (store: OfficeDecoStore) => store.getState().deco.layout.props;

test('the option field is read by shape alone: a wrong one drops only itself, never the piece — and a file without it reads as it always did', () => {
  assert.deepEqual(parseOfficePropLook({ screens: 2 }), { screens: 2 });
  assert.deepEqual(parseOfficePropLook({ screens: 0 }), { screens: 0 }, 'none is a choice, not a missing one');
  for (const odd of [undefined, null, 3, 'two', [], [2], {}]) assert.equal(parseOfficePropLook(odd), undefined, JSON.stringify(odd));
  // values: whole numbers from 0 to the limit; names: short and lowercase
  assert.deepEqual(parseOfficePropLook({ a: 1.5, b: -1, c: OFFICE_MAX_LOOK_VALUE + 1, d: '2', e: null, f: Number.NaN, ok: OFFICE_MAX_LOOK_VALUE }), { ok: OFFICE_MAX_LOOK_VALUE });
  assert.deepEqual(parseOfficePropLook({ Screens: 1, 'a-b': 1, '': 1, '9a': 1, averyveryverylongname: 1, __proto__x: 1, z9: 4 }), { z9: 4 });
  // a name this version does not use is kept (a later version's option survives a trip through this one), in one order
  assert.deepEqual(Object.keys(parseOfficePropLook({ zed: 1, lamp: 2, screens: 3 })!), ['lamp', 'screens', 'zed']);
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${String.fromCharCode(97 + i)}`, i]));
  assert.equal(Object.keys(parseOfficePropLook(many)!).length, OFFICE_MAX_LOOK_KEYS);
  assert.equal(Object.getPrototypeOf(parseOfficePropLook(JSON.parse('{"__proto__":{"screens":2},"screens":1}'))), Object.prototype);

  const layout = clone(DEFAULT_OFFICE_LAYOUT) as unknown as { props: Array<Record<string, unknown>> };
  const desks = layout.props.filter((item) => item.kind === 'desk');
  desks[0].look = { screens: 3 };
  desks[1].look = { screens: 'many' };
  desks[2].look = 7;
  const read = parseOfficeLayout(layout);
  assert.ok(read, 'a wrong option never costs the layout');
  assert.equal(read.props.length, DEFAULT_OFFICE_LAYOUT.props.length, 'nor the piece');
  assert.deepEqual(read.props.filter((item) => item.look).map((item) => [item.id, item.look]), [[desks[0].id, { screens: 3 }]]);
  assert.equal(read.props.filter((item) => 'look' in item).length, 1, 'a dropped option leaves no empty field behind');
  // the field is written after the colour, and only when there is something in it
  assert.deepEqual(Object.keys(parseOfficeLayout({ ...clone(DEFAULT_OFFICE_LAYOUT), props: [{ look: { screens: 2 }, tint: '#55597a', rot: 0, z: 4, x: 2, kind: 'desk', id: 'p-1' }] })!.props[0]),
    ['id', 'kind', 'x', 'z', 'rot', 'tint', 'look']);
});

test('a layout saved before round three is written back letter for letter: no option field appears on its own', () => {
  const text = readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8');
  const saved = parseOfficeSavedLayout(JSON.parse(text));
  assert.ok(saved);
  assert.equal(JSON.stringify(saved), JSON.stringify(JSON.parse(text)));
  assert.equal(saved.layout.props.some((item) => 'look' in item), false);
  // through the decorating state and back: still the same letters
  const deco = sanitizeOfficeDeco({ layout: saved.layout, mySeat: saved.mySeat });
  assert.equal(JSON.stringify({ version: 1, layout: deco.layout, mySeat: deco.mySeat }), JSON.stringify(JSON.parse(text)));
  // and choosing an option then going back to the base leaves the file as it was
  const desk = deco.layout.props.find((item) => item.kind === 'desk')!;
  const three = officeDecoPropOption(deco, desk.id, 'screens', 3);
  assert.deepEqual(three.layout.props.find((item) => item.id === desk.id)!.look, { screens: 3 });
  const back = officeDecoPropOption(three, desk.id, 'screens', 1);
  assert.equal(JSON.stringify(back.layout), JSON.stringify(deco.layout));
});

test('choosing an option on a placed piece: a new value each time, the base is not written, and what cannot be chosen changes nothing', () => {
  const start = officeDecoAdd({ layout: empty, mySeat: null }, [{ kind: 'desk', x: 2, z: 4, rot: 0, tint: '#55597a' }, { kind: 'chair', x: 2, z: 5, rot: 0 }]).deco;
  const [desk, chair] = start.layout.props;
  const two = officeDecoPropOption(start, desk.id, 'screens', 2);
  assert.notEqual(two, start);
  assert.deepEqual(two.layout.props[0], { ...desk, look: { screens: 2 } });
  assert.equal(two.layout.props[1], chair, 'the other pieces are the very same objects');
  assert.equal(start.layout.props[0].look, undefined, 'the old value is left as it was');
  assert.equal(officeDecoPropOption(two, desk.id, 'screens', 2), two, 'already that');
  assert.deepEqual(officeDecoPropOption(two, desk.id, 'screens', 1).layout.props[0], desk, 'the base: the field is gone, not written as 1');
  assert.equal('look' in officeDecoPropOption(two, desk.id, 'screens', 1).layout.props[0], false);
  for (const [id, key, value] of [[desk.id, 'screens', 4], [desk.id, 'lamp', 1], [chair.id, 'screens', 2], ['p-none', 'screens', 2], [desk.id, 'screens', 1]] as const) {
    assert.equal(officeDecoPropOption(start, id, key, value), start, `${id} ${key} ${value}`);
  }
  // an option this version does not know stays beside the one it does
  const later = { ...start, layout: { ...start.layout, props: [{ ...desk, look: { zed: 5 } }, chair] } };
  assert.deepEqual(officeDecoPropOption(later, desk.id, 'screens', 3).layout.props[0].look, { screens: 3, zed: 5 });
  assert.deepEqual(officeDecoPropOption(officeDecoPropOption(later, desk.id, 'screens', 3), desk.id, 'screens', 1).layout.props[0].look, { zed: 5 });
});

test('what is about to be placed carries its option: a desk, or the desk of a seat set — and nothing is written for the base', () => {
  assert.deepEqual(officePlaceShape('desk', 0)!.parts, [{ kind: 'desk', x: 0, z: 0, rot: 0 }]);
  assert.deepEqual(officePlaceShape('desk', 0, undefined, { screens: 2 })!.parts, [{ kind: 'desk', x: 0, z: 0, rot: 0, look: { screens: 2 } }]);
  assert.deepEqual(officePlaceShape('desk', 1, '#55597a', { screens: 0 })!.parts, [{ kind: 'desk', x: 0, z: 0, rot: 1, tint: '#55597a', look: { screens: 0 } }]);
  assert.deepEqual(officePlaceShape('desk', 0, undefined, {})!.parts, [{ kind: 'desk', x: 0, z: 0, rot: 0 }], 'an empty one is no field');
  const set = officePlaceShape(OFFICE_SEAT_SET, 0, undefined, { screens: 3 })!;
  assert.deepEqual(set.parts.map((part) => [part.kind, part.look]), [['desk', { screens: 3 }], ['chair', undefined]]);
  assert.equal('look' in set.parts[1], false);
  assert.deepEqual(officePlaceParts(officePlaceShape('desk', 0, undefined, { screens: 2 })!, { x: 3, z: 4 }), [{ kind: 'desk', x: 3, z: 4, rot: 0, look: { screens: 2 } }]);
});

test('the panel drives it: monitors for the desk being placed, for a placed desk (one undo step, one save), carried by "one more" and by turning', () => {
  const { store, saved } = open();
  // placing: the choice rides along until it is put down
  store.choose('desk');
  assert.equal('look' in store.getState().edit, false);
  store.setOption('screens', 3);
  assert.deepEqual(store.getState().edit.look, { screens: 3 });
  assert.deepEqual(store.getPlaceShape()!.parts[0].look, { screens: 3 });
  store.rotate();
  store.pickTint('#55597a');
  assert.deepEqual([store.getState().edit.rot, store.getState().edit.tint, store.getState().edit.look], [1, '#55597a', { screens: 3 }], 'turning and colouring keep it');
  store.setOption('screens', 9);
  store.setOption('lamp', 1);
  assert.deepEqual(store.getState().edit.look, { screens: 3 }, 'what is no choice changes nothing');
  assert.equal(saved.length, 0, 'nothing is saved while choosing');
  store.pointerMove({ x: 4.5, z: 5 });
  store.pointerDown({ x: 4.5, z: 5 });
  assert.deepEqual(props(store).map((item) => [item.kind, item.rot, item.tint, item.look]), [['desk', 1, '#55597a', { screens: 3 }]]);
  assert.equal(saved.length, 1);
  // back to one: the next desk is written with no option at all
  store.setOption('screens', 1);
  assert.equal('look' in store.getState().edit, false);
  store.pointerMove({ x: 8.5, z: 5 });
  store.pointerDown({ x: 8.5, z: 5 });
  assert.equal('look' in props(store)[1], false);
  store.cancel();
  assert.equal('look' in store.getState().edit, false);

  // a placed desk: pick it, choose — one step, one save
  store.pointerDown({ x: 8.5, z: 5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, props(store)[1].id);
  const before = saved.length, whole = () => JSON.stringify(store.getState().deco), wholeBefore = whole();
  store.setOption('screens', 0);
  assert.deepEqual(props(store)[1].look, { screens: 0 });
  assert.equal(saved.length, before + 1);
  assert.equal(store.getState().edit.message, '모니터: 없음');
  store.setOption('screens', 0);
  assert.equal(saved.length, before + 1, 'the same again is nothing');
  const wholeAfter = whole();
  store.undo();
  assert.equal('look' in props(store)[1], false, 'undo takes the option back');
  assert.equal(whole(), wholeBefore, 'undo gives back the whole layout from before the choice, to the letter — not only that option');
  store.redo();
  assert.deepEqual(props(store)[1].look, { screens: 0 });
  assert.equal(whole(), wholeAfter, 'and redo the whole layout from after it');
  // "one more" of a desk with two monitors is a desk with two monitors
  store.pointerDown({ x: 4.5, z: 5 }); store.pointerUp();
  store.setOption('screens', 2);
  store.duplicateSelected();
  assert.deepEqual([store.getState().edit.place, store.getState().edit.look], ['desk', { screens: 2 }]);
  // putting the tool down puts the option down with it
  store.setTool('wall');
  assert.equal('look' in store.getState().edit, false);
  store.setTool('prop');

  // a seat set: the option is its desk's
  store.choose(OFFICE_SEAT_SET);
  store.setOption('screens', 2);
  store.pointerMove({ x: 12, z: 3 });
  store.pointerDown({ x: 12, z: 3 });
  const set = props(store).slice(-2);
  assert.deepEqual(set.map((item) => [item.kind, officePropOption(item, 'screens')]), [['desk', 2], ['chair', 0]]);
  // a piece with no options: nothing happens
  store.choose('chair');
  store.setOption('screens', 2);
  assert.equal('look' in store.getState().edit, false);
  // with decorating off, or another tool in hand, nothing either
  store.setTool('floor'); store.setOption('screens', 3);
  store.setOn(false); store.setOption('screens', 3);
  assert.deepEqual(props(store).filter((item) => item.kind === 'desk').map((item) => officePropOption(item, 'screens')), [2, 0, 2]);
});

test('the furniture groups: one open at a time, the last one remembered while the screen is up — never written to the file', () => {
  const { store, saved } = open();
  assert.equal(store.getState().group, OFFICE_FURNITURE_GROUPS[0].key, 'the office group is open at first');
  store.openGroup('pantry');
  assert.equal(store.getState().group, 'pantry');
  store.openGroup('pantry');
  assert.equal(store.getState().group, '', 'pressing the open one folds it');
  store.openGroup(OFFICE_ART_GROUP);
  assert.equal(store.getState().group, OFFICE_ART_GROUP);
  store.openGroup('attic');
  assert.equal(store.getState().group, OFFICE_ART_GROUP, 'no such group');
  store.openGroup('outdoor');
  // remembered through placing, other tools, undo, and closing and opening the panel
  store.choose('bench'); store.pointerMove({ x: 4, z: 4 }); store.pointerDown({ x: 4, z: 4 }); store.cancel();
  store.setTool('wall'); store.setTool('prop'); store.undo();
  store.setOn(false); store.setOn(true);
  assert.equal(store.getState().group, 'outdoor');
  assert.equal(saved.every((deco) => !('group' in deco) && !('group' in deco.layout)), true);
  let heard = 0;
  store.subscribe(() => { heard += 1; });
  store.openGroup('rest');
  assert.equal(heard, 1, 'the panel hears it');
});

test('the little picture of each piece in the panel is drawn the way the scene builds it: one for every kind, the colour and the option in it', () => {
  const opaque = (px: { data: Uint8ClampedArray }) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i] === 255) n += 1; return n; };
  const tones = (px: { data: Uint8ClampedArray }) => { const seen = new Set<number>(); for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3]) seen.add((px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2]); return seen.size; };
  for (const kind of OFFICE_FURNITURE_KINDS) {
    const picture = officeFurnitureSketch([{ kind }]);
    assert.ok(picture, kind);
    assert.deepEqual([picture.w, picture.h], [OFFICE_SKETCH_W, OFFICE_SKETCH_H], kind);
    // something to see, in more than its outline and one flat colour, and never a filled rectangle
    assert.ok(opaque(picture) >= 60 && opaque(picture) < picture.w * picture.h, `${kind}: ${opaque(picture)} dots`);
    assert.ok(tones(picture) >= 3, `${kind}: ${tones(picture)} colours`);
    // clear of the edge on every side (the outline is inside the picture)
    for (let x = 0; x < picture.w; x++) for (const y of [0, picture.h - 1]) if (picture.data[(y * picture.w + x) * 4 + 3]) assert.equal(picture.data[(y * picture.w + x) * 4], 0x1d, `${kind}: body at the edge`);
    assert.equal(officeFurnitureSketch([{ kind }]), picture, 'asked again: the same picture, not painted twice');
    assert.notDeepEqual(Array.from(officeFurnitureSketch([{ kind, tint: OFFICE_FURNITURE[kind].colors[1] }])!.data), Array.from(picture.data), `${kind}: the colour shows`);
  }
  // the desk's monitors show, and a seat set is a desk with a chair in front of it
  const one = officeFurnitureSketch([{ kind: 'desk' }])!;
  for (const screens of [0, 2, 3]) assert.notDeepEqual(Array.from(officeFurnitureSketch([{ kind: 'desk', look: { screens } }])!.data), Array.from(one.data), `${screens} monitors`);
  assert.deepEqual(Array.from(officeFurnitureSketch([{ kind: 'desk', look: { screens: 1 } }])!.data), Array.from(one.data));
  const set = officeFurnitureSketch([{ kind: 'desk' }, { kind: 'chair', z: 1 }])!;
  assert.notDeepEqual(Array.from(set.data), Array.from(one.data));
  // nothing to draw: a kind that is not furniture, a picture I drew (the panel shows those itself)
  for (const kind of ['bed', 'art-s11-1', 'toString', '']) assert.equal(officeFurnitureSketch([{ kind }]), null, kind);
  assert.equal(officeFurnitureSketch([]), null);
});

test('my seat may be a chair or a stool; a sofa, a bench and the rest are for whoever comes', () => {
  const layout: OfficeLayout = { ...empty, props: [prop('chair', 2, 3, 0, 'c'), prop('stool', 4, 3, 0, 's'), prop('sofa', 6, 3, 0, 'f'), prop('bench', 10, 3, 0, 'b'), prop('armchair', 2, 6, 0, 'a'), prop('toilet', 4, 6, 0, 't')] };
  const deco: OfficeDeco = { layout, mySeat: null };
  assert.equal(officeDecoMySeat(deco, 's').mySeat, 's');
  assert.equal(officeDecoMySeat(deco, 'c').mySeat, 'c');
  for (const id of ['f', 'b', 'a', 't', 'f#1']) assert.equal(officeDecoMySeat(deco, id), deco, id);
  // a saved "my seat" that is a stool is kept; one that is a sofa is not
  assert.equal(sanitizeOfficeDeco({ layout, mySeat: 's' }).mySeat, 's');
  assert.equal(sanitizeOfficeDeco({ layout, mySeat: 'f' }).mySeat, null);
  // my stool is a seat whose id is the stool's own: the stage finds it the way it finds my chair
  assert.equal(officeSeats(layout.props).find((seat) => seat.id === 's')?.open, true);
  const { store } = open(deco);
  store.pointerDown({ x: 4.5, z: 3.5 }); store.pointerUp();
  store.makeMine();
  assert.deepEqual([store.getState().deco.mySeat, store.getState().edit.message], ['s', '이 스툴을 내 자리로 정했어요.']);
  store.pointerDown({ x: 7, z: 3.5 }); store.pointerUp();
  store.makeMine();
  assert.equal(store.getState().deco.mySeat, 's', 'a sofa cannot be mine');
  // the first layout's seat is still a chair
  assert.equal(officeSeats(DEFAULT_OFFICE_LAYOUT.props).find((seat) => seat.id === DEFAULT_OFFICE_MY_SEAT)?.open, undefined);
});

test('F by a sofa, a stool or a bench sits down — after everything F already did, my own seat first', () => {
  const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false };
  const f = (patch: Partial<OfficeFState>) => officeFAction({ ...idle, ...patch });
  assert.equal(f({}), null, 'a state that says nothing about such seats (older callers) is as before');
  assert.deepEqual(f({ nearSeat: true }), { type: 'rest' });
  assert.deepEqual(f({ nearSeat: true, nearMySeat: true }), { type: 'sit' }, 'my seat first');
  assert.deepEqual(f({ nearSeat: true, board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(f({ nearSeat: true, vent: { id: 'window-1', side: 'S' } }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(f({ nearSeat: true, person: 'u2' }), { type: 'person', id: 'u2' });
  assert.deepEqual(f({ nearSeat: true, open: 'board' }), { type: 'close' });
  assert.equal(f({ nearSeat: true, open: 'desk' }), null);
  // seated on one of them: F stands up (it is not my seat); on my stool F opens my desk screen
  assert.deepEqual(f({ nearSeat: false, seated: true }), { type: 'stand' });
  assert.deepEqual(f({ seated: true, seatIsMine: true }), { type: 'desk' });
  assert.equal(officeFPrompt({ type: 'rest' }), 'F 앉기');
  // the stage asks with it, and sits on the nearest one
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /nearSeat: !seated && !!this\.nearOpenSeat\(\)/);
  assert.match(stage, /action\.type === 'rest'\) \{ const seat = this\.nearOpenSeat\(\); if \(seat\) this\.sit\(seat\); \}/);
  // which one is "the nearest": only seats anyone may take, only within reach, the closer of two, and never one that is passed over
  // (the stage passes over seats behind a wall — tests/officeSeatRoom.test.ts)
  const around: OfficeProp[] = [
    { id: 'sofa', kind: 'sofa', x: 2, z: 2, rot: 0 }, { id: 'stool', kind: 'stool', x: 6, z: 2, rot: 3 },
    { id: 'bench', kind: 'bench', x: 2, z: 8, rot: 1 }, { id: 'chair', kind: 'chair', x: 5, z: 3, rot: 2 },
  ];
  const seats = officeSeats(around), nearest = (x: number, z: number, skip?: (seat: { id: string }) => boolean) => officeNearestOpenSeat(seats, x, z, 1.2, skip)?.id ?? null;
  assert.equal(nearest(6.5, 3.4), 'stool');
  assert.equal(nearest(5.7, 3.1), 'stool', 'a chair is nobody\'s to sit on with F — the stool beside it is taken, not the chair I stand by');
  assert.equal(nearest(5.5, 5.5), null, 'out of reach');
  assert.equal(nearest(6.5, 3.4, (seat) => seat.id === 'stool'), null, 'a seat that is passed over is not sat on');
  const onSofa = seats.filter((seat) => seat.id.startsWith('sofa#'));
  assert.equal(nearest(onSofa[1].x + 0.1, onSofa[1].z + 0.9), onSofa[1].id, 'the closer of the sofa\'s seats');
  // where sitting leaves me facing: a sofa and a bench turn me to their front (and follow the way they were turned);
  // a stool gives no direction at all — the stage turns me only when the seat says so, so on a stool I keep facing the way I was
  assert.deepEqual(seats.filter((seat) => seat.id === 'stool').map((seat) => ['face' in seat, seat.open]), [[false, true]], 'a stool, whichever way it was turned, has no front');
  assert.deepEqual([...new Set(onSofa.map((seat) => seat.face))], ['D'], 'every seat of a sofa faces its front');
  assert.deepEqual([...new Set(seats.filter((seat) => seat.id.startsWith('bench#')).map((seat) => seat.face))], ['R'], 'a bench turned once faces the way it was turned');
  assert.deepEqual([...new Set(officeSeats([{ id: 's', kind: 'sofa', x: 2, z: 2, rot: 2 }]).map((seat) => seat.face))], ['U']);
});
