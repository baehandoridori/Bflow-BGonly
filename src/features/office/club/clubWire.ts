import {isCardGame,replayCards} from '../cards/cardRules.ts';
import { createGame, applyAction } from '../board/index.ts';
import type {OfficeClubFrame} from '../../../shared/officeLive.ts';
import type {ClubGame, ClubRoom, Member, Profile} from './clubRules.ts';
import {botOf,decodeMove,games,minPlayers,resultText} from './clubRules.ts';

/** 화면마다 다른 배열 순서에 기대지 않는 명단의 표식. 발신자 인증은 표식이 아닌 사무실 통로의 접속으로 한다. */
export function memberKey(id:string) {
  let n=2166136261;
  for(let i=0;i<id.length;i++) n=Math.imul(n^id.charCodeAt(i),16777619);
  return (n>>>0)+1;
}
export const gameIds:readonly ClubGame[]=['gomoku','othello','chess','freeze','gang','regicide'];
const phases=['waiting','play','result'] as const;
export const frame = (q:number[],title?:string):OfficeClubFrame => ({v:1,k:'b',q,...(title?{title}:{})});
const member = (m:Member) => m.bot?-Number(m.id.slice(4)):memberKey(m.id);
const CHUNK=144;

/** 채팅·그림·이름·기보 문구를 전송하지 않는다. 수 세 개를 45비트에 묶어, 긴 판도 기존 1500바이트 한도 안에서 나눠 보낸다. */
export function roomFrames(r:ClubRoom): OfficeClubFrame[] {
  const parts:OfficeClubFrame[]=[];
  const head = [1, Number(r.id), r.revision, gameIds.indexOf(r.game),r.max,phases.indexOf(r.phase),r.started,
    r.cards?.seed??r.state?.seed??0,r.resultCode,r.players.length,r.spectators.length,r.moves.length];
  for (let offset=0;offset<Math.max(1,r.moves.length);offset+=CHUNK) {
    const q=[...head,offset,...r.players.map(member),...r.spectators.map(member)];
    for(let i=offset;i<Math.min(r.moves.length,offset+CHUNK);i+=3) {
      q.push(r.moves[i]+(r.moves[i+1]??0)*32768+(r.moves[i+2]??0)*1073741824);
    }
    const packet=frame(q,r.title);
    if(r.table)packet.table=r.table;
    // v1.170.0 의 없어도 되는 칸(옛 앱은 버리고 읽는다): 방장이 아닌 술래의 자리 번호 · 판을 시작할 때 고른 탁자.
    if(r.phase!=='waiting'){
      const hunter=r.game==='freeze'&&r.hunter?r.players.findIndex(p=>p.id===r.hunter):-1;
      if(hunter>0)packet.hunter=hunter;
      if(r.game==='freeze'&&r.tricks)packet.tricks=1;
      if(r.game!=='freeze'&&!r.table&&r.playTable)packet.playTable=r.playTable;
    }
    parts.push(packet);
  }
  return parts;
}

