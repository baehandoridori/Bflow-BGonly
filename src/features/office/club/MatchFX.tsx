import { useEffect, useId, useRef, useState } from 'react';
import './match-fx.css';

// end: 관전자가 보는 '판이 끝남'. 결과 화면 머리글('경기 끝')과 같은 말이다.
const messages = { win:'승리!', loss:'패배', draw:'무승부', check:'체크!', mate:'체크메이트!', end:'끝' };
export type MatchResult = keyof typeof messages;

// 18×18 한글 도트. 화면 크기나 설치된 글꼴에 관계없이 같은 모양을 유지한다.
const dots = (...blocks:[number,number,number,number][]) =>
  blocks.map(([x,y,w,h])=>'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'z').join('');
const ring = dots([5,10,8,2],[3,12,3,4],[12,12,3,4],[5,16,8,2]);
const ae = dots([11,0,2.5,18],[13,7,3,3],[15.5,0,2.5,18]);
const e = dots([9,7,3,3],[11,0,2.5,18],[15.5,0,2.5,18]);
const letters:Record<string,string> = {
  '승':dots([7,0,4,2],[5,2,8,1],[3,3,5,2],[10,3,5,2],[1,4,5,2],[12,4,5,2],[0,7,18,2])+ring,
  '리':dots([0,1,11,3],[8,4,3,4],[0,7,11,3],[0,10,3,4],[0,13,12,3],[15,0,3,18]),
  '패':dots([0,2,9,3],[1,5,2.5,8],[5.5,5,2.5,8],[0,13,9,3])+ae,
  '배':dots([0,1,2.6,15],[6.4,1,2.6,15],[2,7,5,3],[2,13,5,3])+ae,
  '체':dots([3,0,4,2],[0,3,10,3],[3.5,6,3,5],[2,10,6,2],[1,12,3,2],[6,12,3,2],[0,14,3,2],[7,14,3,2])+e,
  '크':dots([2,1,14,3],[13,4,3,9],[2,7,12,3],[0,15,18,3]),
  '메':dots([0,2,8,3],[0,5,2.5,8],[5.5,5,2.5,8],[0,13,8,3])+e,
  '이':dots([3,1,6,3],[1,3,3,3],[8,3,3,3],[0,5,3,8],[9,5,3,8],[1,12,3,3],[8,12,3,3],[3,14,6,3],[15,0,3,18]),
  '트':dots([2,0,14,2.6],[2,2,3,10],[4,5,12,2.6],[2,10,14,2.6],[0,15,18,3]),
  '무':dots([2,0,14,2.5],[2,2,3,6],[13,2,3,6],[2,6,14,2.5],[0,10,18,3],[7,13,4,5]),
  '부':dots([2,0,3,8],[13,0,3,8],[4,2,10,2],[2,6,14,2.5],[0,10,18,3],[7,13,4,5]),
  // ㄲ(위) · ㅡ · ㅌ 받침(아래) — '승'처럼 세 층.
  '끝':dots([1,0,7,2.5],[5,2.5,3,3.5],[10,0,7,2.5],[14,2.5,3,3.5],[0,7,18,2],[2,10,14,2],[2,10,3,8],[4,13,10,2],[2,16,14,2]),
  '!':dots([0,0,5,9],[1,9,3,3],[0,14,5,4]),
};

export function MatchFX({result,onDone}:{result:MatchResult;onDone?:()=>void}){
  const id = useId();
  const callback = useRef(onDone);
  callback.current = onDone;
  const [visible,setVisible] = useState(true);
  const duration = result==='check' ? 1250 : result==='mate' ? 1550 : 2030;
  useEffect(()=>{
    setVisible(true);
    const timer=window.setTimeout(()=>{setVisible(false);callback.current?.()},duration);
    return ()=>window.clearTimeout(timer);
  },[result,duration]);
  if (!visible) return null;
  const word=messages[result],width=word.length*22-(word.endsWith('!')?13:0)+40;
  return <div key={result} className={'match-fx fx-'+result} role="status" aria-live="polite" style={{animationDuration:duration+'ms'}}>
    <div className="match-fx-band"/>
    <svg viewBox={'0 0 '+width+' 44'} role="img" aria-label={word} shapeRendering="crispEdges" style={{aspectRatio:width+'/44'}}>
      <defs>
        <linearGradient id={id+'-ink'} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fffdee"/><stop offset=".63" stopColor="#fff4d0"/>
          <stop offset=".63" stopColor="var(--fx-light)"/><stop offset="1" stopColor="var(--fx-main)"/>
        </linearGradient>
      </defs>
      {[false,true].map(flip=><g transform={flip?'translate('+width+' 0) scale(-1 1)':undefined} key={String(flip)}>
        <g className="match-fx-spark" fill="var(--fx-light)">
          <path d="M7 6h2v3h3v2H9v3H7v-3H4V9h3zM14 31h2v2h2v2h-2v2h-2v-2h-2v-2h2zM16 1h3v3h-3z"/>
          <path fill="var(--fx-main)" d="M4 18h6v2h3v2h2v2h-2v2h-3v2H4v-3h3v-2h2v-1H7v-1H4Z"/>
        </g>
      </g>)}
      {Array.from(word).map((glyph,i)=><g key={i} transform={'translate('+(22+i*22)+' 12)'}>
        <g className="match-fx-letter" style={{animationDelay:i*38+'ms'}}>
          <path d={letters[glyph]} fill="#191529" stroke="#191529" strokeWidth={4} transform="translate(0 2)"/>
          <path d={letters[glyph]} fill="var(--fx-rim)" stroke="#27182f" strokeWidth={3.5}/>
          <path d={letters[glyph]} fill="var(--fx-rim)" stroke="var(--fx-rim)" strokeWidth={1.6} transform="translate(0 1)"/>
          <path d={letters[glyph]} fill={'url(#'+id+'-ink)'}/>
        </g>
      </g>)}
    </svg>
  </div>;
}
