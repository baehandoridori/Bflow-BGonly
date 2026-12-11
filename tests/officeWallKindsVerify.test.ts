import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import type { BoxGeometry, Mesh, Object3D } from 'three';
import { DEFAULT_OFFICE_LAYOUT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { officeCameraFocus, officeCameraPose, officeWallHides, OFFICE_WALL_HIDE_REACH } from '../src/features/office/domain/officeCamera.ts';
import type { OfficeBounds } from '../src/features/office/domain/officeCamera.ts';
import { sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { OFFICE_DOOR_OPEN_REACH } from '../src/features/office/domain/officeWallSkins.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { OFFICE_RELEASED_LAYOUT } from './helpers/officeReleased.ts';
import { createProbeScene } from './helpers/officeSpaceProbe.ts';

// 3차 3-1(벽 · 문 · 창 종류)의 독립 검증에서 깨진 것들의 재현. 셋 다 그림과 누르기의 문제이고, 걷기 · 저장 형식은 건드리지 않는다.

/** The first room and a second room south of it (x 2–8, z 11–15): the wall between them runs along z = 11. */
const twoRooms = (items: OfficeWallItem[] = [], wallSkins?: OfficeWallSkin[]): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT,
  props: [],
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 2, z: 11, w: 6, d: 4 }], floor: '#b08b63', wall: '#ece7dc' }],
  wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, ...items],
  ...(wallSkins ? { wallSkins } : {}),
});
const DOOR: OfficeWallItem = { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 4, to: 5, y0: 0, y1: 2.2, leaf: 'wood' };
const GLASS: OfficeWallSkin = { dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' };
const FAR = [{ x: 1e6, z: 1e6 }];

/** The leaves of the doors: thin boxes (0.06 across the wall). Each one's reach along both floor axes, in the world. */
function leafSpans(root: Object3D): Array<{ x: [number, number]; z: [number, number] }> {
  const out: Array<{ x: [number, number]; z: [number, number] }> = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || mesh.geometry.type !== 'BoxGeometry') return;
    const { width, depth } = (mesh.geometry as BoxGeometry).parameters;
    if (Math.abs(Math.min(width, depth) - 0.06) > 1e-9) return;
    const box = new Box3().setFromObject(mesh);
    out.push({ x: [box.min.x, box.max.x], z: [box.min.z, box.max.z] });
  });
  return out;
}

test('doors side by side: an open leaf folds to the outer jamb of the whole doorway — with three or more, none is left standing in the way', () => {
  const scene = createProbeScene();
  for (const turn of [0, 1] as OfficeTurn[]) {
    for (const count of [1, 2, 3, 4]) {
      const layout = twoRooms(Array.from({ length: count }, (_, index) => ({ ...DOOR, id: `door-${index + 1}`, from: 3 + index, to: 4 + index })));
      scene.setTurn(turn);
      scene.setRoom(buildOfficeGrid(layout), layout);
      scene.stepDoors(FAR, 1, true);
      const shutAll = leafSpans(scene.world), label = `turn ${turn}, ${count} door(s)`;
      assert.equal(shutAll.length, count, `${label}: a leaf for each door`);
      // the wall runs along the axis the shut leaves are spread over (turned a quarter, a wall along x is seen along z)
      const reach = (axis: 'x' | 'z') => Math.max(...shutAll.map((leaf) => leaf[axis][1])) - Math.min(...shutAll.map((leaf) => leaf[axis][0]));
      const axis = reach('x') > reach('z') ? 'x' : 'z';
      const shut = shutAll.map((leaf) => leaf[axis]).sort((a, b) => a[0] - b[0]);
      const lo = shut[0][0], hi = shut[count - 1][1];
      assert.ok(hi - lo > count - 0.2 && hi - lo <= count + 1e-6, `${label}: shut, the leaves fill the doorway (${lo}..${hi})`);
      for (let i = 1; i < count; i++) assert.ok(shut[i][0] >= shut[i - 1][1] - 1e-6 && shut[i][0] - shut[i - 1][1] < 0.2, `${label}: shut, leaf ${i} is next to leaf ${i - 1}`);
      // somebody at each door (people are where they are in the world, whichever way the room is seen)
      scene.stepDoors(Array.from({ length: count }, (_, index) => ({ x: 3.5 + index, z: 11.4 })), 1, true);
      assert.deepEqual(scene.doorsOpen(), Array(count).fill(1), `${label}: all open`);
      const open = leafSpans(scene.world).map((leaf) => leaf[axis]).sort((a, b) => a[0] - b[0]);
      // two folded leaves at most stand at a jamb: 2 × 0.14 of a cell, and the frame
      const side = 0.4;
      for (const [from, to] of open) {
        const atLow = from >= lo - 1e-6 && to <= lo + side, atHigh = to <= hi + 1e-6 && from >= hi - side;
        assert.ok(atLow || atHigh, `${label}: an open leaf stands at ${from.toFixed(3)}..${to.toFixed(3)}, in the way (the doorway is ${lo.toFixed(3)}..${hi.toFixed(3)})`);
      }
      for (let i = 1; i < count; i++) assert.ok(open[i][0] >= open[i - 1][1] - 1e-6, `${label}: open leaves stand side by side, not one inside another`);
      // one door folds to its own low jamb, two fold apart (as before); three and four split between the two jambs
      const low = open.filter(([, to]) => to <= lo + side).length;
      assert.equal(low, Math.ceil(count / 2), `${label}: ${low} at the low jamb`);
    }
  }
  scene.setTurn(0);
});

