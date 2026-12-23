/**
 * 내 캐릭터 보관(옷장 · 동작 · 시선 · 기록)을 계정에 저장하기(v1.170.0, 한솔 결정 10).
 * - 규칙(domain/officeKitMerge.ts): 서버가 비면 올리고, 둘 다 있으면 늦게 고친 쪽 + 덮이는 쪽 한 벌 남기기, 모르면 묻기, 옷장 · 기록은 합치기.
 * - 맞추기(domain/officeKitSync.ts): 미리보기의 가짜 서버(src/mocks/officeTogetherPreview.ts — 진짜 서버 글과 같은 규칙)와 이어 두 PC 를 흉내 낸다.
 *   서버가 없거나(서버 글 적용 전 · 닿지 못함) 명단 밖이면 이 PC 의 것을 건드리지 않는다.
 * - 이 PC 의 길(domain/officeKitLocal.ts): 진짜 보관(시선 · 동작 · 기록 · 옷장)의 저장소 열쇠를 그대로 읽고 바꾼다.
 * - 메인(electron/officeServerStore.ts): 글을 줄여 보내고 받은 것을 푼다. 서버 글(DEVLOG/migrations/2026-12-20-office-kit.sql)의 한도와 같은 수를 쓴다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { build } from 'esbuild';
import { OFFICE_KIT_PACKED_MAX, OFFICE_KIT_PARTS, OFFICE_KIT_SAYS, readOfficeKitPage, readOfficeKitSaved } from '../src/shared/officeKit.ts';
import type { OfficeKitPart } from '../src/shared/officeKit.ts';
import type { OfficeAnswer } from '../src/shared/officeTogether.ts';
import { createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import {
  decideOfficeKit, mergeOfficeCloset, mergeOfficeRecords, officeClosetIds, officeClosetRead, officeKitEmpty, officeKitMark,
} from '../src/features/office/domain/officeKitMerge.ts';
import type { OfficeKitSituation } from '../src/features/office/domain/officeKitMerge.ts';
import { OfficeKitSync, officeKitBaseKey, officeKitKeptKey, officeKitLine, officeKitSynced } from '../src/features/office/domain/officeKitSync.ts';
import type { OfficeKitServerApi } from '../src/features/office/domain/officeKitSync.ts';
import type { OfficeKitLocalPart } from '../src/features/office/domain/officeKitLocal.ts';
import { officeClosetKey, officeKitLocal } from '../src/features/office/domain/officeKitLocal.ts';
import { EyeStore, officeEyesKey } from '../src/features/office/domain/eyeStore.ts';
import { OfficeAnimationStore, encodeOfficeAnimation, officeAnimationKey } from '../src/features/office/domain/officeAnimation.ts';
import { officeKitEditedAt } from '../src/features/office/domain/officeKitEdits.ts';
import { officeRecordsReplace, officeRecordsText } from '../src/features/office/domain/officeRecords.ts';
import { OFFICE_AVATAR_POSES } from '../src/shared/officeArt.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ─── 도우미 ───

/** 한 PC 의 저장 공간(localStorage 와 같은 꼴). room: 넣을 수 있는 글자 수(가득 차면 던진다). */
function memory(room = Infinity) {
  const values = new Map<string, string>();
  return {
    values,
    room,
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      const used = [...values].reduce((sum, [name, text]) => sum + (name === key ? 0 : name.length + text.length), 0);
      if (used + key.length + value.length > this.room) throw new Error('QuotaExceededError');
      values.set(key, value);
    },
    removeItem: (key: string) => { values.delete(key); },
  };
}
type Memory = ReturnType<typeof memory>;

/** 이 PC 의 보관 넷을 흉내 낸다(글 하나씩과 고친 때). */
function fakeLocal() {
  const texts: Partial<Record<OfficeKitPart, string | null>> = {}, times: Partial<Record<OfficeKitPart, string | null>> = {};
  const broken = new Set<OfficeKitPart>();
  const part = (name: OfficeKitPart): OfficeKitLocalPart => ({
    read: async () => (broken.has(name) ? undefined : texts[name] ?? null),
    async replace(change, written) {
      if (broken.has(name)) return false;
      const next = change(texts[name] ?? null);
      if (next === false) return false;
      texts[name] = next;
      written?.();
      return true;
    },
    editedAt: () => times[name] ?? null,
    setEditedAt: (at) => { times[name] = at; },
  });
  const parts = Object.fromEntries(OFFICE_KIT_PARTS.map((name) => [name, part(name)])) as Record<OfficeKitPart, OfficeKitLocalPart>;
  return {
    parts, texts, times, broken,
    /** 이 PC 에서 고쳤다. */
    edit(name: OfficeKitPart, text: string, at: string | null) { texts[name] = text; times[name] = at; },
  };
}

