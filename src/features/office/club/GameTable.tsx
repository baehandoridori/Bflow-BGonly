import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, Eye, RotateCcw, Minus, Plus, RotateCw, Focus, X, MousePointer2 } from 'lucide-react';
import { gameRules, gameStatus, legalActions } from '../board/index';
import type { GameState, GameAction } from '../board/types';
import { CLUB_CHAT_NOTE, games, clientId, leaveWord } from './rooms';
import type { ClubRoom, RoomCommand } from './rooms';
import { createTable } from './TableView';
import { MatchFX } from './MatchFX';
import { TableSpeech } from './TableSpeech';
import type { OfficeChatEntry } from '../domain/officeChat';
import './table.css';

const names = ['','폰','나이트','비숍','룩','퀸','킹'];
type Props = {room: ClubRoom; state: GameState; send: (cmd:RoomCommand)=>void; close: ()=>void; speech?: OfficeChatEntry};

function Outcome({s,seat}:{s: GameState;seat: number}) {
  const mate = s.id==='chess' && s.check && !!s.winners?.length && s.message.includes('체크메이트');
  const [intro,finish] = useState(mate);
  if(s.winners===null) return s.id==='chess' && s.check ? <MatchFX result="check"/> : null;
  if(intro) return <MatchFX result="mate" onDone={()=>finish(false)}/>;
  const result = !s.winners.length ? 'draw' : seat<0 ? 'end' : s.winners.includes(seat) ? 'win' : 'loss';
  return seat<0 && mate ? null : <MatchFX key={result} result={result}/>;
}

