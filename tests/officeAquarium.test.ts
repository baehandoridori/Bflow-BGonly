import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry } from 'three';
import { DEFAULT_OFFICE_LAYOUT, parseOfficeLayout, type OfficeProp } from '../src/shared/officeLayout.ts';
import { officeAquaria, officeAquariumAimed, officeAquariumNear, officeFacesAquarium, officeThroughGlass } from '../src/features/office/domain/officeAquarium.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeFurniture, officePropPoint, officePropSolid } from '../src/features/office/domain/officeFurniture.ts';
import { officeFAction, officeFPrompt, officeFOpensWindow, type OfficeFState } from '../src/features/office/domain/officeInteract.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { officeTurnFacing, officeTurnFacingBack, OFFICE_TURNS } from '../src/features/office/domain/officeTurn.ts';
import { officeAquariumPixels } from '../src/features/office/domain/officeFurnitureArt.ts';
import { buildOfficeProp, OfficeFurnitureKit, officeFurnitureBuilder } from '../src/features/office/render/officeFurnitureMesh.ts';
import { createOfficeFineView } from '../src/features/office/render/officeDeskFine.ts';
import { officeGlowOn, officeLightGlows, officeLightOutside } from '../src/features/office/domain/officeLightSky.ts';
import { createOfficeLightLook, OfficeLitSwap } from '../src/features/office/render/light/officeLit.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { passingVisitors } from '../src/features/habitat/aquarium/visitors.ts';

const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
const prop: OfficeProp = { id:'aquarium-1', kind:'aquarium', x:6, z:4, rot:0 };
const art = officeDefaultArt();
// 실제 기본 사무실에는 수납장이 있다. 이 테스트에서만 같은 좌표에 전용 가구를 놓는다.
const furnished = {
  ...DEFAULT_OFFICE_LAYOUT,
  props: DEFAULT_OFFICE_LAYOUT.props.map(p => p.id === 'p-2' ? { ...p, kind: 'aquarium' } : p),
};

