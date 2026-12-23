/**
 * 내 액팅을 계정과 맞추기(domain/officeActsSync.ts): 두 PC 의 갈래 — 올리기 · 받기 · 진 쪽 남기기 · 지우기 · 명단 밖 · 서버 글 없음 · 한도.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CLIP } from '../src/features/office/domain/officeActs.ts';
import { OFFICE_FIRST_OUTFIT, OfficeActsBook } from '../src/features/office/domain/officeActsBook.ts';
import type { OfficeActsOld } from '../src/features/office/domain/officeActsBook.ts';
import { officeArtCopy, officeArtMark, readOfficeActsHead } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficeActsSync, officeActsBaseKey, officeActsLine } from '../src/features/office/domain/officeActsSync.ts';
import type { OfficeActsServerApi } from '../src/features/office/domain/officeActsSync.ts';
import { OfficeAnimationStore, encodeOfficeAnimation } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeArtFromPalette, officePalette } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeArt } from '../src/features/office/domain/officeSprite.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';
import { OFFICE_ACTS_OUTFITS, OFFICE_ACTS_SAYS, readOfficeActsLook } from '../src/shared/officeActs.ts';
import type { OfficeActsRow } from '../src/shared/officeActs.ts';

const art = (shirt: string) => officeArtFromPalette(officePalette('#2f2a35', shirt, '#3a3d52', '#f1c9a5'));
const red = art('#d63031'), green = art('#00b894'), blue = art('#0984e3');
const breath = () => new Promise((done) => setTimeout(done, 3));
let clock = Date.parse('2026-12-24T00:00:00.000Z');

/** 가짜 계정: 서버 글의 저장 · 읽기 규칙(번호 · 충돌 · 같은 글)만. */
function account() {
  const rows: Record<string, OfficeActsRow> = {}, calls: string[] = [], how = { why: '' as '' | 'offline' | 'not-ready' | 'denied' | 'refused', body: Infinity, refuse: (_text: string) => false };
  /** 조각마다 본문을 보낸 횟수. */
  const sent: Record<string, number> = {};
  const no = () => ({ ok: false as const, why: how.why as 'offline', message: how.why === 'refused' ? OFFICE_ACTS_SAYS.big : '' });
  const api: OfficeActsServerApi = {
    read: async ({ mine }) => {
      calls.push('read');
      await breath();
      if (how.why && how.why !== 'refused') return no();
      let left = how.body;
      const pieces = Object.keys(rows).sort(), changed = pieces.filter((piece) => mine![piece] !== rows[piece].version && (piece === 'look' || left-- > 0));
      for (const piece of changed) sent[piece] = (sent[piece] ?? 0) + 1;
      return { ok: true, value: { mine: { now: Object.fromEntries(pieces.map((piece) => [piece, rows[piece].version])), changed: Object.fromEntries(changed.map((piece) => [piece, { ...rows[piece] }])) }, others: {} } };
    },
    save: async (piece, expected, text, at) => {
      calls.push(`${text === null ? 'drop' : 'save'} ${piece}`);
      await breath();
      if (how.why && !(how.why === 'refused' && piece === 'look')) return no();
      if (text !== null && how.refuse(text)) return { ok: false, why: 'refused', message: OFFICE_ACTS_SAYS.big };
      const row = rows[piece];
      if (row && row.text === text) return { ok: true, value: { version: row.version, at: row.at } };
      if ((row?.version ?? 0) !== expected) return { ok: false, why: 'conflict', message: '' };
      rows[piece] = { version: expected + 1, text, at };
      return { ok: true, value: { version: expected + 1, at } };
    },
  };
  return { rows, calls, how, sent, api };
}

