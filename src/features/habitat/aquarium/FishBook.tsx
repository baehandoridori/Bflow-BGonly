import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Pencil, ScanEye, Waves, X } from 'lucide-react';
import { ADULT_TICKS, behavior, displayName, DOLPHIN, growthLabel, MAX_FISH, species, type Swimmer, type Tank } from './model';
import { fishFrame, swimmerFrame } from './fish';
import { finishingPass } from './scales';
import type { Action, Frame } from '../types';
import { cleanFishName } from './painting';
import './tank.css';

function Portrait({kind,fish}:{kind:number;fish?:Swimmer}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const adult = fish && fish.age>=ADULT_TICKS;
  const growth = fish && growthLabel(fish);
  useLayoutEffect(()=>{
    const el=canvas.current!;
    const ctx=el.getContext('2d')!;
    const original=fish ? swimmerFrame({...fish,face:1},0) : fishFrame(kind,false,false,0,false);
    const scale=fish?.art ? 1 : 2;
    el.width=40*scale;
    el.height=22*scale;
    const {w,h,data}=fish?.art ? original : finishingPass(original,kind);
    const frame=ctx.createImageData(w,h);
    frame.data.set(data);
    ctx.putImageData(frame,Math.round((el.width-w)/2),Math.round((el.height-h)/2));
  },[kind,fish,adult,growth]);
  return <canvas width="40" height="22" ref={canvas} aria-hidden="true"/>;
}

interface Props {
  tank:Tank;
  greetings:Frame['greetings'];
  adopt:boolean;
  focus:number;
  team:boolean;
  busy:boolean;
  confirmedSerial?:number;
  close:()=>void;
  watch:(id:number)=>void;
  update:(action:Action)=>void;
}

function detail(f:Swimmer) {
  const kind = f.art ? '그림 물고기' : species[f.kind];
  return (growthLabel(f) || (f.kind===DOLPHIN ? '어른' : ''))+' '+kind;
}
function Signature({fish}:{fish:Swimmer}) {
  if (!fish.art) return null;
  return <span className="tank-artist" title={fish.artist}><Pencil/>그린 사람 <bdi>{fish.artist || '기록 없음'}</bdi></span>;
}

export function FishStatus({tank,fish,greeting,edit,close}:{tank:Tank;fish:Swimmer;greeting?:boolean;edit:()=>void;close:()=>void}) {
  return <div className="tank-follow">
    <div><strong>{displayName(fish)}</strong>
      <Signature fish={fish}/>
      <span>{detail(fish)} · {behavior(tank,fish,greeting)}</span>
      {fish.age<ADULT_TICKS && <span>다 자라기까지 {Math.ceil((ADULT_TICKS-fish.age)/10)}초</span>}
    </div>
    <button onClick={edit}><Pencil/>이름 짓기</button>
    <button onClick={close} title="전체 수조로 돌아가기" aria-label="그만 따라가기"><X/>그만 보기</button>
  </div>;
}

export default function FishBook({tank,greetings,adopt,focus,team,busy,confirmedSerial,close,watch,update}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [chosen,pick]=useState(adopt ? DOLPHIN : focus || tank.fish[0].id);
  // A hatchling's number is only meaningful within this tank until saved.
  const provisional = (id:number) => !adopt && confirmedSerial !== undefined && id > confirmedSerial ? tank : undefined;
  const [origin,markOrigin]=useState(()=>provisional(chosen));
  const changed=origin && origin!==tank;
  const [name,rename]=useState(adopt ? '' : tank.fish.find(f=>f.id===chosen)?.name ?? '');
  const [confirm,ask]=useState(false);
  const current=adopt || changed ? undefined : tank.fish.find(f=>f.id===chosen);
  const kind=current?.kind ?? (adopt ? chosen : 0);
  const full=tank.fish.length>=MAX_FISH;
  const locked=!adopt && (busy || !current);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.querySelector('button[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    return ()=>el.close();
  },[]);
  const title=adopt?'새 식구 데려오기':'내 물고기';
  const save=()=>{
    if(adopt) update({tool:'adopt',value:kind,name,x:.5,y:.38});
    else if(current) update({tool:'rename',id:current.id,name});
  };
  return <dialog ref={dialog} aria-label={title} className="tank-book"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div data-adopting={adopt}>
      <header><strong>{title}</strong><small>지금 {tank.fish.length}마리 · {MAX_FISH}마리까지</small>
        <button onClick={close}>닫기</button></header>
      <div className="tank-book-grid">
        {adopt ? species.map((label,id)=><button key={label} aria-pressed={id===chosen}
          onClick={()=>pick(id)}><Portrait kind={id}/><span>{label}</span></button>)
        : tank.fish.map(f=><button key={f.id} aria-pressed={f.id===current?.id}
          onClick={()=>{pick(f.id);markOrigin(provisional(f.id));rename(f.name ?? '');ask(false);}}>
          <Portrait kind={f.kind} fish={f}/><span>{displayName(f)}</span></button>)}
      </div>
      {adopt || current ? <div className="tank-book-line">
        <div className="tank-book-detail">
          <b>{current ? detail(current) : species[kind]}</b>
          {current && <Signature fish={current}/>}
          {current ? <span>배부름 {Math.round(current.full)}% · {behavior(tank,current,greetings?.some(p=>p.id===current.id && p.greeting))}
            {current.age<ADULT_TICKS && ' · 성장 '+Math.floor(100*current.age/ADULT_TICKS)+'%'}</span>
            : <span>{full?'수조에 자리가 없어요.':kind===DOLPHIN?'40초에 한 번, 2분에 한 번 더 자라요.':'작은 모습으로 와서 2분 뒤에 다 자라요.'}</span>}
          {current && <button className="tank-release" disabled={locked || tank.fish.length<=1} onClick={()=>ask(!confirm)}><Waves/>바다로 보내기</button>}
        </div>
        {confirm && current ? <div className="tank-confirm">
          <span>{displayName(current)} · {team?'공동 ':''}수조에서 바다로 보낼까요?{team?' 되돌릴 수 없어요.':''}</span>
          <button onClick={()=>ask(false)}>취소</button>
          <button disabled={locked} onClick={()=>update({tool:'release',id:current.id})}>보내기</button>
        </div> : <form onSubmit={e=>{e.preventDefault();save();}}>
          <span className="tank-name-field">
            <input aria-label="물고기 이름" placeholder={adopt?'이름을 지어 줄까요? 비워 둬도 괜찮아요':'이름을 지어 주세요'} value={name}
              onChange={e=>rename(cleanFishName(e.target.value))}/>
            <small>{Array.from(name).length}/12</small>
          </span>
          {current && <button type="button" onClick={()=>watch(current.id)}><ScanEye/>따라가기</button>}
          <button className="tank-save" disabled={locked || (adopt && full)} type="submit"><Check/>
            {adopt?'데려오기':busy?'저장 중…':'이름 저장'}</button>
        </form>}
      </div> : <p>{changed ? '수조가 바뀌었어요. 물고기를 다시 선택해 주세요.' : '수조에서 다른 물고기를 골라 주세요.'}</p>}
    </div>
  </dialog>;
}