export class RoomDecoder {
  private chunks = new Map<string,{id:number;revision:number;key:string;parts:Map<number,number[]>}>();
  clear(sender:string){this.chunks.delete(sender)}
  read(sender:string, packet:OfficeClubFrame, people:readonly Profile[], before?:ClubRoom):ClubRoom|null {
    const {q,title,table,hunter,playTable,tricks}=packet;
    const [type,id,revision,g,max,p,started,seed,resultCode,np,ns,length,offset]=q;
    const game=gameIds[g],phase=phases[p];
    if(table!==undefined&&(game==='freeze'||!Number.isSafeInteger(table)||table<1||table>2**32))return null;
    if(type!==1||!title||!game||!phase||revision<1||max<minPlayers(game)||max>games[game].max||
       np<1||np>max||ns<0||ns>36||started<0||seed<0||seed>0xffffffff||length<0||length>18000||
       offset<0||offset%CHUNK||offset>=Math.max(1,length)||resultCode<0||resultCode>3||
       (p===1&&np<minPlayers(game))||(p!==2&&resultCode!==0)||(p!==0&&!started)||
       (game==='freeze'&&(ns||length||seed))||(game!=='freeze'&&(resultCode===1||resultCode===2))||
       (p===0&&(length||ns||seed))||q[13]!==memberKey(sender)||
       (before && (before.host!==sender || before.revision>=revision || before.title!==title || before.game!==game || before.max!==max || before.table!==table))) return null;
    const members=q.slice(13,13+np+ns);
    if(new Set(members).size!==members.length || members.length!==np+ns || members.slice(np).some(v=>v<1)) return null;
    const seats:Member[]=[];
    for (const key of members) {
      if(key<0 && key>=-7){seats.push(botOf(-key));continue}
      const found=people.filter(user=>memberKey(user.id)===key);
      if(found.length!==1)return null;
      seats.push({...found[0],bot:false});
    }
    if(seats[0].id!==sender || (game==='freeze'&&phase==='result'&&!resultCode))return null;
    const data=q.slice(13+np+ns), count=Math.min(length-offset,CHUNK);
    if(data.length!==Math.ceil(count/3)||data.some(v=>v<0||v>=2**45))return null;
    let moves:number[]=[];
    for(const group of data)for(let i=0;i<3&&moves.length<count;i++)moves.push(Math.floor(group/(32768**i))%32768);
    if(length>CHUNK){
      const key=JSON.stringify([title,table,hunter,playTable,...q.slice(0,12),...members]);
      let entry=this.chunks.get(sender);
      if (entry && entry.id===id && entry.revision>revision)return null;
      if (!entry||entry.key!==key){entry={id,revision,key,parts:new Map()};this.chunks.set(sender,entry)}
      entry.parts.set(offset,moves);
      if(entry.parts.size!==Math.ceil(length/CHUNK))return null;
      moves=[];
      for(let i=0;i<length;i+=CHUNK)moves.push(...entry.parts.get(i)!);
    }
    this.clear(sender);
    const r:ClubRoom={id:String(id),host:sender,title,revision,game,max,phase,started,players:seats.slice(0,np),
      ...(table?{table}:{}),spectators:seats.slice(np),state:null,resultCode,result:'',updated:Date.now(),moves};
    // 술래 · 고른 탁자(v1.170.0). 칸이 없으면 앞 버전과 같다(방장이 술래, 방의 탁자).
    if(game==='freeze'&&phase!=='waiting'&&hunter&&hunter<np)r.hunter=seats[hunter].id;
    if(game==='freeze'&&phase!=='waiting'&&tricks)r.tricks=true;
    if(game!=='freeze'&&phase!=='waiting'&&!table&&playTable)r.playTable=playTable;
    if(isCardGame(game)){
      if(phase!=='waiting'&&resultCode!==3){
        if(np<minPlayers(game)||!seed)return null;
        const previous=before?.started===started?before:undefined;
        if(previous&&(previous.moves.some((v,i)=>moves[i]!==v)||
          previous.players.some((player,i)=>player.id!==r.players[i]?.id)))return null;
        const cards=replayCards(game,np,seed,moves,previous?.cards);
        if(!cards||(phase==='result')!==(cards.winners!==null))return null;
        r.cards=cards;
      }else if(length||seed)return null;
    }else if(game!=='freeze' && phase!=='waiting' && resultCode!==3){
      if(np!==2)return null;
      // 기보는 매 착수마다 기존 규칙을 통과해야 한다. 누락된 판도 첫 수부터 다시 만들 수 있다.
      const continuing = before && before.started===started && before.state;
      if (continuing && (continuing.seed!==seed||before.moves.some((v,i)=>v!==moves[i]))) return null;
      let state=continuing||createGame(game,2,seed);
      for(let i=state.ply;i<moves.length;i++){
        const code=moves[i];
        if (game==='chess' && code>=5*4096)return null;
        const next=applyAction(state,decodeMove(game,code));
        if(next===state)return null;
        state=next;
      }
      if ((phase==='result')!==(state.winners!==null))return null;
      r.state=state;
    }
    r.result=resultText(r);
    return r;
  }
}
