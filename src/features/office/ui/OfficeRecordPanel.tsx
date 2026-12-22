import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy, Wind, Timer, Cigarette, MoveUpRight, MoveDownLeft, Orbit, Armchair, Siren, Footprints, Dumbbell, ShowerHead, Waves,
  Pencil, StickyNote, Gamepad2, Users, Crown, Heart, Bot, Check, LockKeyhole, Sparkles, ChevronRight, Medal,
} from 'lucide-react';
import { GameMini } from '../club/GameMini';
import { games, type ClubGame } from '../club/clubRules';
import { readOfficeRecords, type OfficeRecords, type Tally } from '../domain/officeRecords';
import { achievements, activities, activityKeys, comparison, matches, pct, quantity, scorecard, total } from '../domain/officeRecordStats';
import type { OfficeRecordBadge } from '../domain/officeRecordBadge';
import type { OfficeTitle } from '@/shared/officeTogether';
import { DecoHead } from './OfficeDecoKit';
import { officeKitBoard } from '../domain/officeKitSync';
import { officeTitled } from './OfficeTitle';
import { example, exampleTeam } from './officeRecordExample';
import './office-records.css';

/** 착용한 도전과제 칭호는 개인 기록에 저장한다. 이름 앞 접두사와는 별개다. */
export type OfficeRecordWear = { value: OfficeRecordBadge | null; onSet: (badge: OfficeRecordBadge | null) => void };
export const OFFICE_RECORD_WEAR_WHY = '로그인하면 얻은 칭호를 이름표 위에 달 수 있어요.';

const icons = { fart:Wind, smoke:Cigarette, throw:MoveUpRight, thrown:MoveDownLeft, out:Orbit, chair:Armchair, alarm:Siren, sunk:Waves, plumb:ShowerHead,
  runSec:Footprints, liftSec:Dumbbell, graffiti:Pencil, note:StickyNote, playSec:Timer, gymSec:Dumbbell,
  games:Gamepad2, win:Trophy, practice:Bot, coop:Heart, chess:Crown };
const gameIds = Object.keys(games) as ClubGame[];
const tabs = ['활동 통계','게임 전적','도전과제','칭호 시안'];
const looks = ['금빛 문장','픽셀 리본','민트 별빛'];
export type TitleTrial = OfficeRecordBadge;
type Person = {name:string; avatar?:string; prefix?:OfficeTitle|null};
/** '예시 보기'의 숫자는 가상 팀원의 것이다 — 내 이름 · 내 캐릭터를 옆에 두면 내 기록으로 읽힌다. */
const EXAMPLE_PERSON: Person = {name:'예시 팀원'};
type Entry = ReturnType<typeof achievements>[number];
/**
 * wear: 칭호를 다는 길(없으면 미리 보기만). design: 디자인을 견주던 '칭호 시안' 탭과 '예시 보기'를 보일지 — 사무실 주인(꾸미기를 하는 계정)만
 * 참이다(팀원에게는 내 기록 · 게임 전적 · 도전과제 세 탭).
 */
type Props = Person & {userId:string; trial:TitleTrial|null; onTrial:(t:TitleTrial|null)=>void; onClose:()=>void; wear?:OfficeRecordWear|null; design?:boolean};

function Terrace({person, title, look=0}:{person:Person;title?:string;look?:number}) {
  return <div className="or-roof" data-record-look={look}>
    {title && <span className="or-title">{title}</span>}
    <b>{officeTitled(person.prefix,person.name)}</b>
    {person.avatar ? <img alt="" src={person.avatar}/> : <span className="or-silhouette" aria-hidden="true"/>}
  </div>;
}

function Progress({value,goal}:{value:number;goal:number}) {
  return <span className="or-gauge" aria-hidden="true"><i style={{width: Math.min(100,100*value/goal)+'%'}}/></span>;
}

