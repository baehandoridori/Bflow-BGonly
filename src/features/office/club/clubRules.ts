import {applyCard,botAction,deal,isCardGame,replayCards,type CardState} from '../cards/cardRules.ts';
import {chipsWaiting,gangAction,type GangState} from '../cards/gang.ts';
import { applyAction, chooseAction, createGame } from '../board/index.ts';
import type { GameAction, GameState } from '../board/types.ts';
import { officeClubTitle } from '../../../shared/officeLive.ts';

export const games = {
  gomoku: {name:'오목',max:2,hint:'다섯 알 잇기',color:'#ebc38a'},
  othello: {name:'오셀로',max:2,hint:'돌 뒤집기',color:'#76d7b0'},
  chess: {name:'체스',max:2,hint:'체크메이트',color:'#f5b5be'},
  gang: {name:'거지갱스터',max:6,hint:'(The Gang)',color:'#f1bd75'},
  regicide: {name:'치이카와사이드',max:4,hint:'(Regicide)',color:'#9ce2c2'},
  freeze: {name:'얼음땡',max:8,hint:'사무실 술래잡기',color:'#8ed4ff'},
};
export type ClubGame = keyof typeof games;
export const minPlayers = (game: ClubGame) => game==='gang' ? 3 : 2;
/**
 * 대기실에 한 줄 더 알리는 것. 얼음땡의 술래는 방장이 대기실에서 고른다(v1.170.0 — 한솔 결정 8: 방장 · 무작위 · 한 사람 지정).
 * 옛 앱(v1.169.0 이하)은 늘 방장이 술래라고 여기므로, 그런 앱이 낀 방은 방장이 술래로 남는다(clubNetwork 의 legacy).
 */
export const gameNotes: Partial<Record<ClubGame,string>> = { freeze:'술래는 방장이 정해요.' };
/** 술래 고르기: 방장 · 무작위 · 참가자 한 사람(그 사람의 id). */
export type HunterPick = 'host' | 'random' | string;
/** 옛 앱이 낀 방에서 술래를 고를 수 없는 까닭(names: 옛 앱을 쓰는 사람들). */
export const hunterLegacyNote = (names:readonly string[]) => names.join(', ')+' 님은 옛 버전 앱이라 이번 판은 방장이 술래예요.';
/** 얼음땡의 기믹(v1.177.0) — 대기실에서 읽는 짧은 안내. 하는 법은 판의 아래 안내 줄이 그때그때 알려 준다. */
export const freezeTricks: readonly (readonly [string,string])[] = [
  ['방구 가속','도망자는 한 판에 한 번 G로 뿡! 구름을 밟은 술래는 2초 동안 콜록거려요.'],
  ['변기','도망자는 변기 곁에서 G로 탈출해요. 술래가 얼음을 변기에 던져 넣으면 탈락이에요.'],
  ['얼음','술래는 G로 얼음을 밀 수 있어요. 나란히 붙은 얼음은 한 번에 줄줄이 풀려요.'],
  ['끝까지','잡히면 방구 유령이 되고, 마지막 10초에는 불이 꺼져요.'],
];
export const tricksLegacyNote = (names:readonly string[]) => names.join(', ')+' 님이 옛 버전 앱이라 이번 판은 기믹 없이 기본 규칙으로 해요.';
/** '게임 방법' 창의 끝에 모든 게임이 같은 문장으로 싣는 채팅 안내. */
export const CLUB_CHAT_NOTE = 'Enter로 보내는 채팅은 사무실 전체에 보여요.';
/** 방을 떠나는 단추의 이름: 방장이 떠나면 방이 닫히므로 '방 닫기'. 어디서 누르든 같은 이름과 같은 확인을 거친다. */
export const leaveWord = (r:Pick<ClubRoom,'host'>, id:string) => r.host===id ? '방 닫기' : '방 나가기';
/** '연습 상대와 바로 시작'의 사람 수(나 포함). 얼음땡은 정원을 따르되 정원이 더 커도 4명까지, 카드게임은 정원 그대로, 보드게임은 둘이다. */
export function practicePlayers(game:ClubGame, max:number) {
  const room = Math.min(games[game].max, Math.max(minPlayers(game), Math.trunc(max)||2));
  return game==='freeze' ? Math.min(4,room) : isCardGame(game) ? room : 2;
}
/** 얼음땡에서 이긴 쪽. 결과 글이 아니라 결과를 만든 곳(freezeOutcome)이 값으로 준다. */
export type FreezeWinner = 'hunter' | 'runners';
export const seatColors=['#ad98ff','#77d6bd','#f9b36e','#ee92b4','#91c8fc','#ffe187','#b7dc72','#ff7a77'];
/**
 * '이대로 좋아요'를 보낸 뒤에도 그때의 칩 그대로인 판이면 그 판을, 아니면 null. 이 단추는 여럿이 거의 같은 때에 누르므로, 먼저 닿은 남의 동의로
 * 수(ply)만 늘었으면 늦게 닿은 동의도 받는다. 칩이 움직였으면(since 가 올랐으면) 다시 눌러야 한다.
 */
