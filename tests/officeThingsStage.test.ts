// 사무실 v1.162.0: 책상 물건 들기 · 던지기 — 진짜 무대 셋을 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 서로의 소식을 주고받게 한다. 집기 · 걷기 ·
// 던지기 · 제자리가 세 화면에서 같은 모습인지, 나간 물건이 없으면 무대가 예전과 같이 쉬는지를 본다. 셈은 tests/officeThings.test.ts, 그림은 앱 엔진에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { officeBytesToBase64, officeDeskFinePack } from '../src/shared/officeArt.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThingKey } from '../src/shared/officeDeed.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { OFFICE_THINGS, officeThingId } from '../src/features/office/domain/officeThings.ts';
import type { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';

/** u1 의 책상은 p-6(2~4, 4~5 의 위쪽), u2 의 책상은 p-8, u3 은 p-9. */
const LAYOUT: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => { const owner = ({ 'p-12': 'u1', 'p-14': 'u2', 'p-15': 'u3' } as Record<string, string>)[prop.id]; return owner ? { ...prop, seat: { owner } } : prop; }) };
const FINE = officeDeskFinePack({ w: 64, h: 64, data: new Uint8Array(64 * 64 * 4).fill(255) });
const MUG: OfficeThingKey = ['u2', 'mug', -8, 4], POT: OfficeThingKey = ['u2', 'pot', 6, 4], DRAWN: OfficeThingKey = ['u3', 'drawn-1', 0, 4], MINE: OfficeThingKey = ['u1', 'mug', 0, 4];
const TEAM: OfficeMember[] = [
  { id: 'u1', name: '배한솔', desk: { items: [{ kind: 'mug', x: 0, z: 4 }] }, avatar: null },
  { id: 'u2', name: '장삐쭈', desk: { items: [{ kind: 'mug', x: -8, z: 4 }, { kind: 'pot', x: 6, z: 4 }, { kind: 'mug', x: -8, z: 4 }] }, avatar: null },
  { id: 'u3', name: '허혜원', desk: { items: [{ kind: 'drawn-1', x: 0, z: 4 }], arts: [{ id: 'drawn-1', data: officeBytesToBase64(new Uint8ClampedArray(16 * 16 * 4).fill(255)), ...(FINE ? { fine: FINE } : {}) }] }, avatar: null },
];
interface End { u: string; run: OfficeStageRun; moves: OfficeLiveMove[]; deeds: OfficeLiveDeed[]; told: OfficeLiveDeed[]; saved: unknown[][]; notes: string[]; prompts: string[]; said: string[]; changed: number; desk: OfficeDeskStore; deco: OfficeDecoStore }

