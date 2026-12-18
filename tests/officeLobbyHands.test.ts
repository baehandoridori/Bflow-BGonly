import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {newRoom, type ClubRoom} from '../src/features/office/club/clubRules.ts';
import {deal} from '../src/features/office/cards/cardRules.ts';

const result = await build({
  stdin:{contents:`
    export {clientId} from './src/features/office/club/rooms';
    export {ClubLobby} from './src/features/office/club/ClubLobby';
    export {CardTable} from './src/features/office/cards/CardTable';
    export {PlayingCard} from './src/features/office/cards/PlayingCard';
  `,resolveDir:process.cwd(),loader:'tsx'},
  bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',
  packages:'external',loader:{'.css':'empty'},alias:{'@':'./src'},
});
const ui = {exports:{} as {
  clientId:string;
  ClubLobby:typeof import('../src/features/office/club/ClubLobby.tsx').ClubLobby;
  CardTable:typeof import('../src/features/office/cards/CardTable.tsx').CardTable;
  PlayingCard:typeof import('../src/features/office/cards/PlayingCard.tsx').PlayingCard;
}};
new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),ui,ui.exports);
const {ClubLobby,CardTable,PlayingCard,clientId}=ui.exports;
const other={id:'host',name:'방장',bot:false};
const me={id:clientId,name:'나',bot:false};
const noop=()=>{};

test('게임 선택과 방 만들기 아래 한 목록에 참가 가능한 방을 먼저 두고 관전 가능한 방만 이어서 보여 준다',()=>{
  const waiting=newRoom({type:'create',title:'빈 자리',game:'chess',max:2},other);
  const full={...waiting,id:'full',title:'꽉 찬 방',players:[other,me]};
  const live=newRoom({type:'create',title:'이쪽은 관전',game:'gang',max:3,quick:true},other);
  const freeze=newRoom({type:'create',title:'술래잡기 중',game:'freeze',max:3,quick:true},other);
  const html=renderToStaticMarkup(React.createElement(ClubLobby,{
    room:undefined,rooms:[live,full,freeze,waiting],nick:'닉네임',send:noop,close:noop,
  }));
  // 꽉 찬 방의 단추는 끄지 않고(aria-disabled) 누르면 아무 일도 없다 — 꺼진 단추는 포커스를 문서 바닥으로 떨어뜨린다.
  assert.match(html,/게임 선택.*방 만들기.*게임방 목록.*빈 자리.*1\/2명.*참가.*꽉 찬 방.*aria-disabled="true".*정원 마감.*이쪽은 관전.*관전<\/button>/);
  assert.doesNotMatch(html,/ disabled=""/);
  assert.doesNotMatch(html,/술래잡기 중/);
});

function table(room:ClubRoom) {
  return renderToStaticMarkup(React.createElement(CardTable,{room,state:room.cards!,close:noop,send:noop}));
}
for(const game of ['gang','regicide'] as const){
  test(game+' 관전자는 모든 손패를 읽기 전용으로 보고 참가자와 미입장자에게는 상대 패를 숨긴다',()=>{
    const max=game==='gang'?6:4;
    const room=newRoom({type:'create',game,title:'테스트',max,quick:true},other);
    room.cards=deal(game,max,512);
    assert.equal(table(room),'');
    const spectator=table({...room,spectators:[me]});
    const player=table({...room,players:[me,...room.players.slice(1)]});
    const pockets=[...spectator.matchAll(/<div class="ct-pocket"[^>]*>(.*?)<\/div>/g)];
    assert.equal(pockets.length,max);
    assert.doesNotMatch(player,/ct-pocket/);
    assert.match(player,/aria-label="내 손패"/);
    for(const [i,hand] of room.cards.hands.entries()){
      const cards=hand.map(card=>renderToStaticMarkup(React.createElement(PlayingCard,{card,theme:game})));
      assert.equal(pockets[i][1],cards.join(''));
      assert.doesNotMatch(pockets[i][1],/<button/);
      if(i!==0) for(const card of cards) assert.ok(!player.includes(card));
    }
    if(room.cards.id==='gang'){
      room.cards.phase='reveal';
      room.cards.chips[3]=Array.from({length:max},(_,i)=>i+1);
      const othersHidden=table({...room,players:[me,...room.players.slice(1)]});
      const hiddenCount=(html:string)=>[...html.matchAll(/<div class="gg-pocket">(.*?)<\/div>/g)]
        .reduce((total,match)=>total+(match[1].match(/aria-label="뒷면"/g)??[]).length,0);
      assert.equal(hiddenCount(othersHidden),(max-1)*2);
      assert.equal(hiddenCount(table({...room,spectators:[me]})),0);
    }
  });
}
