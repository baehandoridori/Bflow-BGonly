import assert from 'node:assert/strict';
import test from 'node:test';
import { paintBackdrop } from '../src/features/habitat/aquarium/backdrops.ts';
import { paintRuins } from '../src/features/habitat/aquarium/reef.ts';
import { readTankTheme, saveTankTheme, tankThemes } from '../src/features/habitat/aquarium/themes.ts';
import type { Brush } from '../src/features/habitat/aquarium/bed.ts';

test('수조 배경은 내 기기에서 계정별로 기억하며 저장소가 닫히면 기본 배경을 사용한다', t => {
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{
    if (descriptor) Object.defineProperty(globalThis,'localStorage',descriptor);
    else Reflect.deleteProperty(globalThis,'localStorage');
  });
  const values=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>values.get(key) ?? null,
    setItem:(key:string,value:string)=>values.set(key,value),
  }});
  assert.equal(readTankTheme('a'),'lagoon');
  for (const {id} of tankThemes) {
    assert.equal(saveTankTheme('a',id),true);
    assert.equal(readTankTheme('a'),id);
    assert.equal(readTankTheme('b'),'lagoon');
  }
  assert.deepEqual([...values.keys()],['bflow.habitat.theme.v1.a']);
  values.set('bflow.habitat.theme.v1.a','unknown');
  assert.equal(readTankTheme('a'),'lagoon');
  Object.defineProperty(globalThis,'localStorage',{get(){throw new Error('offline');}});
  assert.equal(saveTankTheme('a','forest'),false);
  assert.equal(readTankTheme('a'),'lagoon');
});

// Record the native pixel strokes without requiring a DOM or WebGL.
function strokes(width:number,height:number,draw:(c:Brush)=>void) {
  const ops:string[]=[];
  const brush={
    canvas:{width,height}, globalAlpha:1, fillStyle:'',
    fillRect(x:number,y:number,w:number,h:number) {
      assert.ok([x,y,w,h].every(Number.isInteger));
      assert.match(this.fillStyle,/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
      ops.push([this.fillStyle,this.globalAlpha,x,y,w,h].join(','));
    },
  };
  draw(brush as unknown as Brush);
  assert.ok(ops.length>height);
  assert.equal(brush.globalAlpha,1);
  return ops.join('|');
}

test('가로와 세로 수조 모두 네 가지 고유한 풍경을 다시 그릴 수 있고 유적은 기존 그림을 그대로 쓴다',()=>{
  for (const [w,h] of [[320,154],[217,476]]) {
    const render=(draw:(c:Brush)=>void)=>strokes(w,h,draw);
    const seen=new Set<string>();
    for(const {id} of tankThemes) {
      const image=render(c=>paintBackdrop(c,id));
      assert.ok(!seen.has(image));
      seen.add(image);
      assert.ok(image===render(c=>paintBackdrop(c,id)));
      if(id==='ruins') assert.ok(image===render(paintRuins));
    }
    assert.equal(seen.size,4);
  }
});
