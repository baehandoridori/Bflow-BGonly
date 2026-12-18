import assert from 'node:assert/strict';
import test from 'node:test';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed, type OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLivePerson } from '../src/shared/officeLive.ts';
import type { Group } from 'three';

const memberIds = ['me','working','viewer'];
const layout = { ...DEFAULT_OFFICE_LAYOUT, props: [
  { id: 'p-1', kind: 'chair', x: 3, z: 4, rot: 0 as const, seat: {owner:'working'} },
] };
async function stage(id = 'me', plays = true) {
  const events: OfficeLiveDeed[] = [];
  let prompt = '';
  const run = await runOfficeStage({
    myId: id, members: memberIds.map(id => ({ id, name:id, desk:null, avatar:null })), plays,
    nameOf: u => u, terracePreview: true, onDeed: d => events.push(d), onPrompt: text => {prompt = text;},
  }, layout);
  const detail = run.stage as unknown as {
    scene: {propGroups: Map<string,Group>};
    people: {shownAt:(u:string)=>{x:number;z:number}|null};
  };
  const chair = detail.scene.propGroups.get('p-1')!;
  const press = (code: string) => {
    run.key('keydown', { code }); run.key('keyup', { code }); run.frames(1);
  };
  run.dev.place(id === 'me' ? 4.5 : 12.5, 4.5, 'R');
  run.stage.applyLive({t:'online',ids:['working']});
  run.frames(6);
  return {run, chair, press, events, prompt:()=>prompt, shown:()=>detail.people.shownAt('working')};
}

test('일하는 동료를 F로 끌고 F로 밀면 두 무대에서 함께 회전하고 자리와 원본 배치를 복원한다', async () => {
  const a = await stage(), b = await stage('viewer');
  try {
    b.run.stage.applyLive({t:'here',people:[{s:'session1',u:'me',j:1,at:{v:1,k:'s',d:'R',x:4.5,z:4.5}}]});
    b.run.frames(3);
    const pass = (event: OfficeLiveDeed) => {
      const deed = parseOfficeDeed(JSON.parse(JSON.stringify(event)))!;
      assert.equal(deed.k,'j');
      b.run.stage.applyLive({t:'deed', u:'me',deed});
      b.run.frames(1);
    };
    const before = JSON.stringify(a.run.deco.getState().deco.layout);
    assert.match(a.prompt(), /의자 끌기/);
    a.press('KeyF');
    pass(a.events[0]);
    assert.match(a.prompt(),/의자 밀기/);
    a.run.key('keydown',{code:'KeyD'});
    a.run.frames(17);
    a.run.key('keyup',{code:'KeyD'});
    const {x,z}=a.run.dev.stats().me;
    b.run.stage.applyLive({t:'move',s:'session1',move:{v:1,k:'s',d:'R',x,z}});
    a.run.frames(12);b.run.frames(29);
    assert.ok(a.chair.position.x>4);
    assert.equal(a.events.length,1);
    a.press('KeyF');
    pass(a.events[1]);
    a.run.frames(30); b.run.frames(30);
    for (const side of [a,b]) {
      assert.ok(side.chair.position.x>x+1);
      assert.ok(Math.abs(side.chair.rotation.y)>1);
      assert.equal(side.shown()!.x,side.chair.position.x);
      assert.equal(side.shown()!.z,side.chair.position.z);
    }
    assert.ok(Math.abs(a.chair.position.x-b.chair.position.x)<.2);
    for (const side of [a,b]) {
      side.run.frames(360);
      assert.deepEqual(side.chair.position.toArray(), [3.5,0,4.5]);
      assert.equal(side.chair.rotation.y,0);
      assert.equal(side.shown()!.x,3.5);
    }
    assert.equal(a.events.length,2);
    assert.equal(JSON.stringify(a.run.deco.getState().deco.layout),before);
  } finally { a.run.stage.dispose(); b.run.stage.dispose(); }
});