/** PC 한 대: 파일 · 저장소 · 보관 · 맞추기. */
async function pc(server: ReturnType<typeof account>, avatar: OfficeArt = red, disk: Record<string, string> = {}, saved = new Map<string, string>(), old: OfficeActsOld | null = null) {
  const store = new OfficeAnimationStore(), held = { now: officeArtCopy(avatar) }, tag = Math.random().toString(36).slice(2, 7);
  let n = 0;
  const book = new OfficeActsBook(store, { id: () => `o-${tag}${++n}`, now: () => new Date(clock += 1000).toISOString(), later: (work) => { work(); return null; }, cancel: () => undefined });
  const files = { all: async () => ({ ...disk }), put: async (piece: string, text: string | null) => { if (text === null) delete disk[piece]; else disk[piece] = text; } };
  const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } };
  const sync = new OfficeActsSync('me', book, server.api, storage, { clock: () => clock, retryMs: 1000 });
  book.onDropped = (piece) => sync.dropped(piece);
  await book.open('me', files, () => held.now, old);
  const idle = async () => { while (!book.getState().ready) await breath(); await book.settled(); };
  await idle();
  const draw = (index: number, color = '#f1c9a5') => {
    const px = officeWiden(held.now.D), out = createOfficePixels(64, 64);
    out.data.set(px.data);
    fillOfficeRect(out, color, 46, 6, 6, 20);
    store.setPixels(index, 'D', 0, out);
    store.setEnabled(index, true);
  };
  const wear = async (next: OfficeArt, name = '') => { book.wear(next, held.now, name); held.now = officeArtCopy(next); book.seen(); await idle(); };
  const pull = async () => { await sync.pull(); await idle(); };
  const push = async () => { await sync.push(); await idle(); };
  return { store, held, book, sync, disk, saved, idle, draw, wear, pull, push, drawn: () => book.getState().outfits.find((one) => one.id === book.getState().outfit)?.drawn ?? [] };
}

test('올리기와 받기: 고친 조각만 · 다른 PC 가 그대로 받는다 · 고친 것이 없으면 부르지 않는다', async () => {
  const server = account(), a = await pc(server);
  await a.pull();
  assert.deepEqual([server.calls, a.sync.getView().note, a.sync.getView().numbers], [['read'], 'account', {}], '그린 것이 없으면 올릴 것도 없다');
  a.draw(OFFICE_CLIP.SIT);
  await a.push();
  assert.deepEqual(server.calls.slice(1), [`save ${OFFICE_FIRST_OUTFIT}`, 'save look'], '벌이 먼저, look 은 맨 뒤');
  assert.deepEqual(a.sync.getView().numbers, { look: 1, [OFFICE_FIRST_OUTFIT]: 1 }, '동료에게 알릴 번호');
  await a.push();
  assert.equal(server.calls.length, 3);
  const b = await pc(server);
  await b.pull();
  assert.deepEqual([b.drawn(), b.disk[OFFICE_FIRST_OUTFIT]], [['sit'], a.disk[OFFICE_FIRST_OUTFIT]]);
  assert.equal(server.calls.length, 4, '받은 것을 도로 올리지 않는다');
  // 다시 켠 앱도 가진 번호를 기억한다: 본문이 오지 않는다.
  const again = await pc(server, red, b.disk, b.saved);
  await again.pull();
  await again.push();
  assert.equal(server.calls.length, 5);
});

test('두 PC 가 서로 다른 옷을 고치면 둘 다 남고, 같은 옷을 다르게 고치면 늦게 고친 쪽을 쓰고 진 쪽을 남긴다', async () => {
  const server = account(), a = await pc(server);
  a.draw(OFFICE_CLIP.SIT);
  await a.pull();
  const b = await pc(server);
  await b.pull();
  await a.wear(green, '초록');
  a.draw(1);
  await a.push();
  b.draw(2);
  await b.push();
  await b.pull();
  assert.equal(b.book.getState().outfits.length, 2, '다른 옷의 벌은 그대로 더해진다');
  assert.equal(b.book.getState().outfit, a.book.getState().outfit, '옷은 나중에 갈아입은 쪽');
  await a.pull();
  // 같은 벌(빨강)을 a 가 먼저, b 가 나중에
  await a.wear(red);
  await b.wear(red);
  a.draw(3, '#123456');
  b.draw(4, '#654321');
  await a.push();
  await b.push();
  assert.deepEqual(b.drawn(), ['sit', 'act2', 'act4'].sort((x, y) => b.drawn().indexOf(x) - b.drawn().indexOf(y)), '늦게 고친 b 의 것');
  const aside = b.book.getState().outfits.filter((one) => !one.marks.length);
  assert.equal(aside.length, 1);
  assert.ok(aside[0].drawn.includes('act3') && aside[0].name.includes('겹친 것'), '진 쪽도 잃지 않는다');
  await a.pull();
  assert.deepEqual(a.drawn(), b.drawn());
});

