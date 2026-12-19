// 사무실 점검(play-b 갈래): 운동 기구 · 사이렌 · 장외 비행(render/BaePlay.ts). 화면 없이 BaePlay 하나를 돌려, 시계를 손으로 옮기며
// 무엇을 보내고(send) 무엇을 알리는지(message · 효과 표시 HUD) 본다.
//  - 결정 6(v1.170.0 — 돌려 두기가 의도): 운동 기구는 다른 프로그램으로 일하는 동안 돌려 두라고 있는 것이다. 창이 가려져도(pauseExercise) ·
//    포커스를 잃어도 · 통로가 끊겨도(offline) 기구에서 내려오지 않고, 가려진 시간도 운동 시간이다(효과에 상한이 없다). v1.169.0 의 play-03
//    ('포커스를 잃고 2분이면 내려오기') · play-04('10초 넘게 가려졌다 돌아오면 내려오기')는 되돌렸다 — 다시 넣지 않는다.
//  - 기구 위의 소식은 6.5초마다, 포커스를 잃었거나 다 가려진 동안은 8초마다(받는 쪽은 v1.165.0 ~ v1.169.0 도 10초 못 들으면 지운다 — 그 안쪽),
//    속도 단계가 바뀐 장에는 바로 한 번. 보는 사람이 없으면 보내지 않는다.
//  - 겹침: 가려졌다 돌아오거나 아무도 듣지 못한 채 10초가 지난 뒤에는 새 요청 시각으로 다시 올라선다 — 그사이 올라선 사람이 있으면 그 사람이 먼저다.
//  - play-07 · terr-03: 사이렌은 보내는 쪽만 30초 간격(받는 쪽은 거르지 않는다 — 옛 앱과 화면이 갈리지 않게). 남이 울린 경보에는 그 사람의 이름.
//  - play-02: 남의 장외 비행은 그 사람이 돌아올 때(back · 다음 움직임 · 떠남 · 60초)까지 거리에 누워 있다 — 그 사람의 화면과 같다.
//  (방구 공기 100% 에 방 안 사람이 모두 2초 쓰러지는 것 — '장난 받지 않기'를 켠 사람도 — 은 의도한 동작이라 그대로다: gap-03, 2026-12-18 한솔 확인)
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

type Deed = { v: 1; k: 'e'; a: string; p?: string | null; t?: number; b?: number };
interface Hud { alarm: boolean; alarmBy: string; elapsed: number; activity: string; down: boolean; run: { tier: number; seconds: number } }
interface Person { u: string; x: number; z: number; dir: 'D'; moving: boolean; walkT: number; seated: boolean; plays: boolean; goal: null; path: never[] }
interface Lab {
  frame(w: Person, people: Person[], reduced: boolean, editing: boolean, unfocused?: boolean): void;
  setProps(props: unknown[]): void; interact(w: Person): boolean; stop(): void; pauseExercise(): void; offline(): void; ring(send?: boolean, by?: string): void;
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

test('결정 6: 가려져도 기구에서 내려오지 않고 가려진 시간도 운동 시간이다 — 몇 분이 지나도 · 효과에 상한 없이', async (t) => {
  const { lab, sent, clock, hud } = await labOf(t);
  const w = person('me', 5.5, 10);
  const frame = (ms: number) => { clock.now += ms; lab.frame(w, [w], false, false); };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 8; i++) frame(250);
  assert.equal(hud()?.elapsed, 2);
  // 12초 가려졌다 돌아온다(v1.169.0 은 여기서 내려왔다): 그대로이고, 가려진 12초가 운동 시간에 더해진다
  lab.pauseExercise(); clock.now += 12_000; frame(250);
  assert.equal(lab.occupied, true);
  assert.equal(lab.exercising, true);
  assert.equal(hud()?.elapsed, 14);
  // 10분 가려졌다 돌아온다: 여전히 그대로, 그 10분도 운동이다(3초마다의 칸도 한꺼번에 찬다 — 효과에 상한이 없다)
  lab.pauseExercise(); clock.now += 600_000; frame(250);
  assert.equal(lab.occupied, true);
  assert.equal(hud()?.elapsed, 614);
  assert.equal(hud()?.run.tier, 4);
  assert.ok((hud()?.run.seconds ?? 0) >= 6 * 200, `run ${hud()?.run.seconds}`);
  assert.equal(gyms(sent).filter((deed) => deed.p === null).length, 0, 'never stepped off');
});

