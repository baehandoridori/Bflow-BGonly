/**
 * 책상 소품의 또렷한 그림(v1.161.0): 적고 풀기 · 색 줄이기 · 그림 넣기 · 맞추기 · 옛 버전의 읽기 · 서버 글.
 * 규칙은 domain/officeArtStore.ts · domain/officeDeskPicture.ts · domain/officeSceneSync.ts(holdDesk) ·
 * DEVLOG/migrations/2026-12-15-office-desk-fine.sql 에 있다. 서버 글을 실제로 돌리는 것은 tests/officeTogetherDatabase.test.ts 다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { officeBytesToBase64, officeDeskFinePack, officeDeskFineSize, officeDeskFineSmall, officeDeskFineUnpack, parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import { OFFICE_MY_DESK_MAX_ITEMS } from '../src/shared/officeLayout.ts';
import { officeMark, readOfficePersonDesk, readOfficeSync } from '../src/shared/officeTogether.ts';
import { OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryFromSaved, officeArtLibraryToSaved, officeDeskArtPixels } from '../src/features/office/domain/officeArtStore.ts';
import type { OfficeArtChange } from '../src/features/office/domain/officeArtStore.ts';
import { officeDeskDenser, officeDeskFewColors, officeDeskPicture, officeDeskPicturesSay } from '../src/features/office/domain/officeDeskPicture.ts';
import { officePersonDeskSame } from '../src/features/office/domain/officeDeskTop.ts';
import { readOfficeDesk } from '../src/features/office/domain/officeSceneSync.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { parseOfficeDeskArts as parseReleasedDeskArts } from './fixtures/office/released/officeArt.v1157.ts';
import { readOfficeSync as readReleasedSync } from './fixtures/office/released/officeTogether.v1160.ts';
import { Pc, World, decoratedOffice } from './helpers/officeTogetherWorld.ts';
import type { App } from './helpers/officeTogetherWorld.ts';

const at = (px: OfficePixels, x: number, y: number) => Array.from(px.data.slice((y * px.w + x) * 4, (y * px.w + x) * 4 + 4));
const colours = (px: OfficePixels) => { const seen = new Set<number>(); for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3]) seen.add((px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2]); return seen; };
/** 점마다 칠하는 그림. */
function paint(w: number, h: number, dot: (x: number, y: number) => readonly number[]): OfficePixels {
  const px = createOfficePixels(w, h);
  for (let i = 0; i < w * h; i++) px.data.set(dot(i % w, Math.floor(i / w)), i * 4);
  return px;
}
/** 칠한 점들을 둘러싼 네모 [왼쪽, 위, 오른쪽, 아래]. */
function ink(px: OfficePixels): number[] {
  let box = [px.w, px.h, -1, -1];
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) if (px.data[(y * px.w + x) * 4 + 3]) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  return box;
}
const through = (saved: unknown) => officeArtLibraryToSaved(officeArtLibraryFromSaved(parseOfficeSavedArt(JSON.parse(JSON.stringify(saved)))!));
/** 색이 4,096가지인 그림(점마다 다른 색). */
const many = () => paint(64, 64, (x, y) => [x * 4, y * 4, (x * y) % 256, 255]);

// ─── 적고 풀기 ───

test('새로 그리는 소품은 64점이고, 적고 풀어 다시 적은 글이 글자 하나 다르지 않다', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), piece = store.createDeskArt()!;
  assert.deepEqual([piece.pixels.w, piece.pixels.h], [64, 64]);
  fillOfficeRect(piece.pixels, '#ff8800', 20, 30, 24, 34); fillOfficeRect(piece.pixels, '#203040', 30, 40, 3, 3);
  store.touchDeskArt(piece.id, true);
  const saved = officeArtLibraryToSaved(store.library()), [art] = saved.deskArts!;
  assert.deepEqual([officeDeskFineSize(art.fine), art.data.length], [64, 1368]);
  assert.equal(art.data, officeBytesToBase64(officeDeskFineSmall(piece.pixels)), '옛 버전이 그릴 16점 그림이 함께 간다');
  assert.deepEqual(through(saved), saved);
  assert.deepEqual(officeArtLibraryFromSaved(saved).deskArts![0].pixels, piece.pixels);
  // 한 점만 달라도 새로 적는다(앞에 적은 것을 붙들고 있지 않는다).
  fillOfficeRect(piece.pixels, '#00ff00', 0, 0, 1, 1);
  assert.notEqual(officeArtLibraryToSaved(store.library()).deskArts![0].fine, art.fine);
});

