import assert from 'node:assert/strict';
import test from 'node:test';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryToSaved } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeGuestArtKey, officeGuestEditDeco, officeGuestFixed, officeGuestItemsOf, readOfficeGuestDecoFull } from '../src/features/office/domain/officeGuestDeco.ts';
import { partSample } from '../src/features/office/domain/officeParts.ts';

const empty = { ...DEFAULT_OFFICE_LAYOUT, props: [] };
const props = (s: OfficeDecoStore) => s.getState().deco.layout.props;

test('관리자는 3D 가구를 놓기 전과 후에 R로 돌리고, 복제해도 방향이 유지된다', async () => {
  const { stage, dev, deco, key } = await runOfficeStage({}, empty);
  try {
    const model = dev.art.createArt('stand', 2, 2, partSample(200, 200, 'desk'))!;
    const picture = dev.art.createArt('stand', 2, 2)!;
    deco.setOn(true);
    assert.ok(deco.canRotate(model.id));
    assert.ok(deco.canRotate('set'));
    assert.ok(!deco.canRotate(picture.id));
    assert.ok(!deco.canRotate('plant'));
    assert.equal(deco.placeName(picture.id), '세운 그림');
    deco.choose(model.id);
    assert.match(deco.getState().edit.message, /3D 가구/);
    const turn = () => assert.ok(key('keydown', { code: 'KeyR' }).defaultPrevented);
    turn();
    const point = { x: 5, z: 5 };
    deco.pointerMove(point);
    assert.deepEqual(deco.getPlacement()?.box, { x0: 4.5, z0: 4, x1: 5.5, z1: 6 });
    deco.pointerDown(point);
    assert.equal(props(deco)[0].rot, 1);
    assert.match(deco.getState().edit.message, /3D 가구/);
    deco.cancel();
    deco.pointerDown(point);
    deco.pointerUp();
    turn();
    assert.deepEqual(deco.getSelection()?.box, { x0: 4, z0: 4.5, x1: 6, z1: 5.5 });
    assert.match(deco.getState().edit.message, /3D 가구/);
    deco.duplicateSelected();
    assert.equal(deco.getState().edit.rot, 2);
    deco.pointerDown({ x: 10, z: 5 });
    assert.deepEqual(props(deco).map(p => p.rot), [2, 2]);
    deco.undo();
    deco.undo();
    assert.deepEqual(props(deco).map(p => p.rot), [1]);
    deco.redo();
    assert.deepEqual(props(deco).map(p => p.rot), [2]);
    deco.choose(picture.id);
    turn();
    assert.equal(deco.getState().edit.rot, 0);
    dev.art.removeArt(model.id);
    assert.equal(deco.canRotate(model.id), false);
  } finally { stage.dispose(); }
});

test('손님 3D 가구는 계정별로 확인하고 R로 돌린 결과를 저장한다. 꾸미기 종료 시 판별기를 회수한다', async () => {
  const { stage, dev, deco, key } = await runOfficeStage({}, empty);
  const mine = 'guest';
  const art = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const piece = art.createArt('stand', 2, 1, partSample(200, 100, 'table'))!;
  const model = officeGuestArtKey(mine, piece.id);
  const fixed = officeGuestFixed(mine, new Set());
  const arts = officeArtLibraryToSaved(art.library()).arts;
  const decos = new Map([[mine, { arts, items: [] }]]);
  const guest = new OfficeDecoStore({ initial: officeGuestEditDeco(deco.getState().deco, decos), canEdit: true, fixed });
  try {
    assert.equal(dev.art.createArt('stand', 2, 1)!.id, piece.id);
    stage.setGuests(decos);
    stage.setEditDeco(guest);
    guest.setOn(true);
    assert.equal(deco.canRotate(model), false);
    assert.equal(guest.canRotate(model), true);
    assert.equal(guest.canRotate(piece.id), false);
    assert.equal(guest.canRotate(officeGuestArtKey('other', piece.id)), false);
    guest.choose(model);
    assert.equal(guest.placeName(model), '3D 가구');
    assert.ok(key('keydown', { code: 'KeyR' }).defaultPrevented);
    guest.pointerDown({ x: 5, z: 5 });
    const items = officeGuestItemsOf(guest.getState().deco.layout, mine, fixed);
    assert.equal(items[0].art, piece.id);
    assert.equal(readOfficeGuestDecoFull({ arts, items })?.items[0].rot, 1);
    stage.setEditDeco(null);
    assert.equal(guest.canRotate(model), false);
    assert.equal(deco.canRotate(model), true);
    assert.equal(deco.canRotate(piece.id), false);
  } finally { stage.dispose(); }
  assert.equal(deco.canRotate(model), false);
});

test('여럿을 돌리고 복제할 때 모델과 일반 가구만 방향이 바뀌고 평면 그림과 화분은 자리를 옮긴다', () => {
  const kind = 'art-s21-1', picture = 'art-s21-2';
  const originals = [kind, picture, 'chair', 'plant'].map((kind, i) => ({ id: 'x' + i, kind, rot: 0 as const, x: 5 + (i % 2) * 4, z: 3 + Math.floor(i / 2) * 4 }));
  const store = new OfficeDecoStore({ initial: { layout: { ...empty, props: originals }, mySeat: null }, canEdit: true });
  store.setModelCheck(id => id === kind);
  store.setOn(true);
  store.pickAll(null);
  store.rotate();
  assert.deepEqual(props(store).map(p => p.rot), [1, 0, 1, 0]);
  assert.notEqual(props(store)[1].x, originals[1].x);
  store.duplicateSelected();
  assert.deepEqual(props(store).map(p => p.rot), [1, 0, 1, 0, 1, 0, 1, 0]);
});
