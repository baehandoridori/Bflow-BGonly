import {useEffect,useState,type CSSProperties} from 'react';
import {Check, ChevronDown, ChevronRight, ListOrdered, LockKeyhole, Siren, X} from 'lucide-react';
import {PlayingCard} from './PlayingCard';
import { SpectatorHands } from './SpectatorHands';
import {GangRanks} from './GangRanks';
import {GangShow} from './GangShow';
import {gangWaitLeft} from './gangWait';
import type {CardProps} from './cardTypes';
import {
  GANG_WAIT, alarmLimit, canChooseMode, challenges, chipColor, chipHeld, chipLocked, chipsWaiting, experts, face, gangAction as cmd,
  handRank, inOrder, needsGuess, ranks, targets, variant, variantInfo, waitKey, type GangState,
} from './gang';
import './gang.css';

type Props = CardProps<GangState>;

function Safe({open}:{open:boolean}) {
  return <svg className="gg-safe" viewBox="0 0 25 24" aria-hidden shapeRendering="crispEdges">
    <path fill="#141327" d="M2 1h21v2h2v17h-2v3h-4v-2H6v2H2v-3H0V3h2z"/>
    <path fill="#64627f" d="M2 2h20v2h1v15H2z"/>
    <path fill="#b2b4bd" d="M2 2h19v2H4v15H2z"/>
    <path fill="#28223a" d="M4 4h17v14H4z"/>
    {open?<><path fill="#ffbe50" d="M6 10h4v6H6zm5-3h5v9h-5zm6 5h2v4h-2z"/>
      <path fill="#fff7b0" d="M6 10h4v1H6zm5-3h5v1h-5zm6 5h2v1h-2zM4 4h2v2H4zm9-4h2v4h-2z"/></>:
    <><path fill="#545574" d="M5 5h15v12H5z"/><path fill="#161627" d="M9 8h5v1h1v5h-1v1H9v-1H8V9h1z"/>
      <path fill="#f4b75e" d="M10 8h3v2h2v3h-2v2h-3v-2H8v-3h2zM17 9h1v5h-1z"/>
      <path fill="#fff8ce" d="M10 8h3v1h-3zm0 2h2v2h-2z"/></>}
  </svg>;
}

function Pool({s}:{s:GangState}) {
  return <div className="gg-pool" aria-label="공용 카드">
    {Array.from({length:5},(_,i)=><PlayingCard key={i} card={s.community[i]??null} theme="gang"/>)}
  </div>;
}

/** 모두 칩을 고른 뒤의 바꿀 시간: 남은 초 · 줄어드는 띠 · '이대로 좋아요'. */
function Settle({state:s,seat,play}:Props) {
  const [left,setLeft]=useState(()=>gangWaitLeft(s));
  useEffect(()=>{
    const t=setInterval(()=>setLeft(gangWaitLeft(s)),200);
    return ()=>clearInterval(t);
  },[s]);
  const [from]=useState(left);
  const count=s.ready.filter(Boolean).length;
  return <div className="gg-settle" style={{'--from':from/GANG_WAIT,'--left':from+'ms'} as CSSProperties}>
    <b role="timer">{Math.ceil(left/1000)}</b>
    <span><strong>{seat<0?'곧 다음으로 넘어가요':'마음이 바뀌면 지금 바꾸세요!'}</strong>
      <i aria-hidden="true"/></span>
    {seat>=0&&<button type="button" className="gg-action" aria-disabled={s.ready[seat]||undefined} onClick={()=>{if(!s.ready[seat])play(cmd.ready)}}>
      <Check size={14}/>{s.ready[seat]?'동료를 기다려요':'이대로 좋아요'}{count>0&&' '+count}</button>}
  </div>;
}

