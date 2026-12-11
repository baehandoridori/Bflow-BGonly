/**
 * 3차 3-8c: 자리 이름표를 그리는 층(render/officeSeatLabels.ts)을 그래픽 카드 없이 돌려 본다 — 캔버스만 흉내 낸다.
 *
 * (1) 자리 이름을 고쳐 적으면 이름표의 그림이 새 이름으로 바뀐다.
 *     이름표는 캔버스에 그린 그림 한 장이고, 폭은 이름의 길이를 따른다. 그런데 three 는 그림을 처음 올릴 때의 크기로 자리를 잡아 두고
 *     그 뒤에는 그 안에 덮어 쓰기만 한다 — 캔버스의 크기가 달라진 채로 다시 올리면 그래픽 카드가 거절하거나(더 커졌을 때) 한 귀퉁이에만
 *     찍힌다(더 작아졌을 때). 그래서 'AB' 를 '가나다라마바사아자'로 고치면 앞 이름이 옆으로 늘어난 채 남고, 거꾸로 고치면 작게 뭉개졌다
 *     (합쳐진 3차에서 앱 엔진으로 확인: 고쳐 적은 이름표와 새로 적은 이름표의 그림이 1,249점 · 383점 달랐다. 고친 뒤 0점).
 *     고친 것: 폭이 달라질 때는 올려 둔 것을 버려(dispose) 다음에 새 크기로 다시 올리게 한다.
 *     여기서는 그 약속만 본다: 캔버스의 크기가 달라지는 다시 그리기에는 버림이 한 번 있고, 크기가 같으면 없다.
 * (2) 끄는 동안 이름표는 옮겨 보이는 자리를 따라간다 — 그림은 다시 그리지 않고 판만 옮긴다.
 * (3) 멀리 물러나 글자가 작아지면 이름표마다 제 글자 크기만큼 키운다(폭 상한에 걸려 줄여 둔 긴 이름은 더 키운다).
 * (2) · (3) 은 소스 글자를 찾던 단언(tests/officeNames.test.ts)을 동작으로 바꾼 것이다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import type { Mesh, MeshBasicMaterial } from 'three';
import { officeSeatLabelsMoved } from '../src/features/office/domain/officeNames.ts';
import type { OfficeSeatLabel } from '../src/features/office/domain/officeNames.ts';
import { OfficeSeatLabels } from '../src/features/office/render/officeSeatLabels.ts';

/** 캔버스의 흉내: 글자 하나를 40점으로 잰다(그리는 부름은 받기만 한다). */
function fakeDocument(): unknown {
  const noop = () => undefined;
  const context = {
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 0, textAlign: '', textBaseline: '',
    measureText: (text: string) => ({ width: [...text].length * 40 }),
    beginPath: noop, moveTo: noop, lineTo: noop, arcTo: noop, closePath: noop, fill: noop, stroke: noop, fillText: noop,
  };
  return { body: {}, createElement: () => ({ width: 300, height: 150, getContext: () => context }) };
}

function withCanvas(run: () => void): void {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: fakeDocument(), configurable: true, writable: true });
  try { run(); } finally {
    if (had) Object.defineProperty(globalThis, 'document', had); else delete (globalThis as { document?: unknown }).document;
  }
}

const plates = (labels: OfficeSeatLabels) => labels.scene.children as Mesh[];
const pictureOf = (mesh: Mesh) => (mesh.material as MeshBasicMaterial).map!;

test('a name tag whose name gets longer or shorter is uploaded anew at its new size; the same width is painted over in place', () => withCanvas(() => {
  const labels = new OfficeSeatLabels();
  const tag = (text: string, mine = false): OfficeSeatLabel[] => [{ id: 'p-1', x: 2.5, z: 3.5, text, mine }];
  labels.set(tag('AB'), true);
  const mesh = plates(labels)[0], texture = pictureOf(mesh);
  const canvas = texture.image as { width: number; height: number };
  let dropped = 0;
  texture.addEventListener('dispose', () => { dropped += 1; });
  const first = { width: canvas.width, height: canvas.height, version: texture.version };

  // 더 긴 이름: 캔버스가 넓어진다 → 올려 둔 것을 버리고(1번) 새로 올린다
  assert.equal(labels.set(tag('가나다라마바사'), true), true);
  assert.equal(plates(labels)[0], mesh, 'the same plate is kept — only its picture changes');
  assert.ok(canvas.width > first.width, 'a longer name is a wider picture');
  assert.equal(dropped, 1, 'the picture that was uploaded at the old size is dropped before the wider one goes up');
  assert.ok(texture.version > first.version, 'and the new one is marked to be uploaded');

  // 더 짧은 이름: 좁아질 때도 같다(안 버리면 옛 그림의 한 귀퉁이에만 찍힌다)
  labels.set(tag('가나다'), true);
  assert.ok(canvas.width < 7 * 40 + 40);
  assert.equal(dropped, 2);

  // 같은 길이의 다른 이름 · 내 자리 색만 바뀐 것: 크기가 같으니 버리지 않고 그 자리에 덮어 쓴다
  const before = texture.version;
  labels.set(tag('라마바'), true);
  labels.set(tag('라마바', true), true);
  assert.equal(dropped, 2, 'the same size is painted over in place');
  assert.ok(texture.version >= before + 2, 'each repaint is uploaded');
  assert.equal(canvas.height, first.height, 'the height never changes');

  // 글자도 자리도 그대로면 아무것도 하지 않는다
  const still = texture.version;
  assert.equal(labels.set(tag('라마바', true), true), false);
  assert.equal(texture.version, still);
  assert.equal(dropped, 2);
  labels.dispose();
}));

