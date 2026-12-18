import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy, Wind, Timer, Cigarette, MoveUpRight, MoveDownLeft, Orbit, Armchair, Siren, Footprints, Dumbbell,
  Pencil, StickyNote, Gamepad2, Users, Crown, Heart, Bot, Check, LockKeyhole, Sparkles, ChevronRight, Medal,
} from 'lucide-react';
import { GameMini } from '../club/GameMini';
import { games, type ClubGame } from '../club/clubRules';
import { readOfficeRecords, type OfficeRecords, type Tally } from '../domain/officeRecords';
import { achievements, activities, activityKeys, comparison, matches, pct, quantity, scorecard, total } from '../domain/officeRecordStats';
import { DecoHead } from './OfficeDecoKit';
import { example, exampleTeam } from './officeRecordExample';
import './office-records.css';

const icons = { fart:Wind, smoke:Cigarette, throw:MoveUpRight, thrown:MoveDownLeft, out:Orbit, chair:Armchair, alarm:Siren,
  runSec:Footprints, liftSec:Dumbbell, graffiti:Pencil, note:StickyNote, playSec:Timer, gymSec:Dumbbell,
  games:Gamepad2, win:Trophy, practice:Bot, coop:Heart, chess:Crown };
const gameIds = Object.keys(games) as ClubGame[];
const tabs = ['활동 통계','게임 전적','도전과제','칭호 시안'];
const looks = ['금빛 문장','픽셀 리본','민트 별빛'];
export type TitleTrial = {title:string;look:number};
type Person = {name:string; avatar?:string};
/** '예시 보기'의 숫자는 가상 팀원의 것이다 — 내 이름 · 내 캐릭터를 옆에 두면 내 기록으로 읽힌다. */
const EXAMPLE_PERSON: Person = {name:'예시 팀원'};
type Entry = ReturnType<typeof achievements>[number];
type Props = Person & {userId:string; trial:TitleTrial|null; onTrial:(t:TitleTrial|null)=>void; onClose:()=>void};

function Terrace({person, title, look=0}:{person:Person;title?:string;look?:number}) {
  return <div className="or-roof" data-record-look={look}>
    {title && <span className="or-title">{title}</span>}
    <b>{person.name}</b>
    {person.avatar ? <img alt="" src={person.avatar}/> : <span className="or-silhouette" aria-hidden="true"/>}
  </div>;
}

function Progress({value,goal}:{value:number;goal:number}) {
  return <span className="or-gauge" aria-hidden="true"><i style={{width: Math.min(100,100*value/goal)+'%'}}/></span>;
}

function ActivityPage({data,person,items,demo,go}:{data:OfficeRecords; person:Person;items:Entry[];demo:boolean;go:(n:number)=>void}) {
  const earned=items.filter(x=>x.earned);
  const next=items.filter(x=>!x.earned).sort((a,b)=>b.value/b.goal-a.value/a.goal)[0];
  const time=data.counts.playSec??0;
  return <div className="or-activity">
    <section className="or-profile">
      <Terrace person={person}/>
      <div className="or-summary">
        <span>플레이 시간</span><strong>{quantity('playSec',time)}</strong>
        <div className="or-completion"><span>도전과제</span><b>{earned.length} / {items.length}</b></div>
        <Progress value={earned.length} goal={items.length}/>
        {next && <button type="button" onClick={()=>go(2)}>
          <small>다음 칭호</small><b>{next.title}<ChevronRight size={15}/></b><span>{next.condition} · {Math.floor(100*next.value/next.goal)}%</span>
        </button>}
      </div>
    </section>
    <section className="or-activity-list">
      <div className="or-stats-row or-table-head"><span>활동</span><span>{demo?'예시 기록':'내 기록'}</span>
        {demo && <><span>순위</span><span>상위</span><span>팀 내 비중</span></>}</div>
      {activityKeys.filter(key=>demo || key!=='playSec').map(key=>{
        const n=data.counts[key]??0, Icon=icons[key];
        const c=demo?comparison(n, exampleTeam.map(s=>s[key]??0)):null;
        return <div className="or-stats-row" key={key}>
          <span><Icon size={16}/>{activities[key]}</span><strong>{quantity(key,n)}</strong>
          {c && <><span>{c.tied?'공동 ':''}{c.rank}위</span><span>{c.top}</span><span>{c.share}</span></>}
        </div>;
      })}
      <p className="or-fine">{demo?'예시 팀 20명 기준 · 동점은 공동 순위예요. 비중은 팀 전체 기록 중 이 예시 팀원이 차지한 비율이에요.':"내 기록은 이 PC에 쌓여요. 아직 팀원과 비교하지는 않아요. 위의 '예시 보기'는 가상의 팀으로 꾸민 비교 화면이에요."}</p>
    </section>
  </div>;
}

