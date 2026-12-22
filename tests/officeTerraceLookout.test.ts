import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, Mesh, Raycaster, Vector3, Vector4 } from 'three';
import { TerraceLookoutCamera } from '../src/features/office/render/terraceLookout.ts';
import { streetDepth, calliopeWest, calliopeEast } from '../src/features/office/render/terraceSite.ts';
import { createHongmun } from '../src/features/office/render/terraceHongmun.ts';
import { createVeranda } from '../src/features/office/render/terraceVeranda.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('난간은 정면에서 학원과 CU 쪽으로 연속 회전하고 홍문관은 별도 시점으로 본다',()=>{
  const view=new TerraceLookoutCamera(), lens=new Vector4(), deck=new Vector4(-13,11,34,8);
  const x=()=>view.camera.getWorldDirection(new Vector3()).x;
  const place=()=>view.place(deck,16/9,lens,26.162);
  place();
  assert.ok(Math.abs(x())<.0001 && lens.y===0 && lens.z===0);
  assert.equal(view.camera.aspect,16/9);
  view.aim(-1,0);
  assert.ok(view.step(.016,false));
  place();
  assert.ok(x()>0&&x()<.3);
  view.step(0,true);place();assert.ok(x()>.8);
  view.aim(1,1,true);place();assert.ok(x()<-.8);
  view.campus=true;
  view.aim(0,0,true);place();assert.equal(lens.w,1);assert.equal(lens.y,0);
  const pos=view.camera.position.clone();
  view.aim(0,1,true);place();
  assert.ok(view.camera.position.x>pos.x+23 && view.camera.position.z<pos.z-9*streetDepth);
  assert.deepEqual(deck.toArray(),[-13,11,34,8]);
  assert.equal(view.step(.2,false),false);
});

test('사진 1과 2의 촬영 구도를 쓰더라도 원근·좌우 창틀은 화면 비율을 그대로 따른다',()=>{
  const view=new TerraceLookoutCamera(), lens=new Vector4(), deck=new Vector4(-13,11,34,8);
  const streetZ=19+7.162*streetDepth;
  assert.ok(streetZ>25 && streetZ<25.2);
  assert.ok(calliopeEast-calliopeWest<13);
  for(const aspect of [16/9,1281/514,4/3]){
    for(const photo of [0,1,2] as const) {
      view.photo=photo;
      view.aim(0,0,true);
      view.place(deck,aspect,lens,streetZ);
      assert.equal(view.camera.aspect,aspect);
      assert.deepEqual(lens.toArray(),[1,0,0,0]);
      const edge=(x:number,y:number)=>new Vector3(4+x,y,streetZ).project(view.camera);
      const p=edge(calliopeWest,1), q=edge(calliopeEast,1);
      assert.ok(Math.abs(p.y-q.y)<1e-6);
      assert.ok(p.x>0&&q.x<0);
    }
  }
});

test('홍문관 통로는 비어 있고 중앙 지상 차로 양쪽에 실제로 내려가는 두 경사로가 있다', t=>{
  const original=globalThis.document;
  // 노드에서는 글자 대신 기하와 색 변경만 확인한다. 유리·한자 표기는 실제 미리보기에서 확인.
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})},configurable:true});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'document',{value:original,configurable:true});else Reflect.deleteProperty(globalThis,'document');});
  const unit=new BoxGeometry(), gate=createHongmun(unit,0,0,0), veranda=createVeranda(unit);
  let disposed=false;
  unit.addEventListener('dispose',()=>{disposed=true;});
  gate.group.rotation.y=0;gate.group.position.set(0,0,0);gate.group.updateMatrixWorld();
  const body=gate.group.children[0];
  assert.ok(body instanceof InstancedMesh);
  const height=(x:number,z:number)=>new Raycaster(new Vector3(x,4,z),new Vector3(0,-1,0))
    .intersectObject(body)[0].point.y;
  assert.ok(height(13,.74)>height(7,.74)+.45);
  for(const z of [-3.55,3.55]) assert.ok(height(13,z)<height(7,z)-.56);
  const through=new Raycaster(new Vector3(-14,6,0),new Vector3(1,0,0),0,25);
  assert.equal(through.intersectObject(gate.group).length,0);
  const over=new Raycaster(new Vector3(-14,13,0),new Vector3(1,0,0),0,25);
  assert.ok(over.intersectObject(gate.group).length>0);
  assert.equal(gate.group.children.length,2);
  for(const obj of [gate,veranda])obj.paint(districtLight(720,'sun',6));
  const day=body.instanceColor!.array.slice();
  for(const obj of [gate,veranda])obj.paint(districtLight(1200,'snow',11));
  assert.notDeepEqual(body.instanceColor!.array,day);
  gate.dispose();veranda.dispose();assert.equal(disposed,false);unit.dispose();
});

test('감상 시점에서 좌우의 콘크리트 벽은 열린 난간까지 이어지고 유리만 별도 한 번 그린다', () => {
  const unit = new BoxGeometry(), veranda = createVeranda(unit), shell = veranda.mesh;
  let geometryFreed = false, materialFreed = false;
  try {
    shell.updateMatrixWorld(true);
    const [pane] = shell.children;
    assert.ok(pane instanceof Mesh && shell.children.length === 1);
    assert.equal(pane.material.depthWrite, false);
    assert.equal(pane.material.transparent, true);
    assert.equal(pane.material.forceSinglePass, true);
    pane.geometry.addEventListener('dispose', () => { geometryFreed = true; });
    pane.material.addEventListener('dispose', () => { materialFreed = true; });
    const rail = new Raycaster(new Vector3(.88,.3,.3), new Vector3(0,0,-1), 0, .6);
    assert.deepEqual(rail.intersectObject(shell).map(h => h.object), [pane]);
    for (const side of [-1, 1]) {
      const sideWall = (z: number) => new Raycaster(new Vector3(.8,1.1,z), new Vector3(side,0,0), 0, 8);
      assert.ok(sideWall(-.49).intersectObject(shell)[0].distance > 3);
      assert.equal(sideWall(.08).intersectObject(shell).length, 0);
    }
    veranda.paint(districtLight(745, 'sun', 7));
    const noon = pane.material.color.clone();
    veranda.paint(districtLight(1290, 'cloud', 7));
    assert.ok(!noon.equals(pane.material.color));
  } finally {
    veranda.dispose();
    unit.dispose();
  }
  assert.ok(geometryFreed && materialFreed);
});
