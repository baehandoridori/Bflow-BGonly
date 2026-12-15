import { useState, useEffect, useCallback } from 'react';
import { baeStart, type BaeHUD } from '../render/BaePlay';
import type { OfficeStage } from '../render/OfficeStage';
import { BaeAlarm } from './BaeAlarm';
import './bae-status.css';

export function BaeStatus({stage}:{stage:OfficeStage}) {
  const [hud,set]=useState(baeStart);
  const stop = useCallback(()=>stage.quietAlarm(),[stage]);
  useEffect(()=>{
    const hear=(e:Event)=>set((e as CustomEvent<BaeHUD>).detail);
    window.addEventListener('bae:hud',hear);
    return ()=>window.removeEventListener('bae:hud',hear);
  },[stage]);
  return <>
    <div className="bae-status">
      {hud.activity&&<span>{hud.activity} · {hud.progress.toFixed(1)} / 3초</span>}
      {hud.run.tier>0&&<span>속도 {hud.run.tier}단계 · {Math.ceil(hud.run.seconds)}초</span>}
      {hud.power.tier>0&&<span>힘 {hud.power.tier}단계 · {Math.ceil(hud.power.seconds)}초</span>}
      {hud.away&&<button type="button" onClick={()=>stage.backFromFlight()}>아무 키나 눌러 사무실로 돌아가기</button>}
    </div>
    {hud.alarm&&<BaeAlarm onStop={stop}/>}
  </>;
}
