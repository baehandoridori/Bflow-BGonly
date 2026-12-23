import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import type {Member} from '../club/rooms';
import {plainSheet,WALK_AT} from '../club/walkSheet';
import type {GangState} from './gang';
import {castFacing,castMs,castX,gangShoves,type Shove} from './gangLineup';
import './gang-cast.css';

type Face = keyof typeof WALK_AT;
/** 아바타 한 사람의 그림. 걷는 동안에는 두 장을 번갈아 보인다(gang-cast.css). */
export function GangBody({player,seat,face='D',walking}:{player:Member;seat:number;face?:Face;walking?:boolean}) {
  const [sheet,setSheet]=useState('');
  useEffect(()=>setSheet(player.walk??plainSheet(player.id)),[player.id,player.walk]);
  return <span className="gg-body" data-body={seat} data-walking={walking||undefined} data-face={face} aria-hidden="true"
    style={{'--f':WALK_AT[face],backgroundImage:sheet?'url('+sheet+')':undefined} as CSSProperties}/>;
}

type ActorProps = {player:Member;seat:number;name:string;x:number;chip:number;aimX?:number;shove?:Shove;talking:boolean;me:boolean;toot:boolean};
function Actor({player,seat,name,x,chip,aimX,shove,talking,me,toot}:ActorProps) {
  const [run,setRun]=useState<{face:Face;ms:number}|null>(null);
  const before=useRef({x,chip}), wait=shove?.wait??0;
  // 자리가 바뀌면 그쪽을 보고 뛰어간다. 처음 그릴 때와 정보만 바뀐 때는 뛰지 않는다.
  useLayoutEffect(()=>{
    const from=before.current;
    before.current={x,chip};
    if (from.x===x&&!from.chip===!chip) return;
    const ms=castMs(from.x,x);
    setRun({face:x<from.x-.01?'L':x>from.x+.01?'R':chip?'U':'D',ms});
    const t=setTimeout(()=>setRun(null),ms+wait);
    return ()=>clearTimeout(t);
  },[x,chip]); // eslint-disable-line react-hooks/exhaustive-deps
  const face=run?run.face:aimX===undefined?'D':castFacing(x,aimX,!!chip);
  return <div className="gg-actor" data-row={chip?'chip':'bench'} data-shoved={!!shove||undefined} data-talk={talking||undefined}
    data-me={me||undefined} data-off={player.offline||undefined}
    style={{'--x':x,'--ms':(run?.ms??300)+'ms','--wait':wait+'ms'} as CSSProperties}>
    <span className="gg-figure"><GangBody player={player} seat={seat} face={face} walking={!!run&&!shove}/>
      {shove?<em className="gg-yelp">어어?</em>:toot&&<em className="gg-yelp gg-toot">뿡!</em>}</span>
    <b className="gg-tag" title={name}>{player.offline?'접속 끊김':me?'나':name}</b>
  </div>;
}

/** 칩 앞에 줄 선 사람들과 아래 대기줄. 칩을 고르면 그 앞으로 뛰어가고, 남의 칩을 집으면 그 사람을 밀어낸다. */
export function GangCast({state:s,crew,names,seat,aims,farts,talker}:{state:GangState;crew:readonly Member[];names:readonly string[];seat:number;aims:readonly number[];farts:readonly number[];talker?:string}) {
  const row=s.chips[s.round];
  const [shoves,setShoves]=useState<Shove[]>([]);
  const last=useRef(s);
  useLayoutEffect(()=>{
    const hit=gangShoves(last.current,s);
    last.current=s;
    if (hit.length) setShoves(hit);
  },[s]);
  useEffect(()=>{
    if (!shoves.length) return;
    const t=setTimeout(()=>setShoves([]),1900);
    return ()=>clearTimeout(t);
  },[shoves]);
  return <div className="gg-cast">
    {crew.map((player,i)=>{
      const chip=row[i], aim=aims[i]??0;
      return <Actor key={player.id} player={player} seat={i} name={names[i]} me={i===seat} chip={chip} x={castX(s,i,chip)}
        aimX={aim&&aim!==chip?castX(s,i,aim):undefined} shove={shoves.find(v=>v.seat===i&&!chip)} talking={player.id===talker} toot={farts.includes(i)}/>;
    })}
    {shoves.map(v=><i key={v.seat+'.'+v.chip+'.'+s.ply} className="gg-pow" aria-hidden="true" style={{'--x':castX(s,v.by,v.chip),'--wait':v.wait+'ms'} as CSSProperties}/>)}
  </div>;
}

/** 누가 이 칩을 노려보는 중: 사람마다 도트 눈 한 쌍. */
export function Glares({who}:{who:readonly {name:string;color:string}[]}) {
  return who.length ? <span className="gg-glares" title={who.map(v=>v.name).join(', ')+' 님이 노려보는 중'}>
    {who.map(v=><svg key={v.name} viewBox="0 0 11 7" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#15111f" d="M0 1h5v5H0zM6 1h5v5H6z"/><path fill={v.color} d="M1 2h3v3H1zM7 2h3v3H7z"/><path fill="#15111f" d="M3 3h1v2H3zM9 3h1v2H9zM0 0h2v1H0zM2 1h2v1H2zM9 0h2v1H9zM7 1h2v1H7z"/>
    </svg>)}
  </span> : null;
}