function Chips(props:Props) {
  const {state:s,seat,play,names}=props;
  const row=s.chips[s.round], picking=seat>=0&&s.phase==='chips';
  const mine=seat>=0?chipHeld(s,seat):0;
  return <div className="gg-center">
    <div className="gg-progress" aria-label="현재 라운드">
      {chipColor.map((c,i)=><span key={c} data-color={i} aria-current={i===s.round?'step':undefined}><i/>{c}</span>)}
    </div>
    <Pool s={s}/>
    <div className="gg-chipline" role="group" aria-label={chipColor[s.round]+' 칩'}>
      {row.map((_,i)=>{
        const n=i+1,owner=row.indexOf(n),held=owner>=0,me=owner===seat&&held;
        const locked=(held&&chipLocked(s,n))||chipLocked(s,mine);
        const title=locked?'잠긴 칩':me?'칩 반납':held?names[owner]+'의 칩 가져오기':'칩 가져오기';
        const idle=!picking||locked;
        return <button key={n} type="button" aria-disabled={idle||undefined} data-color={s.round} className="gg-chip"
          aria-label={n+'번 '+title} aria-pressed={me} onClick={()=>{if(idle)return;play(n)}}>
          <span className="gg-token" key={owner}>{n}{chipLocked(s,n)&&<LockKeyhole aria-hidden size={13}/>}</span>
          <span className="gg-chip-name">{held?me?'나':names[owner]:n===1?'약함':n===s.players?'강함':'·'}</span>
        </button>;
      })}
    </div>
    {chipsWaiting(s)?<Settle {...props} key={waitKey(s)}/>:<p className="gg-hint">{seat<0?'지금은 관전 중이에요.':s.phase==='exchange'?'모두 고르면 동시에 바꿔요.':s.phase==='discard'?'해킹 천재가 카드를 고르고 있어요.':
      mine?chipLocked(s,mine)?'이번 칩은 잠겼어요.': '다른 칩을 가져오거나 내 칩을 눌러 반납해요.':'내 패가 약할수록 작은 칩을 골라요. 패는 비밀!'}</p>}
  </div>;
}

function Crew({state:s,seat,names}:Props) {
  return <aside className="gg-crew" aria-label="거지 팀의 칩 기록">
    <div className="gg-caption"><span>거지 팀</span><span>칩 기록</span></div>
    {names.map((name,i)=><div className="gg-member" data-me={i===seat} key={i}>
      <div><b title={name}>{i===seat?'나':name}</b>{s.clues[i]&&<small data-clue title={s.clues[i]}>{s.clues[i]}</small>}</div>
      {chipsWaiting(s)&&s.ready[i]&&<Check className="gg-agreed" size={14} aria-label="이대로 좋아요"/>}
      <span className="gg-trail">{s.chips.map((r,j)=><i data-color={j} data-empty={!r[i]} key={j}>{r[i]||'·'}</i>)}</span>
    </div>)}
  </aside>;
}

function Rank({s,index}:{s:GangState;index:number}) {
  const result=handRank(s,index);
  const values=result.values.map(n=>face[n]).join(' ');
  return <div className="gg-rank">
    <b>{ranks[result.kind]}</b>
    <span title="조합과 동점 판정 순서">{values}{index===s.muscle?' ↑':''}</span>
  </div>;
}

