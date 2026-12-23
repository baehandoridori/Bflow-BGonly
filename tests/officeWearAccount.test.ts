/** 표정 · 쓰는 것의 보관(domain/officeActsBook.ts) · 계정 맞추기(officeActsSync.ts) · 동료에게 보이기(officeActsPeers.ts). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfficeActsBook } from '../src/features/office/domain/officeActsBook.ts';
import { officeArtCopy, officeArtMark, readOfficeActsHead } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficeActsPeers } from '../src/features/office/domain/officeActsPeers.ts';
import { OfficeActsSync } from '../src/features/office/domain/officeActsSync.ts';
import type { OfficeActsServerApi } from '../src/features/office/domain/officeActsSync.ts';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeArtFromPalette, officePalette } from '../src/features/office/domain/officeSprite.ts';
import { OfficeWearStore } from '../src/features/office/domain/officeWear.ts';
import { readOfficeWearDoc } from '../src/features/office/domain/officeWearDoc.ts';
import { readOfficeActsLook } from '../src/shared/officeActs.ts';
import type { OfficeActsRow } from '../src/shared/officeActs.ts';

const art = (shirt: string) => officeArtFromPalette(officePalette('#2f2a35', shirt, '#3a3d52', '#f1c9a5'));
const red = art('#d63031'), green = art('#00b894'), breath = (ms = 3) => new Promise((done) => setTimeout(done, ms));
const picture = (color: string) => { const pixels = createOfficePixels(64, 64); fillOfficeRect(pixels, color, 20, 12, 20, 8); return { pixels, x: 16, y: 3 }; };
let clock = Date.parse('2026-12-24T00:00:00.000Z');

function account() {
  const rows: Record<string, OfficeActsRow> = {}, calls: string[] = [];
  const api: OfficeActsServerApi = {
    read: async ({ mine }) => {
      calls.push('read');
      const now = Object.fromEntries(Object.entries(rows).map(([piece, { version }]) => [piece, version]));
      return { ok: true, value: { mine: { now, changed: Object.fromEntries(Object.entries(rows).filter(([piece, { version }]) => mine![piece] !== version).map(([piece, row]) => [piece, { ...row }])) }, others: {} } };
    },
    save: async (piece, expected, text, at) => {
      calls.push('save ' + piece);
      const row = rows[piece];
      if (row?.text === text) return { ok: true, value: { version: row.version, at: row.at } };
      if ((row?.version ?? 0) !== expected) return { ok: false, why: 'conflict', message: '' };
      rows[piece] = { version: expected + 1, text, at };
      return { ok: true, value: { version: expected + 1, at } };
    },
  };
  return { rows, calls, api };
}
async function pc(server = account(), disk: Record<string, string> = {}) {
  const store = new OfficeAnimationStore(), hat = new OfficeWearStore(), held = { now: officeArtCopy(red) }, tag = Math.random().toString(36).slice(2, 7), saved = new Map<string, string>(), said: string[] = [];
  let n = 0;
  hat.id = (head) => head + tag + ++n;
  const book = new OfficeActsBook(store, { wear: hat, id: () => `o-${tag}${++n}`, now: () => new Date(clock += 1000).toISOString(), later: (work) => { work(); return null; }, cancel: () => undefined });
  const files = { all: async (): Promise<Record<string, string>> => ({ ...disk }), put: async (piece: string, text: string | null) => { if (text === null) delete disk[piece]; else disk[piece] = text; } };
  const sync = new OfficeActsSync('me', book, server.api, { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value); } }, { clock: () => clock, retryMs: 1000 });
  book.onSaved = (piece, dressed) => { said.push(piece + (dressed ? '!' : '')); };
  const idle = async () => { while (!book.getState().ready) await breath(); await book.settled(); };
  const open = async () => { await book.open('me', files, () => held.now); await idle(); };
  await open();
  const dress = async (next: typeof red) => { book.wear(next, held.now); held.now = officeArtCopy(next); book.seen(); await idle(); };
  return { store, hat, book, sync, disk, files, said, idle, open, dress, look: () => readOfficeActsLook(disk.look), pull: async () => { await sync.pull(); await idle(); }, push: async () => { await sync.push(); await idle(); } };
}

test('그림은 wear 에, 지금 고른 것은 look 에 적고 다시 열면 그대로다. 갈아입어도 쓴 채다', async () => {
  const a = await pc();
  assert.deepEqual(a.disk, {});
  const face = a.hat.addFace('웃음', { D: picture('#00ff00') })!, hat = a.hat.addGear('모자', { D: picture('#ff0000') })!;
  await a.idle();
  assert.deepEqual(Object.keys(a.disk), ['wear'], '만들기만 하면 벌도 look 도 만들지 않는다');
  assert.equal(a.hat.pickFace(1), '웃음');
  assert.deepEqual(a.hat.toggle(), { name: '모자', on: true });
  await a.idle();
  assert.deepEqual(Object.keys(a.disk).sort(), ['look', 'o-first', 'wear'], 'look 이 가리킬 빈 벌부터 적는다');
  assert.deepEqual(a.look()!.wear, { face, gear: ['+' + hat] });
  assert.ok(!a.said.includes('look!'), '표정 · 모자만 바꾼 것은 바로 올리지 않는다');
  a.store.setPixels(1, 'D', 0, green.D);
  await a.dress(green);
  assert.ok(a.said.includes('look!'));
  assert.deepEqual(a.look()!.wear, { face, gear: ['+' + hat] });
  assert.deepEqual(a.hat.toggle(), { name: '모자', on: false });
  const b = await pc(account(), a.disk);
  await a.idle();
  await b.open();
  assert.deepEqual(b.hat.getState().now, { face, gear: ['-' + hat] });
  assert.equal(b.hat.getState().doc.gears[0].name, '모자');
});
test('지우면 내려놓고, 되돌리면 그림이 돌아온다. 열두 개 · 네 개까지', async () => {
  const { hat, idle } = await pc();
  const ids = Array.from({ length: 13 }, (_, n) => hat.addFace('표정' + n));
  assert.equal(ids[12], null);
  assert.equal(Array.from({ length: 5 }, () => hat.addGear('모자')).filter(Boolean).length, 4);
  hat.setFace(ids[3]!);
  hat.remove('face', ids[3]!);
  assert.equal(hat.getState().now.face, '');
  assert.deepEqual(hat.undo(), { kind: 'face', id: ids[3] });
  assert.equal(hat.getState().doc.faces[3].id, ids[3]);
  assert.ok(hat.move('face', ids[3]!, -1) && hat.getState().doc.faces[2].id === ids[3]);
  assert.ok(!hat.move('face', ids[0]!, -1));
  assert.equal(hat.pickFace(13), null);
  await idle();
});
test('되돌려서 없어진 것은 짓고 쓴 채로 남지 않는다', async () => {
  const { hat, idle, look } = await pc();
  hat.setFace(hat.addFace('웃음')!);
  hat.undo();
  assert.equal(hat.getState().now.face, '');
  hat.setGear(hat.addGear('모자')!, '+');
  hat.undo();
  assert.deepEqual(hat.getState().now.gear, []);
  await idle();
  assert.deepEqual(look()?.wear, { face: '', gear: [] });
});

test('같은 계정으로 다시 열 때: 다 읽기 전에는 고칠 수 없고, 읽지 못하면 다른 창에서 고친 것을 덮지 않는다', async () => {
  const { hat, book, disk, files, idle, open } = await pc();
  hat.addFace('웃음');
  await idle();
  const other = { ...readOfficeWearDoc(disk.wear), at: '2027-01-01T00:00:00.000Z' };
  disk.wear = JSON.stringify({ ...JSON.parse(disk.wear), at: other.at, faces: [{ id: 'other', name: '다른 창', art: {} }] });
  const theirs = disk.wear, { all } = files;
  files.all = () => Promise.reject(new Error('읽지 못함'));
  await book.open('me', files, () => red);
  assert.equal(hat.getState().doc.faces.length, 1, '모습은 그대로다');
  assert.equal(hat.addFace('눈물'), null);
  assert.equal(hat.pickFace(1) && hat.getState().now.face, '');
  await book.settled();
  assert.equal(disk.wear, theirs);
  files.all = all;
  await open();
  assert.deepEqual(hat.getState().doc.faces.map((one) => one.name), ['다른 창']);
  assert.ok(hat.addFace('눈물'));
});

test('머리 상자는 옷마다 다르고, 고친 옷은 그린 것이 없어도 그 옷만의 벌이다', async () => {
  const a = await pc(), box = { x: 4, y: 2, w: 20, h: 18 };
  assert.ok(a.hat.setHead('D', box));
  await a.idle();
  await a.dress(green);
  assert.deepEqual(a.hat.getState().heads, {});
  assert.equal(readOfficeActsHead(a.disk['o-first'])!.heads, true);
  assert.deepEqual(readOfficeActsHead(a.disk['o-first'])!.marks, [officeArtMark(red)]);
  await a.dress(red);
  assert.deepEqual(a.hat.getState().heads, { D: box });
});
test('더 새 앱이 만든 것은 고치지도 덮지도 않고, 깨진 것은 옮겨 두고 새로 만든다', async () => {
  const newer = '{"v":2,"faces":[],"gears":[]}', a = await pc(account(), { wear: newer });
  assert.ok(a.hat.getState().locked);
  assert.equal(a.hat.addFace('웃음'), null);
  await a.idle();
  assert.equal(a.disk.wear, newer);
  const b = await pc(account(), { wear: '{"v":1,"faces":3}' });
  assert.ok(b.hat.addFace('웃음'));
  await b.idle();
  assert.equal(readOfficeWearDoc(b.disk.wear).faces.length, 1);
});

test('두 PC: 그대로 받고, 다르게 고쳤으면 늦은 쪽에 진 쪽의 것을 더해 둘이 같아진다', async () => {
  const server = account(), a = await pc(server), b = await pc(server);
  await a.pull(); await b.pull();
  a.hat.addGear('모자', { D: picture('#ff0000') });
  await a.idle(); await a.push();
  assert.deepEqual(server.calls.filter((one) => one !== 'read'), ['save wear']);
  await b.pull();
  assert.equal(b.hat.getState().doc.gears[0].name, '모자');
  a.hat.addFace('웃음'); await a.idle();
  b.hat.addFace('눈물'); await b.idle();
  await a.push(); await b.push(); await a.pull(); await b.pull();
  for (const one of [a, b]) assert.deepEqual(one.hat.getState().doc.faces.map((face) => face.name), ['눈물', '웃음']);
  assert.equal(a.disk.wear, b.disk.wear);
  const { length } = server.calls;
  await a.push(); await b.push();
  assert.equal(server.calls.length, length, '더 올릴 것이 없다');
  b.hat.toggle(); await b.idle(); await b.push(); await a.pull();
  assert.deepEqual(a.hat.getState().now, b.hat.getState().now);
  assert.deepEqual(Object.keys(b.sync.getView().numbers!).sort(), ['look', 'o-first', 'wear'], '동료에게 알릴 번호');
});
test('옛 앱이 다시 쓴 look 에는 고른 것이 없다: 이 PC 의 것을 지키고 다시 올린다', async () => {
  const server = account(), a = await pc(server), hat = a.hat.addGear('모자')!;
  a.hat.toggle();
  await a.idle(); await a.pull(); await a.push();
  const { wear: _wear, ...old } = a.look()!;
  server.rows.look = { version: 9, text: JSON.stringify({ v: 1, ...old, at: new Date(clock += 1000).toISOString() }), at: null };
  await a.pull();
  assert.deepEqual(a.hat.getState().now.gear, ['+' + hat]);
  await a.push();
  assert.deepEqual(readOfficeActsLook(server.rows.look.text)!.wear!.gear, ['+' + hat]);
});

test('동료: look 과 wear 를 받아 보이고, 깨진 것이면 그 사람만 없이 보인다', async () => {
  const a = await pc(), hat = a.hat.addGear('모자', { D: picture('#ff0000') })!;
  a.hat.setHead('D', { x: 4, y: 2, w: 20, h: 18 });
  a.hat.toggle();
  await a.idle();
  const rows: Record<string, OfficeActsRow> = Object.fromEntries(Object.entries(a.disk).map(([piece, text]) => [piece, { version: 1, text, at: null }]));
  const peers = new OfficeActsPeers({ later: (work) => { queueMicrotask(work); return 1; }, cancel: () => undefined });
  peers.attach({ seen: async () => ({}), read: async () => ({ ok: true, value: { mine: null, others: { ann: { now: Object.fromEntries(Object.entries(rows).map(([piece, row]) => [piece, row.version])), changed: rows } } } }) });
  peers.people(['ann']);
  await breath(20);
  peers.worn('ann', red);
  await breath(20);
  const worn = peers.worn('ann', red)!;
  assert.deepEqual([worn.now.gear, worn.doc.gears[0].name, worn.heads.D?.w], [['+' + hat], '모자', 20]);
  assert.equal(peers.worn('ann', red), worn, '바뀌지 않았으면 같은 객체');
  assert.equal(peers.worn('bob', red), null);
  rows.wear = { version: 2, text: '{"v":1}', at: null };
  peers.heard('ann', { wear: 2 });
  await breath(20);
  assert.equal(peers.worn('ann', red), null);
});
