import assert from 'node:assert/strict';
import test from 'node:test';
import aquarium, { behavior, displayName, growthLabel, MAX_FISH, species, type Tank } from '../src/features/habitat/aquarium/model.ts';
import { fishFrame, fishHit, swimmerFrame } from '../src/features/habitat/aquarium/fish.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import { fresh, restore, SharedWorld, step, type Repository } from '../src/features/habitat/world.ts';
import { encodeHabitat, HABITAT_BYTES, readHabitatRecord } from '../src/shared/habitat.ts';
import { mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';

const { act, create, tick, valid } = aquarium;
function advance(t: Tank, ticks: number) {
  for (let i=0; i<ticks; i++) tick(t);
}
const mean = (xs: number[]) => xs.reduce((a,b) => a+b,0) / xs.length;

test('먹이는 뿌린 위치에 떨어지고 물고기가 먹으면 포만감과 움직임에 반영된다', () => {
  const t = create(24,'reef');
  const start = mean(t.fish.map(f=>f.full));
  act(t,{tool:'feed', x:.24, y:.95});
  assert.equal(t.food.length,6);
  assert.ok(t.food.every(p => Math.abs(p.x-.24) < .071 && p.y < .1));
  const initial = t.food[0].y;
  tick(t);
  assert.ok(t.food[0].y > initial);
  assert.match(behavior(t,t.fish[0]),/먹이/);
  advance(t,120);
  assert.equal(t.food.length,0);
  assert.ok(mean(t.fish.map(f=>f.full)) > start+8);
});

test('산소 부족과 탁한 물에서 수면에 모였다가 여과·산소·물갈이 후 정상 수심으로 돌아간다', () => {
  const t = create(15,'rescue');
  advance(t,35);
  assert.match(aquarium.status(t), /산소/);
  assert.ok(mean(t.fish.map(f=>f.y)) < .23);
  assert.ok(t.fish.every(f => behavior(t,f).includes('숨')));
  for(const tool of ['pump','filter','lamp'] as const) {
    act(t,{tool,value:1});
    act(t,{tool,value:1});
    assert.equal(t[tool],true);
  }
  act(t,{tool:'replace'});
  assert.ok(t.oxygen>35 && t.water>60);
  advance(t,370);
  assert.ok(t.oxygen>65 && t.water>69);
  assert.ok(mean(t.fish.map(f=>f.y)) > .32);
  assert.ok(t.fish.filter(f=>f.kind===4).every(f=>f.y>.62));
  act(t,{tool:'lamp'});
  assert.equal(t.lamp,false);
});

test('유리 두드리기는 근처 물고기의 경로를 바꾸고 물결은 잠시 후 사라진다', () => {
  const t = create(978,'reef'), other = structuredClone(t);
  act(t,{tool:'tap',x:.22,y:.37});
  advance(t,3); advance(other,3);
  assert.ok(t.fish[0].x > other.fish[0].x);
  assert.equal(t.waves[0].kind, 'ring');
  advance(t,20);
  assert.equal(t.waves.length,0);
});

test('과식 후 남은 먹이는 물을 오염시키고 청소하면 걷어낸다', () => {
  const t = create(489,'reef');
  t.fish.forEach(f => { f.full=100; });
  for (let i=0;i<10;i++) act(t,{tool:'feed'});
  assert.equal(t.food.length,30);
  const clean = structuredClone(t);
  act(clean,{tool:'clean'});
  assert.equal(clean.food.length,0);
  advance(t,271); advance(clean,271);
  assert.equal(t.food.length,0);
  assert.ok(t.water < clean.water - 35);
});

test('장식을 놓고 바꾸고 지울 수 있고 수초는 산소 감소를 늦춘다', () => {
  const t = create(710,'rescue'), other = structuredClone(t);
  act(t,{tool:'plant',x:.54});
  advance(t,100); advance(other,100);
  assert.ok(t.oxygen > other.oxygen);
  const count = t.decor.length;
  act(t,{tool:'lantern',x:.55});
  assert.equal(t.decor.length,count);
  assert.ok(t.decor.some(o=>o.kind==='lamp' && o.x===.55));
  act(t,{tool:'erase',x:.557});
  assert.equal(t.decor.length,count-1);
});

test('좋은 수질과 포만감에서 진주와 치어가 생기고, 입양과 번식은 밀도 제한을 지킨다', () => {
  const t = create(17,'nursery');
  advance(t,69);
  assert.equal(t.pearls,0);
  tick(t);
  assert.equal(t.pearls,1);
  assert.equal(t.fish.length,15);
  const baby = t.fish[14];
  assert.equal(baby.age,0);
  advance(t,1200);
  assert.equal(baby.age,1200);
  assert.ok(t.pearls>=2);
  for (let i=t.fish.length;i<24;i++) act(t,{tool:'adopt',x:.25,y:.4});
  t.fish.forEach(f => { f.full=100; });
  const pearls = t.pearls;
  advance(t,450);
  assert.ok(t.pearls > pearls);
  assert.equal(t.fish.length,24); // additional space reserved for the player
  for(let i=0;i<50;i++) act(t,{tool:'adopt',x:.21,y:.44});
  assert.equal(t.fish.length,40);
  assert.equal(aquarium.tools(t).find(a=>a.id==='adopt')?.disabled,true);
  assert.ok(valid(t));
  const sick = create(17,'nursery');
  sick.oxygen = 5;
  advance(sick,71);
  assert.equal(sick.pearls,0);
});

test('같은 씨앗과 입력은 저장 전후에도 같은 결과를 내고 손상된 상태는 거절한다', () => {
  const t = create(81723,'reef');
  const other = create(81723,'reef');
  for(const s of [t,other]) {
    advance(s,75);
    act(s,{tool:'feed',x:.63});
    act(s,{tool:'tap',x:.44,y:.77});
  }
  const snapshot = JSON.parse(JSON.stringify(other));
  assert.ok(valid(snapshot));
  advance(snapshot,6000);
  advance(t,6000);
  assert.deepEqual(snapshot,t);
  assert.ok(valid(t));
  assert.ok(JSON.stringify(t).length<192*1024);
  for (const corrupt of [
    null, {}, {...t,fish:[]}, {...t,fish:[null]}, {...t,oxygen:Infinity},
    {...t,food:[{x:4,y:4,born:0}]}, {...t,decor:[{x:.2,kind:'other'}]},
    {...t,fish:t.fish.map(f=>({...f,id:1}))}, {...t,water:-1},
    {...t,fish:t.fish.map(f=>({...f,kind:species.length}))},
  ]) assert.equal(valid(corrupt),false);
});

test('사무실 도트 그림과 같은 좌우 반전과 한 점 테두리로 어종별 꼬리 세 동작을 그린다', () => {
  for(let kind=0;kind<species.length;kind++) {
    for(const juvenile of [false,true]) {
      const frames = new Set<string>();
      for(let pose=0;pose<=2;pose++) {
        const px = fishFrame(kind,false,juvenile,pose,false);
        assert.ok(px.w <= (kind < 5 ? 23 : 38) && px.h<=19);
        assert.deepEqual(fishFrame(kind,false,juvenile,pose,true),mirrorOfficePixels(px));
        const colors = new Set<string>();
        for(let i=0; i<px.data.length;i+=4) {
          const [r,g,b,a] = px.data.subarray(i,i+4);
          assert.ok(a===0 || a===255);
          if(a) colors.add([r,g,b].join(','));
        }
        assert.ok(colors.has('29,27,38'));
        assert.ok(colors.size<=13);
        frames.add(px.data.join(','));
      }
      assert.equal(frames.size,3);
    }
  }
});

test('어종을 골라 입양하고 한글과 이모지 이름을 바꾸거나 기본 이름으로 복구한다', () => {
  const t = create(82,'reef');
  const forms = new Set<string>();
  assert.ok(species.length >= 20);
  for (let k=0;k<species.length;k++) {
    if (t.fish.length===MAX_FISH) act(t,{tool:'release',id:t.fish[0].id});
    act(t,{tool:'adopt',value:k,name:'  단비🐳  '});
    const f = t.fish.at(-1)!;
    assert.equal(f.kind,k);
    assert.equal(displayName(f),'단비🐳');
    act(t,{tool:'rename',id:f.id,name:'🐬'.repeat(12)});
    assert.equal(displayName(f),'🐬'.repeat(12));
    for (const name of ['🐬'.repeat(13),'이\n름','이\u0000름']) {
      act(t,{tool:'rename',id:f.id,name});
      assert.equal(displayName(f),'🐬'.repeat(12));
      assert.equal(valid({...t,fish:[{...f,name}]}),false);
    }
    act(t,{tool:'rename',id:f.id,name:'  '});
    assert.equal(displayName(f),species[k]+' '+f.id);
    const grown = fishFrame(k,false,false,0,false);
    forms.add(grown.data.join(','));
    assert.ok(grown.w > fishFrame(k,false,true,0,false).w);
  }
  assert.equal(forms.size,species.length);
  const old = structuredClone(t);
  for (const value of [-1,.1,NaN,species.length]) act(t,{tool:'adopt',value});
  assert.deepEqual(t,old);
  advance(t,1500);
  assert.ok(valid(t));
});

test('아기 돌고래는 40초와 120초에 성장하고 상어와 함께 넓은 수역을 오간다', () => {
  const t = create(91,'lagoon');
  const dolphin = t.fish.find(f => species[f.kind] === '돌고래')!;
  const shark = t.fish.find(f => species[f.kind] === '상어')!;
  const width = () => swimmerFrame(dolphin,t.ticks / 10).w;
  const baby = width();
  const start = shark.x;
  assert.equal(growthLabel(dolphin),'아기');
  act(t,{tool:'rename',id:dolphin.id,name:'물결'});
  advance(t,80);
  assert.ok(Math.abs(shark.x-start) > .22);
  advance(t,319);
  assert.equal(width(),baby);
  tick(t);
  const young = width();
  assert.ok(young > baby);
  assert.equal(growthLabel(dolphin),'어린');
  assert.match(aquarium.status(t),/물결.*자랐어요/);
  const saved = JSON.parse(JSON.stringify(t));
  assert.ok(valid(saved));
  advance(t,800);
  advance(saved,800);
  assert.deepEqual(saved,t);
  assert.equal(growthLabel(dolphin),'');
  assert.ok(width() > young);
  assert.match(aquarium.status(t),/물결.*어른 돌고래/);
});

test('그린 물고기의 색과 몸짓을 저장하고 떠난 물고기의 번호를 재사용하지 않는다', () => {
  const t = create(102,'lagoon');
  const original = structuredClone(t);
  const art = structuredClone(samples[0].art);
  act(t,{tool:'paint'});
  act(t,{tool:'paint',art:{...art,parts:'x'}});
  assert.deepEqual(t,original);
  act(t,{tool:'paint',art,name:'나만의 물고기'});
  const mine = t.fish.at(-1)!;
  assert.equal(displayName(mine),'나만의 물고기');
  assert.equal(growthLabel(mine),'');
  assert.deepEqual(mine.art,art);
  assert.notEqual(mine.art,art);
  assert.notDeepEqual(swimmerFrame(mine,0),swimmerFrame(mine,.15));
  assert.equal(valid({...t,fish:[{...mine,art:{...art,pixels:'!'}}]}),false);
  const oldId = t.fish[0].id;
  act(t,{tool:'release',id:oldId});
  for (let i=t.fish.length;i<MAX_FISH;i++) act(t,{tool:'paint',art,name:'🐟'.repeat(12)});
  const full = structuredClone(t);
  act(t,{tool:'paint',art});
  act(t,{tool:'rename',id:oldId,name:'이미 떠난 친구'});
  act(t,{tool:'release',id:oldId});
  assert.deepEqual(t,full);
  assert.ok(valid(t));
  assert.ok(Buffer.byteLength(JSON.stringify(t)) < 192*1024);
  advance(t,100);
  assert.ok(valid(t));
  assert.deepEqual(mine.art,art);
  for (const f of [...t.fish]) act(t,{tool:'release',id:f.id});
  assert.equal(t.fish.length,1);
  assert.ok(valid(t));
});

test('그린 사람은 물고기의 이름과 별개로 저장하며 입양과 이전 그림에는 기록을 임의로 넣지 않는다', () => {
  const t = create(1,'lagoon');
  const {art}=samples[0];
  act(t,{tool:'adopt',value:1,artist:'팀원',artistId:'user-1'});
  assert.ok(t.fish.every(f=>!('artist' in f) && !('artistId' in f)));
  const adopted=t.fish.at(-1)!;
  assert.equal(valid({...t,fish:[{...adopted,artist:'팀원'}]}),false);
  assert.equal(valid({...t,fish:[{...adopted,artistId:'user-1'}]}),false);
  act(t,{tool:'paint',art});
  const legacy=t.fish.at(-1)!;
  assert.equal(displayName(legacy),'그림 물고기 '+legacy.id);
  assert.ok(valid(t));
  act(t,{tool:'rename',id:legacy.id,name:'옛 친구',artist:'이름 짓는 사람',artistId:'user-2'});
  assert.equal(legacy.artist,undefined);
  assert.equal(legacy.artistId,undefined);
  act(t,{tool:'paint',art,artist:'한솔 🐳'});
  const named=t.fish.at(-1)!;
  assert.equal(named.artistId,undefined);
  act(t,{tool:'paint',art,artist:'  한솔\u0000\u202e \n🐳  ',artistId:'user-1'});
  const drawn=t.fish.at(-1)!;
  assert.equal(drawn.artist,'한솔 🐳');
  act(t,{tool:'rename',id:drawn.id,name:'아롱',artist:'나중에 고친 사람',artistId:'user-2'});
  advance(t,1200);
  assert.equal(displayName(drawn),'아롱');
  assert.equal(drawn.artist,'한솔 🐳');
  assert.equal(drawn.artistId,'user-1');
  assert.equal(named.artistId,undefined);
  assert.ok(valid(t));
  for (const artist of [null,123,'','   ',' a','a\n','\ud800','이'.repeat(101)]) {
    assert.equal(valid({...t,fish:[{...drawn,artist}]}),false);
  }
  for (const artistId of [null,123,'','   ',' x','a\nb','\ud800','a'.repeat(201)]) {
    assert.equal(valid({...t,fish:[{...drawn,artistId}]}),false);
  }
  const before=t.serial;
  act(t,{tool:'paint',art,artistId:'a'.repeat(201)});
  assert.equal(t.serial,before);
  act(t,{tool:'paint',art,artist:'  \u2029  '});
  assert.equal(t.fish.at(-1)?.artist,undefined);
  act(t,{tool:'paint',art,artist:'🐟'.repeat(101)});
  assert.equal(t.fish.at(-1)?.artist,'🐟'.repeat(100));
  assert.ok(valid(t));
});

test('두 사람이 동시에 같은 그림을 풀어도 저장 충돌을 거쳐 각각의 작성자가 유지된다', async () => {
  let stored = {kind:'aquarium',revision:1,editor:'첫 저장',now:1,savedAt:1,
    snapshot:encodeHabitat('aquarium',fresh(aquarium,'aquarium',451))!};
  const repo: Repository = {
    read: async () => readHabitatRecord('aquarium',stored)!,
    watch: () => () => {},
    save: async (revision,snapshot) => {
      if (stored.revision !== revision) return readHabitatRecord('aquarium',stored,true)!;
      stored={...stored,revision:revision+1,snapshot:encodeHabitat('aquarium',snapshot)!};
      return readHabitatRecord('aquarium',stored)!;
    },
  };
  const room = () => new SharedWorld(aquarium,'aquarium',repo,()=>{},()=>1,0);
  const a=room(), b=room(), later=room();
  try {
    await Promise.all([a.open(),b.open()]);
    const art=samples[1].art;
    a.change({tool:'paint',art,artist:'서윤',artistId:'u1'});
    b.change({tool:'paint',art,artist:'서윤',artistId:'u2'});
    await a.flush();
    await b.flush();
    const drawn=b.world!.state.fish.filter(f=>f.art);
    assert.deepEqual(drawn.map(f=>f.artistId),['u1','u2']);
    b.change({tool:'rename',id:drawn[0].id,name:'달빛',artist:'시우',artistId:'u2'});
    await b.flush();
    await later.open();
    assert.deepEqual(later.world!.state.fish.filter(f=>f.art).map(f=>[f.name,f.artist,f.artistId]),
      [['달빛','서윤','u1'],[undefined,'서윤','u2']]);
  } finally {
    a.stop();
    b.stop();
    later.stop();
  }
});

test('그림 40마리, 12자 이름, 100자 작성자, 장식과 먹이가 꽉 찬 수조를 공유 형식으로 저장하고 두 창에서 다시 읽는다', async context => {
  const world = fresh(aquarium,'aquarium',872);
  const t = world.state;
  const original = [...t.fish];
  for (let i=0;i<40;i++) {
    act(t,{tool:'paint',art:samples[i%samples.length].art,name:'🐬'.repeat(12),artist:'🐬'.repeat(100),artistId:'🐬'.repeat(200)});
    if (i < original.length) act(t,{tool:'release',id:original[i].id});
  }
  step(aquarium,world,100);
  for (let i=0;i<12;i++) {
    const x = .1 + i*.07;
    act(t,{tool:'tap',x,y:.3333333333333333});
    act(t,{tool:'lantern',x});
    if (i<5) act(t,{tool:'feed',x});
  }
  assert.equal(t.fish.filter(f=>f.art && Array.from(f.name ?? '').length===12 && Array.from(f.artist ?? '').length===100).length,40);
  assert.equal(t.fish.filter(f=>f.artistId==='🐬'.repeat(200)).length,40);
  assert.deepEqual([t.decor.length,t.food.length,t.waves.length],[12,30,12]);
  const payload = encodeHabitat('aquarium',world);
  assert.ok(payload);
  context.diagnostic('UTF-8 ' + Buffer.byteLength(payload) + ' / ' + HABITAT_BYTES + ' bytes');
  assert.ok(Buffer.byteLength(payload) < HABITAT_BYTES);
  const row = {kind:'aquarium',revision:1,editor:'test',now:1,savedAt:1,snapshot:payload};
  const read = () => {
    const result = readHabitatRecord('aquarium',row);
    assert.ok(result);
    return result;
  };
  assert.deepEqual(restore(aquarium,'aquarium',read().snapshot),world);
  // Only the database is substituted. Both simulated clients use production
  // encoding, record parsing, state validation and shared-session logic.
  const repo: Repository = {
    read: async () => read(),
    watch: () => () => {},
    save: async (revision,snapshot) => {
      assert.equal(revision,row.revision);
      const encoded = encodeHabitat('aquarium',snapshot);
      assert.ok(encoded);
      row.snapshot=encoded;
      row.revision++;
      return read();
    },
  };
  const room = () => new SharedWorld(aquarium,'aquarium',repo,()=>{},()=>1,0);
  const a = room(), b = room();
  try {
    await Promise.all([a.open(),b.open()]);
    assert.deepEqual(b.world,world);
    a.change({tool:'rename',id:t.fish[39].id,name:'파도'});
    await a.flush();
    await b.retry();
    assert.equal(b.world?.state.fish[39].name,'파도');
    assert.deepEqual(b.world,a.world);
    assert.equal(b.world?.state.fish[39].art?.parts,t.fish[39].art?.parts);
  } finally {
    a.stop();
    b.stop();
  }
});


test('물고기를 직접 누르면 현재 헤엄 방향과 도트에 맞고 투명한 칸은 통과한다', () => {
  const tank=create(19,'reef');
  act(tank,{tool:'paint',art:samples[0].art,artist:'가람'});
  const fish=tank.fish.at(-1)!;
  for (const face of [1,-1] as const) for (const seconds of [0,.19,.46]) {
    fish.face=face;
    const {w,h,data}=swimmerFrame(fish,seconds);
    const left=Math.round(75-w/2), top=Math.round(50-h/2);
    for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
      assert.equal(fishHit(fish,seconds,left+x+.5,top+y+.5,75,50),data[(y*w+x)*4+3]>0);
    }
    assert.equal(fishHit(fish,seconds,left-1,top+h/2,75,50),false);
  }
});