test('결정 6: 포커스를 잃은 채 몇 분이 지나도 내려오지 않는다 — 그동안 소식은 8초마다(받는 쪽 10초의 안쪽)', async (t) => {
  const { lab, sent, notes, clock } = await labOf(t);
  const w = person('me', 5.5, 10), people = [w, person('two', 1, 1)];
  const frame = (ms: number, unfocused: boolean) => { clock.now += ms; lab.frame(w, people, false, false, unfocused); };
  lab.setProps([TREADMILL]);
  frame(250, false);
  assert.ok(lab.interact(w));
  // 속도 단계가 4 에 닿을 때까지는 보고 있다가(단계마다 바로 한 번 나간다) 다른 프로그램으로 간다. 15장/초(0.067초)로 그린다.
  for (let i = 0; i < 4 * 30; i++) frame(250, false);
  const from = gyms(sent).length, at: number[] = [];
  let seen = from;
  for (let i = 0; i < 15 * 600; i++) {
    frame(1000 / 15, true);
    const all = gyms(sent);
    for (; seen < all.length; seen++) at.push(clock.now / 1000);
  }
  assert.equal(lab.occupied, true, '10 minutes unfocused: still on');
  assert.deepEqual(notes, [], 'and nothing to say');
  assert.ok(gyms(sent).slice(from).every((deed) => deed.p === 'run'), 'never stepped off');
  const gaps = at.slice(1).map((time, i) => time - at[i]);
  assert.ok(gaps.length >= 70, String(gaps.length));
  for (const gap of gaps) assert.ok(gap > 7.9 && gap <= 8 + 1 / 15 + 1e-9, `every 8 s while unfocused (the other screens forget a user after 10 s): ${gap}`);
  // 포커스가 돌아오면 다시 6.5초마다
  const back = gyms(sent).length;
  for (let i = 0; i < 4 * 30; i++) frame(250, false);
  assert.ok(gyms(sent).length - back >= 4, 'focused again: every 6.5 s');
});

test('결정 6: 다 가려져 그리지 않는 동안은 타이머가 8초마다 같은 요청 시각으로 알린다 — 보는 사람이 없으면 보내지 않는다', async (t) => {
  const { lab, sent, clock } = await labOf(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = person('me', 5.5, 10);
  let people = [w, person('two', 1, 1)];
  const frame = (ms: number) => { clock.now += ms; lab.frame(w, people, false, false); };
  const wait = (ms: number) => { for (let i = 0; i < ms / 100; i++) { clock.now += 100; t.mock.timers.tick(100); } };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 4 * 30; i++) frame(250);
  const told = gyms(sent).at(-1)!, from = gyms(sent).length;
  lab.pauseExercise();
  wait(40_000);
  const away = gyms(sent).slice(from);
  assert.ok(away.length >= 4 && away.length <= 6, `about every 8 s while hidden: ${away.length}`);
  assert.ok(away.every((deed) => deed.p === 'run' && deed.t === told.t), 'the same claim, not a new one');
  // 돌아오면 타이머는 멈춘다
  frame(250);
  const after = gyms(sent).length;
  wait(20_000);
  assert.ok(gyms(sent).length - after <= 1, 'no timer once drawing again');
  // 혼자면 가려진 동안에도 보내지 않는다
  people = [w];
  frame(250);
  const alone = gyms(sent).length;
  lab.pauseExercise();
  wait(40_000);
  assert.equal(gyms(sent).length, alone);
});

