// 시험용 인물(v1.161.0): 이 PC 의 화면에만 있는 가짜 사람. 진짜 무대(tests/helpers/officeStageHarness.ts)와 진짜 통로 잇기(officeLiveLink.ts) 사이에
// 끼워 놓고, 부르고 · 놀고 · 던지고 · 던져지고 · 끊기는 동안 **통로로 아무것도 나가지 않는지**와 사람들이 튀지 않는지를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeDeedAsk, OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveEvent, OfficeLiveMove } from '../src/shared/officeLive.ts';
import { OFFICE_DUMMY, OFFICE_DUMMY_NOTES, OfficeDummies, isOfficeDummy, officeDummyName, officeDummyPerson } from '../src/features/office/domain/officeDummies.ts';
import { officeHits } from '../src/features/office/domain/officeGrid.ts';
import { OfficeLiveLink } from '../src/features/office/domain/officeLiveLink.ts';
import type { OfficeActMenuState, OfficeMember } from '../src/features/office/render/OfficeStage.ts';

const D1 = 'office-dummy-1', D2 = 'office-dummy-2', D3 = 'office-dummy-3';
const TEAM: OfficeMember[] = [['u2', '장삐쭈'], ['u3', '허혜원']].map(([id, name]) => ({ id, name, desk: null, avatar: null }));

/** Timers moved by hand, one after the other. */
function clock() {
  let now = 0, serial = 0;
  const waiting = new Map<number, { run: () => void; at: number }>();
  return {
    waiting, now: () => now, set: (run: () => void, ms: number) => { waiting.set(++serial, { run, at: now + ms }); return serial; }, clear: (timer: unknown) => { waiting.delete(timer as number); },
    pass(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...waiting].filter(([, one]) => one.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; waiting.delete(next[0]); next[1].run();
      }
      now = end;
    },
  };
}

/** My screen: the stage, the line and the dummies between them, joined as useOfficeLive.tsx joins them. `sent` is all that leaves for the line. */
async function office(where: [number, number, 'D' | 'U' | 'L' | 'R'] = [6, 8.5, 'D'], plays = true) {
  const time = clock(), sent = { moves: [] as OfficeLiveMove[], deeds: [] as OfficeLiveDeed[], watches: 0 }, told: OfficeLiveDeed[] = [], notes: string[] = [], prompts: string[] = [], heard: OfficeLiveEvent[] = [], menus: OfficeActMenuState[] = [];
  let seed = 7, menu: OfficeActMenuState | null = null;
  const dummies = new OfficeDummies({ timers: time, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 });
  const link = new OfficeLiveLink({
    bridge: {
      watch: () => { sent.watches += 1; }, move: (move) => { sent.moves.push(move); }, deed: (deed) => { sent.deeds.push(deed); },
      send: async () => ({ ok: false, why: 'offline', message: '' }), read: async () => ({ ok: true, value: { day: '', lines: [] } }),
    }, me: { id: 'u1', name: '배한솔' }, nameOf: () => '', say: () => undefined, sceneSignal: () => undefined, newId: () => 'x', timers: time,
  });
  const build = async () => {
    const run = await runOfficeStage({
      myId: 'u1', members: TEAM, userName: '배한솔', nameOf: (id) => TEAM.find((one) => one.id === id)?.name, plays,
      onMove: (move) => { dummies.moved(move); link.moved(move); }, onDeed: (deed) => { told.push(deed); if (!dummies.deed(deed)) link.deed(deed); },
      onNotice: (text) => notes.push(text), onPrompt: (text) => prompts.push(text), onActMenu: (next) => { menu = next; if (next) menus.push(next); },
      onSpeechAway: (id, text) => { if (!dummies.spokeAway(id)) link.spokeAway(id, text); },
    });
    run.dev.place(...where); run.frames(2);
    const apply = run.stage.applyLive.bind(run.stage);
    run.stage.applyLive = (event) => { heard.push(event); apply(event); };
    return run;
  };
  const seat = { run: await build() };
  link.attach(dummies.attach(seat.run.stage));
  const pass = (seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 60; i++) { seat.run.frames(1); time.pass(1000 / 60); each?.(); } };
  const stats = () => seat.run.dev.stats(), one = (u: string) => stats().people.find(({ id }) => id === u)!;
  const press = (code: string) => { seat.run.key('keydown', { code }); seat.run.key('keyup', { code }); };
  /** Stand right beside them and pick this from the menu that F opens. */
  const ask = (u: string, a: OfficeDeedAsk) => {
    const { x, z } = one(u);
    const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [x + dx * 0.9, z + dz * 0.9]).find(([px, pz]) => !officeHits(seat.run.stage.dummyWorld()!.grid, px, pz) && stats().people.every((other) => other.id === u || Math.hypot(other.x - px, other.z - pz) > 1))!;
    seat.run.dev.place(free[0], free[1], 'D'); seat.run.frames(2);
    press('KeyF');
    assert.equal(menu?.u, u);
    press(`Digit${menu!.acts.indexOf(a) + 1}`);
  };
  /** The line is up, and these real people are in the office. */
  const real: Record<string, [number, number]> = {};
  const connect = (people: Record<string, [number, number]> = {}) => {
    Object.assign(real, people);
    link.settle({ live: true, ready: true, visible: true, owner: true, plays });
    link.hear({ t: 'status', on: true, pace: 'normal' });
    link.hear({ t: 'here', people: Object.entries(real).map(([u, [x, z]]) => ({ s: u.padEnd(8, '0'), u, at: { v: 1, x, z, k: 's', d: 'D' }, j: 1 })) });
  };
  const swap = async () => { link.attach(null); dummies.attach(null); seat.run.stage.dispose(); seat.run = await build(); link.attach(dummies.attach(seat.run.stage)); };
  return { seat, dummies, link, time, sent, told, notes, prompts, heard, menus, pass, stats, one, press, ask, connect, swap, get menu() { return menu; } };
}
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

