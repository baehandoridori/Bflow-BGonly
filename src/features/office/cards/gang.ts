import { randomSource, shuffled } from '../board/types.ts';
import type { CardBase } from './cardTypes.ts';

export const chipColor = ['흰색', '노랑', '주황', '빨강'];
export const variant = ['기본', '고급', '프로', '전설'];
export const variantInfo = [
  '네 색 칩으로 패의 순서를 맞춰요.',
  '금고를 열면 다음 판에 도전 카드, 실패하면 전문가 카드가 나와요.',
  '고급 규칙에 도전 카드 한 장이 끝까지 더 붙어요.',
  '항상 도전 카드 두 장, 전문가 없이 경보 두 번이면 끝나요.',
];
export const ranks = ['하이 카드', '원 페어', '투 페어', '트리플', '스트레이트', '플러시', '풀 하우스', '포 카드', '스트레이트 플러시', '로열 플러시'];
export const face = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const challenges = [
  ['', ''],
  ['해병대식 빠른 진입', '흰 칩을 건너뛰고 노란 칩부터 시작해요.'],
  ['소음감지센서', '처음 세 라운드에서는 1번 칩을 가져가면 바꿀 수 없어요.'],
  ['동작감지센서', '첫 공용 카드 세 장에 J, Q, K가 있으면 흰색 1번이 손패를 새로 받아요.'],
  ['각막 인식', '마지막 패를 열기 전에 최고 빨간 칩 보유자의 손패 중 숫자 하나를 맞혀야 해요.'],
  ['해병대 식 역돌격', '주황 칩을 건너뛰고 공용 카드 두 장을 한 번에 열어요.'],
  ['환풍구', '처음 세 라운드에서는 가장 큰 칩을 가져가면 바꿀 수 없어요.'],
  ['레이저', '첫 공용 카드 세 장에 J, Q, K가 없으면 최고 흰 칩 보유자가 손패를 새로 받아요.'],
  ['정전사태', '이전 라운드의 칩은 치워요. 누가 어떤 칩을 골랐는지 기억하세요.'],
  ['지문 인식기', '마지막 패를 열기 전에 최고 빨간 칩 보유자의 족보를 맞혀야 해요.'],
  ['감시카메라', '한 명당 손패 세 장을 받아요. 공용 카드와 합쳐 가장 좋은 다섯 장을 써요.'],
];
export const experts = [
  ['', ''],
  ['정보원', '다른 한 사람에게 내 카드 한 장을 몰래 보여 줘요.'],
  ['트럭운전수', '한 사람이 지금 자신의 족보를 알려요.'],
  ['금융투자자', '각자 손패의 J, Q, K가 몇 장인지 알려요.'],
  ['설계자', '한 사람이 지정한 숫자를 손에 몇 장 가지고 있는지 알려요.'],
  ['해킹 천재', '한 장 더 받고 한 장을 버려요. 새로 받은 카드를 버려도 돼요.'],
  ['조율자', '모두 한 장씩 골라 동시에 왼쪽 사람에게 건네요.'],
  ['잭슨', '내 카드 한 장을 무늬가 없는 J로 바꿔요.'],
  ['수학 영재', '손패의 합을 알려요. J, Q, K는 10이고 A는 11이에요.'],
  ['금융사기꾼', '모두 손패를 본 다음, 나눠 준 카드만 섞어서 다시 나눠요.'],
  ['보디빌더', '같은 족보를 가진 사람들 중 내 패가 가장 강해져요.'],
];
export const gangRules = [
  '거지 팀이 세 곳의 금고를 차례로 모두 열면 함께 이겨요. 경보가 세 번 울리면 실패해요.',
  '각자 손패 두 장을 받아요. 패의 내용이나 힌트를 채팅으로 말하지 말고 칩으로만 신호를 주세요.',
  '약하면 1번, 강할수록 큰 번호를 골라요. 순서 없이 남의 칩도 가져올 수 있고 내 칩을 다시 누르면 내려놓아요. 전원이 하나씩 가지면 10초를 세고, 그사이에는 마음을 바꿀 수 있어요. 모두 \'이대로 좋아요\'를 누르면 바로 넘어가요. 방향키 ← → 로도 옮기고 ↓ 로 내려와요. 이 10초 동안 G 를 누르면 한 판에 한 번 긴장 방구가 나와요(카드만 뿌예질 뿐 도움은 안 돼요).',
  '흰색 → 노랑 → 주황 → 빨강 순서로 공용 카드가 0장, 3장, 4장, 5장씩 보여요.',
  '손패를 꼭 쓰지 않아도 돼요. 전체 카드 중 가장 강한 다섯 장을 봐요. 빨간 칩 1번부터 자기 패를 자기가 뒤집어요. 5초 동안 안 누르면 저절로 뒤집혀요. 앞사람보다 강하거나 같아야 성공이에요.',
  '약한 순서 · ' + ranks.join(' → '),
  '같은 족보라면 조합을 만든 숫자부터, 남는 숫자는 큰 순서대로 비교해요. A는 가장 높지만 A 2 3 4 5도 돼요. 무늬는 순위에 영향이 없어요.',
  '첫 칩을 누르기 전 방장이 난이도를 고를 수 있어요. 전문가의 도움은 팀과 의논해 한 번만 사용해요. 추리할 때 최고 칩 보유자는 답을 알려 줄 수 없어요.',
];

