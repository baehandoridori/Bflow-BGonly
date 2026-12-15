import {createGang,playGang,chooseGang,type GangState} from './gang.ts';
import {createRegicide,playRegicide,chooseRegicide,type RegicideState} from './regicide.ts';
import type {CardId} from './cardTypes.ts';

export type CardState = GangState | RegicideState;
export const isCardGame = (game:string): game is CardId => game==='gang'||game==='regicide';
export function deal(id:CardId, players:number, seed:number):CardState {
  return id==='gang'?createGang(players,seed):createRegicide(players,seed);
}
/** 방장만 실제 발신자와 좌석을 대응한다. 기록은 좌석 3비트 + 선택 12비트로 보관한다. */
export function applyCard(s:CardState, seat:number, code:number):CardState {
  if(!Number.isInteger(code)||code<0||code>=4096||!Number.isInteger(seat)||seat<0||seat>=s.players||
    s.winners!==null||(s.turn!==-1 && s.turn!==seat))return s;
  return s.id==='gang'?playGang(s,seat,code):playRegicide(s,seat,code);
}
export function botAction(s:CardState, players:readonly {bot:boolean}[]){
  for(let seat=0;seat<players.length;seat++){
    if(!players[seat].bot||(s.turn!==-1&&s.turn!==seat))continue;
    const code=s.id==='gang'?chooseGang(s,seat,players):chooseRegicide(s,seat);
    if(code!==null && applyCard(s,seat,code)!==s)return {seat,code};
  }
  return null;
}
export function replayCards(id:CardId,count:number,seed:number,moves:number[],prior?:CardState|null){
  let s=prior??deal(id,count,seed);
  if(s.seed!==seed||s.players!==count||s.id!==id||s.ply>moves.length)return null;
  for(let i=s.ply;i<moves.length;i++){
    const next=applyCard(s,Math.floor(moves[i]/4096),moves[i]%4096);
    if(next===s||next.ply!==i+1)return null;
    s=next;
  }
  return s;
}
