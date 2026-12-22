import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, DataTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, ShaderLib, ShaderMaterial, Texture } from 'three';
import type { Camera, Light, Object3D, WebGLRenderer } from 'three';
import { DEFAULT_OFFICE_LAYOUT, type OfficeProp } from '../src/shared/officeLayout.ts';
import aquarium from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { OfficeTankGlass } from '../src/features/office/domain/officeTankGlass.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { OFFICE_FINE_LAYER, OFFICE_FINE_MARK, OFFICE_LIT_GLASS_MARK } from '../src/features/office/render/officeDeskFine.ts';
import type { OfficeLighting, OfficeLightInput } from '../src/features/office/render/light/OfficeLighting.ts';
import { OFFICE_LIGHT_COUNTS, OfficeLights } from '../src/features/office/render/light/officeLights.ts';
import { createOfficeLightLook, OfficeLitSwap } from '../src/features/office/render/light/officeLit.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';

const tank: OfficeProp = { id:'tank',kind:'aquarium',x:0,z:0,rot:0 };
const furnished = { ...DEFAULT_OFFICE_LAYOUT, props:DEFAULT_OFFICE_LAYOUT.props.map(p => p.id === 'p-2' ? {...p, kind:'aquarium'} : p) };
const fish = aquarium.create(9,'reef').fish;
fish[0].art = samples[0].art;

test('수조 몸체는 미리보기의 색과 면을 보존하며 30면을 세 번에 그리고 같은 색끼리 공유한다', t => {
  const scene = new OfficeScene(() => new Texture()), swap = new OfficeLitSwap(createOfficeLightLook());
  t.after(() => { swap.dispose(); scene.dispose(); });
  const first = { ...tank, tint:'#bc6f38' }, rotated = { ...first, id:'turned', rot:1 as const, x:4 };
  // 고정 상자의 원본과 합친 뒤 삼각형을 비교한다. 그리는 순서는 달라도 한 면의 방향과 UV는 같아야 한다.
  function triangles(group: Object3D) {
    const values: string[] = [];
    for (const mesh of group.children) {
      if (!(mesh instanceof Mesh) || mesh.name === 'aquarium:glass') continue;
      const { position, normal, uv, color } = mesh.geometry.attributes;
      for (const { start, count, materialIndex } of mesh.geometry.groups) {
        const mat = mesh.material[materialIndex] as MeshBasicMaterial | MeshLambertMaterial;
        for (let n = start; n < start + count; n += 3) {
          const tri = [0,1,2].map(j => {
            const i = mesh.geometry.index.getX(n + j);
            const rgb = mat.vertexColors ? [color.getX(i),color.getY(i),color.getZ(i)] : mat.color.toArray();
            return [position.getX(i) + mesh.position.x,position.getY(i) + mesh.position.y,position.getZ(i) + mesh.position.z,
              normal.getX(i),normal.getY(i),normal.getZ(i),uv.getX(i),uv.getY(i),...rgb].map(x=>Math.round(x*1e5));
          });
          values.push(JSON.stringify([mat.map?.uuid,tri]));
        }
      }
    }
    return values.sort();
  }
  scene.setGhost([first]);
  const preview = scene.world.getObjectByName('aquarium:glass')!.parent!;
  assert.equal(preview.children.length,6);
  const expected = triangles(preview);
  assert.equal(expected.length,60);
  scene.setProps([first,rotated,{...first,id:'blue',x:6,tint:'#468ac2'}]);
  const body = (id:string) => scene.propGroup(id)!.children.find(item=>item.name!=='aquarium:glass') as Mesh;
  const mesh = body('tank'), shape = mesh.geometry;
  assert.equal(scene.propGroup('tank')!.children.length,2);
  assert.deepEqual(shape.groups.map(g=>g.count),[168,6,6]);
  assert.equal(shape,body('turned').geometry);
  assert.notEqual(shape,body('blue').geometry);
  assert.deepEqual(triangles(scene.propGroup('turned')!),expected);
  swap.sync(scene.world);
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  assert.deepEqual(triangles(scene.propGroup('tank')!),expected);
  swap.restore(scene.world);
  let disposed = 0;
  shape.addEventListener('dispose',()=>disposed++);
  scene.setProps([rotated]);
  assert.equal(body('turned').geometry,shape);
  assert.equal(disposed,0);
  scene.setProps([]);
  assert.equal(disposed,1);
  assert.equal(preview.children.length,6);
});

