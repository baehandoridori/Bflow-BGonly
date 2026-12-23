import {useCallback,useEffect,useRef,useState} from 'react';
import {GESTURE,openGestures,type ClubRoom,type GestureChannel} from '../club/rooms';

/** 마우스가 칩 위를 훑고 지나가는 동안에는 보내지 않고, 멈춘 뒤 한 번만 알린다. */
const DWELL = 220, GAP = 900;
/** 긴장 방구의 구름이 머무는 시간(ms). */
export const GANG_FOG = 6_400;

/**
 * 판을 바꾸지 않는 몸짓: 누가 어느 칩을 노려보나(aims — 자리마다 칩 번호, 0 이면 없음. turn 이 바뀌면 모두 지운다)와, 지금 구름을 피우는
 * 긴장 방구(farts — 자리들). 방구는 한 판에 한 사람이 한 번뿐이고, 듣는 쪽도 그렇게 센다.
 */
export function useGangGestures(room:ClubRoom,seat:number,turn:string) {
  const [aims,setAims]=useState<readonly number[]>([]);
  const channel=useRef<GestureChannel|null>(null);
  const mine=useRef({want:0,sent:0,at:0,timer:0});
  const people=useRef(room.players);people.current=room.players;
  const put=useCallback((who:number,chip:number)=>setAims(list=>{
    if ((list[who]??0)===chip) return list;
    const next=people.current.map((_,i)=>list[i]??0);
    next[who]=chip;
    return next;
  }),[]);
  const latest=useRef(room);latest.current=room;
  const [farts,setFarts]=useState<readonly number[]>([]);
  const spent=useRef(new Map<string,number>()), timers=useRef(new Set<number>());
  useEffect(()=>()=>{for (const t of timers.current) window.clearTimeout(t)},[]);
  const toot=useCallback((id:string)=>{
    const {started}=latest.current, who=people.current.findIndex(p=>p.id===id);
    if (who<0||spent.current.get(id)===started) return false;
    spent.current.set(id,started);
    setFarts(list=>[...list,who]);
    const t=window.setTimeout(()=>{timers.current.delete(t);setFarts(list=>list.filter(v=>v!==who))},GANG_FOG);
    timers.current.add(t);
    return true;
  },[]);
  useEffect(()=>{
    const open=openGestures(latest.current,(from,what,value)=>{
      const who=people.current.findIndex(p=>p.id===from);
      if (who<0) return;
      if (what===GESTURE.aim&&value<=people.current.length) put(who,value);
      if (what===GESTURE.fart) toot(from);
    });
    channel.current=open;
    const own=mine.current;
    return ()=>{window.clearTimeout(own.timer);own.timer=0;channel.current=null;open.close()};
  },[room.id,put,toot]);
  useEffect(()=>{setAims([]);mine.current.want=mine.current.sent=0},[turn]);
  const aim=useCallback((chip:number)=>{
    if (seat<0) return;
    put(seat,chip);
    const own=mine.current;
    own.want=chip;
    if (own.timer) return;
    own.timer=window.setTimeout(()=>{
      own.timer=0;
      if (own.want===own.sent) return;
      own.sent=own.want;own.at=Date.now();
      channel.current?.send(GESTURE.aim,own.want);
    },Math.max(DWELL,own.at+GAP-Date.now()));
  },[seat,put]);
  const me=seat<0?'':room.players[seat]?.id??'';
  const fart=useCallback(()=>{if (me&&toot(me)) channel.current?.send(GESTURE.fart,0)},[me,toot]);
  return {aims,aim,farts,fart,farted:!me||spent.current.get(me)===room.started};
}