test('지우기: 사람이 지운 것만 계정에 전하고, 다른 PC 도 지운다 · 파일을 잃은 것은 다시 받는다', async () => {
  const server = account(), a = await pc(server);
  a.draw(1);
  await a.wear(green);
  a.draw(2);
  await a.pull();
  const b = await pc(server);
  await b.pull();
  const first = OFFICE_FIRST_OUTFIT;
  assert.ok(a.book.drop(first));
  await a.push();
  assert.deepEqual([server.calls.at(-1), server.rows[first]?.text], [`drop ${first}`, null]);
  await b.pull();
  assert.deepEqual(b.book.getState().outfits.map(({ id }) => id), [a.book.getState().outfit]);
  await b.push();
  assert.equal(server.rows[first].text, null, '지운 것이 되살아나지 않는다');
  // 파일만 없어진 PC(백업 · 정리 프로그램): 지운 것이 아니다.
  const lost = await pc(server, green, {}, a.saved);
  await lost.pull();
  await lost.push();
  assert.deepEqual(lost.drawn(), ['act2']);
  assert.ok(server.rows[a.book.getState().outfit].text);
});

test('명단 밖 · 서버 글 없음 · 끊김: 이 PC 의 것은 그대로고, 끊긴 것은 조금 뒤에 다시 맞춘다', async () => {
  for (const [why, note] of [['denied', 'outside'], ['not-ready', 'not-ready'], ['offline', 'offline']] as const) {
    const server = account(), a = await pc(server);
    server.how.why = why;
    a.draw(1);
    await a.pull();
    assert.deepEqual([a.sync.getView().note, a.sync.getView().numbers, a.drawn()], [note, null, ['act1']], why);
    server.how.why = '';
    await a.push();
    assert.equal(server.calls.length, 1, '바로 다시 묻지 않는다');
    clock += 2000;
    await a.push();
    assert.equal(Object.keys(server.rows).length, why === 'offline' ? 2 : 0);
  }
});

test('받지 않은 크기: 까닭을 보이고, 고치기 전에는 다시 보내지 않으며, 고치면 다시 보낸다', async () => {
  const server = account(), a = await pc(server);
  await a.pull();
  server.how.why = 'refused';
  a.draw(1);
  await a.push();
  const outfit = a.book.getState().outfit, calls = server.calls.length;
  assert.equal(a.sync.getView().refused[outfit], OFFICE_ACTS_SAYS.big);
  assert.ok(officeActsLine(a.sync.getView(), outfit).startsWith(OFFICE_ACTS_SAYS.big));
  assert.equal(a.sync.getView().numbers, null, '올라가지 못했으면 옛 묶음을 보낸다');
  await a.push();
  assert.equal(server.calls.length, calls);
  server.how.why = '';
  a.draw(2);
  await a.push();
  assert.deepEqual([a.sync.getView().refused[outfit], a.sync.getView().numbers?.[outfit]], [undefined, 1]);
});

test('받지 않은 크기의 벌은 다른 PC 가 같은 벌을 고치거나 지워도 잃지 않고, 받은 것을 되풀이해 받지도 않는다', async () => {
  const big = (count: number) => (text: string) => (readOfficeActsHead(text)?.drawn.length ?? 0) >= count, first = OFFICE_FIRST_OUTFIT;
  const start = async () => {
    const server = account(), a = await pc(server);
    a.draw(1);
    await a.pull();
    const b = await pc(server);
    await b.pull();
    server.how.refuse = big(3);
    a.draw(2);
    a.draw(3);
    await a.push();
    assert.ok(a.sync.getView().refused[first]);
    return { server, a, b, drawn: (one: typeof a) => one.book.getState().outfits.map(({ drawn }) => drawn.join()).sort() };
  };
  // 다른 PC 가 더 늦게 고쳤다: 그것을 쓰고 이 PC 의 것을 남긴다.
  const later = await start();
  later.b.draw(4);
  await later.b.push();
  await later.a.pull();
  assert.deepEqual([later.a.drawn(), later.drawn(later.a)], [['act1', 'act4'], ['act1,act2,act3', 'act1,act4']]);
  // 이 PC 가 더 늦게 고쳤다: 그대로 쓰고 다른 PC 의 것을 남긴다. 받은 글을 또 받지 않고, 줄이면 올라간다.
  const mine = await start();
  mine.b.draw(4);
  await mine.b.push();
  mine.a.draw(2, '#123456');
  await mine.a.push();
  await mine.a.pull();
  const { [first]: got } = mine.server.sent;
  await mine.a.pull();
  assert.deepEqual([mine.a.drawn(), mine.drawn(mine.a), mine.server.sent[first]], [['act1', 'act2', 'act3'], ['act1,act2,act3', 'act1,act4'], got]);
  mine.server.how.refuse = big(9);
  mine.a.draw(2);
  await mine.a.push();
  assert.deepEqual(readOfficeActsHead(mine.server.rows[first].text!)?.drawn, ['act1', 'act2', 'act3']);
  // 다른 PC 가 지웠다
  const gone = await start();
  await gone.b.wear(green);
  gone.b.draw(1);
  await gone.b.push();
  await gone.b.wear(green);
  assert.ok(gone.b.book.drop(first));
  await gone.b.push();
  assert.equal(gone.server.rows[first].text, null);
  await gone.a.pull();
  assert.ok(gone.drawn(gone.a).includes('act1,act2,act3'));
});