/** 미리보기의 가짜 서버(진짜 서버 글과 같은 규칙)를 계정 하나의 길로. 부른 수를 센다. why 를 주면 그 실패로 답한다. */
function previewServer(clock = { now: Date.parse('2026-12-20T03:00:00Z') }) {
  const shared = memory();
  const server = createOfficeTogetherPreview({ users: () => [{ id: 'me', name: '나' }, { id: 'stranger', name: '남' }], owner: 'me', storage: () => shared, locks: null, openChannel: () => null, now: () => clock.now });
  const counts = { read: 0, save: 0 };
  let failing: { why: string; message: string } | null = null;
  const api = (me: string): OfficeKitServerApi => ({
    async read(have) {
      counts.read++;
      if (failing) return { ok: false, why: failing.why, message: failing.message } as OfficeAnswer<never>;
      const answer = await server.kitRead(me, me, have);
      return answer.ok ? { ok: true, value: readOfficeKitPage(answer.value)! } : answer as OfficeAnswer<never>;
    },
    async save(part, expected, text, at) {
      counts.save++;
      if (failing) return { ok: false, why: failing.why, message: failing.message } as OfficeAnswer<never>;
      const answer = await server.kitSave(me, me, part, expected, text, at);
      return answer.ok ? { ok: true, value: readOfficeKitSaved(answer.value)! } : answer as OfficeAnswer<never>;
    },
  });
  return { server, api, counts, clock, fail(why: string | null, message = '') { failing = why ? { why, message } : null; } };
}

/** 시선 한 벌(eyeStore 가 적는 모양 — 앞모습에 눈 하나, 자리 x). */
const eyes = (enabled: boolean, x = 1) => JSON.stringify({ enabled, poses: { D: [{ x, y: 2, w: 3, h: 2, pupil: { 0: '#112233' }, rangeX: 1, rangeY: 0, fill: null }, null], L: [null, null], R: [null, null], U: [null, null] } });
const EMPTY_EYES = JSON.stringify({ enabled: false, poses: { D: [null, null], L: [null, null], R: [null, null], U: [null, null] } });
/** 32×48 한 장(아무 색 한 점) — 옷 한 벌의 네 장. */
function avatar(seed: number) {
  const bytes = new Uint8Array(32 * 48 * 4);
  bytes[seed * 4] = 200; bytes[seed * 4 + 3] = 255;
  const one = Buffer.from(bytes).toString('base64');
  return Object.fromEntries(OFFICE_AVATAR_POSES.map((pose) => [pose, one]));
}
const outfit = (name: string, seed: number, auto = false) => (auto ? { name, avatar: avatar(seed), auto: true } : { name, avatar: avatar(seed) });
const closet = (...items: ReturnType<typeof outfit>[]) => JSON.stringify(items);
const records = (counts: Record<string, number>, recent: string[] = [], since = 1000) => JSON.stringify({ v: 1, since, counts, games: {}, recent, applied: [] });
const settle = async () => { for (let turn = 0; turn < 20; turn++) await Promise.resolve(); };

// ─── 규칙 ───

test('규칙: 서버가 비면 이 PC 의 것을 올리고(비었으면 아무것도), 맞춘 뒤 그대로면 고친 것만 올린다', () => {
  const at = (over: Partial<OfficeKitSituation>): OfficeKitSituation => ({ part: 'eyes', local: eyes(true), localAt: null, base: null, serverVersion: 0, server: null, ...over });
  assert.deepEqual(decideOfficeKit(at({})), { do: 'send' });
  assert.deepEqual(decideOfficeKit(at({ local: null })), { do: 'none' });
  assert.deepEqual(decideOfficeKit(at({ local: EMPTY_EYES })), { do: 'none' }, '꺼져 있고 눈이 없는 시선은 빈 것');
  assert.deepEqual(decideOfficeKit(at({ local: undefined })), { do: 'unreadable' });
  const base = { version: 3, mark: officeKitMark(eyes(true)) };
  assert.deepEqual(decideOfficeKit(at({ base, serverVersion: 3 })), { do: 'none' });
  assert.deepEqual(decideOfficeKit(at({ base, serverVersion: 3, local: eyes(false) })), { do: 'send' });
  assert.deepEqual(decideOfficeKit(at({ base, serverVersion: 3, local: null })), { do: 'none' }, '이 PC 의 글이 사라졌다고 빈 것을 올리지 않는다');
  // 동작은 켜고 끄기도 고친 것이라, 적힌 적이 있으면 비지 않았다
  assert.equal(officeKitEmpty('motion', '[]'), false);
  assert.equal(officeKitEmpty('closet', '[]'), true);
  assert.equal(officeKitEmpty('records', records({})), true);
  assert.equal(officeKitEmpty('records', records({ playSec: 3 })), false);
});

test('규칙: 둘 다 있으면 — 같으면 번호만, 이 PC 가 비었거나 맞춘 뒤 고치지 않았으면 받고, 둘 다 고쳤으면 늦게 고친 쪽 · 모르면 묻는다', () => {
  const server = { version: 5, text: eyes(true, 9), at: '2026-12-20T02:00:00.000Z' };
  const at = (over: Partial<OfficeKitSituation>): OfficeKitSituation => ({ part: 'eyes', local: eyes(true), localAt: null, base: null, serverVersion: 5, server, ...over });
  assert.deepEqual(decideOfficeKit(at({ local: eyes(true, 9) })), { do: 'number' });
  assert.deepEqual(decideOfficeKit(at({ local: null })), { do: 'take' });
  assert.deepEqual(decideOfficeKit(at({ base: { version: 4, mark: officeKitMark(eyes(true)) } })), { do: 'take' });
  assert.deepEqual(decideOfficeKit(at({ localAt: '2026-12-20T02:30:00.000Z' })), { do: 'send-keep' });
  assert.deepEqual(decideOfficeKit(at({ localAt: '2026-12-20T01:30:00.000Z' })), { do: 'take-keep' });
  assert.deepEqual(decideOfficeKit(at({})), { do: 'ask' }, '이 PC 에서 고친 때를 모른다');
  assert.deepEqual(decideOfficeKit(at({ localAt: '2026-12-20T02:30:00.000Z', server: { ...server, at: null } })), { do: 'ask' }, '서버의 것을 고친 때를 모른다');
  assert.deepEqual(decideOfficeKit(at({ localAt: server.at })), { do: 'ask' }, '같은 때');
  assert.deepEqual(decideOfficeKit(at({ server: { ...server, version: 4 } })), { do: 'none' }, '번호와 글이 어긋난 답으로는 덮지 않는다');
  // 동작도 같다
  assert.deepEqual(decideOfficeKit({ ...at({ localAt: '2026-12-20T02:30:00.000Z' }), part: 'motion', local: '[1]', server: { ...server, text: '[2]' } }), { do: 'send-keep' });
});

