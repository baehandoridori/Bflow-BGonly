import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Raycaster, Vector3 } from 'three';
import { calliopeRear } from '../src/features/office/render/terraceCalliopeRear.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('칼리오페의 뒤채는 삼거리 쪽만 길고 낮은 지붕과 경사진 끝벽이 만난다', t => {
  const dom = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const ctx = { fillStyle: '', fillRect(x: number,y: number,w: number,h: number) {
    assert.ok(x>=0 && y>=0 && x+w<=320 && y+h<=140);
    assert.match(this.fillStyle, /^#[a-f0-9]{6}$/i);
  } };
  Object.defineProperty(globalThis,'document',{ configurable: true, value: { createElement() {
    return { getContext() {return ctx;} };
  } } });
  const unit = new BoxGeometry();
  t.after(() => {
    if (dom) Object.defineProperty(globalThis,'document',dom);
    else Reflect.deleteProperty(globalThis,'document');
    unit.dispose();
  });
  const h=7.2;
  const wing=calliopeRear(unit,h);
  const {shell,trim}=wing;
  const ray=new Raycaster();
  for (const [x,outer] of [[-5.5,10.4],[-3.1,10.14],[-2.6,8.56],[2.8,8.3],[5.1,8.19]]) {
    ray.set(new Vector3(x,4,20),new Vector3(0,0,-1));
    const wall=ray.intersectObject(shell)[0];
    assert.ok(wall && Math.abs(wall.point.z-outer)<.03);
    for (const z of [6.71,wall.point.z-.02]) {
      ray.set(new Vector3(x,15,z),new Vector3(0,-1,0));
      const roof=ray.intersectObject(shell)[0];
      assert.ok(roof && Math.abs(roof.point.y-h)<.001);
    }
    ray.set(new Vector3(x,15,wall.point.z+.02),new Vector3(0,-1,0));
    assert.equal(ray.intersectObject(shell).length,0);
  }
  // 입구의 표지는 앞을 향하고 아래는 막히지 않는다.
  for (const y of [.65,1.25]) {
    ray.set(new Vector3(-9.55,y,-1),new Vector3(0,0,1));
    assert.equal(ray.intersectObject(shell).length,Number(y>1));
    assert.ok(ray.intersectObject(trim).every(hit=>hit.point.z>.9));
  }
  wing.paint(districtLight(735,'sun',6));
  const day=trim.instanceColor!.array.slice(), version=shell.material.map!.version;
  wing.paint(districtLight(1220,'rain',11));
  assert.ok(shell.material.map!.version>version);
  assert.notDeepEqual(day,trim.instanceColor!.array);
  const disposed:string[]=[];
  unit.addEventListener('dispose',()=>disposed.push('unit'));
  shell.material.map!.addEventListener('dispose',()=>disposed.push('map'));
  shell.geometry.addEventListener('dispose',()=>disposed.push('shell'));
  trim.addEventListener('dispose',()=>disposed.push('trim'));
  wing.dispose();
  assert.deepEqual(disposed,['map','shell','trim']);
});