function ActivityPage({data,person,items,demo,design,go}:{data:OfficeRecords; person:Person;items:Entry[];demo:boolean;design:boolean;go:(n:number)=>void}) {
  const earned=items.filter(x=>x.earned);
  const next=items.filter(x=>!x.earned).sort((a,b)=>b.value/b.goal-a.value/a.goal)[0];
  const time=data.counts.playSec??0;
  // 기록이 계정에도 쌓이는지(v1.170.0 — domain/officeKitSync.ts). 계정과 맞추지 못하는 동안은 전처럼 이 PC 에만 쌓인다.
  // 창을 열 때의 상태 한 번이면 된다(열려 있는 동안 바뀌어도 다음에 열 때 맞는다).
  const account=officeKitBoard.get().note==='account';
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
      <p className="or-fine">{demo?'예시 팀 20명 기준 · 동점은 공동 순위예요. 비중은 팀 전체 기록 중 이 예시 팀원이 차지한 비율이에요.':(account?'내 기록은 계정에 쌓여 다른 PC에서도 같아요.':'내 기록은 이 PC에 쌓여요.')+" 아직 팀원과 비교하지는 않아요."+(design?" 위의 '예시 보기'는 가상의 팀으로 꾸민 비교 화면이에요.":'')}</p>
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

/** 모양을 바꿔도 과제와 접두사는 유지한다. */
function Wearing({wear}:{wear:OfficeRecordWear|null}) {
  if (!wear) return <p className="or-wear or-wear--off">{OFFICE_RECORD_WEAR_WHY}</p>;
  const now=wear.value;
  return <div className="or-wear" role="group" aria-label="내 칭호">
    <span>내 칭호</span>
    {now ? <>
      <span className="or-title" data-record-look={now.look}>{now.title}</span>
      <select aria-label="칭호 모양" value={now.look} onChange={event=>wear.onSet({...now,look:Number(event.currentTarget.value)})}>
        {looks.map((label,i)=><option key={label} value={i}>{label}</option>)}
      </select>
    </> : <span className="or-wear-none">없음</span>}
    <button type="button" aria-disabled={!now} onClick={()=>{ if (now) wear.onSet(null); }}>떼기</button>
  </div>;
}

/**
 * 도전과제. 달성한 과제의 칭호에는 '달기'(모두에게 보이는 내 칭호로 바로 단다 — 이미 달고 있으면 그 단추가 '달고 있어요'로 흐려진다)가,
 * 달 수 없을 때는 '미리 보기'(내 화면에만)가 붙는다. 주인에게는 어느 과제에나 '시안'(칭호 시안 탭으로)도 붙는다. 예시 보기의 칭호는 달지 않는다.
 * 누른 단추는 사라지지 않는다(흐려질 뿐) — 사라진 단추의 포커스는 창 밖으로 떨어진다.
 */
export function Challenges({items,demo,design,wear,choose,tryOn}:{items:Entry[];demo:boolean;design:boolean;wear:OfficeRecordWear|null;
  choose:(item:Entry)=>void;tryOn:(title:string)=>void}) {
  const [filter,setFilter]=useState('전체');
  const done=items.filter(x=>x.earned).length;
  const worn=wear?.value?.title ?? null;
  return <>
    {!demo && <Wearing wear={wear}/>}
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
      const mine=earned && !demo, on=worn===title;
      return <div key={key} className="or-achievement" data-earned={earned}>
        <span className="or-medal"><Icon size={22}/></span>
        <span className="or-ach-info"><strong>{title}</strong><span>{condition}</span>
          <Progress value={value} goal={goal}/>
          <small>{quantity(key,value)}{demo?' · 팀 달성률 '+percent:''}</small>
          {(mine || design) && <span className="or-ach-do">
            {mine && (wear
              ? <button type="button" className="or-ach-wear" aria-pressed={on} aria-disabled={on} onClick={()=>{ if (!on) wear.onSet({ title, look: wear.value?.look ?? 0 }); }}>{on?'달고 있어요':'달기'}</button>
              : <button type="button" className="or-ach-wear" onClick={()=>tryOn(title)}>미리 보기</button>)}
            {design && <button type="button" onClick={()=>choose(item)}>시안</button>}
          </span>}
        </span>
        {earned?<Check size={16} aria-label="달성"/>:<LockKeyhole size={13} aria-label="진행 중"/>}
      </div>;
    })}</div>
    <p className="or-fine">{wear?'달기를 누르면 이름표 위에 칭호가 보여요. 내 캐릭터에서 정한 접두사는 이름 앞에 그대로 남아요.':'달성한 과제의 칭호는 미리 보기로 내 화면에서만 볼 수 있어요.'} 연습은 연습 전용 과제에만 반영돼요.</p>
  </>;
}

