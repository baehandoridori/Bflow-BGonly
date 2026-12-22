import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, OFFICE_RUN_SPEED, OFFICE_WALK_SPEED } from '../src/features/office/domain/officeMove.ts';
import { OfficeMoveReporter, applyOfficeMove, createOfficeRemote, officeBoost } from '../src/features/office/domain/officeRemote.ts';

test('사무실 효과: 점프·사이렌·장외 복귀와 운동 시작·중단 신호만 받아들인다', () => {
  const deed = { v:1, k:'e' };
  for (const a of ['jump','alarm']) assert.deepEqual(parseOfficeDeed({...deed,a,p:'unused'}), {...deed,a});
  // 돌아왔다는 소식만 솟아난 변기(가구 id)를 함께 싣는다. 이상한 값은 그 칸만 버린다.
  assert.deepEqual(parseOfficeDeed({...deed,a:'back',p:'t-1'}), {...deed,a:'back',p:'t-1'});
  for (const p of [undefined,'',3,'x'.repeat(57)]) assert.deepEqual(parseOfficeDeed({...deed,a:'back',p}), {...deed,a:'back'});
  for (const p of ['bs-treadmill-0',null]) assert.deepEqual(parseOfficeDeed({...deed,a:'gym',p}), {...deed,a:'gym',p});
  for (const p of [false,{},'',undefined,'x'.repeat(57)]) assert.equal(parseOfficeDeed({...deed,a:'gym',p}), null);
  assert.equal(parseOfficeDeed({...deed,a:'bad'}), null);
});

test('사무실 효과: 사람과 물건을 던질 때 힘 1~4만 보존하고 이전 앱의 기본값과 호환된다', () => {
  const from = { v:1, x:2, z:3, i:[1,0], near:[] };
  for (const deed of [{...from,k:'t',to:'guest'}, {...from,k:'o',a:'toss',of:['guest','mug',1,2],e:[6,3]}]) {
    for (const power of [1,4]) assert.deepEqual(parseOfficeDeed({...deed,power}), {...deed,power});
    for (const power of [undefined,-1,0,0.5,5,'1']) assert.deepEqual(parseOfficeDeed({...deed,power}), deed);
  }
});

test('사무실 효과: 달리기와 운동 단계를 따로 전달하고 빠르게 뛰어도 같은 이동 신호를 반복하지 않는다', () => {
  const grid = buildOfficeGrid({ rooms:[{ id:'a', name:'사무실', floor:'#473232', wall:'#727171', rects:[{ x:0,z:0,w:16,d:12 }] }], wallItems:[] });
  const walker = createOfficeWalker({x:3,z:4,dir:'R'}), reporter = new OfficeMoveReporter();
  const state = { walker, seat:null, input:{x:1,z:0} };
  const remote = createOfficeRemote({s:'member00',u:'guest'}, reporter.stand(state,0));
  let time = 0;
  for (const [running,boost] of [[false,2],[true,4],[true,0],[false,0]] as const) {
    const speed = (running ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED) * officeBoost(boost);
    walker.speed = speed;
    const move = parseOfficeMove(JSON.parse(JSON.stringify(reporter.update({...state,boost,running},time+=100))));
    assert.ok(move?.k === 'g');
    assert.equal(move.boost, boost || undefined);
    applyOfficeMove(remote, move, grid, []);
    assert.equal(remote.walker.speed,speed);
    walker.x += speed * .1;
    assert.equal(reporter.update({...state,boost,running},time+=100), null);
  }
});