test('가구를 돌리거나 조명을 꺼도 모든 수조에 같은 두 장을 덮어 쓴다. 마지막 수조를 치우면 그림도 해제한다', t => {
  const scene = new OfficeScene(() => new Texture()), swap = new OfficeLitSwap(createOfficeLightLook());
  t.after(() => { swap.dispose(); scene.dispose(); });
  const glass = new OfficeTankGlass();
  const write = (at:number) => {
    const {front,side} = glass.paint(at);
    return scene.writeAquarium(front,side);
  };
  assert.equal(write(0),false);
  scene.setProps([tank]);
  const paints = scene.furniturePaints();
  scene.setProps([tank,{...tank,id:'turned',x:4,rot:1}]);
  const faces = (id:string) => scene.propGroup(id)!.children.flatMap(child => (child as Mesh).material)
    .filter((m):m is MeshBasicMaterial => m instanceof MeshBasicMaterial && !!m.userData.officeEmission);
  const group = scene.propGroup('tank')!, materials = faces('tank');
  const front = materials.find(m => m.map instanceof DataTexture && m.map.image.width === 128)!.map as DataTexture;
  const side = materials.find(m => m.map instanceof DataTexture && m.map.image.width === 48)!.map as DataTexture;
  const copy = (m:DataTexture) => (m.image.data as Uint8Array).slice();
  const base = [copy(front),copy(side)];
  for (const pane of [front,side]) {
    assert.equal(materials.filter(m=>m.map === pane).length,2);
    assert.equal(faces('turned').filter(m=>m.map === pane).length,2);
  }
  assert.equal(scene.setAquariumFine(true),true);
  assert.equal(scene.fineShown(),true);
  assert.equal(scene.finePropsShown(),false,'유리만 있는 화면에는 소품 전용 밝기 보정이 필요 없다');
  for (const id of ['tank','turned']) {
    const active = scene.propGroup(id)!.children.filter(child=>child.layers.isEnabled(OFFICE_FINE_LAYER));
    assert.equal(active.length,1);
    assert.equal(active[0].layers.isEnabled(0),false,'유리만 높은 해상도에서 한 번 그린다');
    const panes = (active[0] as Mesh).material as ShaderMaterial[];
    assert.deepEqual(panes.filter(p=>p.visible).map(p=>p.uniforms.map.value),[side,side,front,front]);
    for (const face of panes.filter(p=>p.visible)) {
      assert.ok(face instanceof ShaderMaterial);
      assert.equal(face.uniforms.low,scene.fine.low);
      assert.equal(face.uniforms.lens,scene.fine.lens);
      assert.equal(face.stencilWrite,true);
      assert.equal(face.stencilRef,OFFICE_FINE_MARK);
    }
  }
  assert.equal(scene.setAquariumFine(false),false);
  assert.equal(scene.fineShown(),false);
  assert.ok(faces('tank').every((m,i)=>m === materials[i]));
  swap.sync(scene.world);
  for (const pane of [front,side]) {
    const lit = group.children.flatMap(child => (child as Mesh).material)
      .filter(m => m instanceof MeshLambertMaterial && m.map === pane && m.emissiveMap === pane);
    assert.equal(lit.length,2);
  }
  const before = [front.version,side.version];
  glass.setFish(fish);
  assert.equal(write(1800),true);
  assert.deepEqual([front.version,side.version],before.map(v=>v+1));
  assert.notDeepEqual(copy(front),base[0]);
  assert.notDeepEqual(copy(side),base[1]);
  const a = copy(front), b = copy(side);
  assert.equal(write(2420),true);
  assert.notDeepEqual(copy(front),a);
  assert.notDeepEqual(copy(side),b);
  swap.restore(scene.world);
  assert.equal(group,scene.propGroup('tank'));
  assert.ok(faces('tank').every((m,i)=>m === materials[i]));
  assert.equal(scene.furniturePaints(),paints);
  glass.setFish([]);
  assert.equal(write(2710),true);
  assert.deepEqual([copy(front),copy(side)],base);
  let released = 0;
  for (const pane of [front,side]) pane.addEventListener('dispose',()=>released++);
  scene.setProps([]);
  assert.equal(released,2);
  assert.equal(write(3010),false);
});

