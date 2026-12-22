import { useMemo, type CSSProperties } from 'react';
import type { CardState } from './cardRules';
import { bestFive, handRank, ranks, type GangState } from './gang';
import { PlayingCard } from './PlayingCard';
import './spectator-hands.css';

const face=['A','2','3','4','5','6','7','8','9','10','J','Q','K'], suit=['♥','♦','♣','♠'];

/** 공용 카드까지 합쳐 지금 가장 강한 다섯 장. 손패에서 온 카드는 테두리로 구별한다. */
function Best({state,index}:{state:GangState;index:number}) {
  const own=state.hands[index];
  const five=useMemo(()=>{
    const value=(c:number)=>c===54?11:c%13||13;
    return bestFive([...state.hands[index],...state.community]).sort((a,b)=>value(b)-value(a));
  },[state.hands,state.community,index]);
  return <span className="ct-best" aria-label="지금 가장 강한 다섯 장">
    {five.map(c=><i key={c} data-red={c<26||undefined} data-own={own.includes(c)||undefined}>{c===54?'J':face[c%13]}<u>{c===54?'':suit[Math.floor(c/13)]}</u></i>)}
  </span>;
}

/** 카드판에 입장한 관전자 전용. 화면에 공개할 손패만 그리며 플레이 입력을 받지 않는다. */
export function SpectatorHands({state, names}:{state:CardState; names:string[]}) {
  return <div className="ct-hands" role="group" aria-label="참가자 손패"
    style={{'--ct-players':names.length} as CSSProperties}>
    {names.map((name,i)=>{
      const cards=state.hands[i];
      const active=state.winners===null && state.turn===i;
      const rank=state.id==='gang' ? ranks[handRank(state,i).kind] : undefined;
      return <section className="ct-hand" data-current={active} key={i} aria-label={name+' 손패 '+cards.length+'장'}>
        <header>{state.id==='gang'&&!!state.chips[state.round][i]&&<i className="ct-chip" data-color={state.round}>{state.chips[state.round][i]}</i>}<b title={name}>{name}</b>{active && <em>차례</em>}</header>
        <div className="ct-pocket" style={{'--ct-cards':Math.max(1,cards.length)} as CSSProperties}>
          {cards.map(card=><PlayingCard key={card} card={card} theme={state.id}/>)}
          {!cards.length && <small>빈 손패</small>}
        </div>
        {state.id==='gang'&&state.community.length>0&&<Best state={state} index={i}/>}
        {rank && <small>{rank}</small>}
      </section>;
    })}
  </div>;
}
