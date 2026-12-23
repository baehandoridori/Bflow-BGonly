/** 넓은 동작 그림(64×64)을 무대에 세우기 — 설계 docs/superpowers/specs/2026-12-23-office-acting-design.md 7-1. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CanvasTexture } from 'three';
import type { Mesh, ShaderMaterial, Vector2 } from 'three';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import type { OfficePerson } from '../src/features/office/render/OfficeScene.ts';
import { officeHeadUp } from '../src/features/office/render/officePeople.ts';
import { OFFICE_SPRITE_VERTEX } from '../src/features/office/render/officeTexture.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import { createOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { officeRise, officeTrim, officeWiden } from '../src/features/office/domain/officeWide.ts';

const uniformsOf = (mesh: Mesh | null) => (mesh!.material as ShaderMaterial).uniforms;
const board = (mesh: Mesh | null) => { const { size, axis } = uniformsOf(mesh), { x, y } = size.value as Vector2; return [x, y, axis.value]; };
const bodies = (person: OfficePerson) => [person.mesh, person.through, person.throughGlass];
/** 판의 한 점(가로 -0.5~0.5, 세로 0~1)이 놓이는 자리(발밑에서 칸 단위) — 셰이더의 셈 그대로. */
function place([w, h, axis]: number[], px: number, py: number, rot: number) {
  const x = px * w, y = (py - 0.5) * h + axis, c = Math.cos(rot), s = Math.sin(rot);
  return { x: x * c - y * s, y: x * s + y * c + 0.5 * h - axis };
}

test('셰이더의 축: 넓은 판도 발의 자리와 몸의 가운데(0.75칸)를 지키고, 돌려도 몸의 점이 같은 자리다', () => {
  assert.match(OFFICE_SPRITE_VERTEX, /\(position\.y - 0\.5\) \* size\.y \+ axis\)/);
  assert.match(OFFICE_SPRITE_VERTEX, /vec2\(0\.0, 0\.5 \* size\.y - axis\)/);
  // 몸 그림의 점 (u, v) 는 넓은 그림에서 가로 가운데 절반, 세로 아래 3/4 이다.
  for (const small of [1, 0.4]) for (const rot of [0, 0.7, Math.PI / 2, -2]) for (const [u, v] of [[-0.5, 0], [0.5, 1], [0.1, 0.3]]) {
    const body = place([small, 1.5 * small, 0], u, v, rot), wide = place([2 * small, 2 * small, 0.25 * small], u / 2, v * 0.75, rot);
    assert.ok(Math.abs(body.x - wide.x) < 1e-9 && Math.abs(body.y - wide.y) < 1e-9, JSON.stringify({ small, rot, u, v, body, wide }));
  }
});

test('동작의 그림: 비침 둘과 그림자까지 함께 걸치고, 넓은 그림일 때만 판이 커지며, 벗으면 걷는 그림 그대로다', () => {
  const scene = new OfficeScene(() => new CanvasTexture({ width: 1, height: 1 } as unknown as HTMLCanvasElement));
  const art = officeDefaultArt(), me = scene.addPerson(art, true), walker = createOfficeWalker({ x: 3, z: 4, dir: 'D' });
  scene.placePerson(me, walker);
  const plain = () => {
    for (const body of bodies(me)) { assert.equal(uniformsOf(body).map.value, me.textures[me.frame as 'D0']); assert.deepEqual(board(body), [1, 1.5, 0]); }
    assert.equal(uniformsOf(me.cast).map.value, me.textures[me.frame as 'D0']);
    assert.deepEqual((uniformsOf(me.cast).reach.value as Vector2).toArray(), [1, 1]);
  };
  plain();
  const walking = me.textures.D0.image.data!.slice();

  const body = createOfficePixels(32, 48); body.data.set([1, 2, 3, 255], 0);
  assert.equal(scene.showPerson(me, body), true);
  assert.equal(scene.showPerson(me, body), false, '같은 그림이면 다시 그릴 까닭이 없다');
  for (const one of bodies(me)) { assert.equal(uniformsOf(one).map.value, me.boards.body); assert.deepEqual(board(one), [1, 1.5, 0]); }

  const wide = createOfficePixels(64, 64); wide.data.set([9, 9, 9, 255], 0);
  assert.equal(scene.showPerson(me, wide), true);
  for (const one of bodies(me)) { assert.equal(uniformsOf(one).map.value, me.boards.wide); assert.deepEqual(board(one), [2, 2, 0.25]); }
  assert.equal(uniformsOf(me.cast).map.value, me.boards.wide);
  assert.deepEqual((uniformsOf(me.cast).reach.value as Vector2).toArray(), [2, 4 / 3]);
  // 변기로 빨려 들어가며 작아지는 동안에도
  scene.placePerson(me, { ...walker, small: 0.5 });
  assert.deepEqual(board(me.mesh), [1, 1, 0.125]);
  scene.placePerson(me, walker);
  assert.deepEqual(board(me.mesh), [2, 2, 0.25]);

  // 두 번째 넓은 그림은 같은 텍스처에 다시 담는다
  const held = me.boards.wide, next = createOfficePixels(64, 64);
  scene.showPerson(me, next);
  assert.equal(me.boards.wide, held);

  assert.equal(scene.showPerson(me, null), true);
  assert.equal(scene.showPerson(me, null), false);
  plain();
  assert.deepEqual(me.textures.D0.image.data, walking, '걷는 그림 열두 장은 덮어쓰지 않는다');
  let gone = 0;
  for (const texture of Object.values(me.boards)) texture.addEventListener('dispose', () => { gone += 1; });
  scene.removePerson(me);
  assert.equal(gone, 2, '사람을 치우면 걸치던 그림도 돌려준다');
  scene.dispose();
});

test('몸 밖에 아무것도 그리지 않은 칸은 예전과 같은 32×48 로 그린다', () => {
  const art = officeDefaultArt().D, wide = officeWiden(art);
  assert.deepEqual([officeTrim(wide).w, officeTrim(wide).h], [32, 48]);
  assert.deepEqual(officeTrim(wide), art);
  const waving = officeWiden(art); waving.data.set([5, 5, 5, 255], (20 * 64 + 2) * 4);
  assert.equal(officeTrim(waving), waving);
});

test('이름표와 말풍선: 동작이 몸 위로 올라간 만큼만 비킨다(가장 높은 점 바로 위). 누운 몸은 예전 그대로다', () => {
  const plain = officeHeadUp();
  assert.equal(officeHeadUp(0, 0), plain);
  assert.equal(officeHeadUp(0, 16), 2);
  assert.ok(officeHeadUp(0, 4) > plain && officeHeadUp(0, 4) < officeHeadUp(0, 16));
  assert.equal(officeHeadUp(1.2, 16), officeHeadUp(1.2));
  const raised = createOfficePixels(64, 64); raised.data.set([5, 5, 5, 255], (6 * 64 + 30) * 4);
  assert.equal(officeRise(raised), 10);
});