// 0~51은 공용 카드 그림의 순서. 54는 플러시에 쓸 수 없는 잭슨 카드다.
const jack = 54;
const rankOf = (card: number) => card === jack ? 11 : card % 13 === 0 ? 14 : card % 13 + 1;
const isFace = (c: number) => rankOf(c) >= 11 && rankOf(c) <= 13;
const sequence = (n: number) => Array.from({length:n}, (_, i) => i);
const highStraight = (values: number[]) => {
  let mask = 0;
  for (const v of values) mask |= 1 << v;
  if (mask & (1 << 14)) mask |= 2;
  for (let v=14; v>=5; v--) if (((mask >> (v-4)) & 31) === 31) return v;
  return 0;
};

export type HandRank = { kind:number; key:number; values:number[] };
// 족보 → 보디빌더 여부 → 최대 다섯 개의 동점 판정 숫자를 차례로 비교한다.
export function gangRank(cards: number[], muscle=false):HandRank {
  const values = cards.map(rankOf).sort((a,b)=>b-a);
  const count = Array<number>(15).fill(0);
  const suits:number[][] = [[],[],[],[]];
  for (const c of cards) {
    const v=rankOf(c);
    count[v]++;
    if (c!==jack) suits[Math.floor(c/13)].push(v);
  }
  function score(kind:number, tiebreak:number[]) {
    const digits=tiebreak.slice(0,5);
    let key=kind*2+Number(muscle);
    for (let i=0;i<5;i++) key=key*16+(digits[i]??0);
    return {kind,key,values:digits};
  }
  const flush = suits.find(s=>s.length>=5);
  if (flush) {
    const high=highStraight(flush);
    if (high) return score(high===14?9:8,[high]);
  }
  const groups=Array.from(new Set(values));
  const four=groups.find(v=>count[v]>=4);
  if (four) return score(7,[four,values.find(v=>v!==four||count[v]===5)??0]);
  const triple=groups.find(v=>count[v]>=3);
  const pairs=groups.filter(v=>count[v]>=2);
  const full=pairs.find(v=>v!==triple);
  if (triple && full) return score(6,[triple,full]);
  if (flush) return score(5,flush.sort((a,b)=>b-a));
  const straight=highStraight(values);
  if (straight) return score(4,[straight]);
  if (triple) return score(3,[triple,...groups.filter(v=>v!==triple).slice(0,2)]);
  if (pairs.length>=2) return score(2,[pairs[0],pairs[1],groups.find(v=>v!==pairs[0]&&v!==pairs[1])??0]);
  if (pairs.length) return score(1,[pairs[0],...groups.filter(v=>v!==pairs[0]).slice(0,3)]);
  return score(0,values);
}

