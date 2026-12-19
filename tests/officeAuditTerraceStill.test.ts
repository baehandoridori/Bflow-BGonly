// 점검(코덱스 v1.165~v1.168) terr-08: 테라스에 서 있기만 해도 쉬지 않고 다시 그리던 것.
//  - 움직임 '최소'(reduce)면 차 · 행인 · 비와 눈 · 반짝임이 멈춘 한 장이다. 행인이 놀라면 말풍선만 뜨고(튀거나 깜빡이지 않는다) 내려간다.
//  - 테라스는 '다음 장이 이번 장과 달라지나'를 답한다(OfficeTerrace.moving): '최소'가 아니면 차가 늘 달려 참, '최소'면 놀란 행인 ·
//    옅어지는 발자국 · 떨어지는 그림자가 있는 동안만(끝난 모습까지 한 장 더). 무대가 이것을 묻는 것은 통합 단계의 몫이다.
//    테라스는 '최소'를 제 거리(행인)에 넘기고 그 거리에 묻는다 — 하나가 빠지면 '최소'에서도 행인이 걷거나, 놀란 모습이 멈춘 채 남는다(넷째 시험).
//  - 유리 너머 실내 그림(OfficeWindowPreview)은 빛이나 비치는 사람이 바뀐 장에만 다시 칠한다(예전에는 늘 1초에 20번). 사람이 유리 곁을
//    걷는 동안에도 1초에 20번까지만 칠하고, 그 간격 때문에 미루면 무대가 한 장 더 그려 마지막 자리를 칠한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { buildTerraceDeck } from '../src/features/office/render/terraceDeck.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

const bundle = await build({
  stdin: {
    contents: `export {TerraceStreet} from './TerraceStreet.ts';export {OfficeTerrace,terraceUniforms} from './OfficeTerrace.ts';
      export {OfficeWindowPreview} from './OfficeWindowPreview.ts';export {changeWeather} from './terraceWeather.ts';`,
    resolveDir: process.cwd() + '/src/features/office/render',
  },
  format: 'esm', platform: 'node', bundle: true, write: false,
});
const { TerraceStreet, OfficeTerrace, terraceUniforms, OfficeWindowPreview, changeWeather } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

/** A stand-in for the page's canvas: every drawing call does nothing, and the pictures put on it are counted. */
function fakeDocument(t: test.TestContext) {
  const count = { put: 0 };
  const gradient = { addColorStop() {} };
  const document = {
    createElement() {
      const state: Record<string, unknown> = { globalAlpha: 1, fillStyle: '', globalCompositeOperation: 'source-over', imageSmoothingEnabled: true };
      const canvas = { width: 300, height: 150, style: {}, setAttribute() {}, remove() {}, getContext: () => ctx };
      state.canvas = canvas;
      const ctx = new Proxy(state, {
        get(target, key) {
          if (typeof key === 'symbol' || key === 'then') return undefined;
          if (key in target) return target[key];
          if (key === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
          if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
          if (key === 'putImageData') return () => { count.put += 1; };
          return () => {};
        },
        set(target, key, value) { target[key as string] = value; return true; },
      });
      return canvas;
    },
  };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => { if (saved) Object.defineProperty(globalThis, 'document', saved); else Reflect.deleteProperty(globalThis, 'document'); });
  return count;
}

const terrace = { id: 't', name: '발코니', kind: 'terrace' as const, floor: '#887766', wall: '#887766' };
function deckPlace() {
  const grid = buildOfficeGrid({ rooms: [{ ...terrace, rects: [{ x: -13, z: 11, w: 34, d: 3 }, { x: 8, z: 14, w: 6, d: 2 }] }], wallItems: [] });
  const spaces = officeSpaces(grid);
  return { grid, spaces, deck: buildTerraceDeck(grid, spaces, 1)! };
}
/** a camera like the stage's over the terrace: the street on both sides of the deck is in the lower half of the picture */
function terraceCamera() {
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 300);
  camera.position.set(9, 14, 34); camera.lookAt(9, -2, 14); camera.updateMatrixWorld();
  return camera;
}
type Walker = { sprite: { position: { x: number }; visible: boolean }; reacting: boolean; startled: number };

