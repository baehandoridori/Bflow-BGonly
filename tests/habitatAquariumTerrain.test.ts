import assert from 'node:assert/strict';
import test from 'node:test';
import aquarium, { isLandscaping, species, terrain, type Tank } from '../src/features/habitat/aquarium/model.ts';
import { fishFrame } from '../src/features/habitat/aquarium/fish.ts';
import { fresh, restore } from '../src/features/habitat/world.ts';
import { encodeHabitat } from '../src/shared/habitat.ts';
import { anchor, cellContents, cellOf, center, COLUMNS, edgePlants, edges, floorHit, floorX, floorY, hasKelp, kelpHit,
  kelpColumns, ROWS } from '../src/features/habitat/aquarium/floor.ts';
import { TankCamera } from '../src/features/habitat/aquarium/camera.ts';

test('산호 만의 새 지형은 같은 자리에 바꿔 놓고 치울 수 있다', () => {
  const t = aquarium.create(123, 'lagoon');
  const ids = aquarium.tools(t).map(t => t.id);
  const count = t.decor.length;
  for (const tool of terrain) {
    assert.ok(ids.includes(tool));
    assert.ok(isLandscaping(tool));
    aquarium.act(t, { tool, x:.47, y:.66 });
    assert.equal(t.decor.length, count + 1);
    assert.equal(t.decor.at(-1)?.kind, tool);
    assert.ok(aquarium.valid(t));
  }
  aquarium.act(t, { tool:'erase', x:.46 });
  assert.equal(t.decor.length, count);
  assert.equal(isLandscaping('feed'), false);
  assert.equal(isLandscaping('inspect'), false);
});

test('수면에서 바닥까지 세 높이의 암초를 옮겨 쌓고 이전 수초·등불도 함께 복구한다', () => {
  const world = fresh(aquarium,'aquarium',881);
  const t = world.state;
  const legacy:Tank = { ...t, decor:[{kind:'plant',x:.25},{kind:'lamp',x:.37}] };
  assert.ok(aquarium.valid(legacy));
  for (const [y,level] of [[.82,1],[.68,2],[.29,3]]) {
    aquarium.act(t,{tool:'terrace',x:.493,y});
    assert.deepEqual(t.decor.find(a=>a.kind==='terrace'),{kind:'terrace',x:.493,level});
    assert.ok(aquarium.valid(t));
  }
  const encoded = encodeHabitat('aquarium',world)!;
  assert.deepEqual(restore(aquarium,'aquarium',JSON.parse(encoded)), world);
  for(const level of [0,4,1.5,'1',null]) {
    assert.equal(aquarium.valid({...t,decor:[{kind:'terrace',x:.5,level}]}),false);
  }
  assert.equal(aquarium.valid({...t,decor:[{kind:'arch',x:.5,level:2}]}),false);
});

test('장식 한도를 넘기면 새 자리는 거절하고 가장 가까운 장식만 교체한다',()=>{
  const t=aquarium.create(59,'lagoon');
  t.decor=[];
  for(let i=0;i<12;i++)aquarium.act(t,{tool:'vent',x:.1+i*.06});
  assert.equal(t.decor.length,12);
  assert.match(aquarium.act(t,{tool:'arch',x:.93}),/치운 뒤/);
  aquarium.act(t,{tool:'coral',x:.134});
  assert.equal(t.decor[0].kind,'vent');
  assert.equal(t.decor[1].kind,'coral');
  aquarium.act(t,{tool:'erase',x:.12});
  assert.equal(t.decor.length,11);
  assert.ok(!t.decor.some(o=>o.kind==='coral'));
});

test('앞 20종 번호를 보존하며 어린 개체 여덟 종 모두 별개의 그림과 유효한 성장 경로를 갖는다', () => {
  assert.deepEqual(species.slice(0,20),[
    '네온테트라','구피','엔젤피시','디스커스','코리도라스','상어','돌고래','흰동가리','블루탱','나비고기',
    '복어','비단잉어','베타','금붕어','쏠배감펭','가오리','고래상어','범고래','해마','아귀',
  ]);
  const t=aquarium.create(784,'reef');
  const shapes=new Set<string>();
  for (let value=20;value<28;value++) {
    aquarium.act(t,{tool:'adopt',value});
    const fish=t.fish.at(-1)!;
    assert.equal(fish.kind,value);
    shapes.add(fishFrame(value,false,true,0,false).data.join(','));
  }
  assert.equal(shapes.size,8);
  for(let i=0;i<1200;i++)aquarium.tick(t);
  assert.ok(aquarium.valid(t));
  assert.ok(t.fish.filter(f=>f.kind>=20).every(f=>f.age===1200));
});