/** 가진 카드 가운데 족보를 이루는 가장 강한 다섯 장(다섯 장이 안 되면 모두). 관전 화면이 '지금 이 사람의 패'로 보여 준다. */
export function bestFive(cards:number[]):number[] {
  if (cards.length<=5) return cards.slice();
  let best=cards.slice(0,5), top=-1;
  const pick=(from:number,held:number[])=>{
    if (held.length===5) {
      const key=gangRank(held).key;
      if (key>top) {top=key;best=held}
      return;
    }
    for (let i=from;i<=cards.length-(5-held.length);i++) pick(i+1,[...held,cards[i]]);
  };
  pick(0,[]);
  return best;
}

export type GangState = CardBase<'gang'> & {
  mode:number; firstTaken:boolean; phase:'chips'|'exchange'|'discard'|'reveal'|'report';
  vaults:number; alarms:number; round:number;
  hands:number[][]; community:number[]; deck:number[];
  chips:number[][]; revealed:number; reason:string;
  challenges:number[]; expert:number; used:boolean; picks:number[];
  clues:string[]; secret:{from:number; to:number; card:number}|null; muscle:number;
  guessedValue:number; guessedKind:number;
  /** 칩이 다 차도 바로 넘어가지 않고 방장의 '정하기'(settle)를 기다린다(v1.175.0). 옛 앱이 낀 판은 거짓이라 예전처럼 바로 넘어간다. */
  wait:boolean;
  /** 기다리는 동안 '이대로 좋아요'를 누른 사람. 칩이 하나라도 움직이면 모두 지운다. */
  ready:boolean[];
  /** 바꿀 시간을 처음부터 다시 센 수의 번호(ply): 칩이 새로 다 찼거나, 전문가의 도움으로 새 정보가 나온 때. */
  since:number;
  /** 사람마다 패를 뒤집었더니 앞사람보다 약했던 횟수. 지는 장면에서 가장 많이 틀린 사람이 마지막까지 버틴다. */
  wrong:number[];
};
/** 모두 칩을 가진 뒤 바꿀 수 있는 시간. 방장의 화면이 재고 끝나면 settle 을 보낸다. */
export const GANG_WAIT = 10_000;
/** 칩이 모두 정해져 넘어가기를 기다리는 중. */
export const chipsWaiting = (s:GangState) => s.wait && !s.winners && s.phase==='chips' && s.chips[s.round].every(v=>v>0);
/** 기다림 한 번의 이름: 같은 이름이면 같은 10초다('이대로 좋아요'를 눌러도 처음부터 다시 세지 않는다). */
export const waitKey = (s:GangState) => chipsWaiting(s) ? 'p'+s.since : '';
const restartWait = (s:GangState) => {s.since=s.ply;s.ready.fill(false)};
export const alarmLimit = (s:GangState)=> s.mode===3?2:3;
/** 다음 경보면 끝난다: 보통은 두 번째 경보부터, 두 번이면 끝나는 '전설'은 첫 경보부터. 화면 가장자리에 경찰 불빛이 돈다. */
export const policeNear = (s:GangState) => !s.winners && s.alarms>=alarmLimit(s)-1;
/** 지금 털고 있는(방금 연) 금고: 0 · 1 · 2. */
export const vaultSite = (s:GangState) => Math.min(2,s.vaults-Number(s.phase==='report'&&!s.reason));
/** 끌려갈 때 마지막까지 버티는 사람: 가장 많이 틀린 사람. 같으면 이번에 틀린 사람, 아무도 틀리지 않았으면 가장 큰 칩을 든 사람. */
export function lastToGo(s:GangState):number {
  const most=Math.max(...s.wrong), order=inOrder(s);
  if (!most) return order[s.players-1];
  const worst=order.filter(p=>s.wrong[p]===most);
  return worst.find(p=>{const i=order.indexOf(p);return i>0&&handRank(s,p).key<handRank(s,order[i-1]).key}) ?? worst[0];
}
export const chipHeld = (s:GangState, seat:number) => s.chips[s.round][seat];
export const chipLocked = (s:GangState, value:number) => s.round<3 &&
  ((value===1 && s.challenges.includes(2)) || (value===s.players && s.challenges.includes(6)));
