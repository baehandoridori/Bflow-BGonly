import type { OfficeLiveEvent } from '../../../shared/officeLive.ts';
import { ClubNetwork } from './clubNetwork.ts';
import { changeRoom, isMember, newRoom, games, minPlayers } from './clubRules.ts';
import type { ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
import {frame,gameIds,memberKey} from './clubWire.ts';
import {freezeFrame} from './freezeWire.ts';

export type { ClubGame, ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
export { games, minPlayers, seatColors } from './clubRules.ts';

// 브라우저 시험만 같은 출처의 탭끼리 연결한다. 배포판은 기존 사무실 로그인·명단·이벤트만 사용한다.
const previewId=crypto.randomUUID() as string;
export let clientId=previewId;
const roomsKey='bflow:preview:office-club:v1';
const ping=roomsKey+':active:';
const lastChat=roomsKey+':chat:';
/** 미리보기는 같은 로그인으로 여러 자리에 앉을 수 있다. 본문은 저장하지 않고 탭당 마지막 전송 번호만 구분한다. */
export function markPreviewChat(id:string){
  if(!('__bflowMockOffice' in window))return;
  try{localStorage.setItem(lastChat+clientId,id)}catch{/* 채팅은 계속 보낸다. */}
}
export function tableSpeaker(room:ClubRoom,userId:string,messageId:string,me:string) {
  const members=[...room.players,...room.spectators];
  if('__bflowMockOffice' in window){
    try{
      const tab=members.find(p=>!p.bot&&p.officeId===userId&&localStorage.getItem(lastChat+p.id)===messageId);
      if(tab)return tab.id===clientId?undefined:tab.id;
    }catch{/* 계정으로 식별한다. */}
  }
  if(userId===me)return;
  return members.find(p=>!p.bot&&p.id!==clientId&&(p.officeId??p.id)===userId)?.id;
}
let network:ClubNetwork|null=null;
let profile:Member|null=null;
export function configureClub(me:Profile,users:readonly Profile[]) {
  const preview='__bflowMockOffice' in window;
  clientId=preview?previewId:me.id;
  profile={...me,id:clientId,bot:false,...(preview?{officeId:me.id}:{})};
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
export function depart(){
  if(!network){localStorage.removeItem(ping+clientId);localStorage.removeItem(lastChat+clientId)}
}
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

/** 방을 열지 않은 사람도 동료가 하는 게임을 볼 수 있다. 카드와 기보는 읽지 않는다. */
export function watchClubPlayers(myId:string, notify:(ice:string[], labels:ReadonlyMap<string,string>)=>void) {
  type Report = { id:number; revision:number; game:keyof typeof games; playing:boolean; tokens:Set<number> };
  const api=window.electronAPI;
  const preview='__bflowMockOffice' in window;
  const reports=new Map<string,Report>(), retired=new Map<string,number>();
  let present:string[]=[],closed=false,seen=false,last='',local:ClubRoom|undefined;
  const refresh=()=>{
    if(closed)return;
    const ice=new Set<string>(), labels=new Map<string,string>();
    const add=(id:string,game:keyof typeof games,playing:boolean)=>{
      if(game==='freeze'&&playing)ice.add(id);
      else labels.set(id,games[game].name+(playing?' 플레이 중':' 대기 중'));
    };
    for(const [host,report] of reports){
      if(!present.includes(host)){reports.delete(host);continue}
      for(const id of present)if(report.tokens.has(memberKey(id)))add(id,report.game,report.playing);
    }
    if(preview)for(const r of readRooms()){
      if(r.phase==='result'||r.id===local?.id)continue;
      for(const p of r.players)if(p.officeId&&p.officeId!==myId)add(p.officeId,r.game,r.phase==='play');
    }
    // 방장에게는 자기 공지가 되돌아오지 않는다. 이 화면의 방 상태를 우선한다.
    if(local && local.phase!=='result'){
      for(const p of local.players){
        if(p.offline)continue;
        const id=p.id===clientId?myId:p.officeId??p.id;
        if(id===myId && p.id!==clientId)continue;
        add(id,local.game,local.phase==='play');
      }
    }
    const key=JSON.stringify([[...ice],[...labels]]);
    if(key!==last){last=key;notify([...ice],labels)}
  };
  function listen(e:OfficeLiveEvent) {
    if(e.t==='status'&&!e.on){present=[];reports.clear();refresh()}
    if(e.t==='here'){seen=true;present=e.people.map(m=>m.u);refresh()}
    if(e.t!=='club')return;
    const {q}=e.frame, prior=reports.get(e.u);
    if(q[0]===2){
      retired.set(e.u,q[1]);
      if(prior?.id===q[1]){reports.delete(e.u);refresh()}
      return;
    }
    if(q[0]!==1||q[12]!==0||q[13]!==memberKey(e.u)||retired.get(e.u)===q[1]||
      (prior?.id===q[1]&&prior.revision>=q[2]))return;
    const game=gameIds[q[3]];
    if(!game||q[2]<1||q[9]<1||q[9]>games[game].max||q[9]>q[4]||q[4]>games[game].max||
      (q[5]===1&&q[9]<minPlayers(game))||q.length<13+q[9])return;
    if(q[5]===2)reports.delete(e.u);
    else reports.set(e.u,{id:q[1],revision:q[2],game,playing:q[5]===1,tokens:new Set(q.slice(13,13+q[9]))});
    refresh();
  }
  const read=(e:StorageEvent)=>{if(e.key===roomsKey||e.key?.startsWith(ping)&&!e.newValue)refresh()};
  const off=preview?undefined:api?.onOfficeLive?.(listen);
  if(preview){window.addEventListener('storage',read);refresh()}
  else void api?.officeLiveMeter?.().then(m=>{
    if(!m?.on||closed)return;
    if(!seen){present=m.here.filter(id=>id!==myId);refresh()}
    if(present.length)api.officeLiveDeed?.(frame([0]));
  }).catch(()=>{});
  return {
    update(room?:ClubRoom){local=room;refresh()},
    stop(){closed=true;off?.();window.removeEventListener('storage',read)},
  };
}
