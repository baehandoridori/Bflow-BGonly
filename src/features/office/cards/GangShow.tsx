import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Siren} from 'lucide-react';
import type {Member} from '../club/rooms';
import {alarmLimit,challenges,chipColor,experts,vaultSite,type GangState} from './gang';
import {vaultNames} from './cardCast';
import {GANG_ALARM,GANG_OPEN,gangEndMs} from './gangWait';
import {PlaceArt,Vault} from './gangArt';
import {GangFinale} from './GangFinale';
import './gang-show.css';

/** site 는 새 금고 앞에 도착한 장면이다. ms: 머무는 시간(gang-show.css 의 --all). 끝난 판의 '승리 · 패배' 글자는 마지막 장면까지 지나간 뒤에 뜬다(CardTable). */
type Scene = {kind:'site'|'round'|'reveal'|'open'|'alarm'; title:string; sub:string; color?:number; site:number; ms:number; key:string};

/** 지금 판의 단계에 맞는 장면. 단계가 바뀔 때마다 key 가 달라진다. */
export function gangScene(s:GangState):Scene {
  const heist=s.vaults+s.alarms, site=vaultSite(s);
  if (s.phase==='report') {
    return s.reason ? {kind:'alarm',title:'경보 발생!',sub:s.reason+' · 경보 '+s.alarms+'/'+alarmLimit(s),site,ms:GANG_ALARM,key:'end'+heist} :
      {kind:'open',title:'금고 개방!',sub:'금고 '+s.vaults+'/3 · '+vaultNames[site],site,ms:GANG_OPEN[site],key:'end'+heist};
  }
  if (s.phase==='reveal') return {kind:'reveal',title:'패를 열 시간!',sub:'빨간 칩 1번부터 차례로 뒤집어요',color:3,site,ms:1700,key:'show'+heist};
  if (s.round===0) {
    const extra=[...s.challenges.map(c=>'도전 '+challenges[c][0]),...(s.expert?['전문가 '+experts[s.expert][0]]:[])];
    return {kind:'site',title:vaultNames[site],sub:['첫','두','세'][site]+' 번째 금고'+(s.alarms&&s.reason===''?' · 경보 '+s.alarms+'/'+alarmLimit(s):'')+(extra.length?' · '+extra.join(' · '):''),color:0,site,ms:2300,key:'r'+heist+'.0'};
  }
  return {kind:'round',title:chipColor[s.round]+' 칩 차례',sub:'공용 카드가 '+s.community.length+'장이 됐어요. 다시 골라요!',color:s.round,site,ms:1700,key:'r'+heist+'.'+s.round};
}

const coins=Array.from({length:16},(_,i)=>{
  const turn=(i/16)*Math.PI*2, far=130+(i*53)%120;
  return {'--x':Math.round(Math.cos(turn)*far)+'px','--y':Math.round(Math.sin(turn)*far*.62-70)+'px','--wait':((i*37)%240)+'ms'} as CSSProperties;
});

/** 판의 단계가 넘어갈 때마다 한 번 지나가는 장면: 새 금고 · 라운드 알림 · 금고가 열림 · 경보 · 마지막 장면. 누르기를 막지 않는다. */
export function GangShow({state,crew,names}:{state:GangState;crew:readonly Member[];names:readonly string[]}) {
  const scene=gangScene(state);
  const [shown,show]=useState<Scene|null>(null);
  const [finale,setFinale]=useState(false);
  const last=useRef('');
  useEffect(()=>{
    if (last.current===scene.key) return;
    // 이미 진행 중이던 판에 들어온 사람에게는 지나간 결과를 다시 틀지 않는다.
    const late=!last.current&&(state.ply>1||scene.kind==='open'||scene.kind==='alarm');
    last.current=scene.key;
    if (late) return;
    show(scene);
    setFinale(false);
    if (!state.winners) return;
    // 끝난 판: 금고 · 경보 장면에 이어 마지막 장면을 튼다.
    const start=setTimeout(()=>setFinale(true),scene.ms), stop=setTimeout(()=>setFinale(false),gangEndMs(state));
    return ()=>{clearTimeout(start);clearTimeout(stop)};
  },[scene.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if (!shown) return;
    const t=setTimeout(()=>show(null),shown.ms);
    return ()=>clearTimeout(t);
  },[shown]);
  if (finale) return <GangFinale state={state} crew={crew} names={names}/>;
  if (!shown) return null;
  const big=shown.kind==='open'||shown.kind==='alarm';
  return <div className="gs-show" data-kind={shown.kind} data-color={shown.color} data-site={shown.site} data-end={!!state.winners||undefined} key={shown.key} style={{'--all':shown.ms+'ms'} as CSSProperties} role="status">
    {(big||shown.kind==='site')&&<PlaceArt site={shown.site}/>}
    {big&&<div className="gs-art" aria-hidden="true">
      {shown.kind==='alarm'&&<><span className="gs-beam"/><span className="gs-beam"/></>}
      <Vault site={shown.site}/>
      {shown.kind==='open'?coins.map((style,i)=><i className="gs-coin" key={i} style={style}/>):<span className="gs-siren"><Siren size={40}/></span>}
    </div>}
    <div className="gs-words"><b>{shown.title}</b><span>{shown.sub}</span></div>
  </div>;
}