test('이름 · 모습 · 칭호: 셋의 그림이 서로 다르고, 시험용이라는 표가 있다. 진짜 계정 id 는 시험용 인물이 아니다', () => {
  const [a, b, c] = [D1, D2, D3].map(officeDummyPerson);
  assert.deepEqual([a, b, c].map(({ name, title, dummy }) => [name, title, dummy]), [['더미 1', { text: '시험용', tone: 5 }, true], ['더미 2', { text: '시험용', tone: 5 }, true], ['더미 3', { text: '시험용', tone: 5 }, true]]);
  const looks = [a, b, c].map(({ avatar }) => avatar.D.data.join());
  assert.equal(new Set(looks).size, 3);
  assert.equal(officeDummyPerson(D1).avatar, a.avatar);
  for (const id of ['u1', 'office-dummy-4', 'office-dummy-1 ', '00000000-0000-4000-8000-000000000001']) { assert.equal(isOfficeDummy(id), false); assert.equal(officeDummyName(id), null); }
});

test('혼자여도 · 같이 있기가 꺼져 있어도 부른다: 내 곁에 서고 이름이 뜨고 돌아다닌다. 명단의 수에는 들지 않고, 보내면 사라지고, 통로로는 아무것도 나가지 않는다', async () => {
  const at = await office(), { dummies, pass, stats, one } = at;
  dummies.setCount(3); pass(0.1);
  const me = stats().me;
  assert.deepEqual(stats().people.map(({ id, name, as, plays }) => [id, name, as, plays]), [[D1, '더미 1', 'walk', true], [D2, '더미 2', 'walk', true], [D3, '더미 3', 'walk', true]]);
  for (const u of [D1, D2, D3]) { const far = apart(one(u), me); assert.ok(far >= 1.49 && far <= 2.51, `${u} ${far}`); }
  assert.deepEqual([stats().members.count, stats().members.desks], [2, []]);
  // 곁에 있는 동안에는 걷지 않는다. 멀어지면 돌아다닌다
  at.seat.run.dev.place(9.5, 4.5, 'D');
  const before = [D1, D2, D3].map((u) => ({ ...one(u) }));
  pass(20);
  assert.ok([D1, D2, D3].every((u, i) => apart(one(u), before[i]) > 0.5), '셋 다 자리를 옮겼다');
  dummies.setRoam(false); pass(3);
  assert.equal(at.time.waiting.size, 0, '가만히 서 있는 동안 도는 타이머가 없다');
  const still = [D1, D2, D3].map((u) => one(u).x);
  pass(12);
  assert.deepEqual([D1, D2, D3].map((u) => one(u).x), still);
  assert.equal(at.seat.run.asks(), false, '무대도 쉰다');
  dummies.setCount(1); pass(0.1);
  assert.deepEqual(stats().people.map(({ id }) => id), [D1]);
  dummies.setCount(0); pass(0.1);
  assert.deepEqual([stats().people, at.time.waiting.size, dummies.getState().count], [[], 0, 0]);
  assert.deepEqual([at.sent.moves, at.sent.deeds, at.sent.watches], [[], [], 0]);
});