test('규칙: 옷장은 합친다 — 한쪽에서 넣은 옷은 있고 한쪽에서 지운 옷은 없으며, 이름이 겹치면 뒤에 번호를 붙인다', () => {
  const a = outfit('월요일', 1), b = outfit('화요일', 2), c = outfit('수요일', 3), e = outfit('목요일', 6), d = outfit('목요일', 4), auto = outfit('자동 1', 5, true);
  const base = closet(a, b);
  // 이 PC: b 를 지우고 c · e 를 넣었다. 다른 PC: d(e 와 이름만 같은 다른 옷)와 auto 를 넣었다.
  const merged = JSON.parse(mergeOfficeCloset(officeClosetIds(base), closet(a, c, e), closet(a, b, d, auto))!);
  assert.deepEqual(merged.map((item: { name: string }) => item.name), ['월요일', '수요일', '목요일', '목요일 2', '자동 1']);
  assert.equal(merged[4].auto, true, '자동 보관 표시는 그대로');
  assert.deepEqual(officeClosetRead(JSON.stringify(merged)).length, 5, '합친 글은 옷장이 그대로 읽는다');
  // 다른 PC 에서 지운 옷은 이 PC 에서도 빠진다
  assert.deepEqual(JSON.parse(mergeOfficeCloset(officeClosetIds(base), closet(a, b), closet(b))!).map((item: { name: string }) => item.name), ['화요일']);
  // 맞춘 때를 모르면(처음) 아무것도 지우지 않는다
  assert.equal(JSON.parse(mergeOfficeCloset([], closet(a), closet(b))!).length, 2);
  assert.equal(mergeOfficeCloset([], '{', closet(b)), null, '읽지 못하면 합치지 않는다');
  // 옷장의 읽기와 같은 것이다
  assert.match(read('src/features/office/ui/OfficeWardrobe.tsx'), /return officeClosetRead\(raw\);/);
});

test('규칙: 기록은 맞춘 때보다 이 PC 에서 는 만큼을 서버의 것에 더한다 — 두 번 더하지 않는다', () => {
  const base = records({ playSec: 100, jumps: 4 }, ['m1']);
  const local = records({ playSec: 160, jumps: 4, laps: 2 }, ['m1', 'm2'], 900);
  const server = records({ playSec: 130, jumps: 9 }, ['m1', 'm3']);
  const merged = JSON.parse(mergeOfficeRecords(base, local, server)!);
  assert.deepEqual(merged.counts, { playSec: 190, jumps: 9, laps: 2 });
  assert.deepEqual(merged.recent, ['m1', 'm3', 'm2']);
  assert.equal(merged.since, 900);
  assert.deepEqual(merged.applied, []);
  // 처음(맞춘 때가 없다)이면 이 PC 의 것을 모두 더한다
  assert.deepEqual(JSON.parse(mergeOfficeRecords(null, records({ jumps: 2 }), records({ jumps: 5 }))!).counts, { jumps: 7 });
  // 판 기록도
  const game = (win: number) => JSON.stringify({ v: 1, since: 1, counts: {}, games: { omok: { practice: { win: 0, loss: 0, draw: 0 }, real: { win, loss: 1, draw: 0 }, cooperative: false, peers: { p: { win, loss: 0, draw: 0, name: '갑' } } } }, recent: [], applied: [] });
  const games = JSON.parse(mergeOfficeRecords(game(1), game(3), game(2))!).games.omok;
  assert.deepEqual([games.real, games.peers.p.win], [{ win: 4, loss: 1, draw: 0 }, 4]);
});

// ─── 맞추기: 두 PC 와 하나의 계정 ───