async function team(where: Record<string, [number, number, 'D' | 'U' | 'L' | 'R']>, { members = TEAM, may = true, plays = {} as Record<string, boolean> } = {}) {
  const ends: End[] = [];
  for (const u of Object.keys(where)) {
    const own = members.find((one) => one.id === u)?.desk, end: End = { u, moves: [], deeds: [], told: [], saved: [], notes: [], prompts: [], said: [], changed: 0, desk: new OfficeDeskStore({ initial: { items: own?.items ?? [] } }), deco: new OfficeDecoStore({ initial: { layout: LAYOUT, mySeat: null }, canEdit: true, me: u }) } as unknown as End;
    end.run = await runOfficeStage({
      myId: u, members, desk: end.desk, deco: end.deco, nameOf: (id) => members.find((one) => one.id === id)?.name, onMove: (move) => { end.moves.push(move); }, onDeed: (deed) => { end.deeds.push(deed); end.told.push(deed); },
      onNotice: (text) => end.notes.push(text), onPrompt: (text) => end.prompts.push(text), onLoose: (of, at) => end.saved.push([officeThingId(of), at]), onThings: () => { end.changed += 1; },
    }, LAYOUT);
    end.run.stage.setLoose([], may);
    end.run.dev.place(...where[u]); end.run.frames(2);
    ends.push(end);
  }
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
  const here = (end: End, people: readonly End[]) => end.run.stage.applyLive({ t: 'here', people: people.filter((one) => one !== end).map((one) => ({ s: one.u.padEnd(8, '0'), u: one.u, at: one.run.stage.liveSpot(), ...(plays[one.u] === false ? {} : { j: 1 as const }) })) });
  const introduce = () => { for (const end of ends) here(end, ends); };
  const pass = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      for (const end of ends) end.run.frames(1);
      for (const end of ends) {
        const moves = end.moves.splice(0).map((move) => parseOfficeMove(copy(move))!), deeds = end.deeds.splice(0).map((deed) => parseOfficeDeed(copy(deed))!);
        for (const other of ends) if (other !== end) {
          for (const deed of deeds) other.run.stage.applyLive({ t: 'deed', u: end.u, deed });
          for (const move of moves) other.run.stage.applyLive({ t: 'move', s: end.u.padEnd(8, '0'), move });
        }
      }
    }
  };
  introduce(); pass(90);
  const press = (end: End, code: string) => { const sent = end.run.key('keydown', { code }); end.run.key('keyup', { code }); return sent; };
  return { ends, pass, press, here, introduce };
}
const loose = (end: End) => end.run.dev.looseItems();
const me = (end: End) => end.run.dev.stats().me;
const ids = (end: End, person: string) => end.run.dev.thingsOn(person).map(({ id, index, name, out }) => [id, index, name, out]);
const near = (a: { x: number; z: number }, b: { x: number; z: number }, by = 0.05) => Math.hypot(a.x - b.x, a.z - b.z) <= by;
const built = (end: End, person: string) => end.run.dev.stats().members.desks.find((one) => one.person === person)?.built;

test('나간 물건이 없으면 무대는 예전과 같이 쉰다: 목록을 줘도 · 빈 목록이 다시 와도 · 사람이 오가도 장면에 놓이는 것도 깨우는 것도 없다', async () => {
  const { ends: [a], pass, introduce } = await team({ u1: [10, 8.5, 'D'], u2: [12, 8.5, 'D'] });
  pass(400);
  assert.equal(a.run.asks(), false);
  const draws = a.run.dev.stats().draws;
  a.run.stage.setLoose([], true); a.run.stage.setLoose(null, true); a.run.stage.setLoose([], true);
  assert.deepEqual([a.run.asks(), loose(a), a.changed, a.run.dev.stats().draws], [false, [], 0, draws]);
  introduce(); pass(3);
  assert.deepEqual([loose(a), a.told, a.saved], [[], [], []]);
});