export function agreeing(cards:CardState|undefined, cmd:{ply:number;action?:GameAction}):GangState|null {
  return cards?.id==='gang'&&cmd.action?.to===gangAction.ready&&chipsWaiting(cards)&&cards.since<=cmd.ply&&cmd.ply<=cards.ply ? cards : null;
}
/** walk: 게임판에서 뛰어다니는 그림 한 줄(walkSheet.ts). 이 PC 에서만 만들고 통로에는 싣지 않는다. */
export type Profile = { id: string; name: string; avatar?: string; walk?: string };
export type Member = Profile & { bot: boolean; offline?: boolean; officeId?: string };
export type ClubRoom = {
  id:string; title:string; game:ClubGame; max:number; players:Member[]; spectators:Member[]; host:string;
  phase:'waiting'|'play'|'result'; state:GameState|null; started:number; result:string; updated:number;
  cards?:CardState;
  table?:number;
  /** 얼음땡의 술래(v1.170.0). 없으면 방장이다 — 옛 앱의 방과 같다. 판이 시작될 때 정해지고 '다시 모이기'에서 지운다. */
  hunter?:string;
  /** 위쪽 메뉴로 연 방(table 이 없다)이 판을 시작할 때 고른 탁자(v1.170.0). '다시 모이기'에서 지운다. */
  playTable?:number;
  /** 얼음땡에 기믹(방구 가속 · 유령 · 정전 · 변기 …)이 있는 판(v1.177.0). 모두가 아는 앱일 때만 켠다. '다시 모이기'에서 지운다. */
  tricks?:boolean;
  revision:number; moves:number[]; resultCode:number;
};
export type RoomCommand =
  // hunter: 바로 시작하는 연습 판의 술래(얼음땡). playTable: 바로 시작하는 판이 앉을 탁자(table 이 없을 때).
  | {type:'create';title:string;game:ClubGame;max:number;quick?:boolean;table?:number;hunter?:HunterPick;playTable?:number}
  | {type:'bot'|'leave'|'join'|'spectate'|'reset';message?:string}
  // 방장만 한다. hunter 는 얼음땡의 술래, playTable 은 방에 탁자가 없을 때 앉을 탁자(둘 다 없어도 된다 — 앞 버전과 같다).
  // tricks: 얼음땡의 기믹(v1.177.0). settle 처럼 옛 앱이 낀 방에는 싣지 않는다.
  // settle: 거지갱스터에서 칩이 다 차도 바로 넘어가지 않고 바꿀 시간을 둔다(v1.175.0). 옛 앱이 낀 방에는 싣지 않는다.
  | {type:'start';message?:string;hunter?:HunterPick;playTable?:number;settle?:boolean;tricks?:boolean}
  // 얼음땡을 끝내는 것은 방장의 화면뿐이다(통로에는 결과 번호 1 · 2 만 실린다).
  | {type:'finish';winner:FreezeWinner}
  | {type:'play';ply:number;started:number;action?:GameAction};

export const randomId = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1;
export const isMember = (r:ClubRoom,id:string) => r.players.some(p=>p.id===id)||r.spectators.some(p=>p.id===id);
export const botOf = (slot:number):Member => ({id:'bot-'+slot,name:'연습 상대 '+slot,bot:true});
const fail = (error:string):never => {throw new Error(error)};
/**
 * 거지갱스터는 차례가 없어 여럿이 거의 같은 때에 칩으로 뛰어간다. 먼저 닿은 남의 수로 번호(ply)만 늘었고 내 칩과 내가 고른 칩이 그때 그대로면
 * 늦게 닿은 수도 받는다. 그사이 누가 그 칩을 집었거나 나를 밀어냈으면 다시 골라야 한다(먼저 닿은 사람이 임자다).
 */
