import type { CSSProperties } from 'react';
import type { CardState } from './cardRules';
import { handRank, ranks } from './gang';
import { PlayingCard } from './PlayingCard';
import './spectator-hands.css';

/** 카드판에 입장한 관전자 전용. 화면에 공개할 손패만 그리며 플레이 입력을 받지 않는다. */
export function SpectatorHands({state, names}:{state:CardState; names:string[]}) {
  return <div className="ct-hands" role="group" aria-label="참가자 손패"
    style={{'--ct-players':names.length} as CSSProperties}>
    {names.map((name,i)=>{
      const cards=state.hands[i];
      const active=state.winners===null && state.turn===i;
      const rank=state.id==='gang' ? ranks[handRank(state,i).kind] : undefined;
      return <section className="ct-hand" data-current={active} key={i} aria-label={name+' 손패 '+cards.length+'장'}>
        <header><b title={name}>{name}</b>{active && <em>차례</em>}</header>
        <div className="ct-pocket" style={{'--ct-cards':Math.max(1,cards.length)} as CSSProperties}>
          {cards.map(card=><PlayingCard key={card} card={card} theme={state.id}/>)}
          {!cards.length && <small>빈 손패</small>}
        </div>
        {rank && <small>{rank}</small>}
      </section>;
    })}
  </div>;
}
