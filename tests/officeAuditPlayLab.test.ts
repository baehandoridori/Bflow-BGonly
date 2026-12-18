// 사무실 점검(play-b 갈래): 운동 기구 · 사이렌 · 장외 비행(render/BaePlay.ts). 화면 없이 BaePlay 하나를 돌려, 시계를 손으로 옮기며
// 무엇을 보내고(send) 무엇을 알리는지(message · 효과 표시 HUD) 본다.
//  - play-04: 창이 가려졌다(pauseExercise) 돌아온 첫 장이 가려져 있던 시간을 안다 — 10초(GYM_TIMEOUT) 넘게 가려졌으면 기구에서 내려온다
//    (남의 화면은 그동안 소식이 없어 이미 나를 내렸다). 가려진 시간은 운동 시간에 더하지 않는다.
//  - play-03: 기구 위의 소식은 6.5초마다(받는 쪽은 10초 못 들으면 지운다 — 7초 넘게 늘리지 않는다), 속도 단계가 바뀐 장에는 바로 한 번.
//    창이 포커스를 잃은 채 2분이 지나면 저절로 내려온다.
//  - play-07 · terr-03: 사이렌은 보내는 쪽만 30초 간격(받는 쪽은 거르지 않는다 — 옛 앱과 화면이 갈리지 않게). 남이 울린 경보에는 그 사람의 이름.
//  - play-02: 남의 장외 비행은 그 사람이 돌아올 때(back · 다음 움직임 · 떠남 · 60초)까지 거리에 누워 있다 — 그 사람의 화면과 같다.
//  (방구 공기 100% 에 방 안 사람이 모두 2초 쓰러지는 것 — '장난 받지 않기'를 켠 사람도 — 은 의도한 동작이라 그대로다: gap-03, 2026-12-18 한솔 확인)
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

type Deed = { v: 1; k: 'e'; a: string; p?: string | null; t?: number; b?: number };
interface Hud { alarm: boolean; alarmBy: string; elapsed: number; activity: string; down: boolean }
interface Person { u: string; x: number; z: number; dir: 'D'; moving: boolean; walkT: number; seated: boolean; plays: boolean; goal: null; path: never[] }
interface Lab {
  frame(w: Person, people: Person[], reduced: boolean, editing: boolean, unfocused?: boolean): void;
  setProps(props: unknown[]): void; interact(w: Person): boolean; stop(): void; pauseExercise(): void; ring(send?: boolean, by?: string): void;
  hear(id: string, deed: Deed): void; moved(id: string): void; launch(target: string, x: number, z: number, ix: number, iz: number, power: number): boolean;
  returnToRoom(): void; airborne(id: string): boolean; pose(id: string, base: null): { lift?: number; streetFall?: boolean } | null;
  readonly occupied: boolean; readonly exercising: boolean; readonly active: boolean; readonly away: boolean; readonly flightFrom: { x: number; z: number } | null;
  dispose(): void;
}
type LabClass = new (host: unknown, me: string, wake: () => void, message: (text: string) => void, send: (deed: Deed) => void, visible: () => boolean, name?: (id: string) => string | null) => Lab;

let bundled: Promise<LabClass> | null = null;
const loadPlay = () => bundled ??= build({ entryPoints: ['src/features/office/render/BaePlay.ts'], format: 'esm', platform: 'node', bundle: true, write: false })
  .then((out) => import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64')))
  .then((module: { BaePlay: LabClass }) => module.BaePlay);

const person = (u: string, x: number, z: number, plays = true): Person => ({ u, x, z, dir: 'D', moving: false, walkT: 0, seated: false, plays, goal: null, path: [] });
const TREADMILL = { kind: 'treadmill', x: 5, z: 9, id: 'run', rot: 0 };

/** 시계(ms)를 손으로 옮기는 BaePlay 하나. 보낸 것 · 알린 글 · 마지막 효과 표시를 모은다. */
async function labOf(t: TestContext, me = 'me', name?: (id: string) => string | null) {
  const BaePlay = await loadPlay();
  const clock = { now: 1000 };
  t.mock.method(performance, 'now', () => clock.now);
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ setAttribute() {}, remove() {}, className: '' }) } });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'document', before); else Reflect.deleteProperty(globalThis, 'document'); });
  const sent: Deed[] = [], notes: string[] = [];
  let hud: Hud | null = null;
  const host = { append() {}, dispatchEvent(event: CustomEvent<Hud>) { hud = event.detail; return true; } };
  const lab = new BaePlay(host, me, () => {}, (text) => notes.push(text), (deed) => sent.push(deed), () => true, name);
  t.after(() => lab.dispose());
  return { lab, sent, notes, clock, hud: () => hud as Hud | null };
}
const gyms = (sent: Deed[]) => sent.filter((deed) => deed.a === 'gym');

