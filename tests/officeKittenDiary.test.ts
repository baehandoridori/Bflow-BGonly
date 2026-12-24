// 주니어 일기(src/features/office/cat/kittenDiary.ts): 어느 쪽이 보이나, 언제 발도장을 찍나, 정말 있었던 일만 적나, 이름과 물건을 모를 때의 글, 세는 말과 조사.
import assert from 'node:assert/strict';
import test from 'node:test';

import { kittenCounts, kittenPages } from '../src/features/office/cat/kittenDiary.ts';
import type { KittenPage } from '../src/features/office/cat/kittenDiary.ts';
import { OFFICE_CAT_GIFTS } from '../src/shared/officeCat.ts';
import type { OfficeCatDay, OfficeCatDiary } from '../src/shared/officeCat.ts';

const DAY = 86_400_000;
/** 2026-12-24(목) 한국 시각 h 시. */
const at = (h: number, m = 0): number => Date.UTC(2026, 11, 24, h - 9, m);
/** 그날에서 n 일 앞의 날 이름. */
const ago = (n: number): string => new Date(Date.UTC(2026, 11, 24) - n * DAY).toISOString().slice(0, 10);
const NAMES: Record<string, string> = { a: '가온', b: '나래' };
const pages = (days: OfficeCatDay[], given: Partial<Omit<OfficeCatDiary, 'days'>> & { met?: number | null } = {}): KittenPage[] =>
  kittenPages({ now: given.now ?? at(20), since: given.since === undefined ? days.map(([day]) => day).sort()[0] ?? null : given.since, days }, given.met === undefined ? at(12) - 40 * DAY : given.met, (id) => NAMES[id] ?? '', 'a');
const KINDS = ['pet', 'call', 'lap', 'gift', 'met', 'kid', 'ride', 'heli', 'dig', 'rod', 'cling', 'photo', 'drop', 'fix', 'riot', 'spill', 'mail'];

test('쪽: 상자가 열린 날이 늘 맨 앞이고, 그 뒤로는 지난 열나흘까지만 있다', () => {
  const days = Array.from({ length: 30 }, (_, i): OfficeCatDay => [ago(i), 'pet', 3, 'b', null]);
  assert.deepEqual(pages(days).map(({ day }) => day), [ago(40), ...Array.from({ length: 14 }, (_, i) => ago(13 - i))]);
  // 만나기 전의 날은 보이지 않고, 만난 날은 한 쪽뿐이다.
  const late = pages(days, { met: at(11) - 5 * DAY });
  assert.deepEqual(late.map(({ day }) => day), [5, 4, 3, 2, 1, 0].map(ago));
  assert.deepEqual([late[0].title, late[0].lines[0], late[0].done], ['12월 19일 주니어 일기', '상자가 열렸다. 밝았다.', true]);
  assert.ok(late[0].lines.includes('사람이 있었다. 가온 님이라고 했다.'), '연 사람은 나다');
  // 오늘 만났으면 첫 쪽 하나뿐이고, 이 PC 의 시계가 앞서 있어도 내일의 쪽은 없다.
  for (const met of [at(9), at(20) + 2 * DAY]) assert.deepEqual(pages(days, { met }).map(({ day }) => day), [ago(0)]);
});

test('쪽: 일기를 세기 시작하기 전의 날은 비워 두지 않고 아예 없다', () => {
  assert.deepEqual(pages([[ago(2), 'pet', 1, 'b', null]]).map(({ day }) => day), [40, 2, 1, 0].map(ago));
  assert.deepEqual(pages([], { since: null }).map(({ day }) => day), [40, 0].map(ago));
});

test('오늘은 저녁 여섯 시까지 쓰는 중이다: 발도장도 맺는 생각도 그 뒤에 온다', () => {
  const days: OfficeCatDay[] = [[ago(1), 'rod', 2, 'b', null], [ago(0), 'rod', 2, 'b', null]];
  const early = pages(days, { now: at(17, 59) }), late = pages(days, { now: at(18) });
  assert.deepEqual([early.at(-1)!.done, late.at(-1)!.done, early.at(-2)!.done], [false, true, true]);
  assert.deepEqual([early.at(-1)!.lines.length, late.at(-1)!.lines.length], [1, 2]);
  assert.deepEqual(late.at(-1)!.lines[0], early.at(-1)!.lines[0], '적어 둔 줄은 저녁에도 그대로다');
  assert.deepEqual(pages([[ago(1), 'rod', 1, 'b', null]], { now: at(9) }).at(-1)!.lines, ['아직 적을 것이 없다.', '조금 더 기다려 보겠다.']);
});

test('글: 갈래마다 이름과 물건을 몰라도 말이 되고, 어느 PC 에서나 같다', () => {
  for (const kind of [...KINDS, '모르는갈래']) for (const n of [1, 2, 20, 150]) for (const who of ['b', 'z', null]) for (const what of [null, 'mug', 'pot', 'drawn-3', 'constructor', '모르는것', '0', '7', '99']) {
    for (let back = 0; back < 6; back++) {
      const days: OfficeCatDay[] = [[ago(back), kind, n, who, what]], page = pages(days).find(({ day }) => day === ago(back))!, text = page.lines.join('\n');
      assert.deepEqual(page, pages(days).find(({ day }) => day === ago(back)));
      assert.doesNotMatch(text, /undefined|null|NaN|Object|모르는(?:것|갈래)|  /, `${kind} ${n} ${who} ${what}: ${text}`);
      if (who !== 'b') assert.doesNotMatch(text, / 님/, `${kind}: 이름을 모르면 부르지 않는다 — ${text}`);
      for (const line of page.lines) assert.ok(line.length <= 48 && /\.$/.test(line), line);
      assert.doesNotMatch(text, /승진|인턴|부장|과장|이사|사원|입사|회사/, '직급 이야기는 하지 않는다');
    }
  }
});

