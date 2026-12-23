import assert from 'node:assert/strict';
import test from 'node:test';
import { readOfficeActsLook, readOfficeWearText, officeWearText, writeOfficeActsLook } from '../src/shared/officeActs.ts';
import { OFFICE_CLIP } from '../src/features/office/domain/officeActs.ts';
import { officeActsSameDrawing, readOfficeActsDoc, readOfficeActsHead, writeOfficeActsDoc, officeActsDoc } from '../src/features/office/domain/officeActsDoc.ts';
import { OFFICE_IDLE, OfficeActsTurn } from '../src/features/office/domain/officeActsTurn.ts';
import { recolorOfficeSlots } from '../src/features/office/domain/officeActsColors.ts';
import { OfficeAnimationStore, officeFreshSlots, officeHandDrawn, officeHasRow, officeRestyled } from '../src/features/office/domain/officeAnimation.ts';
import { officeHeadAnchor, officeHeadGuess } from '../src/features/office/domain/officeHead.ts';
import { OFFICE_BARE, officeGearSet, officeGearState, officeLayered, officeLayersRise, officeWearIn, officeWearLayers, officeWornArt } from '../src/features/office/domain/officeLook.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { mergeOfficeWear, officeWearSame, OFFICE_NO_WEAR, readOfficeWearAt, readOfficeWearDoc, writeOfficeWearDoc } from '../src/features/office/domain/officeWearDoc.ts';
import type { OfficeWearDoc } from '../src/features/office/domain/officeWearDoc.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';

const base = officeDefaultArt(), heads = officeHeadGuess(base), at = officeHeadAnchor(heads.D!);
/** 몸의 자리로 적은 네모 하나가 든 넓은 그림. */
const block = (color: string, x: number, y: number, w: number, h: number) => { const out = createOfficePixels(64, 64); fillOfficeRect(out, color, x + 16, y + 16, w, h); return out; };
const HAT = block('#ff0000', 6, -4, 20, 8), SMILE = block('#00ff00', 10, 14, 12, 4), DOWN = block('#0000ff', 8, 22, 16, 4);
const doc: OfficeWearDoc = {
  at: '2026-12-24T00:00:00.000Z', blink: { face: '', on: false }, rest: { later: 3 },
  faces: [{ id: 'f1', name: '웃음', art: { D: { pixels: SMILE, ...at } }, rest: { hue: 'x' } }],
  gears: [{ id: 'g1', name: '모자', on: { D: { pixels: HAT, ...at }, L: { pixels: HAT, ...at } }, off: { D: { pixels: DOWN, ...at } }, rest: {} }],
};
const dot = (pixels: OfficePixels, x: number, y: number) => { const off = pixels.w === 64 ? 16 : 0, i = ((y + off) * pixels.w + x + off) * 4; return [...pixels.data.subarray(i, i + 4)].join(); };

test('표정 · 쓰는 것의 글: 왕복이 글자까지 같고 모르는 칸을 지킨다', () => {
  const text = writeOfficeWearDoc(doc), read = readOfficeWearDoc(text);
  assert.equal(writeOfficeWearDoc(read), text);
  assert.deepEqual(read.rest, { later: 3 });
  assert.deepEqual(read.faces[0].rest, { hue: 'x' });
  assert.equal(readOfficeWearAt(text)?.at, doc.at);
  assert.ok(officeWearSame(text, writeOfficeWearDoc({ ...doc, at: null })));
  assert.ok(!officeWearSame(text, writeOfficeWearDoc({ ...doc, gears: [] })));
  assert.equal(readOfficeWearAt('{"v":2,"faces":[],"gears":[]}'), null);
  for (const bad of ['{}', '{"v":2,"faces":[],"gears":[]}', '{"v":1,"faces":[{"id":"A"}],"gears":[]}', '{"v":1,"faces":[{"id":"a","art":{"D":["rAAAA",0,0]}}],"gears":[]}']) assert.throws(() => readOfficeWearDoc(bad));
});
test('두 PC 에서 다르게 고친 것: 늦은 쪽에 없는 것만 자리가 있는 만큼 더한다', () => {
  const other: OfficeWearDoc = { ...doc, faces: [{ ...doc.faces[0], name: '옛 이름' }, { id: 'f2', name: '눈물', art: {}, rest: {} }], gears: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, on: {}, off: {}, rest: {} })) };
  const merged = mergeOfficeWear(doc, other);
  assert.deepEqual(merged.faces.map((one) => one.name), ['웃음', '눈물']);
  assert.deepEqual(merged.gears.map((one) => one.id), ['g1', 'a', 'b', 'c']);
  assert.equal(mergeOfficeWear(doc, doc), doc);
});

