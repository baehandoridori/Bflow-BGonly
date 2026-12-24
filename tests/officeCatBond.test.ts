import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeCatDone, OfficeCatMe, OfficeCatRead } from '../src/shared/officeCat.ts';
import { CAT_SAVE, CatBond, catGiftNext } from '../src/features/office/cat/catBond.ts';

const DAY = 86_400_000, NONE: OfficeCatMe = { points: 0, warm: 0, today: [0, 0, 0, 0], gifts: [0, 0, 0, 0, 0, 0, 0, 0] };

/** The server's way of counting (office_session_cat_add): what is counted today has a limit, and a day gives at most ten points. */
function counted(me: OfficeCatMe, done: OfficeCatDone): OfficeCatMe {
  const each = [1, 1, 2, 2], most = [5, 2, 1, 1], add = [done.pet, done.call, done.got.length, done.lap], next = me.today.map((was, i) => Math.min(most[i], was + add[i]));
  const sum = (list: number[]) => Math.min(10, list.reduce((all, many, i) => all + many * each[i], 0)), more = sum(next) - sum(me.today), gifts = me.gifts.slice();
  if (next[2] > me.today[2]) gifts[done.got[0]]++;
  return { points: me.points + more, warm: me.warm + more, today: next, gifts, ...(me.met === undefined ? {} : { met: me.met }) };
}
function place(options: { dead?: boolean } = {}) {
  const state = { now: Date.UTC(2026, 11, 23, 3), me: NONE, dead: options.dead ?? false, adds: [] as OfficeCatDone[], reads: 0 };
  const bond = new CatBond({
    now: () => state.now,
    read: async () => { state.reads++; return state.dead ? null : ({ now: state.now, me: state.me, best: 20, top: [{ id: 'user-b', warm: 20 }], used: 0, usedAt: null, spilled: 0, tune: [3, 3, 3, 2] } satisfies OfficeCatRead); },
    add: async (done) => { state.adds.push(done); if (state.dead) return null; state.me = counted(state.me, done); return state.me; },
  });
  return { state, bond };
}

test('기억: 하루의 몫만큼만 오르고, 이 PC 의 셈과 서버의 셈이 같다', async () => {
  const { state, bond } = place();
  await bond.load();
  assert.equal(bond.state, 'ready');
  for (let i = 0; i < 9; i++) bond.earn('pet');
  assert.equal(bond.points, 5);
  bond.earn('call'); bond.earn('call'); bond.earn('call');
  assert.equal(bond.points, 7);
  bond.earn('gift', 3); bond.earn('gift', 5);
  assert.equal(bond.points, 9); assert.deepEqual(bond.gifts, [0, 0, 0, 1, 0, 0, 0, 0]); assert.equal(bond.given, true);
  bond.earn('lap');
  assert.equal(bond.points, 10, '하루에 열까지');
  await bond.flush(true);
  assert.equal(state.me.points, 10); assert.deepEqual(state.me.gifts, [...bond.gifts]); assert.equal(bond.points, 10);
  // The next day it goes up again.
  state.now += DAY; state.me = { ...state.me, today: [0, 0, 0, 0] };
  bond.earn('pet');
  assert.equal(bond.points, 11); assert.equal(bond.given, false);
});

test('기억: 저장은 1분에 한 번으로 모으고, 답이 오는 사이에 한 일도 사라지지 않는다', async () => {
  const { state, bond } = place();
  await bond.load();
  bond.earn('pet');
  await bond.flush();
  assert.equal(state.adds.length, 1);
  bond.earn('pet'); bond.earn('call');
  await bond.flush();
  assert.equal(state.adds.length, 1, '1분이 안 됐다');
  state.now += CAT_SAVE;
  const going = bond.flush();
  bond.earn('pet');
  await going;
  assert.deepEqual(state.adds[1], { pet: 1, call: 1, lap: 0, got: [] });
  assert.equal(bond.points, 4, '보내는 사이의 쓰다듬기까지');
  state.now += CAT_SAVE;
  await bond.flush();
  assert.equal(state.me.points, 4);
  await bond.flush(true);
  assert.equal(state.adds.length, 3, '보낼 것이 없으면 부르지 않는다');
});

