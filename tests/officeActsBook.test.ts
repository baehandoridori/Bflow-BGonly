/**
 * 옷마다 한 벌인 액팅의 보관(domain/officeActsBook.ts): 옮겨 오기 · 갈아입기 · 새 이름으로 넣기 · 실패와 계정 바뀜.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CLIP } from '../src/features/office/domain/officeActs.ts';
import { OFFICE_ACTS_READ_ERROR, OFFICE_ACTS_WRITE_ERROR, OFFICE_FIRST_OUTFIT, OfficeActsBook } from '../src/features/office/domain/officeActsBook.ts';
import type { OfficeActsFiles } from '../src/features/office/domain/officeActsBook.ts';
import { officeArtCopy, officeArtMark, readOfficeActsDoc, readOfficeActsHead } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficeAnimationStore, encodeOfficeAnimation } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeArtFromPalette, officePalette } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeArt } from '../src/features/office/domain/officeSprite.ts';
import { officeNarrow, officeWiden } from '../src/features/office/domain/officeWide.ts';
import { readOfficeActsLook } from '../src/shared/officeActs.ts';

const art = (shirt: string) => officeArtFromPalette(officePalette('#2f2a35', shirt, '#3a3d52', '#f1c9a5'));
const red = art('#d63031'), green = art('#00b894'), blue = art('#0984e3');
const breath = () => new Promise((done) => setTimeout(done, 5));

function setup(files: Record<string, string> = {}, avatar: OfficeArt = red) {
  const store = new OfficeAnimationStore();
  let n = 0, clock = Date.parse('2026-12-23T00:00:00.000Z');
  const disk = files, held = { now: officeArtCopy(avatar), broken: false, locked: false, writes: 0 };
  const book = new OfficeActsBook(store, { id: () => `o-n${++n}`, now: () => new Date(clock += 1000).toISOString(), later: (work) => { work(); return null; }, cancel: () => undefined });
  const io: OfficeActsFiles = {
    all: async () => { if (held.locked) throw new Error('잠김'); return { ...disk }; },
    put: async (piece, text) => { await breath(); if (held.broken) throw new Error('가득 참'); held.writes++; if (text === null) delete disk[piece]; else disk[piece] = text; },
  };
  /** 사무실의 '입기'와 같은 차례: 벌을 먼저 바꾸고 그림을 바꾼다. */
  const wear = async (next: OfficeArt, name = '') => { book.wear(next, held.now, name); held.now = officeArtCopy(next); book.seen(); await idle(); };
  const idle = async () => { while (!book.getState().ready) await breath(); await book.settled(); };
  const open = async (account = 'me', old: { raw: string; at: string | null } | null = null) => { await book.open(account, io, () => held.now, old); await idle(); };
  /** 이 옷의 색으로 팔을 든 그림. */
  const draw = (index: number, from = held.now) => {
    const px = officeWiden(from.D), out = createOfficePixels(64, 64);
    out.data.set(px.data);
    fillOfficeRect(out, '#f1c9a5', 46, 6, 6, 20);
    store.setPixels(index, 'D', 0, out);
    store.setEnabled(index, true);
  };
  const drawn = () => book.getState().outfits.find((one) => one.id === book.getState().outfit)?.drawn ?? [];
  const look = () => readOfficeActsLook(disk.look);
  return { store, book, disk, held, io, wear, idle, open, draw, drawn, look };
}

test('옮겨 오기: 새 파일이 없을 때 한 번만, 지금 옷의 벌로', async () => {
  const old = new OfficeAnimationStore();
  old.setEnabled(0, true); old.setPixels(1, 'D', 2, green.D); old.setEnabled(1, true);
  const raw = encodeOfficeAnimation(old.getState().slots), s = setup();
  await s.open('me', { raw, at: '2026-12-20T00:00:00.000Z' });
  assert.deepEqual(Object.keys(s.disk).sort(), ['look', OFFICE_FIRST_OUTFIT]);
  assert.equal(encodeOfficeAnimation(s.store.getState().slots), raw);
  assert.deepEqual(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.marks, [officeArtMark(red)]);
  assert.equal(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.at, '2026-12-20T00:00:00.000Z');
  s.draw(OFFICE_CLIP.SIT);
  await s.idle();
  // 다시 열면 옛 저장본은 보지 않는다.
  await s.open('me', { raw, at: null });
  assert.deepEqual(s.drawn(), ['act1', 'sit']);
  assert.equal(s.look()?.outfit, OFFICE_FIRST_OUTFIT);
});