test('play-04: 10초 넘게 가려졌다 돌아오면 기구에서 내려온다 — 짧게 가려지면 그대로이고, 가려진 시간은 운동 시간이 아니다', async (t) => {
  const { lab, sent, clock, hud } = await labOf(t);
  const w = person('me', 5.5, 10);
  const frame = (ms: number) => { clock.now += ms; lab.frame(w, [w], false, false); };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 8; i++) frame(250);
  assert.equal(hud()?.elapsed, 2);
  // 5초 가려졌다 돌아온다: 기구 위 그대로, 운동 시간은 가려진 동안 늘지 않는다(첫 장은 공백을 재기만 한다)
  lab.pauseExercise(); clock.now += 5000; frame(250);
  assert.equal(lab.occupied, true);
  assert.equal(hud()?.elapsed, 2);
  for (let i = 0; i < 4; i++) frame(250);
  assert.equal(hud()?.elapsed, 3, 'and the next frames count again');
  // 12초 가려졌다 돌아온다: 그 장에서 내려오고, 내려왔다고 알린다(p:null)
  const before = gyms(sent).length;
  lab.pauseExercise(); clock.now += 12_000; frame(250);
  assert.equal(lab.occupied, false);
  assert.deepEqual(gyms(sent).slice(before).map((deed) => deed.p), [null]);
});

test('play-03: 기구 위의 소식은 6.5초마다, 속도 단계가 바뀐 장에 바로 한 번 — 3초마다 보내지 않는다', async (t) => {
  const { lab, sent, clock } = await labOf(t);
  const w = person('me', 5.5, 10), other = person('two', 1, 1), people = [w, other];
  const frame = (ms: number) => { clock.now += ms; lab.frame(w, people, false, false); };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  const at: number[] = [], tiers: number[] = [];
  let seen = 0;
  for (let i = 0; i < 4 * 90; i++) {
    frame(250);
    const all = gyms(sent);
    for (; seen < all.length; seen++) { at.push(clock.now / 1000); tiers.push(all[seen].b ?? 0); }
  }
  assert.equal(lab.exercising, true);
  const gaps = at.slice(1).map((time, i) => time - at[i]);
  assert.ok(Math.max(...gaps) <= 6.5 + 0.25 + 1e-9, `no gap longer than 6.5 s (the other screens forget a user after 10 s): ${gaps.join(', ')}`);
  // 단계는 1 → 4 로 오르고, 오른 장마다 바로 그 단계를 싣는다
  const raised = tiers.filter((tier, i) => i > 0 && tier !== tiers[i - 1]);
  assert.deepEqual(raised, [1, 2, 3, 4]);
  // 단계가 4 에 닿은 뒤로는 6.5초마다만 — 전에는 3초마다(충전이 찰 때마다) 보냈다
  const settled = at.filter((time, i) => i > 0 && tiers[i] === 4 && tiers[i - 1] === 4);
  const settledGaps = settled.slice(1).map((time, i) => time - settled[i]);
  assert.ok(settledGaps.length >= 8);
  for (const gap of settledGaps) assert.ok(Math.abs(gap - 6.5) < 0.26, String(gap));
  assert.ok(gyms(sent).length <= 20, `90 s on the treadmill: ${gyms(sent).length} messages (it was about 30)`);
});

test('play-03: 창이 포커스를 잃은 채 2분이 지나면 기구에서 내려온다 — 그 사이 한 번이라도 창을 보면 다시 센다', async (t) => {
  const { lab, sent, notes, clock } = await labOf(t);
  const w = person('me', 5.5, 10);
  const frame = (ms: number, unfocused: boolean) => { clock.now += ms; lab.frame(w, [w], false, false, unfocused); };
  lab.setProps([TREADMILL]);
  frame(250, false);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 4 * 100; i++) frame(250, true);
  frame(250, false);
  for (let i = 0; i < 4 * 100; i++) frame(250, true);
  assert.equal(lab.occupied, true, '100 s, a look, 100 s: still on');
  for (let i = 0; i < 4 * 21; i++) frame(250, true);
  assert.equal(lab.occupied, false, 'two minutes away from the window: off');
  assert.equal(notes.at(-1), '창을 오래 비워 두어 운동 기구에서 내려왔어요.');
  assert.equal(gyms(sent).at(-1)?.p, null, 'and the others hear it');
  // 포커스가 있으면 얼마든지 그대로다(한 번 운동의 길이에는 끝이 없다 — 한솔 결정)
  assert.ok(lab.interact(w));
  for (let i = 0; i < 4 * 200; i++) frame(250, false);
  assert.equal(lab.occupied, true);
});