test('맞추기: 서버가 비었으면 이 PC 의 것을 올리고, 다시 열어도 고친 것이 없으면 읽기 한 번뿐이다', async () => {
  const net = previewServer(), pc = fakeLocal(), store = memory();
  pc.edit('eyes', eyes(true), '2026-12-20T01:00:00.000Z');
  pc.edit('closet', closet(outfit('월요일', 1)), null);
  pc.edit('records', records({ playSec: 50 }), null);
  const sync = new OfficeKitSync('me', pc.parts, net.api('me'), store);
  await sync.pull();
  assert.equal(sync.getView().note, 'account');
  assert.deepEqual(net.counts, { read: 1, save: 3 }, '비어 있는 동작은 올리지 않는다');
  assert.equal(officeKitLine(sync.getView(), 'eyes'), '계정에도 저장돼 다른 PC에서도 같아요.');
  const kept = JSON.parse(store.getItem(officeKitBaseKey('me'))!);
  assert.deepEqual(Object.keys(kept.parts).sort(), ['closet', 'eyes', 'records']);
  await sync.pull();
  await sync.push();
  assert.deepEqual(net.counts, { read: 2, save: 3 }, '고친 것이 없으면 올리지 않는다');
  // 고치면 올리기만(읽지 않는다)
  pc.edit('eyes', eyes(false), '2026-12-20T03:00:00.000Z');
  await sync.push(['closet', 'motion', 'eyes']);
  assert.deepEqual(net.counts, { read: 2, save: 4 });
  const row = await net.server.kitRead('me', 'me', {});
  assert.equal((row as { value: { now: Record<string, number> } }).value.now.eyes, 2);
});

test('맞추기: 다른 PC 에서 고친 것을 받는다 — 둘 다 고쳤으면 늦게 고친 쪽을 쓰고 덮인 쪽은 이 PC 에 한 벌 남으며 되돌릴 수 있다', async () => {
  const net = previewServer();
  const one = fakeLocal(), two = fakeLocal(), storeOne = memory(), storeTwo = memory();
  one.edit('eyes', eyes(true, 1), '2026-12-20T01:00:00.000Z');
  one.edit('motion', '[1]', '2026-12-20T01:00:00.000Z');
  const a = new OfficeKitSync('me', one.parts, net.api('me'), storeOne), b = new OfficeKitSync('me', two.parts, net.api('me'), storeTwo);
  await a.pull();
  // 두 번째 PC 는 비어 있었다: 받기만 하고 남길 것이 없다
  await b.pull();
  assert.equal(two.texts.eyes, eyes(true, 1));
  assert.equal(two.times.eyes, '2026-12-20T01:00:00.000Z', '받은 글의 고친 때는 서버가 적은 것');
  assert.equal(storeTwo.getItem(officeKitKeptKey('me', 'eyes')), null);
  // 둘 다 고친다: 첫 PC 가 늦게 고쳤다
  two.edit('eyes', eyes(true, 2), '2026-12-20T02:00:00.000Z');
  await b.push();
  one.edit('eyes', eyes(true, 3), '2026-12-20T02:30:00.000Z');
  await a.pull();
  assert.equal(one.texts.eyes, eyes(true, 3), '이 PC 의 것이 늦다 — 그대로 두고 올린다');
  const keptOne = JSON.parse(storeOne.getItem(officeKitKeptKey('me', 'eyes'))!);
  assert.deepEqual([keptOne.from, keptOne.text], ['account', eyes(true, 2)], '덮인 계정의 것은 이 PC 에 한 벌');
  await b.pull();
  assert.equal(two.texts.eyes, eyes(true, 3), '두 번째 PC 는 맞춘 뒤 고치지 않았으니 받는다');
  // 이번에는 두 번째 PC 가 고쳤는데 첫 PC 가 먼저 늦게 고친 것을 받는다
  two.edit('motion', '[2]', '2026-12-20T02:50:00.000Z');
  one.edit('motion', '[3]', '2026-12-20T02:40:00.000Z');
  await b.push();
  await a.pull();
  assert.equal(one.texts.motion, '[2]');
  const kept = JSON.parse(storeOne.getItem(officeKitKeptKey('me', 'motion'))!);
  assert.deepEqual([kept.from, kept.text], ['pc', '[3]']);
  assert.deepEqual(a.getView().kept.map((item) => item.part).sort(), ['eyes', 'motion']);
  // 되돌리기: 남긴 것이 이 PC 로 돌아오고, 계정에도 올라가며, 바뀐 것이 대신 남는다
  await a.restore('motion');
  assert.equal(one.texts.motion, '[3]');
  assert.equal(JSON.parse(storeOne.getItem(officeKitKeptKey('me', 'motion'))!).text, '[2]');
  await b.pull();
  assert.equal(two.texts.motion, '[3]');
  // 알림 닫기
  a.dismiss('eyes');
  assert.deepEqual(a.getView().kept.map((item) => item.part), ['motion']);
});

test('맞추기: 어느 쪽이 늦은지 모르면 덮지 않고 묻는다 — 고른 쪽을 쓰고 고르지 않은 쪽은 한 벌 남는다', async () => {
  const net = previewServer(), one = fakeLocal(), two = fakeLocal(), storeTwo = memory();
  one.edit('eyes', eyes(true, 1), null); // 이 버전 전에 그린 것: 고친 때를 모른다
  await new OfficeKitSync('me', one.parts, net.api('me'), memory()).pull();
  two.edit('eyes', eyes(true, 2), null);
  const b = new OfficeKitSync('me', two.parts, net.api('me'), storeTwo);
  await b.pull();
  assert.deepEqual(b.getView().ask, ['eyes']);
  assert.equal(two.texts.eyes, eyes(true, 2), '묻는 동안은 그대로');
  assert.match(officeKitLine(b.getView(), 'eyes'), /어느 쪽을 쓸지 골라 주세요/);
  await b.push();
  assert.equal(net.counts.save, 1, '묻는 갈래는 올리지 않는다');
  await b.choose('eyes', 'account');
  assert.equal(two.texts.eyes, eyes(true, 1));
  assert.equal(JSON.parse(storeTwo.getItem(officeKitKeptKey('me', 'eyes'))!).text, eyes(true, 2));
  assert.deepEqual(b.getView().ask, []);
  // 이 PC 의 것 올리기
  const three = fakeLocal(), storeThree = memory();
  three.edit('eyes', eyes(false, 7), null);
  const c = new OfficeKitSync('me', three.parts, net.api('me'), storeThree);
  await c.pull();
  await c.choose('eyes', 'pc');
  assert.equal(JSON.parse(storeThree.getItem(officeKitKeptKey('me', 'eyes'))!).text, eyes(true, 1));
  await b.pull();
  assert.equal(two.texts.eyes, eyes(false, 7));
});