test('16점 소품이 든 예전 파일은 읽고 다시 쓴 글이 글자 하나 다르지 않다 — 반투명한 점까지', () => {
  const data = officeBytesToBase64(Uint8ClampedArray.from({ length: 1024 }, (_, i) => (i * 37) % 256));
  const text = JSON.stringify({ version: 1, avatar: null, arts: [], colors: ['#7a70d8'], gas: '#9bbf4a', deskArts: [{ id: 'drawn-1', data }, { id: 'drawn-7', data }] });
  assert.equal(JSON.stringify(through(JSON.parse(text))), text);
});

test('색이 255가지를 넘어도 저장은 실패하지 않는다: 적는 것만 가까운 색으로 줄이고 그림판은 그대로다', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), piece = store.createDeskArt(many())!, before = piece.pixels.data.slice();
  const saved = officeArtLibraryToSaved(store.library());
  assert.equal(officeDeskFineSize(saved.deskArts![0].fine), 64);
  assert.deepEqual(piece.pixels.data, before);
  assert.deepEqual(through(saved), saved, '다시 적은 글도 같다');
});

test('받기: 크기가 달라진 그림은 새 그림판이 되고, 바꾼 것만 알린다 · 바꾸기는 이름을 그대로 둔다', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), small = store.createDeskArt(createOfficePixels(16, 16))!, told: OfficeArtChange[] = [];
  fillOfficeRect(small.pixels, '#ff0000', 0, 0, 8, 16);
  const other = new OfficeArtStore({ initial: officeArtLibraryFromSaved(officeArtLibraryToSaved(store.library())) });
  assert.equal(other.replaceDeskArt('drawn-1', officeDeskDenser(other.deskArt('drawn-1')!.pixels)), true);
  assert.equal(other.replaceDeskArt('drawn-9', small.pixels), false);
  assert.deepEqual([other.getState().deskArts.length, at(other.deskArt('drawn-1')!.pixels, 31, 63), at(other.deskArt('drawn-1')!.pixels, 32, 63)], [1, [255, 0, 0, 255], [0, 0, 0, 0]]);
  store.watch((change) => told.push(change));
  const { deskArts } = officeArtLibraryToSaved(other.library());
  store.receive({ deskArts });
  assert.deepEqual([told, store.deskArt('drawn-1')!.pixels.w], [[{ type: 'deskArt', id: 'drawn-1' }], 64]);
  const held = store.deskArt('drawn-1')!.pixels;
  store.receive({ deskArts });
  assert.deepEqual([told.length, store.deskArt('drawn-1')!.pixels === held], [1, true], '같은 것을 또 받으면 아무 일도 없다');
});

// ─── 그림 넣기 ───

