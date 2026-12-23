import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Bot, Check, ChevronDown, Crown, DoorOpen, Eye, Footprints, Gamepad2, LogIn, Play, Plus, UserRound, UsersRound, Wind, X } from 'lucide-react';
import { CLUB_LIMIT, clientId, freezeTricks, gameNotes, games, hunterLegacyNote, leaveWord, practicePlayers, seatColors, minPlayers, tricksLegacyNote } from './rooms';
import type { ClubGame, ClubRoom, HunterPick, RoomCommand } from './rooms';
import { CRAZY_NAME as CRAZY, crazyOpen } from '../crazy/online/crazyRooms';
import type { CrazyAd } from '../crazy/online/crazyRooms';
import { GameMini } from './GameMini';
import './lobby.css';

interface Props {
  rooms: ClubRoom[];
  room: ClubRoom | undefined;
  nick: string;
  send: (cmd: RoomCommand, id?: string) => void;
  /** 로비를 닫는다. 방에 있으면 방 나가기(방장은 방 닫기)의 확인을 연다 — 대기실을 떠나는 길은 모두 이것 하나를 거친다. */
  close: () => void;
  /** 오늘 게임에 쓸 수 있는 양(게임 소식의 하루 몫 — v1.170.0 부터 걷기와 따로 센다). 없으면 평소다. */
  limit?: 'normal' | 'slow' | 'spent';
  /** 얼음땡의 술래 고르기(방장만 — v1.170.0). 판을 시작할 때 실린다. */
  hunter?: HunterPick;
  onHunter?: (pick: HunterPick) => void;
  /** 내 방에서 옛 앱을 쓰는 참가자의 이름. 있으면 술래를 고를 수 없고(방장이 술래) 까닭을 보인다. */
  legacy?: readonly string[];
  /** 내 얼음땡 방에서 기믹(v1.177.0)을 모르는 앱을 쓰는 참가자의 이름. 있으면 기본 규칙으로 한다. */
  plain?: readonly string[];
  /** 대기실을 접고 사무실을 돌아다니며 기다린다(파티 구함 — v1.170.0). */
  fold?: () => void;
  /**
   * 미친놈들 아케이드의 방을 만들거나(제목 · 정원) 열린 방에 들어간다(CrazyAd). 주지 않으면 칸이 보이지 않고 로비는 예전 그대로다. 방도 통로도 이
   * 로비의 다른 게임과 따로라 games 에 넣지 않고 따로 고른다(전용 방은 crazy/ui/CrazyGame.tsx).
   */
  crazy?: (order: { title: string; max: number; quick: boolean } | CrazyAd) => void;
  /** 동료들이 열어 둔 미친놈들 아케이드의 방. */
  crazies?: readonly CrazyAd[];
  /** 그 방의 방장 이름을 찾는다 · 내 계정(하던 판으로 돌아갈 수 있는지 볼 때 쓴다). */
  nameOf?: (user: string) => string;
  me?: string;
}
/** 술래 고르기의 칸: 방장(나) · 무작위 · 참가자 한 사람. 옛 앱이 낀 방은 방장으로 묶고 까닭을 보인다(끄지 않고 aria-disabled). */
function HunterPicker({ room, value, set, legacy }: { room: ClubRoom; value: HunterPick; set: (pick: HunterPick) => void; legacy: readonly string[] }) {
  const locked = legacy.length > 0;
  const shown = locked || (value !== 'host' && value !== 'random' && !room.players.some(p => p.id === value && p.id !== room.host)) ? 'host' : value;
  return <>
    <label className="cl-hunter">술래
      <select value={shown} aria-disabled={locked || undefined} onChange={e => { if (!locked) set(e.target.value); }}>
        <option value="host">방장(나)</option>
        <option value="random">무작위</option>
        {room.players.filter(p => p.id !== room.host).map(p => <option key={p.id} value={p.id}>{p.name}{p.bot ? ' (연습 상대)' : ''}</option>)}
      </select><ChevronDown size={14} aria-hidden="true" />
    </label>
    {locked && <small className="cl-rule">{hunterLegacyNote(legacy)}</small>}
  </>;
}
const mainGames = Object.keys(games) as ClubGame[];
const tint = (color: string) => ({ '--cl-tint': color }) as CSSProperties;
type Filter = 'all' | 'waiting' | 'play';
const filters = {all:'전체',waiting:'모집 중',play:'진행 중'} as const;
const isFull = (room: ClubRoom) => room.phase === 'waiting'
  ? room.players.length >= room.max : room.spectators.length >= 36;