test('while a seat is dragged its tag follows what is shown moved: the plate is moved, its picture is not painted again', () => withCanvas(() => {
  const labels = new OfficeSeatLabels(), camera = new PerspectiveCamera();
  // (둘은 멀리 떨어져 있다 — 겹쳐서 한 단 올려 놓는 일이 끼어들지 않게)
  const list: OfficeSeatLabel[] = [{ id: 'p-16', x: 9, z: 3.5, text: '민지', mine: false }, { id: 'p-17', x: 20, z: 6.5, text: '배한솔', mine: true }];
  labels.set(list, true);
  labels.face(camera, 48);
  const [dragged, other] = plates(labels), was = { x: dragged.position.x, z: dragged.position.z, y: dragged.position.y }, stay = other.position.clone();
  const versions = plates(labels).map((mesh) => pictureOf(mesh).version);
  // 끄는 동안: 무대가 보여 주는 만큼(dx, dz) 이름표의 목록을 옮겨 준다
  assert.equal(labels.set(officeSeatLabelsMoved(list, new Map([['p-16', { dx: 1.5, dz: -0.5 }]])), true), true, 'something to draw again');
  labels.face(camera, 48);
  assert.deepEqual([dragged.position.x - was.x, dragged.position.z - was.z, dragged.position.y - was.y], [1.5, -0.5, 0], 'the tag went exactly as far as its seat');
  assert.ok(other.position.equals(stay), 'the other tag stays');
  assert.deepEqual(plates(labels).map((mesh) => pictureOf(mesh).version), versions, 'no picture is painted again for a move');
  assert.equal(plates(labels)[0], dragged, 'the same plate');
  // 놓으면(배치가 바뀌면) 그 자리의 목록이 온다 — 같은 자리면 그릴 것이 없다
  assert.equal(labels.set(officeSeatLabelsMoved(list, new Map([['p-16', { dx: 1.5, dz: -0.5 }]])), true), false);
  // 꾸미기를 끝내 이름표를 숨기면 판을 치운다
  assert.equal(labels.set(list, false), true);
  assert.deepEqual([labels.count, labels.texts(), plates(labels).length], [0, [], 0]);
  labels.dispose();
}));

test('stepped back, each tag grows by its own letters: a long name squeezed to the width cap grows more, and both end at letters one can read', () => withCanvas(() => {
  const labels = new OfficeSeatLabels(), camera = new PerspectiveCamera();
  // 짧은 이름과, 폭 상한에 걸려 통째로 줄여 둔 긴 이름(서로 멀리 — 겹쳐서 단을 올리는 일은 없다)
  labels.set([{ id: 'a', x: 0, z: 0, text: '민지', mine: false }, { id: 'b', x: 30, z: 0, text: '아주아주아주아주아주긴이름의자리', mine: false }], true);
  const [short, long] = plates(labels);
  const size = (cellPx: number) => { labels.face(camera, cellPx); return { short: short.scale.y, long: long.scale.y, wide: long.scale.x }; };
  const near = size(192);
  assert.ok(near.long < near.short, 'the long name was squeezed to the width cap: its plate is lower, its letters smaller');
  // 멀리 물러난다: 한 칸이 12점. 짧은 이름도 긴 이름도 읽히는 크기까지 키운다 — 긴 이름은 더 많이
  const far = size(12);
  const growShort = far.short / near.short, growLong = far.long / near.long;
  assert.ok(growShort > 1, 'a short name grows when its letters would be too small');
  assert.ok(growLong > growShort * 1.5, `the squeezed name grows more than the short one (${growLong.toFixed(2)} against ${growShort.toFixed(2)})`);
  // 둘의 글자는 같은 크기로 끝난다: 판의 높이 × 한 칸의 점 수 = 글자의 점 수에 비례한다
  assert.ok(Math.abs(far.long - far.short) < 1e-9, 'both end with letters of the same size on screen');
  // 가까이에서는(글자가 충분히 크다) 아무것도 키우지 않는다
  const again = size(192);
  assert.deepEqual(again, near);
  labels.dispose();
}));