test('색 줄이기: 255가지까지 · 같은 그림은 같은 결과 · 이미 그 안이면 그대로 · 투명은 투명', () => {
  const px = many();
  px.data.fill(0, 0, 64 * 4);
  const few = officeDeskFewColors(px);
  assert.ok(colours(few).size <= 255 && colours(few).size > 200, String(colours(few).size));
  assert.deepEqual(few, officeDeskFewColors({ ...px, data: px.data.slice() }));
  assert.deepEqual(at(few, 5, 0), [0, 0, 0, 0]);
  assert.ok(officeDeskFinePack(few));
  let far = 0;
  for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3]) far = Math.max(far, Math.abs(px.data[i] - few.data[i]), Math.abs(px.data[i + 1] - few.data[i + 1]));
  assert.ok(far < 64, `가장 많이 달라진 색 ${far}`);
  const plain = paint(64, 64, (x) => [x * 4, 0, 0, 255]);
  assert.deepEqual(officeDeskFewColors(plain), plain);
  // 256가지면 하나만 묶인다.
  assert.equal(colours(officeDeskFewColors(paint(16, 16, (x, y) => [x * 16, y * 16, 0, 255]))).size, 255);
});

test('넣은 그림: 투명한 여백을 잘라 내고 비율대로 꽉 차게, 아래쪽 가운데에 둔다 — 세로로 긴 것 · 넓은 것 · 아주 작은 것', () => {
  const box = (w: number, h: number, x0: number, y0: number, bw: number, bh: number) => officeDeskPicture(paint(w, h, (x, y) => (x >= x0 && x < x0 + bw && y >= y0 && y < y0 + bh ? [10, 200, 30, 255] : [255, 255, 255, 0])))!;
  const tall = box(300, 400, 50, 20, 50, 200);
  assert.deepEqual([tall.w, tall.h, ink(tall)], [128, 128, [48, 0, 79, 127]]);
  assert.deepEqual(at(tall, 48, 60), [10, 200, 30, 255], '투명한 점의 흰색이 가장자리에 번지지 않는다');
  assert.deepEqual(ink(box(300, 100, 0, 0, 256, 64)), [0, 96, 127, 127], '넓은 것은 바닥에 앉는다');
  const tiny = officeDeskPicture(paint(2, 2, (x, y) => (x === y ? [255, 0, 0, 255] : [0, 0, 255, 255])))!;
  assert.deepEqual([at(tiny, 63, 63), at(tiny, 64, 63), [...colours(tiny)].length], [[255, 0, 0, 255], [0, 0, 255, 255], 2], '작은 것은 점이 또렷하게 커진다');
  assert.equal(officeDeskPicture(paint(8, 8, () => [9, 9, 9, 0])), null, '보이는 것이 없다');
  assert.equal(officeDeskPicture({ w: 0, h: 0, data: [] }), null);
});

test('넣은 그림: 사진은 매끄럽게 줄고 255색 안이며 늘 같은 결과다 · 가는 선만 있는 그림도 사라지지 않는다', () => {
  const photo = paint(700, 500, (x, y) => [x % 256, y % 256, (x + y) % 256, 255]), made = officeDeskPicture(photo)!;
  assert.deepEqual(made, officeDeskPicture(photo));
  assert.ok(colours(made).size <= 255);
  assert.ok(officeDeskFinePack(made));
  // 흑백 바둑판을 줄이면 점을 골라 뽑지 않고 섞인다.
  const grey = officeDeskPicture(paint(512, 512, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255])))!;
  assert.deepEqual(at(grey, 64, 64), [128, 128, 128, 255]);
  const lines = officeDeskPicture(paint(1024, 1024, (x, y) => (x % 128 < 3 || y === 0 || y === 1023 ? [20, 20, 20, 255] : [0, 0, 0, 0])))!;
  assert.ok([0, 16, 32, 64].every((x) => at(lines, x, 64)[3] === 255) && at(lines, 8, 64)[3] === 0);
});

test('64점 판의 붓: 4와 8도 쥘 수 있고, 되돌리기는 한 획씩 쉰 번까지다', () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() }), { id, pixels } = store.createDeskArt()!, editor = new OfficePixelEditor({ onChange: () => {} });
  editor.open(store.deskArtDoc(id)!);
  editor.setSize(8);
  editor.pointerDown(20, 20); editor.pointerUp();
  assert.deepEqual([editor.getState().size, ink(pixels)], [8, [17, 17, 24, 24]]);
  editor.setSize(5 as never);
  assert.equal(editor.getState().size, 8);
  editor.setSize(1);
  for (let n = 0; n < 60; n++) { editor.pointerDown(n, 0); editor.pointerUp(); }
  let undone = 0;
  while (editor.getState().canUndo) { editor.undo(); undone++; }
  assert.equal(undone, 50);
});

