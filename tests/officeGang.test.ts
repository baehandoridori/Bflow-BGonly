import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGang, playGang, chooseGang, gangAction as cmd, gangRank, handRank, needsGuess, chipHeld, chipLocked,
  canChooseMode, inOrder, alarmLimit, bestFive, chipsWaiting, waitKey,
} from '../src/features/office/cards/gang.ts';

const send = (s, seat, code) => {
  const frozen=structuredClone(s);
  const next=playGang(s,seat,code);
  assert.notEqual(next,s,'거부된 동작 '+code+' / '+s.phase+' / '+seat);
  assert.equal(next.ply,s.ply+1);
  assert.deepEqual(s,frozen);
  assert.deepEqual(JSON.parse(JSON.stringify(next)),next);
  return next;
};
const cards = str => str.split(' ').map(c=>'hdcs'.indexOf(c[0])*13+'A23456789TJQK'.indexOf(c[1]));
const rank = str => gangRank(cards(str));
const claimAll = state=>Array.from({length:state.players},(_,i)=>i).reduce((s,i)=>send(s,i,i+1),state);
const flipAll = state=>Array.from({length:state.players},(_,i)=>i).reduce(s=>send(s,0,cmd.flip),state);
const special = id=>({...createGang(3, 70),expert:id});

test('족보 10단계와 타이브레이커, A가 낮은 스트레이트와 동점',()=>{
  const examples=['cA hQ h4 s3 c2','hA dA h4 s3 c2','h2 d2 d4 s4 hA','hA sA dA s2 d5','d2 cA c3 d5 s4',
    'hA h3 h5 h7 h9','s4 c4 h4 dA hA','h2 s2 c2 d2 c3','d5 d2 d3 d4 dA','cA cK cQ cJ cT'].map(rank);
  assert.deepEqual(examples.map(r=>r.kind),[0,1,2,3,4,5,6,7,8,9]);
  for(let i=1;i<10;i++)assert.ok(examples[i].key>examples[i-1].key);
  assert.equal(examples[4].values[0],5);
  assert.equal(rank('sK cA d2 h3 h4').kind,0);
  assert.ok(rank('s9 d9 cT hT hK').key<rank('c2 h2 dJ hJ d3').key);
  assert.equal(rank('s4 c4 d4 dA hA h4 hK').key,rank('s4 c4 d4 dA hA h4 hQ').key);
  assert.ok(rank('c2 h2 d9 sT dJ cK c5').key>rank('s2 h2 d9 sT s6 cK c5').key);
  assert.deepEqual(rank('sK dK cK cA dA sA d2 hK').values,[13,14]);
  assert.deepEqual(rank('sK dK cK cA dA sA d2 h2').values,[14,13]);
  assert.deepEqual(rank('h6 h5 h3 h8 h9 hQ hK').values,[13,12,9,8,6]);
  assert.deepEqual(gangRank([...cards('dJ hJ sJ cJ'),54]).values,[11,11]);
  assert.equal(gangRank([...cards('hA hK hT hQ'),54]).kind,4);
});

test('3~6인 손패와 52장 보존, 게임 도중 가짜 동작과 관전자 입력 거절',()=>{
  assert.throws(()=>createGang(2,1));assert.throws(()=>createGang(7,1));
  for(let n=3;n<=6;n++){
    const first=createGang(n,42);
    for (const [seat,code] of [[n,1],[-1,1],[.5,1],[0,NaN],[0,2.1],[0,0],[0,n+1],[1,cmd.mode+1],[0,cmd.flip],[0,cmd.use],[0,cmd.next]])assert.equal(playGang(first,seat,code),first);
    let s=first;
    for(const size of [0,3,4,5]) {
      assert.equal(s.community.length,size);
      assert.deepEqual([...new Set([...s.deck,...s.community,...s.hands.flat()])].sort((a,b)=>a-b),Array.from({length:52},(_,i)=>i));
      s=claimAll(s);
    }
    assert.equal(s.phase,'reveal'); assert.equal(s.revealed,0);
    assert.equal(playGang(s,1,1),s);
    s=flipAll(s);
    assert.equal(s.phase,'report');
    assert.equal(s.vaults+s.alarms,1);
    assert.equal(playGang(s,1,cmd.next),s);
    const t=send(s,0,cmd.next);
    assert.equal(t.round,0);
    assert.equal(t.community.length,0);
    assert.equal(canChooseMode(t),false);
  }
});