test('맞추기: 한 벌을 남기지 못하면 덮지 않는다', async () => {
  const net = previewServer(), one = fakeLocal(), two = fakeLocal();
  one.edit('motion', JSON.stringify('x'.repeat(50)), '2026-12-20T02:00:00.000Z');
  await new OfficeKitSync('me', one.parts, net.api('me'), memory()).pull();
  const full = memory(400); // 맞춘 때는 적히지만 한 벌은 들어가지 않는다
  two.edit('motion', JSON.stringify('y'.repeat(300)), '2026-12-20T01:00:00.000Z');
  const b = new OfficeKitSync('me', two.parts, net.api('me'), full);
  await b.pull();
  assert.equal(two.texts.motion, JSON.stringify('y'.repeat(300)), '서버의 것이 늦어도 이 PC 의 것을 남기지 못하면 그대로');
  assert.deepEqual(b.getView().ask, [], '다음 기회에 다시 본다(받으려던 것은 받지 못했다)');
});

test('맞추기: 기록은 두 PC 의 것을 더한다 — 올리기가 실패해도, 그사이 다른 PC 가 올려도 두 번 더하지 않는다', async () => {
  const net = previewServer(), one = fakeLocal(), two = fakeLocal();
  one.edit('records', records({ playSec: 100 }, ['m1']), null);
  two.edit('records', records({ playSec: 40 }, ['m2']), null);
  const a = new OfficeKitSync('me', one.parts, net.api('me'), memory(), { retryMs: 0 }), b = new OfficeKitSync('me', two.parts, net.api('me'), memory());
  await a.pull();
  await b.pull();
  assert.deepEqual(JSON.parse(two.texts.records!).counts, { playSec: 140 });
  await a.pull();
  assert.deepEqual(JSON.parse(one.texts.records!).counts, { playSec: 140 });
  // 첫 PC 가 10 더 놀았는데 올리지 못했다(닿지 못함)
  one.edit('records', records({ playSec: 150 }, ['m1', 'm2']), null);
  net.fail('offline', '');
  await a.push(['records']);
  assert.equal(a.getView().note, 'offline');
  assert.equal(officeKitLine(a.getView(), 'records'), '서버에 닿지 못해 지금은 이 PC에만 저장돼요. 다시 닿으면 계정에도 올려요.');
  net.fail(null);
  // 그사이 두 번째 PC 가 5 더 놀고 올렸다
  two.edit('records', records({ playSec: 145 }, ['m1', 'm2']), null);
  await b.push(['records']);
  // 첫 PC 가 다시 닿는다: 145 + (150 - 140) = 155
  await a.push(['records']);
  assert.deepEqual(JSON.parse(one.texts.records!).counts, { playSec: 155 });
  await b.pull();
  assert.deepEqual(JSON.parse(two.texts.records!).counts, { playSec: 155 });
  // 한 번 더 맞춰도 그대로
  await a.pull(); await b.pull();
  assert.deepEqual([JSON.parse(one.texts.records!).counts.playSec, JSON.parse(two.texts.records!).counts.playSec], [155, 155]);
});

test('맞추기: 서버가 없거나(서버 글 적용 전 · 닿지 못함) 명단 밖이면 이 PC 의 것을 건드리지 않고 까닭을 말한다', async () => {
  for (const [why, note, line] of [
    ['not-ready', 'not-ready', '서버에 계정 저장 자리가 아직 없어 이 PC에만 저장돼요.'],
    ['offline', 'offline', '서버에 닿지 못해 지금은 이 PC에만 저장돼요. 다시 닿으면 계정에도 올려요.'],
    ['denied', 'outside', '지금은 사무실 명단 밖이라 이 PC에만 저장돼요.'],
    ['held', 'busy', '요청이 몰려 잠시 이 PC에만 저장해 두었어요. 조금 뒤 계정에도 올려요.'],
  ] as const) {
    const net = previewServer(), pc = fakeLocal(), store = memory(), clock = { now: 0 };
    pc.edit('eyes', eyes(true), '2026-12-20T01:00:00.000Z');
    net.fail(why);
    const sync = new OfficeKitSync('me', pc.parts, net.api('me'), store, { clock: () => clock.now });
    await sync.pull();
    assert.equal(sync.getView().note, note, why);
    assert.equal(officeKitLine(sync.getView(), 'eyes'), line);
    assert.equal(pc.texts.eyes, eyes(true));
    assert.equal(store.values.size, 0, `${why}: 이 PC 에 아무것도 적지 않는다`);
    await sync.push();
    assert.equal(net.counts.read, 1, `${why}: 곧바로 다시 읽지 않는다`);
    // 서버 글이 없거나 명단 밖이면 다음 열 때까지 부르지 않는다(닿지 못함 · 몰림은 5분 뒤 다시 읽어 본다)
    clock.now += 5 * 60_000;
    await sync.push();
    assert.equal(net.counts.read, why === 'not-ready' || why === 'denied' ? 1 : 2, why);
    assert.equal(net.counts.save, 0);
  }
  // 진짜 명단 밖: 미리보기 서버가 42501 로 막는다
  const net = previewServer(), pc = fakeLocal();
  pc.edit('eyes', eyes(true), null);
  const outside = new OfficeKitSync('me', pc.parts, net.api('stranger'), memory());
  await outside.pull();
  assert.equal(outside.getView().note, 'outside');
  // 이 PC 의 것을 읽지 못하면 그 갈래만 맞추지 않는다
  const broken = fakeLocal();
  broken.broken.add('motion');
  broken.edit('eyes', eyes(true), null);
  const some = new OfficeKitSync('me', broken.parts, previewServer().api('me'), memory());
  await some.pull();
  assert.deepEqual(some.getView().unreadable, ['motion']);
  assert.equal(officeKitLine(some.getView(), 'motion'), '이 PC의 동작을 읽지 못해 계정과 맞추지 않았어요.');
  assert.equal(officeKitLine(some.getView(), 'eyes'), '계정에도 저장돼 다른 PC에서도 같아요.');
});

