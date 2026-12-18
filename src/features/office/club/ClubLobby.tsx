import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Bot, Check, ChevronDown, Crown, DoorOpen, Eye, Gamepad2, LogIn, Play, Plus, UserRound, UsersRound, X } from 'lucide-react';
import { CLUB_LIMIT, clientId, gameNotes, games, leaveWord, practicePlayers, seatColors, minPlayers } from './rooms';
import type { ClubGame, ClubRoom, RoomCommand } from './rooms';
import { GameMini } from './GameMini';
import './lobby.css';

interface Props {
  rooms: ClubRoom[];
  room: ClubRoom | undefined;
  nick: string;
  send: (cmd: RoomCommand, id?: string) => void;
  /** 로비를 닫는다. 방에 있으면 방 나가기(방장은 방 닫기)의 확인을 연다 — 대기실을 떠나는 길은 모두 이것 하나를 거친다. */
  close: () => void;
  /** 오늘 함께 쓸 수 있는 양(사무실 실시간의 하루 몫). 없으면 평소다. */
  limit?: 'normal' | 'slow' | 'spent';
}
const mainGames = Object.keys(games) as ClubGame[];
const tint = (color: string) => ({ '--cl-tint': color }) as CSSProperties;
type Filter = 'all' | 'waiting' | 'play';
const filters = {all:'전체',waiting:'모집 중',play:'진행 중'} as const;
const isFull = (room: ClubRoom) => room.phase === 'waiting'
  ? room.players.length >= room.max : room.spectators.length >= 36;

function RoomList({rooms,send}:Pick<Props,'rooms'|'send'>) {
  const [filter,setFilter] = useState<Filter>('all');
  const waiting = rooms.filter(r=>r.phase==='waiting').sort((a,b)=>
    Number(isFull(a))-Number(isFull(b)) || b.updated-a.updated);
  // 턴마다 목록이 움직이지 않게 시작 시각 순으로 정렬한다. 얼음땡은 진행 도중 입장할 수 없다.
  const play = rooms.filter(r=>r.phase==='play' && r.game!=='freeze').sort((a,b)=>b.started-a.started);
  const lists = { all:[...waiting,...play], waiting, play };
  const empty = {
    all:'아직 열린 방이 없어요. 첫 방을 만들어 보세요.',
    waiting:'지금은 모집 중인 방이 없어요.',
    play:'지금은 관전할 수 있는 방이 없어요.',
  };
  return <section className="cl-rooms" aria-label="게임방 목록">
    <div className="cl-filters" role="group" aria-label="방 상태">
      {(Object.keys(filters) as Filter[]).map(key=><button key={key} type="button" aria-pressed={filter===key}
        onClick={()=>setFilter(key)}>{filters[key]} <span>{lists[key].length}</span></button>)}
    </div>
    <div className="cl-room-list" key={filter}>
      {!lists[filter].length && <p className="cl-empty"><UsersRound size={19}/>{empty[filter]}</p>}
      {lists[filter].map(r=>{
        const live=r.phase==='play', full=isFull(r);
        const people=r.players.map(p=>p.name).join(' · ');
        const owner=r.players.find(p=>p.id===r.host)?.name ?? r.players[0]?.name;
        return <div className="cl-entry" key={r.id} role="group" aria-label={r.title} data-playing={live}>
          <div className="cl-game"><GameMini game={r.game}/></div>
          <div className="cl-text">
            <strong title={r.title}>{r.title}</strong>
            <span title={people}>{games[r.game].name} · {owner}{live && r.players.length>1 && ' 외 '+(r.players.length-1)+'명'}</span>
          </div>
          <small>{live?<><Eye aria-label="관전자" size={13}/>{r.spectators.length}명</>:r.players.length+'/'+r.max+'명'}</small>
          <button type="button" className="cl-join" aria-disabled={full||undefined}
            onClick={()=>{if(full)return;send({type:live?'spectate':'join'},r.id)}}>
            {full ? (live?'관전 마감':'정원 마감') : live ? <><Eye size={14}/>관전</> : <><LogIn size={14}/>참가</>}
          </button>
        </div>;
      })}
    </div>
  </section>;
}

