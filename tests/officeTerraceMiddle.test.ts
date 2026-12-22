import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import type { InstancedMesh } from 'three';
import type { TerraceCarpet } from '../src/features/office/render/TerraceCarpet.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

// 실제 조립을 두 방식으로 실행한다. 첫 블록의 옥상 장식을 늘려도 지번, 길, 가로등이 움직이지 않아야 한다.
const bundle = await build({
  stdin: {
    contents: `
      import { TerraceCarpet } from './TerraceCarpet.ts';
      import { terraceLightUniforms } from './terraceLight.ts';
      export const scene = middle => new TerraceCarpet(terraceLightUniforms(), middle);`,
    resolveDir: process.cwd() + '/src/features/office/render',
  },
  format: 'esm', platform: 'node', bundle: true, write: false, logLevel: 'silent',
});
const { scene } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')) as {
  scene: (middle: boolean) => TerraceCarpet;
};
const extent = { x0: -50, x1: 52, z0: -7, z1: 30.16 };
const pieces = (city: TerraceCarpet) => city.group.children.filter((m) => (m as InstancedMesh).isInstancedMesh) as InstancedMesh[];

test('입체 시안에서도 동네의 필지와 가로등, 그리기 묶음 수는 유지된다', () => {
  const flat = scene(false), middle = scene(true);
  flat.place(extent, 17.32);
  middle.place(extent, 17.32);
  const [oldWall, oldTrim, oldLamp] = pieces(flat), [wall, trim, lamp] = pieces(middle);
  assert.equal(middle.group.children.length, flat.group.children.length);
  assert.deepEqual(wall.instanceMatrix.array, oldWall.instanceMatrix.array);
  assert.deepEqual(lamp.instanceMatrix.array, oldLamp.instanceMatrix.array);
  assert.ok(trim.count > oldTrim.count && trim.count < oldTrim.count * 1.2);
  assert.equal(oldWall.geometry.hasAttribute('cpHome'), false);
  assert.equal(oldTrim.geometry.hasAttribute('cpHome'), false);
  flat.dispose();
  middle.dispose();
});

test('계단실과 옥상 소품은 건물에 붙어서 지평선을 넘고 시각과 카메라가 바뀌어도 다시 만들지 않는다', () => {
  const middle = scene(true);
  middle.place(extent, 17.32);
  const [wall, trim] = pieces(middle);
  const bases = wall.geometry.getAttribute('cpHome'), props = trim.geometry.getAttribute('cpHome');
  const key = (a: typeof bases, i: number) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].join(',');
  const owners = new Set(Array.from({ length: wall.count }, (_, i) => key(bases, i)));
  assert.equal(owners.size, wall.count);
  for (let i = 0; i < trim.count; i++) {
    if (props.getW(i) === 0) continue; // 지상 소품은 건물 높이에 묶이지 않는다.
    assert.ok(owners.has(key(props, i)));
  }
  const morning = districtLight(600, 'sun', 11);
  middle.paint(morning);
  const colors = wall.instanceColor!.array.slice();
  for (let i = 0; i <= 50; i++) middle.frame(90 + 2 * i, 2, 720);
  middle.paint(districtLight(1270, 'sun', 11));
  assert.notDeepEqual(wall.instanceColor!.array, colors);
  assert.equal(pieces(middle)[0], wall);
  assert.equal(pieces(middle)[1], trim);
  let released = 0;
  trim.geometry.addEventListener('dispose', () => { released++; });
  middle.place(extent, 17.32);
  assert.equal(released, 1);
  assert.deepEqual(pieces(middle)[1].instanceMatrix.array, trim.instanceMatrix.array);
  middle.dispose();
});
