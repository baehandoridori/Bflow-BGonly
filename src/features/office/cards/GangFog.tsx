import type {CSSProperties} from 'react';
import './gang-fog.css';

/** 뭉게구름 한 덩이의 도트 그림 둘. */
const puffs=['M8 2h8v2h4v2h4v4h2v6h-2v4h-4v2h-6v2H8v-2H4v-2H2v-4H0v-6h2V6h2V4h4z','M10 0h10v2h4v4h4v6h-2v4h-4v4h-8v2H6v-2H2v-4H0v-6h2V6h4V2h4z'];
/** 탁자 위에 까는 자리(가로 · 세로 %) · 크기 · 늦게 오는 만큼. 위쪽은 공용 카드, 아래쪽은 손패를 덮는다. */
const spots=[[17,20,.8],[25,16,1],[33,23,.95],[41,16,1.05],[50,22,1],[58,16,.95],[66,21,.8],[22,87,.75],[29,82,.95],[37,88,1],[45,82,1],[53,87,.85],[61,83,.7]] as const;

/** 긴장 방구: 탁자에 깔리는 구름. 카드가 잠깐 뿌예질 뿐 판에는 아무 영향이 없다. */
export function GangFog({names}:{names:readonly string[]}) {
  return <div className="gg-fog" role="status">
    {spots.map(([x,y,k],i)=><svg key={i} viewBox="0 0 28 24" aria-hidden shapeRendering="crispEdges" style={{'--x':x+'%','--y':y+'%','--k':k,'--i':i,'--way':i%2?1:-1} as CSSProperties}>
      <path fill="#7d9448" d={puffs[i%2]} transform="translate(0 1)"/><path fill={i%3?'#b3c96a':'#a4bb5c'} d={puffs[i%2]}/><path fill="#d5e594" d="M8 5h6v2h-4v2H7v3H5V8h3z"/>
    </svg>)}
    <b>{names.join(', ')} 님, 긴장해서 뿡…</b>
  </div>;
}