test('동시에 칩 교체, 가져오기, 반납과 지난 칩 보존',()=>{
  let s=createGang(3,4);
  s=send(s,2,3);s=send(s,0,1);s=send(s,0,3);
  assert.deepEqual(s.chips[0],[3,0,0]);
  s=send(s,0,3);assert.deepEqual(s.chips[0],[0,0,0]);
  assert.equal(canChooseMode(s),false);
  s=claimAll(s);
  assert.deepEqual(s.chips[0],[1,2,3]);assert.equal(s.round,1);
  assert.equal(playGang(s,0,cmd.mode+1),s);
});

test('동률은 성공, 보디빌더는 같은 족보에서만 우선하고 순서가 틀리면 경보',()=>{
  const s={...createGang(3,40),community:cards('hT hJ hQ hK hA'),phase:'reveal',round:3};
  s.chips[3]=[2,1,3];
  assert.deepEqual(inOrder(s),[1,0,2]);
  assert.equal(flipAll(s).vaults,1);
  assert.deepEqual(flipAll({...s,vaults:2}).winners,[0,1,2]);
  const wrong=flipAll({...s,muscle:1,alarms:2});
  assert.equal(wrong.alarms,3);assert.deepEqual(wrong.winners,[]);
  assert.equal(playGang(wrong,0,cmd.next),wrong);
  assert.ok(gangRank(cards('h2 c2 d9 s5 s7'),true).key<gangRank(cards('h3 c3 d5 s5 s2')).key);
});

test('도전 카드 · 흰 칩과 주황 칩 생략, 양쪽 잠금, 정전, 최고 또는 최저 손패 새로 받기',()=>{
  const quick=send({...createGang(3,4),mode:1,phase:'report',vaults:1},0,cmd.next);
  assert.equal(quick.round,1);assert.equal(quick.community.length,3);
  let s={...createGang(3,4),challenges:[2,6,8,5]};
  s=send(s,1,1);s=send(s,0,3);
  assert.ok(chipLocked(s,1)&&chipLocked(s,3));
  assert.equal(playGang(s,1,2),s);assert.equal(playGang(s,2,1),s);
  s=send(s,2,2);
  assert.equal(s.round,1);assert.deepEqual(s.chips[0],[0,0,0]);
  s=claimAll(s);assert.equal(s.round,3);assert.equal(s.community.length,5);
  assert.equal(chipLocked(s,1),false);
  for(const [challenge,owner] of [[3,0],[7,2]]){
    let state={...createGang(3,12),challenges:[challenge]};
    state.deck.splice(0,3,...(challenge===3?[10,1,2]:[3,1,2]));
    const after=claimAll(state);
    for(let i=0;i<3;i++)assert.deepEqual(after.hands[i],i===owner?state.deck.slice(3,5):state.hands[i]);
  }
});