function stillFits(r:ClubRoom, cmd:{ply:number;action?:GameAction}, seat:number):boolean {
  const s=r.cards, chip=cmd.action?.to??0;
  if (agreeing(s,cmd)) return true;
  if (s?.id!=='gang'||s.phase!=='chips'||chip<1||chip>s.players||cmd.ply<0||cmd.ply>=s.ply) return false;
  const was=replayCards('gang',s.players,s.seed,r.moves.slice(0,cmd.ply));
  if (was?.id!=='gang'||was.phase!=='chips'||was.round!==s.round||was.vaults+was.alarms!==s.vaults+s.alarms) return false;
  const old=was.chips[was.round], now=s.chips[s.round];
  return old[seat]===now[seat]&&old.indexOf(chip)===now.indexOf(chip);
}
export function encodeMove(a: GameAction): number {
  if (a.type === 'place' && Number.isInteger(a.to) && a.to >= 0 && a.to < 225) return a.to;
  if (a.type !== 'move' || !Number.isInteger(a.from) || !Number.isInteger(a.to) ||
    a.from! < 0 || a.from! > 63 || a.to < 0 || a.to > 63) return -1;
  const promotion = ['','q','r','b','n'].indexOf(a.promotion ?? '');
  return promotion < 0 ? -1 : a.to + a.from! * 64 + promotion * 4096;
}
export function decodeMove(game:ClubGame, code:number):GameAction {
  if (game !== 'chess') return {type:'place',to:code,label:''};
  const promotion = ([undefined,'q','r','b','n'] as const)[Math.floor(code/4096)];
  return {type:'move',from:Math.floor(code/64)%64,to:code%64,...(promotion?{promotion}:{}),label:''};
}
function addBot(r:ClubRoom) {
  if (r.phase!=='waiting'||r.players.length>=r.max) fail('빈 자리가 없어요.');
  let slot=1;
  while (r.players.some(p=>p.id==='bot-'+slot)) slot++;
  r.players.push(botOf(slot));
}
const isTable = (v:unknown):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<=2**32;
/** 고른 술래를 이 방의 사람 id 로. 무작위는 연습 상대까지 모두에서 고른다. 모르는 사람 · 방장이면 undefined(방장 — 통로에 싣지 않는다). */
export function pickHunter(r:Pick<ClubRoom,'players'|'host'>, pick?:HunterPick, roll:()=>number=randomId):string|undefined {
  const id = pick==='random' ? r.players[roll()%r.players.length]?.id : pick;
  return id && id!=='host' && id!==r.host && r.players.some(p=>p.id===id) ? id : undefined;
}
function start(r:ClubRoom, opts:{hunter?:HunterPick;playTable?:number;settle?:boolean;tricks?:boolean}={}) {
  if(r.phase!=='waiting' || r.players.length < minPlayers(r.game)) fail(minPlayers(r.game)+'명 이상 모여야 시작할 수 있어요.');
  if (r.players.some(p=>p.offline)) fail('참가자가 다시 연결되면 시작할 수 있어요.');
  delete r.hunter; delete r.playTable; delete r.tricks;
  if(r.game==='freeze'&&opts.tricks)r.tricks=true;
  const hunter = r.game==='freeze' ? pickHunter(r,opts.hunter) : undefined;
  if(hunter)r.hunter=hunter;
  if(r.game!=='freeze' && !r.table && isTable(opts.playTable))r.playTable=opts.playTable;
  r.phase='play';
  r.started=Math.max(Date.now(),r.started+1);
  r.result='';
  r.resultCode=0;
  r.moves=[];
  r.cards=undefined;
  if(isCardGame(r.game)) {
    r.cards=deal(r.game,r.players.length,randomId());
    r.state=null;
    // 첫 수로 넣어 모두가 같은 규칙으로 재생한다(통로의 모양은 그대로다).
    if(r.game==='gang'&&opts.settle){r.cards=applyCard(r.cards,0,gangAction.wait);r.moves=[gangAction.wait]}
  }else r.state=r.game==='freeze'?null:createGame(r.game,r.players.length,randomId());
}
export function newRoom(cmd:Extract<RoomCommand,{type:'create'}>, actor:Member):ClubRoom {
  const title = officeClubTitle(cmd.title);
  if (!title) fail('방 제목을 입력해 주세요.');
  if (!Object.prototype.hasOwnProperty.call(games,cmd.game)) fail('지원하지 않는 게임이에요.');
  const r:ClubRoom={
    id:String(randomId()),title,game:cmd.game,max:Math.min(games[cmd.game].max,Math.max(minPlayers(cmd.game),Math.trunc(cmd.max)||2)),
    host:actor.id,players:[actor],spectators:[],phase:'waiting',state:null,started:0,result:'',updated:Date.now(),
    revision:1,moves:[],resultCode:0,
  };
  if(cmd.game!=='freeze' && cmd.table && Number.isSafeInteger(cmd.table) && cmd.table>0 && cmd.table<=2**32)r.table=cmd.table;
  if(cmd.quick){
    const players=practicePlayers(cmd.game,r.max);
    while(r.players.length<players)addBot(r);
    start(r,{hunter:cmd.hunter,playTable:cmd.playTable,settle:true,tricks:true});
  }
  return r;
}
export function resultText(r:ClubRoom) {
  switch(r.resultCode) {
    case 1: return '술래 승리! 더 달릴 수 있는 도망자가 없어요.';
    case 2: return '도망자 승리! 끝까지 살아남았어요.';
    case 3: return '참가자가 나가서 게임을 마쳤어요.';
    default: {
      if(r.cards?.winners)return r.cards.winners.length?'함께 승리했어요!':'패배 · 다음 판에 다시 도전해요.';
      const won=r.state?.winners;
      return !won?'':won.length ? won.map(i=>r.players[i].name).join(' · ')+' 승리!' : '무승부';
    }
  }
}