// ─── 같이 보는 사람 · 옛 버전 ───

const photoDesk = () => {
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  store.createDeskArt(officeDeskPicture(many())!); store.createDeskArt(many());
  return { items: [{ kind: 'drawn-1', x: 0, z: 4 }], arts: officeArtLibraryToSaved(store.library()).deskArts! };
};
const answer = (desk: unknown) => ({
  access: { allowed: true, owner: false, live: true, version: 1, savedAt: null, people: ['a'], room: 'f'.repeat(32) }, scene: { version: 1, format: 1, savedAt: '2026-12-15T01:00:00.000Z', mine: false },
  arts: { now: {}, changed: [] }, people: { now: { a: [1, 0] }, desks: { a: desk }, avatars: {} }, chat: null, titles: {},
});

test('v1.160.0 은 또렷한 그림이 든 답을 그대로 읽고 16점 그림을 얻는다 · 이 버전은 또렷한 그림까지 읽는다', () => {
  const desk = photoDesk(), old = readReleasedSync(answer(desk)), now = readOfficeSync(answer(desk));
  // 책상의 낱낱은 그 버전의 소품 읽기가 본다: 아는 칸만 남고, 한 장도 버려지지 않는다.
  assert.deepEqual(parseReleasedDeskArts((old!.people.desks.a as { arts: unknown }).arts), desk.arts.map(({ id, data }) => ({ id, data })));
  assert.deepEqual([now!.people.desks.a, readOfficePersonDesk(desk)], [desk, desk]);
  assert.deepEqual(desk.arts.map((art) => officeDeskArtPixels(art)!.w), [128, 64]);
  assert.equal(officePersonDeskSame(desk, structuredClone(desk)), true);
  assert.equal(officePersonDeskSame(desk, { ...desk, arts: desk.arts.map(({ id, data }) => ({ id, data })) }), false, '또렷한 그림만 달라도 다른 책상이다');
});

const OWNER = 'owner-1', GUEST = 'guest-1';
async function office() {
  const world = new World(OWNER), home = new Pc(world);
  home.disk.layout = JSON.stringify(decoratedOffice('one'));
  const owner = await home.open();
  owner.sync.upload();
  await world.settle();
  world.fake.viewers.add(GUEST);
  const pc = new Pc(world, GUEST), app = await pc.open();
  await world.settle();
  return { world, home, owner, pc, app };
}
const stroke = async (app: App, id: string, x: number) => { fillOfficeRect(app.art.deskArt(id)!.pixels, '#ff0000', x, 60, 2, 4); app.art.touchDeskArt(id, true); await app.pc.world.settle(); };
const fineOf = (world: World, who: string) => (world.fake.people.get(who)?.desk as { arts?: { fine?: string }[] } | undefined)?.arts?.[0].fine;

