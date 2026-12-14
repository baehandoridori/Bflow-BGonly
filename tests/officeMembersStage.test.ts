// 사무실 4차 A6: 같이 보는 사람들의 책상과, 걷는 중에 배치가 바뀌었을 때의 길 — 무대의 이음새. 규칙은 domain/officeDeskTop.ts(tests/officeDeskTop.test.ts) ·
// officeMove.ts(tests/officeMove.test.ts)에, 장면은 tests/officeDeskScene.test.ts 에 있고, 여기서는 진짜 무대를 화면 없이 돌려
// (tests/helpers/officeStageHarness.ts) 명단이 들어가면 무엇이 지어지는지를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DataTexture, Mesh } from 'three';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { officeBytesToBase64, officeDeskFinePack } from '../src/shared/officeArt.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { OfficeArtStore, emptyOfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';

/** The default layout with these chairs given to these people. (p-14 faces desk p-8, p-15 desk p-9, p-12 desk p-6, p-17 desk p-11) */
const seats = (owners: Record<string, string>): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => (owners[prop.id] ? { ...prop, seat: { owner: owners[prop.id] } } : prop)) });
const TWO = seats({ 'p-14': 'u2', 'p-15': 'u3' });
/** A 16 by 16 picture of one colour, as it is written in the file. */
const paint = (r: number, g: number, b: number) => officeBytesToBase64(Uint8ClampedArray.from({ length: 16 * 16 * 4 }, (_, i) => [r, g, b, 255][i % 4]));
const RED = paint(255, 0, 0), BLUE = paint(0, 0, 255), GREEN = paint(0, 255, 0);
const member = (id: string, desk: OfficeMember['desk'], more: Partial<OfficeMember> = {}): OfficeMember => ({ id, name: `이름 ${id}`, desk, avatar: null, ...more });
const drew = (data: string, ...also: string[]): OfficeMember['desk'] => ({ items: [{ kind: 'drawn-1', x: 0, z: 4 }, ...also.map((kind, n) => ({ kind, x: -8 + n * 14, z: 4 }))], arts: [{ id: 'drawn-1', data }] });

const sceneOf = (run: OfficeStageRun) => (run.stage as unknown as { scene: OfficeScene }).scene;
/** How often the furniture as a whole is built from here on. */
function builds(run: OfficeStageRun): () => number {
  const scene = sceneOf(run), real = scene.setProps.bind(scene);
  let count = 0;
  scene.setProps = (...given) => { count += 1; real(...given); };
  return () => count;
}
function meshes(run: OfficeStageRun): Mesh[] {
  const found: Mesh[] = [];
  sceneOf(run).world.traverse((object) => { if ((object as Mesh).isMesh) found.push(object as Mesh); });
  return found;
}
/** The colour of the drawn thing standing on that desk (null: there is none). */
function colourOn(run: OfficeStageRun, deskId: string): number[] | null {
  const group = (sceneOf(run) as unknown as { propGroups: Map<string, { traverse(visit: (object: Mesh) => void): void }> }).propGroups.get(deskId);
  let found: number[] | null = null;
  group?.traverse((mesh) => {
    // a standing picture has a size; the things made of boxes have only their own picture
    const uniforms = (mesh.material as unknown as { uniforms?: Record<string, { value: unknown }> } | undefined)?.uniforms;
    const map = uniforms?.size ? uniforms.map?.value as DataTexture | undefined : undefined;
    if (map?.image.width === 16) found = Array.from((map.image.data as Uint8Array).slice(0, 3));
  });
  return found;
}
const desks = (run: OfficeStageRun) => run.dev.stats().members.desks.map(({ person, id, screens, built }) => [person, id, screens, built]);

test('nobody given: the stage is what it was, and giving it nobody draws nothing', async () => {
  const run = await runOfficeStage({}, TWO), built = builds(run);
  assert.deepEqual(run.dev.stats().members, { count: 0, desks: [], arts: 0 });
  assert.equal(sceneOf(run).deskItems(), 0);
  run.stage.setMembers([]);
  assert.deepEqual([built(), run.asks()], [0, false], 'not a frame for it');
});