test('각막 인식과 지문 인식기 · 최고 빨간 칩이 아닌 팀원이 함께 정한 답만 받는다',()=>{
  let s={...createGang(3,482),challenges:[4,9],phase:'reveal',round:3,community:cards('hT hJ hQ hK hA'),revealed:2};
  s.chips[3]=[1,2,3];
  s.hands[2]=[1,5];
  assert.ok(needsGuess(s));
  assert.equal(chooseGang(s,1,[{bot:false},{bot:true},{bot:true}]),null);
  assert.ok(chooseGang(s,1,[{bot:true},{bot:true},{bot:false}])!==null);
  assert.equal(playGang(s,0,cmd.flip),s);assert.equal(playGang(s,2,cmd.guessValue+2),s);
  const a=send(s,0,cmd.guessValue+2);
  const b=send(a,1,cmd.guessKind+9);
  assert.equal(send(b,0,cmd.flip).vaults,1);
  assert.equal(send(send(a,1,cmd.guessKind+5),0,cmd.flip).alarms,1);
  assert.equal(send(send(send(s,1,cmd.guessValue+5),1,cmd.guessKind+9),0,cmd.flip).alarms,1);
});

test('전문가 10종 · 비밀 제보, 족보, 숫자 공개, 선택·동시 교환, 조커와 구별되는 무늬 없는 J',()=>{
  let s=special(1);
  const msg=send(s,0,cmd.inform+4+1);
  assert.deepEqual(msg.secret,{from:0,to:1,card:s.hands[0][1]});
  assert.equal(playGang(msg,0,cmd.inform+8),msg);
  assert.equal(playGang(s,0,cmd.inform+1),s);
  assert.ok(send(special(2),1,cmd.use).clues[1]);
  assert.ok(send(special(4),2,cmd.count+13).clues[2].startsWith('K'));
  s=send(special(5),1,cmd.draw); assert.equal(s.turn,1);
  assert.equal(playGang(s,0,1),s);
  const replaced=send(s,1,cmd.replace+2);
  assert.equal(replaced.turn,-1);assert.equal(replaced.hands[1].length,2);
  assert.equal(send(special(7),0,cmd.replace).hands[0][0],54);
  assert.equal(send(special(10),2,cmd.use).muscle,2);
  const found=new Set(), rounds=new Set();
  for(let seed=0;seed<100;seed++) {
    const setup={...createGang(3,seed),mode:2,phase:'report',alarms:1,reason:'실패'};
    const t=send(setup,0,cmd.next); found.add(t.expert);
    if(t.challenges.includes(10))assert.ok(t.hands.every(h=>h.length===3));
    if ([3,8].includes(t.expert))assert.ok(t.clues.every(Boolean));
    if ([6,9].includes(t.expert)){
      const next=[0,1,2].reduce((ss,i)=>send(ss,i,cmd.exchange),t);
      assert.equal(next.phase,'chips');
      assert.deepEqual(t.hands.flat().sort(),next.hands.flat().sort());
      if(t.expert===6)assert.equal(next.hands[0][0],t.hands[2][0]);
    }
    const master=send(createGang(3,seed),0,cmd.mode+3);
    assert.equal(alarmLimit(master),2);assert.equal(master.challenges.length,2);
    for(const id of master.challenges)rounds.add(id);
    const advance=send({...master,phase:'report',vaults:1},0,cmd.next);
    assert.ok(advance.challenges.includes(Math.max(...master.challenges)));
    assert.ok(!advance.challenges.includes(Math.min(...master.challenges)));
  }
  assert.equal(found.size,10);assert.equal(rounds.size,9);
});

test('연습 상대 · 모든 난이도에서 끝까지 진행, 숨겨진 카드에 의존하지 않음, 기보 재생',()=>{
  for(let seed=0;seed<12;seed++){
    const n=3+(seed%4), start=createGang(n,seed);
    const log=[];
    let s=start;
    const move=(seat,code)=>{log.push([seat,code]);s=send(s,seat,code)};
    if (seed%4)move(0,cmd.mode+seed%4);
    while(!s.winners&&s.ply<240){
      if(s.phase==='report'){move(0,cmd.next);continue}
      if(s.phase==='reveal'&&!needsGuess(s)){move(0,cmd.flip);continue}
      let played=false;
      for(let i=1;i<n;i++) {
        const choice=chooseGang(s,i);
        if(choice!==null){
          const hidden=s.hands.map((hand,idx)=>idx===i?hand:[1,10]);
          assert.equal(chooseGang({...s,hands:hidden},i),choice);
          move(i,choice); played=true;break;
        }
      }
      if(played)continue;
      if(s.phase==='exchange')move(0,cmd.exchange);
      else if(needsGuess(s))move(0,chooseGang(s,0));
      else {
        const free=Array.from({length:n},(_,i)=>i+1).find(i=>!s.chips[s.round].includes(i));
        assert.equal(chipHeld(s,0),0);move(0,free);
      }
    }
    assert.ok(s.winners);
    assert.deepEqual(log.reduce((x,[i,c])=>playGang(x,i,c),start),s);
  }
});