test('맞추기: 서버가 받지 않으면(너무 큼) 그 갈래만 이 PC 에 남고 까닭을 말한다 · 미리보기 서버는 진짜 서버의 규칙을 지킨다', async () => {
  const net = previewServer(), pc = fakeLocal();
  pc.edit('eyes', eyes(true), null);
  const real = net.api('me');
  const sync = new OfficeKitSync('me', pc.parts, { read: real.read, save: async () => ({ ok: false, why: 'refused', message: OFFICE_KIT_SAYS.big }) }, memory());
  await sync.pull();
  assert.equal(sync.getView().note, 'account');
  assert.equal(officeKitLine(sync.getView(), 'eyes'), '너무 커서 계정에 저장하지 못했어요. 시선은 이 PC에만 저장돼요.');
  // 가짜 서버의 규칙: 남의 것 · 모양 · 번호 · 앞날의 때
  const { server, clock } = net;
  assert.deepEqual(await server.kitSave('me', 'stranger', 'eyes', 0, '{}', null), { ok: false, why: 'refused', message: OFFICE_KIT_SAYS.mine });
  assert.deepEqual(await server.kitRead('me', 'stranger', {}), { ok: false, why: 'refused', message: OFFICE_KIT_SAYS.mineRead });
  assert.equal((await server.kitSave('me', 'me', 'hat', 0, '{}', null) as { why?: string }).why, 'refused');
  assert.equal((await server.kitSave('me', 'me', 'eyes', 0, 'not json', null) as { why?: string }).why, 'refused');
  assert.equal((await server.kitSave('me', 'me', 'eyes', 3, '{}', null) as { why?: string }).why, 'conflict', '없는 줄에 0 이 아닌 번호');
  const first = await server.kitSave('me', 'me', 'eyes', 0, '{}', new Date(clock.now + 3_600_000).toISOString());
  assert.deepEqual(first, { ok: true, value: { version: 1, at: new Date(clock.now).toISOString() } }, '앞날의 고친 때는 지금으로');
  assert.deepEqual(await server.kitSave('me', 'me', 'eyes', 0, '{}', null), { ok: true, value: { version: 1, at: new Date(clock.now).toISOString() } }, '같은 글이면 번호 그대로');
  assert.equal((await server.kitSave('me', 'me', 'eyes', 0, '{"a":1}', null) as { why?: string }).why, 'conflict');
  const page = await server.kitRead('me', 'me', { eyes: 1 });
  assert.deepEqual(page, { ok: true, value: { now: { eyes: 1 }, changed: {} } }, '가진 번호와 같으면 글을 싣지 않는다');
});

// ─── 이 PC 의 길: 진짜 보관 ───