test('멀리서 집으면 걸어가 집고, 들고 걸으면 세 화면에서 손을 따라가고, F 로 던지면 같은 자리에 멈추고, 바닥에서 다시 집어 제자리에 둔다', async () => {
  const { ends, pass, press } = await team({ u1: [7, 8.5, 'R'], u2: [12, 8.5, 'D'], u3: [13, 8.5, 'D'] }), [a, b, c] = ends;
  // 같은 종류가 같은 자리에 둘이면 하나로 센다
  assert.deepEqual(ids(a, 'u2'), [[officeThingId(MUG), 0, '머그컵', ''], [officeThingId(POT), 1, '작은 화분', '']]);
  const before = built(a, 'u2')!;
  a.run.dev.grabThing(officeThingId(POT)); pass(200);
  assert.deepEqual(a.told, [{ v: 1, k: 'o', of: POT, a: 'up', t: 0 }]);
  assert.equal(a.run.dev.stats().me.moving, false);
  assert.equal(built(a, 'u2'), before - 1, '책상에서는 빠진다');
  assert.deepEqual([ids(a, 'u2')[1][3], ids(b, 'u2')[1][3], ids(c, 'u2')[1][3]], ['내가 들고 있어요', '배한솔 님이 들고 있어요', '배한솔 님이 들고 있어요']);
  assert.equal(a.prompts.at(-1), 'F 제자리에 두기 · 바닥을 누르면 던지기 · Esc 내려놓기');
  for (const [code, dir] of [['KeyS', 'D'], ['KeyD', 'R'], ['KeyS', 'D'], ['KeyD', 'R']] as const) {
    a.run.key('keydown', { code }); pass(20); a.run.key('keyup', { code }); pass(20);
    assert.equal(me(a).dir, dir);
    const hand = loose(a)[0];
    assert.ok(near(hand, me(a), 0.4) && hand.y > 0.3 && hand.built, '내 손에 있다');
    for (const end of [b, c]) assert.ok(near(loose(end)[0], hand), `${end.u}: ${loose(end)[0].x} ${loose(end)[0].z}, not ${hand.x} ${hand.z}`);
  }
  assert.deepEqual(a.saved, [], '든 것은 적지 않는다');
  press(a, 'KeyF'); pass(2);
  assert.equal(loose(a)[0].y > 0, true);
  pass(300);
  const at = loose(a)[0], toss = a.told.at(-1) as { a: string; e: [number, number] };
  assert.deepEqual([toss.a, toss.e], ['toss', [at.x, at.z]]);
  assert.deepEqual(a.saved, [[officeThingId(POT), { x: at.x, z: at.z }]], '던진 사람의 PC 만 적는다');
  for (const end of ends) {
    assert.deepEqual([loose(end).length, loose(end)[0].x, loose(end)[0].z, loose(end)[0].y, loose(end)[0].roll], [1, at.x, at.z, 0, 0], end.u);
    assert.equal(end.run.asks(), false, `${end.u} 쉰다`);
    assert.equal(ids(end, 'u2')[1][3], '바닥에 있어요');
  }
  assert.deepEqual([b.saved, c.saved], [[], []]);
  // 남이 바닥에서 F 로 집는다
  b.run.dev.place(at.x, at.z + 0.6, 'U'); pass(3);
  assert.equal(b.prompts.at(-1), 'F 내 작은 화분 집기');
  press(b, 'KeyF'); pass(5);
  assert.deepEqual([(b.told.at(-1) as { a: string }).a, ids(a, 'u2')[1][3]], ['up', '장삐쭈 님이 들고 있어요']);
  // 주인의 책상으로 가서 F: 제자리
  b.run.dev.place(2.2, 6.5, 'U'); pass(5);
  assert.equal(b.prompts.at(-1)?.startsWith('F 제자리에 두기'), true);
  press(b, 'KeyF'); pass(10);
  assert.deepEqual(b.saved, [[officeThingId(POT), null]]);
  for (const end of ends) assert.deepEqual([loose(end), ids(end, 'u2')[1][3]], [[], ''], end.u);
  assert.equal(built(a, 'u2'), before);
  pass(200);
  assert.equal(a.run.asks(), false);
});

test('F 는 가까운 것부터: 곁에 사람이 있어도 발밑의 물건을 집고, 사람이 더 가까우면 그 사람이다', async () => {
  const { ends: [a, b], pass, press } = await team({ u1: [2.3, 6.5, 'U'], u2: [12, 8.5, 'D'] });
  a.run.dev.grabThing(officeThingId(MUG)); pass(200); a.run.dev.place(7, 9, 'D'); pass(3); press(a, 'Escape'); pass(5);   // (7, 9.4)
  b.run.dev.place(8, 9, 'L'); pass(60); a.run.dev.place(7, 9, 'R'); pass(5);
  assert.equal(a.prompts.at(-1), 'F 장삐쭈 님의 머그컵 집기');
  press(a, 'KeyF'); pass(5);
  assert.equal(ids(a, 'u2')[0][3], '내가 들고 있어요');
  press(a, 'Escape'); pass(5);
  a.run.dev.place(7.6, 9, 'R'); pass(5);
  assert.notEqual(a.prompts.at(-1), 'F 장삐쭈 님의 머그컵 집기', '사람이 더 가깝다');
});

