import { test } from 'node:test';
import assert from 'node:assert/strict';
import model, { ADULT_TICKS, DOLPHIN, JUVENILE_TICKS, MAX_FISH } from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { OfficeTankGlass } from '../src/features/office/domain/officeTankGlass.ts';
import { officeAquariumPixels } from '../src/features/office/domain/officeFurnitureArt.ts';

test('유리는 같은 두 버퍼에만 그린다. 빈 수조와 방생 뒤에는 물고기 자국도 남지 않는다', () => {
  const glass = new OfficeTankGlass();
  const empty = glass.paint(0);
  assert.deepEqual(empty.front,officeAquariumPixels());
  assert.deepEqual(empty.side,officeAquariumPixels(true));
  const fish = model.create(5921,'lagoon').fish;
  const saved = structuredClone(fish);
  glass.setFish(fish);
  const at = structuredClone(glass.paint(250));
  const next = glass.paint(1000);
  assert.equal(next,empty);
  assert.equal(next.front,empty.front);
  assert.notDeepEqual(next.front.data,at.front.data);
  assert.notDeepEqual(next.side.data,at.side.data);
  assert.deepEqual(fish,saved);
  glass.setFish([]);
  assert.deepEqual(glass.paint(1500),{front:officeAquariumPixels(),side:officeAquariumPixels(true)});
});

test('실제 그림 색과 부위를 쓰고, 같은 번호로 다른 그림이 오면 이전 그림을 버린다', () => {
  const f = model.create(81723,'lagoon').fish[0];
  const glass = new OfficeTankGlass();
  const art = structuredClone(samples[0].art);
  const color = art.pixels.replace(/[A-X]/g,'T');
  glass.setFish([{...f,art:{...art,pixels:color}}]);
  const start = structuredClone(glass.paint(0));
  const hasPink = (rgba:Uint8ClampedArray) => rgba.some((r,i)=>i%4===0 && r===247 && rgba[i+1]===119 && rgba[i+2]===170);
  assert.ok(hasPink(start.front.data));
  glass.setFish([{...f,art:samples[1].art}]);
  const other=glass.paint(0);
  assert.notDeepEqual(other.front,start.front);
  assert.ok(!hasPink(other.front.data));
  assert.notDeepEqual(other.side,start.side);
});

test('40마리일 때 마지막 그림도 보이고, 돌고래는 실제 나이에 맞게 세 단계로 변한다', () => {
  const f = model.create(81723,'lagoon').fish[0];
  const glass = new OfficeTankGlass();
  const fish = Array.from({length:MAX_FISH},(_,i)=>({...f,kind:i%28,id:i+1}));
  glass.setFish(fish);
  const natural = structuredClone(glass.paint(1000));
  glass.setFish([...fish.slice(0,-1),{...fish[MAX_FISH-1],art:samples[2].art}]);
  assert.notDeepEqual(glass.paint(1000).front,natural.front);
  const stages = [0,JUVENILE_TICKS,ADULT_TICKS].map(age=>{
    glass.setFish([{...f,kind:DOLPHIN,age}]);
    return structuredClone(glass.paint(500).front);
  });
  assert.notDeepEqual(stages[0],stages[1]);
  assert.notDeepEqual(stages[1],stages[2]);
});

