import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

test('다른 공간에서 겹쳐 보이는 사이렌과 운동 기구는 클릭, 편집, F키에서 제외된다', async () => {
  const out=await build({entryPoints:['src/features/office/render/BaePlay.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'));
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  try {
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({setAttribute(){},remove(){}})}});
    const sent: unknown[]=[];
    let indoor=true;
    const lab=new BaePlay({append(){}},'me',()=>{},()=>{},(d:unknown)=>sent.push(d),(_x:number,z:number)=>indoor?z<11:z>=11);
    lab.setProps([{kind:'siren',x:1,z:10,id:'a',rot:0},{kind:'treadmill',x:5,z:9,id:'b',rot:0}]);
    const p={x:1.5,z:10.5,ray:{ox:1.5,oz:10.5,oy:4,dx:0,dz:0,dy:-1}};
    const t={x:5.5,z:10};
    const alarm=lab.hit(p,false);
    assert.equal(alarm?.kind,'siren');
    assert.equal(lab.hit(t,false)?.kind,'treadmill');
    indoor=false;
    assert.equal(lab.hit(p,false),undefined);
    assert.equal(lab.hit(p,true),undefined);
    assert.equal(lab.nearest({x:1.5,z:11.1}),undefined);
    assert.equal(lab.hit(t,false),undefined);
    assert.equal(lab.interact({x:5.5,z:11.1}),false);
    lab.visit(alarm,()=>true);
    assert.deepEqual(sent,[]);
    indoor=true;
    lab.visit(alarm,()=>true);
    assert.equal(sent.length,1);
    lab.dispose();
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