test('내가 다가가 서면 걷지 않고 나를 본다', async () => {
  const at = await office(), { dummies, pass, one } = at;
  dummies.setCount(1); pass(0.1);
  const { x, z } = one(D1);
  at.seat.run.dev.place(x, z + 1.6, 'U'); pass(0.1);
  at.press('KeyW'); pass(0.1);   // 한 걸음 걷고 선다
  pass(14);
  assert.ok(apart(one(D1), { x, z }) < 0.05, '자리를 지킨다');
  assert.equal(at.seat.run.stage.dummyWorld()!.people.find(({ u }) => u === D1)!.dir, 'D');
});

test('F 로 하는 것 전부 — 진짜 사람이 곁에 있어도 통로로는 내 걸음만 나간다. 던져진 사람은 떨어진 자리에서 이어 살고 튀지 않는다', async () => {
  const at = await office(), { dummies, pass, one, stats, ask } = at;
  at.connect({ u2: [10.5, 8.5] }); dummies.setCount(2); pass(1);
  ask(D1, 'hi'); pass(1.2);
  assert.ok(at.notes.some((text) => /더미 1 ?님이 인사/.test(text)), `${at.notes}`);
  ask(D1, 'five'); pass(0.8);
  ask(D1, 'hand'); pass(0.2);
  assert.equal(stats().play.state, 'ask');
  pass(0.4);
  assert.deepEqual([stats().play.state, stats().play.who], ['hand', D1]);
  at.press('Escape'); pass(0.3);
  assert.equal(stats().play.state, 'none');
  ask(D1, 'lift'); pass(0.6);
  assert.deepEqual([stats().play.state, stats().play.who, one(D1).lift > 1], ['carry', D1, true]);
  at.seat.run.dev.place(4, 8.5, 'R'); pass(0.1);   // 앞이 트인 쪽
  at.press('KeyF');
  const thrown = at.told.at(-1);
  assert.ok(thrown?.k === 't' && thrown.to === D1);
  assert.deepEqual(thrown.near.map(([u]) => u), [D2], '시험용 인물을 던질 때 진짜 사람은 싣지 않는다');
  let last = { ...one(D1) }, jump = 0, landed: { x: number; z: number } | null = null;
  pass(12, () => {
    const now = one(D1);
    jump = Math.max(jump, apart(now, last)); last = { ...now };
    if (!landed && now.lift === 0 && now.roll === 0) landed = { x: now.x, z: now.z };
  });
  assert.ok(landed && apart(landed, { x: thrown.x, z: thrown.z }) > 1, '날아갔다');
  assert.ok(jump < 0.7, `한 장에 ${jump}칸`);
  // 다시 들었다 놓으면 내 곁에 선다
  dummies.setRoam(false); pass(2);
  ask(D1, 'lift'); pass(0.6);
  assert.equal(stats().play.state, 'carry');
  at.press('Escape'); pass(0.3);
  assert.ok(apart(one(D1), stats().me) < 1.1 && one(D1).lift === 0);
  assert.deepEqual(at.sent.deeds, []);
  assert.ok(at.sent.moves.length > 0, '내 걸음은 전처럼 나간다');
});

test('진짜 사람을 던질 때 둘레에 시험용 인물을 싣지 않는다(남의 화면에는 없다). 진짜 사람에게 한 일은 전처럼 통로로 나간다', async () => {
  const at = await office([6, 8.5, 'D']);
  at.connect({ u2: [7, 8.5], u3: [9, 8.5] }); at.dummies.setRoam(false); at.dummies.setCount(3); at.pass(0.2);
  at.ask('u2', 'lift');
  at.link.hear({ t: 'deed', u: 'u2', deed: { v: 1, k: 'y', a: 'lift', to: 'u1', ok: 1 } });
  at.pass(0.3);
  assert.deepEqual([at.stats().play.state, at.stats().play.who], ['carry', 'u2']);
  at.press('KeyF');
  const thrown = at.sent.deeds.at(-1);
  assert.deepEqual([at.sent.deeds.map(({ k }) => k), thrown?.k === 't' && thrown.near.map(([u]) => u)], [['a', 't'], ['u3']]);
});