const NO_CRAZIES: readonly CrazyAd[] = [];
const nobody = () => '동료';
/** 미친놈들 아케이드의 방 한 줄. 도는 판에는 들어가지 못하고, 판에 내 자리가 남아 있으면 돌아갈 수 있다. */
function CrazyEntry({ad,owner,mine,enter}:{ad:CrazyAd;owner:string;mine:boolean;enter:()=>void}) {
  return <div className="cl-entry" role="group" aria-label={ad.title} data-playing={ad.playing}>
    <div className="cl-game"><Wind size={19} strokeWidth={1.6} aria-hidden="true"/></div>
    <div className="cl-text">
      <strong title={ad.title}>{ad.title}</strong>
      <span>{CRAZY} · {owner}{ad.count>1 && ' 외 '+(ad.count-1)+'명'}</span>
    </div>
    <small>{ad.count+'/'+ad.max+'명'}</small>
    <button type="button" className="cl-join" aria-disabled={!mine||undefined} title={ad.playing&&!mine?'판이 끝나면 들어갈 수 있어요':undefined}
      onClick={()=>{if(mine)enter()}}>
      {ad.playing ? (mine?<><LogIn size={14}/>돌아가기</>:'하는 중') : mine ? <><LogIn size={14}/>참가</> : '정원 마감'}
    </button>
  </div>;
}

function RoomList({rooms,send,crazy,crazies=NO_CRAZIES,nameOf=nobody,me=''}:Pick<Props,'rooms'|'send'|'crazy'|'crazies'|'nameOf'|'me'>) {
  const [filter,setFilter] = useState<Filter>('all');
  const waiting = rooms.filter(r=>r.phase==='waiting').sort((a,b)=>
    Number(isFull(a))-Number(isFull(b)) || b.updated-a.updated);
  // 턴마다 목록이 움직이지 않게 시작 시각 순으로 정렬한다. 얼음땡은 진행 도중 입장할 수 없다.
  const play = rooms.filter(r=>r.phase==='play' && r.game!=='freeze').sort((a,b)=>b.started-a.started);
  const lists = { all:[...waiting,...play], waiting, play };
  const ads = { all:crazies, waiting:crazies.filter(ad=>!ad.playing), play:crazies.filter(ad=>ad.playing) };
  // 들어갈 수 있는 방은 위에, 꽉 찼거나 하는 중인 방은 아래에 둔다.
  const crazyRows=(open:boolean)=>crazy&&ads[filter].filter(ad=>crazyOpen(ad,me)===open).map(ad=>
    <CrazyEntry key={'crazy-'+ad.room} ad={ad} owner={nameOf(ad.host)} mine={open} enter={()=>crazy(ad)}/>);
  const empty = {
    all:'아직 열린 방이 없어요. 첫 방을 만들어 보세요.',
    waiting:'지금은 모집 중인 방이 없어요.',
    play:'지금은 관전할 수 있는 방이 없어요.',
  };
  return <section className="cl-rooms" aria-label="게임방 목록">
    <div className="cl-filters" role="group" aria-label="방 상태">
      {(Object.keys(filters) as Filter[]).map(key=><button key={key} type="button" aria-pressed={filter===key}
        onClick={()=>setFilter(key)}>{filters[key]} <span>{lists[key].length+ads[key].length}</span></button>)}
    </div>
    <div className="cl-room-list" key={filter}>
      {!lists[filter].length && !ads[filter].length && <p className="cl-empty"><UsersRound size={19}/>{empty[filter]}</p>}
      {crazyRows(true)}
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
      {crazyRows(false)}
    </div>
  </section>;
}

