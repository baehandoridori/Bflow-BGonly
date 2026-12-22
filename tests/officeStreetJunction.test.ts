import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Raycaster, Vector3 } from 'three';
import { campus } from '../src/features/office/render/terraceHongmun.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import { streetProps } from '../src/features/office/render/terraceStreetProps.ts';
import { foundation, hongik, junctionSurface, lane23, lane29, roadGrade, streetRoute, wausan } from '../src/features/office/render/terraceJunction.ts';

test('내리막에 걸친 기단은 가운데가 뜨거나 땅에 묻히지 않는다', () => {
  assert.equal(lane23(-13), lane23(0)); // 사무실 앞에서 꺾이지 않는다.
  assert.ok(lane23(-36) > lane23(-23) + 3);
  assert.ok(roadGrade(-36, lane23(-36)) < -1.8);
  assert.equal(Math.abs(roadGrade(-54, 0)), 0);
  for (const [x0, x1, z0, z1] of [[-34.7,-27.5,-7.7,-1.1],[-49,-40.4,14,20.8],[-52,-44.2,-6.3,4.7],[-21.8,-13.6,3.4,6.55]]) {
    const { high, low } = foundation(x0, x1, z0, z1);
    for (let x=x0; x<=x1; x+=.1) for (let z=z0; z<=z1; z+=.1) {
      const y = roadGrade(x, z);
      assert.ok(y >= low && y <= high);
    }
  }
});

test('붉은 길과 회색 일방로가 갈리고 본선에서 홍익로까지 바퀴가 보도에 닿지 않는다', () => {
  const surface = junctionSurface();
  try {
    surface.paint(districtLight(735,'sun',6));
    const image = surface.mesh.material.map!.image;
    const data = image.data as Uint8Array;
    const color = (x:number,z:number) => {
      const i = ((image.height-1-Math.floor((z+10)*12))*image.width+Math.floor((x+54)*12))*4;
      return (data[i]<<16)|(data[i+1]<<8)|data[i+2];
    };
    assert.equal(color(lane29(-6.3),-6.3),0xdbd6c6);
    assert.equal(color(wausan(10)+.16,10),0xebbd68);
    assert.equal(color(12,hongik(12)+.16),0xebbd68);
    const footpath = [0x817e87,0x938f94,0xa19da1,0xb2acaa,0xbdb8b4,0x77717a,0x605c67];
    for (const offset of [0,-1.02,1.02]) {
      let prev = streetRoute(1.6,offset);
      for (let i=161; i<14200; i++) {
        const p = streetRoute(i/100,offset);
        assert.ok(Math.hypot(p.x-prev.x,p.z-prev.z,p.y-prev.y) < .018);
        assert.ok(p.z<36 && p.z>-10 && p.x>=-54 && p.x<=54);
        assert.ok(!footpath.includes(color(p.x,p.z)), '차로가 끊기는 거리 '+i/100+' / '+offset);
        prev=p;
      }
    }
    const sample = color(24,5);
    surface.paint(districtLight(1250,'rain',6));
    assert.notEqual(color(24,5),sample);
  } finally { surface.dispose(); }
});

test('주차 차량과 철망, 가로수는 한 번에 그리며 공유 상자를 해제하지 않는다', () => {
  const box = new BoxGeometry();
  let released = false;
  box.addEventListener('dispose',()=>{released=true;});
  const detail = streetProps(box,0,0,0);
  assert.ok(detail.mesh.isInstancedMesh && detail.mesh.count > 300);
  const matrix = detail.mesh.instanceMatrix.array.slice();
  detail.paint(districtLight(1130,'snow',11));
  assert.deepEqual(detail.mesh.instanceMatrix.array,matrix);
  detail.dispose();
  assert.equal(released,false);
  box.dispose();
});

test('와우산로 연장은 상가와 인근 골목을 덮지 않고 하나의 그림으로 끝까지 이어진다', t => {
  const surface = junctionSurface(), mesh = surface.mesh;
  t.after(() => surface.dispose());
  surface.paint(districtLight(735,'sun',6));
  const {width,height,data} = mesh.material.map!.image;
  assert.ok(width * height < 108 * 46 * 144 * 1.04);
  assert.equal(mesh.geometry.groups.length, 0);
  const ray = new Raycaster();
  const hit = (x: number, z: number) => {
    ray.set(new Vector3(x, 1, z), new Vector3(0, -1, 0));
    return ray.intersectObject(mesh)[0];
  };
  for (const [x,z] of [[20.99,-17],[28.01,-17],[24,-26.01],[0,-12]]) assert.equal(hit(x,z),undefined);
  for (const [x, z] of [[-9, 35.99], [-9, 36.01], [-24, 38], [-53.9, 47.7]]) {
    const p = hit(x,z);
    assert.ok(p && Math.abs(p.point.y - .012) < .00001, '원경 지평선 위에도 기단 아래 지면이 있다');
  }
  for (let i = 0; i < 16 * 12 + 4; i++) {
    const z = -26 + (i + .5) / 12, p = hit(wausan(z) + .16,z);
    assert.ok(p && Math.abs(p.point.y - .012) < .00001);
    const uv = p.uv!, k = 4 * (Math.floor(uv.y * height) * width + Math.floor(uv.x * width));
    assert.equal((data as Uint8Array)[k], 0xeb, '중앙선 z=' + z);
  }
});

test('교문 앞 대각선 횡단보도는 양쪽 보도를 잇고 네 차로 모두 끊김 없이 연결된다', t => {
  const surface = junctionSurface();
  t.after(() => surface.dispose());
  surface.paint(districtLight(735,'sun',6));
  const {width,height,data} = surface.mesh.material.map!.image;
  const red = (u: number, v: number) => {
    const c = Math.cos(campus.yaw), s = Math.sin(campus.yaw);
    const x = campus.x + u*c + v*s, z = campus.z - u*s + v*c;
    return (data as Uint8Array)[4 * ((height-1-Math.floor((z+10)*12))*width+Math.floor((x+54)*12))];
  };
  for (const v of [-3.66,-1.25,1.25,3.66]) for (let i=0;i<53;i++) {
    assert.ok([0x53,0x59,0x5f,0xbf,0xdb].includes(red(-27.36+i*.05,v)));
  }
  for (const u of [-26.84,-25.61]) {
    const markings = Array.from({length:110},(_,i) => red(u,-4.5+i/12) === 0xdb).filter(Boolean);
    assert.ok(markings.length > 40 && markings.length < 85);
  }
  assert.equal(red(-26.2,5.53),0xd7);
});