test('a shut leaf that would hide me opens: behind a wooden door in a clear glass wall I am seen, as behind the glass', () => {
  const layout = twoRooms([DOOR], [GLASS]), grid = buildOfficeGrid(layout), scene = createProbeScene();
  const bounds: OfficeBounds = { x0: grid.x0, z0: grid.z0, x1: grid.x0 + grid.w, z1: grid.z0 + grid.d };
  scene.setRoom(grid, layout);
  // the camera looks north: north of the wall (z < 11) is behind it. 1.6 cells behind the door is past where a door opens for nearness
  const behind = { x: 4.5, z: 9.4 }, front = { x: 4.5, z: 12.6 }, aside = { x: 7, z: 9.4 }, deep = { x: 4.5, z: 8 };
  assert.ok(11 - behind.z > OFFICE_DOOR_OPEN_REACH);
  const doors = (people: Array<{ x: number; z: number }>, watch?: Parameters<typeof scene.stepDoors>[3]) => { scene.stepDoors(people, 1, true, watch); return scene.doorsOpen(); };
  // the clear glass wall never drops for me, so nothing else uncovers me
  scene.stepWalls(behind, 1, true);
  const standing = scene.wallsDown();
  scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true);
  assert.equal(standing, scene.wallsDown(), 'the glass wall stands while I am behind it');
  // without being told where I am and where the camera is, only nearness opens a door (as before)
  assert.deepEqual(doors([behind]), [0]);
  assert.deepEqual(doors([behind], { me: behind }), [1], 'the shut wooden leaf would hide me: it opens');
  assert.equal(scene.stepDoors([behind], 1 / 60, false, { me: behind }), false, 'open and staying open: nothing to draw');
  assert.deepEqual(doors([front], { me: front }), [0], 'in front of it I am not hidden');
  assert.deepEqual(doors([aside], { me: aside }), [0], 'behind the glass beside the door: the glass shows me');
  // sideways it reaches as far as "near the door" does: in the middle of the cell next to the door I am behind glass
  assert.deepEqual(doors([{ x: 5.5, z: 9.4 }], { me: { x: 5.5, z: 9.4 } }), [0]);
  assert.deepEqual(doors([{ x: 5.3, z: 9.4 }], { me: { x: 5.3, z: 9.4 } }), [1]);
  assert.deepEqual(doors([{ x: 3.5, z: 9.4 }], { me: { x: 3.5, z: 9.4 } }), [0]);
  assert.deepEqual(doors([deep], { me: deep }), [0], 'far enough behind, I am seen over the door');
  // it is me who must not be hidden: somebody else behind the door does not open it
  assert.deepEqual(doors([front, behind], { me: front }), [0]);
  // with the camera (as the stage tells it): a low view hides further back, a view from above hides next to nothing
  const eye = (me: { x: number; z: number }, tilt: number, fov: number, turn: OfficeTurn = 0) =>
    officeCameraPose(officeCameraFocus(bounds, me, 8, 16 / 9, tilt, fov, turn), 8, bounds, tilt, fov, turn).position;
  assert.deepEqual(doors([behind], { me: behind, eye: eye(behind, 50, 26) }), [1]);
  assert.deepEqual(doors([deep], { me: deep, eye: eye(deep, 50, 26) }), [0]);
  assert.deepEqual(doors([deep], { me: deep, eye: eye(deep, 30, 26) }), [1], 'tilt 30: three cells behind is still behind the door');
  assert.deepEqual(doors([behind], { me: behind, eye: eye(behind, 80, 0) }), [0], 'tilt 80: I am seen over the door');
  // the leaf is lower than the wall: where the wall would hide me the door need not
  assert.equal(officeWallHides({ line: 11, from: 4, to: 5 }, deep, null), 11 - deep.z <= OFFICE_WALL_HIDE_REACH);
  assert.equal(officeWallHides({ line: 11, from: 4, to: 5 }, deep, null, 2.12), false);
  assert.equal(officeWallHides({ line: 11, from: 4, to: 5 }, behind, null, 2.12), true);
  assert.equal(officeWallHides({ line: 11, from: 4, to: 5 }, behind, null), officeWallHides({ line: 11, from: 4, to: 5 }, behind, null, 3), 'no height given: the wall, as before');

  // a glass leaf hides nobody; a frosted one does
  for (const [leaf, opens] of [['glass', 0], ['frost', 1]] as const) {
    const other = twoRooms([{ ...DOOR, leaf }], [GLASS]);
    scene.setRoom(buildOfficeGrid(other), other);
    assert.deepEqual(doors([behind], { me: behind }), [opens], `a ${leaf} leaf`);
  }
  // a railing's door is as low as the railing: it hides nobody further than a door opens anyway
  const railed = twoRooms([DOOR], [{ ...GLASS, kind: 'rail' }]);
  scene.setRoom(buildOfficeGrid(railed), railed);
  assert.deepEqual(doors([behind], { me: behind }), [0]);

  // turned round, behind is the other side; seen from the side the door hides nobody
  scene.setTurn(2);
  scene.setRoom(grid, layout);
  assert.deepEqual(doors([front], { me: front }), [1], 'seen from the north, south of the door is behind it');
  assert.deepEqual(doors([front], { me: front, eye: eye(front, 50, 26, 2) }), [1]);
  assert.deepEqual(doors([behind], { me: behind }), [0]);
  for (const turn of [1, 3] as OfficeTurn[]) {
    scene.setTurn(turn);
    scene.setRoom(grid, layout);
    assert.deepEqual(doors([behind], { me: behind }), [0], `turn ${turn}`);
    assert.deepEqual(doors([front], { me: front }), [0], `turn ${turn}`);
  }
  scene.setTurn(0);
});

