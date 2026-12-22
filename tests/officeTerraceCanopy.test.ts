import test from 'node:test';
import assert from 'node:assert/strict';
import { RepeatWrapping } from 'three';
import { terraceCloudShadow } from '../src/features/office/render/terraceLight.ts';
import { terraceCrown, terraceLeaves } from '../src/features/office/render/terraceCanopy.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('한 장에 구름 그림자 두 층이 서로 다른 모양으로 반복되며, 흐린 날에는 그늘이 더 넓어진다', () => {
  const texture = terraceCloudShadow();
  assert.equal(terraceCloudShadow(), texture);
  assert.equal(texture.wrapS, RepeatWrapping);
  assert.equal(texture.wrapT, RepeatWrapping);
  const { width, height, data } = texture.image;
  assert.equal(data.length, 256*256*4);
  let unshared = 0;
  for (const c of [0,2]) {
    let clear = 0, cloud = 0;
    for (let i = c; i < data.length; i += 4) {
      if (data[i] < 60) continue;
      if (data[i+1] < 108) clear++;
      if (data[i+1] < 158) cloud++;
      if (c === 0 && data[i+2] < 60) unshared++;
    }
    assert.ok(clear > .05 * width * height);
    assert.ok(clear < cloud && cloud < .65 * width * height);
  }
  assert.ok(unshared > width * height * .1);
});

test('가로수는 달을 따라 바뀌고, 고정한 꽃비·낙엽·눈을 우선한다', () => {
  const at = (m: number, w='sun') => terraceLeaves(m,districtLight(720,w,m));
  assert.notDeepEqual(at(3), at(6));
  assert.notDeepEqual(at(9), at(11));
  assert.deepEqual(at(11,'leaf'), at(9));
  assert.deepEqual(at(0,'petal'), at(3));
  assert.deepEqual(at(6,'snow'), at(11,'snow'));
  const crown = terraceCrown();
  const vertices = crown.getAttribute('position');
  assert.equal(crown.groups.length, 4);
  assert.ok(crown.groups.every(g => g.count > 0 && g.count % 3 === 0));
  assert.equal(crown.groups.reduce((n,g) => n + g.count, 0), vertices.count);
  assert.ok(vertices.array.every(Number.isFinite));
  crown.dispose();
});
