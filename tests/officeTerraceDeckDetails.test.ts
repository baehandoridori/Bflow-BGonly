import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { OfficeRoom, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_RAIL_HEIGHT } from '../src/features/office/domain/officeWallSkins.ts';
import { TerraceDeckDetails } from '../src/features/office/render/terraceDeckDetails.ts';
import { createProbeScene } from './helpers/officeSpaceProbe.ts';

const paint = { floor: '#8a6f5a', wall: '#cfc8ba' };
const rooms: OfficeRoom[] = [
  { ...paint, id: 'a', name: '사무실', rects: [{ x: 0, z: 0, w: 9, d: 4 }] },
  { ...paint, id: 'b', name: '테라스', kind: 'terrace', pattern: { kind: 'deck' }, rects: [{ x: 0, z: 5, w: 9, d: 2 }, { x: 3, z: 7, w: 3, d: 2 }] },
];
const wallItems: OfficeWallItem[] = [{ id: 'out', kind: 'terrace', side: 'N', line: 5, from: 1, to: 2, y0: 0, y1: 2.2 }];

test('네 방향에서 실제 난간을 따라 유리를 잇고 벽 턱과 출입구를 비운다', () => {
  const layout = { rooms, wallItems }, grid = buildOfficeGrid(layout), spaces = officeSpaces(grid);
  const scene = createProbeScene(), kit = new TerraceDeckDetails();
  try {
    for (const turn of [0, 1, 2, 3] as const) {
      scene.setTurn(turn);
      scene.setRoom(grid, layout);
      scene.setSpace(1);
      const rails: Mesh[] = [], floors: MeshBasicMaterial[] = [];
      scene.world.traverse(node => {
        if (!(node instanceof Mesh)) return;
        if (node.userData.terraceRail) rails.push(node);
        if (node.userData.terraceFloor !== undefined) floors[node.userData.terraceFloor] = node.material;
      });
      assert.equal(rails.length, 7);
      const indoor = floors[0].map, outdoor = floors[1].map;
      const sync = (view: number | null) => kit.sync(scene.world, grid, spaces, view, wallItems, undefined, turn);
      sync(1);
      const group = scene.world.getObjectByName('seogyo-terrace-details')!;
      const [frame, panels] = group.children;
      assert.ok(frame instanceof InstancedMesh && panels instanceof Mesh && group.children.length === 2);
      assert.ok(rails.every(m => !m.visible));
      assert.equal(floors[0].map, indoor);
      assert.notEqual(floors[1].map, outdoor);
      assert.equal(panels.material.depthWrite, false);
      const { position } = panels.geometry.attributes;
      assert.equal(position.count % 3, 0);
      for (const [x,z] of [[-.15,7.15],[2.85,7.15],[2.85,9.15],[6.15,9.15],[6.15,7.15],[9.15,7.15]]) {
        let joins = 0;
        for (let i = 0; i < position.count; i++) {
          if (Math.hypot(position.getX(i) - x, position.getZ(i) - z) < .001) joins++;
        }
        assert.equal(joins, 6);
      }
      const unit = new Box3(new Vector3(-.5,-.5,-.5), new Vector3(.5,.5,.5));
      const matrix = new Matrix4();
      let track = false;
      for (let i = 0; i < frame.count; i++) {
        frame.getMatrixAt(i, matrix);
        const box = unit.clone().applyMatrix4(matrix);
        assert.ok(box.max.y <= OFFICE_RAIL_HEIGHT + 1e-5 && box.min.y >= -1e-5);
        if (box.min.z < 5.05 && box.min.x > .05 && box.max.x < 8.95) {
          track = true;
          assert.ok(box.max.y < .39 && (box.max.x <= 1.001 || box.min.x >= 1.999));
        }
      }
      assert.ok(track);
      sync(1);
      assert.equal(group.children[0], frame);
      sync(null);
      assert.ok(rails.every(m => m.visible));
      assert.equal(floors[1].map, outdoor);
      assert.equal(group.parent, null);
    }
  } finally { kit.dispose(); scene.dispose(); }
});

