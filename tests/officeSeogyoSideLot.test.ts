import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, InstancedMesh, Mesh, Vector3 } from 'three';
import { createSideLot } from '../src/features/office/render/terraceSideLot.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('학원 옆 공터는 두 건물 사이에만 놓이고 마당, 철문, 실외기까지 두 번에 그린다', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        assert.ok([x, y, w, h].every(Number.isInteger));
        assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= canvas.width && y + h <= canvas.height);
        assert.match(this.fillStyle, /^#[0-9a-f]{6}$/i);
      },
    }),
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } });
  const unit = new BoxGeometry();
  let sharedFreed = false;
  unit.addEventListener('dispose', () => { sharedFreed = true; });
  try {
    const cx = 13, farZ = 22, ground = -3.28;
    const lot = createSideLot(unit, cx, farZ, ground);
    const [parts, panels] = lot.group.children;
    assert.equal(lot.group.children.length, 2);
    assert.ok(parts instanceof InstancedMesh && panels instanceof Mesh);
    assert.equal(parts.geometry, unit);
    const bounds = new Box3().setFromObject(lot.group);
    assert.ok(bounds.min.x >= cx + 10.649 && bounds.max.x <= cx + 12.051, JSON.stringify(bounds));
    assert.ok(bounds.min.z >= farZ && bounds.max.z < farZ + 8);
    const n = panels.geometry.getAttribute('normal');
    const normal = (i: number) => new Vector3().fromBufferAttribute(n, i);
    assert.ok(normal(0).y > .99 && normal(4).x > .99 && normal(8).z < -.99 && normal(12).z < -.99);
    const paint = (minute: number, weather: string) => {
      lot.paint(districtLight(minute, weather, 11));
      return parts.instanceColor!.array.slice();
    };
    const day = paint(720, 'sun');
    assert.notDeepEqual(paint(1280, 'snow'), day);
    assert.deepEqual(paint(720, 'sun'), day);
    const disposed = new Set();
    for (const object of [parts, panels.geometry, parts.material, panels.material, panels.material.map]) {
      object.addEventListener('dispose', () => disposed.add(object));
    }
    lot.dispose();
    assert.equal(disposed.size, 5);
    assert.equal(sharedFreed, false);
  } finally {
    unit.dispose();
    if (before) Object.defineProperty(globalThis, 'document', before);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