test('아무것도 그리지 않으면 파일을 만들지 않고, 처음 고칠 때 만든다', async () => {
  const s = setup();
  await s.open();
  await s.wear(green);
  assert.deepEqual(s.disk, {});
  s.store.setEnabled(0, true);
  await s.idle();
  assert.deepEqual(Object.keys(s.disk).sort(), ['look', OFFICE_FIRST_OUTFIT]);
  assert.deepEqual(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.marks, [officeArtMark(green)]);
});

test('갈아입으면 벌이 바뀌고, 손으로 그린 것은 섞이지 않으며, 되돌리면 돌아온다', async () => {
  const s = setup();
  await s.open();
  s.store.setEnabled(0, true);
  s.store.sample(2, red); s.store.setEnabled(2, true);
  s.draw(1);
  await s.wear(green, '초록');
  assert.deepEqual(s.drawn(), []);
  assert.equal(s.store.getState().slots[1].enabled, false);
  assert.deepEqual(officeNarrow(s.store.getState().slots[2].tracks.D[0]!), green.D, '손대지 않은 예시는 새 옷으로');
  assert.ok(s.store.getState().slots[0].enabled, '숨쉬기도 따라온다');
  s.draw(3);
  await s.idle();
  await s.wear(red);
  assert.deepEqual(s.drawn(), ['act1']);
  assert.equal(s.look()?.outfit, OFFICE_FIRST_OUTFIT);
  assert.equal(s.look()?.mark, officeArtMark(red));
  await s.wear(green);
  assert.deepEqual(s.drawn(), ['act3']);
  assert.equal(s.book.getState().outfits.length, 2);
});

test('그린 것이 없는 벌은 옷마다 늘지 않는다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  await s.wear(green);
  s.store.sample(2, green); s.store.setEnabled(2, true);
  await s.idle();
  await s.wear(red);
  await s.wear(blue);
  assert.equal(s.book.getState().outfits.length, 2);
  assert.deepEqual(officeNarrow(s.store.getState().slots[2].tracks.D[0]!), blue.D, '그 벌의 예시가 새 옷으로 만들어진다');
  // 그 벌에 그리면 그 옷의 벌이다. 앞에 입었던 초록에는 남지 않는다.
  s.draw(4);
  await s.idle();
  await s.wear(green);
  assert.deepEqual(s.drawn(), []);
  await s.wear(blue);
  assert.deepEqual(s.drawn(), ['act4']);
});

test('점을 고친 것은 갈아입은 것이 아니고, 고친 모습도 같은 벌로 돌아온다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  await s.idle();
  s.held.now.D.data[4 * 400] ^= 9;
  s.book.seen();
  const edited = officeArtCopy(s.held.now);
  assert.deepEqual(s.drawn(), ['act1']);
  await s.wear(green);
  assert.deepEqual(s.drawn(), []);
  // 그림판의 되돌리기: 그림만 돌아와도 벌이 따라온다.
  s.held.now = edited;
  s.book.seen();
  await s.idle();
  assert.deepEqual(s.drawn(), ['act1']);
});