export function ClubLobby({ rooms, room, nick, send, close, limit = 'normal', hunter = 'host', onHunter, legacy = [], plain = [], fold, crazy, crazies, nameOf, me }: Props) {
  const [game, setGame] = useState<ClubGame>(room?.game ?? 'chess');
  // 바로 시작하는 얼음땡 연습 판의 술래: 나 · 무작위 · 첫 연습 상대.
  const [practiceHunter, setPracticeHunter] = useState<HunterPick>('host');
  const [title, setTitle] = useState('');
  const [max, setMax] = useState(room?.max ?? games[game].max);
  const [wild, setWild] = useState(false); // 미친놈들 아케이드를 골랐나. 그동안 game 은 처음 값이라 얼음땡의 칸이 뜨지 않는다.
  const min=wild&&!room?2:minPlayers(room?.game??game), most=wild?8:games[game].max;
  const missing=room?min-room.players.length:0;
  if (room && room.phase !== 'waiting') return null;
  const host = room?.host === clientId;
  const fallback = (wild ? CRAZY : games[game].name) + ' 한 판';
  const selectGame = (next: ClubGame) => {
    if (next === game && !wild) return;
    setWild(false);
    setGame(next);
    setMax(games[next].max);
  };
  const create = (quick: boolean) => wild ? crazy?.({title:title.trim() || fallback, max, quick}) : send({type:'create', game, title:title.trim() || fallback, max, quick,
    ...(quick && game === 'freeze' && practiceHunter !== 'host' ? { hunter: practiceHunter } : {})});
  // 바로 시작하는 연습 판의 연습 상대 수(나를 뺀 사람 수). 얼음땡은 정원을 따르되 정원이 더 커도 4명까지다.
  const practice = wild ? max - 1 : practicePlayers(game, max) - 1;
  const fixedMax = most === 2;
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
                const item = games[key], selected = key === game && !wild;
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
              {crazy && <button type="button" className="cl-card" style={{gridColumn:'1/-1'}} aria-pressed={wild} aria-label={CRAZY} title={CRAZY+' · 2–8인'}
                onClick={() => {if (wild) return; setGame('chess'); setWild(true); setMax(8);}}>
                <Wind size={21} strokeWidth={1.6} aria-hidden="true" focusable="false" />
                <b>{CRAZY}</b>
                <small>방귀풍선으로 가두고 터뜨리기 · 동료와 여덟 명까지</small>
                {wild && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
              </button>}
            </div>
            <form className="cl-create" onSubmit={e=>{e.preventDefault();create(false)}}>
              <label>방 제목<input value={title} maxLength={20} onChange={e=>setTitle(e.target.value)} placeholder={fallback} /></label>
              <label>정원
                <select value={max} aria-disabled={fixedMax||undefined} onChange={e=>{if(fixedMax)return;setMax(Number(e.target.value))}}>
                  {Array.from({length:most-min+1}, (_,i)=><option key={i} value={i+min}>{i+min}명</option>)}
                </select><ChevronDown size={14}/>
              </label>
              {game === 'freeze' && <label className="cl-wide">연습 판의 술래
                <select value={practiceHunter} onChange={e=>setPracticeHunter(e.target.value)}>
                  <option value="host">나</option>
                  <option value="random">무작위</option>
                  <option value="bot-1">연습 상대</option>
                </select><ChevronDown size={14}/>
              </label>}
              <div className="cl-commands">
                <button type="button" className="cl-action cl-practice" onClick={()=>create(true)}
                  title={game==='freeze'?'얼음땡 연습 판은 정원이 더 커도 4명까지예요.':undefined}><Play size={14} fill="currentColor" />연습 상대 {practice}명과 바로 시작</button>
                <button type="submit" className="cl-action cl-prime"><Plus size={16} />방 만들기</button>
              </div>
            </form>
            {limit !== 'normal' && <p className="cl-limit" role="status">{limit === 'spent' ? CLUB_LIMIT.practice : CLUB_LIMIT.slow}</p>}
          </div>
          <RoomList rooms={rooms} send={send} crazy={crazy} crazies={crazies} nameOf={nameOf} me={me}/>
        </div>
      ) : (
        <>
          <div className="cl-scroll">
            <div className="cl-room-banner">
              <GameMini game={room.game} />
              <div className="cl-text"><span>{games[room.game].name} · {games[room.game].hint}</span><strong>{room.title}</strong>
                {room.game === 'freeze' && host && onHunter ? <HunterPicker room={room} value={hunter} set={onHunter} legacy={legacy} />
                  : gameNotes[room.game] && <small className="cl-rule">{gameNotes[room.game]}</small>}</div>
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
            {room.game==='freeze' && (plain.length ? <p className="cl-note">{tricksLegacyNote(plain)}</p> :
              <dl className="cl-tricks">{freezeTricks.map(([name,text])=><div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>)}
            {/* 대기실을 접고 사무실을 돌아다니며 기다린다(파티 구함 — Esc 도 같다). 위쪽 작은 표의 '대기실' · '게임' 단추 · 탁자 곁 F 로 다시 연다. */}
            {fold && <button type="button" className="cl-walk" onClick={fold}><Footprints size={15} aria-hidden="true"/>돌아다니며 기다리기</button>}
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
