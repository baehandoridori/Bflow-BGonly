import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { OfficeStage } from '../render/OfficeStage';
import { clientId, configureClub, readRooms, refreshClubPeople, updateRoom, watchRooms } from './rooms';
import type { Profile, RoomCommand } from './rooms';
import { isMember } from './clubRules';
import { ClubLobby } from './ClubLobby';
import { FreezeRun } from './FreezeRun';
import { MatchFX } from './MatchFX';
import './club.css';

const GameTable=lazy(async()=>({default:(await import('./GameTable')).GameTable}));
type Props = {
  stage: OfficeStage; onDone:()=>void; userId:string; name:string; avatar?:string;
  users:readonly Profile[]; chat?:ReactNode;
};

export function ClubHost({stage,onDone,userId,name,avatar,users,chat}:Props){
  const [rooms,refresh]=useState(()=>{
    configureClub({id:userId,name,avatar},users);
    return readRooms();
  });
  const [error,setError]=useState('');
  const [confirm,ask]=useState(false);
  const room=rooms.find(r=>isMember(r,clientId));
  const id=room?.id;
  const current=useRef(room);current.current=room;
  const host=room?.host===clientId;
  const spectator=!!room?.spectators.some(p=>p.id===clientId);
  const ice=room?.phase==='play'&&room.game==='freeze';
  const lobby=!room||room.phase==='waiting';
  const send=useCallback(async(cmd:RoomCommand,to?:string)=>{
    try{
      const iceCount=cmd.type==='start'&&current.current?.game==='freeze' ? current.current.players.length :
        cmd.type==='create'&&cmd.game==='freeze'&&cmd.quick ? Math.min(4,cmd.max) : 0;
      if(iceCount>=2&&!stage.iceStarts(iceCount)){
        setError('실내에 출발 자리가 부족해요. 인원을 줄이거나 가구를 옮겨 주세요.');
        return;
      }
      const error=await updateRoom(to??current.current?.id??'',cmd,name);
      setError(error);
      if(!error)ask(false);
    }catch{setError('방에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.')}
  },[name,stage]);
  useEffect(()=>{
    const read=()=>refresh(readRooms());
    const un=watchRooms(read);
    read();
    return un;
  },[userId]);
  useEffect(()=>{refreshClubPeople(users)},[users]);
  useEffect(()=>{
    if(!error)return;
    const t=setTimeout(()=>setError(''),3800);return()=>clearTimeout(t);
  },[error]);
  useEffect(()=>{if(!ice)stage.clubHold()},[ice,stage]);
  const practiceCount=lobby ? room?.players.filter(p=>p.bot).length??0 : 0;
  useEffect(()=>{
    if(!ice)stage.clubGuests(practiceCount);
    if(!id)ask(false);
  },[stage,ice,practiceCount,id]);
  const close=useCallback(()=>{
    if(current.current){
      if(spectator){void send({type:'leave'});return}
      ask(true);
      return;
    }
    stage.clubExit();onDone();
  },[stage,onDone,spectator,send]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      const chatToggle=document.querySelector<HTMLButtonElement>('.club-host .office-chat-toggle');
      if (!e.isComposing && !e.defaultPrevented && chatToggle) {
        const active=chatToggle.getAttribute('aria-pressed')==='true';
        if (e.code==='Escape' && active) {
          e.preventDefault();e.stopImmediatePropagation();chatToggle.click();return;
        }
        if (e.code==='Enter' && !e.repeat && !(e.target as HTMLElement|null)?.closest?.('input,textarea,button,[contenteditable="true"]')) {
          e.preventDefault();e.stopImmediatePropagation();
          if (!active) chatToggle.click();
          requestAnimationFrame(()=>document.querySelector<HTMLElement>('.club-host .office-chat-panel :is(input,textarea)')?.focus());
          return;
        }
      }
      if(e.isComposing||e.defaultPrevented||e.code!=='Escape')return;
      if((e.target as HTMLElement|null)?.closest?.('input,textarea,[contenteditable="true"]'))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(confirm)ask(false);else close();
    };
    window.addEventListener('keydown',key,true);
    return()=>window.removeEventListener('keydown',key,true);
  },[confirm,close]);
  const bot=room?.state&&room.players[room.state.turn]?.bot;
  const ply=room?.state?.ply,started=room?.started;
  useEffect(()=>{
    if(!bot||!host||room?.phase!=='play'||ply===undefined||!started)return;
    const t=setTimeout(()=>void send({type:'play',ply,started}),690);
    return()=>clearTimeout(t);
  },[id,bot,ply,started,send,room?.phase,host]);
  const reconnect=room?.players.find(p=>p.offline);
  const freezeEnd=room?.game==='freeze'&&room.phase==='result'&&[1,2].includes(room.resultCode);
  return <div className={'club-host '+(lobby?'club-lobby-open':ice?'club-freezing':'club-playing')} data-office-keys="">
    {lobby?<ClubLobby rooms={rooms} room={room} nick={name} send={send} close={close}/>:
      ice?<><FreezeRun key={room.started} room={room} me={clientId} stage={stage} finish={message=>void send({type:'finish',message})}/>
        <button className="club-ice-leave" style={{right:chat?64:12}} onClick={close}>나가기</button></>:
      room.state&&(room.phase==='play'||room.state.winners!==null)?
        <Suspense fallback={<div className="club-summary">게임판 준비 중…</div>}>
          <GameTable key={room.started} room={room} state={room.state} send={send} close={close}/>
        </Suspense>:
        <div className="club-summary"><div><small>경기 종료</small><h2>{room.result}</h2>
          <button onClick={()=>void send({type:'leave'})}>방 나가기</button>
          {host&&<button className="club-primary" onClick={()=>void send({type:'reset'})}>다시 모이기</button>}
        </div>{freezeEnd&&<MatchFX result={(room.resultCode===1)===host?'win':'loss'}/>}</div>}
    {!lobby&&chat}
    {error?<div role="status" className="club-error">{error}</div>
      :reconnect&&<div role="status" className="club-error">{reconnect.name} 님이 다시 연결되기를 기다려요.</div>}
    {confirm&&<div className="club-summary" role="dialog" aria-modal="true"><div>
      <h3>{host?'방을 닫을까요?':'방에서 나갈까요?'}</h3>
      <p>{host?'다른 참가자도 로비로 돌아갑니다.':room?.phase==='play'?'진행 중인 게임은 여기서 끝나요.':'게임 로비로 돌아갑니다.'}</p>
      <button onClick={()=>ask(false)}>취소</button>
      <button className="club-primary" onClick={()=>void send({type:'leave'})}>방 나가기</button>
    </div></div>}
  </div>
}