test('두 PC 에서 같은 것을 다르게 그렸다: 진 쪽의 그림도 곁에 남고, 다시 합쳐도 늘지 않는다', () => {
  const picture = { pixels: DOWN, x: 16, y: 3 }, other: OfficeWearDoc = { ...doc, faces: [{ ...doc.faces[0], name: '아주 기쁜 웃음이다요', art: { D: picture } }, ...doc.faces.slice(1)] };
  const merged = mergeOfficeWear(doc, other), copy = merged.faces.at(-1)!;
  assert.equal(merged.faces.length, doc.faces.length + 1);
  assert.equal(merged.gears, doc.gears);
  assert.deepEqual([copy.name.length <= 12, copy.name.endsWith('(다른 PC)'), copy.art.D], [true, true, picture]);
  assert.deepEqual(readOfficeWearDoc(writeOfficeWearDoc(merged)).faces.map((one) => one.id), merged.faces.map((one) => one.id), '적고 읽을 수 있는 이름표다');
  assert.equal(mergeOfficeWear(merged, other), merged, '이미 남겨 둔 것이다');
  assert.equal(mergeOfficeWear(doc, { ...doc, faces: doc.faces.map((one) => ({ ...one, art: {} })) }), doc, '진 쪽이 비었으면 남길 것이 없다');
});
test('look: 지금 짓고 쓴 것을 함께 적고, 없는 사람의 글은 예전과 글자가 같다', () => {
  const plain = { at: null, outfit: 'o-a', mark: 'm' };
  assert.equal(writeOfficeActsLook(plain), '{"v":1,"at":null,"outfit":"o-a","mark":"m"}');
  assert.equal(readOfficeActsLook(writeOfficeActsLook(plain))!.wear, undefined);
  const wear = { face: 'f1', gear: ['+g1', '-g2'] };
  assert.deepEqual(readOfficeActsLook(writeOfficeActsLook({ ...plain, wear }))!.wear, wear);
  assert.ok(writeOfficeActsLook({ at: '2026-12-24T00:00:00.000Z', outfit: 'o-' + 'a'.repeat(16), mark: 'm'.repeat(64), wear: { face: 'f'.repeat(12), gear: Array.from({ length: 8 }, (_, n) => '+' + n + 'g'.repeat(11)) } }).length <= 500);
  assert.equal(readOfficeActsLook('{"v":1,"at":null,"outfit":"o-a","mark":"m","face":"<b>","gear":[]}')!.wear, undefined);
});
test('실시간 글: 왕복하고, 이상한 글은 null', () => {
  for (const now of [OFFICE_BARE, { face: 'f1', gear: [] }, { face: '', gear: ['+g1'] }, { face: 'f1', gear: ['+g1', '-g2'] }]) assert.deepEqual(readOfficeWearText(officeWearText(now)), now);
  for (const bad of ['', 'f1', 'F|', '|g1', '|+g1|', '|' + '+a|'.repeat(9), 3, null]) assert.equal(readOfficeWearText(bad), null, String(bad));
});

