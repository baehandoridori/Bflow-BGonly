/** 미친놈들 아케이드 — 판 하나를 돌리는 것(crazyRunner.ts · 인터넷 판은 online/crazyOnlineRunner.ts): 준비 · 멈춤 · 이어 하기의 시간과 키. 그림판은 아무것도 그리지 않는 흉내다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CrazyRunner } from '../src/features/office/crazy/crazyRunner.ts';
import type { CrazyPhase } from '../src/features/office/crazy/crazyRunner.ts';
import type { CrazySound } from '../src/features/office/crazy/crazySound.ts';
import { CrazyOnlineRunner } from '../src/features/office/crazy/online/crazyOnlineRunner.ts';
import type { CrazySession } from '../src/features/office/crazy/online/crazySession.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import type { CrazyKit } from '../src/features/office/crazy/rules/types.ts';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { CALM, Internet, gather, kick } from './helpers/crazyOnline.ts';

// ── 흉내: 그림판 · 화면 한 장마다의 차례 · 시계 ───────────────────────────────

let now = 0, frames: ((time: number) => void)[] = [];
const pixels = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
function fakeCanvas(): HTMLCanvasElement {
  const canvas = { width: 1, height: 1, style: {} }, known: Record<string, unknown> = { canvas, measureText: () => ({ width: 6 }), createImageData: pixels, getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h) };
  const brush = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => undefined), set: () => true });
  return { ...canvas, getContext: () => brush } as unknown as HTMLCanvasElement;
}
Object.assign(globalThis, {
  window: globalThis, devicePixelRatio: 1, ImageData: class {},
  requestAnimationFrame: (go: (time: number) => void) => frames.push(go), cancelAnimationFrame: () => { frames = []; }, document: { createElement: fakeCanvas },
});
performance.now = () => now;

/** 이만큼(ms) 화면을 넘긴다. */
function pass(ms: number): void {
  for (const end = now + ms; now < end;) { now += 1000 / 60; const list = frames; frames = []; for (const go of list) go(now); }
}

const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]);
function start(kit: CrazyKit = 'none') {
  const phases: CrazyPhase[] = [], sound = { hear() {}, start() {} } as unknown as CrazySound;
  const run = new CrazyRunner({
    canvas: fakeCanvas(), looks: [{ name: '나', art }, { name: '상대', art }], mine: [0, 1], skill: 1, sound,
    setup: { seed: 1, mode: 'solo', map: 'office', tune: CRAZY_TUNE, players: [{ team: 0, kit, spot: 0 }, { team: 1, kit: 'none', spot: 1 }] },
    onHud() {}, onPhase: (phase) => phases.push(phase), onOver() {}, onPick() {},
  });
  return { run, phases, tap: (code: string) => { run.keys.down(code); run.keys.up(code); } };
}

// ── 시험 ──────────────────────────────────────────────────────────────────────

test('준비하는 동안 톡 친 키는 시작하자마자 나가지 않고, 누르고 있는 방향키는 그대로 듣는다', () => {
  const { run, phases, tap } = start('sande'), [me] = run.match.players, from = me.x;
  pass(500);
  tap('Space'); tap('KeyQ'); run.keys.down('KeyD');
  pass(1300);
  assert.deepEqual(phases, ['ready', 'play']);
  assert.deepEqual([run.match.balloons.length, me.kit], [0, 'sande']);
  assert.ok(me.x > from, String(me.x));
  run.keys.up('KeyD');
  // 멈췄다 이어 할 때도 같다.
  run.pause(); pass(300); run.resume(); tap('Space'); pass(1000);
  assert.deepEqual([phases.slice(2), run.match.balloons.length], [['paused', 'ready', 'play'], 0]);
  // 판이 도는 동안에는 두 틱 사이에 톡 친 것도 듣는다.
  tap('Space'); pass(100);
  assert.equal(run.match.balloons.length, 1);
  run.dispose();
});

