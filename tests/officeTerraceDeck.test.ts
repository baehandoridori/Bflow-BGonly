import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {buildOfficeGrid} from '../src/features/office/domain/officeGrid.ts';
import {officeSpaces} from '../src/features/office/domain/officeSpaces.ts';
import {buildTerraceDeck,DECK_SCALE,type TerraceDeck} from '../src/features/office/render/terraceDeck.ts';

const terrace = {id:'t',name:'발코니',kind:'terrace' as const,floor:'#887766',wall:'#887766'};
const deckFloor = {x:-13,z:11,w:34,d:3};
const added = {x:8,z:14,w:6,d:2};
function sample(deck:TerraceDeck,x:number,z:number){
  const col=Math.floor((x-deck.x0)*DECK_SCALE+1);
  const row=Math.floor((z-deck.z0)*DECK_SCALE+1);
  const i=(row*deck.width+col)*4;
  return Array.from(deck.data.subarray(i,i+4));
}
function extended(){
  const grid=buildOfficeGrid({rooms:[{...terrace,rects:[deckFloor,added]}],wallItems:[]});
  return buildTerraceDeck(grid,officeSpaces(grid),1)!;
}

test('테라스 앞쪽으로 6×2칸 더 놓아도 새 난간까지 조명과 눈이 이어진다',()=>{
  const deck=extended();
  assert.deepEqual([deck.x0,deck.z0,deck.w,deck.d],[-13,11,34,5]);
  assert.deepEqual(sample(deck,9,13.95),[0,0,34,5]);
  assert.deepEqual(sample(deck,9,14.05),[21,0,27,5]);
  assert.deepEqual(sample(deck,9,16.1),[21,0,27,5],'난간 두께까지 포함');
  assert.deepEqual(sample(deck,5,13.95),[0,0,34,3]);
  assert.deepEqual(sample(deck,5,15),[0,0,0,0],'테라스가 없는 곳은 거리 그대로');
});

test('옆에 붙인 두 번째 방과 오목한 모서리, 떨어진 테라스와 실내를 구분한다',()=>{
  const grid=buildOfficeGrid({rooms:[
    {...terrace,id:'a',rects:[{x:-16,z:-12,w:3,d:4}]},
    {...terrace,id:'b',rects:[{x:-13,z:-12,w:7,d:1},{x:-7,z:-11,w:1,d:3}]},
    {...terrace,id:'c',rects:[{x:-9,z:-10,w:1,d:1}]},
    {...terrace,id:'inside',kind:undefined,rects:[{x:-13,z:-11,w:1,d:2}]},
  ],wallItems:[]});
  const spaces=officeSpaces(grid);
  assert.equal(spaces.count,3);
  const deck=buildTerraceDeck(grid,spaces,spaces.ofRoom[0])!;
  assert.deepEqual(sample(deck,-15.5,-11.5),[0,0,10,4]);
  assert.deepEqual(sample(deck,-12.5,-11.5),[0,0,10,1]);
  assert.deepEqual(sample(deck,-6.5,-9.5),[9,0,10,4]);
  assert.deepEqual(sample(deck,-12.5,-10.5),[0,0,0,0]);
  assert.deepEqual(sample(deck,-8.5,-9.5),[0,0,0,0]);
  assert.equal(buildTerraceDeck(grid,spaces,0),null);
  assert.equal(buildTerraceDeck(grid,spaces,null),null);
});

const bundle=await build({
  stdin:{contents:`export {TerraceStreet} from './TerraceStreet.ts';export {BaePlay} from './BaePlay.ts';`,resolveDir:process.cwd()+'/src/features/office/render'},
  format:'esm',platform:'node',bundle:true,write:false,
});
const {TerraceStreet,BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

test('보도와 행인이 새 난간 바깥에 있고 돌출부에 발자국이 찍히며 장외 착지점도 따라간다',t=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{if(saved)Object.defineProperty(globalThis,'document',saved);else Reflect.deleteProperty(globalThis,'document')});
  const stamps:number[][]=[];
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){
    return {setAttribute(){},remove(){},getContext(){return {
      canvas:this,createImageData:()=>({}),clearRect(){},save(){},restore(){},fillRect(){},rotate(){},scale(){},
      translate(x:number,z:number){stamps.push([x,z])},
    }}};
  }}});
  const deck=extended();
  const street=new TerraceStreet();
  street.setDeck(deck);
  for(const child of street.group.children)if(child.isSprite)assert.ok(child.position.z<11||child.position.z>16);
  const step=(t:number,z:number)=>street.steps.update(t,true,{x:9,z,moving:true,gasAt:-100});
  step(1,14.25);step(1.2,14.95);
  assert.ok(stamps.length>=2);
  assert.ok(stamps.every(([x,z])=>Math.abs(x-22*32)<6&&z>3*32&&z<5*32));
  street.dispose();
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const lab=new BaePlay({append(){},dispatchEvent(){}},'me',()=>{},()=>{},()=>{},()=>true);
  const w={x:9,z:15.6,moving:false};
  assert.ok(lab.launch('me',w.x,w.z,0,1,1,16));
  now+=1200;
  lab.frame(w,[{...w,u:'me'}],false,false);
  assert.equal(lab.track().rail,16);
  assert.ok(lab.flight.z>16);
  assert.ok(lab.pose('me',null).streetFall);
  lab.dispose();
});
