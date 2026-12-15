import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { CARRIED, FLYING, ICE, OUT, RUN, FreezeRequest, acceptSpot, flightAt, freeze, freezeResult, liftOrThrow, spawn, stepFreeze, targetOf } from '../src/features/office/club/freezeGame.ts';

const hall = buildOfficeGrid({ rooms:[{ id:'a', name:'사무실', floor:'#473232', wall:'#727171', rects:[{ x:0,z:0,w:16,d:12 }] }], wallItems:[] });
function group(...xs: number[]) { return xs.map((x, i) => spawn({ x, z:6 }, i)); }

test('얼음땡: 요청이 유실되면 세 번만 재전송하고 취소한다. 이후 이동에 이전 요청이 섞이지 않는다', () => {
  const req = new FreezeRequest();
  const runner = group(1,2)[1];
  req.begin(1000);
  assert.equal(req.number,1);
  assert.equal(req.accept(runner),false);
  assert.equal(req.poll(1649),null);
  assert.equal(req.poll(1650),'retry');
  assert.equal(req.poll(2200),'waiting');
  assert.equal(req.poll(2450),'retry');
  assert.equal(req.poll(3600),'retry');
  assert.equal(req.poll(5000),'waiting');
  assert.equal(req.poll(5200),'timeout');
  assert.equal(req.waiting,false);
  assert.equal(req.number,0);
  assert.equal(req.poll(9000),null);
  assert.equal(req.accept(runner),true);
  req.begin(9100);
  assert.equal(req.number,2);
  assert.equal(req.accept({...runner,ice:1}),false);
  assert.equal(req.accept({...runner,ice:2,status:ICE}),true);
  assert.equal(req.poll(14000),null);
  assert.equal(req.number,2);
});

test('얼음땡: 방장이 먼저 잡으면 요청을 중단하고, 취소 뒤 도착한 얼음 판정도 반영한다', () => {
  const req = new FreezeRequest();
  const runner = group(1,2)[1];
  req.begin(100);
  assert.equal(req.accept({...runner,status:OUT}),true);
  assert.equal(req.poll(900),null);
  req.begin(1000);
  assert.equal(req.poll(6000),'timeout');
  assert.equal(req.accept({...runner,status:ICE,ice:2}),true);
  assert.equal(req.number,2);
});

test('얼음땡: 벽·가구에 바짝 붙은 통신 좌표의 반올림 오차만 보정한다', () => {
  const grid = { ...hall, solids:[{ x0:5.996, x1:7, z0:5, z1:7 }] };
  const point = { x:5.73, z:6 };
  assert.ok(officeHits(grid, point.x, point.z));
  assert.ok(acceptSpot(grid, point));
  assert.equal(officeHits(grid, point.x, point.z),false);
  assert.equal(acceptSpot(grid, { x:5.74,z:6 }), false);
  assert.equal(acceptSpot(grid, { x:NaN,z:6 }), false);
});

test('얼음땡: 달리는 사람은 잡히면 탈락하며 사후에 얼거나 풀려날 수 없다', () => {
  const all = group(4, 4.6, 8);
  assert.equal(freeze(all[0], 10), null);
  assert.equal(stepFreeze(hall, all, 10)[0].kind, '잡힘!');
  assert.equal(all[1].status, OUT);
  assert.equal(freeze(all[1], 11), null);
  all[0].x = 1; all[2].x = 4.6;
  stepFreeze(hall, all, 12);
  assert.equal(all[1].status, OUT);
  assert.equal(targetOf(hall, all), -1);
});

test('얼음땡: 잡히기 전 F로 얼고 술래가 닿아도 유지, 도망자끼리 닿으면 땡', () => {
  const all = group(4, 5, 8);
  freeze(all[1], 100);
  all[0].x = 4.8;
  assert.deepEqual(stepFreeze(hall, all, 200), []);
  assert.equal(all[1].status, ICE);
  all[0].x = 4; all[2].x = 5.35;
  assert.deepEqual(stepFreeze(hall, all, 300), [{ kind:'땡!', who:1 }]);
  assert.equal(all[1].status, RUN);
  assert.ok(all[1].safeUntil > 300);
});

test('얼음땡: 한 번에 얼음 한 명만 들어 이동, 시선 방향으로 실제 벽에 튕긴 뒤에도 얼음', () => {
  const all = group(13, 13.6, 14, 4);
  freeze(all[1], 100); freeze(all[2], 100);
  assert.equal(liftOrThrow(hall, all, 3, 110), null);
  liftOrThrow(hall, all, 1, 120);
  assert.equal(all[1].status, CARRIED);
  assert.equal(liftOrThrow(hall, all, 2, 130), null);
  all[0].dir = 'R'; all[0].x = 14;
  stepFreeze(hall, all, 200);
  assert.equal(all[1].x, 14);
  liftOrThrow(hall, all, 1, 300);
  assert.equal(all[1].status, FLYING);
  const air = flightAt(hall, all[1], 420);
  assert.ok(air.x > 14 && air.lift > 1);
  assert.deepEqual(air,flightAt(hall, structuredClone(all[1]), 420));
  for (let now=300; now<2500; now+=32) {
    stepFreeze(hall, all, now);
    assert.equal(officeHits(hall, all[1].x, all[1].z), false);
  }
  assert.equal(all[1].status, ICE);
  assert.ok(all[1].x < 14);
  all[3].x = all[1].x;
  assert.equal(stepFreeze(hall, all, 2600)[0].kind, '땡!');
  assert.equal(all[1].status, RUN);
});

test('얼음땡: 벽 너머에서는 잡기, 들기, 땡 모두 불가', () => {
  const rooms = ['a','b'].map((id,i) => ({ id, name:id, floor:'#473232', wall:'#727171', rects:[{ x:i*6, z:0, w:6, d:12 }] }));
  const grid = buildOfficeGrid({rooms, wallItems:[]});
  const all = group(5.7,6.3,2);
  assert.deepEqual(stepFreeze(grid, all, 10), []);
  freeze(all[1], 11);
  assert.equal(targetOf(grid, all), -1);
  all[0].x = 2; all[2].x = 5.7;
  assert.deepEqual(stepFreeze(grid, all, 12), []);
});

test('얼음땡: 2인의 마지막 도망자와 전원 얼음·탈락, 시간 만료 승패', () => {
  const pair = group(2,7);
  assert.equal(freezeResult(pair, 1), '');
  assert.match(freezeResult(pair, 0), /^도망자 승리!/);
  freeze(pair[1], 10);
  assert.match(freezeResult(pair, 55_000), /^술래 승리!/);
  const team = group(2,2.5,5,7);
  freeze(team[2], 12);
  stepFreeze(hall, team, 13);
  assert.equal(freezeResult(team, 100), '');
  freeze(team[3], 14);
  assert.match(freezeResult(team, 99), /^술래 승리!/);
})