test('기본 수납장과 길은 바꾸지 않고 꾸미기에 넣은 전용 수조만 찾는다', () => {
  const layout = structuredClone(DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(officeAquaria(grid,layout.props),[]);
  assert.deepEqual(layout,DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(officePropSolid({...prop,kind:'cabinet'}),officePropSolid(prop));
  assert.equal(officeFurniture(prop.kind)?.name,'사무실 수족관');
  assert.ok(officeFurnitureBuilder(prop.kind));
  layout.props.push(prop);
  const saved = parseOfficeLayout(layout);
  assert.ok(saved);
  assert.deepEqual(officeAquaria(grid,saved.props),[{id:prop.id,x:7,z:4.5,rot:0}]);
  assert.deepEqual(officeAquaria(grid,[]),[]);
  assert.equal(officeAquariumPixels().w,128);
  assert.equal(officeAquariumPixels(true).w,48);
});

test('수조등은 밤낮으로 켜지고, 불을 껐을 때 유리와 수면만 그림의 색을 남기며 재점등 후 원래 재질로 돌아온다', () => {
  for (const rot of OFFICE_TURNS) {
    const turned = {...prop, rot};
    const [glow] = officeLightGlows([turned]);
    assert.deepEqual({x:glow.x, z:glow.z}, officePropPoint(turned, 0, 0));
    assert.ok(officeGlowOn(glow, officeLightOutside(0, 'sun')));
    assert.ok(officeGlowOn(glow, officeLightOutside(720, 'rain')));
  }
  const root = new Group();
  const swap = new OfficeLitSwap(createOfficeLightLook());
  const kit = new OfficeFurnitureKit({
    own: value => value, release: () => {}, spriteGeometry: new PlaneGeometry(), shadowGeometry: new PlaneGeometry(),
    shadowMaterial: new MeshBasicMaterial(), fine:createOfficeFineView(),
  });
  const tank = buildOfficeProp(kit, prop, root)!;
  const faces = () => tank.children.flatMap(child => (child as Mesh).material);
  const basic = faces();
  swap.sync(root);
  const glowing = faces().filter((m): m is MeshLambertMaterial => m instanceof MeshLambertMaterial && !!m.emissiveMap);
  assert.equal(glowing.length,5, '앞뒤 · 좌우 · 수면');
  for (const m of glowing) {
    assert.equal(m.emissiveMap, m.map);
    assert.ok(m.emissive.r > 0 && m.emissive.r < 1);
  }
  swap.restore(root);
  assert.ok(faces().every((face, i) => face === basic[i]));
  swap.dispose();
});

test('가구 회전과 보는 방향이 달라도 유리 밖 얼굴과 걸음의 앞뒤가 맞는다', () => {
  for (const rot of OFFICE_TURNS) for (const camera of OFFICE_TURNS) {
    const placed = {...prop,rot}, [tank] = officeAquaria(grid,[placed]);
    const pos = (x:number,z:number) => officePropPoint(placed,x,z)!;
    const front = pos(0,1.25), dir = officeTurnFacingBack(rot,'U');
    const frame = officeTurnFacing(camera,dir)+'1';
    const person = {...front,art,frame,lift:.12};
    const visitor = officeThroughGlass(grid,tank,person,camera)!;
    assert.ok(officeFacesAquarium(tank,{...front,dir}));
    assert.equal(officeAquariumNear([tank],grid,front),tank);
    assert.equal(visitor.u,.5);
    assert.equal(visitor.distance,1.25);
    assert.equal(visitor.art,art);
    assert.equal(visitor.frame,'D1');
    assert.equal(visitor.lift,.12);
    assert.ok(officeThroughGlass(grid,tank,{...person,...pos(-.5,1.25)},camera)!.u > .5);
    assert.equal(officeThroughGlass(grid,tank,{...person,...pos(0,-1.25)},camera)!.frame,'U1');
    assert.equal(officeThroughGlass(grid,tank,{...person,...pos(1.4,.02)},camera)!.u,
      officeThroughGlass(grid,tank,{...person,...pos(1.4,-.02)},camera)!.u);
    assert.equal(officeThroughGlass(grid,tank,{...person,...pos(4,1)},camera),null);
    assert.equal(officeThroughGlass(grid,tank,{...person,...pos(0,4)},camera),null);
  }
});

test('서로 다른 방과 오목한 방은 가까워도 벽 너머로 비치지 않는다', () => {
  const room = DEFAULT_OFFICE_LAYOUT.rooms[0];
  const split = buildOfficeGrid({...DEFAULT_OFFICE_LAYOUT, wallItems:[], rooms:[
    {...room,rects:[{x:5,z:3,w:5,d:2}]}, {...room,id:'next',rects:[{x:5,z:5,w:5,d:2}]},
  ]});
  const [tank] = officeAquaria(split,[prop]), passer = {x:7,z:5.45,lift:0,frame:'U0',art};
  assert.equal(officeAquariumNear([tank], split, passer),undefined);
  assert.equal(officeThroughGlass(split,tank,passer,0),null);
  const nook = buildOfficeGrid({...DEFAULT_OFFICE_LAYOUT, wallItems:[], rooms:[{...room,rects:[
    {x:5,z:3,w:5,d:2}, {x:5,z:5,w:1,d:1}, {x:5,z:6,w:5,d:2},
  ]}]});
  assert.equal(officeThroughGlass(nook,tank,{...passer,z:6.5},0),null);
});

test('앞의 수조를 누르거나 수조를 마주보고 F로 연다. 다른 공간과 열려 있는 창은 제외한다', () => {
  const [tank] = officeAquaria(grid,[prop]), back = {...tank,id:'other',z:2.5};
  const point = { x:7, z:4.5, ray:{ox:7,oy:1.3,oz:9,dx:0,dy:0,dz:-1} };
  assert.equal(officeAquariumAimed([back,tank],point,()=>true),tank);
  assert.equal(officeAquariumAimed([back,tank],point,t=>t!==tank),back);
  assert.equal(officeAquariumAimed([tank],point,()=>false),undefined);
  const state:OfficeFState = {open:null,holding:null,seated:false,seatIsMine:false,facing:'U',board:null,
    vent:{id:'window',side:'N'},person:null,nearMySeat:false,aquarium:{id:tank.id,ahead:true}};
  const action = officeFAction(state);
  assert.deepEqual(action,{type:'aquarium',id:tank.id});
  assert.ok(officeFOpensWindow(action));
  assert.match(officeFPrompt(action),/수족관/);
  assert.equal(officeFAction({...state,aquarium:{id:tank.id,ahead:false}})?.type,'vent');
  assert.equal(officeFAction({...state,open:'habitat'}),null);
  assert.equal(officeFAction({...state,holding:'carry'})?.type,'throw');
});

test('가구가 없어도 메뉴로 수조를 열고 닫는다. 수납장은 클릭과 F를 받지 않는다', async t => {
  const opened: Array<string | undefined> = [];
  const run = await runOfficeStage({myId:'self', terracePreview:true, onOpenAquarium:id=>opened.push(id)});
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  const position = dev.toClient(15,.8,1.26)!;
  run.press({...position,button:0,buttons:1});
  run.release({...position,button:0});
  dev.place(15,1.9,'U');
  run.frames(6);
  assert.doesNotMatch(dev.stats().prompt,/수족관/);
  assert.deepEqual(opened,[]);
  assert.equal(stage.openAquarium(),true);
  assert.deepEqual(opened,[undefined]);
  stage.setOpen('habitat');
  assert.equal(stage.openAquarium(),false);
  assert.deepEqual(stage.aquariumVisitors(),[]);
  stage.setOpen(null);
  assert.equal(stage.openAquarium(),true);
});

test('메뉴는 가까운 가구를 선택하고 선택한 수조 밖의 방문자만 보인다', async t => {
  const opened: Array<string | undefined> = [];
  const run = await runOfficeStage({myId:'self', terracePreview:true, onOpenAquarium:id=>opened.push(id)},
    {...furnished, props:[...furnished.props, prop]});
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  dev.place(7,5.7,'U');
  run.frames(6);
  assert.equal(stage.openAquarium(),true);
  assert.deepEqual(opened,[prop.id]);
  assert.deepEqual(stage.aquariumVisitors('p-2'),[]);
  assert.deepEqual(stage.aquariumVisitors('removed'),[]);
  assert.deepEqual(stage.aquariumVisitors(prop.id).map(p => p.userId), ['self']);
});

test('수조 안에서는 무대의 키와 렌더링만 쉬고 동료의 실제 이동 소식은 계속 들어온다', async (t) => {
  const opened:Array<string | undefined> = [];
  const run = await runOfficeStage({
    myId:'self', terracePreview:true, onOpenAquarium:id=>opened.push(id),
    members:[{id:'peer',name:'동료',avatar:art,desk:null}],
  }, furnished);
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  const position = dev.toClient(15,.8,1.26)!;
  run.press({...position,button:0,buttons:1});
  run.release({...position,button:0});
  assert.deepEqual(opened,['p-2']);
  stage.setOpen('habitat');
  const {draws,me} = dev.stats();
  run.key('keydown',{code:'KeyD'});
  run.key('keydown',{code:'KeyF'});
  run.key('keyup',{code:'KeyF'});
  run.press({...position,button:0,buttons:1});
  run.release({...position,button:0});
  assert.deepEqual(opened,['p-2']);
  stage.applyLive({t:'here',people:[{s:'peer0001',u:'peer',at:{v:1,x:15,z:1.9,k:'s',d:'U'}}]});
  run.frames(18);
  const people = stage.aquariumVisitors('p-2');
  assert.equal(people.length,1);
  assert.equal(people[0].art,art);
  assert.equal(people[0].userId,'peer');
  assert.equal(people[0].frame,'D0');
  assert.equal(people[0].stayVisible,true);
  stage.applyLive({t:'move',s:'peer0001',move:{v:1,x:15,z:1.9,k:'c',p:'p-12',d:'U'}});
  run.frames(10);
  assert.deepEqual(stage.aquariumVisitors('p-2'),[], '앉은 사람 제외');
  stage.applyLive({t:'move',s:'peer0001',move:{v:1,x:15,z:1.9,k:'s',d:'U'}});
  run.frames(10);
  assert.equal(stage.aquariumVisitors('p-2').length,1);
  stage.applyLive({t:'move',s:'peer0001',move:{v:1,x:15,z:1.9,k:'p',t:[10,1.9]}});
  run.frames(14);
  const walking = stage.aquariumVisitors('p-2');
  assert.equal(walking.length,1);
  assert.ok(walking[0].u > people[0].u);
  assert.match(walking[0].frame,/^R/);
  run.frames(150);
  run.key('keyup',{code:'KeyD'});
  assert.deepEqual(stage.aquariumVisitors('p-2'),[]);
  assert.equal(dev.stats().draws,draws);
  assert.deepEqual(dev.stats().me,me);
  stage.setOpen(null);
  dev.place(15,1.9,'U');
  run.frames(6);
  assert.match(dev.stats().prompt,/수족관/);
  run.key('keydown',{code:'KeyF'});
  run.key('keyup',{code:'KeyF'});
  assert.deepEqual(opened,['p-2','p-2']);
  assert.equal(stage.aquariumVisitors('p-2')[0].frame,'D0');
  assert.equal(stage.aquariumVisitors('p-2')[0].userId,'self');
  assert.ok(dev.stats().draws > draws);
});

test('수조에는 같은 그림을 쓰는 두 계정이 따로 보이고 더미와 연습 상대는 그림 주인으로 인식하지 않는다',async t=>{
  const run = await runOfficeStage({
    myId:'local',onOpenAquarium:()=>{},members:['colleague','bot-1'].map(id=>({id,name:'같은 이름',avatar:art,desk:null})),
  }, furnished);
  const {stage,dev} = run;
  t.after(()=>stage.dispose());
  dev.place(15,1.9,'U');
  stage.setDummies([{id:'office-dummy-1',name:'더미',avatar:art,dummy:true}]);
  stage.applyLive({t:'here',people:['colleague','office-dummy-1','bot-1'].map((u,i)=>({
    s:'session'+i,u,at:{v:1,x:14.5+i*.5,z:1.8,k:'s',d:'U'},
  }))});
  run.frames(18);
  const visitors = stage.aquariumVisitors('p-2');
  assert.equal(visitors.length,4);
  assert.deepEqual(visitors.map(p=>p.userId).filter(Boolean).sort(),['colleague','local']);
  assert.equal(visitors.filter(p=>!p.userId).length,2);
  stage.applyLive({t:'here',people:[]});
  run.frames(6);
  assert.deepEqual(stage.aquariumVisitors('p-2').map(p=>p.userId),['local']);
});

test('멈춰서 보는 동료는 옅게 남고 유리 앞을 벗어나면 사라진다', () => {
  const [tank] = officeAquaria(grid,[prop]);
  const peer = officeThroughGlass(grid,tank,{x:7,z:5.5,art,frame:'U0',lift:0},0)!;
  peer.stayVisible=true;
  let near=true;
  const sample = passingVisitors(()=>near ? [peer] : []);
  assert.equal(sample(0)[0].visibility,1);
  assert.ok(sample(9)[0].visibility! > .5 && sample(9)[0].visibility! < .8);
  peer.u+=.055;
  assert.equal(sample(10)[0].visibility,1);
  near=false;
  assert.deepEqual(sample(11),[]);
});

test('같은 도트 그림을 공유해도 걷는 동료가 내 정지 반사를 다시 보이게 하지 않는다', () => {
  const me = { userId: 'self', art, frame: 'D0' as const, u: .5, distance: 1.2, lift: 0 };
  const peer = { ...me, userId: 'peer', stayVisible: true };
  const sample = passingVisitors(() => [peer, me]);
  assert.equal(sample(0).length, 2);
  peer.u = .3;
  assert.deepEqual(sample(5).map(p => p.userId), ['peer']);
  assert.ok(sample(10)[0].visibility! < .8);
  peer.u = .4;
  assert.equal(sample(11)[0].visibility, 1);
});

test('내 캐릭터의 반사는 멈춘 뒤 5초면 사라지고 다시 움직이면 보인다. 퇴장하면 바로 잊는다', () => {
  const [tank] = officeAquaria(grid,[prop]);
  const me = officeThroughGlass(grid,tank,{x:7,z:5.5,art,frame:'U0',lift:0},0)!;
  const guest = {...me, art:structuredClone(art)};
  let roster = [me,guest];
  const sample = passingVisitors(()=>roster);
  assert.deepEqual(sample(10).map(v=>v.visibility),[1,1]);
  guest.u += .15;
  const [fading,walking] = sample(14.3);
  assert.ok(Math.abs(fading.visibility!-.5) < .001);
  assert.equal(walking.visibility,1);
  assert.equal(sample(15).length,1);
  assert.deepEqual(sample(20),[]);
  guest.frame = 'L0';
  assert.equal(sample(21)[0].art,guest.art);
  me.distance += .3;
  assert.equal(sample(22).length,2);
  assert.deepEqual(sample(30),[]);
  roster = [];
  assert.deepEqual(sample(31),[]);
  roster = [guest];
  assert.equal(sample(31.1)[0].visibility,1);
});