test('칩을 다 골라도 바꿀 시간을 둔다 · 바꾸거나 새 정보가 나오면 다시 세고, 방장만 넘긴다(v1.175.0)',()=>{
  const plain=createGang(3,4);
  // 옛 앱이 낀 판(wait 를 보내지 않는다)은 예전 그대로 바로 넘어가고, 새 수는 모두 거절한다.
  for(const code of [cmd.settle,cmd.ready])assert.equal(playGang(plain,0,code),plain);
  assert.equal(claimAll(plain).round,1);
  assert.equal(playGang(plain,1,cmd.wait),plain,'방장만 켠다');
  let s=send(plain,0,cmd.wait);
  assert.equal(playGang(s,0,cmd.wait),s);
  assert.equal(canChooseMode(s),true,'난이도는 여전히 고를 수 있다');
  s=send(s,0,cmd.mode+1);assert.equal(s.wait,true,'난이도를 바꿔도 남는다');
  assert.equal(playGang(s,0,cmd.settle),s,'다 고르기 전에는 넘길 수 없다');
  s=claimAll(s);
  assert.ok(chipsWaiting(s));assert.equal(s.round,0);
  const key=waitKey(s);
  assert.equal(playGang(s,1,cmd.settle),s,'방장이 아닌 사람은 넘길 수 없다');
  s=send(s,1,cmd.ready);
  assert.deepEqual(s.ready,[false,true,false]);assert.equal(waitKey(s),key,'좋아요는 시간을 되돌리지 않는다');
  assert.equal(playGang(s,1,cmd.ready),s);
  s=send(s,0,3);
  assert.deepEqual(s.chips[0],[3,2,0]);assert.deepEqual(s.ready,[false,false,false]);assert.equal(waitKey(s),'');
  s=send(s,2,1);
  assert.ok(waitKey(s)&&waitKey(s)!==key,'다시 다 차면 처음부터 센다');
  s=send(s,0,cmd.settle);
  assert.equal(s.round,1);assert.equal(s.community.length,3);assert.deepEqual(s.chips[0],[3,2,1]);
  const helped=send({...claimAll(send(createGang(3,70),0,cmd.wait)),expert:2},1,cmd.use);
  assert.ok(chipsWaiting(helped));assert.equal(waitKey(helped),'p'+helped.ply);
  assert.ok(helped.message.startsWith('{1} '),'규칙은 이름 대신 자리 번호를 적는다');
});

test('관전 화면의 최고 다섯 장은 일곱 장의 족보와 같다',()=>{
  const seven=cards('c8 h8 dK sK h2 c2 d5');
  const five=bestFive(seven);
  assert.equal(five.length,5);
  assert.equal(gangRank(five).key,gangRank(seven).key);
  assert.ok(five.every(c=>seven.includes(c)));
  assert.deepEqual(bestFive(cards('cA h3')),cards('cA h3'));
  for(let seed=0;seed<20;seed++){
    const s=createGang(6,seed);
    for(const hand of s.hands){const all=[...hand,...s.deck.slice(0,5)];assert.equal(gangRank(bestFive(all)).key,gangRank(all).key)}
  }
});