test('an older version and back: what v1.155.0 saves again is read, walked and edited — a wall of glass it left tall goes back to a plain window', () => {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial: { layout: twoRooms([{ ...DOOR, leaf: 'frost' }], [{ ...GLASS, dim: 3, blind: 1 }, { dir: 'v', line: 2, from: 11, to: 15, kind: 'rail' }]), mySeat: null }, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true); store.setTool('wall');
  // a wall of glass (a full-height window) with its blind down, on the west wall
  store.chooseWall('window'); store.chooseWindowForm('full');
  store.pointerMove({ x: 0.3, z: 5 }); store.pointerDown({ x: 0.3, z: 5 }); store.pointerUp();
  const made = store.getState().deco.layout.wallItems.at(-1)!;
  store.chooseWall('');
  store.pointerMove({ x: 0.3, z: (made.from + made.to) / 2 }); store.pointerDown({ x: 0.3, z: (made.from + made.to) / 2 }); store.pointerUp();
  store.setWindowBlind(2);
  const mine = store.getState().deco;
  assert.deepEqual([made.form, mine.layout.wallItems.find((item) => item.id === made.id)!.blind, mine.layout.wallSkins!.length], ['full', 2, 2]);

  const file = JSON.parse(JSON.stringify({ version: 1, layout: mine.layout, mySeat: mine.mySeat }));
  const old = OFFICE_RELEASED_LAYOUT.find((released) => released.version === '1.155.0')!.parse(file);
  assert.ok(old, 'v1.155.0 reads it');
  // v1.155.0 writes what it read: the new keys are gone, everything else is as it was
  const again = parseOfficeSavedLayout(JSON.parse(JSON.stringify(old)));
  assert.ok(again, 'and this version reads what v1.155.0 wrote');
  const back = sanitizeOfficeDeco({ layout: again.layout, mySeat: again.mySeat });
  assert.equal('wallSkins' in back.layout, false);
  assert.deepEqual(back.layout.rooms, mine.layout.rooms);
  assert.deepEqual(back.layout.wallItems.map(({ id, from, to, y0, y1 }) => ({ id, from, to, y0, y1 })), mine.layout.wallItems.map(({ id, from, to, y0, y1 }) => ({ id, from, to, y0, y1 })));
  for (const item of back.layout.wallItems) assert.deepEqual(['leaf' in item, 'form' in item, 'blind' in item], [false, false, false], item.id);
  checkOffice(back);
  const scene = createProbeScene();
  scene.setRoom(buildOfficeGrid(back.layout), back.layout);
  assert.deepEqual(scene.doorsOpen(), [], 'no leaf any more: an open doorway');
  // the window kept the height of a wall of glass but lost its shape: it reads as a plain window that is too tall.
  // Choosing "plain" for it must make it one — it is not "the same shape already"
  const tall = back.layout.wallItems.find((item) => item.id === made.id)!;
  assert.deepEqual([tall.y0, tall.y1], [0.12, 2.88]);
  const next = new OfficeDecoStore({ initial: back, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  next.setOn(true); next.setTool('wall');
  next.pointerMove({ x: 0.3, z: (tall.from + tall.to) / 2 }); next.pointerDown({ x: 0.3, z: (tall.from + tall.to) / 2 }); next.pointerUp();
  assert.equal(next.getState().edit.wallId, made.id);
  const steps = saved.length;
  next.chooseWindowForm('normal');
  const plain = next.getState().deco.layout.wallItems.find((item) => item.id === made.id)!;
  assert.deepEqual(['form' in plain, plain.y0, plain.y1, plain.to - plain.from], [false, 1.05, 2.4, 2]);
  assert.equal(saved.length, steps + 1, 'one step');
  next.chooseWindowForm('normal');
  assert.equal(saved.length, steps + 1, 'the same shape and height again: nothing to save');
  const plainText = JSON.stringify(next.getState().deco);
  next.undo();
  assert.deepEqual(next.getState().deco.layout.wallItems.find((item) => item.id === made.id), tall);
  assert.equal(JSON.stringify(next.getState().deco), JSON.stringify(back), 'undo gives back the whole layout from before the shape was chosen, to the letter — not only that window');
  next.redo();
  assert.equal(JSON.stringify(next.getState().deco), plainText, 'and redo the whole layout from after it');
  next.undo();
  // and it can be made a wall of glass again (undoing lets go of what was picked: pick it again)
  next.pointerMove({ x: 0.3, z: (tall.from + tall.to) / 2 }); next.pointerDown({ x: 0.3, z: (tall.from + tall.to) / 2 }); next.pointerUp();
  next.chooseWindowForm('full');
  assert.equal(next.getState().deco.layout.wallItems.find((item) => item.id === made.id)!.form, 'full');
  checkOffice(next.getState().deco);
});