test('움직임 \'최소\': the people on the street stand still, and a fright is a bubble that does not hop or blink — then it goes, with one more picture', t => {
  const drawn = fakeDocument(t);
  const { deck } = deckPlace();
  const street = new TerraceStreet();
  street.setDeck(deck);
  const camera = terraceCamera(), sun = districtLight(720, 'sun', 5);
  const walkers = (street as unknown as { walkers: Walker[] }).walkers;
  const xs = () => walkers.map((w) => w.sprite.position.x);
  street.update(camera, sun, 10, undefined, true);
  assert.ok(walkers.some((w) => w.sprite.visible), 'the camera sees the street');
  const before = xs();
  for (const now of [10.1, 10.2, 10.3]) street.update(camera, sun, now, undefined, true);
  assert.deepEqual(xs(), before, 'nobody walks');
  assert.equal(street.moving(10.3), false, 'nothing changes from one picture to the next: the stage may rest');
  street.update(camera, sun, 10.4, undefined, false);
  assert.notDeepEqual(xs(), before, 'without 최소 they walk on (as before)');

  // a fart beside the rail: the nearest people are startled (the first a moment later)
  const fart = { x: 9, z: 15.5, moving: false, gasAt: 20 };
  street.update(camera, sun, 20, fart, true);
  assert.ok(street.moving(20), 'a fright is coming');
  street.update(camera, sun, 20.4, fart, true);
  assert.ok(walkers.some((w) => w.reacting), 'someone shows it');
  const puts = drawn.put;
  for (const now of [20.5, 20.62, 20.75, 20.9, 21.3]) street.update(camera, sun, now, fart, true);
  assert.equal(drawn.put, puts, 'the bubble stands still: no hop, no blink, nothing to draw again');
  assert.ok(street.moving(21.3));
  // after the fright: the picture still shows the bubble, so one more picture is owed — then rest
  assert.ok(street.moving(24), 'one more picture to take the bubble down');
  street.update(camera, sun, 24, fart, true);
  assert.equal(walkers.some((w) => w.reacting), false);
  assert.equal(street.moving(24.1), false);
  street.dispose();
});

test('without 최소 a fright hops and blinks as before', t => {
  const drawn = fakeDocument(t);
  const street = new TerraceStreet();
  street.setDeck(deckPlace().deck);
  const camera = terraceCamera(), sun = districtLight(720, 'sun', 5);
  const fart = { x: 9, z: 15.5, moving: false, gasAt: 20 };
  street.update(camera, sun, 20, fart);
  street.update(camera, sun, 20.4, fart);
  const puts = drawn.put;
  for (const now of [20.5, 20.62, 20.75, 20.9]) street.update(camera, sun, now, fart);
  assert.ok(drawn.put > puts);
  street.dispose();
});

test('움직임 \'최소\': footprints in the snow and the shadow of a falling person still ask for pictures until they are gone', t => {
  fakeDocument(t);
  const street = new TerraceStreet();
  street.setDeck(deckPlace().deck);
  const camera = terraceCamera(), snow = districtLight(720, 'snow', 0);
  street.update(camera, snow, 1, { x: 9, z: 14.25, moving: true, gasAt: -100 }, true);
  street.update(camera, snow, 1.2, { x: 9, z: 14.95, moving: true, gasAt: -100 }, true);
  assert.ok(street.moving(1.3), 'the prints fade');
  street.update(camera, snow, 9, { x: 9, z: 14.95, moving: false, gasAt: -100 }, true);
  assert.equal(street.moving(9.1), false, 'all gone');
  street.update(camera, snow, 10, { x: 9, z: 14.95, moving: false, gasAt: -100, fall: { x: 9, y: 0, z: 17, impact: -1 } }, true);
  assert.ok(street.moving(10.1), 'a shadow on the street');
  street.update(camera, snow, 10.2, { x: 9, z: 14.95, moving: false, gasAt: -100, fall: null }, true);
  assert.equal(street.moving(10.3), false);
  // somebody thrown out lies on the street until they come back (up to 60 seconds): the shadow moves while they fall, then stays —
  // one more picture after the last move, then the stage may rest (it was a picture every 0.12 seconds for the whole minute)
  const lying = { x: 9, y: 0.2, z: 17, impact: 0.8 };
  street.update(camera, snow, 20, { x: 9, z: 14.95, moving: false, gasAt: -100, fall: { x: 9, y: 3, z: 16.5, impact: -0.4 } }, true);
  assert.ok(street.moving(20.1), 'falling');
  street.update(camera, snow, 20.2, { x: 9, z: 14.95, moving: false, gasAt: -100, fall: lying }, true);
  assert.ok(street.moving(20.3), 'it moved in this picture: one more');
  for (const now of [26, 32]) {
    street.update(camera, snow, now, { x: 9, z: 14.95, moving: false, gasAt: -100, fall: { ...lying } }, true);
    assert.equal(street.walkers.some((p: { reacting: boolean }) => p.reacting), false);
    assert.equal(street.moving(now + 0.1), false, `lying still at ${now}`);
  }
  street.dispose();
});

