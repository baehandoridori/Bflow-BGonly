import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Spade, Castle, Bot, Check, ChevronDown, Crown, DoorOpen, Gamepad2, Play, Plus, UserRound, UsersRound, X } from 'lucide-react';
import { clientId, games, seatColors, minPlayers } from './rooms';
import type { ClubGame, ClubRoom, RoomCommand } from './rooms';
import { GameMini } from './GameMini';
import './lobby.css';

interface Props {
  rooms: ClubRoom[];
  room: ClubRoom | undefined;
  nick: string;
  send: (cmd: RoomCommand, id?: string) => void;
  close: () => void;
}
const mainGames = Object.keys(games) as ClubGame[];
const tint = (color: string) => ({ '--cl-tint': color }) as CSSProperties;
export function ClubLobby({ rooms, room, nick, send, close }: Props) {
  const [game, setGame] = useState<ClubGame>(room?.game ?? 'chess');
  const [title, setTitle] = useState('');
  const [max, setMax] = useState(room?.max ?? games[game].max);
  const min=minPlayers(room?.game??game);
  const missing=room?min-room.players.length:0;
  if (room && room.phase !== 'waiting') return null;
  const host = room?.host === clientId;
  const waiting = rooms.filter(r => r.phase === 'waiting').sort((a, b) =>
    Number(a.players.length >= a.max) - Number(b.players.length >= b.max) || b.updated - a.updated);
  const fallback = games[game].name + ' 한 판';
  const selectGame = (next: ClubGame) => {
    if (next === game) return;
    setGame(next);
    setMax(games[next].max);
  };
  const create = (quick: boolean) => send({type:'create', game, title:title.trim() || fallback, max, quick});
  return (
    <aside className="club-lobby" aria-label="게임 로비" data-office-keys="">
      <header className="cl-head">
        <Gamepad2 size={22} aria-hidden="true" />
        <h2>{room ? '대기실' : '게임 로비'}</h2>
        <span className="cl-local">{nick}</span>
        <button type="button" className="cl-close" onClick={close} aria-label="로비 닫기"><X size={18} /></button>
      </header>
      {!room ? (
        <div className="cl-scroll">
          {rooms.some(r=>r.phase==='play' && r.game!=='freeze') && <section className="cl-live" aria-label="관전할 수 있는 방">
            <div className="cl-line"><h3>진행 중인 대국</h3></div>
            {rooms.filter(r=>r.phase==='play' && r.game!=='freeze').map(r=><div className="cl-entry" key={r.id}>
              <div className="cl-game"><GameMini game={r.game}/></div>
              <div className="cl-text"><strong>{r.title}</strong><span>{games[r.game].name} · {r.players.map(p=>p.name).join(' vs ')}</span></div>
              <small>관전 {r.spectators.length}명</small>
              <button type="button" className="cl-join" onClick={()=>send({type:'spectate'},r.id)}>관전</button>
            </div>)}
          </section>}
          <div className="cl-grid" role="group" aria-label="게임 선택">
            {mainGames.map(key => {
              const item = games[key], selected = key === game;
              return (
                <button key={key} type="button" className="cl-card" aria-pressed={selected} aria-label={item.name}
                  onClick={() => selectGame(key)}>
                  <GameMini game={key} />
                  <b>{item.name}</b>
                  <small>{item.hint}</small>
                  <span className="cl-capacity">{item.max===2?'2':minPlayers(key)+'–'+item.max}인</span>
                  {selected && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                </button>
              );
            })}
            <button type="button" disabled className="cl-card cl-soon"><Spade size={21} strokeWidth={1.6}/><b>깽스터 <small>(The Gang)</small></b><span>준비 중</span></button>
            <button type="button" disabled className="cl-card cl-soon"><Castle size={21} strokeWidth={1.6}/><b>레지사이드 <small>(Regicide)</small></b><span>준비 중</span></button>
          </div>
          <form className="cl-create" onSubmit={e=>{e.preventDefault();create(false)}}>
            <label>방 제목<input value={title} maxLength={20} onChange={e=>setTitle(e.target.value)} placeholder={fallback} /></label>
            <label>정원
              <select value={max} disabled={games[game].max===2} onChange={e=>setMax(Number(e.target.value))}>
                {Array.from({length:games[game].max-min+1}, (_,i)=><option key={i} value={i+min}>{i+min}명</option>)}
              </select><ChevronDown size={14}/>
            </label>
            <div className="cl-commands">
              <button type="button" className="cl-action cl-prime" onClick={()=>create(true)}><Play size={14} fill="currentColor" />연습 상대와 바로 시작</button>
              <button type="submit" className="cl-action"><Plus size={16} />방 만들기</button>
            </div>
          </form>
          <section className="cl-rooms" aria-label="모집 중인 방">
            <div className="cl-line"><h3>모집 중인 방 <em>{waiting.length}</em></h3></div>
            {!waiting.length && <div className="cl-empty"><UsersRound size={19} />지금은 모집 중인 방이 없어요.</div>}
            {waiting.map(r=>{
              const full = r.players.length >= r.max;
              return (
                <div className="cl-entry" key={r.id}>
                  <div className="cl-game"><GameMini game={r.game} /></div>
                  <div className="cl-text"><strong>{r.title}</strong><span>{games[r.game].name} · {r.players[0]?.name}</span></div>
                  <small>{r.players.length}/{r.max}명</small>
                  <button type="button" disabled={full} className="cl-join" onClick={()=>send({type:'join'},r.id)}>{full ? '정원 마감' : '참가'}</button>
                </div>
              );
            })}
          </section>
        </div>
      ) : (
        <>
          <div className="cl-scroll">
            <div className="cl-room-banner">
              <GameMini game={room.game} />
              <div className="cl-text"><span>{games[room.game].name} · {games[room.game].hint}</span><strong>{room.title}</strong></div>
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
                    aria-label={p.name+' 연습 상대 삭제'} title="연습 상대 삭제"><X size={15}/></button>}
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
            {host&&<button type="button" className="cl-action cl-prime" disabled={missing>0} onClick={()=>send({type:'start'})}><Play size={14} fill="currentColor" />게임 시작</button>}
            <button type="button" className="cl-action" onClick={()=>send({type:'leave'})} title={host?'방장이 나가면 방이 닫혀요.':'로비로 돌아가기'}><DoorOpen size={16}/>방 나가기</button>
          </footer>
        </>
      )}
    </aside>
  );
}