test('two people\'s things stand on their own desks, each with their own drawn-1; the same values again do nothing', async () => {
  const run = await runOfficeStage({}, TWO), built = builds(run), props = run.deco.getState().deco.layout.props;
  const give = () => run.stage.setMembers([member('u2', drew(RED, 'mug')), member('u3', drew(BLUE))]);
  give();
  assert.deepEqual(desks(run), [['u2', 'p-8', 1, 2], ['u3', 'p-9', 1, 1]]);
  assert.deepEqual([colourOn(run, 'p-8'), colourOn(run, 'p-9')], [[255, 0, 0], [0, 0, 255]]);
  assert.equal(built(), 0, 'no furniture was built for it');
  assert.equal(run.asks(), true, 'and it is drawn');
  run.frames(60);
  assert.equal(run.asks(), false);
  give();
  assert.deepEqual([built(), run.asks()], [0, false], 'new objects of the same value: not even a frame');
  assert.equal(run.deco.getState().deco.layout.props, props, 'and the layout is nobody\'s business here');
  // u3 repaints drawn-1: theirs alone
  run.stage.setMembers([member('u2', drew(RED, 'mug')), member('u3', drew(GREEN))]);
  assert.deepEqual([colourOn(run, 'p-8'), colourOn(run, 'p-9'), run.asks()], [[255, 0, 0], [0, 255, 0], true]);
});

test('one thing of one person changes: no furniture is built, and the other desks are not touched; another number of monitors builds it once', async () => {
  const run = await runOfficeStage({}, TWO);
  const desk = (n: number, look?: Record<string, number>) => ({ items: [{ kind: 'mug', x: n, z: 4 }], ...(look ? { look } : {}) });
  run.stage.setMembers([member('u2', desk(0)), member('u3', desk(0))]);
  const built = builds(run), before = new Set(meshes(run));
  run.stage.setMembers([member('u2', desk(0)), member('u3', desk(5))]);
  const after = meshes(run), fresh = after.filter((mesh) => !before.has(mesh));
  assert.equal(built(), 0);
  assert.deepEqual([fresh.length, after.length], [1, before.size], 'that one mug');
  assert.equal(fresh.every((mesh) => mesh.parent?.parent === (sceneOf(run) as unknown as { propGroups: Map<string, unknown> }).propGroups.get('p-9')), true);
  // monitors are part of the desk itself
  run.stage.setMembers([member('u2', desk(0)), member('u3', desk(5, { screens: 3 }))]);
  assert.deepEqual([built(), desks(run)], [1, [['u2', 'p-8', 1, 1], ['u3', 'p-9', 3, 1]]]);
  run.stage.setMembers([member('u2', desk(0, { screens: 0 })), member('u3', desk(5, { screens: 3 }))]);
  assert.deepEqual([built(), desks(run)], [2, [['u2', 'p-8', 0, 1], ['u3', 'p-9', 3, 1]]]);
  // u3 leaves: the desk has the layout's monitor again
  run.stage.setMembers([member('u2', desk(0, { screens: 0 }))]);
  assert.deepEqual([built(), desks(run), sceneOf(run).deskItems()], [3, [['u2', 'p-8', 0, 1]], 1]);
  // a name or a picture is no reason to build anything
  run.stage.setMembers([member('u2', desk(0, { screens: 0 }), { name: '새 이름', avatar: officeDefaultArt() })]);
  assert.equal(built(), 3);
});

test('given from the start they are there in the first picture; given a seat they move with it', async () => {
  const run = await runOfficeStage({ members: [member('u2', drew(RED)), member('u3', null), member('u4', drew(BLUE, 'pot'))], myId: 'u1' }, TWO);
  assert.deepEqual([desks(run), run.dev.stats().members.arts], [[['u2', 'p-8', 1, 1], ['u3', 'p-9', 1, 0]], 2], 'u4 has no seat: kept, not drawn');
  run.deco.replace({ layout: seats({ 'p-14': 'u4', 'p-12': 'u2' }), mySeat: null });
  assert.deepEqual(desks(run), [['u2', 'p-6', 1, 1], ['u4', 'p-8', 1, 2]]);
  assert.deepEqual([colourOn(run, 'p-6'), colourOn(run, 'p-8'), colourOn(run, 'p-9')], [[255, 0, 0], [0, 0, 255], null]);
});