test('착석 중 Esc로 놓기, 일어서기, 장난 거절과 접속 종료 때 원위치', async () => {
  const a=await stage();
  const live:OfficeLivePerson={s:'session2',u:'working',j:1,at:{v:1,k:'c',p:'p-1',d:'U',x:3.5,z:4.5}};
  try {
    a.run.stage.applyLive({t:'here',people:[live]});a.run.frames(4);
    // 사무실에 있는 동료가 곁(1칸 — 손 닿는 데)의 의자에 앉아 있어도 F 는 그 의자다: 그 사람은 사람으로 치지 않는다(인사는 눌러서 — domain/officeInteract.ts 머리말).
    assert.equal(a.prompt(),'F working 님 의자 끌기');
    a.press('KeyF');a.run.frames(16);
    assert.match(a.prompt(),/의자 밀기/);
    a.press('Escape');
    assert.deepEqual(a.events.at(-1),{v:1,k:'j',a:'drop',to:'working'});
    assert.equal(a.chair.position.x,3.5);
    a.press('KeyF');a.run.frames(12);
    a.run.stage.applyLive({t:'move',s:live.s,move:{v:1,k:'s',x:4,z:6,d:'D'}});a.run.frames(4);
    assert.equal(a.chair.position.x,3.5);
    assert.doesNotMatch(a.prompt(),/의자/);
    a.run.stage.applyLive({t:'here',people:[{...live,j:undefined}]});a.run.frames(4);
    assert.doesNotMatch(a.prompt(),/의자/);
    a.run.stage.applyLive({t:'here',people:[]});a.run.frames(4);
    a.run.stage.setPlays(false);a.run.frames(4);
    assert.doesNotMatch(a.prompt(),/의자/);
    a.run.stage.setPlays(true);a.run.frames(4);
    a.press('KeyF');a.run.frames(12);
    a.run.stage.applyLive({t:'online',ids:[]});a.run.frames(4);
    assert.equal(a.chair.position.x,3.5);
    assert.doesNotMatch(a.prompt(),/의자 밀기/);
  } finally { a.run.stage.dispose(); }
});

test('서 있는 팀원의 화면과 민 사람의 화면에서 함께 넘어지고, 같은 곳에서 다시 일어난다', async t => {
  const a = await stage(), b = await stage('viewer');
  t.after(() => { a.run.stage.dispose(); b.run.stage.dispose(); });
  b.run.dev.place(7.5,4.5,'L');
  a.run.stage.applyLive({ t:'here', people:[{s:'session2',u:'viewer',j:1,at:{v:1,k:'s',d:'L',x:7.5,z:4.5}}] });
  b.run.stage.applyLive({ t:'here', people:[{s:'session1',u:'me',j:1,at:{v:1,k:'s',d:'R',x:4.5,z:4.5}}] });
  a.run.frames(4); b.run.frames(4);
  for (let i = 0; i < 2; i++) {
    a.press('KeyF');
    const deed = parseOfficeDeed(a.events[i]);
    assert.ok(deed?.k === 'j');
    b.run.stage.applyLive({ t:'deed', u:'me', deed });
    b.run.frames(1);
  }
  const remote = (a.run.stage as unknown as { people: { shownAt:(id:string)=>{x:number}|null } }).people;
  a.run.frames(46); b.run.frames(46);
  assert.equal(b.run.dev.stats().play.state, 'tumble');
  assert.ok(remote.shownAt('viewer')!.x > 7.5);
  a.run.frames(150); b.run.frames(150);
  const me = b.run.dev.stats().me;
  assert.equal(b.run.dev.stats().play.state,'none');
  assert.ok(me.x>8.5);
  assert.ok(Math.abs(remote.shownAt('viewer')!.x - me.x) < .02);
  assert.deepEqual(b.events, [], '부딪힌 사람이 중복으로 밀기 신호를 보내지 않는다');
});

test('의자 신호에서 잘못된 사용자, 방향, 좌표와 동작을 거른다', () => {
  const ok = {v:1,k:'j',a:'push',to:'p',x:3,z:7,d:'U'};
  for(const bad of [{to:''},{a:'throw'},{d:9},{x:Infinity},{z:-1e8}]) assert.equal(parseOfficeDeed({...ok,...bad}),null);
  assert.deepEqual(parseOfficeDeed({...ok,by:'fake'}),ok);
});
