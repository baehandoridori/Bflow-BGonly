import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Siren} from 'lucide-react';
import {alarmLimit,challenges,chipColor,experts,targets,type GangState} from './gang';
import './gang-show.css';

type Scene = {kind:'round'|'reveal'|'open'|'alarm'; title:string; sub:string; color?:number; key:string};
/** 장면이 머무는 시간. 끝난 판의 '승리 · 패배' 글자는 마지막 장면이 지나간 뒤에 뜬다(CardTable). */
export const GANG_SCENE = {round:1700,reveal:1700,open:3000,alarm:3000};

/** 지금 판의 단계에 맞는 장면. 단계가 바뀔 때마다 key 가 달라진다. */
export function gangScene(s:GangState):Scene {
  const heist=s.vaults+s.alarms;
  if (s.phase==='report') {
    return s.reason ? {kind:'alarm',title:'경보 발생!',sub:s.reason+' · 경보 '+s.alarms+'/'+alarmLimit(s),key:'end'+heist} :
      {kind:'open',title:'금고 개방!',sub:'금고 '+s.vaults+'/3 · '+targets[s.target],key:'end'+heist};
  }
  if (s.phase==='reveal') return {kind:'reveal',title:'패를 열 시간!',sub:'빨간 칩 1번부터 차례로 뒤집어요',color:3,key:'show'+heist};
  if (s.round===0) {
    const extra=[...s.challenges.map(c=>'도전 '+challenges[c][0]),...(s.expert?['전문가 '+experts[s.expert][0]]:[])];
    return {kind:'round',title:(heist+1)+'번째 금고',sub:extra.join(' · ')||'손패를 보고 흰 칩을 골라요',color:0,key:'r'+heist+'.0'};
  }
  return {kind:'round',title:chipColor[s.round]+' 칩 차례',sub:'공용 카드가 '+s.community.length+'장이 됐어요. 다시 골라요!',color:s.round,key:'r'+heist+'.'+s.round};
}

const coins=Array.from({length:16},(_,i)=>{
  const turn=(i/16)*Math.PI*2, far=130+(i*53)%120;
  return {'--x':Math.round(Math.cos(turn)*far)+'px','--y':Math.round(Math.sin(turn)*far*.62-70)+'px','--wait':(1150+(i*37)%240)+'ms'} as CSSProperties;
});

function Vault() {
  return <svg className="gs-vault" viewBox="0 0 64 56" aria-hidden shapeRendering="crispEdges">
    <path fill="#141327" d="M4 2h56v2h2v44h-2v2H50v4H40v-4H24v4H14v-4H4v-2H2V4h2z"/>
    <path fill="#6d6b88" d="M4 4h56v44H4z"/><path fill="#a9abb8" d="M4 4h56v2H6v42H4z"/>
    <path fill="#1b1528" d="M10 10h44v32H10z"/>
    <g className="gs-gold">
      <path fill="#ffbe50" d="M14 32h12v8H14zM28 28h12v12H28zM42 34h9v6h-9zM18 26h8v5h-8zM42 28h7v5h-7z"/>
      <path fill="#fff3a6" d="M14 32h12v2H14zM28 28h12v2H28zM42 34h9v2h-9zM18 26h8v2h-8zM42 28h7v2h-7z"/>
      <path fill="#7ce8c4" d="M31 22h2v-2h3v2h2v3h-2v2h-3v-2h-2z"/><path fill="#fff" d="M33 21h2v2h-2z"/>
    </g>
    <g className="gs-door">
      <path fill="#30304a" d="M9 9h46v34H9z"/><path fill="#565877" d="M10 10h44v32H10z"/><path fill="#74779a" d="M10 10h44v2H12v30h-2z"/>
      <path fill="#30304a" d="M48 16h3v6h-3zM48 30h3v6h-3z"/>
      <g className="gs-dial">
        <path fill="#17162a" d="M26 17h12v2h3v3h2v8h-2v3h-3v2H26v-2h-3v-3h-2v-8h2v-3h3z"/>
        <path fill="#f4b75e" d="M27 19h10v2h3v3h1v4h-1v3h-3v2H27v-2h-3v-3h-1v-4h1v-3h3z"/>
        <path fill="#fff8ce" d="M27 19h10v2H27zM31 21h2v5h-2z"/><path fill="#8f5527" d="M30 25h4v3h-4z"/>
      </g>
    </g>
  </svg>;
}

/** 판의 단계가 넘어갈 때마다 한 번 지나가는 장면: 라운드 알림 · 금고가 열림 · 경보. 누르기를 막지 않는다. */
export function GangShow({state}:{state:GangState}) {
  const scene=gangScene(state);
  const [shown,show]=useState<Scene|null>(null);
  const last=useRef('');
  useEffect(()=>{
    if (last.current===scene.key) return;
    // 이미 진행 중이던 판에 들어온 사람에게는 지나간 결과를 다시 틀지 않는다.
    const late=!last.current&&(state.ply>1||scene.kind==='open'||scene.kind==='alarm');
    last.current=scene.key;
    if (late) return;
    show(scene);
  },[scene.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if (!shown) return;
    const t=setTimeout(()=>show(null),GANG_SCENE[shown.kind]);
    return ()=>clearTimeout(t);
  },[shown]);
  if (!shown) return null;
  const big=shown.kind==='open'||shown.kind==='alarm';
  return <div className="gs-show" data-kind={shown.kind} data-color={shown.color} key={shown.key} role="status">
    {big&&<div className="gs-art" aria-hidden="true">
      {shown.kind==='alarm'&&<><span className="gs-beam"/><span className="gs-beam"/></>}
      <Vault/>
      {shown.kind==='open'?coins.map((style,i)=><i className="gs-coin" key={i} style={style}/>):<span className="gs-siren"><Siren size={40}/></span>}
    </div>}
    <div className="gs-words"><b>{shown.title}</b><span>{shown.sub}</span></div>
  </div>;
}