test('a sharp picture of somebody is given to the scene as it is — once, and again only when it changes', async () => {
  const run = await runOfficeStage({}, TWO), scene = sceneOf(run), given: [string, number, number[]][] = [], dropped: string[] = [], drop = scene.dropDeskArt.bind(scene);
  scene.setDeskArt = (id, pixels) => { given.push([id, pixels.w, Array.from(pixels.data.slice(0, 4))]); return true; };
  scene.dropDeskArt = (id) => { dropped.push(id); drop(id); };
  const fine = (size: 64 | 128, rgb: number[]) => officeDeskFinePack({ w: size, h: size, data: Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => [...rgb, 255][i % 4]) })!;
  const desk = (sharp?: string): OfficeMember['desk'] => ({ items: [{ kind: 'drawn-1', x: 0, z: 4 }], arts: [{ id: 'drawn-1', data: RED, ...(sharp ? { fine: sharp } : {}) }] });
  run.stage.setMembers([member('u2', desk(fine(64, [1, 2, 3]))), member('u3', desk(fine(128, [4, 5, 6])))]);
  assert.deepEqual(given.splice(0), [['u2/drawn-1', 64, [1, 2, 3, 255]], ['u3/drawn-1', 128, [4, 5, 6, 255]]]);
  run.stage.setMembers([member('u2', desk(fine(64, [1, 2, 3]))), member('u3', desk(fine(128, [4, 5, 7])))]);
  assert.deepEqual(given.splice(0), [['u3/drawn-1', 128, [4, 5, 7, 255]]], 'the 16 by 16 one is the same: the sharp one tells them apart');
  run.stage.setMembers([member('u2', desk()), member('u3', desk('broken'))]);
  assert.deepEqual([given, dropped], [[['u2/drawn-1', 16, [255, 0, 0, 255]], ['u3/drawn-1', 16, [255, 0, 0, 255]]], []], 'without it: the 16 by 16 one');
});

test('my desk is mine: somebody else at it is not drawn over me, and I among the people am not drawn twice', async () => {
  const mine = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 4 }] } });
  const deco = new OfficeDecoStore({ initial: { layout: seats({ 'p-17': 'u1', 'p-14': 'u2' }), mySeat: 'p-17' }, canEdit: true });
  const run = await runOfficeStage({ deco, desk: mine, art: new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), myId: 'u1' });
  assert.deepEqual(run.dev.stats().myDesk, { id: 'p-11', screens: 1, items: 1, built: 1 });
  run.stage.setMembers([member('u1', drew(RED, 'mug', 'pot')), member('u2', drew(BLUE))]);
  assert.deepEqual([desks(run), run.dev.stats().myDesk.built, run.dev.stats().members.arts], [[['u2', 'p-8', 1, 1]], 1, 1]);
  // what I put down next goes on my desk alone
  const others = new Set(meshes(run));
  mine.add('pot', 1);
  assert.equal(run.dev.stats().myDesk.built, 2);
  assert.equal(colourOn(run, 'p-8')?.join(), '0,0,255');
  assert.ok(meshes(run).filter((mesh) => !others.has(mesh)).length <= 2, 'a mug and a pot, no more');
  // told another id, the one I was is somebody else from now on (my seat is still my seat: the desk stays mine)
  run.stage.setMyId('u9');
  assert.deepEqual([desks(run), run.dev.stats().members.arts], [[['u2', 'p-8', 1, 1]], 2]);
  deco.replace({ layout: deco.getState().deco.layout, mySeat: null });
  assert.deepEqual(desks(run), [['u2', 'p-8', 1, 1], ['u1', 'p-11', 1, 3]]);
});

test('the tags over the seats: each owner\'s name, someone who is not among the people too; without my id, the tags there were', async () => {
  const layout = seats({ 'p-17': 'u1', 'p-14': 'u2', 'p-15': 'u7', 'p-12': 'gone' }), names: Record<string, string> = { u7: '명단 밖' };
  const run = await runOfficeStage({ seatNames: true, userName: '나' }, layout), shown = () => [...run.dev.stats().seatLabels].sort();
  assert.deepEqual(shown(), [], 'alone: an owner written on a chair says nothing');
  run.stage.setMyId('u1');
  run.stage.setMembers([member('u2', null)]);
  assert.deepEqual(shown(), ['나', '이름 u2']);
  run.stage.setMembers([member('u2', null, { name: '새 이름' })]);
  assert.deepEqual(shown(), ['나', '새 이름']);
  const told = await runOfficeStage({ seatNames: true, userName: '나', myId: 'u1', members: [member('u2', null)], nameOf: (id) => names[id] }, layout);
  assert.deepEqual([...told.dev.stats().seatLabels].sort(), ['나', '명단 밖', '이름 u2']);
});

test('a desk received badly written loses only what is wrong', async () => {
  const run = await runOfficeStage({ members: [member('u2', {
    items: [{ kind: 'mug', x: 0, z: 4 }, { kind: 'mug', x: 0.5, z: 4 }, { kind: 'drawn-1', x: 6, z: 4 }, { kind: 'drawn-2', x: -6, z: 4 }, { kind: 'hammock', x: 0, z: 0 }],
    look: { screens: 2 }, arts: [{ id: 'drawn-1', data: 'short' }, { id: 'drawn-2', data: GREEN }, { id: '../x', data: RED }],
  })] }, TWO);
  assert.deepEqual([desks(run), run.dev.stats().members.arts, colourOn(run, 'p-8')], [[['u2', 'p-8', 2, 2]], 1, [0, 255, 0]]);
});

