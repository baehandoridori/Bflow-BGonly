import test from 'node:test';
import assert from 'node:assert/strict';
import {lastTableSpeech} from '../src/features/office/club/lastTableSpeech.ts';
import type {OfficeChatEntry} from '../src/features/office/domain/officeChat.ts';

const start=1700000000000;
function chat(id:number,userId:string,state:OfficeChatEntry['state']='sent'):OfficeChatEntry {
  return {id,clientId:'message'+id,userId,name:userId,body:'말 '+id,at:new Date(start+id).toISOString(),state};
}
const speaker=(id:string)=>id==='guest'||id==='watcher'?id:undefined;

test('내 말이나 다른 방의 말, 전송 대기·실패가 테이블 동료의 말을 지우지 않는다',()=>{
  const other=chat(1,'guest');
  const lines=[other,chat(2,'me'),chat(3,'anotherRoom'),chat(4,'me','failed'),chat(5,'me','sending')];
  assert.deepEqual(lastTableSpeech(lines,start,start+5000,speaker),other);
  assert.equal(lastTableSpeech(lines,start,start+5001,speaker),undefined);
  const watcher=chat(6,'watcher');
  lines.splice(3,0,watcher);
  assert.deepEqual(lastTableSpeech(lines,start,start+5002,speaker),watcher);
  assert.equal(lines.at(-1)?.state,'sending','우하단 원본은 그대로 둔다');
});

test('이전 판의 말은 차단하고 같은 계정으로 들어온 다른 탭은 발신 좌석에 매핑한다',()=>{
  const lines=[chat(1,'guest'),chat(2,'me'),chat(3,'me')];
  assert.equal(lastTableSpeech(lines,start+2,start+4,speaker),undefined);
  assert.equal(lastTableSpeech(lines,0,start+4,speaker),undefined);
  const match=lastTableSpeech(lines,start+2,start+4,(_id,key)=>key==='message2'?'otherTab':undefined);
  assert.equal(match?.userId,'otherTab');
  assert.equal(match?.clientId,'message2');
});

test('오래된 기록은 발신자나 탭 정보를 조회하지 않는다',()=>{
  const lines=Array.from({length:200},(_,index)=>chat(index,'guest'));
  let calls=0;
  const lookup=(id:string)=>{calls++;return speaker(id)};
  assert.equal(lastTableSpeech(lines,start,start+5300,lookup),undefined);
  assert.equal(calls,0);
  assert.equal(lastTableSpeech(lines,start,start+5100,lookup)?.id,199);
  assert.equal(calls,1);
});

test('연속 채팅은 같은 사람이 최근 5초에 보낸 세 줄까지만 묶고 다른 사람의 말에서 끊는다',()=>{
  const lines=[chat(1,'guest'),chat(2,'watcher'),...[3,4,5,6].map(n=>chat(n,'guest'))];
  const group=(time:number)=>lastTableSpeech(lines,start,start+time,speaker,true);
  assert.deepEqual(group(10)?.stack?.map(line=>line.id),[4,5]);
  assert.deepEqual(group(5004)?.stack?.map(line=>line.id),[5]);
  assert.equal(group(5006),undefined);
  lines.splice(4);
  assert.deepEqual(group(10)?.stack?.map(line=>line.id),[3]);
});