test('글: 방구의 주인은 이름을 적지 않는다', () => {
  for (let back = 0; back < 13; back++) assert.doesNotMatch(pages([[ago(back), 'dig', 2, 'b', null]]).find(({ day }) => day === ago(back))!.lines.join(''), /나래|가온/);
});

test('글: 그날 없던 일은 적지 않는다', () => {
  const told = (days: OfficeCatDay[], back = 3) => pages(days).find(({ day }) => day === ago(back))!.lines;
  assert.ok(told([[ago(3), 'photo', 1, 'b', null], [ago(2), 'cling', 4, 'b', null]]).every((line) => !/던지/.test(line)));
  // 떨어진 것이 없는 우당탕탕과 있는 우당탕탕.
  const riots = [0, 1, 2, 3, 4, 5].map((back) => [told([[ago(back), 'riot', 2, null, null]], back)[0], told([[ago(back), 'riot', 2, null, null], [ago(back), 'spill', 7, null, null]], back)[0]]);
  assert.ok(riots.some(([none]) => none.includes('아무것도 떨어지지 않았다')) && riots.every(([none]) => !/개 떨어졌다/.test(none)), JSON.stringify(riots));
  assert.ok(riots.some(([, some]) => some === '정대준이 우당탕탕을 두 번 했다. 물건이 일곱 개 떨어졌다.') && riots.every(([, some]) => !some.includes('아무것도')), JSON.stringify(riots));
  // 수가 0 인 줄은 없던 일이다.
  assert.ok(told([[ago(3), 'heli', 0, null, null], [ago(3), 'rod', 1, 'b', null]]).every((line) => !/날았다|떴다/.test(line)));
});

test('글: 무엇이 떨어진 이야기 바로 뒤에는 발뺌이 오고, 치운 이야기는 그 뒤에 온다', () => {
  for (let back = 0; back < 13; back++) {
    const { lines } = pages([[ago(back), 'drop', 3, 'b', 'mug'], [ago(back), 'fix', 2, 'a', null], [ago(back), 'pet', 1, null, null]]).find(({ day }) => day === ago(back))!;
    const fell = lines.findIndex((line) => /떨어/.test(line) && !/치웠다/.test(line)), alibi = lines.findIndex((line) => /^나는 (?:아니다|구경만 했다|그때 자고 있었다)\.$/.test(line)), fixed = lines.findIndex((line) => /치웠다|제자리에/.test(line));
    assert.ok(fell >= 0 && alibi === fell + 1 && fixed > alibi, JSON.stringify(lines));
  }
});

test('글: 한 쪽에 일은 셋까지, 끝에 생각 하나. 열사흘 동안 같은 생각이 없고 잇단 날에 같은 문장이 없다', () => {
  const all = pages(Array.from({ length: 14 }, (_, i) => KINDS.map((kind): OfficeCatDay => [ago(i), kind, 3, 'b', kind === 'gift' ? '2' : kind === 'drop' ? 'mug' : null])).flat()).slice(1);
  assert.equal(all.length, 14);
  for (const { lines } of all) assert.ok(lines.length >= 4 && lines.length <= 5, JSON.stringify(lines));
  assert.equal(new Set(all.slice(1).map(({ lines }) => lines.at(-1))).size, 13);
  for (const kind of KINDS.filter((one) => one !== 'spill')) {
    const run = pages(Array.from({ length: 14 }, (_, i): OfficeCatDay => [ago(i), kind, 3, 'b', kind === 'gift' ? '2' : kind === 'drop' ? 'mug' : null])).slice(1).map(({ lines }) => lines[0]);
    run.slice(1).forEach((line, i) => assert.notEqual(line, run[i], `${kind}: ${line}`));
  }
});

test('조용한 날: 평일과 주말의 글이 다르고, 그날도 생각은 적는다', () => {
  const quiet = pages([], { since: ago(13) }).slice(1);
  for (const { day, lines } of quiet) {
    const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    assert.equal(lines.length, 3);
    assert.equal(/주말/.test(lines[0]), weekend, `${day}: ${lines[0]}`);
  }
});

test('세는 말과 조사가 맞다', () => {
  assert.deepEqual([1, 4, 10, 11, 19, 20, 21, 30, 47, 99, 100, 999].map((n) => kittenCounts(n, '번')),
    ['한 번', '네 번', '열 번', '열한 번', '열아홉 번', '스무 번', '스물한 번', '서른 번', '마흔일곱 번', '아흔아홉 번', '백 번도 넘게', '백 번도 넘게']);
  // 선물 이름마다 조사가 받침에 맞는다.
  OFFICE_CAT_GIFTS.forEach(({ name }, gift) => {
    const ends = (name.charCodeAt(name.length - 1) - 0xac00) % 28 !== 0, seen = new Set<string>();
    for (let back = 0; back < 6; back++) seen.add(pages([[ago(back), 'gift', 1, 'b', String(gift)]]).find(({ day }) => day === ago(back))!.lines[0]);
    for (const line of seen) assert.ok(line.includes(`${name}${ends ? '을' : '를'} `), line);
  });
});