test('이 PC 의 길: 시선 · 옷장 · 기록의 열쇠를 그대로 읽고, 받은 것은 보관을 거쳐 적어 화면도 따라온다', async () => {
  const store = memory();
  const eyeStore = new EyeStore(store);
  eyeStore.selectAccount('me');
  const told: string[] = [];
  const local = officeKitLocal('me', { storage: store, eyes: eyeStore, locks: null, tell: (part) => told.push(part) });
  // 시선: 고치면 이 PC 에 적히고 고친 때가 남는다
  assert.equal(await local.eyes.read(), null);
  eyeStore.setEnabled(true);
  assert.equal(await local.eyes.read(), store.getItem(officeEyesKey('me')));
  assert.ok(officeKitEditedAt(store, officeEyesKey('me')), '고친 때');
  assert.ok(await local.eyes.replace(() => eyes(true, 5)));
  assert.equal(eyeStore.getState().poses.D[0]?.x, 5, '보관의 상태도 바뀐다');
  assert.equal(await local.eyes.replace(() => '{"enabled":3}'), false, '모양이 틀리면 적지 않는다');
  // 옷장
  assert.ok(await local.closet.replace(() => closet(outfit('월요일', 1))));
  assert.equal(store.getItem(officeClosetKey('me')), closet(outfit('월요일', 1)));
  assert.equal(await local.closet.replace(() => '[{"name":""}]'), false);
  store.setItem(officeClosetKey('me'), '{broken');
  assert.equal(await local.closet.read(), undefined, '읽지 못하는 옷장은 맞추지 않는다');
  // 기록: 묶음까지 더한 합계를 올리는 모양으로 읽고, 바꾸면 묶음을 지운다
  const name = 'baeside:records:v1:"me"';
  store.setItem(name, records({ playSec: 10 }));
  store.setItem(name + ':t1', JSON.stringify({ since: 5, counts: { playSec: 2 }, matches: [] }));
  assert.deepEqual(JSON.parse((await local.records.read())!).counts, { playSec: 12 });
  let wrote = false;
  assert.ok(await local.records.replace((now) => mergeOfficeRecords(null, now!, records({ playSec: 30 }))!, () => { wrote = true; }));
  assert.ok(wrote);
  assert.equal(store.getItem(name + ':t1'), null);
  assert.deepEqual(JSON.parse(store.getItem(name)!).counts, { playSec: 42 });
  assert.deepEqual(told, ['eyes', 'closet', 'records']);
  eyeStore.dispose();
});

test('옛 동작(motion): 이 앱은 맞추지 않고 건네기만 하며, 다 옮겼다고 해야 번호를 적는다 · 옛 앱이 보는 기록은 고치지 않는다', async () => {
  const store = memory(), asked: number[] = [], spare: string[] = [];
  let finish = () => undefined as void;
  const server = {
    read: async (have: { motion?: number }) => { asked.push(have.motion ?? 0); return { ok: true as const, value: { now: { motion: 4 }, changed: have.motion === 4 ? {} : { motion: { version: 4, text: '{"old":1}', at: null } } } }; },
    save: async () => { throw new Error('보내지 않는다'); },
  };
  const { motion: _none, ...local } = { motion: null, ...officeKitLocal('me', { storage: store, eyes: new EyeStore(store), locks: null, tell: () => undefined }) };
  // 옛 앱이 마지막으로 맞춘 기록
  store.setItem(officeKitBaseKey('me'), JSON.stringify({ v: 1, parts: { motion: { version: 3, mark: officeKitMark('{"old":0}') } } }));
  const start = () => new OfficeKitSync('me', local, server as never, store, { spare: (part, text, _at, done) => { spare.push(part + text); finish = done; } });
  const kit = start();
  await kit.pull();
  await kit.pull();
  await kit.push();
  assert.deepEqual([asked, spare], [[3, 4], ['motion{"old":1}']], '켜 둔 동안에는 한 번만');
  assert.deepEqual(kit.getView().unreadable, []);
  await start().pull();
  assert.deepEqual([asked, spare.length], [[3, 4, 3], 2], '옮기지 못한 채 껐으면 다시 온다');
  finish();
  await start().pull();
  assert.deepEqual([asked, spare.length], [[3, 4, 3, 4], 2]);
  assert.equal(JSON.parse(store.getItem(officeKitBaseKey('me'))!).parts.motion.version, 3);
  assert.deepEqual([officeKitSynced(store, 'me', 'motion', '{"old":0}'), officeKitSynced(store, 'me', 'motion', '{"old":2}')], [true, false]);
});

test('이 PC 의 길: 아직 적지 못한 바꿈이 있으면 맞추지 않는다(다시 저장이 먼저다)', async () => {
  const store = memory(), eyeStore = new EyeStore(store);
  eyeStore.selectAccount('me');
  eyeStore.setEnabled(true);
  store.room = 0; // 이제 쓰지 못한다
  eyeStore.setEnabled(false);
  assert.equal(eyeStore.getState().failed, 'write');
  const local = officeKitLocal('me', { storage: store, eyes: eyeStore, locks: null, tell: () => undefined });
  assert.equal(await local.eyes.read(), undefined);
  assert.equal(eyeStore.adopt('me', eyes(true, 3)), false);
  eyeStore.dispose();
  // 기록의 바꾸기도 읽지 못하는 합계는 덮지 않는다
  const broken = memory();
  broken.setItem('baeside:records:v1:"me"', '{"v":2}');
  assert.equal(officeRecordsText('me', broken), undefined);
  assert.equal(await officeRecordsReplace('me', () => records({}), { storage: broken, locks: null }), false);
});

// ─── 메인과 서버 글 ───