test('옷장의 옷을 고쳐 새 이름으로 넣으면 색까지 맞춘 새 벌이 되고, 원래 벌은 그대로다', async () => {
  const s = setup();
  await s.open();
  s.book.added(s.held.now, '빨강');
  s.draw(1);
  await s.idle();
  const before = s.disk[OFFICE_FIRST_OUTFIT];
  // 셔츠를 초록으로 칠했다(점 고치기).
  s.held.now = officeArtCopy(green);
  s.book.seen();
  let copied = false;
  s.book.added(s.held.now, '초록', [red], (yes) => { copied = yes; });
  await s.idle();
  assert.equal(copied, true);
  assert.notEqual(s.book.getState().outfit, OFFICE_FIRST_OUTFIT);
  assert.deepEqual(s.drawn(), ['act1']);
  const mine = officeNarrow(s.store.getState().slots[1].tracks.D[0]!), i = 4 * (27 * 32 + 16);
  assert.deepEqual([...mine.data.subarray(i, i + 3)], [...green.D.data.subarray(i, i + 3)]);
  assert.deepEqual((await readOfficeActsDoc(s.disk[OFFICE_FIRST_OUTFIT])).slots[1].tracks, (await readOfficeActsDoc(before)).slots[1].tracks);
  await s.wear(red);
  assert.equal(s.book.getState().outfit, OFFICE_FIRST_OUTFIT);
  await s.wear(green);
  assert.equal(s.book.getState().outfits.find((one) => one.id === s.book.getState().outfit)?.name, '초록');
});

test('연달아 갈아입어도 벌이 섞이지 않고, 그리던 것이 적힌다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  s.book.wear(green, red); s.book.wear(blue, green); s.book.wear(red, blue);
  s.held.now = officeArtCopy(red);
  await s.idle();
  assert.deepEqual(s.drawn(), ['act1']);
  assert.deepEqual(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.marks, [officeArtMark(red)]);
  assert.equal(s.look()?.outfit, OFFICE_FIRST_OUTFIT);
});

test('적지 못하면 알리고 들고 있다가, 다시 저장하면 적는다', async () => {
  const s = setup();
  await s.open();
  s.held.broken = true;
  s.draw(1);
  await s.idle();
  assert.equal(s.store.getState().error, OFFICE_ACTS_WRITE_ERROR);
  assert.deepEqual(s.disk, {});
  s.held.broken = false;
  s.store.flush();
  await s.idle();
  assert.equal(s.store.getState().error, '');
  assert.deepEqual(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.drawn, ['act1']);
});

test('파일을 읽지 못하면 쓰지도 않고, 읽지 못하는 조각은 건드리지 않는다', async () => {
  const s = setup({ 'o-first': '{"v":2,"acts":{},"images":[]}', look: '{"v":1,"at":null,"outfit":"o-first","mark":""}' });
  s.held.locked = true;
  await s.book.open('me', s.io, () => s.held.now);
  assert.equal(s.store.getState().error, OFFICE_ACTS_READ_ERROR);
  s.draw(1);
  await breath();
  assert.equal(s.held.writes, 0);
  s.held.locked = false;
  await s.open();
  assert.equal(s.book.getState().unread, 1);
  s.draw(1);
  await s.idle();
  assert.equal(s.disk['o-first'], '{"v":2,"acts":{},"images":[]}');
  assert.equal(Object.keys(s.disk).length, 3);
});

test('계정이 바뀌면 앞 사람의 것은 앞 사람의 파일에만 적힌다', async () => {
  const mine: Record<string, string> = {}, theirs: Record<string, string> = {}, s = setup(mine), t = setup(theirs);
  await s.open('me');
  s.draw(1);
  const opening = s.book.open('you', t.io, () => green);
  await opening;
  while (!s.book.getState().ready) await breath();
  for (let i = 0; i < 5; i++) await breath();
  assert.deepEqual(readOfficeActsHead(mine[OFFICE_FIRST_OUTFIT])?.drawn, ['act1']);
  assert.deepEqual(theirs, {});
  assert.deepEqual(s.store.getState().slots[1].tracks.D, {});
});

test('쓰는 옷이 없는 벌만 지워지고, 지금 입은 벌은 지워지지 않는다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  await s.wear(green);
  s.draw(2);
  await s.idle();
  assert.equal(s.book.drop(s.book.getState().outfit), false);
  assert.equal(s.book.drop(OFFICE_FIRST_OUTFIT), true);
  await s.idle();
  assert.equal(s.disk[OFFICE_FIRST_OUTFIT], undefined);
  // 지운 옷을 다시 입으면 빈 벌이다.
  await s.wear(red);
  assert.deepEqual(s.drawn(), []);
});