test('소등한 수조의 발광과 빛 단계는 유지하고 유리와 소품은 가림만 공유한다', t => {
  const scene = new OfficeScene(() => new Texture()), look = createOfficeLightLook(), swap = new OfficeLitSwap(look);
  t.after(()=>{ swap.dispose(); scene.dispose(); });
  scene.setProps([tank,{...tank,id:'second',x:3,rot:1}]);
  assert.equal(scene.setAquariumFine(true,look),true);
  const group = scene.propGroup(tank.id)!;
  const pane = (id:string) => scene.propGroup(id)!.children.find(o=>o.layers.isEnabled(OFFICE_FINE_LAYER)) as Mesh;
  const mesh = pane(tank.id), materials = mesh.material as MeshLambertMaterial[];
  swap.sync(scene.world);
  assert.equal(mesh.material,materials);
  assert.ok(mesh.receiveShadow && !mesh.castShadow);
  const shadow = group.children.find(o=>o instanceof Mesh && o.geometry === mesh.geometry && o.castShadow) as Mesh;
  assert.ok(shadow.visible && shadow.layers.isEnabled(0));
  assert.deepEqual(shadow.position,mesh.position);
  const shadowMaterial = shadow.material as MeshBasicMaterial;
  assert.ok(!shadowMaterial.colorWrite && !shadowMaterial.depthWrite);
  for (const i of [0,1,4,5]) {
    const face = materials[i];
    assert.ok(face instanceof MeshLambertMaterial);
    assert.equal(face,(pane('second').material as MeshLambertMaterial[])[i]);
    assert.equal(face.emissiveMap,face.map);
    assert.equal(face.emissive.r,i < 2 ? .42 : .53);
    assert.equal(face.stencilRef,OFFICE_LIT_GLASS_MARK);
    assert.equal(face.stencilRef & OFFICE_FINE_MARK,OFFICE_FINE_MARK);
    assert.notEqual(face.stencilRef,OFFICE_FINE_MARK,'방의 밝기를 다시 곱하지 않는다');
    const shader = { ...ShaderLib.lambert, uniforms:{...ShaderLib.lambert.uniforms} };
    face.onBeforeCompile(shader as Parameters<typeof face.onBeforeCompile>[0],{} as WebGLRenderer);
    assert.equal(shader.uniforms.low,scene.fine.low);
    assert.equal(shader.uniforms.lens,scene.fine.lens);
    assert.equal(shader.uniforms.labBands,look.bands);
    assert.equal(shader.uniforms.labDither,look.dither);
    assert.match(shader.fragmentShader,/officeStageDepth\(\)\) discard/);
    assert.match(shader.fragmentShader,/totalEmissiveRadiance \*= pane.rgb/);
    assert.match(shader.fragmentShader,/#include <lights_fragment_begin>/);
  }
  swap.restore(scene.world);
  scene.setAquariumFine(true);
  assert.equal(shadow.visible,false);
  assert.ok((mesh.material as ShaderMaterial[])[0] instanceof ShaderMaterial);
  scene.setAquariumFine(true,look);
  assert.equal(mesh.material,materials);
  assert.equal(shadow.visible,true);
  let released = 0;
  for (const face of [materials[0],materials[4]]) face.addEventListener('dispose',()=>released++);
  scene.setProps([]);
  assert.equal(released,2);
});

test('화면 가장자리에서 유리를 회전하거나 옮기면 실제 노출 범위를 따른다. 놓기 전 미리보기는 제외한다', t => {
  const scene = new OfficeScene(() => new Texture());
  t.after(()=>scene.dispose());
  const camera = new OrthographicCamera(-5,5,3,-3,1,100);
  camera.position.set(0,1,8);
  camera.updateMatrixWorld();
  const rate = () => scene.aquariumRate([tank],camera,{x:0,z:8},640);
  scene.setGhost([tank]);
  scene.placeGhost({x:0,z:0});
  assert.equal(rate(),0);
  scene.setProps([tank]);
  scene.movePropTo(tank.id,5.6,0);
  assert.equal(rate(),7.5);
  scene.setProps([{...tank,rot:1}]);
  scene.movePropTo(tank.id,5.6,0);
  assert.equal(rate(),0);
  scene.movePropTo(tank.id,3,0);
  assert.equal(rate(),7.5);
  scene.propGroup(tank.id)!.visible = false;
  assert.equal(rate(),0);
});