function History({t}:{t:Tally}) {
  return <span className="or-wdl"><b>{t.win}승</b> <span>{t.draw}무</span> <em>{t.loss}패</em></span>;
}
function GamesPage({data,demo}:{data:OfficeRecords;demo:boolean}) {
  const [game,setGame]=useState<ClubGame|''>('');
  const [peer,setPeer]=useState('');
  const roster=matches(data).people;
  const {real,practice,people}=matches(data,game,peer);
  const n=total(real);
  const peerName=roster.find(([key])=>key===peer)?.[1].name;
  const score=demo && !peer ? comparison(real.win,exampleTeam.map(s=>s[game || 'win']??0)) : null;
  return <div className="or-games">
    <div className="or-filters" aria-label="종목">
      <button type="button" aria-pressed={!game} onClick={()=>setGame('')}>전체</button>
      {gameIds.map(id=><button key={id} type="button" aria-pressed={game===id} onClick={()=>setGame(id)}>
        <GameMini game={id}/>{games[id].name}</button>)}
    </div>
    <div className="or-result">
      <div className="or-score"><span>{peer?peerName+' · ':''}{game ? games[game].name : '전체'} 승률</span>
        <strong>{pct(real.win,n)}</strong>{!peer && score && <span>승수 기준 상위 {score.top}</span>}</div>
      <div className="or-totals"><div><b>정식 {n}판</b><History t={real}/></div>
        <div className="or-ratio">{n>0 && [real.win,real.draw,real.loss].map((v,i)=><i key={i} style={{flexGrow:v}}/>)}</div>
        {!peer && <div><span>연습 {total(practice)}판</span><History t={practice}/></div>}
      </div>
    </div>
    <div className="or-vs-title"><h3>{peer?'종목별 전적':'동료별 전적'}</h3>
      <select aria-label="함께한 동료" value={peer} onChange={e=>setPeer(e.target.value)}>
        <option value="">동료 전체</option>{roster.map(([id,p])=><option key={id} value={id}>{p.name}</option>)}
      </select>
    </div>
    {people.length===0 && <div className="or-empty"><Users size={28}/><b>{peer?'이 종목에서 함께한 기록이 없어요.':'동료와 끝까지 플레이하면 여기에 전적이 쌓여요.'}</b>
      <span>연습 게임과 관전, 중간에 끝난 판은 제외해요.</span></div>}
    {!peer && people.map(([id,t])=><button type="button" className="or-match-row" key={id} onClick={()=>setPeer(id)}>
      <strong>{t.name}</strong><span>{total(t)}판</span><History t={t}/><b>{pct(t.win,total(t))}</b><ChevronRight size={15}/>
    </button>)}
    {peer && gameIds.filter(id=>!game||id===game).map(id=>{
      const t=data.games[id]?.peers[peer];
      return t && <div className="or-match-row" key={id}>
        <strong><GameMini game={id}/>{games[id].name}{data.games[id].cooperative?' · 협동':''}</strong><span>{total(t)}판</span>
        <History t={t}/><b>{pct(t.win,total(t))}</b>
      </div>;
    })}
    <p className="or-fine">승률은 정식 경기 전체에서 이긴 비율이에요. 협동은 함께 거둔 승패, 얼음땡은 반대 팀과의 전적을 세요.</p>
  </div>;
}

function Challenges({items,demo,choose}:{items:Entry[];demo:boolean;choose:(item:Entry)=>void}) {
  const [filter,setFilter]=useState('전체');
  const done=items.filter(x=>x.earned).length;
  return <>
    <div className="or-ach-top">
      <h3>달성 <span>{done} / {items.length}</span></h3>
      <div className="or-filters">{['전체','달성','진행 중'].map(text=>
        <button key={text} type="button" aria-pressed={filter===text} onClick={()=>setFilter(text)}>{text}</button>)}</div>
    </div>
    {filter==='달성' && !done && <div className="or-empty"><Medal size={30}/>아직 달성한 과제가 없어요. 진행 중인 과제를 살펴보세요.</div>}
    {filter==='진행 중' && done===items.length && <div className="or-empty">모든 도전과제를 달성했어요.</div>}
    <div className="or-badges">{items.filter(x=>filter==='전체'||x.earned===(filter==='달성')).map(item=>{
      const {key,title,value,goal,condition,earned}=item;
      const Icon=icons[key];
      const percent=pct(exampleTeam.filter(s=>(s[key]??0)>=goal).length,exampleTeam.length);
      return <button key={key} className="or-achievement" type="button" data-earned={earned} onClick={()=>choose(item)} title="칭호 미리 보기">
        <span className="or-medal"><Icon size={22}/></span>
        <span className="or-ach-info"><strong>{title}</strong><span>{condition}</span>
          <Progress value={value} goal={goal}/>
          <small>{quantity(key,value)}{demo?' · 팀 달성률 '+percent:''}</small></span>
        {earned?<Check size={16} aria-label="달성"/>:<LockKeyhole size={13} aria-label="진행 중"/>}
      </button>;
    })}</div>
    <p className="or-fine">과제를 누르면 받을 칭호를 미리 볼 수 있어요. 연습은 연습 전용 과제에만 반영돼요.</p>
  </>;
}