test('나를 들어 던지기: 다가와 들고 걷다가 던진다. 둘레에는 다른 시험용 인물만 싣고, 통로로는 내 자리만 나간다', async () => {
  const at = await office();
  at.connect({ u2: [8.5, 8.5] }); at.dummies.setRoam(false); at.dummies.setCount(2); at.pass(0.5);
  at.dummies.order('throw');
  const states: string[] = [];
  at.pass(8, () => { const { state } = at.stats().play; if (states.at(-1) !== state) states.push(state); });
  assert.deepEqual(states, ['none', 'carried', 'tumble', 'none']);
  const thrown = at.heard.flatMap((event) => (event.t === 'deed' && event.deed.k === 't' ? [event.deed] : []));
  assert.equal(thrown.length, 1);
  assert.ok(thrown[0].to === 'u1' && thrown[0].near.every(([u]) => isOfficeDummy(u)));
  assert.ok(apart(at.stats().me, thrown[0]) > 1, '나도 날아갔다');
  assert.deepEqual(at.sent.deeds, []);
  assert.deepEqual(at.dummies.getState().note, '');
  const last = at.sent.moves.at(-1)!;
  assert.ok(apart(last, at.stats().me) < 0.05, '일어난 자리는 남들도 안다');
});

test('시켜 보기의 나머지: 손을 잡고 걷다가 놓는다 · 들려 있다가 Esc 로 내려온다(이동키로는 빠져나오지 않는다) · 인사 · 방구 · 담배 · 말하기. 모두 이 화면에만', async () => {
  const at = await office();
  at.connect(); at.dummies.setRoam(false); at.dummies.setCount(1); at.pass(0.5);
  at.dummies.order('hand');
  const states: string[] = [], start = { ...at.stats().me };
  at.pass(8, () => { const { state } = at.stats().play; if (states.at(-1) !== state) states.push(state); });
  assert.deepEqual(states, ['none', 'led', 'none']);
  assert.ok(apart(at.stats().me, start) > 0.5);
  at.dummies.order('throw');
  for (let i = 0; i < 40 && at.stats().play.state !== 'carried'; i++) at.pass(0.1);
  assert.equal(at.stats().play.state, 'carried');
  at.dummies.order('hand');
  assert.equal(at.dummies.getState().note, OFFICE_DUMMY_NOTES.busy);
  at.press('KeyD'); at.pass(0.5);
  assert.equal(at.stats().play.state, 'carried', '이동키로는 빠져나오지 않는다');
  at.press('Escape'); at.pass(6);
  assert.deepEqual([at.stats().play.state, at.heard.some((event) => event.t === 'deed' && event.deed.k === 't')], ['none', false], '내려왔으면 던지지 않는다');
  const deeds = () => at.heard.flatMap((event) => (event.t === 'deed' && event.u === D1 ? [event.deed.k === 'k' ? `k${event.deed.t}` : event.deed.k] : []));
  at.heard.length = 0;
  at.dummies.order('fart'); at.pass(0.2);
  assert.ok(at.stats().gas.live, '구름이 나왔다');
  at.dummies.order('smoke'); at.pass(0.2);
  assert.equal(at.stats().fire.burnt, 0, '담배로는 불이 붙지 않는다');
  for (const act of ['lighter', 'say', 'hi'] as const) { at.dummies.order(act); at.pass(0.2); }
  assert.deepEqual(deeds(), ['f', 'k40', 'r', 'a']);
  // 막 뀐 방구 곁에서 라이터를 켜면 방구가 탄다(v1.173.0) — 시험용 인물의 라이터 · 불은 이 PC 가 정하고 통로로 알리지 않는다(아래 sent.deeds).
  assert.ok(at.stats().fire.burnt > 0, '방구에 불이 붙었다');
  assert.ok(at.seat.run.texts('office-person-say').some(({ text }) => text === '안녕하세요, 시험용 인물이에요.'));
  assert.deepEqual(at.sent.deeds, []);
  assert.deepEqual(at.link.away.getState(), []);
});

