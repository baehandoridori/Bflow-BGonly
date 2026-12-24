import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import {
  OFFICE_CAT_ACTS, OFFICE_CAT_LOAD, OFFICE_CAT_NAME, OFFICE_CAT_POINTS, OFFICE_CAT_STAGES, OFFICE_CAT_TUNE, OFFICE_KITTEN_ACTS, OFFICE_KITTEN_NAME, officeCatCalled, officeCatLater, officeCatStage, officeKittenCalled, parseOfficeCatRead,
  parseOfficeCatTune,
} from '../src/shared/officeCat.ts';

const NOW = Date.UTC(2026, 11, 23, 3), base = { v: 1, k: 'd', a: 'pet', c: 0, n: NOW, t: NOW, r: 7, x: 3.5, z: 2.25 };

test('고양이 소식: 아는 칸만 남기고, 하나라도 어긋나면 버린다', () => {
  assert.deepEqual(parseOfficeDeed({ ...base, s: 'link-1', odd: 1 }), base);
  assert.deepEqual(parseOfficeDeed({ ...base, x: 3.501234, y: 0, to: [1.005, 2] }), { ...base, to: [1, 2] });
  for (const a of OFFICE_CAT_ACTS) assert.ok(parseOfficeDeed({ ...base, a }), a);
  for (const bad of [
    { a: 'fly' }, { c: 2 }, { c: '1' }, { a: 'crash', c: 1 }, { a: 'heli' }, { j: [1] }, { j: [1, 9999] }, { n: 5 }, { t: 1.5 }, { t: NaN }, { r: -1 }, { r: 2 ** 33 }, { x: 99999 }, { x: '3' }, { z: null }, { y: -1 }, { y: 9 }, { to: [1] }, { to: [1, 'a'] }, { l: 0 }, { l: 6 }, { p: '' }, { p: 'x'.repeat(57) },
    { g: 8 }, { w: -1 }, { w: 3601 }, { m: 10 }, { i: 100 }, { of: 'x' }, { of: [['a', 'mug', 0]] }, { of: Array.from({ length: OFFICE_CAT_LOAD.drop + 1 }, (_, i) => ['a', 'mug', i, 0]) }, { of: [['a', 'mug', 0, 0], ['a', 'mug', 0, 0]] },
    { again: 1 }, { again: 2, u: 'a' }, { u: 'x'.repeat(65) },
  ]) assert.equal(parseOfficeDeed({ ...base, ...bad }), null, JSON.stringify(bad));
  assert.deepEqual(parseOfficeDeed({ ...base, u: 'user-a', again: 1 }), { ...base, u: 'user-a', again: 1 });
  assert.equal('u' in (parseOfficeDeed({ ...base, u: 'user-b' }) ?? {}), false, '다시 알리는 것이 아니면 처음 한 사람은 보낸 사람이다');
});

test('고양이 소식: 방구 묻기와 자리 뺏기도 같은 칸에 담긴다', () => {
  const near = { ...base, y: 0.48 };
  assert.deepEqual(parseOfficeDeed({ ...base, a: 'bury', to: [4.504, 2] }), { ...base, a: 'bury', to: [4.5, 2] });
  assert.deepEqual(parseOfficeDeed({ ...base, a: 'seat', p: 'chair-1', w: 180, to: [9, 9] }), { ...base, a: 'seat', p: 'chair-1', w: 180, to: [9, 9] });
  assert.deepEqual(parseOfficeDeed({ ...near, a: 'seat', p: 'chair-1', m: 1, w: 20, to: [3, 3] }), { ...near, a: 'seat', p: 'chair-1', m: 1, w: 20, to: [3, 3] });
});