test('새 PC 의 첫 읽기가 실패해도, 오래 안 쓴 PC 가 먼저 열어도 계정의 옛 동작은 옮겨진다', async () => {
  const raw = (index: number) => { const one = new OfficeAnimationStore(); one.setPixels(index, 'D', 2, green.D); one.setEnabled(index, true); return encodeOfficeAnimation(one.getState().slots); };
  const motion = { raw: raw(1), at: '2026-12-20T00:00:00.000Z' }, server = account(), disk = {}, saved = new Map<string, string>();
  let done = 0;
  const open = async (one: Awaited<ReturnType<typeof pc>>) => { one.book.offer('me', motion, () => { done++; }); await one.pull(); await one.push(); };
  server.how.why = 'offline';
  const failed = await pc(server, red, disk, saved);
  await open(failed);
  assert.deepEqual([failed.drawn(), done], [[], 0]);
  failed.book.close();
  server.how.why = '';
  const again = await pc(server, red, disk, saved);
  await open(again);
  assert.deepEqual([again.drawn(), done], [['act1'], 1]);
  // 다른 PC 는 그 벌을 받을 뿐, 옛 동작을 또 만들지 않는다. 계정과 맞춘 그대로였던 낡은 옛 글도 남기지 않는다.
  const other = await pc(server);
  await open(other);
  const synced = await pc(server, red, {}, new Map(), { raw: raw(3), at: '2026-12-01T00:00:00.000Z', synced: true });
  await open(synced);
  for (const one of [other, synced]) assert.deepEqual([one.drawn(), one.book.getState().outfits.length], [['act1'], 1]);
  // 오래 안 쓴 PC 가 처음으로 새 앱을 열었다: 낡은 것이 먼저 올라가고 앱을 껐다 켰더라도 계정의 더 늦은 것으로 바뀐다.
  const empty = account(), own = { raw: raw(3), at: '2026-12-01T00:00:00.000Z' }, before = await pc(empty, red, {}, new Map(), own);
  await before.pull();
  before.book.close();
  const stale = await pc(empty, red, before.disk, before.saved, own);
  assert.deepEqual(readOfficeActsHead(empty.rows[OFFICE_FIRST_OUTFIT].text!)?.drawn, ['act3']);
  await open(stale);
  assert.deepEqual([stale.drawn(), readOfficeActsHead(empty.rows[OFFICE_FIRST_OUTFIT].text!)?.drawn], [['act1'], ['act1']]);
});

test('읽지 못하는 글은 한 번만 받고, 깨진 이 PC 의 파일은 계정의 것으로 채운다', async () => {
  const server = account(), a = await pc(server);
  a.draw(1);
  await a.pull();
  server.rows['o-later'] = { version: 1, text: '{"v":2,"later":true}', at: null };
  for (let i = 0; i < 3; i++) await a.pull();
  a.book.close();
  const again = await pc(server, red, a.disk, a.saved);
  await again.pull();
  assert.equal(server.sent['o-later'], 1, '앱을 다시 켜도');
  // 앱이 새 형식을 읽게 되면(reads 가 달라진다) 다시 받는다.
  const key = officeActsBaseKey('me'), stored = JSON.parse(a.saved.get(key)!);
  const upgraded = await pc(server, red, a.disk, new Map([[key, JSON.stringify({ ...stored, reads: 0 })]]));
  await upgraded.pull();
  assert.equal(server.sent['o-later'], 2);
  const good = a.disk[OFFICE_FIRST_OUTFIT], broken = await pc(server, red, { ...a.disk, [OFFICE_FIRST_OUTFIT]: '{broken' }, new Map(a.saved));
  assert.equal(broken.book.getState().unread, 1);
  await broken.pull();
  assert.deepEqual([broken.drawn(), broken.disk[OFFICE_FIRST_OUTFIT], broken.book.getState().unread], [['act1'], good, 0]);
  // 계정의 것도 풀리지 않으면 그만 받는다.
  server.rows[OFFICE_FIRST_OUTFIT] = { version: 7, text: '{"v":1,"at":null,"marks":[],"drawn":["act1"],"acts":{"act1":3},"images":[]}', at: null };
  const hopeless = await pc(server, red, { ...a.disk, [OFFICE_FIRST_OUTFIT]: '{broken' }, new Map(a.saved));
  for (let i = 0; i < 5; i++) await hopeless.pull();
  const sent = server.sent[OFFICE_FIRST_OUTFIT];
  await hopeless.pull();
  assert.equal(server.sent[OFFICE_FIRST_OUTFIT], sent);
});

