import {X} from 'lucide-react';
import {ranks} from './gang';
import './gang-ranks.css';

// 강한 것부터. 카드는 '무늬(하트 다이아 클로버 스페이드) × 13 + 숫자(A=0)', lit 은 족보를 이루는 앞쪽 장수.
const samples:[cards:number[],lit:number][]=[
  [[39,51,50,49,48],5],[[8,7,6,5,4],5],[[8,21,34,47,12],4],[[12,25,51,4,30],5],[[13,23,20,17,14],5],
  [[7,19,31,43,3],5],[[6,19,45,12,40],3],[[10,49,2,28,0],4],[[7,46,12,31,14],2],[[39,10,20,30,2],1],
];
const face=['A','2','3','4','5','6','7','8','9','10','J','Q','K'], suit=['♥','♦','♣','♠'];

/** 판 옆에 늘 펴 두는 족보. 내 손패가 지금 어디인지 함께 짚어 준다. */
export function GangRanks({mine,close}:{mine:number;close:()=>void}) {
  return <aside className="gg-ranks" aria-label="족보">
    <header><b>족보</b><small>위로 갈수록 강해요</small><button type="button" onClick={close} aria-label="족보 접기" title="족보 접기"><X size={14}/></button></header>
    <ol>{samples.map(([cards,lit],i)=>{
      const kind=ranks.length-1-i;
      return <li key={kind} data-mine={kind===mine||undefined}>
        <b>{ranks[kind]}{kind===mine&&<em>지금 나</em>}</b>
        <span aria-hidden="true">{cards.map((c,j)=><i key={j} data-red={c<26||undefined} data-dim={j>=lit||undefined}>{face[c%13]}<u>{suit[Math.floor(c/13)]}</u></i>)}</span>
      </li>;
    })}</ol>
  </aside>;
}