test('얹기: 표정 위에 모자, 벗으면 벗었을 때 그림, 빼 두면 아무것도 없다', () => {
  const worn = { doc, now: { face: 'f1', gear: ['+g1'] }, heads: {} }, still = { dir: 'D' as const, x: 0, y: 0 };
  const on = officeLayered(base.D, officeWearLayers(worn, worn.now, still, heads));
  assert.equal(on.w, 64, '모자가 몸 위로 솟는다');
  assert.equal(dot(on, 16, -2), '255,0,0,255');
  assert.equal(dot(on, 16, 15), '0,255,0,255');
  assert.equal(dot(on, 16, 30), dot(base.D, 16, 30));
  const off = officeLayered(base.D, officeWearLayers(worn, { face: '', gear: ['-g1'] }, still, heads));
  assert.equal(off.w, 32, '몸 밖에 그린 것이 없으면 32×48');
  assert.equal(dot(off, 16, 23), '0,0,255,255');
  assert.equal(officeLayered(base.D, officeWearLayers(worn, OFFICE_BARE, still, heads)), base.D, '얹을 것이 없으면 같은 객체');
  assert.equal(officeLayered(base.D, officeWearLayers(worn, worn.now, null, heads)), base.D, '감춘 칸');
  assert.equal(officeLayered(base.U, officeWearLayers(worn, worn.now, { dir: 'U', x: 0, y: 0 }, heads)), base.U, '그리지 않은 방향');
});
test('얹기: 머리가 옮겨 간 만큼, 다른 옷이면 그 옷의 머리에 맞춰 옮긴다. 판 밖은 잘린다', () => {
  const worn = { doc, now: { face: '', gear: ['+g1'] }, heads: {} };
  const moved = officeLayered(base.D, officeWearLayers(worn, worn.now, { dir: 'D', x: 5, y: -3 }, heads));
  assert.equal(dot(moved, 6 + 5, -4 - 3), '255,0,0,255');
  const lower = officeWearLayers(worn, worn.now, { dir: 'D', x: 0, y: 0 }, { ...heads, D: { ...heads.D!, y: heads.D!.y + 6 } });
  assert.equal(dot(officeLayered(base.D, lower), 16, 2), '255,0,0,255');
  assert.equal(officeLayersRise(lower), 0);
  assert.equal(officeLayersRise(officeWearLayers(worn, worn.now, { dir: 'D', x: 0, y: 0 }, heads)), 4);
  assert.equal(officeLayered(base.D, officeWearLayers(worn, worn.now, { dir: 'D', x: 40, y: -40 }, heads)).w, 32);
});
test('얼굴 그림: 쓴 것이 없으면 같은 객체, 있으면 32×48 이고 받은 그림은 고치지 않는다', () => {
  assert.equal(officeWornArt(base, null), base);
  assert.equal(officeWornArt(base, { doc, now: OFFICE_BARE, heads: {} }), base);
  const before = base.D.data.slice(), art = officeWornArt(base, { doc, now: { face: 'f1', gear: ['+g1'] }, heads: {} });
  assert.deepEqual([art.D.w, art.D.h, art.U === base.U], [32, 48, true]);
  assert.equal(dot(art.D, 16, 1), '255,0,0,255');
  assert.deepEqual(base.D.data, before);
});

test('상태: 하나만 바꾸고 차례를 지킨다', () => {
  const now = { face: '', gear: ['+a', '-b'] };
  assert.equal(officeGearSet(now, 'a', '+'), now);
  assert.deepEqual(officeGearSet(now, 'a', '-').gear, ['-a', '-b']);
  assert.deepEqual(officeGearSet(now, 'a', '').gear, ['-b']);
  assert.deepEqual(officeGearSet(now, 'c', '+').gear, ['+a', '-b', '+c']);
  assert.deepEqual([officeGearState(now, 'a'), officeGearState(now, 'b'), officeGearState(now, 'c')], ['+', '-', '']);
});
test('표정 줄 · 쓰는 것 줄: 첫 키 앞은 지금 것, * 은 지금대로, 쓰는 것은 그것 하나만', () => {
  const now = { face: 'f9', gear: ['+a', '+b'] }, slot = { face: { 2: 'f1', 4: '', 6: '*' }, gear: { 3: '-a', 5: '*' } };
  const face = (frame: number) => officeWearIn(now, slot, frame).face, gear = (frame: number) => officeWearIn(now, slot, frame).gear;
  assert.deepEqual([0, 2, 3, 4, 6].map(face), ['f9', 'f1', 'f1', '', 'f9']);
  assert.deepEqual([gear(0), gear(3), gear(5)], [['+a', '+b'], ['-a', '+b'], ['+a', '+b']]);
  assert.equal(officeWearIn(now, null, 3), now);
  assert.equal(officeWearIn(now, slot, 0), now);
});