test('인터넷 판: 방장의 시계로 넘기고, 창을 연 동안은 걷지 않으며, 자리를 잃었다가 찾으면 알리고, 끝은 확정된 뒤 한 번만 알린다', () => {
  const net = new Internet(CALM, 31), pcs = gather(net, 2), [host, me] = pcs;
  kick(net, pcs, 31, { closeAt: 10, closeGap: 1 });
  me.frozen = true; host.plays = false; // 내 화면은 아래의 돌리개가 넘기고, 방장은 가만히 서 있다
  const { game } = me, { mine } = game, phases: CrazyPhase[] = [], stood: (readonly number[])[] = [], heard: string[] = [], starts: number[] = [];
  const session = { done: false, get view() { return { game: me.party.game, leading: me.party.leading }; }, frame: (at: number, press: () => number, watcher: never) => me.party.frame(at, press, watcher) } as unknown as CrazySession;
  const run = new CrazyOnlineRunner({
    canvas: fakeCanvas(), looks: [{ name: '남', art }, { name: '나', art }], mine: [mine], session, game,
    sound: { hear: (_: unknown, events: { t: string }[]) => heard.push(...events.map(({ t }) => t)), start: (step: number) => starts.push(step) } as unknown as CrazySound,
    onHud() {}, onPhase: (phase) => phases.push(phase), onPick() {}, onStood: (seats) => stood.push(seats),
  });
  /** slow: 화면을 그만큼 띄엄띄엄 넘긴다. */
  const go = (ms: number, until: () => boolean = () => false, slow = 1) => { for (const end = net.now + ms; net.now < end && !until();) { net.run(slow * 16); now = net.now; const list = frames; frames = []; for (const one of list) one(now); } };
  const x = () => run.match.players[mine].x, from = x();
  go(1000);
  run.keys.down('Space'); run.keys.up('Space'); run.keys.down('KeyA');
  assert.deepEqual([phases, x()], [['ready'], from]);
  go(2000);
  assert.deepEqual([phases, starts, run.match.balloons.length], [['ready', 'play'], [0, 1], 0], '기다리는 동안 톡 친 풍선 키는 버린다');
  assert.ok(x() < from, '누르고 있던 방향은 듣는다');
  assert.ok(Math.abs(host.sure.players[mine].x - x()) < 1.5, '방장의 판에서도 걷는다');
  run.idle = true; go(300);
  const stop = x();
  go(500);
  assert.equal(x(), stop, '창을 연 동안은 아무 키도 누르지 않은 것이다');
  run.idle = false; run.pause();
  // 화면이 2초 넘게 멈췄다 돌아오면 그사이의 일은 들려주지 않고 바로 따라잡는다. 그동안 연습 상대가 이었다가 돌려준다.
  const before = heard.length;
  net.run(2500); go(20);
  assert.ok(Math.abs(run.match.tick - host.game.sync.show.tick) < 8, '따라잡았다');
  assert.ok(heard.length - before <= 3, `${heard.length - before}가지를 한꺼번에 들려줬다`);
  assert.deepEqual(stood, []);
  me.party.hide(true, net.now); go(500);
  assert.deepEqual(stood, [], '잠깐은 알리지 않는다');
  go(800);
  assert.deepEqual(stood, [[mine]]);
  me.party.hide(false, net.now); go(600);
  assert.deepEqual(stood, [[mine], []]);
  // 남이 자리를 비우면 바로 알린다(방장이었으면 내가 이어받는다).
  host.party.hide(true, net.now); go(600);
  assert.deepEqual(stood.slice(2), [[1 - mine]]);
  host.party.hide(false, net.now); go(600);
  assert.deepEqual(stood.slice(3), [[]]);
  go(120_000, () => phases.at(-1) === 'over', 8);
  assert.deepEqual(phases, ['ready', 'play', 'over']);
  go(1000);
  assert.equal(heard.filter((name) => name === 'over').length, 1);
  assert.equal(run.match, game.sync.sure);
  run.dispose();
});
