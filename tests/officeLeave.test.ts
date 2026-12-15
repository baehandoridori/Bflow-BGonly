/** 사무실의 휴가 표시: 지금 자리에 없는 사람 고르기(domain/officeLeave.ts)와 자리 이름표에 붙이는 글(officeNames.ts 의 officeSeatLabelsLeave). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { OFFICE_HALF_DAY_HOUR, officeLeaveKept, officeLeaveNext, officeLeaveOf } from '../src/features/office/domain/officeLeave.ts';
import { officeSeatLabelsLeave } from '../src/features/office/domain/officeNames.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';

/** 한국 시각. */
const at = (time: string) => Date.parse(`${time}+09:00`);
const users = [{ id: 'u1', name: '배한솔' }, { id: 'u2', name: '장삐쭈' }, { id: 'u3', name: '허혜원' }];
const event = (name: string, type = '연차', startDate = '2026-12-16', endDate = startDate) => ({ name, type, startDate, endDate });
const leave = (events: ReturnType<typeof event>[], time = '2026-12-16T10:00:00', who = users) => Object.fromEntries(officeLeaveOf(events, who, at(time)));

test('휴가인 날은 처음과 끝 날을 넣어 센다 · 날은 한국의 날이다(PC 의 시간대와 상관없다)', () => {
  const trip = event('장삐쭈', '연차', '2026-12-15', '2026-12-17');
  assert.deepEqual(['2026-12-14T23:59:59', '2026-12-15T00:00:00', '2026-12-16T12:00:00', '2026-12-17T23:59:59', '2026-12-18T00:00:00'].map((time) => leave([trip], time).u2), [undefined, '휴가', '휴가', '휴가', undefined]);
});

test('휴가의 종류는 보이지 않는다: 반차가 아닌 것은 모두 휴가다', () => {
  for (const type of ['연차', '대체휴가', '특별휴가', '처음 보는 것', '']) assert.deepEqual(leave([event('장삐쭈', type)]), { u2: '휴가' }, type);
});

test('반차는 자리에 없는 반나절에만: 14시 앞은 오전 반차, 14시부터 오후 반차 · 같은 날 종일이 있으면 종일이 이긴다', () => {
  const half = [event('장삐쭈', '오전반차'), event('허혜원', '오후반차')];
  assert.equal(OFFICE_HALF_DAY_HOUR, 14);
  assert.deepEqual(leave(half, '2026-12-16T13:59:59'), { u2: '오전 반차' });
  assert.deepEqual(leave(half, '2026-12-16T14:00:00'), { u3: '오후 반차' });
  for (const both of [[event('장삐쭈', '오전반차'), event('장삐쭈')], [event('장삐쭈'), event('장삐쭈', '오전반차')]]) assert.deepEqual(leave(both), { u2: '휴가' });
});

test('이름이 꼭 같은 한 사람에게만 단다: 한글의 적는 법과 앞뒤 빈칸만 봐주고, 비슷한 이름 · 같은 이름 둘 · 모르는 이름에는 달지 않는다', () => {
  assert.deepEqual(leave([event(' 장삐쭈 '.normalize('NFD')), event('배한솔')]), { u2: '휴가', u1: '휴가' }, '나도 같다');
  for (const name of ['장삐', '장 삐쭈', '장삐쭈2', '모르는 사람', '']) assert.deepEqual(leave([event(name)]), {}, name);
  assert.deepEqual(leave([event('장삐쭈'), event('허혜원')], undefined, [...users, { id: 'u4', name: '장삐쭈' }, { id: 'u5', name: ' ' }]), { u3: '휴가' });
  assert.deepEqual(leave([{ ...event('장삐쭈'), name: null as never }]), {}, '어긋난 줄은 넘긴다');
});

test('다음에 다시 볼 때: 14시나 자정 가운데 먼저 오는 것 · 늘 앞으로 간다', () => {
  for (const [time, next] of [['2026-12-16T00:00:00', 14], ['2026-12-16T13:30:00', 0.5], ['2026-12-16T14:00:00', 10], ['2026-12-16T23:59:59', 1 / 3600]] as const) assert.equal(officeLeaveNext(at(time)), Math.round(next * 3_600_000), time);
});

test('달라진 것이 없으면 같은 객체다', () => {
  const one = officeLeaveOf([event('장삐쭈')], users, at('2026-12-16T10:00:00'));
  assert.equal(officeLeaveKept(one, new Map(one)), one);
  for (const next of [new Map(), new Map([['u2', '오전 반차']]), new Map([['u3', '휴가']])]) assert.equal(officeLeaveKept(one, next), next);
});

test('자리 이름표: 휴가인 사람의 의자에만 팻말의 글이 붙고, 붙일 것이 없으면 받은 목록 그대로다', () => {
  const chair = (id: string, owner?: string): OfficeProp => ({ id, kind: 'chair', x: 0, z: 0, rot: 0, ...(owner ? { seat: { owner } } : {}) } as OfficeProp);
  const props = [chair('c1', 'u1'), chair('c2', 'u2'), chair('c3')], label = (id: string, text: string) => ({ id, x: 0, z: 0, text, mine: id === 'c1' });
  const labels = [label('c1', '배한솔'), label('c2', '삐쭈 자리'), label('c3', '회의 의자')];
  assert.equal(officeSeatLabelsLeave(labels, props, new Map()), labels);
  assert.equal(officeSeatLabelsLeave(labels, props, new Map([['u3', '휴가']])), labels, '자리가 없는 사람');
  const next = officeSeatLabelsLeave(labels, props, new Map([['u1', '오전 반차'], ['u2', '휴가']]));
  assert.deepEqual(next.map((one) => one.text), ['배한솔 · 오전 반차', '삐쭈 자리 · 휴가', '회의 의자']);
  assert.equal(next[2], labels[2]);
  assert.deepEqual(labels.map((one) => one.text), ['배한솔', '삐쭈 자리', '회의 의자'], '받은 것은 건드리지 않는다');
});

test('읽는 때: 사무실이 열려 있고 휴가가 연동된 동안에만, 되풀이해 묻는 시계는 없다', () => {
  const hook = readFileSync('src/features/office/useOfficeLeave.ts', 'utf8');
  assert.match(hook, /useAppStore\(\(s\) => s\.vacationConnected\) && on/);
  assert.match(hook, /if \(!active\) return undefined;/);
  assert.doesNotMatch(hook, /setInterval/);
  assert.match(hook, /window\.setTimeout\(look, officeLeaveNext\(now\) \+ 1_000\)/);
});
