import { useCallback, useEffect, useRef } from 'react';
import { addOfficeCount, watchOfficeRecords } from '../domain/officeRecords';

/** 무대가 보이는 시간만 합산한다. 운동·게임 같은 개별 활동은 여기서 재집계하지 않는다. */
export function useOfficeRecords(userId:string, active:boolean) {
  const last=useRef(0);
  const settle=useCallback(()=>{
    const now=performance.now();
    if(last.current) addOfficeCount(userId,'playSec',Math.max(0,(now-last.current)/1000));
    last.current=now;
  },[userId]);
  useEffect(()=>{
    if(!userId) return;
    const dispose=watchOfficeRecords(userId);
    // 뒤에 등록된 무대의 정리 동작에서 마지막 운동 시간을 받을 수 있게 한다.
    return ()=>queueMicrotask(dispose);
  },[userId]);
  useEffect(()=>{
    if(!active || !userId) return;
    last.current=performance.now();
    const timer=window.setInterval(settle,30000);
    window.addEventListener('pagehide',settle,true);
    return ()=>{
      window.removeEventListener('pagehide',settle,true);
      clearInterval(timer);
      settle();
      last.current=0;
    };
  },[active,userId,settle]);
  return settle;
}