test('맞은 사람은 그 자리에서 휘청하고 아야! 한다. 장난을 받지 않는 사람은 물건이 지나간다', async () => {
  for (const takes of [true, false]) {
    const { ends, pass, press } = await team({ u1: [6, 9, 'R'], u2: [9, 9, 'L'] }, { plays: { u2: takes } }), [a, b] = ends;
    if (!takes) b.run.stage.setPlays(false);
    a.run.dev.place(5.2, 6.4, 'U'); pass(3);
    a.run.dev.grabThing(officeThingId(['u2', 'mug', -8, 4])); pass(200);
    a.run.dev.place(6, 9, 'R'); pass(30);
    press(a, 'KeyF');
    const words = (end: End) => end.run.texts('office-bubble').some(({ text, shown }) => shown && text.includes('아야!')), heard = [false, false];
    for (let i = 0; i < 60; i++) { pass(1); ends.forEach((end, n) => { heard[n] ||= words(end); }); }
    const toss = a.told.find((one) => one.k === 'o' && one.a === 'toss') as { near: unknown[] };
    assert.equal(toss.near.length, takes ? 1 : 0);
    assert.deepEqual(heard, [takes, takes]);
    assert.equal(b.run.dev.stats().play.state, 'none', '밀리거나 들리지 않는다');
    assert.ok(near(me(b), { x: 9, z: 9 }));
    pass(300);
    if (!takes) assert.ok(loose(a)[0].x > 9.5, '지나갔다');
  }
});

test('거의 같이 집으면 계정 id 가 앞선 쪽이 든다: 진 쪽은 손에서 사라지고 한마디를 듣고, 어느 화면에서도 하나다', async () => {
  const { ends, pass } = await team({ u1: [5.2, 6.6, 'U'], u2: [4.5, 6.6, 'U'], u3: [12, 8.5, 'D'] }), [a, b, c] = ends;
  a.run.dev.place(2.2, 6.5, 'U'); b.run.dev.place(3.8, 6.5, 'U'); pass(3);
  a.run.dev.grabThing(officeThingId(MUG)); b.run.dev.grabThing(officeThingId(MUG)); pass(20);
  assert.deepEqual([a.told.length, b.told.length], [1, 1], '둘 다 집었다고 알렸다');
  for (const end of ends) assert.equal(loose(end).length, 1);
  assert.deepEqual([a.notes, b.notes.at(-1)], [[], '배한솔 님이 먼저 집었어요']);
  assert.deepEqual([ids(a, 'u2')[0][3], ids(b, 'u2')[0][3], ids(c, 'u2')[0][3]], ['내가 들고 있어요', '배한솔 님이 들고 있어요', '배한솔 님이 들고 있어요']);
});

test('든 사람이 사무실을 떠나면 집기 전 자리로 돌아간다: 책상에서 집었으면 책상, 바닥에서 집었으면 그 바닥', async () => {
  const { ends, pass, here } = await team({ u1: [2.3, 6.5, 'U'], u2: [12, 8.5, 'D'] }), [a, b] = ends;
  a.run.dev.grabThing(officeThingId(MUG)); pass(10);
  assert.equal(loose(b).length, 1);
  here(b, [b]); pass(5);
  assert.deepEqual([loose(b), ids(b, 'u2')[0][3]], [[], '']);
  here(b, [a, b]);
  a.run.stage.applyLive({ t: 'here', people: [] }); pass(2);
  assert.equal(loose(a).length, 1, '내 통로가 끊겨도 내가 든 것은 내 손에 있다');
});