function Hand({state:s,seat,names,play}:Props) {
  const [using,setUsing]=useState(false);
  const [to,setTo]=useState(seat===0?1:0);
  const [value,setValue]=useState(14);
  if (seat<0) return <SpectatorHands state={s} names={names}/>;
  const canHelp=s.expert!==0&&!s.used&&s.phase==='chips';
  const choosing=using&&canHelp;
  const exchange=s.phase==='exchange'&&s.picks[seat]<0;
  const discard=s.phase==='discard'&&s.turn===seat;
  const choice=(index:number)=>{
    if (discard||choosing&&s.expert===7) return cmd.replace+index;
    if (exchange&&s.expert===6) return cmd.exchange+index;
    if (choosing&&s.expert===1) return cmd.inform+to*4+index;
    return null;
  };
  const dispatch=(code:number)=>{play(code);setUsing(false)};
  const cardChoice=choice(0)!==null;
  const prompt=discard?'버릴 카드 선택':exchange?'건넬 카드 선택':s.expert===7?'J로 바꿀 카드 선택':'보여 줄 카드 선택';
  return <section className="gg-own" aria-label="내 손패">
    <div className="gg-caption">{cardChoice?prompt:'내 손패'}</div>
    <div className="gg-pocket">
      {s.hands[seat].map((card,i)=>{
        const code=choice(i);
        return <PlayingCard key={card} theme="gang" card={card} onClick={code!==null?()=>dispatch(code):undefined}
          title={code!==null?prompt+' · '+(i+1)+'번':undefined}/>;
      })}
    </div>
    {!choosing&&!discard&&<Rank s={s} index={seat}/>}
    {s.phase==='exchange'&&(exchange?s.expert===9&&<button className="gg-action" onClick={()=>play(cmd.exchange)}>확인했어요</button>:<span>동료를 기다려요</span>)}
    {s.secret?.to===seat&&<div className="gg-secret">{names[s.secret.from]}의 제보<PlayingCard theme="gang" card={s.secret.card} small/></div>}
    {canHelp&&<div className="gg-help">
      {choosing&&s.expert===1&&<select aria-label="제보할 사람" value={to} onChange={e=>setTo(Number(e.target.value))}>
        {names.map((name,i)=>i!==seat&&<option key={i} value={i}>{name}</option>)}
      </select>}
      {choosing&&s.expert===4&&<><select aria-label="공개할 숫자" value={value} onChange={e=>setValue(Number(e.target.value))}>
        {face.map((f,i)=>f&&<option key={i} value={i}>{f}</option>)}
      </select><button className="gg-action" onClick={()=>dispatch(cmd.count+value)}>개수 공개</button></>}
      {!choosing?<button className="gg-action" title={experts[s.expert][1]} onClick={()=>{
        if ([1,4,7].includes(s.expert)) setUsing(true);
        else dispatch(s.expert===5?cmd.draw:cmd.use);
      }}>{experts[s.expert][0]} 사용</button>:<button className="gg-cancel" onClick={()=>setUsing(false)}>취소</button>}
    </div>}
  </section>;
}

function OpenCards({state:s,seat,names,play}:Props) {
  const [guess,setGuess]=useState(-1);
  const order=inOrder(s), report=s.phase==='report';
  const valueGuess=s.challenges.includes(4)&&s.guessedValue===-1;
  const guessing=needsGuess(s);
  const choices=valueGuess?face:ranks;
  return <div className="gg-open">
    <Pool s={s}/>
    <div className="gg-reveals" aria-label="빨간 칩 순서">
      {order.map((p,i)=>{
        const shown=i<s.revealed;
        const faceUp=shown||seat===p||seat<0;
        const wrong=shown&&i>0&&handRank(s,p).key<handRank(s,order[i-1]).key;
        return <div className="gg-reveal" key={p} data-wrong={wrong} data-shown={shown||undefined} data-current={s.revealed===i}>
          <div><i data-color={3}>{i+1}</i><b>{seat===p?'나':names[p]}</b></div>
          <div className="gg-pocket">{s.hands[p].map((c,j)=>
            <PlayingCard key={j} theme="gang" small card={faceUp?c:null}/>
          )}</div>
          {faceUp ? <Rank s={s} index={p}/>:<span>공개 전</span>}
          {shown&&<em className="gg-stamp">{wrong?'더 약해요':i?'통과':'첫 패'}</em>}
        </div>;
      })}
    </div>
    <div className="gg-outcome" aria-live="polite">
      {report?<><div><b data-failure={!!s.reason}>{s.reason?'경보 발생!':'금고 개방!'}</b>
        <span>{s.reason||'패가 약한 순서대로 맞았어요.'}</span></div>
        {!s.winners&&(seat===0?<button className="gg-action" onClick={()=>play(cmd.next)}>다음 금고 <ChevronRight size={14}/></button>:<span className="gg-next"><b>{names[0]}</b> 님이 다음 금고로 안내하는 중<i/><i/><i/></span>)}
      </>:guessing?
        seat<0||s.chips[3][seat]===s.players?<span>동료들이 마지막 패를 추리 중이에요.</span>:
        <><label>{valueGuess?'마지막 손패 중 한 숫자':'마지막 사람의 족보'} <select aria-label="팀의 추리" value={guess} onChange={e=>setGuess(Number(e.target.value))}>
          <option value={-1}>함께 상의한 답</option>
          {choices.map((v,i)=>v&&<option key={i} value={i}>{v}</option>)}
        </select></label>
        <button className="gg-action" aria-disabled={guess<0||undefined} onClick={()=>{if(guess<0)return;play((valueGuess?cmd.guessValue:cmd.guessKind)+guess);setGuess(-1)}}>답 확정</button></>:
        seat>=0?<><span>앞사람과 같거나 더 강해야 해요.</span><button className="gg-action" onClick={()=>play(cmd.flip)}>{s.revealed+1}번 패 공개 <ChevronRight size={14}/></button></>:
        <span>다음은 {s.revealed+1}번 칩, {names[order[s.revealed]]} 님의 패예요.</span>}
    </div>
  </div>;
}