test('고양이 소식: 아기 고양이(번호 1)에게 하는 일과, 두 마리가 서로의 자리를 아는 칸', () => {
  const kid = { ...base, c: 1 };
  for (const a of OFFICE_KITTEN_ACTS) assert.deepEqual(parseOfficeDeed({ ...kid, a, j: [2.004, 3] }), { ...kid, a, j: [2, 3] }, a);
  assert.deepEqual(parseOfficeDeed({ ...kid, a: 'heli', i: 3, y: 0.8 }), { ...kid, a: 'heli', i: 3, y: 0.8 });
  assert.deepEqual(parseOfficeDeed({ ...base, a: 'swing', to: [4, 2], g: 2, i: 5, j: [1, 1] }), { ...base, a: 'swing', to: [4, 2], g: 2, i: 5, j: [1, 1] });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'd', a: 'kpat', x: 1 }), { v: 1, k: 'd', a: 'kpat' });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'd', a: 'cast', t: NOW, g: 1, to: [3.111, 4] }), { v: 1, k: 'd', a: 'cast', t: NOW, g: 1, to: [3.11, 4] });
  for (const bad of [{ g: 3 }, { g: undefined }, { t: 3 }, { to: undefined }, { to: ['a', 1] }]) assert.equal(parseOfficeDeed({ v: 1, k: 'd', a: 'cast', t: NOW, g: 1, to: [3, 4], ...bad }), null, JSON.stringify(bad));
});

test('고양이 소식: v1.192.0 까지의 앱은 새 것을 조용히 버리고, 아는 것은 새 칸만 떼고 읽는다', () => {
  // The reader as it was released with the cat (v1.186.0–v1.192.0): only cat 0, only what it knew.
  const known = ['pet', 'enough', 'call', 'visit', 'greet', 'gift', 'took', 'lap', 'lift', 'sit', 'crash', 'bury', 'seat'], notes = ['pat', 'tune', 'tidy', 'drop'];
  assert.deepEqual(OFFICE_CAT_ACTS.slice(0, known.length), known, '새 짓은 뒤에 더한다');
  for (const a of OFFICE_CAT_ACTS.slice(known.length)) assert.ok(!notes.includes(a), a);
  for (const a of ['kpat', 'cast']) assert.ok(!known.includes(a) && !notes.includes(a), a);
  for (const a of OFFICE_KITTEN_ACTS) assert.equal((parseOfficeDeed({ ...base, c: 1, a }) as { c: number }).c, 1, '번호가 1 이면 옛 앱은 버린다');
});

test('고양이 소식: 기준점이 아닌 넷', () => {
  const of = [['user-a', 'mug', 0, 1], ['user-b', 'pot', -2, 3]], head = { v: 1, k: 'd' };
  assert.deepEqual(parseOfficeDeed({ ...head, a: 'pat', x: 1 }), { ...head, a: 'pat' });
  assert.deepEqual(parseOfficeDeed({ ...head, a: 'drop', t: NOW, r: 3, of }), { ...head, a: 'drop', t: NOW, r: 3, of });
  assert.deepEqual(parseOfficeDeed({ ...head, a: 'tidy', of }), { ...head, a: 'tidy', of });
  assert.deepEqual(parseOfficeDeed({ ...head, a: 'tune', m: [0, 1, 2, 4] }), { ...head, a: 'tune', m: [0, 1, 2, 4] });
  for (const bad of [{ a: 'drop', t: NOW, r: 3, of: [] }, { a: 'drop', t: 1, r: 3, of }, { a: 'tidy' }, { a: 'tidy', of: [] }, { a: 'tune', m: [0, 1, 2] }, { a: 'tune', m: [0, 1, 2, 5] }]) assert.equal(parseOfficeDeed({ ...head, ...bad }), null, JSON.stringify(bad));
});

test('고양이 소식: 가장 큰 것도 한 소식의 한도(1,500자) 안이다', () => {
  const long = '한'.repeat(64), of = Array.from({ length: OFFICE_CAT_LOAD.tidy }, (_, i) => ['fcc4b438-2696-4e88-a03f-d6f34e73e08f', 'item-with-a-long-name', -40 + i, 12]);
  const crash = { ...base, a: 'crash', x: -999.99, z: -999.99, y: 2.25, to: [-999.99, -999.99], j: [-999.99, -999.99], l: 5, p: long.slice(0, 56), of: of.slice(0, OFFICE_CAT_LOAD.drop), g: 7, w: 3600, m: 9, i: 99, u: long, again: 1, r: 0xffffffff };
  for (const deed of [crash, { v: 1, k: 'd', a: 'tidy', of }]) {
    assert.ok(parseOfficeDeed(deed), deed.a);
    assert.ok(JSON.stringify({ ...deed, s: 'x'.repeat(24) }).length < 1500, `${deed.a} ${JSON.stringify(deed).length}`);
  }
});