export const inOrder = (s:GangState) => sequence(s.players).sort((a,b)=>s.chips[3][a]-s.chips[3][b]);
export const handRank = (s:GangState,seat:number) => gangRank([...s.hands[seat], ...s.community], s.muscle===seat);
export const canChooseMode = (s:GangState)=>!s.firstTaken && s.vaults+s.alarms===0 && s.phase==='chips' && s.round===0;
export const needsGuess = (s:GangState) => s.phase==='reveal' && s.revealed===s.players-1 &&
  ((s.challenges.includes(4)&&s.guessedValue<0)||(s.challenges.includes(9)&&s.guessedKind<0));

// 버튼의 번호만 전송한다. 좌석은 방장이 확인하고 난수는 기존 기보와 같은 방식으로 재생한다.
export const gangAction = {
  mode:10, flip:20, next:21, draw:22, use:23, exchange:30, replace:40,
  inform:50, count:80, guessValue:100, guessKind:120,
  /** v1.175.0 — 옛 앱은 이 셋을 모른다. 그래서 옛 앱이 낀 판에는 wait 를 보내지 않고(clubRules 의 start), 나머지 둘은 wait 없이는 거절된다. */
  wait:24, settle:25, ready:26,
} as const;

function chooseModifiers(s:GangState, won:boolean) {
  const round=s.vaults+s.alarms;
  const random=randomSource(s.seed ^ 0x18021fea);
  const challenge=shuffled(sequence(9).map(i=>i+2),random);
  const experts=shuffled(sequence(10).map(i=>i+1),random);
  s.challenges=[]; s.expert=0;
  if (s.mode===0) return;
  if (s.mode===3) {
    const fixed=challenge.slice(0,2);
    for(let i=0;i<round;i++) fixed[Number(fixed[1]<fixed[0])]=challenge[i+2];
    s.challenges=fixed;
    return;
  }
  if (s.mode===2) s.challenges.push(challenge[0]);
  if (!round) return;
  if (won) s.challenges.push(s.mode===1?s.vaults:challenge[s.vaults]);
  else s.expert=s.mode===1?s.alarms:experts[s.alarms-1];
}

function deal(s:GangState, won:boolean) {
  chooseModifiers(s,won);
  s.turn=-1;
  s.phase='chips';
  s.message='약한 패는 1번, 강할수록 더 큰 칩을 골라요.';
  s.round=0;
  s.used=false;
  s.revealed=0;
  s.reason='';
  s.guessedKind=-1;
  s.guessedValue=-1;
  s.community=[];
  s.muscle=-1;
  s.secret=null;
  s.clues=Array(s.players).fill('');
  s.ready=Array(s.players).fill(false);
  s.picks=Array(s.players).fill(-1);
  s.chips=sequence(4).map(()=>Array(s.players).fill(0));
  s.deck=shuffled(sequence(52),randomSource(s.seed ^ Math.imul(1+s.vaults+s.alarms,0x55da31b3)));
  s.hands=sequence(s.players).map(()=>s.deck.splice(0,2));
  if(s.challenges.includes(10)) for(const hand of s.hands)hand.push(s.deck.shift()!);
  if(s.expert===3||s.expert===8) {
    s.used=true;
    const math=(card:number)=>rankOf(card)===14?11:Math.min(10,rankOf(card));
    s.clues=s.hands.map(h=>s.expert===3?'그림 '+h.filter(isFace).length+'장':'합 '+h.reduce((a,c)=>a+math(c),0));
  }
  if(s.expert===6||s.expert===9) {
    s.phase='exchange';
    s.message=experts[s.expert][1];
  }
  if(s.challenges.includes(1)) advance(s);
  return s;
}

