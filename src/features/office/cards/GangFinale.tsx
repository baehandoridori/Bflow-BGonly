import type {CSSProperties} from 'react';
import type {Member} from '../club/rooms';
import {GangBody} from './GangCast';
import {MoneyBag,Officer,PlaceArt,PoliceCar} from './gangArt';
import {finaleMs} from './gangWait';
import {lastToGo,type GangState} from './gang';
import './gang-finale.css';

type Props = {state:GangState;crew:readonly Member[];names:readonly string[]};

/** 마지막 장면(v1.178.0). 이기면 여섯이 돈가방을 메고 줄지어 뛰어나가고, 지면 한 사람씩 경찰차에 실린다 — 가장 많이 틀린 사람이 끝까지 버틴다. */
export function GangFinale({state:s,crew,names}:Props) {
  const won=!!s.winners?.length, last=lastToGo(s);
  const line=won ? names.map((_,i)=>i) : [...names.keys()].filter(i=>i!==last).concat(last);
  return <div className="gf-show" data-won={won||undefined} style={{'--n':names.length,'--all':finaleMs(s)+'ms'} as CSSProperties} role="status">
    <PlaceArt site={won?2:Math.min(2,s.vaults)}/>
    <div className="gf-words"><b>{won?'튀어!!':'모두 체포!'}</b>
      <span>{won?'금고 세 개를 몽땅 털었어요':s.wrong[last]?'가장 많이 틀린 '+names[last]+' 님이 끝까지 버텨요':names[last]+' 님이 끝까지 버텨요'}</span></div>
    <div className="gf-road" aria-hidden="true">
      {line.map((seat,i)=><div key={crew[seat]?.id??seat} className="gf-one" data-last={!won&&seat===last||undefined} style={{'--i':i} as CSSProperties}>
        <span className="gf-figure">{crew[seat]&&<GangBody player={crew[seat]} seat={seat} face="R" walking/>}{won&&<MoneyBag/>}</span>
        <b>{names[seat]}</b>
        {!won&&seat===last&&<em>난 못 가!</em>}
      </div>)}
      {!won&&<><div className="gf-officer"><Officer/></div><div className="gf-car"><PoliceCar/></div></>}
    </div>
  </div>;
}