test('다른 벌을 풀어 보고, 다른 PC 의 것을 받으면 화면도 따라온다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  await s.wear(green);
  const other = await s.book.peek(OFFICE_FIRST_OUTFIT);
  assert.ok(other?.slots[1].tracks.D[0]);
  s.draw(2);
  await s.idle();
  const id = s.book.getState().outfit, was = s.disk[id], next = JSON.parse(was);
  next.acts.act2.on = false; next.at = '2027-01-01T00:00:00.000Z';
  assert.equal(s.book.adopt(id, JSON.stringify(next), 'x'), false, '그사이 고친 것은 덮지 않는다');
  assert.equal(s.book.adopt(id, JSON.stringify(next), was), true);
  await s.idle();
  assert.equal(s.store.getState().slots[2].enabled, false);
  // 다른 PC 에서 옷을 갈아입었다.
  s.held.now = officeArtCopy(red);
  assert.equal(s.book.adopt('look', JSON.stringify({ v: 1, at: '2027-01-01T00:00:01.000Z', outfit: OFFICE_FIRST_OUTFIT, mark: officeArtMark(red) }), s.disk.look), true);
  await s.idle();
  assert.equal(s.book.getState().outfit, OFFICE_FIRST_OUTFIT);
  // 겹친 쪽은 쓰는 옷이 없는 벌로 남는다.
  s.book.aside(was);
  await s.idle();
  assert.ok(s.book.getState().outfits.some((one) => one.marks.length === 0 && one.name.includes('겹친')));
});

test('새 PC: 옛 앱이 계정에 올린 동작은 계정의 새 보관이 비었을 때만 옮겨 온다', async () => {
  const old = new OfficeAnimationStore();
  old.setPixels(1, 'D', 2, green.D); old.setEnabled(1, true);
  const from = { raw: encodeOfficeAnimation(old.getState().slots), at: '2026-12-20T00:00:00.000Z' }, s = setup();
  await s.open();
  s.book.offer('me', from);
  await s.idle();
  assert.deepEqual(s.disk, {}, '계정의 것을 아직 모른다');
  s.book.checked('me', true);
  await s.idle();
  assert.deepEqual(s.drawn(), ['act1']);
  assert.equal(s.store.getState().slots[1].enabled, true);
  assert.equal(s.look()?.outfit, OFFICE_FIRST_OUTFIT);
  const t = setup();
  await t.open();
  t.draw(2);
  await t.idle();
  let done = 0;
  t.book.checked('me', false); t.book.offer('me', from, () => { done++; });
  await t.idle();
  assert.deepEqual([t.drawn(), t.book.getState().outfits.length, done], [['act2'], 1, 1], '다른 PC 가 이미 옮겼으면 옮길 일이 없다');
  t.book.checked('me', true); t.book.offer('me', from, () => { done++; });
  await t.idle();
  assert.deepEqual([t.drawn(), t.book.getState().outfits.map(({ drawn, marks }) => [drawn, marks.length]), done], [['act2'], [[['act2'], 1], [['act1'], 0]], 2], '이미 그린 것이 있으면 덮지 않고 따로 남긴다');
});