test('꾸미기에서 고른 사용자 바닥 무늬는 그대로 둔다', () => {
  const layout = { rooms: [rooms[0], { ...rooms[1], pattern: { kind: 'tile' as const } }], wallItems };
  const grid = buildOfficeGrid(layout), scene = createProbeScene(), kit = new TerraceDeckDetails();
  try {
    scene.setRoom(grid, layout);
    scene.setSpace(1);
    const floors: MeshBasicMaterial[] = [];
    scene.world.traverseVisible(node => {
      if (node instanceof Mesh && node.userData.terraceFloor === 1) floors.push(node.material);
    });
    const map = floors[0].map;
    kit.sync(scene.world, grid, officeSpaces(grid), 1, wallItems, undefined, 1);
    assert.equal(floors[0].map, map);
  } finally { kit.dispose(); scene.dispose(); }
});

test('실내와 공유하는 유리 벽에서도 창틀이 테라스 쪽에 놓이고 문은 가리지 않는다', () => {
  const layout = {
    rooms: [{ ...rooms[0], rects: [{ x: 0, z: 0, w: 9, d: 5 }] }, rooms[1]],
    wallItems: [{ ...wallItems[0], kind: 'door' as const, leaf: 'glass' as const }],
    wallSkins: [{ dir: 'h' as const, line: 5, from: 0, to: 9, kind: 'frost' as const, dim: 4 as const }],
  };
  const grid = buildOfficeGrid(layout), scene = createProbeScene(), kit = new TerraceDeckDetails();
  try {
    scene.setRoom(grid, layout);
    scene.setSpace(1);
    kit.sync(scene.world, grid, officeSpaces(grid), 1, layout.wallItems, layout.wallSkins, 1);
    const frame = scene.world.getObjectByName('seogyo-terrace-details')!.children[0];
    assert.ok(frame instanceof InstancedMesh);
    const mat = new Matrix4();
    let found = 0;
    for (let i = 0; i < frame.count; i++) {
      frame.getMatrixAt(i, mat);
      const center = new Vector3().setFromMatrixPosition(mat);
      if (center.z > 5.15 && center.z < 5.2 && center.x > 0 && center.x < 9) {
        assert.ok(center.x + mat.elements[0] / 2 <= 1.001 || center.x - mat.elements[0] / 2 >= 1.999);
        found++;
      }
    }
    assert.ok(found > 2);
  } finally { kit.dispose(); scene.dispose(); }
});

test('긴 테라스의 좌우 기둥은 기존 난간 폭과 높이 안에 있고 회전해도 같은 모서리에 남는다', () => {
  const room = { ...rooms[1], rects: [{ x: 0, z: 5, w: 9, d: 3 }] };
  const layout = { rooms: [rooms[0], room], wallItems };
  const grid = buildOfficeGrid(layout), spaces = officeSpaces(grid), mat = new Matrix4();
  const scene = createProbeScene(), kit = new TerraceDeckDetails();
  try {
    for (const turn of [0, 1, 2, 3] as const) {
      scene.setTurn(turn);
      scene.setRoom(grid, layout);
      scene.setSpace(1);
      kit.sync(scene.world, grid, spaces, 1, wallItems, undefined, turn);
      const group = scene.world.getObjectByName('seogyo-terrace-details')!;
      assert.equal(group.children.length, 2);
      const frame = group.children[0];
      assert.ok(frame instanceof InstancedMesh);
      const sides = new Set<string>();
      for (let i = 0; i < frame.count; i++) {
        frame.getMatrixAt(i, mat);
        const position = new Vector3().setFromMatrixPosition(mat), scale = new Vector3().setFromMatrixScale(mat);
        if (position.z < 8 || scale.z < .23 || scale.y < .5) continue;
        assert.ok(position.z - scale.z / 2 >= 8 && position.z + scale.z / 2 <= 8.3);
        assert.ok(position.y + scale.y / 2 <= OFFICE_RAIL_HEIGHT);
        if (position.x < .6) sides.add('left');
        else if (position.x > 8.4) sides.add('right');
        else assert.fail('가운데 시야에는 기둥이 없어야 한다');
      }
      assert.equal(sides.size, 2);
    }
  } finally { kit.dispose(); scene.dispose(); }
});