test('그리는 동안에는 이 PC 에만 저장하고, 마치면 한 번 보낸다 — 같이 보는 사람과 내 다른 PC 에 또렷한 그림이 간다', async () => {
  for (const mine of ['guest', 'owner'] as const) {
    const { world, home, owner, pc, app } = await office(), me = mine === 'guest' ? app : owner, box = mine === 'guest' ? pc : home, id = mine === 'guest' ? GUEST : OWNER;
    const piece = me.art.createDeskArt()!, sent = box.count('me_save');
    me.sync.holdDesk(true);
    for (let n = 0; n < 12; n++) { await stroke(me, piece.id, n * 4); await world.pass(5_000); }
    assert.equal(box.count('me_save'), sent, `${mine}: 일 분을 그려도 나가지 않는다`);
    assert.ok(JSON.parse(box.disk.art!).deskArts[0].fine, '이 PC 에는 저장되어 있다');
    if (mine === 'guest') assert.ok(pc.syncFile().desk.unsent?.arts?.[0].fine, '못 보낸 것으로 적혀 있다');
    me.desk.add(piece.id, 1);
    me.sync.holdDesk(false);
    await world.settle();
    assert.deepEqual([box.count('me_save'), fineOf(world, id)], [sent + 1, officeDeskFinePack(piece.pixels)]);
    // 맴돌지 않는다: 시간이 지나도, 다시 읽어도 또 보내지 않는다.
    await world.pass(10 * 60_000);
    me.sync.signal();
    await world.pass(60_000);
    assert.equal(box.count('me_save'), sent + 1);
    // 같이 보는 사람
    const seen = mine === 'guest' ? owner : app;
    seen.sync.signal();
    await world.pass(60_000);
    assert.deepEqual(officeDeskArtPixels(seen.sync.getState().people.get(id)!.desk!.arts![0]), piece.pixels);
    // 내 다른 PC
    const second = new Pc(world, id), there = await second.open();
    await world.pass(60_000);
    assert.deepEqual([there.art.deskArt(piece.id)?.pixels, second.count('me_save')], [piece.pixels, 0]);
  }
});

test('그리는 중에 떠나거나 창이 가려져도 잃지 않는다 · 인터넷이 없던 날 그린 것은 돌아온 뒤 또렷하게 간다', async () => {
  const { world, pc, app } = await office(), piece = app.art.createDeskArt()!;
  app.sync.holdDesk(true);
  await stroke(app, piece.id, 0);
  void app.sync.flush();
  await world.settle();
  assert.equal(pc.count('me_save'), 1, '가려질 때');
  await stroke(app, piece.id, 8);
  await world.pass(60_000);
  assert.equal(pc.count('me_save'), 1, '다시 모은다');
  app.close();
  await world.settle();
  assert.deepEqual([pc.count('me_save'), fineOf(world, GUEST)], [2, officeDeskFinePack(piece.pixels)], '떠날 때');

  pc.offline = true;
  const again = await pc.open({ copy: app.sync.copy() });
  await world.settle();
  again.sync.holdDesk(true);
  await stroke(again, piece.id, 16);
  again.sync.holdDesk(false);
  await world.settle();
  again.close();
  pc.kill();
  pc.offline = false;
  const back = await pc.open();
  await world.pass(60_000);
  assert.deepEqual(back.art.deskArt(piece.id)?.pixels, again.art.deskArt(piece.id)!.pixels);
  assert.equal(fineOf(world, GUEST), officeDeskFinePack(again.art.deskArt(piece.id)!.pixels));
});

test('한도가 예전 그대로인 서버가 큰 책상을 거절하면: 이 PC 에는 남고, 까닭을 알리고, 되풀이해 보내지 않는다', async () => {
  const { world, pc, app } = await office();
  app.art.createDeskArt(officeDeskPicture(many())!);
  await world.pass(5 * 60_000);
  assert.deepEqual([pc.count('me_save'), world.fake.people.get(GUEST)?.desk ?? null], [1, null]);
  assert.match(app.state().note, /책상/);
  assert.equal(JSON.parse(pc.disk.art!).deskArts.length, 1);
});

// ─── 같은 사람이 v1.160.0 과 섞어 쓸 때(그 버전은 또렷한 그림을 읽지도 적지도 않는다) ───

