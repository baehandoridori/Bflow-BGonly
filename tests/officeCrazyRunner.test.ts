/** 미친놈들 아케이드 — 판 하나를 돌리는 것(crazyRunner.ts): 준비 · 멈춤 · 이어 하기의 시간과 키. 그림판은 아무것도 그리지 않는 흉내다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CrazyRunner } from '../src/features/office/crazy/crazyRunner.ts';
import type { CrazyPhase } from '../src/features/office/crazy/crazyRunner.ts';
import type { CrazySound } from '../src/features/office/crazy/crazySound.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import type { CrazyKit } from '../src/features/office/crazy/rules/types.ts';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';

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
