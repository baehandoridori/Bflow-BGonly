// 아기 고양이 '정대준주니어'의 털 그림과 몸(src/features/office/cat/art/kittenFur.ts · render/KittenModel.ts). 한솔이 확정한 시안의 소스
// (docs/superpowers/mockups/2026-12-24-office-kitten/kitten.js)를 그대로 불러, 붓질 하나 · 꼭짓점 하나 · 몸짓 하나까지 같은지 견준다.
// 여기가 깨지면 고칠 것은 앱의 그림이다(시안은 고치지 않는다).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

import { KIT_COATS, makeKitten, paintFur, poseKitten } from '../docs/superpowers/mockups/2026-12-24-office-kitten/kitten.js';
import { KITTEN_FUR, paintKittenFur } from '../src/features/office/cat/art/kittenFur.ts';
import { KittenModel } from '../src/features/office/cat/render/KittenModel.ts';
import type { KittenMode, KittenPose } from '../src/features/office/cat/render/KittenModel.ts';

/** 붓에 시킨 일을 차례로 적기만 하는 그림판. */
function recorder(): { log: string[]; pen: CanvasRenderingContext2D } {
  const log: string[] = [];
  let made = 0;
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => (...args: unknown[]) => {
      const said = args.map((value) => (typeof value === 'number' ? value.toFixed(6) : String(value))).join(' ');
      if (!name.startsWith('create')) { log.push(`${name} ${said}`); return undefined; }
      const id = `물감${++made}`;
      log.push(`${id} ${name} ${said}`);
      return { addColorStop: (at: number, color: string) => { log.push(`${id} ${at} ${color}`); }, toString: () => id };
    },
    set: (_, name: string, value: unknown) => { log.push(`${name}=${String(value)}`); return true; },
  });
  return { log, pen: pen as unknown as CanvasRenderingContext2D };
}

for (const shut of [false, true]) {
  test(`털 그림의 붓질이 시안과 하나하나 같다: ${shut ? '감은' : '뜬'} 눈`, () => {
    const mock = recorder(), mine = recorder(), sizes: number[] = [];
    paintFur(KIT_COATS.tux, (w: number, h: number) => { sizes.push(w, h); return { getContext: () => mock.pen }; }, shut);
    paintKittenFur(mine.pen, shut);
    assert.deepEqual(sizes, [KITTEN_FUR, KITTEN_FUR]);
    assert.ok(mock.log.length > 100000, `붓질 ${mock.log.length}번`);
    const off = mock.log.findIndex((line, i) => line !== mine.log[i]);
    assert.equal(off, -1, `${off}번째 붓질: 시안 ${mock.log[off]} · 앱 ${mine.log[off]}`);
    assert.equal(mine.log.length, mock.log.length);
  });
}

/** 시안의 아기 고양이는 스스로 그림판을 만든다: 시험에서는 아무것도 그리지 않는 그림판을 준다. */
function mockKitten(): ReturnType<typeof makeKitten> {
  const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true }), had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ getContext: () => pen, width: 1, height: 1 }) } });
  try { return makeKitten(THREE, 'tux'); } finally { if (had) Object.defineProperty(globalThis, 'document', had); else delete (globalThis as { document?: unknown }).document; }
}

/** 몸 전체의 꼭짓점(세계 좌표)과 그림의 자리. */
function shapeOf(root: THREE.Object3D): number[] {
  const out: number[] = [], at = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const { position, uv } = part.geometry.attributes;
    for (let i = 0; i < position.count; i++) { at.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld); out.push(at.x, at.y, at.z, uv.getX(i), uv.getY(i)); }
  });
  return out;
}

test('꼭짓점과 몸짓 일곱이 시안과 같다', () => {
  const mock = mockKitten(), mine = new KittenModel(() => new THREE.Texture());
  mock.root.rotation.order = 'YXZ';
  const MODES: KittenMode[] = ['idle', 'walk', 'spin', 'flop', 'held', 'pet', 'jump'];
  const more: Array<Partial<KittenPose>> = [{}, { yaw: 0.4, pitch: -0.2 }, { side: -1, hold: 30 }, { hold: 1.2, sound: true }, { k: 0.4 }, { h: 0.9, tilt: 0.46, nod: 0.2 }];
  for (const mode of MODES) for (const extra of more) for (const t of [0, 0.13, 0.5, 1.1, 2.6, 4, 8.1]) {
    const { h = 0, tilt, nod, hold = 99, ...o } = extra;
    // 시안의 stage.js kitten() 이 부르는 차례 그대로.
    poseKitten(mock, mode, t, { hold, ...o });
    if (tilt !== undefined) mock.head.rotation.z = tilt;
    if (nod !== undefined) mock.head.rotation.x = nod;
    mock.root.rotation.y = h;
    mine.pose({ mode, t, ...extra });
    const want = shapeOf(mock.root), got = shapeOf(mine.root), far = want.reduce((most, value, i) => Math.max(most, Math.abs(value - got[i])), 0);
    assert.equal(got.length, want.length);
    assert.ok(far < 1e-9, `${mode} ${t}초 ${JSON.stringify(extra)}: ${far}`);
  }
  mine.dispose();
});

test('눈을 감기면 감은 얼굴을 한 번만 그려 갈아 끼운다', () => {
  const drawn: boolean[] = [], model = new KittenModel((shut) => { drawn.push(shut); return new THREE.Texture(); }), open = model.material.map;
  assert.deepEqual(drawn, [false]);
  model.eyes(true);
  const closed = model.material.map;
  assert.notEqual(closed, open);
  model.eyes(false);
  assert.equal(model.material.map, open);
  model.eyes(true);
  assert.equal(model.material.map, closed);
  assert.deepEqual(drawn, [false, true]);
  model.dispose();
});