test('오래 안 쓴 PC: 옛 저장본을 옮긴 그대로의 첫 벌은 계정의 더 늦은 옛 동작으로 바뀐다. 고쳤으면 덮지 않는다', async () => {
  const raw = (index: number) => { const one = new OfficeAnimationStore(); one.setPixels(index, 'D', 2, green.D); one.setEnabled(index, true); return encodeOfficeAnimation(one.getState().slots); };
  const stale = { raw: raw(3), at: '2026-12-01T00:00:00.000Z' }, recent = { raw: raw(1), at: '2026-12-20T00:00:00.000Z' };
  const run = async (from: typeof stale, edit = false, own = stale) => {
    const s = setup();
    let done = 0;
    await s.open('me', own);
    if (edit) s.draw(4);
    await s.idle();
    s.book.offer('me', from, () => { done++; });
    await s.idle();
    assert.equal(done, 0, '계정을 읽어 보기 전에는 정하지 않는다');
    s.book.checked('me', true);
    await s.idle();
    await breath();
    assert.equal(done, 1);
    return s.book.getState().outfits.map(({ drawn }) => drawn.join());
  };
  assert.deepEqual(await run(recent), ['act1']);
  assert.deepEqual(await run(recent, true), ['act3,act4', 'act1']);
  assert.deepEqual(await run(stale, false, recent), ['act1'], '이 PC 의 것이 더 늦으면 그대로');
  assert.deepEqual(await run(stale), ['act3']);
});

test('옮겨 온 것을 적지 못했으면 다 옮겼다고 하지 않는다', async () => {
  const old = new OfficeAnimationStore(), s = setup();
  old.setPixels(1, 'D', 2, green.D); old.setEnabled(1, true);
  let done = 0;
  await s.open();
  s.held.broken = true;
  s.book.checked('me', true);
  s.book.offer('me', { raw: encodeOfficeAnimation(old.getState().slots), at: null }, () => { done++; });
  await s.idle();
  await breath();
  assert.deepEqual([s.drawn(), done], [['act1'], 0]);
});

test('깨진 파일은 계정의 것으로 채우고 옮겨 둔다. 더 새 앱의 파일은 그대로 둔다', async () => {
  const source = setup();
  await source.open();
  source.draw(1);
  await source.idle();
  const good = source.disk[OFFICE_FIRST_OUTFIT], newer = '{"v":2,"acts":{},"images":[]}', s = setup({ [OFFICE_FIRST_OUTFIT]: '{broken', 'o-later': newer }), puts: string[] = [];
  const put = s.io.put;
  s.io.put = (piece, text) => { puts.push(`${piece} ${text === null ? '옮기기' : '적기'}`); return put(piece, text); };
  await s.open();
  assert.deepEqual([...s.book.unread()], [[OFFICE_FIRST_OUTFIT, 'broken'], ['o-later', 'newer']]);
  assert.ok(s.book.adopt(OFFICE_FIRST_OUTFIT, good, null));
  await s.idle();
  assert.deepEqual([puts, s.disk[OFFICE_FIRST_OUTFIT], s.disk['o-later'], s.book.getState().unread], [[`${OFFICE_FIRST_OUTFIT} 옮기기`, `${OFFICE_FIRST_OUTFIT} 적기`], good, newer, 1]);
});

test('사무실을 닫았다 바로 열어도 방금 그린 것이 남고, 쓰지 못한 것은 이어받는다', async () => {
  const s = setup();
  await s.open();
  s.draw(1);
  await s.open();
  assert.deepEqual(s.drawn(), ['act1']);
  s.held.broken = true;
  s.draw(2);
  await s.idle();
  await s.open();
  assert.deepEqual(s.drawn(), ['act1', 'act2']);
  s.held.broken = false;
  s.store.flush();
  await s.idle();
  assert.deepEqual(readOfficeActsHead(s.disk[OFFICE_FIRST_OUTFIT])?.drawn, ['act1', 'act2']);
});

test('빈 PC 가 계정의 것을 처음 받는다: 벌들이 온 뒤 지금 입은 벌로 선다', async () => {
  const from = setup();
  await from.open();
  from.draw(1);
  await from.idle();
  const s = setup();
  await s.open();
  assert.equal(s.book.adopt(OFFICE_FIRST_OUTFIT, from.disk[OFFICE_FIRST_OUTFIT], null), true);
  await s.idle();
  assert.equal(s.book.adopt('look', from.disk.look, null), true);
  await s.idle();
  assert.deepEqual(s.drawn(), ['act1']);
  assert.equal(s.store.getState().slots[1].enabled, true);
});