const RANKS_KEY='bflow:office:gang-ranks';
export function GangBoard(props:Props) {
  const {state:s,seat,play}=props;
  const [rules,setRules]=useState(false);
  // 족보는 켜 둔 채로 시작한다. 접으면 이 PC 가 기억한다.
  const [list,setList]=useState(()=>{try{return localStorage.getItem(RANKS_KEY)!=='off'}catch{return true}});
  const showList=(on:boolean)=>{setList(on);try{localStorage.setItem(RANKS_KEY,on?'on':'off')}catch{/* 이번에만 바뀐다. */}};
  const showing=s.phase==='reveal'||s.phase==='report';
  const canSet=canChooseMode(s)&&seat===0;
  const variantText=s.challenges.length?challenges[s.challenges[0]][0]:s.expert?experts[s.expert][0]:variant[s.mode];
  const extras=Number(!!s.expert)+s.challenges.length-1;
  return <>
    {list&&<GangRanks mine={seat<0?-1:handRank(s,seat).kind} close={()=>showList(false)}/>}
    <div className="gg-board">
    <div className="gg-layout">
      <header className="gg-strip">
        <span className="gg-target"><Safe open={s.phase==='report'&&!s.reason}/><span><small>거지 팀의 목표</small>{targets[s.target]}</span></span>
        <div className="gg-track">
          <span aria-label={'금고 '+s.vaults+'개 열림'}>금고 {s.vaults}/3 <span className="gg-cells">
            {[0,1,2].map(i=><i key={i} data-lit={i<s.vaults}/>)}</span>
          </span>
          <span aria-label={'경보 '+s.alarms+'번'}><Siren size={14}/>경보 {s.alarms}/{alarmLimit(s)} <span className="gg-cells gg-alert">
            {[0,1,2].slice(0,alarmLimit(s)).map(i=><i key={i} data-lit={i<s.alarms}/>)}</span>
          </span>
        </div>
        <button type="button" className="gg-mode" aria-pressed={list} onClick={()=>showList(!list)}><ListOrdered size={14}/> 족보</button>
        <button type="button" className="gg-mode" aria-expanded={rules} onClick={()=>setRules(!rules)}>
          {canSet?'난이도 · ':''}{variantText}{extras>0?' +'+extras:''} <ChevronDown size={14}/>
        </button>
      </header>
      {showing?<OpenCards {...props}/>:<><div className="gg-field">
        <Chips {...props}/><Crew {...props}/>
      </div><Hand {...props} key={s.vaults+s.alarms}/></>}
      {rules&&<div className="gg-overlay" data-club-layer="" onClick={()=>setRules(false)}>
        <section role="dialog" aria-label="거지갱스터 규칙" onClick={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
          <header><b>{canSet?'난이도 선택':variant[s.mode]+' 규칙'}</b><button data-club-dismiss="" aria-label="닫기" onClick={()=>setRules(false)}><X size={18}/></button></header>
          {canSet?variant.map((label,i)=><button type="button" className="gg-pick" aria-pressed={i===s.mode} key={label} onClick={()=>{
            if (i!==s.mode) play(cmd.mode+i);
            setRules(false);
          }}><b>{label}</b><span>{variantInfo[i]}</span></button>):<p>{variantInfo[s.mode]}</p>}
          {s.challenges.map(c=><p key={c}><b>도전 · {challenges[c][0]}</b>{challenges[c][1]}</p>)}
          {!!s.expert&&<p><b>전문가 · {experts[s.expert][0]}{s.used?' (사용함)':''}</b>{experts[s.expert][1]}</p>}
          {!canSet&&<p>첫 칩을 고르기 전 방장이 난이도를 정할 수 있어요.</p>}
        </section>
      </div>}
      <GangShow state={s}/>
    </div>
  </div></>;
}