type SavedDesk = { items: { kind: string; x: number; z: number }[]; arts?: { id: string; data: string; fine?: string }[]; unsent?: never };
const plain = <T extends { arts?: { id: string; data: string }[] }>(desk: T): T => ({ ...desk, ...(desk.arts ? { arts: desk.arts.map(({ id, data }) => ({ id, data })) } : {}) });
const deskAt = (world: World, who: string) => world.fake.people.get(who)!.desk as SavedDesk;
const wide = (app: App) => app.art.getState().deskArts.map((piece) => piece.pixels.w);
/** 64점 소품 하나를 책상에 올린 주인(또는 손님). */
async function drawnOn(who: string) {
  const { world, home, owner, pc, app } = await office(), me = who === OWNER ? owner : app, box = who === OWNER ? home : pc;
  const piece = me.art.createDeskArt()!;
  await stroke(me, piece.id, 20);
  me.desk.add(piece.id, 1);
  await world.pass(60_000);
  assert.ok(fineOf(world, who));
  return { world, me, box, piece, fine: fineOf(world, who)! };
}
/** 이 PC 의 파일을 v1.160.0 이 다시 쓴 모양으로. synced 면 맞춤 표도 그 버전이 서버와 맞춘 대로(그 버전이 읽은 책상의 표식). */
function olderApp(box: Pc, desk: SavedDesk, synced: boolean, unsent?: SavedDesk) {
  const art = JSON.parse(box.disk.art!);
  box.disk.art = JSON.stringify({ ...art, deskArts: plain({ arts: art.deskArts }).arts });
  if (synced) box.disk.sync = JSON.stringify({ ...box.syncFile(), desk: { version: box.syncFile().desk.version, mark: officeMark(readOfficeDesk(plain(desk))), ...(unsent ? { unsent: plain(unsent) } : {}) } });
}

test('v1.160.0 으로 한 번 연 PC 를 올리면 또렷한 그림을 다시 받고, 소품을 올려도 서버의 그림이 그대로다', async () => {
  for (const synced of [true, false]) {
    const { world, me, box, fine } = await drawnOn(OWNER);
    me.close();
    await world.settle();
    olderApp(box, deskAt(world, OWNER), synced);
    box.kill();
    const sent = box.count('me_save'), back = await box.open();
    await world.pass(60_000);
    assert.deepEqual([wide(back), box.count('me_save'), fineOf(world, OWNER)], [[64], sent, fine], synced ? '그 버전이 맞춘 PC' : '그림 파일만 다시 쓴 PC');
    assert.equal(JSON.parse(box.disk.art!).deskArts[0].fine, fine, '파일에도 돌아왔다');
    back.desk.add('mug', 1);
    await world.pass(60_000);
    assert.deepEqual([deskAt(world, OWNER).items.at(-1)!.kind, fineOf(world, OWNER)], ['mug', fine]);
    // 본문을 다시 받는 것은 한 번뿐이다.
    back.sync.signal();
    await world.pass(60_000);
    assert.equal((box.sent('sync').at(-1)![0] as { people: Record<string, number[]> }).people[OWNER][0], world.fake.people.get(OWNER)!.deskVersion);
  }
});

test('v1.160.0 이 남긴 손님의 못 보낸 책상도 또렷한 그림을 되찾아 간다', async () => {
  const { world, me, box, fine } = await drawnOn(GUEST), desk = deskAt(world, GUEST);
  me.close();
  await world.settle();
  olderApp(box, desk, true, { ...desk, items: [...desk.items, { kind: 'mug', x: 8, z: 3 }] });
  box.kill();
  const back = await box.open();
  await world.pass(60_000);
  assert.deepEqual([wide(back), deskAt(world, GUEST).items.map((item) => item.kind), fineOf(world, GUEST)], [[64], ['drawn-1', 'mug'], fine]);
  assert.equal(box.syncFile().desk.unsent, undefined);
});