test('the terrace: cars, rain and the shine stop under 최소 (the sky still follows the minute and the weather), and it says when a picture is owed', t => {
  const drawn = fakeDocument(t);
  changeWeather({ mode: 'rain', live: true, enabled: true });
  t.after(() => changeWeather({ mode: 'auto' }));
  const uniforms = terraceUniforms();
  const scene = new OfficeTerrace(uniforms);
  const { grid, spaces } = deckPlace();
  scene.setDeck(grid, spaces, 1);
  // 낮에는 해 그림자 지도를 그리므로 그림판을 바꾸는 손잡이도 있어야 한다(밤에 돌리면 부르지 않는다).
  const renderer = { render() {}, clearDepth() {}, clear() {}, getRenderTarget() { return null; }, setRenderTarget() {}, info: { render: { calls: 0 } } };
  const camera = terraceCamera();
  const cars = (scene as unknown as { vehicles: { position: { x: number } }[] }).vehicles;
  const where = () => cars.map((car) => car.position.x);
  // the people on the street are the terrace's own street: the terrace hands 최소 on to them, and asks them whether a picture is owed
  const walkers = (scene as unknown as { pedestrians: { walkers: Walker[] } }).pedestrians.walkers;
  const steps = () => walkers.map((w) => w.sprite.position.x);
  type Input = { x: number; z: number; moving: boolean; gasAt: number };
  const draw = (seconds: number, reduce?: boolean, input?: Input) => scene.update(renderer, camera, { x: 9, z: 13 }, 0, 320, 180, seconds, input, reduce);
  draw(100);
  const moving = where(), walking = steps();
  draw(101);
  assert.notDeepEqual(where(), moving, 'the cars drive (as before)');
  assert.notDeepEqual(steps(), walking, 'and the people walk (as before)');
  assert.equal(uniforms.seconds.value, 101);
  draw(102, true);
  const stopped = where(), standing = steps();
  for (const seconds of [103, 110, 160]) draw(seconds, true);
  assert.deepEqual(where(), stopped, 'the cars stand where they were when 최소 came on');
  assert.ok(walkers.some((w) => w.sprite.visible), 'the camera sees the street');
  assert.deepEqual(steps(), standing, 'so do the people on the street: the terrace tells its street');
  assert.equal(uniforms.seconds.value, 102, 'the rain and the shine are one picture');
  assert.equal(uniforms.rainSnow.value.x, 1, 'it is still raining in that picture');
  assert.equal(scene.moving(160, true), false, 'nothing moves: the stage may rest on the terrace');
  assert.equal(scene.moving(160, false), true, 'without 최소 the cars always drive');

  // a fart by the rail under 최소: the street is startled, and the terrace asks for pictures for as long as it is —
  // the bubbles come up, stand still (no hop, no blink, nobody walks on), and go down with one more picture
  const fart = { x: 9, z: 15.5, moving: false, gasAt: 170 };
  draw(170, true, fart);
  assert.ok(scene.moving(170, true), 'a fright is coming: the terrace says so (it asks its street)');
  draw(170.4, true, fart);
  assert.ok(walkers.some((w) => w.reacting), 'someone shows it');
  const puts = drawn.put;
  for (const seconds of [170.5, 170.62, 170.75, 171, 172]) {
    draw(seconds, true, fart);
    assert.ok(scene.moving(seconds, true), `still startled at ${seconds}`);
  }
  assert.equal(drawn.put, puts, 'the bubble stands still: nothing to draw again');
  assert.deepEqual(steps(), standing, 'and nobody walks on');
  // a fright lasts 2.65 seconds (the second person's starts a little later). The picture still shows the bubbles, so one more is owed — then rest.
  assert.ok(scene.moving(174, true), 'one more picture to take the bubbles down');
  draw(174, true, fart);
  assert.equal(walkers.some((w) => w.reacting), false);
  assert.equal(scene.moving(174.1, true), false, 'then the stage may rest again');
  draw(175);
  assert.notDeepEqual(where(), stopped, 'and the cars drive on when 최소 is off again');
  assert.notDeepEqual(steps(), standing, 'and the people walk on');
  scene.dispose();
});

