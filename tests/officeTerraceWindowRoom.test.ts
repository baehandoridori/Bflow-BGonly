// 결정 5(2026-12-18): 테라스에서 본 사무실 창 안은 실제 방에 맞게.
//  - 예전에는 실제 방과 상관없는 책상 · 모니터 · 화분 무늬가 4칸마다 되풀이됐다. 이제 유리 너머 4칸 안에 실제로 놓인 가구만 비친다.
//  - 가구가 바뀌면(장면이 가구를 다시 지으면) 유리 그림도 다시 칠한다. 유리 너머가 실내가 아닌 곳은 어두운 판이다.
//  - 장면(OfficeScene.setProps)은 가구를 지을 때마다 그 가구의 바닥 네모 · 높이 · 색 · 모니터 수를 유리에 넘긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';

const bundle = await build({
  stdin: { contents: `export {OfficeWindowPreview} from './OfficeWindowPreview.ts';`, resolveDir: process.cwd() + '/src/features/office/render' },
  format: 'esm', platform: 'node', bundle: true, write: false,
});
const { OfficeWindowPreview } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

type Fill = { style: string; x: number; y: number; w: number; h: number };
/** 캔버스 대신: 칠한 네모를 캔버스마다 적어 둔다. */
function fakeDocument(t: test.TestContext) {
  const canvases: { fills: Fill[]; width: number; height: number }[] = [];
  const document = {
    createElement() {
      const record = { fills: [] as Fill[], width: 300, height: 150 };
      canvases.push(record);
      const state: Record<string, unknown> = { globalAlpha: 1, fillStyle: '', imageSmoothingEnabled: true };
      const canvas = {
        get width() { return record.width; }, set width(v: number) { record.width = v; },
        get height() { return record.height; }, set height(v: number) { record.height = v; },
        style: {}, getContext: () => ctx,
      };
      state.canvas = canvas;
      const ctx = new Proxy(state, {
        get(target, key) {
          if (typeof key === 'symbol' || key === 'then') return undefined;
          if (key in target) return target[key];
          if (key === 'fillRect') return (x: number, y: number, w: number, h: number) => { record.fills.push({ style: String(target.fillStyle), x, y, w, h }); };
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
  return canvases;
}

const SCREEN = ['#9bc9e6', '#c3f2ff'];
const LEAF = '#275253';

test('the room behind the terrace glass shows the furniture that is really there — not a desk pattern every four tiles', t => {
  const canvases = fakeDocument(t);
  const preview = new OfficeWindowPreview();
  const pane = new Mesh(new BoxGeometry(12, 3, 0.1), new MeshBasicMaterial());
  // 유리: z = 5 의 줄, x 0~12. 실내는 z < 5 쪽.
  preview.addPane(pane, 0, true, 0, 12, 5);
  const indoor = (_x: number, z: number) => z < 5;
  // [0] 은 유리 한 장, [1] 은 실내 그림. 마지막으로 칠한 것만 본다.
  let from = 0;
  const room = () => canvases[1].fills.slice(from);
  const paint = (seconds: number) => { from = canvases[1]?.fills.length ?? 0; preview.draw(true, 0, 0, seconds, indoor); };
  paint(1);
  assert.equal(room().filter((f) => SCREEN.includes(f.style)).length, 0, 'an empty room: no monitors in the glass');
  assert.equal(room().filter((f) => f.style === LEAF).length, 0, 'and no plants');

  // 유리 바로 뒤에 모니터 둘 책상 하나(x 2~4), 멀리(9칸 뒤) 화분 하나 — 먼 것은 비치지 않는다.
  preview.setFurniture([
    { x0: 2, x1: 4, z0: 3.6, z1: 4.6, top: 1.3, color: '#d8b98f', kind: 'desk', screens: 2 },
    { x0: 8, x1: 9, z0: -5, z1: -4, top: 1.2, color: '#b9684a', kind: 'plant', screens: 0 },
  ]);
  paint(2);
  const screens = room().filter((f) => SCREEN.includes(f.style));
  assert.equal(screens.length, 2, 'the two monitors of the real desk');
  for (const s of screens) assert.ok(s.x >= 2 * 32 && s.x + s.w <= 4 * 32, 'right where the desk stands along the glass');
  assert.equal(room().filter((f) => f.style === LEAF).length, 0, 'the plant nine tiles away is not seen');

  // 화분을 유리 곁으로 옮기면(가구를 다시 지으면) 다시 칠하고 보인다.
  preview.setFurniture([{ x0: 8, x1: 9, z0: 3.8, z1: 4.8, top: 1.2, color: '#b9684a', kind: 'plant', screens: 0 }]);
  paint(3);
  assert.ok(room().some((f) => f.style === LEAF), 'now the plant by the glass shows');
  assert.equal(room().filter((f) => SCREEN.includes(f.style)).length, 0, 'and the desk that is gone does not');
  preview.clearPanes();
});

test('glass that looks onto something that is not the room shows a dark panel there, not a made-up room', t => {
  const canvases = fakeDocument(t);
  const preview = new OfficeWindowPreview();
  preview.addPane(new Mesh(new BoxGeometry(8, 3, 0.1), new MeshBasicMaterial()), 0, true, 0, 8, 5);
  // 실내는 x < 4 에만 있다.
  preview.draw(true, 0, 0, 1, (x: number, z: number) => z < 5 && x < 4);
  const dark = canvases[1].fills.filter((f) => f.style === '#191829');
  assert.ok(dark.length > 0 && dark.every((f) => f.x >= 4 * 32 - 8), 'dark only past x = 4');
});

test('the scene hands its furniture to the terrace glass whenever it builds the furniture', () => {
  const scene = readFileSync('src/features/office/render/OfficeScene.ts', 'utf8').replace(/\r\n/g, '\n');
  assert.match(scene, /this\.kit\.collect\(null\);\n\s+this\.windows\.setFurniture\(this\.windowPieces\(props\)\);/);
  const preview = readFileSync('src/features/office/render/OfficeWindowPreview.ts', 'utf8');
  assert.doesNotMatch(preview, /x \+= 4 \* DOT/, 'the old pattern repeated every four tiles is gone');
});