test('play-07 · terr-03: 내 사이렌은 30초에 한 번 — 그 안에 다시 울리면 남은 시간을 알리고 보내지 않는다', async (t) => {
  const { lab, sent, notes, clock, hud } = await labOf(t);
  const w = person('me', 1, 1);
  const frame = () => { clock.now += 50; lab.frame(w, [w, person('two', 3, 3)], false, false); };
  frame();
  lab.ring(); frame();
  assert.deepEqual(sent, [{ v: 1, k: 'e', a: 'alarm' }]);
  assert.equal(hud()?.alarm, true);
  assert.equal(hud()?.alarmBy, '', 'my own alarm names nobody');
  clock.now += 10_000;
  lab.ring();
  assert.equal(sent.length, 1);
  assert.equal(notes.at(-1), '사이렌은 20초 뒤에 다시 울릴 수 있어요.');
  clock.now += 20_000;
  lab.ring();
  assert.equal(sent.length, 2, 'thirty seconds later it rings again');
});

test('play-07 · terr-03: 남이 울린 경보는 거르지 않고, 덮개에 울린 사람의 이름을 싣는다(모르면 \'동료\')', async (t) => {
  const { lab, sent, clock, hud } = await labOf(t, 'me', (id) => (id === 'two' ? '민지' : null));
  const w = person('me', 1, 1);
  const frame = () => { clock.now += 50; lab.frame(w, [w, person('two', 3, 3), person('three', 4, 4)], false, false); };
  frame();
  lab.hear('two', { v: 1, k: 'e', a: 'alarm' }); frame();
  assert.equal(hud()?.alarm, true);
  assert.equal(hud()?.alarmBy, '민지');
  clock.now += 1000;
  lab.hear('three', { v: 1, k: 'e', a: 'alarm' }); frame();
  assert.equal(hud()?.alarmBy, '동료', 'a second alarm a second later still rings (the gap is counted by the sender only)');
  assert.deepEqual(sent, [], 'hearing sends nothing');
  clock.now += 3500; frame();
  assert.deepEqual([hud()?.alarm, hud()?.alarmBy], [false, '']);
});

test('play-02: 남의 장외 비행은 돌아올 때까지 남는다 — 다음 움직임(떨어진 뒤) · 떠남 · 60초에 끝나고, 쉬는 무대는 다시 그리지 않는다', async (t) => {
  const { lab, clock } = await labOf(t, 'watch');
  const me = person('watch', 0, 5), two = person('two', 4, 13);
  let people = [me, two];
  const frame = (ms: number) => { clock.now += ms; lab.frame(me, people, false, false); };
  frame(50);
  assert.ok(lab.launch('two', 4, 13, 0, 1, 1));
  frame(500);
  lab.moved('two');
  assert.equal(lab.airborne('two'), true, 'a move heard while still falling is an old one (the thrown person sends none until back)');
  for (let i = 0; i < 100; i++) frame(50);
  assert.equal(lab.airborne('two'), true);
  assert.equal(lab.pose('two', null)?.streetFall, true, 'lying in the street, as on their own screen');
  assert.equal(lab.active, false, 'and lying still needs no new pictures');
  lab.moved('two');
  assert.equal(lab.airborne('two'), false, 'their next move: back in the office');
  // 60초가 지나면 소식을 놓쳤어도 끝난다
  assert.ok(lab.launch('two', 4, 13, 0, 1, 1));
  frame(59_000);
  assert.equal(lab.airborne('two'), true);
  frame(1_500);
  assert.equal(lab.airborne('two'), false);
  // 떠나면 끝난다
  assert.ok(lab.launch('two', 4, 13, 0, 1, 1));
  frame(5_000);
  people = [me];
  frame(50);
  assert.equal(lab.airborne('two'), false);
});

test('play-02: 내 비행은 던져진 자리를 알고(돌아올 자리를 고를 때), 내 움직임 소식으로는 끝나지 않는다', async (t) => {
  const { lab, clock } = await labOf(t);
  const me = person('me', 2, 13);
  const frame = (ms: number) => { clock.now += ms; lab.frame(me, [me], false, false); };
  frame(50);
  assert.equal(lab.flightFrom, null);
  assert.ok(lab.launch('me', 2, 13, 0, 1, 1));
  assert.deepEqual(lab.flightFrom, { x: 2, z: 13 });
  for (let i = 0; i < 80; i++) frame(50);
  lab.moved('me');
  assert.equal(lab.airborne('me'), true);
  assert.equal(lab.away, true);
  lab.returnToRoom();
  assert.equal(lab.flightFrom, null);
});