test('유휴 사무실은 2초 동안 멀리서 15장, 다가가면 30장만 갱신하고 빈 수조는 루프를 멈춘다', async t => {
  const run = await runOfficeStage({terracePreview:true},furnished);
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  assert.equal(run.asks(),false);
  stage.setAquariumFish(fish);
  for (const expected of [15,30]) {
    if (expected === 30) dev.place(15,1.9,'U');
    run.frames(120);
    const start = dev.stats();
    run.frames(120);
    const end = dev.stats();
    assert.equal(end.aquarium.updates-start.aquarium.updates,expected);
    assert.equal(end.aquarium.fine,true);
    assert.equal(end.aquarium.reused-start.aquarium.reused,expected,'정적 사무실의 색과 깊이를 모두 재사용한다');
    assert.equal(end.draws-start.draws,expected);
    assert.equal(end.aquarium.custom,1);
    assert.equal(end.aquarium.fish,fish.length);
    assert.equal(end.busy,false);
  }
  stage.setReduceMotion(true);
  run.frames(120);
  assert.equal(run.asks(),false);
  const frozen = dev.stats().aquarium.updates;
  stage.setAquariumFish(fish.slice(1));
  run.frames(120);
  assert.equal(dev.stats().aquarium.updates,frozen+1);
  assert.equal(run.asks(),false);
  stage.setReduceMotion(false);
  stage.setAquariumFish([]);
  run.frames(120);
  assert.equal(dev.stats().aquarium.updates,frozen+2);
  assert.equal(dev.stats().aquarium.fps,0);
  assert.equal(run.asks(),false);
});

test('창 숨김과 수조 입장, 화면 밖, 마지막 가구 제거 시 읽기 신호와 업로드가 멈추고 돌아오면 이어진다', async t => {
  const signals:boolean[] = [];
  const run = await runOfficeStage({onAquariumVisible:v=>signals.push(v)},furnished);
  const {stage,dev,deco} = run;
  t.after(()=>stage.dispose());
  stage.setAquariumFish(fish);
  run.frames(120);
  assert.deepEqual(signals,[true]);
  const paused = () => {
    const start = dev.stats().aquarium.updates;
    run.frames(120);
    assert.equal(dev.stats().aquarium.updates,start);
    assert.equal(dev.stats().aquarium.visible,false);
    assert.equal(run.asks(),false);
  };
  const resumed = () => {
    const start = dev.stats().aquarium.updates;
    run.frames(120);
    assert.ok(dev.stats().aquarium.updates > start);
    assert.equal(dev.stats().aquarium.visible,true);
  };
  stage.setOpen('habitat'); paused();
  stage.setOpen(null); resumed();
  await run.hide(true); paused();
  await run.hide(false); resumed();
  run.resize(240,180); paused();
  run.resize(1280,720); resumed();
  deco.replace({layout:DEFAULT_OFFICE_LAYOUT,mySeat:null}); paused();
  deco.replace({layout:furnished,mySeat:null}); resumed();
  stage.dispose();
  assert.deepEqual(signals,[true,false,true,false,true,false,true,false,true,false]);
});