test('다른 PC 의 v1.160.0 이 책상을 고쳐도 또렷한 그림은 남고 옮긴 것은 따라간다 — 그 버전에서 다시 그린 그림은 그것이 이긴다', async () => {
  for (const who of [OWNER, GUEST]) {
    const { world, me, box, fine } = await drawnOn(who), sent = box.count('me_save');
    const older = (change: (desk: SavedDesk) => SavedDesk) => world.fake.call(who, 'me_save', 'desk', change(plain(deskAt(world, who))));
    older((desk) => ({ ...desk, items: [...desk.items, { kind: 'mug', x: 8, z: 3 }] }));
    assert.equal(fineOf(world, who), undefined);
    me.sync.signal();
    await world.pass(60_000);
    const again = () => [wide(me), me.desk.getState().items.at(-1)!.kind, deskAt(world, who).items.at(-1)!.kind, fineOf(world, who), box.count('me_save') - sent];
    assert.deepEqual(again(), [[64], 'mug', 'mug', fine, 1], who);
    me.sync.signal();
    await world.pass(10 * 60_000);
    assert.deepEqual(again(), [[64], 'mug', 'mug', fine, 1], `${who}: 되풀이해 보내지 않는다`);
    // 되돌려 보내던 것이 끊긴 사이에 그 버전에서 또 옮겼다: 나중에 옮긴 것을 덮지 않는다.
    older((desk) => ({ ...desk, items: desk.items.slice(0, 1) }));
    box.next('me_save', 'drop');
    me.sync.signal();
    await world.pass(60_000);
    older((desk) => ({ ...desk, items: [...desk.items, { kind: 'pot', x: 8, z: 3 }] }));
    me.sync.signal();
    await world.pass(60_000);
    assert.deepEqual(again().slice(0, 4), [[64], 'pot', 'pot', fine], who);
    // 그 버전에서 그림을 고쳤다(16점이 달라졌다).
    const data = officeBytesToBase64(new Uint8ClampedArray(1024).fill(200));
    older((desk) => ({ ...desk, arts: [{ id: 'drawn-1', data }] }));
    me.sync.signal();
    await world.pass(60_000);
    assert.deepEqual([wide(me), deskAt(world, who).arts], [[16], [{ id: 'drawn-1', data }]], who);
  }
});

test("'내 책상' 창이 열려 있는 동안 옮긴 것은 2분에 한 번만 보내고, 닫으면 바로 보낸다", async () => {
  const { world, me, box, piece } = await drawnOn(OWNER), sent = box.count('me_save');
  const shove = async (times: number) => { for (let n = 0; n < times; n++) { me.desk.nudge(me.desk.getState().items.length - 1, n % 14 < 7 ? 1 : -1, 0, 1); await world.pass(3_000); } };
  me.sync.deskOpen(true);
  await shove(99); // 5분
  assert.equal(box.count('me_save') - sent, 2);
  assert.ok(JSON.parse(box.disk.layout!).myDesk.items.some((item: { kind: string }) => item.kind === piece.id), '이 PC 에는 바로 저장된다');
  me.sync.deskOpen(false);
  void me.sync.flush();
  await world.settle();
  assert.equal(box.count('me_save') - sent, 3, '닫으면 남은 것을 보낸다');
  await shove(1);
  await world.pass(1_500);
  assert.equal(box.count('me_save') - sent, 4, '닫혀 있으면 예전처럼 4초 뒤다');
  assert.match(read('src/features/office/OfficeView.tsx'), /useEffect\(\(\) => \{ void sync\?\.flush\(\); \}, \[shown, deskOpen, charOpen, sync\]\);\n[^\n]*\n  useEffect\(\(\) => \{ sync\?\.deskOpen\(deskOpen\); \}, \[deskOpen, sync\]\);/);
});

