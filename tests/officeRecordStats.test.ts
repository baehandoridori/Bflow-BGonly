import test from 'node:test';
import assert from 'node:assert/strict';
import { teamScores, comparison, matches, scorecard, achievements, pct, total, quantity, emptyTally } from '../src/features/office/domain/officeRecordStats.ts';
import type { OfficeRecords } from '../src/features/office/domain/officeRecords.ts';

test('기록 비교는 0인 팀원도 포함하고 동률은 공동 순위, 비중과 상위 백분율은 구분한다',()=>{
  assert.deepEqual(comparison(5,[12,5,5,3,0]),{rank:2, tied:true,top:'40%',share:'20%',mean:5});
  assert.equal(comparison(0,[0,0])?.share,'—');
  assert.equal(comparison(0,[]),null);
  assert.equal(pct(0,0),'—');
  assert.equal(quantity('playSec',3700),'1시간 1분');
  assert.equal(quantity('liftSec',11.29),'11초');
});

test('협동 동료가 여러 명이어도 본인 한 판으로 집계하고 연습 승리는 대전 승수에서 제외한다',()=>{
  const win={win:1,loss:0,draw:0};
  const data:OfficeRecords={counts:{runSec:180,liftSec:420,fart:50},since:1,games:{
    gang:{real:win,practice:emptyTally(),cooperative:true,peers:{a:{...win,name:'A'},b:{...win,name:'B'}}},
    chess:{real:{win:0,loss:1,draw:1},practice:{...win,win:8},cooperative:false,peers:{a:{win:0,loss:1,draw:1,name:'A'}}},
  }};
  const scores=scorecard(data);
  const team=teamScores(['me','a','a','b'],new Map([['me',data],['former',data]]));
  assert.deepEqual(team.map(s=>s.win),[1,0,0]);
  assert.deepEqual([scores.games,scores.win,scores.coop,scores.practice,scores.gymSec],[3,1,1,8,600]);
  assert.equal(total(matches(data,'','a').real),3);
  assert.equal(total(matches(data,'chess','b').real),0);
  assert.equal(matches(data,'chess','a').real.loss,1);
  assert.equal(matches(data,'chess','a').practice.win,0);
  assert.deepEqual(achievements(scores).filter(x=>x.earned).map(x=>x.key),['fart','gymSec','practice']);
});
