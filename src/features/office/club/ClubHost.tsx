import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DoorOpen, Gamepad2 } from 'lucide-react';
import type { OfficeStage } from '../render/OfficeStage';
import { CLUB_CAN_TRICKS, CLUB_LIMIT, clientId, clubLegacy, clubLimit, configureClub, readRooms, refreshClubPeople, takeClubNotice, updateRoom, watchRooms } from './rooms';
import type { HunterPick, Profile, RoomCommand, ClubRoom } from './rooms';
import { games, isMember, leaveWord, practicePlayers } from './clubRules';
import { invitationError, type ClubInvite } from './clubInvite';
import { OfficeFocusPick, isOfficeChatKey, isOfficeTextEntry } from '../domain/officeInput';
import { ClubChat, useTableSpeech, type QuickChat } from './ClubChat';
import { ClubLobby } from './ClubLobby';
import type { CrazyOrder } from '../crazy/crazyRoom';
import { crazyInvited } from '../crazy/online/crazyRooms';
import type { CrazyAd } from '../crazy/online/crazyRooms';
import type { OfficeArt } from '../domain/officeSprite';
import { canPlayCrazyArcade } from '../../playground/featureFlag';
import { gangAuto } from '../cards/gangWait';
import { FreezeRun } from './FreezeRun';
import { MatchFX } from './MatchFX';
import './club.css';

const CardTable=lazy(async()=>({default:(await import('../cards/CardTable')).CardTable}));
const GameTable=lazy(async()=>({default:(await import('./GameTable')).GameTable}));
const CrazyGame=lazy(async()=>({default:(await import('../crazy/ui/CrazyGame')).CrazyGame}));
type Props = {
  stage: OfficeStage; invite?:ClubInvite; clearInvite:()=>void;
  /** 게임방을 닫는다. quiet: 접어 둔 채 방이 사라져 닫는 것(열어 둔 옆 패널 · 포커스를 건드리지 않는다). */
  onDone:(quiet?:boolean)=>void; userId:string; name:string; avatar?:string; walk?:string;
  users:readonly Profile[]; chat?:ReactNode; quickChat?:QuickChat; onRoom:(room?:ClubRoom)=>void;
  /**
   * 대기실을 접어 두었나(파티 구함 — v1.170.0, 한솔 결정 13). 접어 둔 동안은 사무실을 그대로 돌아다니고 위쪽에 작은 표만 남는다. 방을 만들거나
   * 참가하면 접고, 판이 시작되면 편다. 펴고 접는 곳은 화면(OfficeView)이 쥔다 — 접어 둔 동안 사무실의 단추 · 채팅이 다시 보여야 한다.
   */
  folded?:boolean; onFold?:(fold:boolean)=>void;
  /** 접어 둔 사이 방이 사라진 까닭을 사무실 알림으로(게임방의 알림 줄이 보이지 않는다). */
  onNotice?:(text:string)=>void;
  /** 내 캐릭터의 네 방향 그림(미친놈들 아케이드의 내 모습) · 동료의 것(아직 그리지 않았으면 없다. 늘 같은 함수다). */
  drawn?:{avatar:OfficeArt;custom:boolean}; artOf?:(user:string)=>OfficeArt|undefined;
  /** 동료들이 열어 둔 미친놈들 아케이드의 방과, 열린 방이 있는지 묻기(useCrazyRooms.ts). */
  crazies?:readonly CrazyAd[]; askCrazies?:()=>void;
};

