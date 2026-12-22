import {GANG_WAIT,chipsWaiting,gangAction,inOrder,needsGuess,vaultSite,waitKey,type GangState} from './gang.ts';

/** 자기 패를 뒤집을 시간 · 결과를 보고 다음 금고로 넘어가기까지의 시간. */
export const GANG_FLIP = 5_000;
export const GANG_NEXT = 8_000;
/** 금고가 열리는 장면. 뒤의 금고일수록 문이 크고 오래 걸린다. 그만큼 다음 금고로 넘어가는 때도 늦춘다. */
export const GANG_OPEN = [3_000,4_000,5_400] as const;
export const GANG_ALARM = 3_000;
/** 마지막 장면: 이기면 줄지어 뛰어나가고, 지면 한 사람씩 경찰차에 실린다. */
export const finaleMs = (s:GangState) => s.winners?.length ? 3_900+s.players*420 : 5_200+s.players*600;
/** 승패 글자가 뜨기까지: 금고 · 경보 장면과 마지막 장면이 모두 지나간 뒤. */
export const gangEndMs = (s:GangState) => (s.reason?GANG_ALARM:GANG_OPEN[vaultSite(s)])+finaleMs(s);
/** '패를 열 시간!' 장면이 지나가는 동안은 첫 사람의 시간에서 뺀다. */
const FLIP_SCENE = 1_700;
/** 방장은 남의 화면이 0 을 본 조금 뒤에 대신 뒤집는다. 마지막 순간에 누른 사람의 수와 부딪히지 않게. */
const GRACE = 600;
/** 연습 상대나 연결이 끊긴 사람의 패는 오래 기다리지 않는다. */
const QUICK = 1_300;

/**
 * 거지갱스터의 기다림이 끝나는 때. 그 단계를 이 화면이 처음 본 때부터 센다 — 방장의 화면은 이것으로 넘기고, 나머지 화면은 이것으로 남은 초를
 * 보여 준다. 같은 기다림이면 처음부터 다시 세지 않는다.
 */
let now = {key:'', end:0};
function left(key:string,total:number) {
  if (now.key!==key) now={key,end:Date.now()+total};
  return Math.max(0,now.end-Date.now());
}
/** 칩을 바꿀 시간. 칩이 그대로면('이대로 좋아요'를 눌러도) 이어서 센다. */
export const gangWaitLeft = (s:GangState) => left(s.seed+waitKey(s),GANG_WAIT);

/** 지금 뒤집을 패의 주인. 뒤집을 때가 아니거나 추리가 먼저면 -1. */
export const flipOwner = (s:GangState) => s.phase==='reveal'&&!needsGuess(s)&&s.revealed<s.players ? inOrder(s)[s.revealed] : -1;
const heist = (s:GangState) => s.seed+'.'+(s.vaults+s.alarms);
export const gangFlipLeft = (s:GangState) => left(heist(s)+'f'+s.revealed,GANG_FLIP+(s.revealed?0:FLIP_SCENE));
export const gangNextLeft = (s:GangState) => left(heist(s)+'n',GANG_NEXT+(s.reason?0:GANG_OPEN[vaultSite(s)]-GANG_OPEN[0]));

/**
 * 방장의 화면이 대신 넘길 것: 칩을 바꿀 시간이 끝남 · 제때 뒤집지 않은 패 · 다음 금고. key 가 같은 동안은 같은 기다림이다.
 * 뒤집기와 다음 금고는 옛 앱도 아는 수라 옛 앱이 낀 판에서도 그대로 통한다.
 */
export function gangAuto(s:GangState,players:readonly {bot:boolean;offline?:boolean}[]):{key:string;code:number;ms:number}|null {
  if (s.winners) return null;
  if (chipsWaiting(s)) {
    const agreed=players.every((p,i)=>p.bot||p.offline||s.ready[i]);
    return {key:waitKey(s)+(agreed?'!':''),code:gangAction.settle,ms:agreed?450:gangWaitLeft(s)};
  }
  const owner=flipOwner(s);
  if (owner>=0) {
    const rest=gangFlipLeft(s), away=players[owner].bot||players[owner].offline;
    return {key:heist(s)+'f'+s.revealed+(away?'!':''),code:gangAction.flip,ms:away?Math.min(rest,QUICK+(s.revealed?0:FLIP_SCENE)):rest+GRACE};
  }
  return s.phase==='report' ? {key:heist(s)+'n',code:gangAction.next,ms:gangNextLeft(s)} : null;
}