test('담배와 칭호가 함께: 시킨 사람이 피우며 연기를 내고 들면 꺼진다. 내가 피우는 중에 불러도 통로로는 나가지 않고 진짜로 온 사람에게만 알린다. 이름 앞과 F 메뉴에 시험용이라고 뜬다', async () => {
  const at = await office(), kinds = () => at.sent.deeds.map((deed) => (deed.k === 'k' ? `k${deed.t > 0 ? Math.round(deed.t) : 0}` : deed.k));
  at.connect({ u2: [10.5, 8.5] }); at.dummies.setRoam(false); at.dummies.setCount(1); at.pass(0.5);
  at.dummies.order('smoke'); at.pass(1.5);
  assert.deepEqual([at.stats().smoke.others, at.stats().smoke.mine, at.stats().gas.live], [[D1], false, true]);
  assert.ok(at.seat.run.texts('office-person-say').some(({ text, shown }) => shown && text === '후우~'));
  assert.ok(at.seat.run.texts('office-person-name').some(({ text, shown }) => shown && text === '시험용더미 1'));
  assert.deepEqual(kinds(), []);
  at.press('KeyC'); at.pass(2);
  at.dummies.setCount(3); at.pass(0.5);
  assert.deepEqual(kinds(), ['k40'], '부른 사람은 새로 온 사람이 아니다');
  at.connect({ u3: [9.5, 8.5] }); at.pass(0.2);
  assert.deepEqual(kinds(), ['k40', 'k38']);
  at.ask(D1, 'lift'); at.pass(0.6);
  assert.deepEqual(at.menus.at(-1)?.title, { text: '시험용', tone: 5 });
  assert.deepEqual([at.stats().play.state, at.stats().smoke.others, at.stats().smoke.mine], ['carry', [], true], '들린 사람의 것만 꺼진다');
  at.press('Escape'); at.pass(0.3);
  at.dummies.order('throw');
  for (let i = 0; i < 60 && at.stats().play.state !== 'carried'; i++) at.pass(0.1);
  at.pass(0.1);
  assert.deepEqual([at.stats().play.state, at.stats().smoke.mine, kinds()], ['carried', false, ['k40', 'k38', 'k0']], '내가 들리면 내 것이 꺼지고, 남들도 안다');
});

test('장난 받지 않기를 켜 두었거나 앉아 있으면 거절되고, 까닭이 패널에 한 줄로 남는다', async () => {
  const at = await office([6, 8.5, 'D'], false);
  at.dummies.setCount(1); at.pass(0.2);
  at.dummies.order('throw'); at.pass(4);
  assert.deepEqual([at.stats().play.state, at.dummies.getState().note], ['none', OFFICE_DUMMY_NOTES.noPlay]);
  at.dummies.order('hi'); at.pass(0.2);
  assert.equal(at.dummies.getState().note, '');
  assert.deepEqual(at.sent.deeds, []);
});

test('통로가 끊겨 사람이 비워져도, 무대를 새로 세워도 그 자리에 그대로 있다. 다시 이어지면 진짜 사람과 함께 있다', async () => {
  const at = await office();
  at.connect({ u2: [10.5, 8.5] }); at.dummies.setCount(2); at.pass(12);
  const spots = () => [D1, D2].map((u) => ({ x: at.one(u).x, z: at.one(u).z }));
  at.dummies.setRoam(false); at.pass(2);
  const before = spots();
  at.link.hear({ t: 'status', on: false, pace: 'normal' }); at.pass(0.2);
  assert.deepEqual(at.stats().people.map(({ id }) => id), [D1, D2], '진짜 사람만 사라졌다');
  spots().forEach((spot, i) => assert.ok(apart(spot, before[i]) < 0.05));
  at.connect(); at.pass(0.2);
  assert.deepEqual(at.stats().people.map(({ id }) => id).sort(), [D1, D2, 'u2']);
  await at.swap(); at.pass(0.2);
  assert.deepEqual(at.stats().people.map(({ id, name }) => [id, name]).sort(), [[D1, '더미 1'], [D2, '더미 2'], ['u2', '장삐쭈']]);
  spots().forEach((spot, i) => assert.ok(apart(spot, before[i]) < 0.05));
  // 이어진 채로 다 보내도 진짜 사람은 남는다
  at.dummies.setCount(0); at.pass(0.2);
  assert.deepEqual(at.stats().people.map(({ id }) => id), ['u2']);
  assert.deepEqual(at.sent.deeds, []);
});