export function ClubHost({stage,invite,clearInvite,onDone,userId,name,avatar,walk,users,chat,quickChat,onRoom,folded=false,onFold,onNotice,drawn,artOf,crazies,askCrazies}:Props){
  const [rooms,refresh]=useState(()=>{
    configureClub({id:userId,name,avatar,walk},users);
    return readRooms();
  });
  const [error,setError]=useState('');
  const [confirm,ask]=useState(false);
  const [limit,setLimit]=useState(clubLimit);
  // 미친놈들 아케이드: 방도 통로도 따로라 아래의 방(room)과 섞이지 않는다. 떠 있는 동안 키는 모두 그 게임의 것이고, 덮인 사무실은 그리지 않는다.
  const [crazy,setCrazy]=useState<CrazyOrder|CrazyAd>();
  useEffect(()=>{askCrazies?.()},[askCrazies]);
  useEffect(()=>{if(!crazy)return;stage.clubRest(true);return()=>stage.clubRest(false)},[stage,crazy]);
  // 얼음땡의 술래 고르기(방장 — 결정 8). 판을 시작할 때 싣는다.
  const [hunter,setHunter]=useState<HunterPick>('host');
  const hunterRef=useRef(hunter);hunterRef.current=hunter;
  const foldRef=useRef(onFold);foldRef.current=onFold;
  const room=rooms.find(r=>isMember(r,clientId));
  const speech=useTableSpeech(room,quickChat?.lines,userId);
  const id=room?.id;
  const current=useRef(room);current.current=room;
  const host=room?.host===clientId;
  const spectator=!!room?.spectators.some(p=>p.id===clientId);
  const ice=room?.phase==='play'&&room.game==='freeze';
  const lobby=!room||room.phase==='waiting';
  // 남이 보는 방(사람 참가자나 관전자가 있다). 연습 상대하고만 하는 판은 하루 몫을 다 써도 이 PC 안에서 그대로 논다.
  const shared=!!room&&(room.spectators.length>0||room.players.some(p=>!p.bot&&p.id!==clientId));
  const send=useCallback(async(cmd:RoomCommand,to?:string)=>{
    try{
      const iceCount=cmd.type==='start'&&current.current?.game==='freeze' ? current.current.players.length :
        cmd.type==='create'&&cmd.game==='freeze'&&cmd.quick ? practicePlayers('freeze',cmd.max) : 0;
      if(iceCount>=2&&!stage.iceStarts(iceCount)){
        setError('실내에 출발 자리가 부족해요. 인원을 줄이거나 가구를 옮겨 주세요.');
        return;
      }
      // 탁자: F · 누르기로 연 방은 그 탁자(table — 앞 버전과 같다). 위쪽 메뉴로 연 방은 판이 시작될 때 내게서 가까운 빈 탁자(playTable — 결정 13).
      let action:RoomCommand=cmd.type==='create'&&cmd.game!=='freeze'?{...cmd,table:stage.clubTable()}:cmd;
      if(action.type==='create'&&action.quick&&action.game!=='freeze'&&!action.table){const near=stage.clubNearTable();if(near)action={...action,playTable:near}}
      const r=current.current;
      if(cmd.type==='start'&&r){
        // 술래(결정 8): 옛 앱이 낀 방은 방장 그대로다 — 옛 앱은 늘 방장이 술래라고 여겨 판이 어긋난다.
        if(r.game==='freeze'){const pick=clubLegacy(r).length?'host':hunterRef.current;if(pick!=='host')action={...cmd,hunter:pick}}
        else if(!r.table){const near=stage.clubNearTable();if(near)action={...cmd,playTable:near}}
      }
      const error=await updateRoom(to??current.current?.id??'',action,name);
      setError(error);
      if(!error){
        ask(false);
        // 방을 만들거나 참가하면 대기실을 접고 사무실을 돌아다니며 기다린다(파티 구함). 연습 상대와 바로 시작하는 판은 접지 않는다.
        if((cmd.type==='create'&&!cmd.quick)||cmd.type==='join')foldRef.current?.(true);
      }
    }catch{setError('방에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.')}
  },[name,stage]);
  useEffect(()=>{
    const read=()=>{
      refresh(readRooms());
      setLimit(clubLimit());
      // 참가하던 방이 남의 사정(방장이 닫음 · 연결이 끊김 · 다시 들어가기 실패)으로 사라졌으면 그 까닭을 알린다.
      const gone=takeClubNotice();
      if(gone)setError(gone);
    };
    const un=watchRooms(read);
    read();
    return un;
  },[userId]);
  useEffect(()=>{refreshClubPeople(users)},[users]);

  // 사무실에서 본 방 제목만 믿고 참가시키지 않는다. 로비가 현재 방 정보를 다시 받으면
  // 방장과 모집 상태를 대조한 후 기존 참가 경로로 한 번만 요청한다.
  const requested=useRef<ClubInvite>();
  // 미친놈들 아케이드의 방장을 눌러 온 것이면 그 방으로 바로 들어간다. 자리가 있는지는 방장이 정한다.
  useEffect(()=>{
    const ad=invite&&!room?crazyInvited(invite,crazies??[]):null;
    if(ad===null)return;
    clearInvite();
    if(ad)setCrazy(ad);else setError('모집이 끝났거나 방장과 연결되지 않아요.');
  },[invite,crazies,room,clearInvite]);
  useEffect(()=>{
    if(!invite||requested.current===invite)return;
    if(room){clearInvite();return}
    const found=rooms.find(r=>r.id===invite.id);
    if(!found)return;
    requested.current=invite;
    const reason=invitationError(invite,found);
    if(reason){setError(reason);clearInvite();return}
    void send({type:'join'},invite.id).finally(clearInvite);
  },[invite,clearInvite,room,rooms,send]);
  useEffect(()=>{
    if(!invite)return;
    const timer=window.setTimeout(()=>{
      if(requested.current===invite)return;
      setError('모집이 끝났거나 방장과 연결되지 않아요.');clearInvite();
    },4800);
    return ()=>window.clearTimeout(timer);
  },[invite,clearInvite]);
  useEffect(()=>{
    if(!error)return;
    const t=setTimeout(()=>setError(''),Math.max(3800,error.length*110));return()=>clearTimeout(t); // 긴 까닭은 읽을 만큼 둔다
  },[error]);
  useEffect(()=>{onRoom(room)},[room,onRoom]);
  useEffect(()=>()=>onRoom(),[onRoom]);
  const roster=room?.players;
  const phase=room?.phase;
  // 접는 것은 대기 중에만이다: 판이 시작되면(대기실 밖) 편다.
  const canFold=!!room&&phase==='waiting';
  const shownFolded=folded&&canFold;
  const fold=useMemo(()=>canFold&&onFold?()=>onFold(true):undefined,[canFold,onFold]);
  useEffect(()=>{if(folded&&room&&phase!=='waiting')foldRef.current?.(false)},[folded,room,phase]);
  // 접어 둔 사이 방이 사라졌다(방장이 닫음 · 내가 나감 · 연결이 끊김): 게임방을 닫고 까닭은 사무실 알림으로.
  const inRoom=useRef(false);
  useEffect(()=>{
    if(room){inRoom.current=true;return}
    const was=inRoom.current;inRoom.current=false;
    if(!was||!folded)return;
    if(error)onNotice?.(error);
    stage.clubExit();onDone(true);
  },[room,folded,error,onNotice,stage,onDone]);
  // 무대(결정 13): 로비 · 대기실 · 구경 · 게임판이 화면을 덮는 동안은 무대가 키를 받지 않고, 접어 두면 돌아다닌다. 탁자에 앉는 것은 보드 · 카드게임이
  // 실제로 시작된 참가자뿐이다 — 판이 끝나거나(결과) 방을 나가면 일어나 앉기 전 자리로 돌아간다. 구경하는 사람은 앉지 않고 연습 상대만 탁자에 보인다.
  // 얼음땡은 FreezeRun 이 무대를 쥔다.
  const seated=!!room&&phase==='play'&&room.game!=='freeze';
  const sitting=seated&&!!roster?.some(p=>p.id===clientId);
  const tableKey=room?.table??room?.playTable;
  useEffect(()=>{
    if(ice)return;
    stage.clubCover(!shownFolded);
    stage.clubHold(seated?tableKey:0,seated?roster:[],sitting?roster?.findIndex(p=>p.id===clientId):-1);
    stage.clubGuests(seated?roster?.filter(p=>p.bot).length??0:0);
    if(!id)ask(false);
  },[stage,ice,roster,tableKey,id,seated,sitting,shownFolded]);
  // 대기실의 술래 고르기: 고른 사람이 나가면 방장으로 돌아간다(그 사람이 다시 와도 다시 고른다).
  useEffect(()=>{
    if(hunter!=='host'&&hunter!=='random'&&!roster?.some(p=>p.id===hunter))setHunter('host');
  },[roster,hunter]);
  const close=useCallback(()=>{
    if(invite)return;
    if(current.current){
      if(spectator){void send({type:'leave'});return}
      ask(true);
      return;
    }
    stage.clubExit();onDone();
  },[stage,onDone,spectator,send,invite]);
  const focusPick=useRef(new OfficeFocusPick());
  useEffect(()=>{
    const focus=(e:FocusEvent)=>focusPick.current.enter(e.target as HTMLElement);
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing||e.keyCode===229||e.defaultPrevented)return;
      const focused=document.activeElement as HTMLElement|null;
      const chatToggle=document.querySelector<HTMLButtonElement>('.club-host .office-chat-toggle');
      if (chatToggle && !confirm) {
        const active=chatToggle.getAttribute('aria-pressed')==='true';
        if (e.code==='Escape' && active) {
          e.preventDefault();e.stopImmediatePropagation();chatToggle.click();return;
        }
        if (!isOfficeTextEntry(focused) && !focused?.closest('[role="dialog"]') && isOfficeChatKey(e,focused,focusPick.current.byKeyboard(focused))) {
          const input=document.querySelector<HTMLInputElement>('.club-host .office-chat-field input');
          if(!input)return;
          e.preventDefault();e.stopImmediatePropagation();
          input.focus({preventScroll:true});
          return;
        }
      }
      if(e.code!=='Escape')return;
      if((e.target as HTMLElement|null)?.closest?.('input,textarea,[contenteditable="true"]'))return;
      e.preventDefault();e.stopImmediatePropagation();
      // 누르고 있어 되풀이된 것은 세지 않는다(한 번 누르면 하나만 닫힌다).
      if(e.repeat)return;
      if(confirm){ask(false);return}
      // 열려 있는 것이 먼저다: 게임 안의 겹창(게임 방법 · 규칙 · 승격 고르기)이 열려 있으면 가장 위의 것부터 닫는다.
      const layers=document.querySelectorAll<HTMLElement>('.club-host [data-club-layer]');
      const dismiss=layers[layers.length-1]?.querySelector<HTMLElement>('[data-club-dismiss]');
      if(dismiss){dismiss.click();return}
      // 대기실의 Esc 는 방을 떠나지 않고 접는다(파티 구함 — 돌아다니며 기다린다). 떠나는 길은 아래 단추 하나다.
      if(fold){fold();return}
      close();
    };
    // 접어 둔 동안은 키가 사무실의 것이다(Esc · Enter 채팅도 사무실이 받는다).
    if(shownFolded||crazy)return;
    window.addEventListener('focusin',focus,true);
    window.addEventListener('keydown',key,true);
    return()=>{window.removeEventListener('focusin',focus,true);window.removeEventListener('keydown',key,true)};
  },[confirm,close,fold,shownFolded,crazy]);
  const bot=room?.cards ? room.players.some((p,i)=>p.bot&&(room.cards!.turn<0||room.cards!.turn===i)) :
    room?.state&&room.players[room.state.turn]?.bot;
  const ply=(room?.cards??room?.state)?.ply,started=room?.started;
  useEffect(()=>{
    if(!bot||!host||room?.phase!=='play'||ply===undefined||!started)return;
    const t=setTimeout(()=>void send({type:'play',ply,started}),690);
    return()=>clearTimeout(t);
  },[id,bot,ply,started,send,room?.phase,host]);
  // 거지갱스터: 칩을 바꿀 시간이 끝나거나, 제때 뒤집지 않은 패가 있거나, 결과를 다 봤으면 넘긴다. 재는 것은 방장의 화면 하나다(gangWait.ts).
  const auto=host&&room?.phase==='play'&&room.cards?.id==='gang'?gangAuto(room.cards,room.players):null;
  useEffect(()=>{
    if(!auto||ply===undefined||!started)return;
    const t=setTimeout(()=>void send({type:'play',ply,started,action:{type:'place',to:auto.code,label:''}}),auto.ms);
    return()=>clearTimeout(t);
  // 같은 기다림(key)이면 그사이 화면이 다시 그려져도 처음에 건 것을 그대로 둔다.
  },[auto?.key,ply,started,send]); // eslint-disable-line react-hooks/exhaustive-deps
  const reconnect=room?.players.find(p=>p.offline);
  const freezeEnd=room?.game==='freeze'&&room.phase==='result'&&[1,2].includes(room.resultCode);
  const leaving=room?leaveWord(room,clientId):'';
  // 기다림의 끝을 알린다: 방장이 이만큼 돌아오지 않으면 방이 닫힌다(clubNetwork 의 GRACE 125초).
  const waiting=reconnect&&reconnect.name+' 님이 다시 연결되기를 기다려요.'+(reconnect.id===room?.host?' 2분 안에 돌아오지 않으면 방이 닫혀요.':'');
  const status=error||(limit==='spent'&&shared?CLUB_LIMIT.spent:'')||waiting;
  const confirmBox=confirm&&<div className="club-summary" role="dialog" aria-modal="true"><div>
    <h3>{host?'방을 닫을까요?':'방에서 나갈까요?'}</h3>
    <p>{host&&shared?'다른 참가자도 로비로 돌아가요.':!host&&room?.phase==='play'?'진행 중인 게임은 여기서 끝나요.':'게임 로비로 돌아가요.'}</p>
    <button onClick={()=>ask(false)}>취소</button>
    <button className="club-primary" onClick={()=>void send({type:'leave'})}>{leaving||'방 나가기'}</button>
  </div></div>;
  // 접어 둔 대기실(파티 구함): 위쪽의 작은 표 하나. 사무실은 그대로 돌아다닌다. 머리 위의 '파티 구함' 표시는 사무실이 띄운다(watchClubPlayers).
  if(shownFolded&&room)return <div className="club-host club-folded">
    <div className="club-party" role="group" aria-label={room.title+' 파티 구함'}>
      <Gamepad2 size={16} aria-hidden="true"/>
      <span><strong>{room.title}</strong><small>{games[room.game].name} {host?'파티 구함':'대기 중'} ({room.players.length}/{room.max})</small></span>
      <button type="button" className="club-party-open" onClick={()=>onFold?.(false)}>대기실</button>
      <button type="button" className="club-party-leave" onClick={close} aria-label={leaving} title={leaving}><DoorOpen size={15} aria-hidden="true"/></button>
    </div>
    {status&&<div role="status" className="club-error">{status}</div>}
    {confirmBox}
  </div>;
  if(crazy)return <div className="club-host" data-office-keys="">
    <Suspense fallback={<div className="club-summary">방귀를 모으고 있어요…</div>}><CrazyGame order={crazy} me={{name,user:userId,drawn}} artOf={artOf} onExit={why=>{setCrazy(undefined);if(why)setError(why);askCrazies?.()}}/></Suspense>
  </div>;
  const nameOf=(user:string)=>users.find(one=>one.id===user)?.name??'동료';
  const legacyNames=room&&host&&room.game==='freeze'&&lobby?room.players.filter(p=>clubLegacy(room).includes(p.id)).map(p=>p.name):[];
  const plainNames=room&&host&&room.game==='freeze'&&lobby?room.players.filter(p=>clubLegacy(room,CLUB_CAN_TRICKS).includes(p.id)).map(p=>p.name):[];
  return <div className={'club-host '+(lobby?'club-lobby-open'+(!room&&!invite?' club-browsing':''):ice?'club-freezing':'club-playing')} data-office-keys="">
    {lobby?<ClubLobby rooms={rooms} room={room} nick={name} send={send} close={close} limit={limit}
      hunter={hunter} onHunter={setHunter} legacy={legacyNames} plain={plainNames} fold={fold} crazy={canPlayCrazyArcade()?setCrazy:undefined}
      crazies={crazies} nameOf={nameOf} me={userId}/>:
      ice?<><FreezeRun key={room.started} room={room} me={clientId} stage={stage} finish={winner=>void send({type:'finish',winner})}/>
        <button className="club-ice-leave" style={{right:chat?64:12}} onClick={close}>{leaving}</button></>:
      room.cards?<Suspense fallback={<div className="club-summary">카드를 섞고 있어요…</div>}>
        <CardTable speech={speech} talk={quickChat?.lines} userId={userId} key={room.started} room={room} state={room.cards} send={send} close={close}/>
      </Suspense>:room.state&&(room.phase==='play'||room.state.winners!==null)?
        <Suspense fallback={<div className="club-summary">게임판 준비 중…</div>}>
          <GameTable speech={speech} key={room.started} room={room} state={room.state} send={send} close={close}/>
        </Suspense>:
        <div className="club-summary"><div><small>경기 끝</small><h2>{room.result}</h2>
          <button onClick={close}>{leaving}</button>
          {host&&<button className="club-primary" onClick={()=>void send({type:'reset'})}>다시 모이기</button>}
        </div>{freezeEnd&&<MatchFX result={(room.resultCode===1)===((room.hunter??room.host)===clientId)?'win':'loss'}/>}</div>}
    {chat}
    {invite&&!room&&<div className="club-summary" role="status"><div>{invite.title} 참가 중…</div></div>}
    {quickChat&&!quickChat.panelOpen&&!confirm&&<ClubChat chat={quickChat} userId={userId}/>}
    {status&&<div role="status" className="club-error">{status}</div>}
    {confirmBox}
  </div>
}
