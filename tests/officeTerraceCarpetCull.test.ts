import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Box3, Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import type { InstancedMesh } from 'three';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import type { TerraceCarpet } from '../src/features/office/render/TerraceCarpet.ts';

const bundle = await build({
  stdin: {
    contents: `import { TerraceCarpet } from './TerraceCarpet.ts';
      import { terraceLightUniforms } from './terraceLight.ts';
      export const create = middle => new TerraceCarpet(terraceLightUniforms(), middle);`,
    resolveDir: process.cwd() + '/src/features/office/render',
  },
  format: 'esm', platform: 'node', bundle: true, write: false,
});
const { create } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')) as {
  create: (middle: boolean) => TerraceCarpet;
};
const extent = { x0: -50, x1: 52, z0: -7, z1: 30.16 };
const batches = (city: TerraceCarpet) => city.group.children.filter(o => (o as InstancedMesh).isInstancedMesh) as InstancedMesh[];

function cameraAt(theta: number, range: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(26, 16 / 9, .12, 500);
  camera.position.set(range * Math.sin(theta), range * .62, 11 + range * Math.cos(theta));
  camera.lookAt(0, 0, 11);
  camera.setViewOffset(1920, 1080, 0, -190, 1920, 1080);
  camera.updateMatrixWorld(true);
  return camera;
}

function verifyVisible(original: InstancedMesh, packed: InstancedMesh, camera: PerspectiveCamera, middle: boolean) {
  // 보이는 면의 가림과 도트 버리기는 무시하고 각 상자를 개별 검사한다.
  // 입체 동네에서는 꼭대기의 화면 높이가 셰이더에서 달라지므로 위·아래 두 면에 걸려도 보수적으로 남긴다.
  const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const frustum = new Frustum().setFromProjectionMatrix(clip);
  if (middle) frustum.planes[2].constant = frustum.planes[3].constant = Infinity;
  const box = new Box3(), size = new Vector3(), center = new Vector3(), m = new Matrix4();
  const a = original.instanceMatrix.array, b = packed.instanceMatrix.array;
  const home = original.geometry.getAttribute('cpHome'), packedHome = packed.geometry.getAttribute('cpHome');
  let j = 0;
  for (let i = 0; i < original.count; i++) {
    original.getMatrixAt(i, m);
    box.setFromCenterAndSize(center.setFromMatrixPosition(m), size.setFromMatrixScale(m));
    const same = j < packed.count && [0, 5, 10, 12, 13, 14].every(k => a[i * 16 + k] === b[j * 16 + k]);
    if (!same) {
      assert.ok(!frustum.intersectsBox(box), '화면과 겹친 상자가 빠지면 안 된다');
      continue;
    }
    if (home) for (let k = 0; k < 4; k++) assert.equal(packedHome.array[4 * j + k], home.array[4 * i + k]);
    for (let k = 0; k < 3; k++) assert.equal(packed.instanceColor!.array[3 * j + k], original.instanceColor!.array[3 * i + k]);
    j++;
  }
  assert.equal(j, packed.count, '원래의 건물 순서를 유지한다');
}

for (const middle of [false, true]) {
  test(`${middle ? '입체' : '기본'} 동네에서 화면에 걸칠 수 있는 건물·소품·등은 살리고 시점이 멈췄을 때 갱신하지 않는다`, () => {
    const full = create(middle), compact = create(middle);
    full.place(extent, 17.32); compact.place(extent, 17.32);
    const all = batches(full), visible = batches(compact);
    assert.equal(visible.length, 3);
    for (let turn = 0; turn < 8; turn++) {
      const view = cameraAt(turn * Math.PI / 4, turn % 2 ? 157 : 75);
      compact.frame(720, 2, 1080);
      compact.setCulling(view, true);
      if (turn === 0) {
        const count = (parts: InstancedMesh[]) => parts.reduce((n, mesh) => n + mesh.count, 0);
        assert.ok(count(visible) < count(all) * .7);
      }
      if (turn === 2 || turn === 5) {
        const tone = turn === 2 ? districtLight(1190, 'snow', 11) : districtLight(650, 'sun', 4);
        full.paint(tone);
        compact.paint(tone);
      }
      visible.forEach((mesh, i) => verifyVisible(all[i], mesh, view, middle));
      const versions = () => visible.map(m => [m.instanceMatrix.version, m.instanceColor!.version, m.count]);
      const before = versions();
      compact.frame(740, 2, 1080);
      compact.setCulling(view, true);
      assert.deepEqual(versions(), before);
    }
    compact.setCulling(cameraAt(0, 100), false);
    visible.forEach((mesh, i) => {
      assert.equal(mesh.count, all[i].count);
      assert.deepEqual(mesh.instanceMatrix.array, all[i].instanceMatrix.array);
      assert.deepEqual(mesh.instanceColor!.array, all[i].instanceColor!.array);
      assert.deepEqual(mesh.geometry.getAttribute('cpHome')?.array, all[i].geometry.getAttribute('cpHome')?.array);
    });
    const viewer = cameraAt(.4, 80);
    compact.setCulling(viewer, true);
    const counts = visible.map(m => m.count);
    compact.place(extent, 17.32);
    compact.setCulling(viewer, true);
    assert.deepEqual(batches(compact).map(m => m.count), counts);
    full.dispose(); compact.dispose();
  });
}