test('소등한 정지 화면은 같은 광원으로 유리만 그리고, 사람이 움직이거나 불을 바꾸면 방과 그림자를 새로 계산한다', async t => {
  const run = await runOfficeStage({terracePreview:true},furnished);
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  // 실제 OfficeStage가 어떤 층의 렌더링과 그림자 갱신을 요청하는지 센다.
  const {renderer,scene} = stage as unknown as {renderer:WebGLRenderer;scene:OfficeScene};
  const shadow = {enabled:false,needsUpdate:false,autoUpdate:true};
  Object.assign(renderer,{shadowMap:shadow});
  let rooms=0, shadows=0, panes=0, overlays=0;
  let roomLights:Object3D[] = [], glassLights:Object3D[] = [];
  renderer.render = (world:Object3D, camera:Camera) => {
    if (world === scene.overlay) {
      assert.equal(world.children[0],scene.world);
      assert.equal(world.matrixWorldAutoUpdate,false);
      assert.ok(!camera.layers.isEnabled(0));
      overlays++;
    }
    if (world !== scene.world) return;
    if (shadow.needsUpdate) {
      assert.ok(camera.layers.isEnabled(0));
      assert.ok(shadow.enabled && !shadow.autoUpdate);
      shadows++;
      shadow.needsUpdate = false; // WebGLShadowMap이 한 번 처리한 뒤의 상태
    }
    const lights:Object3D[] = [];
    world.traverseVisible(o => {
      if (!camera.layers.test(o.layers)) return;
      if ((o as Light).isLight) lights.push(o);
      if (camera.layers.isEnabled(OFFICE_FINE_LAYER) && o instanceof Mesh
        && Array.isArray(o.material) && o.material[0] instanceof MeshLambertMaterial) panes++;
    });
    if (camera.layers.isEnabled(0)) { rooms++; roomLights = lights; }
    if (camera.layers.isEnabled(OFFICE_FINE_LAYER)) glassLights = lights;
  };
  stage.setAquariumFish(fish);
  stage.setLightFx(true);
  stage.setIndoorLights(false);
  run.frames(120);
  for (const expected of [15,30]) {
    if (expected === 30) {
      const before = shadows;
      dev.place(15,1.9,'U');
      run.frames(120);
      assert.ok(shadows > before);
    }
    assert.ok(roomLights.length && roomLights.length === glassLights.length);
    assert.ok(roomLights.every((light,i)=>light===glassLights[i]));
    const current = { rooms, shadows, panes, ...dev.stats().aquarium };
    run.frames(120);
    assert.equal(rooms,current.rooms);
    assert.equal(shadows,current.shadows);
    assert.equal(panes-current.panes,expected);
    assert.equal(dev.stats().aquarium.litReused-current.litReused,expected);
  }
  assert.ok(overlays > 0,'조명 없는 덧칠은 별도 장면 루트로 그린다');
  const last = { panes,shadows };
  stage.setIndoorLights(true);
  run.frames(120);
  assert.ok(shadows > last.shadows && panes > last.panes,'재점등 시 형광등의 깜빡임도 반영한다');
  const on = {rooms,shadows,panes};
  run.frames(120);
  assert.deepEqual({rooms,shadows,panes},on);
  assert.equal(glassLights.length,0);
  stage.setIndoorLights(false);
  run.frames(120);
  assert.ok(shadows > on.shadows && panes > on.panes);
  stage.setLightFx(false);
  run.frames(120);
  assert.equal(glassLights.length,0);
});

test('점등과 소등 사이에 바뀐 값만 양방향으로 옮기고 움직임만으로는 재질을 다시 만들지 않는다', t => {
  const root = new Group(), swap = new OfficeLitSwap(createOfficeLightLook());
  const first = new Texture(), second = new Texture();
  const source = new MeshBasicMaterial({ color: 0x245667, map: first });
  const box = new Mesh(new BoxGeometry(), source);
  root.add(box);
  t.after(() => { swap.dispose(); box.geometry.dispose(); source.dispose(); first.dispose(); second.dispose(); });
  swap.sync(root);
  const lit = box.material as unknown as MeshLambertMaterial;
  assert.ok(lit instanceof MeshLambertMaterial);
  const version = lit.version;
  for (let i=0; i<60; i++) {
    box.position.x += .03;
    swap.sync(root);
  }
  assert.equal(box.material, lit);
  assert.equal(lit.version, version);
  // 원본은 가구의 그림·색, 현재 화면은 불투명도와 깊이를 바꾸는 중이다.
  source.color.r += .0001;
  source.map = second;
  lit.opacity = .54;
  lit.depthWrite = false;
  lit.visible = false;
  swap.sync(root);
  assert.equal(lit.color.r, source.color.r);
  assert.equal(lit.map, second);
  assert.deepEqual([source.opacity, source.depthWrite, source.visible], [.54, false, false]);
  assert.equal(lit.version, version, '기존 그림끼리 교체하면 같은 셰이더를 쓴다');
  source.transparent = true;
  lit.color.setRGB(.05,.21,.36);
  lit.side = DoubleSide;
  swap.sync(root);
  assert.equal(source.side, DoubleSide);
  assert.deepEqual(source.color, lit.color);
  assert.equal(box.castShadow, false);
  assert.ok(lit.version > version);
  const changed = lit.version;
  swap.sync(root);
  assert.equal(lit.version, changed);
  lit.map = null;
  source.opacity = .75;
  lit.opacity = .27;
  lit.colorWrite = false;
  swap.restore(root);
  assert.equal(box.material, source);
  assert.deepEqual([source.map, source.opacity, lit.opacity, source.colorWrite], [null, .75, .75, false]);
  assert.ok(lit.version > changed);
  swap.sync(root);
  assert.equal(box.material, lit);
});