test('자리가 없어 올리지 못한 벌은 다른 벌을 지우면 올라간다', async () => {
  const server = account(), a = await pc(server);
  await a.pull();
  for (let i = 0; i <= OFFICE_ACTS_OUTFITS; i++) { await a.wear(art(`#${(0x101010 + i * 0x050301).toString(16)}`), `옷 ${i}`); a.draw(1); await a.push(); }
  const { outfit, outfits } = a.book.getState();
  assert.equal(a.sync.getView().refused[outfit], OFFICE_ACTS_SAYS.many);
  assert.ok(a.book.drop(outfits.find(({ id }) => id !== outfit)!.id));
  await a.push();
  await a.push();
  assert.deepEqual([a.sync.getView().refused, !!server.rows[outfit]?.text], [{}, true]);
});

test(`그린 것이 있는 벌은 ${OFFICE_ACTS_OUTFITS}벌까지 계정에 둔다. 넘는 것은 이 PC 에만`, async () => {
  const server = account(), a = await pc(server);
  await a.pull();
  for (let i = 0; i <= OFFICE_ACTS_OUTFITS; i++) {
    await a.wear(art(`#${(0x101010 + i * 0x050301).toString(16)}`), `옷 ${i}`);
    a.draw(1);
    await a.push();
  }
  assert.equal(Object.values(server.rows).filter(({ text }) => readOfficeActsHead(text ?? '')?.drawn.length).length, OFFICE_ACTS_OUTFITS);
  assert.equal(a.sync.getView().refused[a.book.getState().outfit], OFFICE_ACTS_SAYS.many);
  assert.deepEqual(a.drawn(), ['act1']);
});

test('본문이 나누어 와도 다 받고, 더 새 앱의 글은 건드리지 않는다', async () => {
  const server = account(), a = await pc(server);
  for (const shirt of ['#111111', '#222222', '#333333', '#444444']) { await a.wear(art(shirt)); a.draw(1); }
  await a.pull();
  server.how.body = 1;
  const b = await pc(server, art('#444444'));
  await b.pull();
  assert.equal(b.book.getState().outfits.length, 4);
  const id = b.book.getState().outfits.find((one) => one.id !== b.book.getState().outfit)!.id, newer = '{"v":9,"later":true}';
  server.rows[id] = { version: 9, text: newer, at: null };
  await b.pull();
  await b.push();
  assert.deepEqual([server.rows[id].text, b.book.getState().outfits.length], [newer, 4]);
});

test('옛 앱이 계정에 둔 동작: 새 보관이 비었을 때만 옮겨 온다 · 나갈 때 떠 둔 것은 보관이 닫힌 뒤에도 올라간다', async () => {
  const old = new OfficeAnimationStore();
  old.setPixels(1, 'D', 0, blue.D);
  old.setEnabled(1, true);
  const server = account(), a = await pc(server);
  a.book.offer('me', { raw: encodeOfficeAnimation(old.getState().slots), at: '2026-12-01T00:00:00.000Z' });
  assert.deepEqual(a.drawn(), []);
  await a.pull();
  assert.deepEqual(a.drawn(), ['act1']);
  a.draw(OFFICE_CLIP.SIT);
  const leaving = a.sync.push(true);
  a.sync.close();
  a.book.close();
  await leaving;
  assert.deepEqual(readOfficeActsHead(server.rows[OFFICE_FIRST_OUTFIT].text!)?.drawn, ['act1', 'sit']);
  assert.equal(readOfficeActsLook(server.rows.look.text)?.mark, officeArtMark(red));
  assert.ok(a.saved.get(officeActsBaseKey('me'))?.includes(OFFICE_FIRST_OUTFIT));
});