test('그림 여러 장 가운데 넣을 수 없는 것은 건너뛰고 몇 장이 왜 빠졌는지 말한다 · 저장할 수 없는 날에는 더 촘촘하게를 내놓지 않는다', () => {
  const why = '읽을 수 없는 그림 파일이에요. 다른 그림을 넣어 주세요.', said = '넣은 그림 4 — 책상에 올렸어요.', bad = (...names: string[]) => names.map((name) => ({ name, why }));
  assert.equal(officeDeskPicturesSay(said, [], 3), said);
  assert.equal(officeDeskPicturesSay('', bad('a.png'), 1), why);
  assert.equal(officeDeskPicturesSay(said, bad('b.png'), 4), `${said} 4장 가운데 1장은 넣지 못했어요: b.png — ${why}`);
  assert.equal(officeDeskPicturesSay('', bad('a.png', 'b.txt', 'c.png', 'd.png', 'e.png'), 5), '5장 가운데 5장은 넣지 못했어요: a.png, b.txt, c.png 외 2장');
  const panel = read('src/features/office/ui/OfficeMyDeskPanel.tsx');
  assert.match(panel, /if \(typeof made === 'string'\) \{ bad\.push\(\{ name: file\.name, why: made \}\); continue; \}/);
  assert.match(panel, /\{art\.writable && piece\.pixels\.w === OFFICE_DESK_ART_SIZE && \(\n\s*<div className="office-mydesk-denser">/);
});

// ─── 서버 글 ───

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const before = read('DEVLOG/migrations/2026-12-14-office-together.sql'), migration = read('DEVLOG/migrations/2026-12-15-office-desk-fine.sql');
const smoke = read('DEVLOG/verification/2026-12-15-office-desk-fine-smoke.sql'), rollback = read('DEVLOG/verification/2026-12-15-office-desk-fine-rollback.sql');
const saveOf = (sql: string) => /CREATE OR REPLACE FUNCTION public\.office_session_me_save\([\s\S]*?\nEND \$\$;\n/.exec(sql)![0];

test('서버 글: 책상 검사 말고는 앞 글의 것과 글자 하나 다르지 않고, 되돌리는 글은 앞 글 그대로다', () => {
  assert.equal(saveOf(rollback), saveOf(before));
  const back = saveOf(migration)
    .replace(/    -- 또렷한 그림\(fine\)은 [^\n]*\n/, '').replace('> 320000', '> 24000')
    .replace(/\n\s+OR \(x \? 'fine' AND [^\n]*\$'\)\)\)\) THEN/, ')) THEN')
    .replace(/    -- 또렷한 그림을 뺀 [\s\S]*?END IF;\n/, '');
  assert.equal(back, saveOf(before));
  for (const text of [migration, smoke, rollback]) {
    assert.match(text, /SET LOCAL lock_timeout = '\ds';\nSET LOCAL statement_timeout = '45s';/);
    assert.doesNotMatch(text, /^\s*BEGIN;|^\s*COMMIT;|40001|40P01/m);
  }
  assert.deepEqual([...migration.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((hit) => hit[1]), ['office_session_me_save'], '이 함수 하나만 다시 만든다');
  assert.doesNotMatch(migration, /CREATE TABLE|ALTER TABLE|CREATE TRIGGER|CREATE POLICY|ADD TABLE/);
  for (const text of [migration, rollback]) assert.match(text, /NOTIFY pgrst, 'reload schema';\n$/);
  assert.match(smoke, /RAISE EXCEPTION 'OFFICE DESK FINE SMOKE OK/);
});

test('가장 큰 책상도 한도 안이다: 넣은 그림 열두 장과 소품 열 개', () => {
  const art = officeDeskPicture(many())!, store = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  while (store.createDeskArt({ ...art, data: art.data.slice() })) { /* 꽉 채운다 */ }
  const { deskArts } = officeArtLibraryToSaved(store.library());
  const desk = { items: Array.from({ length: OFFICE_MY_DESK_MAX_ITEMS }, () => ({ kind: 'drawn-9999', x: -64, z: -64 })), look: { screens: 3 }, arts: deskArts };
  assert.equal(deskArts!.length, 12);
  const size = new TextEncoder().encode(JSON.stringify(desk)).length;
  assert.ok(size > 280_000 && size < 300_000, String(size));
  assert.deepEqual(officeDeskFineUnpack(deskArts![0].fine)!.w, 128);
});