test('바닥 48칸의 네 모서리 안쪽과 줌 화면에서 장식을 놓을 칸이 일치한다',()=>{
  const camera=new TankCamera();
  camera.move(2,.5,1);
  for(let i=0;i<10;i++)camera.update(.1);
  for(const row of ROWS)for(let col=0;col<COLUMNS;col++){
    const cell={row,col};
    for(const dx of [.01,.5,.99])for(const dy of [.01,.5,.99]){
      const y=edges[row]+dy*(edges[row+1]-edges[row]);
      const x=floorX((col+dx)/COLUMNS,y);
      const p=camera.world(.5+(x-camera.x)*camera.zoom,.5+(y-camera.y)*camera.zoom);
      assert.deepEqual(floorHit(p.x,p.y),cell);
    }
    assert.deepEqual(floorHit(center(cell),.4,row),cell);
    assert.deepEqual(cellOf({kind:'kelp',row,x:center(cell)}),cell);
  }
  assert.equal(floorHit(.5,.4),undefined);
  assert.equal(floorHit(.01,.78),undefined);
  assert.equal(floorHit(.5,1.1,2),undefined);
  assert.deepEqual(floorHit(.5,edges[1]),{row:1,col:8});
});

test('같은 열의 뒤·중간·앞은 따로 바꾸고 정확히 한 칸씩 지운다',()=>{
  const w=fresh(aquarium,'aquarium',629);
  const t=w.state;
  t.decor=[];
  for(const row of ROWS){
    const cell={col:7,row};
    aquarium.act(t,{tool:['kelp','lantern','vent'][row],cell});
    const o=t.decor[row];
    assert.deepEqual(cellOf(o),cell);
    const p=anchor(o,420,208);
    assert.equal(p.x,Math.round(420*center(cell)));
    assert.equal(p.y,Math.round(208*floorY(row)));
    assert.deepEqual(floorHit(p.x/420,p.y/208),cell);
  }
  const cell={col:7,row:1} as const;
  const previous=cellContents(t,cell);
  aquarium.act(t,{tool:'terrace',cell,value:3});
  assert.deepEqual(t.decor.map(o=>o.kind),['kelp','terrace','vent']);
  assert.equal(t.decor[1].level,3);
  assert.match(aquarium.act(t,{tool:'erase',cell,expected:previous}),/다른 사람/);
  assert.equal(t.decor.length,3);
  aquarium.act(t,{tool:'erase',cell});
  aquarium.act(t,{tool:'erase',cell});
  assert.deepEqual(t.decor.map(o=>o.kind),['kelp','vent']);
  const text=encodeHabitat('aquarium',w)!;
  assert.deepEqual(restore(aquarium,'aquarium',JSON.parse(text)),w);
  for(const row of [-1,.5,3,'1',null])assert.ok(!aquarium.valid({...t,decor:[{kind:'kelp',x:.6,row}]}));
});

test('처음부터 있던 해초 여섯 무리는 한 칸씩 또는 한꺼번에 치우고 빈자리만 복원한다',()=>{
  const t=aquarium.create(23,'lagoon');
  const count=t.decor.length;
  assert.ok(isLandscaping('kelp'));
  for(const [i,col] of kelpColumns.entries()){
    assert.ok(hasKelp(t,i));
    const p=edgePlants[i];
    assert.deepEqual(kelpHit(t,p.x,p.y-p.size*.5,440,208),{row:0,col});
    aquarium.act(t,{tool:'erase',cell:{row:0,col}});
    assert.ok(!hasKelp(t,i));
  }
  assert.equal(t.clearedKelp,63);
  assert.equal(t.decor.length,count);
  const cell={row:0,col:0} as const;
  aquarium.act(t,{tool:'kelp',cell});
  aquarium.act(t,{tool:'edgeKelp',value:1});
  assert.equal(t.clearedKelp,1);
  assert.equal(t.decor.at(-1)?.kind,'kelp');
  aquarium.act(t,{tool:'edgeKelp',value:0});
  assert.equal(t.clearedKelp,63);
  assert.equal(t.decor.length,count+1);
  aquarium.act(t,{tool:'erase',cell});
  assert.equal(t.decor.length,count);
  assert.ok(aquarium.valid(t));
  for(const clearedKelp of [-1,1.5,64,'4',null])assert.ok(!aquarium.valid({...t,clearedKelp}));
});

test('옛 저장본의 좌표와 단수는 유지하고 가득 찬 수조의 기본 해초도 빈칸을 만들기 전까지 보호한다',()=>{
  const t=aquarium.create(5,'lagoon');
  t.decor=[{kind:'terrace',x:.39,level:3}];
  const old=structuredClone(t.decor[0]);
  const {col}=cellOf(old);
  aquarium.act(t,{tool:'plant',cell:{row:2,col}});
  assert.deepEqual(t.decor[0],old);
  aquarium.act(t,{tool:'erase',cell:{row:1,col}});
  assert.deepEqual(t.decor.map(o=>o.kind),['plant']);
  for(let col=0;col<11;col++)aquarium.act(t,{tool:'lantern',cell:{row:1,col}});
  assert.equal(t.decor.length,12);
  assert.match(aquarium.act(t,{tool:'vent',cell:{row:0,col:0}}),/치운 뒤/);
  assert.ok(hasKelp(t,0));
  aquarium.act(t,{tool:'erase',cell:{row:0,col:0}});
  assert.ok(!hasKelp(t,0));
  assert.equal(t.decor.length,12);
});