test('a hundred times people come, change their drawings and leave: the scene holds what it held', async () => {
  const run = await runOfficeStage({}, TWO), owned = (sceneOf(run) as unknown as { owned: Set<unknown> }).owned;
  const visit = (n: number) => {
    run.stage.setMembers([member('u2', drew(RED, 'mug')), member('u3', drew(n % 2 ? BLUE : GREEN, 'pot'))]);
    run.stage.setMembers([member('u3', { items: [{ kind: 'drawn-1', x: 0, z: 4 }] })]);
    assert.deepEqual([run.dev.stats().members.arts, sceneOf(run).deskItems()], [0, 0], 'the drawing is gone, and what was made of it');
    run.stage.setMembers([]);
  };
  visit(0);
  const held = owned.size, count = meshes(run).length;
  for (let n = 1; n <= 100; n++) visit(n);
  assert.deepEqual([owned.size, meshes(run).length], [held, count]);
  run.stage.dispose();
  assert.equal(owned.size, 0);
  run.stage.setMembers([member('u2', drew(RED))]);
  run.stage.setMyId('u5');
});

test('someone changes their monitors while I drag a piece of furniture: the furniture is built again, what I hold stays in my hand', async () => {
  const run = await runOfficeStage({ members: [member('u2', { items: [] })] }, TWO);
  run.deco.setOn(true);
  run.deco.pointerDown({ x: 3, z: 5.5 });
  run.deco.pointerMove({ x: 5, z: 9.5 });
  run.frames(5);
  const place = () => { const { x, z } = (sceneOf(run) as unknown as { propGroups: Map<string, { position: { x: number; z: number } }> }).propGroups.get('p-8')!.position; return [x, z]; };
  const held = place(), built = builds(run);
  assert.notDeepEqual(held, [3, 5.5], 'it is in my hand, not where the layout has it');
  run.stage.setMembers([member('u2', { items: [{ kind: 'mug', x: 0, z: 4 }], look: { screens: 3 } })]);
  assert.deepEqual([built(), place(), desks(run)], [1, held, [['u2', 'p-8', 3, 1]]]);
  run.deco.cancel();
});

test('my own monitors change (from elsewhere) while I drag a piece of furniture, my desk or another: what I hold stays in my hand', async () => {
  for (const [held, from] of [['p-8', { x: 3, z: 5.5 }], ['p-11', null]] as const) {
    const mine = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 4 }] } });
    const deco = new OfficeDecoStore({ initial: { layout: TWO, mySeat: 'p-17' }, canEdit: true });
    const run = await runOfficeStage({ deco, desk: mine, members: [member('u2', drew(RED))] });
    const prop = TWO.props.find((one) => one.id === held)!, grab = from ?? { x: prop.x + 1, z: prop.z + 0.5 };
    const place = () => { const { x, z } = (sceneOf(run) as unknown as { propGroups: Map<string, { position: { x: number; z: number } }> }).propGroups.get(held)!.position; return [x, z]; };
    const home = place();
    deco.setOn(true);
    deco.pointerDown(grab);
    deco.pointerMove({ x: grab.x - 2, z: grab.z + 3 });
    run.frames(5);
    const hand = place(), built = builds(run);
    assert.notDeepEqual(hand, home, `${held} is in my hand`);
    mine.setScreens(TWO.props.find((one) => one.id === 'p-11')!, 3);
    assert.deepEqual([built(), place(), run.dev.stats().myDesk], [1, hand, { id: 'p-11', screens: 3, items: 1, built: 1 }]);
    assert.deepEqual(desks(run), [['u2', 'p-8', 1, 1]], 'and the other desk has its things');
    // put down where it cannot stand, or not at all, it is back where it was
    deco.cancel();
    assert.deepEqual(place(), home);
  }
});

// ─── The way there, when the layout changes while I walk ───

const at = (run: OfficeStageRun) => { const { x, z, moving } = run.dev.stats().me; return { x, z, moving }; };
const withProps = (...more: OfficeProp[]): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, props: [...DEFAULT_OFFICE_LAYOUT.props, ...more] });
/** Walks until it stands, never inside anything. */
function walkOn(run: OfficeStageRun): void {
  for (let i = 0; i < 600 && (i === 0 || at(run).moving); i++) { run.frames(1); const me = at(run); assert.equal(officeHits(run.deco.getGrid(), me.x, me.z), false, `${me.x}, ${me.z}`); }
}