test('기억: 서버를 부르지 못하면 모아 두었다가 다음에 함께 보낸다', async () => {
  const { state, bond } = place({ dead: true });
  await bond.load();
  assert.equal(bond.state, 'off');
  bond.earn('pet'); bond.earn('gift', 2);
  assert.equal(bond.points, 3, '화면의 셈은 그대로 간다');
  await bond.flush(true);
  bond.earn('pet');
  state.dead = false;
  await bond.flush(true);
  assert.deepEqual(state.adds[1], { pet: 2, call: 0, lap: 0, got: [2] });
  assert.equal(state.me.points, 4);
  await bond.load();
  assert.equal(bond.state, 'ready'); assert.equal(bond.points, 4);
});

test('기억: 점수가 없는 일(일기에만 적힌다)은 화면의 셈을 바꾸지 않고, 모여서 함께 가며, 헬리콥터는 가장 많이 모인 때만 남는다', async () => {
  const { state, bond } = place();
  await bond.load();
  let heard = 0;
  bond.onChange = () => { heard++; };
  bond.note('kid'); bond.note('kid'); bond.note('heli', 2); bond.note('heli', 5); bond.note('heli', 3); bond.note('dig');
  assert.equal(bond.points, 0); assert.equal(heard, 0);
  await bond.flush();
  assert.deepEqual(state.adds, [{ pet: 0, call: 0, lap: 0, got: [], did: { kid: 2, heli: 5, dig: 1 } }]);
  // What was not sent goes with the next one; the server takes at most a hundred at a time.
  state.dead = true;
  for (let i = 0; i < 70; i++) bond.note('rod');
  await bond.flush(true);
  for (let i = 0; i < 70; i++) bond.note('rod');
  bond.note('heli', 4);
  state.dead = false;
  await bond.flush(true);
  assert.deepEqual(state.adds[2].did, { rod: 100, heli: 4 });
  await bond.flush(true);
  assert.equal(state.adds.length, 3);
});

test('기억: 아기 고양이를 만난 때는 한 번만 실리고, 서버가 아는 것이 맞다', async () => {
  const { state, bond } = place(), first = state.now;
  assert.equal(bond.met, null);
  state.me = { ...NONE, met: null };
  await bond.load();
  assert.equal(bond.met, null);
  state.dead = true;
  bond.meet();
  assert.equal(bond.met, first);
  state.now += 1000;
  bond.meet();
  assert.equal(bond.met, first, '두 번째는 아무 일도 아니다');
  await bond.flush(true);
  assert.equal(state.adds[0].met, true);
  state.dead = false;
  // The server does not know yet, and this PC still means to tell it.
  await bond.load();
  assert.equal(bond.met, first);
  state.me = { ...NONE, met: first + 77 };
  await bond.flush(true);
  assert.equal(state.adds[1].met, true);
  assert.equal(bond.met, first + 77, '서버가 적은 때');
  bond.meet(); await bond.flush(true);
  assert.equal(state.adds.length, 2);
  // Forgotten on the server (someone cleared it) means not met; a server without the column says nothing about it.
  state.me = { ...NONE, met: null };
  await bond.load();
  assert.equal(bond.met, null);
  bond.meet();
  state.me = NONE;
  await bond.flush(true);
  assert.equal(bond.met, state.now, '그 칸이 없는 서버면 이 PC 가 아는 대로');
  bond.earn('pet');
  assert.equal(bond.met, state.now, '쓰다듬어도 그대로');
});

test('기억: 겹쳐 읽어도 한 번만 부르고, 가장 큰 정에 견준 몫을 안다', async () => {
  const { state, bond } = place();
  let heard = 0;
  bond.onChange = () => { heard++; };
  state.me = { ...NONE, points: 30, warm: 5 };
  await Promise.all([bond.load(), bond.load(), bond.load()]);
  assert.equal(state.reads, 1); assert.ok(heard > 0);
  assert.equal(bond.stage, 3); assert.equal(bond.warm, 0.25); assert.deepEqual(bond.top, [{ id: 'user-b', warm: 20 }]);
});

test('선물: 없는 것부터, 다 있으면 적은 것부터', () => {
  assert.equal(catGiftNext([1, 1, 0, 1, 1, 1, 1, 1], 0.99), 2);
  assert.equal(catGiftNext([0, 0, 0, 0, 0, 0, 0, 0], 0), 0); assert.equal(catGiftNext([0, 0, 0, 0, 0, 0, 0, 0], 0.999), 7);
  assert.equal(catGiftNext([3, 2, 3, 2, 3, 3, 3, 3], 0.9), 3);
});