test('the window seen from the terrace is painted again only when the light or a person behind the glass changes — not twenty times a second', t => {
  fakeDocument(t);
  const preview = new OfficeWindowPreview();
  const base = new MeshBasicMaterial();
  const pane = new Mesh(new BoxGeometry(4, 3, 0.1), base);
  preview.addPane(pane, 0, true, 2, 6, 5);
  const sprite = new DataTexture(new Uint8Array(32 * 48 * 4).fill(255), 32, 48);
  const person = { mesh: { position: { x: 3, y: 0, z: 4.2 } }, textures: { D0: sprite }, frame: 'D0' };
  preview.people.add(person as never);
  const indoor = () => true;
  const painted = () => ((pane.material as MeshBasicMaterial).map?.version ?? 0);
  preview.draw(true, 0, 0, 1, indoor);
  assert.notEqual(pane.material, base, 'the glass shows the room');
  const first = painted();
  assert.ok(first > 0);
  for (const seconds of [1.05, 1.1, 1.5, 9]) preview.draw(true, 0, 0, seconds, indoor);
  assert.equal(painted(), first, 'nothing changed: not painted again');
  person.mesh.position.x = 3.5;
  assert.equal(preview.draw(true, 0, 0, 9.01, indoor), false, 'painted at once: nothing is owed');
  assert.equal(painted(), first + 1, 'the person behind the glass moved');
  assert.equal(preview.draw(true, 0, 0, 9.02, indoor), false);
  assert.equal(painted(), first + 1);
  // Still the same 1/20 second: the step waits, and the stage is told one more picture is owed.
  person.mesh.position.x = 3.6;
  assert.equal(preview.draw(true, 0, 0, 9.03, indoor), true, 'a change inside the same 1/20 second waits — and says so');
  assert.equal(painted(), first + 1);
  // The next 1/20 second: the last place is painted even though nobody moved since.
  assert.equal(preview.draw(true, 0, 0, 9.06, indoor), false, 'caught up');
  assert.equal(painted(), first + 2, 'the person who stopped is painted where they stopped');
  sprite.needsUpdate = true;
  preview.draw(true, 0, 0, 9.1, indoor);
  assert.equal(painted(), first + 3, 'their picture changed (a step)');
  assert.equal(preview.draw(true, 0.5, 0, 9.11, indoor), false, 'the light is not made to wait');
  assert.equal(painted(), first + 4, 'evening came (in the same 1/20 second)');
  // Someone walking by the glass for a second at 144 pictures a second: at most 20 or 21 paints, like before.
  const before = painted();
  for (let frame = 0; frame < 144; frame += 1) {
    person.mesh.position.x = 3 + frame / 144;
    preview.draw(true, 0.5, 0, 10 + frame / 144, indoor);
  }
  assert.ok(painted() - before <= 21 && painted() - before >= 19, `painted ${painted() - before} times in a second of walking`);
  preview.draw(true, 0.5, 0, 11.5, indoor);
  const settled = painted();
  const far = { mesh: { position: { x: 4, y: 0, z: 0 } }, textures: { D0: sprite }, frame: 'D0' };
  preview.people.add(far as never);
  for (const x of [4, 4.5, 5]) { far.mesh.position.x = x; preview.draw(true, 0.5, 0, 12 + x, indoor); }
  assert.equal(painted(), settled, 'someone walking far from the glass is not seen through it');
  preview.draw(false, 0, 0, 0, indoor);
  assert.equal(pane.material, base, 'inside, the glass is the glass again');
  preview.clearPanes();
});

test('when the window picture waits for its 1/20 second, the stage draws one more picture and does not rest', () => {
  const stage = readFileSync('src/features/office/render/OfficeStage.ts', 'utf8').replace(/\r\n/g, '\n');
  const scene = readFileSync('src/features/office/render/OfficeScene.ts', 'utf8').replace(/\r\n/g, '\n');
  assert.match(scene, /previewWindows\(enabled: boolean, night: number, twilight: number, elapsedSeconds: number\): boolean \{\n\s+const grid = this\.roomGrid;\n\s+return this\.windows\.draw\(/);
  assert.match(stage, /let extra = 0;\n\s+this\.windowsBehind = false;\n\s+if \(exterior\) \{/, 'reset on every picture (inside, nothing is owed)');
  assert.match(stage, /this\.windowsBehind = scene\.previewWindows\(true, tone\.n, tone\.dusk, seconds\);/);
  assert.match(stage, /if \(this\.windowsBehind\) \{ this\.mustDraw = true; this\.busy = true; \}/);
  // It is set after the picture is drawn and before the loop is told whether it may rest.
  const frame = stage.slice(stage.indexOf('private readonly onFrame'), stage.indexOf('private draw(): void'));
  const drawn = frame.indexOf('this.draw(); }'), owed = frame.indexOf('if (this.windowsBehind)'), rest = frame.indexOf('this.loop?.setStill(!this.busy);\n    return true;');
  assert.ok(drawn > 0 && owed > drawn && rest > owed, 'drawn → owed → rest');
});