const store = () => new OfficeAnimationStore(officeFreshSlots());
test('줄만 있는 행동도 돈다: 켜 두면 그 행동이 나오고, 키가 있는 칸에서 깨운다', () => {
  const acts = store(), turn = new OfficeActsTurn();
  acts.setRow(1, 'face', 0, 'f1');
  acts.setRow(1, 'face', 6, '');
  acts.setEnabled(1, true);
  assert.ok(acts.made(1, 'U') && !acts.drawn(1));
  turn.want(1, 10, false);
  assert.equal(turn.step(OFFICE_IDLE, 'D', acts, 10, false)?.clip, 1);
  assert.equal(acts.nextChange(1, 0), 6);
  acts.setEnabled(1, false);
  acts.setRow(1, 'face', 0, null); acts.setRow(1, 'face', 6, null);
  assert.ok(!('face' in acts.getState().slots[1]) && !acts.made(1));
  assert.ok(acts.undo(1));
  assert.ok(officeHasRow(acts.getState().slots[1]));
});
test('맞춘 머리의 자리는 키를 옮기고 복사하고 다시 그려도 따라가고, 거울 방향에는 뒤집혀 간다', () => {
  const acts = store(), wide = officeWiden(base.D), head = (frame: number, dir: 'D' | 'L' | 'R' = 'D') => acts.getState().slots[1].tracks[dir][frame]?.head;
  acts.setPixels(1, 'D', 2, wide, base);
  acts.setHead(1, 'D', 2, { x: 3, y: -1 }, base);
  acts.setHead(1, 'D', 2, { x: 4, y: -1 }, base, true);
  assert.deepEqual(head(2), { x: 4, y: -1 });
  const keys = acts.copyKeys(1, 'D', 2, 2, base)!;
  acts.pasteKeys(1, 'D', 8, keys, base);
  assert.deepEqual(head(8), { x: 4, y: -1 });
  acts.moveKeys(1, 'D', [2], 1, base);
  assert.deepEqual([head(3), head(2)], [{ x: 4, y: -1 }, undefined]);
  acts.setPixels(1, 'D', 5, wide, base);
  assert.deepEqual(head(5), { x: 4, y: -1 }, '보이던 그림에서 이어 받는다');
  acts.setPixels(1, 'L', 0, officeWiden(base.L), base);
  acts.setHead(1, 'L', 0, { x: 4, y: 2 }, base);
  acts.setSides(1, 'L', 0, officeWiden(base.L), base);
  assert.deepEqual(head(0, 'R'), { x: -4, y: 2 });
});
test('끄는 동안의 자리 맞추기는 되돌리기 한 번이다', () => {
  const acts = store();
  acts.setPixels(1, 'D', 0, officeWiden(base.D), base);
  acts.setHead(1, 'D', 0, { x: 1, y: 0 }, base);
  for (const x of [2, 3, 4]) acts.setHead(1, 'D', 0, { x, y: 0 }, base, true);
  acts.undo(1);
  assert.equal(acts.getState().slots[1].tracks.D[0]!.head, undefined);
});

test('액팅 문서: 새 줄과 자리와 머리 상자가 왕복하고, 쓰지 않으면 글자가 예전과 같다', async () => {
  const acts = store();
  acts.setPixels(1, 'D', 0, officeWiden(base.L), base);
  const before = writeOfficeActsDoc(officeActsDoc(base, acts.getState().slots, [], '옷'));
  assert.ok(!/"(face|gear|place|heads)"/.test(before));
  acts.setHead(1, 'D', 0, { x: 2, y: 1 }, base);
  acts.setRow(1, 'face', 1, 'f1');
  acts.setRow(OFFICE_CLIP.SIT_START, 'gear', 2, '-g1');
  acts.setRow(OFFICE_CLIP.WEAR, 'face', 0, '');
  const text = writeOfficeActsDoc({ ...officeActsDoc(base, acts.getState().slots, [], '옷'), heads: { D: { x: 4, y: 3, w: 20, h: 18 } } });
  const read = await readOfficeActsDoc(text);
  assert.equal(writeOfficeActsDoc(read), text);
  assert.deepEqual(read.heads, { D: { x: 4, y: 3, w: 20, h: 18 } });
  assert.deepEqual(read.slots[1].tracks.D[0]!.head, { x: 2, y: 1 });
  assert.deepEqual([read.slots[1].face, read.slots[OFFICE_CLIP.SIT_START].gear, read.slots[OFFICE_CLIP.WEAR].face], [{ 1: 'f1' }, { 2: '-g1' }, { 0: '' }]);
  assert.equal(readOfficeActsHead(text)!.heads, true);
  assert.equal(readOfficeActsHead(before)!.heads, false);
  assert.ok(!officeActsSameDrawing(before, text));
});
test('다른 옷의 첫 벌에는 줄을 가져가지 않고, 색을 맞춰도 자리와 줄이 남는다', () => {
  const acts = store();
  acts.setRow(1, 'face', 0, 'f1');
  assert.deepEqual(officeHandDrawn(acts.getState().slots), [1]);
  assert.ok(!officeHasRow(officeRestyled(acts.getState().slots, base, true)[1]));
  assert.ok(officeHasRow(officeRestyled(acts.getState().slots, base)[1]));
  acts.setPixels(1, 'D', 0, HAT, base);
  acts.setHead(1, 'D', 0, null, base);
  const [slot] = recolorOfficeSlots([acts.getState().slots[1]], new Map([['#ff0000', '#123456']]));
  assert.ok(slot.tracks.D[0]!.head === null && slot.face);
});
