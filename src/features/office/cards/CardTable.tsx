import {useEffect,useRef,useState} from 'react';
import {BookOpen,ChevronLeft,Focus,Minus,Plus,X} from 'lucide-react';
import {officeArtFromPalette,officeDefaultPaletteFor} from '../domain/officeSprite';
import {CLUB_CHAT_NOTE,clientId,games,leaveWord,type ClubRoom,type Member,type RoomCommand} from '../club/rooms';
import {MatchFX} from '../club/MatchFX';
import {GangBoard} from './GangBoard';
import {RegicideBoard} from './RegicideBoard';
import type {CardState} from './cardRules';
import {gangRules,policeNear} from './gang';
import {gangEndMs} from './gangWait';
import {regicideRules} from './regicide';
import {TableSpeech} from '../club/TableSpeech';
import type {OfficeChatEntry} from '../domain/officeChat';
import '../club/table.css';
import './card-table.css';

function Seat({player}:{player:Member}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const paper=ref.current!;
    const ctx=paper.getContext('2d')!;
    const pixels=officeArtFromPalette(officeDefaultPaletteFor(player.id)).D;
    paper.width=pixels.w;paper.height=pixels.h;
    const img=ctx.createImageData(pixels.w,pixels.h);
    img.data.set(pixels.data);ctx.putImageData(img,0,0);
    if(!player.avatar?.startsWith('data:image/png;base64,'))return;
    const source=new Image();
    source.onload=()=>{ctx.clearRect(0,0,paper.width,paper.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(source,0,0,paper.width,paper.height)};
    source.src=player.avatar;
    return ()=>{source.onload=null};
  },[player.id,player.avatar]);
  return <canvas ref={ref} aria-hidden/>;
}
interface Props { room:ClubRoom; state:CardState; close:()=>void; send:(cmd:RoomCommand)=>void; speech?:OfficeChatEntry; talk?:readonly OfficeChatEntry[]; userId?:string }
export function CardTable({room,state:s,close,send,speech,talk,userId}:Props) {
  const [guide,setGuide]=useState(false);
  const seats=useRef<HTMLDivElement>(null);
  const [scale,setScale]=useState(1);
  const seat=room.players.findIndex(p=>p.id===clientId);
  const names=room.players.map(p=>p.name);
  const watcherChat=speech&&room.spectators.some(p=>p.id===speech.userId);
  const tag=games[s.id], watching=seat<0, active=s.winners===null;
  // 거지갱스터의 마지막 금고 · 경보 장면이 지나간 뒤에 승패 글자를 띄운다.
  const [ending,setEnding]=useState(s.id!=='gang'||!!s.winners);
  const over=!!s.winners;
  useEffect(()=>{
    // 같은 방에서 이어 하는 다음 판도 장면부터. 장면이 없는 게임은 늘 바로 띄운다.
    if(!over){setEnding(s.id!=='gang');return;}
    if(s.id!=='gang')return;
    const t=setTimeout(()=>setEnding(true),gangEndMs(s));
    return ()=>clearTimeout(t);
  },[over,s.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 방이 닫히거나 내 좌석이 사라진 순간에도 관전자 명단에 없으면 손패를 노출하지 않는다.
  if(watching&&!room.spectators.some(p=>p.id===clientId))return null;
  const play=(code:number)=>{
    if(!watching&&active)send({type:'play',ply:s.ply,started:room.started,action:{type:'place',to:code,label:''}});
  };
  const zoom=(sign:number)=>setScale(prev=>Math.min(1.3,Math.max(.78,Math.round((prev+sign*.05)*100)/100)));
  const reset=()=>setScale(1);
  const rules=s.id==='gang'?gangRules:regicideRules;
  // 규칙 쪽은 이름을 모른다: 글 속의 {자리 번호}를 그 사람의 이름으로 바꾼다.
  const message=s.message.replace(/\{(\d)\}/g,(all,i)=>names[Number(i)]??all);
  const turnTitle=watching?'관전 중':s.id==='gang'&&s.phase==='report'?'결과 확인':s.turn<0?'모두 함께':seat===s.turn?'내 차례':names[s.turn]+' 차례';
  return <section className={'bt-game ct-game ct-'+s.id} aria-label={tag.name+' 게임판'}
    onMouseDownCapture={e=>{if(e.button===1){e.preventDefault();reset()}}}
    onAuxClick={e=>{if(e.button===1)e.preventDefault()}}>
    <header className="bt-top">
      <button className="bt-exit" onClick={close}><ChevronLeft size={16}/>{leaveWord(room,clientId)}</button>
      <div><b>{tag.name} {watching&&<em>관전 중</em>}</b><span>{room.title}</span></div>
      <button aria-expanded={guide} onClick={()=>setGuide(!guide)}><BookOpen size={15}/>게임 방법</button>
    </header>
    {watcherChat&&<TableSpeech room={room} speech={speech}/>}
    <div className="ct-stage" onWheel={e=>{if(!guide&&!e.ctrlKey)zoom(-Math.sign(e.deltaY))}}>
      <div className="ct-desk" data-view={scale===1?'home':'custom'}>
        {/* 거지갱스터는 사람들이 칩 앞에 직접 선다(GangCast) — 위쪽 자리 줄이 없다. */}
        {s.id!=='gang'&&<div ref={seats} className="ct-seats">
          {room.players.map((p,i)=><div key={p.id} className={(s.turn===i&&active?'is-turn ':'')+(i===seat?'is-you':'')}>
            <Seat player={p}/><span><b>{p.name}{seat===i?' (나)':''}</b><small>{p.offline?'접속 끊김':s.hands[i].length+'장'}</small></span>
          </div>)}
        </div>}
        <div className="ct-board-window" data-enlarged={scale>1}>
          <div className="ct-felt" style={{transform:'scale('+scale+')'}}>
            {s.id==='gang'?<GangBoard state={s} seat={seat} names={names} play={play} room={room} talk={talk} userId={userId} talker={speech?.userId}/>:<RegicideBoard state={s} seat={seat} names={names} play={play}/>}
          </div>
        </div>
      </div>
      {s.id==='gang'&&policeNear(s)&&<div className="ct-police" aria-hidden="true"><i/><i/><i/><i/></div>}
      {speech&&!watcherChat&&<TableSpeech room={room} speech={speech} seats={seats} walking={s.id==='gang'}/>}
      <aside className="bt-tools" aria-label="카드판 크기 조절">
        <button title="축소" onClick={()=>zoom(-1)}><Minus size={15}/></button>
        <button title="확대" onClick={()=>zoom(1)}><Plus size={15}/></button>
        <button title="기본 크기 · 휠 클릭" onClick={reset}><Focus size={15}/></button>
      </aside>
      {/* 겹창(data-club-layer)은 Esc 가 가장 위의 것부터 닫는다(ClubHost). 끝의 안내는 보드게임과 같은 문장이다. */}
      {guide&&<aside className="bt-guide" data-club-layer="">
        <button data-club-dismiss="" onClick={()=>setGuide(false)} aria-label="게임 방법 닫기"><X size={16}/></button>
        <b>{tag.name} {tag.hint}</b>
        {rules.map((text,i)=><p key={i}>{text}</p>)}
        <p>휠을 굴리면 카드판 크기가 바뀌고, 휠을 누르면 기본 크기로 돌아와요. {CLUB_CHAT_NOTE}</p>
      </aside>}
    </div>
    <footer className="bt-dock">
      <div><b aria-live="polite">{active?turnTitle:room.result}</b><span>{message||'휠을 누르면 기본 크기로 돌아와요.'}</span></div>
      {active?<small>관전 {room.spectators.length}명</small>:
        room.host===clientId?<button className="bt-retry" onClick={()=>send({type:'reset'})}>다시 모이기</button>:<button onClick={close}>{leaveWord(room,clientId)}</button>}
    </footer>
    {/* 관전자는 보드게임처럼 '끝'을 본다(함께 하는 판이라 무승부는 없다). */}
    {s.winners&&ending&&<MatchFX result={watching?'end':s.winners.length?'win':'loss'}/>}
  </section>
}
