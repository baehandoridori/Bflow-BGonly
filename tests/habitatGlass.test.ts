import assert from 'node:assert/strict';
import { test, afterEach, type TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { officeTankFeed, schoolAt, tankPreference } from '../src/features/habitat/glass.ts';
import aquarium, { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS, type Swimmer } from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { officeRepo, practiceKey } from '../src/features/habitat/repository.ts';
import { fresh, SHARED_SEED } from '../src/features/habitat/world.ts';

const cleanup: (() => void)[] = [];
afterEach(() => { while (cleanup.length) cleanup.pop()!(); });

function browser(t: TestContext, electronAPI = {}) {
  const events = Object.assign(new EventTarget(), { electronAPI });
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) };
  for (const [key, value] of Object.entries({ window: events, localStorage: storage })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    cleanup.push(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
  let time = 0;
  t.mock.method(performance, 'now', () => time);
  return { events, data, elapse: () => { time += 3000; } };
}

function painted(name: string) {
  const w = fresh(aquarium, 'aquarium', SHARED_SEED);
  aquarium.act(w.state, { tool: 'paint', name, artist: '같은 이름', artistId: 'A', art: samples[0].art });
  return w;
}

test('공동 수조 응답이 비어도 같은 계정의 개인 연습장으로 넘어가지 않는다', async t => {
  const { data } = browser(t, { habitatRead: async () => ({ ok:true }) });
  data.set(practiceKey('aquarium', 'A'), JSON.stringify(painted('비공개')));
  const seen: (readonly Swimmer[])[] = [];
  cleanup.push(officeTankFeed('A', false, true)(fish => seen.push(fish)));
  await nextTurn();
  assert.deepEqual(seen, [[]]);
});

test('가구만 봐서는 공동 수조가 저장되지 않으며 첫 입장과 같은 물고기를 보여 준다', async t => {
  const { data, events } = browser(t);
  const seen: (readonly Swimmer[])[] = [];
  const stop = officeTankFeed('A', true, true)(fish => seen.push(fish));
  cleanup.push(stop);
  await nextTurn();
  assert.deepEqual(seen, [fresh(aquarium, 'aquarium', SHARED_SEED).state.fish]);
  assert.equal(data.size, 0);
  events.dispatchEvent(new Event('focus'));
  stop();
  events.dispatchEvent(new Event('online'));
  await nextTurn();
  assert.equal(seen.length, 1);
});

test('개인 연습은 내 계정과 현재 모드의 저장본만 읽으며 그림과 작가를 그대로 유지한다', async t => {
  const { data, events, elapse } = browser(t);
  tankPreference('A', true).write(false);
  assert.equal(tankPreference('A', true).read(), false);
  assert.equal(tankPreference('A', false).read(), true);
  assert.equal(tankPreference('B', true).read(), true);
  const key = practiceKey('aquarium', 'A', true);
  data.set(key, JSON.stringify(painted('내 그림')));
  data.set(practiceKey('aquarium', 'A'), JSON.stringify(painted('다른 모드')));
  data.set(practiceKey('aquarium', 'B', true), JSON.stringify(painted('다른 계정')));
  let fish: readonly Swimmer[] = [];
  const stop = officeTankFeed('A', true, false)(school => { fish = school; });
  cleanup.push(stop);
  await nextTurn();
  assert.equal(fish.at(-1)?.name, '내 그림');
  assert.equal(fish.at(-1)?.artistId, 'A');
  assert.deepEqual(fish.at(-1)?.art, samples[0].art);
  data.set(key, '손상');
  elapse();
  events.dispatchEvent(Object.assign(new Event('storage'), { key }));
  await nextTurn();
  assert.deepEqual(fish, []);
  assert.equal(data.get(key), '손상');
  tankPreference('A', true).write(true);
  assert.equal(tankPreference('A', true).read(), true);
});

test('다른 탭의 그림 등록과 방생을 따라가되 창을 떠나면 더 이상 읽지 않는다', async t => {
  const { data, events, elapse } = browser(t);
  const key = 'bflow.habitat.preview.v1.aquarium';
  const seen: (readonly Swimmer[])[] = [];
  const stop = officeTankFeed('A', true, true)(school => seen.push(school));
  cleanup.push(stop);
  await nextTurn();
  const w = painted('탭 공유');
  async function notify(revision: number) {
    elapse();
    data.set(key, JSON.stringify({ kind:'aquarium', revision, editor:'B', snapshot:JSON.stringify(w), savedAt:Date.now() }));
    events.dispatchEvent(Object.assign(new Event('storage'), { key }));
    await nextTurn();
  }
  await notify(1);
  assert.equal(seen.at(-1)?.at(-1)?.name, '탭 공유');
  aquarium.act(w.state, { tool:'release', id:w.state.serial });
  await notify(2);
  assert.equal(seen.at(-1)?.length, 21);
  stop();
  await notify(3);
  assert.equal(seen.length, 3);
});

test('사무실 IPC는 본인 계정으로만 읽고 퇴장 직후 저장, 권한 회수, 화면을 떠난 뒤 늦은 응답을 구별한다', async t => {
  const known = fresh(aquarium, 'aquarium', SHARED_SEED);
  let reply = { ok:true, value:{ revision:1, snapshot:known, kind:'aquarium', editor:'A', now:2, savedAt:2 } };
  let notify: (()=>void) | undefined, late: (()=>void) | undefined;
  let calls = 0;
  const { elapse } = browser(t, {
    onHabitatChanged: (cb:()=>void) => { notify = cb; return () => { notify = undefined; }; },
    habitatRead: (kind: string, who: string) => {
      assert.equal(kind, 'aquarium');
      assert.equal(who, 'A');
      calls++;
      if (calls === 3) return { ok:false, message:'권한 회수' };
      if (calls === 4) return new Promise(done => { late = () => done(reply); });
      return reply;
    },
    habitatSave: () => {
      reply = { ok:true, value:{ ...reply.value, revision:2, snapshot:painted('새 그림') } };
      return reply;
    },
  });
  const seen: (readonly Swimmer[])[] = [];
  const stop = officeTankFeed('A', false, true)(school => seen.push(school));
  cleanup.push(stop);
  await nextTurn();
  elapse();
  await officeRepo('aquarium', 'A').save(1, known);
  await nextTurn();
  assert.equal(seen.at(-1)?.at(-1)?.name, '새 그림');
  elapse();
  notify?.();
  await nextTurn();
  assert.deepEqual(seen.at(-1), []);
  elapse();
  notify?.();
  stop();
  late?.();
  await nextTurn();
  assert.equal(notify, undefined);
  assert.equal(calls, 4);
  assert.equal(seen.length, 3);
});

test('공동 돌고래 성장 시각만 계산하고 자동 번식이나 원본 수정은 하지 않는다', () => {
  const { state } = fresh(aquarium, 'aquarium', SHARED_SEED);
  const original = structuredClone(state);
  const dolphin = state.fish.find(f => f.kind === DOLPHIN)!;
  const before = schoolAt([dolphin], 100 * JUVENILE_TICKS - 1);
  assert.equal(before.nextMs, 1);
  const young = schoolAt([dolphin], 100 * JUVENILE_TICKS);
  assert.equal(young.school[0].age, JUVENILE_TICKS);
  assert.equal(young.nextMs, (ADULT_TICKS - JUVENILE_TICKS) * 100);
  const adults = schoolAt(state.fish, 1000 * 1000);
  assert.ok(adults.school.every(f => f.age === ADULT_TICKS));
  assert.equal(adults.school.length, state.fish.length);
  assert.equal(adults.nextMs, Infinity);
  assert.deepEqual(state, original);
});
