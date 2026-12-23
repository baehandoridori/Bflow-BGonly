import { useState, useEffect, useCallback } from 'react';
import { baeStart, type BaeHUD, type BaeMeter } from '../render/BaePlay';
import type { OfficeStage } from '../render/OfficeStage';
import { BaeAlarm } from './BaeAlarm';
import './bae-status.css';

function ExerciseIcon({speed}:{speed:boolean}) {
  return <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" shapeRendering="crispEdges">
    {speed?<><path d="M8 1h6v2h-2v2h-2v1h4v2h-2v2h-2v2H8v2H6v1H4v-2h1v-3H2V8h2V6h2V4h2z"/>
      <path fill="#fff" d="M9 2h3v1h-2v2H8V4h1zM5 8h5v1H5z"/></>:
      <><path d="M3 2h3v5h4V2h3v2h2v3h1v2h-1v3h-2v2h-3V9H6v5H3v-2H1V9H0V7h1V4h2z"/>
        <path fill="#fff6da" d="M3 3h2v2H3zM10 3h2v2h-2zM6 7h4v1H6z"/></>}
  </svg>;
}

function Buff({speed=false,meter}:{speed?:boolean;meter:BaeMeter}) {
  const name=speed?'속도':'힘';
  const seconds=Math.ceil(meter.seconds);
  if(!meter.tier)return null;
  return <div className="bae-buff" data-kind={speed?'speed':'power'}>
    <div className="bae-buff-icon"><ExerciseIcon speed={speed}/></div>
    <div className="bae-buff-info">
      <div className="bae-buff-text"><b>{name} {meter.tier}단계</b><span>{seconds}초</span></div>
      <div className="bae-gauge" role="meter" aria-label={name+' 효과 남은 시간'} aria-valuemin={0}
        aria-valuenow={meter.seconds} aria-valuemax={meter.duration} aria-valuetext={seconds+'초'}>
        <i style={{width:Math.min(100,meter.seconds/meter.duration*100)+'%'}}/>
      </div>
    </div>
  </div>;
}

function Workout({hud}:{hud:BaeHUD}) {
  const speed=hud.activity==='러닝머신';
  const tier=speed?hud.run.tier:hud.power.tier;
  const time=Math.floor(hud.elapsed/60)+':'+String(hud.elapsed%60).padStart(2,'0');
  return <div className="bae-workout" data-kind={speed?'speed':'power'}>
    <div className="bae-workout-row">
      <b>{hud.activity}</b>
      <strong>{tier ? tier+'단계' : '준비'}</strong>
      <time>{time}</time>
    </div>
    <div className="bae-gauge" role="progressbar" aria-label="다음 6초 효과 충전" aria-valuemin={0} aria-valuemax={3}
      aria-valuenow={hud.progress} aria-valuetext={hud.progress.toFixed(1)+' / 3초'}>
      <i key={Math.floor(hud.elapsed/3)} style={{width:hud.progress/3*100+'%'}}/>
    </div>
  </div>;
}

export function BaeStatus({stage, covered = false}:{stage:OfficeStage; covered?:boolean}) {
  const [hud,set]=useState(baeStart);
  const stop = useCallback(()=>stage.quietAlarm(),[stage]);
  useEffect(()=>{
    const hear=(e:Event)=>set((e as CustomEvent<BaeHUD>).detail);
    window.addEventListener('bae:hud',hear);
    return ()=>window.removeEventListener('bae:hud',hear);
  },[stage]);
  // 표시가 가려진 동안에도 남은 시간은 듣되, 보이지 않는 경보가 Esc를 쓰지 않도록 한다.
  if (covered) return null;
  return <>
    {hud.activity&&<Workout hud={hud}/>}
    <div className="bae-status" data-paused={!!hud.activity}>
      {hud.activity&&(hud.run.tier>0||hud.power.tier>0)&&<span className="bae-paused">운동 중 · 남은 시간 유지</span>}
      <Buff speed meter={hud.run}/>
      <Buff meter={hud.power}/>
      {hud.away&&<button type="button" onClick={()=>stage.backFromFlight()}>Enter로 채팅 · 다른 키로 사무실 복귀</button>}
    </div>
    {hud.alarm&&<BaeAlarm onStop={stop} by={hud.alarmBy}/>}
  </>;
}