export function createGang(players:number,seed:number):GangState {
  if (!Number.isInteger(players)||players<3||players>6) throw new RangeError('거지갱스터는 3~6명이 함께해요.');
  return deal({
    id:'gang',players,seed:seed>>>0,turn:-1,ply:0,winners:null,message:'',
    mode:0,firstTaken:false,
    vaults:0,alarms:0,phase:'chips',round:0,hands:[],community:[],deck:[],chips:[],revealed:0,reason:'',
    challenges:[],expert:0,used:false,picks:[],clues:[],secret:null,muscle:-1,guessedKind:-1,guessedValue:-1,
    wait:false,ready:[],since:0,wrong:Array(players).fill(0),
  },false);
}

function advance(s:GangState) {
  s.ready.fill(false);
  if (s.round===3) {
    s.phase='reveal';
    s.message='빨간 칩 1번부터 차례로 패를 뒤집어요.';
    return;
  }
  s.round++;
  if (s.round===2&&s.challenges.includes(5)) s.round++;
  const draw=s.round+2-s.community.length;
  s.community.push(...s.deck.splice(0,draw));
  s.message='공용 카드 '+draw+'장 공개! '+chipColor[s.round]+' 칩을 골라요.';
  if (s.round===1) {
    // 사용자 규칙서 17쪽의 레이저는 카드 그림과 설명이 달라 상세 설명(그림패가 없을 때)을 따른다.
    const hasFace=s.community.some(isFace);
    const owner=s.chips[0].indexOf(hasFace?1:s.players);
    if (owner>=0 && s.challenges.includes(hasFace?3:7)) {
      s.hands[owner]=s.deck.splice(0,s.hands[owner].length);
      s.message=challenges[hasFace?3:7][0]+' 발동 · {'+owner+'}의 손패를 바꿨어요.';
    }
  }
  if (s.challenges.includes(8)) for (let i=0;i<s.round;i++) s.chips[i].fill(0);
}

function chooseChip(s:GangState,seat:number,value:number) {
  const row=s.chips[s.round], current=row[seat], other=row.indexOf(value);
  if (chipLocked(s,current) || (other>=0&&chipLocked(s,value))) return false;
  // 내 칩을 누르면 반납한다. 다른 칩을 고르면 기존 칩은 중앙에 돌려놓는다.
  s.firstTaken=true;
  if (other>=0) row[other]=0;
  if (other!==seat) row[seat]=value;
  restartWait(s);
  s.message=other===seat?'칩을 내려놨어요.':'모두 칩을 가지면 다음 단계로 넘어가요.';
  if (row.every(v=>v>0)) {
    if (s.wait) s.message='모두 골랐어요! 넘어가기 전까지 칩을 바꿀 수 있어요.';
    else advance(s);
  }
  return true;
}

function exchange(s:GangState,seat:number,code:number) {
  const index=code-gangAction.exchange;
  if (index<0||index>=s.hands[seat].length||s.picks[seat]!==-1||(s.expert===9&&index!==0)) return false;
  s.picks[seat]=index;
  if (s.picks.includes(-1)) return true;
  if (s.expert===6) {
    const chosen=s.hands.map((hand,i)=>hand[s.picks[i]]);
    s.hands.forEach((hand,i)=>{hand[s.picks[i]]=chosen[(i+s.players-1)%s.players]});
  } else {
    const mixed=shuffled(s.hands.flat(),randomSource(s.seed ^ 0x77c0a2a9 ^ s.alarms));
    s.hands=s.hands.map(hand=>mixed.splice(0,hand.length));
  }
  s.phase='chips'; s.used=true;
  s.message='카드를 다시 나눴어요. 바뀐 손패를 확인하세요.';
  return true;
}