test('결정 6 · 겹침: 가려졌다 돌아오면 새 요청 시각으로 다시 올라선다 — 아무도 없었으면 그대로, 그사이 먼저 올라선 사람이 있으면 그 사람이 남는다', async (t) => {
  const { lab, sent, notes, clock } = await labOf(t);
  const w = person('me', 5.5, 10), two = person('two', 1, 1);
  const frame = (ms: number, people = [w, two]) => { clock.now += ms; lab.frame(w, people, false, false); };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 8; i++) frame(250);
  const first = gyms(sent).at(-1)!.t!;
  // 1분 가려졌다(메인은 20초 뒤 통로를 내려놓는다 — 무대는 offline 을 듣는다). 돌아와 아직 아무도 안 보이면 보내지 않고 운동만 한다.
  lab.pauseExercise(); clock.now += 30_000; lab.offline(); clock.now += 30_000;
  const before = gyms(sent).length;
  frame(250, [w]);
  assert.equal(lab.occupied, true);
  assert.equal(gyms(sent).length, before);
  // 다시 붙어 보는 사람이 생긴 장에 바로 새 시각으로 알린다
  frame(250);
  const again = gyms(sent).slice(before);
  assert.equal(again.length, 1);
  assert.equal(again[0].p, 'run');
  assert.ok(again[0].t! > first, 'a new claim');
  // 아무도 그 기구에 올라서지 않았으면 그대로 이어진다(내 옛 소식이 늦게 와도 남의 화면은 새 시각을 지킨다 — 여기서는 내 화면만 본다)
  for (let i = 0; i < 40; i++) frame(250);
  assert.equal(lab.occupied, true);
  // 또 가려진 사이 'two' 가 그 기구에 올라섰다(그 사람의 요청 시각은 내 돌아온 시각보다 이르다): 그 사람이 남고 나는 '사용 중'으로 내려온다
  lab.pauseExercise(); clock.now += 60_000;
  const theirs = Date.now() - 30_000;
  frame(250);
  const mine = gyms(sent).at(-1)!;
  assert.ok(mine.t! > theirs);
  lab.hear('two', { v: 1, k: 'e', a: 'gym', p: 'run', t: theirs });
  assert.equal(lab.occupied, false);
  assert.equal(notes.at(-1), '러닝머신 사용 중 · 동료가 내려온 뒤에 이용하세요.');
  assert.deepEqual(gyms(sent).at(-1), { v: 1, k: 'e', a: 'gym', p: null, t: mine.t }, 'and the others hear me step off');
});

test('결정 6 · 겹침: 아무도 듣지 못한 채 10초가 지난 뒤 보는 사람이 오면 그 장에 새 시각으로 알린다 · 통로가 끊겨도 운동은 이어진다', async (t) => {
  const { lab, sent, clock } = await labOf(t);
  const w = person('me', 5.5, 10), two = person('two', 1, 1);
  const frame = (ms: number, people: Person[]) => { clock.now += ms; lab.frame(w, people, false, false); };
  lab.setProps([TREADMILL]);
  frame(250, [w]);
  assert.ok(lab.interact(w));
  const claim = gyms(sent).at(-1)!.t!;
  for (let i = 0; i < 4 * 20; i++) frame(250, [w]);
  assert.equal(gyms(sent).length, 1, 'alone: only the first claim');
  frame(250, [w, two]);
  assert.equal(gyms(sent).length, 2, 'someone came: told at once');
  assert.ok(gyms(sent).at(-1)!.t! > claim);
  lab.offline();
  for (let i = 0; i < 8; i++) frame(250, [w]);
  assert.equal(lab.occupied, true, 'the channel dropped: still on');
  assert.ok(gyms(sent).every((deed) => deed.p === 'run'));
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

test('결정 6: 내려오기는 기구에서 멀어지거나 · 앉거나 · 꾸미기를 켤 때뿐이다 — 오래 비운 창이라고 내리는 글은 다시 넣지 않는다', async (t) => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/features/office/render/BaePlay.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /창을 오래 비워/);
  assert.doesNotMatch(source, /GYM_IDLE/);
  assert.match(source, /돌려 두기가 의도/);
  // 가려진 동안 메인이 통로를 붙들어 두는 시간(electron/officeLiveChannel.ts)이 바뀌면 위의 머리말 · armAway 의 설명도 바뀌어야 한다
  const channel = readFileSync(new URL('../electron/officeLiveChannel.ts', import.meta.url), 'utf8');
  assert.match(channel, /hide: 20_000/);
  const { lab, sent, clock } = await labOf(t);
  const w = person('me', 5.5, 10);
  const frame = (ms: number, editing = false) => { clock.now += ms; lab.frame(w, [w], false, editing, true); };
  lab.setProps([TREADMILL]);
  frame(250);
  assert.ok(lab.interact(w));
  for (let i = 0; i < 4 * 60 * 5; i++) frame(250);
  assert.equal(lab.occupied, true);
  frame(250, true);
  assert.equal(lab.occupied, false, 'decorating ends it');
  assert.equal(gyms(sent).at(-1)?.p, null);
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