test('메인: 글을 줄여 보내고 받은 것을 푼다 · 이 PC 의 검사를 지나지 못한 글은 서버에 가지 않는다', async () => {
  const made = await build({
    stdin: { contents: "export * from './electron/officeServerStore.ts';", resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'stub', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const supabase = {rpc(){throw new Error("no")}};' }));
    } }],
  });
  const { createOfficeServerStore, officeKitUnpack } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString('base64')}`);
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let reply: unknown = { version: 1, at: null };
  const client = { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { calls.push({ name, args }); return { data: reply, error: null }; } }) };
  const store = createOfficeServerStore(client, { tokenFor: () => 'secret' });
  const text = eyes(true, 4);
  assert.deepEqual(await store.kitSave('me', 'eyes', 0, text, '2026-12-20T01:00:00.000Z'), { ok: true, value: { version: 1, at: null } });
  assert.equal(calls[0].name, 'office_session_kit_save');
  assert.deepEqual(Object.keys(calls[0].args).sort(), ['p_at', 'p_data', 'p_expected', 'p_part', 'p_session_token', 'p_user_id']);
  assert.equal(calls[0].args.p_user_id, 'me', '누구의 것인지는 세션이 정한 계정');
  assert.equal(officeKitUnpack('eyes', calls[0].args.p_data), text);
  // 너무 크거나 모양이 틀린 글은 부르지 않는다
  const before = calls.length;
  assert.equal((await store.kitSave('me', 'eyes', 0, 'not json', null)).why, 'refused');
  assert.equal((await store.kitSave('me', 'hat', 0, '{}', null)).why, 'refused');
  assert.equal((await store.kitSave('me', 'eyes', -1, '{}', null)).why, 'refused');
  const noise = JSON.stringify(Array.from({ length: 200_000 }, (_, i) => ((i * 2654435761) >>> 0).toString(36)));
  assert.deepEqual(await store.kitSave('me', 'eyes', 0, noise, null), { ok: false, why: 'refused', message: OFFICE_KIT_SAYS.big });
  assert.equal(calls.length, before);
  // 읽기: 줄인 글을 풀어 화면에 준다. 풀리지 않으면 조용한 실패다
  reply = { now: { eyes: 2, motion: 1 }, changed: { eyes: { version: 2, data: deflateRawSync(Buffer.from(text)).toString('base64'), at: '2026-12-20T01:00:00+00:00' } } };
  assert.deepEqual(await store.kitRead('me', { eyes: 1, motion: 1 }), { ok: true, value: { now: { eyes: 2, motion: 1 }, changed: { eyes: { version: 2, text, at: '2026-12-20T01:00:00+00:00' } } } });
  assert.deepEqual(calls.at(-1)!.args.p_have, { eyes: 1, motion: 1 });
  reply = { now: { eyes: 2 }, changed: { eyes: { version: 2, data: 'bm90IGRlZmxhdGU=', at: null } } };
  assert.equal((await store.kitRead('me', {})).ok, false);
  assert.equal(officeKitUnpack('eyes', '!!'), null);
});

test('서버 글: 표는 화면에 직접 열지 않고 두 래퍼만, 한도는 앱과 같은 수, 충돌은 PT409, 고친 때는 앞날을 지금으로', () => {
  const sql = read('DEVLOG/migrations/2026-12-20-office-kit.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.office_kit/);
  assert.match(sql, /ALTER TABLE public\.office_kit ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_kit FROM PUBLIC/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_kit FROM %I', role_name/);
  assert.doesNotMatch(sql, /GRANT [A-Z, ]+ ON (TABLE )?public\.office_kit\b/);
  assert.match(sql, /IF signature LIKE 'public\.office_session_%' THEN EXECUTE format\('GRANT EXECUTE/, '여는 것은 세션 래퍼뿐');
  for (const name of ['office_session_kit_read', 'office_session_kit_save']) assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`));
  assert.equal((sql.match(/SECURITY DEFINER/g) ?? []).length, 2);
  for (const part of OFFICE_KIT_PARTS) assert.match(sql, new RegExp(`WHEN '${part}' THEN ${OFFICE_KIT_PACKED_MAX[part]}\\b`), part);
  assert.match(sql, /ERRCODE = 'PT409'/);
  assert.doesNotMatch(sql, /40001|40P01/);
  assert.match(sql, /CASE WHEN p_at IS NULL THEN NULL ELSE LEAST\(p_at, now\(\)\) END/);
  assert.match(sql, /office_person\(p_session_token/);
  assert.match(read('electron/officeServerIpc.ts'), /ipc\.handle\('office-kit:save', [^\n]*write: true, later: true/);
});

test('화면: 동작 · 시선 · 옷장 · 기록의 글이 어디에 저장되는지 말하고, 사무실은 보이는 동안만 맞춘다', () => {
  const panel = read('src/features/office/ui/OfficeCharPanel.tsx'), wardrobe = read('src/features/office/ui/OfficeWardrobe.tsx');
  // (v1.187.0) 동작은 새 보관(domain/officeActsSync.ts)이 말한다 — 옷마다 따로 맞추므로 물을 일이 없다
  assert.match(panel, /\{tab === 'eyes' && <OfficeKitAsk part="eyes" \/>\}/);
  assert.match(panel, /officeCharSaveLine\(tab, shared, tab === 'eyes' \? eyesLine : tab === 'animate' \? actsLine : ''\)/);
  assert.match(wardrobe, /<OfficeKitAsk part="closet" \/>/);
  assert.match(read('src/features/office/ui/OfficeRecordPanel.tsx'), /'계정에 저장 · ':'이 PC에만 저장 · '/);
  assert.match(read('src/features/office/OfficeView.tsx'), /useOfficeKit\(userId, shown \? access : null, charOpen\);/);
  const hook = read('src/features/office/ui/useOfficeKit.ts');
  assert.match(hook, /if \(!userId \|\| !allowed \|\| !canSave \|\| !read \|\| !save\)/, '명단 밖 · 개발용 앱 · 길이 없는 옛 실행 파일이면 붙지 않는다');
  assert.match(hook, /const PUSH_MS = 60_000, RECORDS_MS = 600_000;/);
});