/** 방장 한 곳에서 순서대로 처리한다. 원격에서 임의의 상태나 좌석, 봇 명령은 받지 않는다. */
export function changeRoom(current:ClubRoom, cmd:RoomCommand, actor:Member): ClubRoom | null {
  const r={...current,players:[...current.players],spectators:[...current.spectators]};
  const host = actor.id === r.host;
  if (cmd.type==='join' || cmd.type==='spectate') {
    if (isMember(r,actor.id)) fail('이미 이 방에 있어요.');
    if (cmd.type==='join') {
      if(r.phase!=='waiting'||r.players.length>=r.max) fail('지금은 참가할 수 없어요.');
      r.players.push(actor);
    } else {
      if(r.game==='freeze'||r.phase!=='play'||r.spectators.length>=36) fail('지금은 관전할 수 없어요.');
      r.spectators.push(actor);
    }
  } else if (!isMember(r,actor.id)) fail('먼저 방에 참가해 주세요.');
  else if(cmd.type==='leave'){
    if(host) return null;
    const player = r.players.some(p=>p.id===actor.id);
    r.spectators=r.spectators.filter(p=>p.id!==actor.id);
    if(player){
      r.players=r.players.filter(p=>p.id!==actor.id);
      if(r.phase!=='waiting'){
        r.phase='result';r.resultCode=3;r.state=null;r.cards=undefined;r.moves=[];r.result=resultText(r);
      }
    }
  } else if(cmd.type==='play' && r.cards) {
    const s=r.cards;
    const seat=r.players.findIndex(p=>p.id===actor.id&&!p.bot);
    if(r.phase!=='play'||r.started!==cmd.started||(s.ply!==cmd.ply&&!(seat>=0&&stillFits(r,cmd,seat))))return current;
    if(seat<0 || (!cmd.action&&!host))return fail('참가자만 카드를 낼 수 있어요.');
    const action=cmd.action?{seat,code:cmd.action.to}:botAction(s,r.players);
    if(!action)return current;
    const next=applyCard(s,action.seat,action.code);
    if(next===s||next.ply!==s.ply+1)return fail('지금은 그렇게 할 수 없어요.');
    r.cards=next;
    r.moves=[...r.moves,action.seat*4096+action.code];
    if(next.winners!==null){r.phase='result';r.result=resultText(r)}
  } else if(cmd.type==='play') {
    const s = r.state;
    if (!s || r.phase!=='play' || s.ply!==cmd.ply || r.started!==cmd.started) return current;
    const who=r.players[s.turn];
    if (!who || (who.bot ? !host||!!cmd.action : who.id!==actor.id||!cmd.action)) fail('차례를 기다려 주세요.');
    const move=cmd.action??chooseAction(s);
    if(!move) return current;
    const next = applyAction(s,move);
    if(next===s||!next.last) return fail('여기에는 놓을 수 없어요.');
    r.moves=[...r.moves,encodeMove(next.last)];
    r.state=next;
    if(next.winners!==null) {r.phase='result';r.result=resultText(r)}
  } else if(!host) fail('방장만 할 수 있어요.');
  else if(cmd.type==='bot'){
    if (cmd.message) {
      if (r.phase!=='waiting') fail('이미 게임이 시작됐어요.');
      r.players=r.players.filter(p=>!p.bot||p.id!==cmd.message);
    } else addBot(r);
  } else if(cmd.type==='start') start(r,{hunter:cmd.hunter,playTable:cmd.playTable,settle:cmd.settle,tricks:cmd.tricks});
  else if(cmd.type==='reset') {
    if(r.phase!=='result') fail('게임이 끝나면 다시 시작할 수 있어요.');
    r.phase='waiting';r.result='';r.resultCode=0;r.state=null;r.cards=undefined;r.moves=[];r.spectators=[];
    delete r.hunter;delete r.playTable;delete r.tricks;
    r.players=r.players.filter(p=>!p.offline);
  } else if(cmd.type==='finish' && r.game==='freeze' && r.phase==='play' && (cmd.winner==='hunter'||cmd.winner==='runners')){
    // 이긴 쪽은 결과 글의 앞머리가 아니라 값으로 받는다. 화면의 글은 모두가 같은 번호로 다시 만든다(자세한 글은 싣지 않는다).
    r.phase='result';r.resultCode=cmd.winner==='hunter'?1:2;r.result=resultText(r);
  } else fail('지금은 할 수 없는 동작이에요.');
  r.updated=Date.now();
  r.revision++;
  return r;
}