test('the layout changes while I walk: I go on to the same place by a new way, and stop only when there is none', async () => {
  const run = await runOfficeStage();
  assert.equal(run.dev.walkTo(12.5, 3.5), true);
  run.frames(20);
  assert.equal(at(run).moving, true);
  // a shelf now stands across the way there
  run.deco.replace({ layout: withProps({ id: 'new', kind: 'plant', x: 10, z: 5, rot: 0 }), mySeat: null });
  assert.equal(officeHits(run.deco.getGrid(), 10.5, 5.5), true, 'the old way went through here');
  walkOn(run);
  assert.deepEqual(at(run), { x: 12.5, z: 3.5, moving: false });
  // standing still, a change of the layout is no reason to walk
  run.deco.replace({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: null });
  run.frames(30);
  assert.deepEqual(at(run), { x: 12.5, z: 3.5, moving: false });
  // the half of the room I was going to is gone: I stop where I am
  run.dev.walkTo(5.5, 8.5);
  run.frames(10);
  const here = at(run);
  assert.equal(here.moving, true);
  const right = { ...DEFAULT_OFFICE_LAYOUT, rooms: [{ ...DEFAULT_OFFICE_LAYOUT.rooms[0], rects: [{ x: 10, z: 0, w: 6, d: 11 }] }], wallItems: [], props: [] };
  run.deco.replace({ layout: right, mySeat: null });
  run.frames(60);
  assert.deepEqual(at(run), { ...here, moving: false });
});

test('something is put on the cell I walk to: I stop, on the side of the wall I am on', async () => {
  const room = (id: string, z: number, d: number, more: object = {}) => ({ id, name: id, rects: [{ x: 0, z, w: 8, d }], floor: '#8a6f5a', wall: '#cfc8ba', ...more });
  const plant = (n: number, x: number, z: number): OfficeProp => ({ id: `new-${n}`, kind: 'plant', x, z, rot: 0 });
  // the terrace right under the office, a door between them in the middle
  const layout: OfficeLayout = { version: 1, rooms: [room('in', 0, 5), room('out', 5, 3, { kind: 'terrace' })], props: [], spawn: { x: 2.5, z: 2.5, dir: 'U' },
    wallItems: [{ id: 'door', kind: 'door', side: 'N', line: 5, from: 3, to: 4, y0: 0, y1: 2.2 }] };
  for (const [z, space, props] of [[5.5, 1, [plant(1, 0, 5)]], [4.5, 0, [plant(1, 0, 4), plant(2, 0, 3), plant(3, 1, 4)]]] as const) {
    const run = await runOfficeStage({ reduceMotion: true }, layout);
    run.dev.place(6.5, z, 'L');
    run.frames(30);
    assert.equal(run.dev.stats().space.here, space);
    assert.equal(run.dev.walkTo(0.5, z), true);
    run.frames(30);
    const here = at(run);
    assert.equal(here.moving, true);
    run.deco.replace({ layout: { ...layout, props: [...props] }, mySeat: null });
    run.frames(240);
    assert.deepEqual([at(run), run.dev.stats().space.here, run.dev.stats().space.view], [{ ...here, moving: false }, space, space]);
  }
});

test('while I decorate my own change stops me, as it always has; put under something I step out of it and stay', async () => {
  const run = await runOfficeStage();
  run.dev.walkTo(12.5, 3.5);
  run.frames(20);
  run.deco.setOn(true);
  run.frames(2);
  const here = at(run);
  assert.equal(here.moving, true);
  run.deco.replace({ layout: withProps({ id: 'new', kind: 'plant', x: 1, z: 8, rot: 0 }), mySeat: null });
  run.frames(60);
  assert.deepEqual(at(run), { ...here, moving: false });
  run.deco.setOn(false);
  run.dev.place(7.5, 8.5, 'U');
  run.dev.walkTo(12.5, 3.5);
  run.deco.replace({ layout: withProps({ id: 'new', kind: 'plant', x: 7, z: 8, rot: 0 }), mySeat: null });
  run.frames(120);
  const out = at(run);
  assert.equal(officeHits(run.deco.getGrid(), out.x, out.z), false);
  assert.ok(!out.moving && Math.hypot(out.x - 7.5, out.z - 8.5) < 1.6, `beside the plant: ${out.x}, ${out.z}`);
});