function specialist(s:GangState,seat:number,code:number) {
  if (s.used || !s.expert) return false;
  const hand=s.hands[seat];
  if (s.expert===1) {
    const pick = code-gangAction.inform, to=Math.floor(pick/4), index=pick%4;
    if (to<0||to===seat||to>=s.players||index>=hand.length) return false;
    s.secret={from:seat,to,card:hand[index]};
  } else if (s.expert===2&&code===gangAction.use) {
    s.clues[seat]=ranks[handRank(s,seat).kind];
  } else if (s.expert===4) {
    const rank=code-gangAction.count;
    if (rank<2||rank>14) return false;
    s.clues[seat]=face[rank]+' × '+hand.filter(c=>rankOf(c)===rank).length;
  } else if (s.expert===5&&code===gangAction.draw) {
    hand.push(s.deck.shift()!);
    s.turn=seat;
    s.phase='discard';
    s.message='해킹 천재가 카드를 한 장 버리고 있어요.';
  } else if (s.expert===7) {
    const index=code-gangAction.replace;
    if (index<0||index>=hand.length) return false;
    hand[index]=jack;
  } else if (s.expert===10&&code===gangAction.use) {
    s.muscle=seat; s.clues[seat]='보디빌더';
  } else return false;
  s.used=true;
  if (s.phase!=='discard') s.message='{'+seat+'} · '+experts[s.expert][0]+'의 도움을 받았어요.';
  restartWait(s);
  return true;
}

function showdown(s:GangState,seat:number,code:number) {
  const order=inOrder(s);
  const last=order[s.players-1];
  const top=s.hands[last];
  if (needsGuess(s)) {
    if (seat===last) return false;
    if (s.challenges.includes(4) && s.guessedValue===-1) {
      const v=code-gangAction.guessValue;
      if (v<2||v>14) return false;
      s.guessedValue=v;
    } else {
      const kind=code-gangAction.guessKind;
      if (kind<0||kind>=ranks.length) return false;
      s.guessedKind=kind;
    }
    s.message=needsGuess(s)?'다음 단서도 맞혀 보세요.':'추리 완료! 마지막 손패를 열어 보세요.';
    return true;
  }
  if (code!==gangAction.flip) return false;
  s.revealed++;
  if (s.revealed<s.players) {
    if (needsGuess(s)) s.message='가장 큰 빨간 칩을 가진 사람은 힌트를 줄 수 없어요.';
    return true;
  }
  const results=order.map(p=>handRank(s,p));
  const error=results.findIndex((r,i)=>i>0 && r.key<results[i-1].key);
  if (error>=0) s.wrong[order[error]]++;
  if (error>=0) s.reason=error+'번보다 '+(error+1)+'번 패가 더 약해요.';
  else if(s.guessedValue>=0&&!top.some(c=>rankOf(c)===s.guessedValue)) s.reason='각막 인식 실패 · 손패에 '+face[s.guessedValue]+'가 없어요.';
  else if(s.guessedKind>=0&&results[s.players-1].kind!==s.guessedKind) s.reason='지문 인식 실패 · '+ranks[s.guessedKind]+' 예측이 빗나갔어요.';
  if (s.reason) s.alarms++;
  else s.vaults++;
  s.phase='report';
  s.turn=0;
  if (s.vaults===3) s.winners=sequence(s.players);
  if (s.alarms===alarmLimit(s)) s.winners=[];
  s.message=s.winners ? s.winners.length?'거지 팀 승리! 금고 세 개를 열었어요.':'거지 팀 패배 · 경보가 모두 울렸어요.' :
    s.reason?'경보 발생! '+s.reason:'금고를 열었어요! 빨간 칩 순서가 맞았어요.';
  return true;
}