export function GameTable({room,state:s,send,close,speech}:Props){
  const own = room.players.findIndex(p=>p.id===clientId);
  const spectating = own < 0;
  const active = room.phase==='play' && s.winners===null;
  const myTurn = active && !spectating && s.turn===own;
  const [piece,pickPiece] = useState(-1);
  const [guide,showGuide] = useState(false);
  const [promote,setPromotion] = useState<GameAction[]>([]);
  const [warning,warn] = useState('');
  const tag = games[s.id];
  const legal = useMemo(()=>myTurn ? legalActions(s) : [], [s,myTurn]);
  const allowed = useMemo(()=>legal.filter(a=>a.type!=='move'||a.from===piece),[legal,piece]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<ReturnType<typeof createTable>|null>(null);

  const act = (a:GameAction)=>{
    if(!myTurn)return;
    send({type:'play',ply:s.ply,started:room.started,action:a});
    setPromotion([]);pickPiece(-1);warn('');
  };
  const pick = (n:number)=>{
    if(!myTurn||promote.length||guide)return;
    warn('');
    const choices=allowed.filter(a=>a.to===n);
    if(choices.length>1){setPromotion(choices);return}
    if(choices.length){act(choices[0]);return}
    if(s.id==='chess'){
      const canMove = legal.some(a=>a.from===n);
      pickPiece(n!==piece && canMove ? n : -1);
      if(!canMove)warn('움직일 수 있는 내 기물을 먼저 골라요.');
    }else warn(s.id==='othello'?'작은 점이 있는 칸에 놓아요.':'빈 교차점을 골라요.');
  };
  const picker=useRef(pick);
  picker.current=pick;
  useEffect(()=>{
    const t=createTable(canvas.current!,n=>picker.current(n),own,s.id==='chess');
    view.current=t;
    return()=>{t.dispose();view.current=null};
  },[room.id,s.id,own]);
  useEffect(()=>{
    view.current?.paint(s,piece,myTurn,allowed.map(a=>a.to),room.players);
  },[s,piece,myTurn,allowed,room.players,own,room.id]);
  useEffect(()=>{setPromotion([]);pickPiece(-1);warn('')},[room.started,s.ply,own]);
  useEffect(()=>{
    if(!warning)return;
    const e=setTimeout(()=>warn(''),1800);
    return()=>clearTimeout(e);
  },[warning]);

  const hint=s.id==='chess'?(piece>=0 ? names[Math.abs(s.board[piece])]+' 이동 · 민트색은 이동, 주황색은 잡기예요.' : '기물을 누르면 이동할 수 있는 칸이 표시돼요.'):
    s.id==='gomoku'?'빈 교차점을 눌러 돌을 놓아요.':'작은 점이 있는 칸에 돌을 놓아요.';
  const turnName = room.players[s.turn]?.name || '상대';
  const observers=room.spectators?.length??0;
  return <section className="bt-game" aria-label={tag.name+' 게임판'}
    onMouseDownCapture={e=>{if(e.button===1){e.preventDefault();view.current?.reset()}}}
    onAuxClick={e=>{if(e.button===1)e.preventDefault()}}>
    <header className="bt-top">
      <button className="bt-exit" onClick={close}><ChevronLeft size={16}/>{leaveWord(room,clientId)}</button>
      <div><b>{tag.name}{spectating && <em>관전 중</em>}</b><span>{room.title}</span></div>
      <button aria-expanded={guide} onClick={()=>showGuide(!guide)}><BookOpen size={15}/>게임 방법</button>
    </header>
    <div className="bt-players">{room.players.map((p,i)=>
      <div className={'bt-player '+(i===s.turn&&active?'active':'')} key={p.id}>
        <i style={{background:(s.id==='chess'?i===0:i===1)?'#f7ecd0':'#292632'}}/>
        <b title={p.name}>{p.name}{i===own?' (나)':''}</b>
        <small>{p.offline?'접속 끊김':s.scores[i]+(s.id==='chess'?'점':'개')}</small>
      </div>)}</div>
    <div className="bt-view">
      <canvas ref={canvas} aria-label={tag.name+' 입체 게임판'} tabIndex={0} onContextMenu={e=>e.preventDefault()}/>
      {speech&&<TableSpeech room={room} speech={speech} view={view}/>}
      <div className="bt-tools">
        <button title="왼쪽으로 돌리기" onClick={()=>view.current?.turn(-1)}><RotateCcw size={15}/></button>
        <button title="오른쪽으로 돌리기" onClick={()=>view.current?.turn(1)}><RotateCw size={15}/></button>
        <button title="축소" onClick={()=>view.current?.zoom(-1)}><Minus size={15}/></button>
        <button title="확대" onClick={()=>view.current?.zoom(1)}><Plus size={15}/></button>
        <button title="처음 시점 · 휠 클릭" onClick={()=>view.current?.reset()}><Focus size={15}/></button>
      </div>
      {/* 겹창(data-club-layer)은 Esc 가 가장 위의 것부터 닫는다 — 문서의 마지막 겹창의 data-club-dismiss 를 누른다(ClubHost).
          그래서 문서 순서 = 쌓인 순서다: 게임 방법(쌓임 순위 없음)이 앞, 판을 덮는 승격 고르기(.club-summary, z-index 20)가 뒤.
          승격을 고르는 동안 머리줄의 '게임 방법'을 열어도 그 창은 승격 창 아래에 깔리므로 Esc 는 보이는 승격 창부터 닫는다. */}
      {guide&&<aside className="bt-guide" data-club-layer="">
        <button data-club-dismiss="" onClick={()=>showGuide(false)} aria-label="게임 방법 닫기"><X size={16}/></button>
        <b>{tag.name}</b>{gameRules(s.id).map(rule=><p key={rule}>{rule}</p>)}
        <p>판을 끌어 각도를 바꾸고 휠로 확대해요. 휠을 누르거나 초점 버튼을 누르면 처음 시점으로 돌아와요. {CLUB_CHAT_NOTE}</p>
      </aside>}
      {myTurn&&promote.length>0&&<div className="club-summary" role="dialog" data-club-layer=""><div><h3>어떤 기물로 승격할까요?</h3>
        {promote.map(a=><button key={a.promotion} onClick={()=>act(a)}>{({q:'퀸',b:'비숍',n:'나이트',r:'룩'})[a.promotion!]}</button>)}
        <button data-club-dismiss="" onClick={()=>setPromotion([])}>취소</button>
      </div></div>}
      <Outcome key={[room.started,s.ply,active].join('/')} s={s} seat={own}/>
    </div>
    <footer className="bt-dock">
      {!active ? <><div><b>{room.result || s.message}</b><span>{s.message===room.result?'':s.message}</span></div>
        {room.host===clientId ? <button className="bt-retry" onClick={()=>send({type:'reset'})}>다시 모이기</button>:
          <button onClick={close}>{leaveWord(room,clientId)}</button>}</> :
        <><div className="bt-message">
          <span className={myTurn?'turn':'wait'}>{myTurn?'내 차례':turnName+' 차례'} <small>{gameStatus(s)}</small></span>
          <b aria-live="polite">{warning || (myTurn ? hint : s.message || (spectating ? '두 사람의 대국을 관전하고 있어요.' : '상대가 고르고 있어요.'))}</b>
          <span className="bt-last">{s.last?.label||'마우스로 판을 끌어 시점을 돌릴 수 있어요.'}</span>
        </div>
        <div className="bt-side">{observers>0&&<><Eye size={14}/>관전 {observers}명</>}<MousePointer2 size={14}/>{s.ply}수 진행</div></>}
    </footer>
  </section>;
}