test('Esc 는 앞에 내려놓고, 앉으면 · 창이 가려지면 · 꾸미기를 켜면 저절로 내려놓는다. 들고 있는 동안 사람을 들지 못한다', async () => {
  const { ends: [a, b], pass, press } = await team({ u1: [2.3, 6.5, 'U'], u2: [12, 8.5, 'D'] });
  const grab = () => { a.run.dev.place(2.3, 6.5, 'U'); pass(2); a.run.dev.grabThing(officeThingId(MUG)); pass(400); assert.equal(ids(a, 'u2')[0][3], '내가 들고 있어요'); };
  grab(); a.run.dev.place(7, 9, 'D'); pass(3);
  assert.equal(press(a, 'Escape').defaultPrevented, true); pass(3);
  assert.deepEqual([loose(a)[0].x, loose(a)[0].z], [7, 9 + OFFICE_THINGS.ahead]);
  assert.deepEqual(a.saved.at(-1), [officeThingId(MUG), { x: 7, z: 9.4 }]);
  // 바닥의 것을 멀리서 집는다
  grab();
  a.run.dev.quick('desk'); pass(400);
  assert.equal(a.run.dev.stats().seated, true);
  assert.equal(ids(a, 'u2')[0][3], '바닥에 있어요', '앉으려면 손이 비어야 한다');
  a.run.dev.walkTo(2.5, 6.5); pass(200);
  grab(); a.deco.setOn(true); pass(5);
  assert.equal(ids(a, 'u2')[0][3], '바닥에 있어요');
  a.deco.setOn(false); pass(5);
  grab(); await a.run.hide(true); pass(3);
  assert.equal((a.told.at(-1) as { a: string }).a, 'put');
  await a.run.hide(false); pass(5);
  assert.equal(ids(b, 'u2')[0][3], '바닥에 있어요');
});

test('새로 온 사람에게 한 번 더 알려 들고 있는 것이 보이고, 목록이 먼저 오고 책상 소식이 늦게 와도 바닥의 것이 나타난다', async () => {
  const { ends: [a, b], pass, introduce } = await team({ u1: [2.3, 6.5, 'U'], u2: [12, 8.5, 'D'] });
  a.run.dev.grabThing(officeThingId(MUG)); pass(5);
  a.run.key('keydown', { code: 'KeyS' }); pass(150); a.run.key('keyup', { code: 'KeyS' }); pass(5);
  const told = a.told.length;
  a.run.stage.applyLive({ t: 'here', people: [] }); introduce(); pass(3);
  assert.equal(a.told.length, told + 1);
  assert.deepEqual([(a.told.at(-1) as { a: string }).a, (a.told.at(-1) as { t: number }).t], ['up', 2]);
  assert.equal(loose(b).length, 1);
  const late = await runOfficeStage({ myId: 'u1', members: [] }, LAYOUT);
  late.stage.setLoose([[...POT, 7, 9]], true); late.frames(3);
  assert.deepEqual(late.dev.looseItems(), [], '아직 모르는 물건');
  late.stage.setMembers(TEAM); late.frames(3);
  assert.deepEqual(late.dev.looseItems().map(({ x, z, y }) => [x, z, y]), [[7, 9, 0]]);
  // 주인이 그 화분을 지웠다: 바닥에서도 사라진다
  late.stage.setMembers(TEAM.map((one) => (one.id === 'u2' ? { ...one, desk: { items: [{ kind: 'mug', x: -8, z: 4 }] } } : one))); late.frames(3);
  assert.deepEqual(late.dev.looseItems(), []);
});

test('직접 그린 또렷한 소품은 들려 있어도 · 날아도 · 바닥에서도 또렷한 층의 것이고, 다른 공간의 것은 보이지 않는다', async () => {
  assert.ok(FINE, '또렷한 그림을 만들었다');
  const { ends: [a], pass, press } = await team({ u1: [4.5, 6.5, 'U'] }), scene = (a.run.stage as unknown as { scene: OfficeScene }).scene;
  a.run.dev.grabThing(officeThingId(DRAWN)); pass(150);
  const shown = () => loose(a).map(({ fine, built: made, shown: seen, kind }) => [kind, made, fine, seen]), want = [['u3/drawn-1', true, true, true]];
  assert.deepEqual(shown(), want, '손에서');
  a.run.dev.place(7, 9, 'R'); pass(2); press(a, 'KeyF'); pass(4);
  assert.deepEqual(shown(), want, '나는 동안');
  assert.notEqual(loose(a)[0].roll, 0);
  pass(300);
  assert.deepEqual(shown(), want, '바닥에서');
  assert.equal(scene.fineShown(), true);
});

