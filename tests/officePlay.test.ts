// 사무실 장난(v1.160.0): 들기 · 손잡기 · 던지기 · 인사의 상태. 두세 대의 "PC" 를 소식 배열로 이어, 서로 다른 프레임 간격으로 돌려도 같은 자리에서
// 끝나는지와, 어긋난 때(늦은 답 · 동시에 · 사라짐 · 빠져나옴)에 아무도 붙들려 있지 않은지를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { OfficeFacing, OfficeLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { OfficePlay } from '../src/features/office/domain/officePlay.ts';
import type { OfficePlayNote, OfficePlayPerson } from '../src/features/office/domain/officePlayTypes.ts';

const HALL: Pick<OfficeLayout, 'rooms' | 'wallItems'> = { rooms: [{ id: 'r', name: '강당', rects: [{ x: 0, z: 0, w: 30, d: 20 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [] };
const grid = buildOfficeGrid(HALL, [{ x0: 20, z0: 4, x1: 22, z1: 16 }]);
const person = (u: string, x: number, z: number, more: Partial<OfficePlayPerson> = {}): OfficePlayPerson => ({ u, x, z, dir: 'D', moving: false, walkT: 0, seated: false, plays: true, ...more });

type Word = { from: string; deed: OfficeLiveDeed } | { from: string; move: { x: number; z: number; dir: OfficeFacing }; going: boolean };

/** One PC: its own copy of everybody, its play, and what it said. */
class Pc {
  readonly people: Map<string, OfficePlayPerson>;
  readonly said: string[] = [];
  readonly notes: OfficePlayNote[] = [];
  readonly placed: Array<{ u: string; x: number; z: number }> = [];
  readonly play: OfficePlay;
  readonly me: string;
  free = true;
  constructor(me: string, people: OfficePlayPerson[], out: Word[]) {
    this.me = me;
    this.people = new Map(people.map((one) => [one.u, { ...one }]));
    this.play = new OfficePlay({
      world: { me: () => me, grid: () => grid, people: () => [...this.people.values()], free: () => this.free },
      send: (deed) => {
        const read = parseOfficeDeed(JSON.parse(JSON.stringify(deed)));
        assert.deepEqual(read, deed, '나가는 값은 다시 읽어도 그대로다');
        out.push({ from: me, deed: read! });
      },
      say: (u, text) => { this.said.push(`${u}:${text}`); },
      note: (note) => { this.notes.push(note); },
      place: (u, spot) => {
        Object.assign(this.people.get(u)!, spot, { moving: false });
        this.placed.push({ u, x: spot.x, z: spot.z });
        // 나면 선 자리를 모두에게 알린다(무대의 다음 장이 보내는 움직임 소식, 소수 둘째 자리).
        if (u === me) out.push({ from: me, move: { x: Math.round(spot.x * 100) / 100, z: Math.round(spot.z * 100) / 100, dir: spot.dir }, going: false });
      },
      tell: () => { const { x, z, dir, moving } = this.people.get(me)!; out.push({ from: me, move: { x, z, dir }, going: moving }); },
    });
  }
  hear(word: Word): void {
    if (word.from === this.me) return;
    if ('deed' in word) { this.play.hear(word.from, word.deed); return; }
    const one = this.people.get(word.from);
    if (one) Object.assign(one, word.move, { moving: word.going });
    this.play.moved(word.from, word.move, word.going);
  }
}

/** Everybody's PCs, joined by one list of words. */
function room(...people: OfficePlayPerson[]) {
  const words: Word[] = [], pcs = people.map((one) => new Pc(one.u, people, words));
  let read = 0;
  const post = () => { for (; read < words.length; read++) for (const pc of pcs) pc.hear(words[read]); };
  const pass = (seconds: number, frames: number[] = pcs.map(() => 1 / 60), reduce = false) => {
    // 저마다의 프레임 간격으로 같은 시간을 보낸다. 소식은 1/15초마다 오간다.
    for (let left = seconds; left > 1e-9; left -= 1 / 15) {
      pcs.forEach((pc, i) => { for (let part = 1 / 15; part > 1e-9; part -= frames[i]) pc.play.step(Math.min(frames[i], part), reduce); });
      post();
    }
  };
  const lift = (by: number, to: number, a: 'hand' | 'lift' = 'lift') => { assert.equal(pcs[by].play.ask(a, pcs[to].me), true); post(); post(); };
  return { pcs, words, post, pass, lift, deeds: () => words.flatMap((one) => ('deed' in one ? [`${one.from} ${one.deed.k}`] : [])) };
}

test('들기: 들리는 사람의 PC 가 받아들인 뒤에야 모두의 화면에서 이어지고, 들린 사람은 1.3칸 위에 누워 있다', () => {
  const { pcs: [a, b, c], words, pass, post } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
  assert.equal(a.play.target(), 'b');
  // 무대가 빼는 사람(장외로 날아간 사람 — OfficeStage 의 flown)은 세지 않는다: 닿는 사람이 그뿐이면 null(그다음 사람을 보는 것은 tests/officeAuditPlayFix.test.ts)
  assert.deepEqual([a.play.target((u) => u === 'b'), a.play.target((u) => u === 'c')], [null, 'b']);
  assert.deepEqual(a.play.acts('b'), ['hi', 'five', 'hand', 'lift']);
  assert.equal(a.play.ask('lift', 'b'), true);
  assert.deepEqual(a.play.mine(), { state: 'ask', who: 'b' });
  assert.equal(c.play.poseOf('b'), null, '아직 청하기만 했다');
  assert.equal(a.people.get('a')!.dir, 'R', '상대 쪽을 본다');
  post();
  pass(0.3);
  assert.deepEqual([a, b, c].map((pc) => pc.play.mine()), [{ state: 'carry', who: 'b' }, { state: 'carried', who: 'a' }, { state: 'none', who: null }]);
  for (const pc of [a, b, c]) {
    const pose = pc.play.poseOf('b')!;
    assert.deepEqual([pose.x, pose.lift, pose.roll], [5, 1.3, Math.PI / 2]);
  }
  assert.deepEqual(b.notes, [{ kind: 'lifted', u: 'a' }]);
  assert.equal(c.play.target(), null);
  assert.equal(words.filter((one) => 'deed' in one && one.deed.k === 'y').length, 1);
  assert.deepEqual(a.play.step(1 / 60, false), { busy: false, changed: false }, '들고 가만히 있으면 무대가 쉬어도 된다');
});

test('던지기: 프레임 간격이 1/60 · 1/15 · 1/144 여도 세 PC 가 같은 끝자리이고, 연쇄로 맞은 사람까지 같은 자리에서 일어난다', () => {
  const { pcs, pass, lift, deeds } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10.2), person('d', 11.5, 10, { seated: true }));
  const [a, b, c] = pcs;
  lift(0, 1);
  pass(0.4);
  assert.equal(a.play.throwTo(1, 0.02), true);
  assert.deepEqual(a.play.mine(), { state: 'none', who: null });
  assert.equal(a.play.throwTo(1, 0), false);
  pass(0.8, [1 / 60, 1 / 15, 1 / 144, 1 / 30]);
  assert.deepEqual([b.play.mine().state, c.play.mine().state], ['tumble', 'tumble']);
  pass(3, [1 / 60, 1 / 15, 1 / 144, 1 / 30]);
  assert.deepEqual(deeds(), ['a a', 'b y', 'a t'], '던지기는 소식 한 번이다');
  for (const u of ['b', 'c']) {
    const spots = pcs.map((pc) => pc.people.get(u)!), [{ x, z }] = spots;
    for (const one of spots) assert.ok(Math.hypot(one.x - x, one.z - z) < 0.011, `${u}: ${JSON.stringify(spots)}`);
    assert.equal(officeHits(grid, x, z), false);
    // 움직임 소식(반올림)이 오기 전의 자리는 글자까지 같다.
    const first = pcs.map((pc) => pc.placed.filter((one) => one.u === u).at(0)!);
    assert.ok(first.every((one) => Math.hypot(one.x - first[0].x, one.z - first[0].z) < 0.011));
  }
  assert.ok(a.people.get('b')!.x > 7 && a.people.get('c')!.x > 9.2);
  for (const pc of pcs) {
    assert.deepEqual(pc.said.filter((one) => /으아아|으악|어지러워요/.test(one)).sort(), ['b:어지러워요', 'b:으아아', 'c:어지러워요', 'c:으악'].sort());
    assert.ok(pcs.every((one) => one.play.poseOf('b') === null && one.play.poseOf('c') === null));
    assert.deepEqual(pc.people.get('d')!.x, 11.5, '앉은 사람은 밀리지 않는다');
  }
});

test('던지는 모습: 떠서 나갔다가 구르고, 1초 누웠다가 일어난다. 3초에 한 번만 던진다', () => {
  const { pcs: [a, b], pass, lift, post } = room(person('a', 5, 10), person('b', 6, 10));
  lift(0, 1);
  pass(0.4);
  a.play.throwTo(1, 0);
  post();
  let top = 0, away = 0, down = 0, jump = 0, before = a.play.poseOf('b')!;
  for (let t = 0; t < 3.2; t += 1 / 60) {
    for (const pc of [a, b]) pc.play.step(1 / 60, false);
    const pose = a.play.poseOf('b');
    if (!pose) break;
    top = Math.max(top, pose.lift); away = t;
    jump = Math.max(jump, Math.hypot(pose.x - before.x, pose.z - before.z));
    if (pose.x === before.x && pose.lift === -0.25) { down += 1 / 60; assert.ok(Math.abs(Math.abs(pose.roll) - Math.PI / 2) < 1e-9 || down < 0.15); }
    before = pose;
  }
  assert.ok(top > 1.3 && top < 2, `가장 높이 ${top}`);
  assert.ok(away > 2.4 && away < 2.8, `일어난 때 ${away}`);
  assert.ok(down > 0.75 && down <= 1, `누워 있던 시간 ${down}`);
  assert.ok(jump < 0.22, `한 장에 가장 많이 움직인 거리 ${jump}`);
  pass(0.1);
  b.people.get('b')!.x = a.people.get('b')!.x = 6;
  lift(0, 1);
  assert.equal(a.play.mine().state, 'carry');
  assert.equal(a.play.throwTo(1, 0), false, '아직 쉬는 중이다');
  pass(0.6);
  assert.equal(a.play.throwTo(1, 0), true);
});

test('움직임 최소: 나는 과정 없이 끝자리에 바로 누워 있다가 같은 때 같은 자리에서 일어난다', () => {
  const { pcs: [a, b], pass, lift } = room(person('a', 5, 10), person('b', 6, 10));
  lift(0, 1);
  pass(0.4);
  a.play.throwTo(0, -1);
  a.play.step(1 / 60, true);
  const first = a.play.poseOf('b')!;
  assert.deepEqual([first.lift, first.roll], [-0.25, Math.PI / 2]);
  for (let t = 0; t < 1.5; t += 1 / 60) { a.play.step(1 / 60, true); assert.deepEqual(a.play.poseOf('b'), first); }
  pass(3);
  assert.ok(Math.hypot(a.people.get('b')!.x - first.x, a.people.get('b')!.z - first.z) < 0.011);
  assert.ok(Math.hypot(b.people.get('b')!.x - first.x, b.people.get('b')!.z - first.z) < 0.011);
});

test('벽 · 가구 옆에서: 가구 쪽으로 던져도 끝자리는 설 수 있는 자리이고, 벽 옆에서 내려놓아도 벽 속에 서지 않는다', () => {
  for (const [x, z, dx, dz] of [[19.7, 10, 1, 0], [0.27, 0.39, -1, -1], [29.73, 19.73, 1, 1]]) {
    const { pcs, pass, lift } = room(person('a', x, z, { dir: dx > 0 ? 'R' : 'L' }), person('b', x - dx * 0.8, z));
    lift(0, 1);
    pass(0.4);
    assert.equal(pcs[1].play.letGo(), true);
    pass(0.2);
    for (const pc of pcs) { const { x: bx, z: bz } = pc.people.get('b')!; assert.equal(officeHits(grid, bx, bz), false); assert.ok(Math.hypot(bx - x, bz - z) < 0.8); }
    lift(0, 1);
    assert.equal(pcs[0].play.throwTo(dx, dz), true);
    pass(3.2);
    const [one, other] = pcs.map((pc) => pc.people.get('b')!);
    assert.equal(officeHits(grid, one.x, one.z), false);
    assert.ok(Math.hypot(one.x - other.x, one.z - other.z) < 0.011);
  }
});

test('빠져나오기: 들린 사람이 놓거나, 놓았다는 소식 없이 걷고 있으면 모두의 화면에서 끝난다', () => {
  const { pcs, pass, lift, words, post } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
  const [a, b, c] = pcs;
  lift(0, 1);
  pass(0.4);
  assert.equal(b.play.letGo(), true);
  post();
  assert.deepEqual(pcs.map((pc) => [pc.play.mine().state, pc.play.poseOf('b')]), pcs.map(() => ['none', null]));
  lift(0, 1);
  words.push({ from: 'b', move: { x: 6, z: 10, dir: 'R' }, going: true });
  post();
  assert.notEqual(c.play.poseOf('b'), null, '들리기 바로 앞에 걷던 소식이 늦게 온 것은 빠져나온 것이 아니다');
  pass(0.5);
  words.push({ from: 'b', move: { x: 7, z: 10, dir: 'R' }, going: true });
  post();
  assert.deepEqual([a.play.mine().state, c.play.poseOf('b')], ['none', null]);
  assert.equal(c.people.get('b')!.x, 7, '걷는 사람의 자리를 건드리지 않는다');
});

test('든 사람이 사라지거나 앉으면 저절로 끝나고, 들린 사람은 설 수 있는 자리에 선다', () => {
  for (const leave of [(pc: Pc) => pc.people.delete('a'), (pc: Pc) => { pc.people.get('a')!.seated = true; }]) {
    const { pcs: [, b, c], pass, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
    lift(0, 1);
    pass(0.3);
    for (const pc of [b, c]) { leave(pc); pc.play.step(1 / 60, false); }
    assert.deepEqual([b.play.mine().state, b.play.poseOf('b'), c.play.poseOf('b')], ['none', null, null]);
    for (const pc of [b, c]) assert.ok(Math.hypot(pc.people.get('b')!.x - 5, pc.people.get('b')!.z - 10) < 1 && !officeHits(grid, pc.people.get('b')!.x, pc.people.get('b')!.z));
  }
});

test('동시에 들자고 하면 둘 다 안 되고, 바쁜 사람 · 앉은 사람 · 장난을 안 받는 사람은 들리지 않는다', () => {
  const { pcs: [a, b], post } = room(person('a', 5, 10), person('b', 6, 10));
  assert.equal(a.play.ask('lift', 'b') && b.play.ask('lift', 'a'), true);
  post(); post();
  assert.deepEqual([a.play.mine().state, b.play.mine().state], ['none', 'none']);
  assert.deepEqual([a.notes, b.notes], [[{ kind: 'no', u: 'b' }], [{ kind: 'no', u: 'a' }]]);
  b.free = false;
  a.play.ask('hand', 'b');
  post(); post();
  assert.deepEqual([a.play.mine().state, a.notes.length], ['none', 2]);
  const away = room(person('a', 5, 10), person('b', 6, 10, { plays: false }), person('c', 5, 11, { seated: true }));
  for (const u of ['b', 'c']) {
    assert.deepEqual(away.pcs[0].play.acts(u), ['hi']);
    assert.equal(away.pcs[0].play.ask('lift', u), false);
  }
  assert.equal(away.pcs[0].play.ask('hi', 'b'), true);
  away.post();
  assert.deepEqual(away.pcs[1].notes, [{ kind: 'hi', u: 'a' }]);
  assert.deepEqual(away.pcs[2].said, ['a:안녕하세요!']);
});

test('답이 늦으면: 2.5초 뒤에 안 된다고 알리고, 그 뒤에 온 승낙은 바로 놓아 아무도 붙들려 있지 않는다', () => {
  const out: Word[] = [], people = [person('a', 5, 10), person('b', 6, 10)], a = new Pc('a', people, out), b = new Pc('b', people, out);
  a.play.ask('lift', 'b');
  for (let t = 0; t < 2.6; t += 0.1) a.play.step(0.1, false);
  assert.deepEqual([a.play.mine().state, a.notes], ['none', [{ kind: 'no', u: 'b' }]]);
  const late = out.splice(0);
  b.hear(late.find((one) => 'deed' in one && one.deed.k === 'a')!);
  assert.equal(b.play.mine().state, 'carried');
  for (const word of out.splice(0)) a.hear(word);
  assert.equal(a.play.mine().state, 'none');
  for (const word of out.splice(0)) b.hear(word);
  assert.equal(b.play.mine().state, 'none');
});

test('손잡기: 걷거나 달려도 1.3칸 안에서 따라오고, 다른 공간으로 옮겨지면 같이 옮겨진다', () => {
  const { pcs: [a, b], pass, lift } = room(person('a', 5, 10), person('b', 6, 10));
  lift(0, 1, 'hand');
  pass(0.5);
  assert.deepEqual([a.play.mine().state, b.play.mine().state], ['hand', 'led']);
  const by = a.people.get('a')!;
  by.dir = 'R'; by.moving = true;
  for (let t = 0; t < 1.5; t += 1 / 60) { by.x += 7 / 60; a.play.step(1 / 60, false); if (t > 0.5) { const pose = a.play.poseOf('b')!; assert.ok(by.x - pose.x > 0.7 && by.x - pose.x < 1.3 && pose.moving && pose.walkT > 0, `뒤에서 ${by.x - pose.x}`); } }
  by.x = 27; by.z = 3; by.moving = false;
  a.play.step(1 / 60, false);
  const pose = a.play.poseOf('b')!;
  assert.ok(Math.hypot(pose.x - 27, pose.z - 3) < 1);
  a.play.step(1 / 60, false);
  assert.equal(a.play.step(1 / 60, false).busy, false);
  assert.equal(a.play.letGo(), true);
  assert.ok(a.said.includes('b:다음에 또 봐요'));
});

test('새로 온 사람에게 들려 있다고 한 번 더 알리면 이어 그리고, 이미 아는 사람의 화면은 그대로다. clear 는 모두 내려놓는다', () => {
  const { pcs: [a, b, c], words, pass, lift, post } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
  c.people.delete('b');
  lift(0, 1);
  pass(0.3);
  assert.equal(c.play.poseOf('b'), null);
  c.people.set('b', person('b', 6, 10));
  b.play.greet();
  post();
  pass(0.3);
  assert.deepEqual([a, b, c].map((pc) => pc.play.poseOf('b')!.lift), [1.3, 1.3, 1.3]);
  assert.deepEqual(b.notes.length, 1);
  a.play.clear();
  assert.deepEqual(words.at(-1), { from: 'a', deed: { v: 1, k: 'l', to: 'b' } });
  post();
  assert.deepEqual([a, b, c].map((pc) => pc.play.poseOf('b')), [null, null, null]);
});

test('막 들어온 사람에게 들린 사람의 알림이 든 사람의 모습보다 먼저 와도, 든 사람이 보이면 이어 그린다. 그사이 놓았거나 걸어갔으면 그리지 않는다', () => {
  for (const end of ['none', 'let go', 'walked'] as const) {
    const { pcs: [a, b, c], pass, lift, post } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
    c.people.delete('a');
    lift(0, 1);
    pass(0.3);
    assert.equal(c.play.poseOf('b'), null);
    if (end === 'let go') { a.play.letGo(); post(); }
    if (end === 'walked') c.hear({ from: 'b', move: { x: 6, z: 10, dir: 'R' }, going: true });
    c.people.set('a', person('a', 5, 10));
    pass(0.3);
    assert.equal(c.play.poseOf('b')?.lift ?? 0, end === 'none' ? 1.3 : 0, end);
    if (end === 'none') assert.equal(b.notes.length, 1);
  }
});

test('가짜 소식: 남이 나를 들었다고 하거나, 들고 있지 않은 사람을 던지거나, 모르는 사람을 말하면 아무 일도 없다', () => {
  const { pcs: [a, b], words } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
  const fake = (from: string, deed: object) => { b.play.hear(from, parseOfficeDeed({ v: 1, ...deed })!); return b.play.step(1 / 60, false); };
  fake('c', { k: 't', to: 'b', x: 9, z: 10, i: [1, 0], near: [] });
  fake('b', { k: 'y', a: 'lift', to: 'c', ok: 1 });
  fake('x', { k: 'a', a: 'lift', to: 'b' });
  fake('c', { k: 'a', a: 'lift', to: 'c' });
  fake('c', { k: 'y', a: 'lift', to: 'x', ok: 1 });
  fake('c', { k: 'a', a: 'lift', to: 'b' });   // 3칸 안이라 된다: 그래도 놓으면 끝이다
  assert.equal(b.play.mine().state, 'carried');
  assert.equal(b.play.letGo(), true);
  assert.deepEqual([b.play.mine().state, b.play.poseOf('b'), a.play.mine().state], ['none', null, 'none']);
  const told = words.length;
  fake('c', { k: 'y', a: 'lift', to: 'b', ok: 1 });   // 이 PC 가 청한 적이 없는 승낙에는 아무 말도 하지 않는다(내 다른 PC 의 일일 수 있다)
  assert.deepEqual([b.play.mine().state, words.length], ['none', told]);
});

test('한 사람이 PC 두 대로 보고 있어도: 드는 사람의 다른 PC 는 놓아 버리지 않고, 들리는 사람의 먼 PC 는 거절하지 않는다', () => {
  // a2 · b2 는 같은 계정의 다른 PC 다. 자기 계정의 소식은 듣지 않고, 저마다의 나는 멀리 서 있다.
  const people = [person('a', 5, 10), person('b', 6, 10)], words: Word[] = [];
  const [a, a2, b2, b] = ['a', 'a', 'b', 'b'].map((me) => new Pc(me, people, words));
  a2.people.get('a')!.x = b2.people.get('b')!.x = 15;
  const post = () => { for (const word of words.splice(0)) for (const pc of [a, a2, b2, b]) pc.hear(word); };
  for (const how of ['lift', 'hand'] as const) {
    assert.equal(a.play.ask(how, 'b'), true);
    post(); post(); post();
    assert.deepEqual([a, a2, b2, b].map((pc) => pc.play.mine().state), [how === 'lift' ? 'carry' : 'hand', 'none', 'none', how === 'lift' ? 'carried' : 'led']);
    assert.deepEqual(a.notes, []);
    a.play.letGo(); post();
  }
});

test('던지는 순간 들린 사람이 빠져나오면: 엇갈려 온 놓았다는 소식이 던지기를 없던 일로 하고, 모두의 화면에서 그 사람은 든 사람 곁에 선다', () => {
  for (const late of [0, 0.5]) {   // 바로 엇갈렸을 때와, 둘레 사람이 벌써 맞은 뒤에야 왔을 때
    const { pcs: [a, b, c], words, pass, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 7.6, 10));
    lift(0, 1);
    pass(0.4);
    const from = words.length;
    assert.equal(a.play.throwTo(1, 0), true);
    const thrown = words[from];
    assert.equal(b.play.letGo(), true);
    const out = words.slice(from + 1);
    words.length = from;   // 통로 대신 엇갈린 차례로 손수 건넨다
    b.hear(thrown); c.hear(thrown);
    for (let t = 0; t < late; t += 1 / 60) for (const pc of [a, b, c]) pc.play.step(1 / 60, false);
    if (late) assert.deepEqual([c.play.mine().state, b.play.mine().state], ['tumble', 'none']);
    for (const word of out) { a.hear(word); c.hear(word); }
    const { x, z } = b.people.get('b')!;
    assert.ok(Math.hypot(x - 5, z - 10) < 1);
    for (let t = 0; t < 4; t += 1 / 60) for (const pc of [a, b, c]) pc.play.step(1 / 60, false);
    for (const pc of [a, c]) {
      const one = pc.people.get('b')!;
      assert.ok(Math.hypot(one.x - x, one.z - z) < 0.011, `${pc.me}: ${one.x} ${one.z}`);
      assert.deepEqual([pc.play.poseOf('b'), pc.play.mine().state], [null, 'none']);
    }
    const stood = c.placed.filter(({ u }) => u === 'c').at(-1);
    assert.equal(!!stood, late > 0, '맞아 구르던 사람은 그 자리에 서서 알린다');
    if (stood) assert.ok(Math.hypot(stood.x - a.people.get('c')!.x, stood.z - a.people.get('c')!.z) < 0.3);
  }
});

test('달려 지나가던 사람: 남의 화면에서는 맞았어도 내 화면에서 비켜 갔으면 넘어지지 않고, 지금 자리를 바로 알려 모두가 맞는다', () => {
  const { pcs: [a, b, c], pass, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 8, 10));
  lift(0, 1);
  pass(0.4);
  Object.assign(c.people.get('c')!, { z: 13.4, moving: true });   // 소식이 건너가는 사이 달려갔다
  assert.equal(a.play.throwTo(1, 0), true);
  pass(1);
  assert.equal(c.play.mine().state, 'none');
  for (const pc of [a, b]) assert.deepEqual([pc.play.poseOf('c'), pc.people.get('c')!.z], [null, 13.4]);
});

test('걷다가 맞은 사람: 맞기 바로 전에 걷던 소식이 늦게 와도 그대로 넘어져 있다. 3칸 넘게 비켜 간 사람과 한참 뒤에 걷는 사람의 소식은 바로 듣는다', () => {
  for (const [far, wait, down] of [[1.4, 0, true], [2.9, 0.4, true], [3.2, 0, false], [1.4, 0.8, false]] as const) {
    const { pcs: [a, , c], pass, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
    lift(0, 1);
    pass(0.4);
    a.play.throwTo(1, 0);
    for (let n = 0; n < 20 && a.play.poseOf('c') === null; n++) pass(1 / 15);
    if (wait) pass(wait);
    a.hear({ from: 'c', move: { x: 9 + far, z: 10, dir: 'R' }, going: true });
    assert.equal(a.play.poseOf('c') !== null, down, `${far}칸, ${wait}초 뒤`);
    if (!down) continue;
    pass(4);
    const [seen, own] = [a, c].map((pc) => pc.people.get('c')!);
    assert.ok(Math.hypot(seen.x - own.x, seen.z - own.z) < 0.011 && !seen.moving, `${seen.x} ${own.x}`);
  }
});

test('하루 몫을 다 쓴 사람의 던지기: 통로가 던지기를 놓기로 바꾸고 그 자리에서 되돌려 주면, 던진 사람의 화면에서도 곁에 내려선다', () => {
  const { pcs, words, pass, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10)), [a, b] = pcs;
  lift(0, 1);
  pass(0.4);
  const push = words.push.bind(words);
  words.push = (word) => {   // officeLive.ts 의 flushDeeds 가 하는 일
    if (!('deed' in word) || word.deed.k !== 't') return push(word);
    a.hear({ from: 'b', deed: { v: 1, k: 'l', to: 'a' } });
    return push({ from: 'a', deed: { v: 1, k: 'l', to: 'b' } });
  };
  assert.equal(a.play.throwTo(1, 0), true);
  pass(4);
  const own = b.people.get('b')!;
  assert.ok(Math.hypot(own.x - 5, own.z - 10) < 1);
  for (const pc of pcs) {
    const seen = pc.people.get('b')!;
    assert.deepEqual([pc.play.poseOf('b'), pc.play.mine().state], [null, 'none']);
    assert.ok(Math.hypot(seen.x - own.x, seen.z - own.z) < 0.011, `${pc.me}: ${seen.x} ${seen.z}`);
  }
});

test('하이파이브: 둘이 마주 보고 뛰고 짝! 하고 끝난다. 다시 던져져 휘말리면 새 궤적이 이어받는다', () => {
  const { pcs: [a, b, c], pass, post, lift } = room(person('a', 5, 10), person('b', 6, 10), person('c', 9, 10));
  assert.equal(a.play.ask('five', 'b'), true);
  post(); post();
  pass(0.2);
  for (const pc of [a, b, c]) {
    const [left, right] = [pc.play.poseOf('a')!, pc.play.poseOf('b')!];
    assert.deepEqual([left.dir, right.dir], ['R', 'L']);
    assert.ok(left.lift > 0.1 && left.lift === right.lift);
    assert.deepEqual(pc.said, ['a:짝!', 'b:짝!']);
  }
  pass(0.5);
  assert.deepEqual([a.play.poseOf('a'), a.play.step(1 / 60, false).busy], [null, false]);
  // a 가 던진 b 에 c 가 넘어져 누워 있는 동안, b 를 다시 던진 것처럼 이어지는 둘째 던지기.
  lift(0, 1);
  pass(0.3);
  a.play.throwTo(1, 0);
  pass(1.6);
  assert.equal(c.play.mine().state, 'tumble');
  const lying = a.play.poseOf('c')!;
  const tie = { v: 1, k: 'y', a: 'lift', to: 'a', ok: 1 } as const;
  for (const pc of [a, c]) pc.play.hear('b', tie);   // a 는 청한 적이 없어 듣지 않는다 — c 의 화면에서만 들렸다가
  c.play.hear('a', { v: 1, k: 't', to: 'b', x: 5, z: 10, i: [1, 0], near: [['c', lying.x, lying.z, 0]] });
  for (let t = 0; t < 4; t += 1 / 60) c.play.step(1 / 60, false);
  assert.equal(c.play.mine().state, 'none');
  assert.ok(c.people.get('c')!.x >= lying.x - 0.01 && !officeHits(grid, c.people.get('c')!.x, c.people.get('c')!.z));
});

test('날아온 물건에 맞으면(bump) 그 자리에서 휘청하고 한마디 할 뿐이다. 장난을 받지 않는 사람 · 놀이 중인 사람 · 없는 사람에게는 아무 일도 없다', () => {
  const pc = new Pc('a', [person('a', 5, 5), person('b', 7, 5), person('c', 9, 5, { plays: false })], []);
  for (const u of ['b', 'c', 'nobody']) pc.play.bump(u, '아야!');
  assert.deepEqual(pc.said, ['b:아야!']);
  pc.play.step(1 / 60, false);
  assert.ok(pc.play.poseOf('b') !== null && pc.play.poseOf('c') === null);
  for (let i = 0; i < 120; i++) pc.play.step(1 / 60, false);
  assert.deepEqual([pc.play.poseOf('b'), pc.play.step(1 / 60, false), pc.placed], [null, { busy: false, changed: false }, []]);
});