export function ClubLobby({ rooms, room, nick, send, close, limit = 'normal' }: Props) {
  const [game, setGame] = useState<ClubGame>(room?.game ?? 'chess');
  const [title, setTitle] = useState('');
  const [max, setMax] = useState(room?.max ?? games[game].max);
  const min=minPlayers(room?.game??game);
  const missing=room?min-room.players.length:0;
  if (room && room.phase !== 'waiting') return null;
  const host = room?.host === clientId;
  const fallback = games[game].name + ' 한 판';
  const selectGame = (next: ClubGame) => {
    if (next === game) return;
    setGame(next);
    setMax(games[next].max);
  };
  const create = (quick: boolean) => send({type:'create', game, title:title.trim() || fallback, max, quick});
  // 바로 시작하는 연습 판의 연습 상대 수(나를 뺀 사람 수). 얼음땡은 정원을 따르되 정원이 더 커도 4명까지다.
  const practice = practicePlayers(game, max) - 1;
  const fixedMax = games[game].max === 2;
  return (
    <aside className="club-lobby" aria-label="게임 로비" data-office-keys="">
      <header className="cl-head">
        <Gamepad2 size={22} aria-hidden="true" />
        <h2>{room ? '대기실' : '게임 로비'}</h2>
        <span className="cl-local">{nick}</span>
        {/* 대기실에서는 아래의 방 나가기(방장은 방 닫기) 하나로 떠난다 — 같은 일을 다른 이름으로 두 번 두지 않는다. */}
        {!room && <button type="button" className="cl-done" onClick={close}>닫기</button>}
      </header>
      {!room ? (
        <div className="cl-hub">
          <div className="cl-setup">
            <div className="cl-grid" role="group" aria-label="게임 선택">
              {mainGames.map(key => {
                const item = games[key], selected = key === game;
                return (
                  <button key={key} type="button" className="cl-card" aria-pressed={selected} aria-label={item.name} title={item.name+' '+item.hint+' · '+(item.max===2?'2':minPlayers(key)+'–'+item.max)+'인'+(gameNotes[key]?' · '+gameNotes[key]:'')}
                    onClick={() => selectGame(key)}>
                    <GameMini game={key} />
                    <b>{item.name}</b>
                    <small>{item.hint}</small>
                    {selected && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            <form className="cl-create" onSubmit={e=>{e.preventDefault();create(false)}}>
              <label>방 제목<input value={title} maxLength={20} onChange={e=>setTitle(e.target.value)} placeholder={fallback} /></label>
              <label>정원
                <select value={max} aria-disabled={fixedMax||undefined} onChange={e=>{if(fixedMax)return;setMax(Number(e.target.value))}}>
                  {Array.from({length:games[game].max-min+1}, (_,i)=><option key={i} value={i+min}>{i+min}명</option>)}
                </select><ChevronDown size={14}/>
              </label>
              <div className="cl-commands">
                <button type="button" className="cl-action cl-practice" onClick={()=>create(true)}
                  title={game==='freeze'?'얼음땡 연습 판은 정원이 더 커도 4명까지예요.':undefined}><Play size={14} fill="currentColor" />연습 상대 {practice}명과 바로 시작</button>
                <button type="submit" className="cl-action cl-prime"><Plus size={16} />방 만들기</button>
              </div>
            </form>
            {limit !== 'normal' && <p className="cl-limit" role="status">{limit === 'spent' ? CLUB_LIMIT.practice : CLUB_LIMIT.slow}</p>}
          </div>
          <RoomList rooms={rooms} send={send}/>
        </div>
      ) : (
        <>
          <div className="cl-scroll">
            <div className="cl-room-banner">
              <GameMini game={room.game} />
              <div className="cl-text"><span>{games[room.game].name} · {games[room.game].hint}</span><strong>{room.title}</strong>
                {gameNotes[room.game] && <small className="cl-rule">{gameNotes[room.game]}</small>}</div>
            </div>
            <div className="cl-line"><h3>참가자 <em>{room.players.length}/{room.max}</em></h3></div>
            <ol className="cl-seats">
              {room.players.map((p,i)=>(
                <li key={p.id} style={tint(seatColors[i])}>
                  <i>{p.bot ? <Bot size={18} /> : <UserRound size={17} />}</i>
                  <strong>{p.name}</strong>
                  {p.id===clientId&&<small>나</small>}
                  {p.bot&&<small>연습 상대</small>}
                  {p.id===room.host&&<span><Crown size={14} />방장</span>}
                  {host&&p.bot&&<button type="button" className="cl-close" onClick={()=>send({type:'bot',message:p.id})}
                    aria-label={p.name+' 연습 상대 빼기'} title="연습 상대 빼기"><X size={15}/></button>}
                </li>
              ))}
            </ol>
            {host && room.players.length<room.max && <button type="button" className="cl-add" onClick={()=>send({type:'bot'})}><Plus size={15}/>연습 상대 추가</button>}
            <p className="cl-note" role="status">
              {!host ? '방장이 게임을 시작하면 함께 입장해요.' : missing>0 ?
                missing+'명 더 모이면 시작할 수 있어요. 연습 상대를 추가하거나 동료를 기다려 보세요.' :
                '지금 모인 인원으로 시작할 수 있어요.'}
            </p>
          </div>
          <footer className="cl-footer">
            {host&&<button type="button" className="cl-action cl-prime" aria-disabled={missing>0||undefined} onClick={()=>{if(missing>0)return;send({type:'start'})}}><Play size={14} fill="currentColor" />게임 시작</button>}
            <button type="button" className="cl-action" onClick={close} title={host?'방장이 나가면 방이 닫혀요.':'로비로 돌아가기'}><DoorOpen size={16}/>{leaveWord(room,clientId)}</button>
          </footer>
        </>
      )}
    </aside>
  );
}