test('내 물건: 패널이 부르는 이름(주인 칸이 빈 것)으로 집고, 제자리로 부르고, 나가 있는 것을 지우면 어디에서도 사라진다', async () => {
  const { ends: [a, b], pass, press } = await team({ u1: [7, 8.5, 'D'], u2: [12, 8.5, 'D'] });
  a.run.dev.grabThing('|mug|0|4'); pass(300);
  assert.deepEqual(a.told[0], { v: 1, k: 'o', of: MINE, a: 'up', t: 0 });
  a.run.dev.place(7, 9, 'D'); pass(2); press(a, 'Escape'); pass(3);
  assert.equal(ids(b, 'u1')[0][3], '바닥에 있어요');
  b.run.dev.callThing(officeThingId(MINE)); pass(3);
  assert.equal(loose(a).length, 1, '남의 것은 부르지 못한다');
  a.run.dev.callThing('|mug|0|4'); pass(3);
  assert.deepEqual([loose(a), loose(b), a.saved.at(-1)], [[], [], [officeThingId(MINE), null]]);
  a.run.dev.grabThing(officeThingId(MINE)); pass(300);
  a.desk.remove(0); pass(3);
  assert.deepEqual([loose(a), loose(b), (a.told.at(-1) as { a: string }).a], [[], [], 'home']);
});

test('들 수 없는 앱(저장하면 안 되는 앱)에서도 남이 든 것은 보이고, 집기 · 부르기는 아무 일도 하지 않는다. 저장이 안 되는 곳에 있는 것은 걸어가지 못한다고 말한다', async () => {
  const { ends: [a, b], pass } = await team({ u1: [2.3, 6.5, 'U'], u2: [2.9, 6.5, 'U'] });
  b.run.stage.setLoose([], false);
  a.run.dev.grabThing(officeThingId(MUG)); pass(5);
  assert.equal(loose(b).length, 1);
  b.run.dev.grabThing(officeThingId(POT)); b.run.dev.callThing(officeThingId(MUG)); pass(5);
  assert.deepEqual([b.told, loose(a).length], [[], 1]);
  // 책상이 없는 사람의 물건(자리를 옮기는 중)은 갈 곳이 없다
  const alone = await runOfficeStage({ myId: 'u9', members: TEAM, onNotice: (text) => notes.push(text) }, DEFAULT_OFFICE_LAYOUT), notes: string[] = [];
  alone.stage.setLoose([], true); alone.dev.grabThing(officeThingId(MUG)); alone.frames(5);
  assert.deepEqual(notes, ['거기까지 갈 수 없어요']);
});

test('한국 날짜가 바뀌면 바닥의 것은 제자리로 돌아간다: 쉬고 있던 화면도 날짜를 다시 보게 하면(자정의 시계) 치우고, 든 것은 손에 남는다', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T23:59:00+09:00') });
  const { ends: [a, b], pass, press } = await team({ u1: [2.2, 6.5, 'U'], u2: [12, 8.5, 'D'] });
  assert.equal(a.run.stage.checkThingDay(), false, '바닥에 없으면 시계도 없다');
  a.run.dev.grabThing(officeThingId(MUG)); pass(5); a.run.dev.place(7, 9, 'D'); pass(3); press(a, 'Escape'); pass(5);
  a.run.dev.place(3.8, 6.5, 'U'); pass(3); a.run.dev.grabThing(officeThingId(POT)); pass(400);
  assert.deepEqual([b.run.stage.checkThingDay(), b.run.asks(), loose(b).length], [true, false, 2]);
  t.mock.timers.setTime(Date.parse('2026-12-16T00:00:01+09:00'));
  assert.deepEqual([a.run.stage.checkThingDay(), b.run.stage.checkThingDay()], [false, false]);
  pass(5);
  for (const end of [a, b]) assert.deepEqual(loose(end).map(({ id }) => id), [officeThingId(POT)], end.u);
  assert.equal(a.saved.length, 1, '지우는 글은 보내지 않는다: 서버의 목록은 그날 것만 준다');
});