test('고양이 소식: 옛 앱은 모르는 글자를 조용히 버린다', () => {
  // The switch of the released readers ends in `default: return null` (officeDeed.ts); no released letter is a 'd'.
  const code = readFileSync(new URL('../src/shared/officeDeed.ts', import.meta.url), 'utf8');
  assert.match(code, /default: return null;/);
  assert.equal(code.match(/case 'd':/g)?.length, 1);
  assert.equal(existsSync(new URL('../src/shared/officeCat.ts', import.meta.url)), true);
});

test('받는 규칙: 도착한 차례와 상관없이 늘 같은 하나가 이긴다', () => {
  const list = [{ n: 5, u: 'b', r: 1 }, { n: 5, u: 'a', r: 9 }, { n: 5, u: 'a', r: 2 }, { n: 4, u: 'a', r: 0 }, { n: 5, u: 'c', r: 0 }];
  const win = (order: typeof list) => order.reduce((top, one) => (officeCatLater(one, top) ? one : top));
  for (let i = 0; i < 60; i++) assert.deepEqual(win(list.slice().sort((a, b) => ((a.n * 7 + a.r * 13 + i * 31) % 11) - ((b.n * 5 + b.r * 17 + i * 29) % 11))), { n: 5, u: 'a', r: 2 });
  assert.equal(officeCatLater(list[0], list[0]), false, '같은 소식은 다시 이기지 않는다');
});

test('사이 다섯: 점수의 문턱', () => {
  assert.equal(OFFICE_CAT_STAGES.length, 5);
  assert.deepEqual(OFFICE_CAT_STAGES.map((one) => one.points), [0, 5, 25, 60, 120]);
  for (const [points, stage] of [[0, 1], [4, 1], [5, 2], [24, 2], [25, 3], [59, 3], [60, 4], [119, 4], [120, 5], [9999, 5]]) assert.equal(officeCatStage(points), stage, String(points));
  assert.equal(OFFICE_CAT_POINTS.day, 10);
});

test('이름 부르기: 정대준 · 대준은 부른 것이고, 주니어는 아니다', () => {
  for (const text of [OFFICE_CAT_NAME, '대준아', '대준!', '우리 대준이 어디 있어', '정대준 이리 와']) assert.equal(officeCatCalled(text), true, text);
  for (const text of ['', '주니어', '정대준주니어', '정대준 주니어 어디 있어', '대준주니어야', '안녕하세요', '대 준비 끝']) assert.equal(officeCatCalled(text), false, text);
  assert.equal(officeCatCalled('대준아 주니어 어디 갔어?'), true, '둘을 함께 불러도 대준은 부른 것이다');
  for (const text of [OFFICE_KITTEN_NAME, '주니어야', '대준아 주니어 어디 갔어?']) assert.equal(officeKittenCalled(text), true, text);
  for (const text of ['', OFFICE_CAT_NAME, '대준아']) assert.equal(officeKittenCalled(text), false, text);
});

test('조절판과 서버의 답을 읽는다', () => {
  assert.deepEqual(OFFICE_CAT_TUNE, [3, 3, 3, 2]);
  for (const bad of [null, [1, 2, 3], [1, 2, 3, 5], [1, 2, 3, 1.5], 'x']) assert.equal(parseOfficeCatTune(bad), null);
  const me = { points: 12, warm: 3.5, today: [1, 0, 0, 0], gifts: [0, 0, 0, 1, 0, 0, 0, 0] }, read = { now: NOW, me, best: 9, top: [{ id: 'a', warm: 9, name: 'x' }], used: 2, usedAt: NOW - 5, spilled: 14, tune: [3, 3, 3, 2] };
  assert.deepEqual(parseOfficeCatRead(read), { ...read, top: [{ id: 'a', warm: 9 }] });
  assert.deepEqual(parseOfficeCatRead({ ...read, usedAt: null })?.usedAt, null);
  for (const bad of [{ now: 0 }, { me: null }, { me: { ...me, today: [1] } }, { me: { ...me, gifts: [1] } }, { top: 'x' }, { top: [{ id: '' }] }, { used: 100 }, { usedAt: 4 }, { spilled: -1 }, { tune: [9, 9, 9, 9] }, { best: NaN }]) assert.equal(parseOfficeCatRead({ ...read, ...bad }), null, JSON.stringify(bad));
});