test('손전등이 없는 설정도 창과 가구의 빛을 유지하고 지원 설정은 그림자 광원까지 갖춘다', () => {
  for (const hands of [false, true]) {
    const lights = new OfficeLights(1024, hands);
    try {
      assert.equal(lights.shadowSpots.length, hands ? OFFICE_LIGHT_COUNTS.shadowSpots : 0);
      assert.equal(lights.handSpots.length, hands ? OFFICE_LIGHT_COUNTS.handSpots : 0);
      assert.equal(lights.windowSpots.length, OFFICE_LIGHT_COUNTS.windowSpots);
      assert.equal(lights.points.length, OFFICE_LIGHT_COUNTS.points);
      const window = lights.windowSpots[0];
      OfficeLights.on(window, 0xeefaff, 1.5);
      assert.equal(window.intensity, 1.5);
      for (const spot of lights.shadowSpots) {
        OfficeLights.on(spot, 0xffffff, 1);
        assert.ok(spot.castShadow && spot.shadow.autoUpdate);
      }
      lights.allOff();
      assert.equal(window.intensity, 0);
      assert.ok(lights.shadowSpots.every(spot => !spot.shadow.autoUpdate));
    } finally { lights.dispose(); }
  }
});

test('서 있을 때와 걷는 동안 창빛·수조 빛은 유지하고 시간, 블라인드, 불꽃과 가구 변경은 바로 반영한다', async t => {
  const { stage } = await runOfficeStage({},furnished);
  t.after(()=>stage.dispose());
  const { renderer } = stage as unknown as {renderer: WebGLRenderer};
  Object.assign(renderer,{shadowMap:{}});
  const lighting = (stage as unknown as {makeLight():OfficeLighting}).makeLight();
  const root = new Group();
  const { lights } = lighting as unknown as { lights: OfficeLights };
  t.after(()=>lighting.dispose());
  const input:OfficeLightInput = {
    dark:true, indoor:true, fx:true, minutes:765, weather:'sun', blind:0,
    me:{x:4,z:5}, hands:[], reduce:false,
  };
  const step = (change:Partial<OfficeLightInput> = {}) => {
    const {mode} = lighting.step({...input,...change},1/60);
    if(mode==='lit') lighting.prepare(root,true);
    else lighting.release();
    return mode;
  };
  lighting.setLayout({wallItems:DEFAULT_OFFICE_LAYOUT.wallItems,props:[tank]});
  step();
  const point = lights.points[0], sun = lights.windowSpots[0], initial = point.intensity, intensity = sun.intensity;
  assert.ok(initial>0 && intensity>0);
  for(let i=0;i<70;i++) {
    step({me:{x:4+i/10,z:5}});
    assert.equal(point.intensity,initial);
    assert.equal(sun.intensity,intensity);
  }
  step({blind:2});
  assert.equal(sun.intensity,0);
  step({minutes:1320});
  assert.notEqual(point.intensity,initial);
  step({weather:'rain'});
  assert.ok(sun.intensity<intensity);
  step({fires:[{x:1,y:1,z:3,power:7,color:0xdd6633,reach:4,decay:1}]});
  assert.equal(point.intensity,7);
  step();
  assert.equal(point.intensity,initial);
  lighting.setLayout({wallItems:[],props:[]});
  step();
  assert.equal(sun.intensity,0);
  assert.equal(point.intensity,0);
  lighting.setLayout({wallItems:DEFAULT_OFFICE_LAYOUT.wallItems,props:[tank]});
  step();
  lighting.release();
  assert.equal(point.intensity,0);
  step();
  assert.equal(point.intensity,initial);
  assert.equal(step({fx:false}),'dim');
  assert.equal(step({dark:false,reduce:true}),'off');
  assert.equal(step(),'lit');
  assert.equal(sun.intensity,intensity);
});
