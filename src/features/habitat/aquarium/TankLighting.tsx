import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, Clock3, Moon, RotateCcw, Sun, Sunrise, Sunset, X } from 'lucide-react';
import { readWeather, subscribeWeather } from '../../office/render/terraceWeather';
import { clockLabel, periods, readAdjustments, tankLight, type Adjustment, type LightingChoice, type RoomLights } from './illumination';
import './lighting.css';

const icons = {dawn:Sunrise,day:Sun,sunset:Sunset,night:Moon};
const labels = {dawn:'새벽',day:'낮',sunset:'노을',night:'밤'};
const skies = {sun:'맑음',cloud:'흐림',rain:'비',snow:'눈',fog:'안개',storm:'뇌우',petal:'꽃비',leaf:'낙엽'};
const fields = [
  ['brightness','밝기',60,135],['rays','빛줄기',0,160],['warmth','따뜻함',-50,50],
] as const;

export function useTankLighting(userId:string, lights?: RoomLights | null) {
  const weather=useSyncExternalStore(subscribeWeather,readWeather);
  const storageKey='bflow.habitat.lighting.v1.'+userId;
  const [choice,choose]=useState<LightingChoice>('auto');
  const [looks,setLooks]=useState(()=>{
    try { return readAdjustments(JSON.parse(localStorage.getItem(storageKey) || '{}')); }
    catch { return readAdjustments(); }
  });
  const [temporary,setTemporary]=useState(false);
  const light=useMemo(()=>tankLight(weather,choice,looks,Date.now(),lights),[weather,choice,looks,lights]);
  const adjust=(delta:Partial<Adjustment>)=>{
    const key=light.period;
    const next=readAdjustments({...looks,[key]:{...looks[key],...delta}});
    setLooks(next);
    try { localStorage.setItem(storageKey,JSON.stringify(next)); setTemporary(false); }
    catch { setTemporary(true); }
  };
  return {choice,choose,light,adjust,settings:looks[light.period],temporary};
}

export type TankLightingState=ReturnType<typeof useTankLighting>;
/** 사무실 왼쪽 위의 날씨 단추와 같은 자리 · 같은 모양이다. 누르면 그 아래로 시간과 조명이 펼쳐진다. */
export function TankLighting({state}:{state:TankLightingState}) {
  const {light,choice,choose,adjust,settings,temporary}=state;
  const [open,show]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const formatted=clockLabel(light.minutes);
  const Now=icons[light.period];
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))show(false)};
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){show(false);trigger.current?.focus();e.preventDefault();}
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',key,true);
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true)};
  },[open]);
  return <div ref={root} className="tank-clock">
    <button ref={trigger} aria-label={'시간과 조명 · '+labels[light.period]+' '+formatted} title="시간과 조명 바꾸기" aria-expanded={open}
      className="tank-pill" onClick={()=>show(!open)}><Now/>{labels[light.period]} {formatted} · {skies[light.weather]}<ChevronDown/></button>
    {open && <section role="dialog" aria-label="시간과 조명" className="tank-clock-panel">
      <header><strong>시간과 조명</strong><button aria-label="조명 닫기" onClick={()=>{show(false);trigger.current?.focus();}}><X/></button></header>
      <button className="tank-clock-auto" aria-pressed={choice==='auto'} onClick={()=>choose('auto')}><Clock3/>사무실 시간 그대로</button>
      <div className="tank-clock-periods" role="group" aria-label="시간대">
        {periods.map(period=>{
          const Icon=icons[period];
          return <button key={period} aria-pressed={choice===period} onClick={()=>choose(period)}><Icon/>{labels[period]}</button>;
        })}
      </div>
      <input type="range" min={0} max={1439} value={light.minutes} aria-label="수조 시각" aria-valuetext={formatted}
        onChange={e=>choose(e.target.valueAsNumber)}/>
      <div className="tank-clock-scale" aria-hidden="true"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
      <div className="tank-clock-row">
        <strong>{labels[light.period]} 불빛 다듬기</strong>
        <button aria-label="이 시간대 초기화" onClick={()=>adjust(readAdjustments()[light.period])}><RotateCcw/>처음대로</button>
      </div>
      {fields.map(([id,label,lo,hi])=><label key={id}>{label}
        <input aria-label={label} type="range" min={lo} max={hi} value={settings[id]}
          onChange={e=>adjust({[id]:e.target.valueAsNumber})}/>
        <output>{id==='warmth' && settings[id]>0?'+':''}{settings[id]}{id==='warmth'?'':'%'}</output>
      </label>)}
      <p>{temporary?'이 PC에 저장하지 못해 지금만 적용돼요.':'내 화면에만 적용돼요. 동료의 수조와 사무실 시간은 그대로예요.'}</p>
    </section>}
  </div>;
}