function Titles({person,items,active,look,setLook,setSelected,tryOn}:{person:Person;items:Entry[];active:Entry;
  look:number;setLook:(v:number)=>void;setSelected:(t:string)=>void;tryOn:()=>void}) {
  return <div className="or-titles">
    <label>미리 볼 칭호<select aria-label="미리 볼 칭호" value={active.title} onChange={e=>setSelected(e.target.value)}>
      {items.map(x=><option key={x.title} value={x.title}>{x.title}{x.earned?' · 획득':''}</option>)}
    </select></label>
    <div className="or-options">{looks.map((label,i)=>
      <button type="button" aria-pressed={look===i} key={label} onClick={()=>setLook(i)}>
        <Terrace person={person} title={active.title} look={i}/>
        <span><b>{String.fromCharCode(65+i)}　{label}</b>{i===look && <Check size={17}/>}</span>
      </button>)}</div>
    <div className="or-try">
      <div><strong>{active.earned?'획득한 칭호':'획득 조건'} · {active.condition}</strong>
        <p>잠긴 칭호도 내 화면에서만 입어볼 수 있어요. 기존 칭호는 그대로 유지돼요.</p></div>
      <button type="button" onClick={tryOn}><Sparkles size={16}/>사무실에서 미리 보기</button>
    </div>
  </div>;
}

export function OfficeRecordPanel({userId,name,avatar,trial,onTrial,onClose}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const [demo,setDemo]=useState(false);
  const [page,setPage]=useState(trial?3:0);
  const [selected,setSelected]=useState(trial?.title??'');
  const [look,setLook]=useState(trial?.look??0);
  const data=useMemo(()=>demo?example:readOfficeRecords(userId),[demo,userId]);
  const items=achievements(scorecard(data));
  const active=items.find(x=>x.title===selected)??items[0];
  const person=demo?EXAMPLE_PERSON:{name:name||'나',avatar};
  useLayoutEffect(()=>{
    const dlg=ref.current!;
    dlg.showModal();
    dlg.querySelector<HTMLButtonElement>('.or-tabs [aria-pressed=true]')?.focus({preventScroll:true});
    return ()=>dlg.close();
  },[]);
  useEffect(()=>{ref.current?.querySelector('.or-content')?.scrollTo(0,0);},[page,demo]);
  const since=data.since?new Date(data.since).toLocaleDateString('ko-KR')+'부터':'기록 시작 전';
  return <dialog ref={ref} className="or-panel" aria-labelledby="or-heading" data-office-keys="" data-demo={demo}
    onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();onClose();}}>
    {/* 머리 줄은 옆 패널과 같은 부품이다: 왼쪽에 이름, 오른쪽에 닫기(Esc 도 같다 — onCancel). */}
    <header>
      <DecoHead id="or-heading" title={<><Trophy size={20}/>사무실 기록</>} onClose={onClose}>
        <div className="or-mode">
          <button type="button" aria-pressed={!demo} onClick={()=>setDemo(false)}>내 기록</button>
          <button type="button" aria-pressed={demo} onClick={()=>setDemo(true)}>예시 보기</button>
        </div>
      </DecoHead>
    </header>
    <nav className="or-tabs" aria-label="통계 및 도전과제">{tabs.map((tab,i)=>
      <button type="button" key={tab} aria-pressed={page===i} onClick={()=>setPage(i)}>{tab}</button>)}
    </nav>
    <div className="or-content">
      {demo && <div className="or-demo-info">가상 팀원 20명의 예시예요. 내 기록에는 반영되지 않아요.</div>}
      {page===0 && <ActivityPage {...{data,person,items,demo}} go={setPage}/>}
      {page===1 && <GamesPage key={String(demo)} {...{data,demo}}/>}
      {page===2 && <Challenges {...{items,demo}} choose={x=>{setSelected(x.title);setPage(3);}}/>}
      {page===3 && <Titles {...{person,items,active,look,setLook,setSelected}} tryOn={()=>{onTrial({look,title:active.title});onClose();}}/>}
    </div>
    <footer>{demo?'예시 데이터 · 실제 팀 순위 아님':'이 PC에만 저장 · '+since}
      <span>{page===3?'칭호 디자인 미리보기':'연습과 정식 전적 분리'}</span></footer>
  </dialog>;
}