test('시험용 인물은 새로 온 사람이 아니다: 창문을 만진 뒤에 불러도 열린 창문을 알리지 않고, 진짜로 누가 오면 전처럼 한 번 알린다', async () => {
  const at = await office();
  at.dummies.setCount(1); at.pass(0.2); at.dummies.setCount(0); at.pass(0.2);   // 이어지기 전에 부르고 보낸 것은 흔적이 없다
  at.connect({ u2: [10.5, 8.5] });
  const vent = at.stats().gas.open, [id] = at.seat.run.deco.getState().deco.layout.wallItems.filter(({ kind }) => /window/.test(kind)).map((item) => item.id);
  assert.deepEqual(vent, []);
  assert.equal(at.seat.run.dev.toggleVent(id), true);
  at.seat.run.dev.fart(); at.pass(5);   // 무대의 시계가 3초 넘게 흐르게
  at.sent.deeds.length = 0;
  at.dummies.setCount(3); at.pass(0.5); at.dummies.setCount(0); at.pass(0.2); at.dummies.setCount(2); at.pass(0.2);
  assert.deepEqual(at.sent.deeds, []);
  at.connect({ u3: [9.5, 8.5] }); at.pass(0.2);
  assert.deepEqual(at.sent.deeds.map((deed) => (deed.k === 'n' ? deed.w : deed.k)), [[id]]);
});

test('창이 가려지면 하나도 돌지 않고 하던 것을 놓는다. 돌아오면 이어서 산다. 나가면(reset) 모두 사라진다', async () => {
  const at = await office();
  at.dummies.setCount(2); at.pass(0.2);
  at.dummies.order('throw');
  for (let i = 0; i < 40 && at.stats().play.state !== 'carried'; i++) at.pass(0.1);
  await at.seat.run.hide(true); at.dummies.setVisible(false);
  assert.deepEqual([at.time.waiting.size, at.stats().play.state], [0, 'none']);
  at.dummies.moved({ v: 1, x: 6, z: 8.5, k: 's', d: 'D' }); at.time.pass(60_000);
  assert.equal(at.time.waiting.size, 0);
  await at.seat.run.hide(false); at.dummies.setVisible(true);
  assert.equal(at.time.waiting.size, 2);
  at.pass(0.5);
  assert.deepEqual(at.stats().people.map(({ id }) => id), [D1, D2]);
  at.dummies.reset(); at.pass(0.1);
  assert.deepEqual([at.stats().people, at.time.waiting.size, at.dummies.getState()], [[], 0, { count: 0, roam: true, note: '' }]);
  assert.deepEqual(at.sent.deeds, []);
});

test('부른 사람이 없으면 모든 소식이 받은 그대로 지나가고, 되풀이 타이머 · 저장 · 서버가 없다. 단추는 패널의 맨 아래에만 있다', () => {
  const dummies = new OfficeDummies({ timers: clock() }), got: OfficeLiveEvent[] = [];
  const through = dummies.attach({ applyLive: (event) => { got.push(event); }, sayOf: () => undefined, liveSpot: () => ({ v: 1, x: 0, z: 0, k: 's', d: 'D' }), setDummies: () => assert.fail('부른 적이 없다'), dummyWorld: () => null })!;
  const events: OfficeLiveEvent[] = [{ t: 'status', on: true, pace: 'normal' }, { t: 'here', people: [] }, { t: 'online', ids: ['u2'] }, { t: 'status', on: false, pace: 'normal' }];
  for (const event of events) through.applyLive(event);
  assert.ok(got.length === events.length && got.every((event, i) => event === events[i]));
  for (const deed of [{ v: 1, k: 'k', t: 40 }, { v: 1, k: 'n', w: [] }, { v: 1, k: 'a', a: 'hi', to: 'u2' }] as OfficeLiveDeed[]) assert.equal(dummies.deed(deed), false);
  assert.equal(dummies.deed({ v: 1, k: 'l', to: D1 }), true, '보낸 뒤의 늦은 말도 통로로 가지 않는다');
  const read = (file: string) => readFileSync(`src/features/office/${file}`, 'utf8');
  assert.doesNotMatch(read('domain/officeDummies.ts'), /setInterval|localStorage|electronAPI|from 'three'|from 'react'/);
  assert.match(read('ui/OfficeTogetherPanel.tsx'), /\{meter\}\s+\{dummies\}\s+<\/aside>/);
  assert.equal(OFFICE_DUMMY.most, 3);
});