function Titles({person,items,active,look,setLook,setSelected,tryOn,wear}:{person:Person;items:Entry[];active:Entry;wear:OfficeRecordWear|null;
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
      {wear && active.earned && <button type="button"
        aria-disabled={wear.value?.title===active.title && wear.value.look===look}
        onClick={()=>{ if (wear.value?.title!==active.title || wear.value.look!==look) wear.onSet({title:active.title,look}); }}>
        {wear.value?.title===active.title && wear.value.look===look?'착용 중':'이 모양으로 달기'}
      </button>}
    </div>
  </div>;
}

export function OfficeRecordPanel({userId,name,avatar,prefix,trial,onTrial,onClose,wear=null,design=false}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const [shownDemo,setDemo]=useState(false);
  // 예시 보기와 칭호 시안 탭은 주인에게만 있다.
  const demo=design && shownDemo;
  const [page,setPage]=useState(trial && design?3:0);
  // 칭호를 달면 미리 보던 것은 끝낸다(미리 보기가 단 칭호를 가린다).
  const put=useMemo<OfficeRecordWear|null>(()=>wear && {value:wear.value,onSet:(title)=>{onTrial(null);wear.onSet(title);}},[wear,onTrial]);
  const tryOn=(title:string)=>{onTrial({look:0,title});onClose();};
  const [selected,setSelected]=useState(trial?.title??wear?.value?.title??'');
  const [look,setLook]=useState(trial?.look??wear?.value?.look??0);
  const data=useMemo(()=>demo?example:readOfficeRecords(userId),[demo,userId]);
  const items=achievements(scorecard(data));
  const active=items.find(x=>x.title===selected)??items[0];
  const person=demo?EXAMPLE_PERSON:{name:name||'나',avatar,prefix};
  useLayoutEffect(()=>{
    const dlg=ref.current!;
    dlg.showModal();
    dlg.querySelector<HTMLButtonElement>('.or-tabs [aria-pressed=true]')?.focus({preventScroll:true});
    return ()=>dlg.close();
  },[]);
  useEffect(()=>{ref.current?.querySelector('.or-content')?.scrollTo(0,0);},[page,demo]);
  const since=data.since?new Date(data.since).toLocaleDateString('ko-KR')+'부터':'기록 시작 전';
  const kept=officeKitBoard.get().note==='account'?'계정에 저장 · ':'이 PC에만 저장 · ';
  return <dialog ref={ref} className="or-panel" aria-labelledby="or-heading" data-office-keys="" data-demo={demo}
    onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();onClose();}}>
    {/* 머리 줄은 옆 패널과 같은 부품이다: 왼쪽에 이름, 오른쪽에 닫기(Esc 도 같다 — onCancel). */}
    <header>
      <DecoHead id="or-heading" title={<><Trophy size={20}/>사무실 기록</>} onClose={onClose}>
        {design && <div className="or-mode">
          <button type="button" aria-pressed={!demo} onClick={()=>setDemo(false)}>내 기록</button>
          <button type="button" aria-pressed={demo} onClick={()=>setDemo(true)}>예시 보기</button>
        </div>}
      </DecoHead>
    </header>
    <nav className="or-tabs" aria-label="통계 및 도전과제">{(design?tabs:tabs.slice(0,3)).map((tab,i)=>
      <button type="button" key={tab} aria-pressed={page===i} onClick={()=>setPage(i)}>{tab}</button>)}
    </nav>
    <div className="or-content">
      {demo && <div className="or-demo-info">가상 팀원 20명의 예시예요. 내 기록에는 반영되지 않아요.</div>}
      {page===0 && <ActivityPage {...{data,person,items,demo,design}} go={setPage}/>}
      {page===1 && <GamesPage key={String(demo)} {...{data,demo}}/>}
      {page===2 && <Challenges {...{items,demo,design,tryOn}} wear={put} choose={x=>{setSelected(x.title);setPage(3);}}/>}
      {page===3 && design && <Titles wear={demo ? null : put} {...{person,items,active,look,setLook,setSelected}} tryOn={()=>{onTrial({look,title:active.title});onClose();}}/>}
    </div>
    <footer>{demo?'예시 데이터 · 실제 팀 순위 아님':kept+since}
      <span>{page===3?'칭호 디자인 미리보기':'연습과 정식 전적 분리'}</span></footer>
  </dialog>;
}
