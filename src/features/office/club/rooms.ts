import type { OfficeClubFrame, OfficeLiveEvent } from '../../../shared/officeLive.ts';
import { ClubNetwork } from './clubNetwork.ts';
import { changeRoom, isMember, newRoom } from './clubRules.ts';
import type { ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
import {frame,memberKey} from './clubWire.ts';
import {freezeFrame} from './freezeWire.ts';

export type { ClubGame, ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
export { games, minPlayers, seatColors } from './clubRules.ts';

// 브라우저 시험만 같은 출처의 탭끼리 연결한다. 배포판은 기존 사무실 로그인·명단·이벤트만 사용한다.
const previewId=crypto.randomUUID() as string;
export let clientId=previewId;
const roomsKey='bflow:preview:office-club:v1';
const ping=roomsKey+':active:';
let network:ClubNetwork|null=null;
let profile:Member|null=null;
export function configureClub(me:Profile,users:readonly Profile[]) {
  const preview='__bflowMockOffice' in window;
  clientId=preview?previewId:me.id;
  profile={...me,id:clientId,bot:false};
  if(!preview){
    if(network?.me.id===clientId){network.setUsers(users);return}
    network?.dispose();
    const api=window.electronAPI;
    network=new ClubNetwork(profile,users,{
      send:packet=>api?.officeLiveDeed?.(packet),
      listen:fn=>api?.onOfficeLive?.(fn)??(()=>{}),
      meter:()=>api?.officeLiveMeter?.()??Promise.resolve(null),
    });
  }
}
export function refreshClubPeople(users:readonly Profile[]) {network?.setUsers(users)}
export function readRooms():ClubRoom[] {
  if(network)return network.read();
  const now=Date.now();
  try{
    const rooms=JSON.parse(localStorage.getItem(roomsKey)||'[]') as ClubRoom[];
    const here=(p:Member)=>p.bot||now-Number(localStorage.getItem(ping+p.id))<90_000;
    return rooms.filter(r=>r.players[0]?.id===r.host&&here(r.players[0])).map(r=>{
      for(const item of [...r.players,...r.spectators]){
        if(!here(item))r=changeRoom(r,{type:'leave'},item)??r;
      }
      return r;
    });
  }catch{return []}
}
export function keepAlive(){if(!network)localStorage.setItem(ping+clientId,String(Date.now()))}
export function depart(){if(!network)localStorage.removeItem(ping+clientId)}
export async function updateRoom(id:string,cmd:RoomCommand,nick:string) {
  if(network)return network.update(id,cmd);
  const run=()=>{
    keepAlive();
    const rooms=readRooms();
    const actor=profile??{id:clientId,name:nick,bot:false};
    const mine=rooms.find(r=>isMember(r,clientId));
    try{
      if(cmd.type==='create'){
        if(mine)return '이미 참가한 방이 있어요.';
        rooms.push(newRoom(cmd,actor));
      }else{
        const index=rooms.findIndex(r=>r.id===id);
        if(index<0)return '방이 닫혔어요.';
        if(mine&&mine.id!==id)return '이미 다른 방에 참가했어요.';
        const next=changeRoom(rooms[index],cmd,actor);
        if(next)rooms[index]=next;
        else rooms.splice(index,1);
      }
    }catch(e){return e instanceof Error?e.message:'선택을 확인해 주세요.'}
    localStorage.setItem(roomsKey,JSON.stringify(rooms));
    window.dispatchEvent(new Event('bflow:preview-club'));
    return '';
  };
  return navigator.locks?navigator.locks.request(roomsKey,run):run();
}
export function watchRooms(refresh:()=>void) {
  if(network){
    const live=network;
    const un=live.watch(refresh);
    live.open();
    return ()=>{un();live.dispose()};
  }
  const read=(e:StorageEvent)=>{if(e.key===roomsKey||e.key?.startsWith(ping)&&!e.newValue) refresh()};
  window.addEventListener('storage',read);
  window.addEventListener('bflow:preview-club',refresh);
  window.addEventListener('pagehide',depart);
  const timer=window.setInterval(()=>{keepAlive();refresh()},15_000);
  keepAlive();
  return ()=>{
    window.clearInterval(timer);
    window.removeEventListener('storage',read);
    window.removeEventListener('bflow:preview-club',refresh);
    window.removeEventListener('pagehide',depart);
    depart();
  };
}
type FreezeChannel<T>={onmessage:((e:MessageEvent<T>)=>void)|null;postMessage(packet:T):void;close():void};
export function openFreezeChannel<T>(room:ClubRoom):FreezeChannel<T> {
  if(!network)return new BroadcastChannel(roomsKey+':ice:'+room.id) as FreezeChannel<T>;
  const live=network;
  const hear=(data:unknown)=>channel.onmessage?.(new MessageEvent<T>('message',{data:data as T}));
  const channel:FreezeChannel<T>={
    onmessage:null,
    postMessage(packet){const v=freezeFrame(room,clientId,packet);if(v)live.sendFreeze(v)},
    close(){if(live.onFreeze===hear)live.onFreeze=undefined;channel.onmessage=null},
  };
  live.onFreeze=hear;
  return channel;
}

/** 사무실 이름표는 실제 접속자와 경기 참가자 표식의 교집합만 본다. 이동 패킷을 별도 구독하지 않는다. */
export function watchFreezePlayers(notify:(ids:string[])=>void):()=>void {
  const api=window.electronAPI;
  if(!api?.onOfficeLive||'__bflowMockOffice' in window)return ()=>{};
  const playing=new Map<string,OfficeClubFrame>();
  let present:string[]=[],closed=false,seen=false,last='';
  const refresh=()=>{
    const set=new Set<number>();
    for(const [host,{q}] of playing){
      if(!present.includes(host)){playing.delete(host);continue}
      for(const token of q.slice(13,13+q[9]))if(token>0)set.add(token);
    }
    const ids=present.filter(id=>set.has(memberKey(id))).sort();
    if(ids.join(',')!==last){last=ids.join(',');notify(ids)}
  };
  function listen(e:OfficeLiveEvent) {
    if(e.t==='status'&&!e.on){present=[];playing.clear();refresh()}
    if(e.t==='here'){seen=true;present=e.people.map(m=>m.u);refresh()}
    if(e.t!=='club')return;
    const q=e.frame.q;
    if(q[0]===1 && q[13]===memberKey(e.u)){
      if(q[3]===3&&q[5]===1&&q[9]>=2&&q[9]<=8)playing.set(e.u,e.frame);
      else playing.delete(e.u);
      refresh();
    }else if(q[0]===2 && playing.get(e.u)?.q[1]===q[1]){playing.delete(e.u);refresh()}
  }
  const off=api.onOfficeLive(listen);
  void api.officeLiveMeter?.().then(m=>{
    if(!m?.on||closed)return;
    if(!seen)present=m.here;
    if(present.length>1)api.officeLiveDeed?.(frame([0]));
  }).catch(()=>{});
  return ()=>{closed=true;off()};
}