export function playGang(state:GangState, seat:number, code:number):GangState {
  if (state.winners||!Number.isInteger(seat)||seat<0||seat>=state.players||
      !Number.isInteger(code)||code<1||code>4095||(state.turn>=0&&state.turn!==seat)) return state;
  const s: GangState={...state, ply:state.ply+1, chips:state.chips.map(row=>row.slice()), hands:state.hands.map(h=>h.slice()),
    deck:state.deck.slice(),community:state.community.slice(),picks:state.picks.slice(),clues:state.clues.slice(),ready:state.ready.slice(),wrong:state.wrong.slice()};
  if (code===gangAction.wait) {
    // 판을 시작할 때 방장이 맨 먼저 한 번 넣는다.
    if (state.wait||state.ply||seat!==0) return state;
    s.wait=true;
    return s;
  }
  if (s.phase==='report') return code===gangAction.next?deal(s,!s.reason):state;
  if (s.phase==='reveal') return showdown(s,seat,code)?s:state;
  if (s.phase==='exchange') return exchange(s,seat,code)?s:state;
  if (s.phase==='discard') {
    const index=code-gangAction.replace;
    if (index<0||index>=s.hands[seat].length) return state;
    s.hands[seat].splice(index,1);
    s.phase='chips'; s.turn=-1; s.message='카드를 버렸어요. 칩을 계속 골라요.';
    restartWait(s);
    return s;
  }
  if (code===gangAction.settle||code===gangAction.ready) {
    if (!chipsWaiting(s)) return state;
    if (code===gangAction.ready) {
      if (s.ready[seat]) return state;
      s.ready[seat]=true;
    } else if (seat===0) advance(s);
    else return state;
    return s;
  }
  const selection=code-gangAction.mode;
  if (selection>=0&&selection<variant.length&&seat===0&&selection!==s.mode&&canChooseMode(s)) {
    s.mode=selection;
    return deal(s,false);
  }
  const ok=code<=s.players?chooseChip(s,seat,code):specialist(s,seat,code);
  return ok?s:state;
}

// 연습 상대는 자기 손패와 공개 카드만으로 다른 한 사람보다 강할 확률을 추정한다.
function estimate(s:GangState,seat:number) {
  const own=handRank(s,seat);
  const known=[...s.hands[seat],...s.community];
  const candidates=sequence(52).filter(c=>!known.includes(c));
  const rng=randomSource(s.seed ^ (seat+1)*33619 ^ (s.round+1)*78957 ^ (s.alarms+s.vaults)*14653);
  const count=s.challenges.includes(10)?3:2;
  let wins=0;
  for(let i=0;i<100;i++){
    const sample=s.community.slice();
    for(let j=0;j<count;j++) {
      const choice=j+rng(candidates.length-j);
      [candidates[choice],candidates[j]]=[candidates[j],candidates[choice]];
      sample.push(candidates[j]);
    }
    const other=gangRank(sample);
    wins+=own.key===other.key ? 0.5 : own.key>other.key ? 1 : 0;
  }
  return 1+Math.min(s.players-1,Math.floor(wins*s.players/100));
}

export function chooseGang(s:GangState, seat:number, players?:readonly {bot:boolean; offline?:boolean}[]):number|null {
  if (s.winners||seat<0||seat>=s.players||(s.turn>=0&&seat!==s.turn))return null;
  if (s.phase==='exchange') return s.picks[seat]===-1?gangAction.exchange:null;
  if (s.phase==='discard') return gangAction.replace;
  if (s.phase==='report') return gangAction.next;
  if (s.phase==='reveal') {
    if (needsGuess(s)) {
      if (s.chips[3][seat]===s.players)return null;
      // 마지막 칩을 들지 않은 실제 참가자가 있다면 답을 정할 시간을 보장한다.
      if (players?.some((p,i)=>!p.bot&&!p.offline&&s.chips[3][i]!==s.players))return null;
      if (s.challenges.includes(4)&&s.guessedValue<0) return gangAction.guessValue+14;
      return gangAction.guessKind+Math.min(9,gangRank(s.community).kind+1);
    }
    return null; // 각 패는 참가자가 버튼을 눌러 순서대로 공개한다.
  }
  if (chipHeld(s,seat)||canChooseMode(s)) return null;
  const free=sequence(s.players).map(i=>i+1).filter(v=>!s.chips[s.round].includes(v));
  const target=estimate(s,seat);
  return free.sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0]??null;
}
