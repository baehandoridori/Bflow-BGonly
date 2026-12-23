import type { OfficeLiveEvent } from '../../../shared/officeLive.ts';
import { ClubNetwork } from './clubNetwork.ts';
import { changeRoom, isMember, newRoom, games, minPlayers } from './clubRules.ts';
import type { ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
import {frame,gameIds,memberKey} from './clubWire.ts';
import {freezeFrame} from './freezeWire.ts';
import type {ClubInvite} from './clubInvite.ts';
import {matchRecord,type MatchRecord} from './matchRecords.ts';

export type { ClubGame, ClubRoom, FreezeWinner, HunterPick, Member, Profile, RoomCommand } from './clubRules.ts';
export { CLUB_CHAT_NOTE, freezeTricks, gameNotes, games, hunterLegacyNote, leaveWord, minPlayers, practicePlayers, seatColors, tricksLegacyNote } from './clubRules.ts';
export { CLUB_CAN_TRICKS, CLUB_GONE, CLUB_LIMIT } from './clubNetwork.ts';

// 브라우저 시험만 같은 출처의 탭끼리 연결한다. 배포판은 기존 사무실 로그인·명단·이벤트만 사용한다.
const previewId=crypto.randomUUID() as string;
export let clientId=previewId;
const roomsKey='bflow:preview:office-club:v1';
const ping=roomsKey+':active:';
const lastChat=roomsKey+':chat:';
/** 미리보기는 같은 로그인으로 여러 자리에 앉을 수 있다. 본문은 저장하지 않고 탭당 최근 세 건의 전송 번호만 구분한다. */
export function markPreviewChat(id:string){
  if(!('__bflowMockOffice' in window))return;
  try{
    const key=lastChat+clientId;
    localStorage.setItem(key,[id,...(localStorage.getItem(key)||'').split('|').filter(Boolean)].slice(0,3).join('|'));
  }catch{/* 채팅은 계속 보낸다. */}
}
export function tableSpeaker(room:ClubRoom,userId:string,messageId:string,me:string) {
  const members=[...room.players,...room.spectators];
  if('__bflowMockOffice' in window){
    try{
      const tab=members.find(p=>!p.bot&&p.officeId===userId&&localStorage.getItem(lastChat+p.id)?.split('|').includes(messageId));
      if(tab)return tab.id===clientId?undefined:tab.id;
    }catch{/* 계정으로 식별한다. */}
  }
  if(userId===me)return;
  return members.find(p=>!p.bot&&p.id!==clientId&&(p.officeId??p.id)===userId)?.id;
}
let network:ClubNetwork|null=null;
let profile:Member|null=null;
let lastMatch='';
function reportMatch(userId:string,match:MatchRecord) {
  const key=userId+':'+match.id;
  if(key===lastMatch||typeof window==='undefined'||typeof window.dispatchEvent!=='function'||typeof CustomEvent==='undefined')return;
  lastMatch=key;
  window.dispatchEvent(new CustomEvent('baeside:match',{detail:{userId,match}}));
}
function previewMatch(rooms:ClubRoom[]) {
  if(!profile?.officeId)return;
  const room=rooms.find(r=>r.phase==='result'&&r.players.some(p=>p.id===clientId&&p.officeId===profile?.officeId));
  const match=room&&matchRecord(room,clientId);
  if(match)reportMatch(profile.officeId,match);
}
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
      match:result=>reportMatch(me.id,result),
    });
  }
}
export function refreshClubPeople(users:readonly Profile[]) {network?.setUsers(users)}
/** 내 방에서 옛 앱(술래 고르기를 모름)을 쓰는 참가자의 id(v1.170.0). 미리보기의 탭은 모두 같은 버전이라 늘 빈 목록이다. */
export function clubLegacy(room:ClubRoom,bit?:number):string[] {return network?.legacy(room,bit)??[]}
/** 게임 몫의 상태(미리보기는 늘 평소). */
export function clubLimit():'normal'|'slow'|'spent' {return network?.limit()??'normal'}
/** 참가하던 방이 남의 사정으로 사라진 까닭. 한 번 읽으면 비운다. */
export function takeClubNotice() {return network?.takeNotice()??''}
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
        const next=changeRoom(rooms[index],cmd.type==='start'?{...cmd,settle:true,tricks:true}:cmd,actor);
        if(next)rooms[index]=next;
        else rooms.splice(index,1);
      }
    }catch(e){return e instanceof Error?e.message:'선택을 확인해 주세요.'}
    localStorage.setItem(roomsKey,JSON.stringify(rooms));
    previewMatch(rooms);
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
  const read=(e:StorageEvent)=>{
    if(e.key===roomsKey&&e.newValue){
      // 다른 탭에서 곧바로 재경기를 열어도 먼저 저장된 종료 시점의 명단을 쓴다.
      try {previewMatch(JSON.parse(e.newValue))} catch {/* 손상된 미리보기 기록은 무시한다. */}
    }
    if(e.key===roomsKey||e.key?.startsWith(ping)&&!e.newValue) refresh();
  };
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

/** 같은 방 사람들의 잠깐의 몸짓(노려보기 · 긴장 방구). 판은 바꾸지 않으므로 놓쳐도 된다. */
export const GESTURE = {aim:1,fart:2} as const;
export type GestureChannel={send(what:number,value:number):void;close():void};
export function openGestures(room:ClubRoom,hear:(from:string,what:number,value:number)=>void):GestureChannel {
  if(network){
    const live=network;
    live.onGesture=hear;
    return {send:(what,value)=>live.sendGesture(what,value),close(){if(live.onGesture===hear)live.onGesture=undefined}};
  }
  const channel=new BroadcastChannel(roomsKey+':gesture:'+room.id), me=clientId;
  channel.onmessage=e=>{const [from,what,value]=e.data as [string,number,number];hear(from,what,value)};
  return {send:(what,value)=>channel.postMessage([me,what,value]),close:()=>channel.close()};
}

/** 방을 열지 않은 사람도 동료가 하는 게임을 볼 수 있다. 카드와 기보는 읽지 않는다. */
export function watchClubPlayers(myId:string, notify:(ice:string[], labels:ReadonlyMap<string,string>, invites:ReadonlyMap<string,ClubInvite>)=>void) {
  type Report = { id:number; revision:number; game:keyof typeof games; playing:boolean; title:string; count:number; max:number; tokens:Set<number> };
  const api=window.electronAPI;
  const preview='__bflowMockOffice' in window;
  const reports=new Map<string,Report>(), retired=new Map<string,number>();
  let present:string[]=[],closed=false,seen=false,last='',local:ClubRoom|undefined;
  const refresh=()=>{
    if(closed)return;
    const ice=new Set<string>(), labels=new Map<string,string>(), invites=new Map<string,ClubInvite>();
    const advertise=(user:string,host:string,id:string,title:string,game:keyof typeof games,count:number,max:number,mine:boolean)=>{
      if(title)invites.set(user,{id,host,title,game:games[game].name,count,max,mine});
    };
    const add=(id:string,game:keyof typeof games,playing:boolean)=>{
      if(game==='freeze'&&playing)ice.add(id);
      else labels.set(id,games[game].name+(playing?' 플레이 중':' 대기 중'));
    };
    for(const [host,report] of reports){
      if(!present.includes(host)){reports.delete(host);continue}
      if(!report.playing)advertise(host,host,String(report.id),report.title,report.game,report.count,report.max,false);
      for(const id of present)if(report.tokens.has(memberKey(id)))add(id,report.game,report.playing);
    }
    if(preview)for(const r of readRooms()){
      if(r.phase==='result'||r.id===local?.id)continue;
      for(const p of r.players)if(p.officeId&&p.officeId!==myId)add(p.officeId,r.game,r.phase==='play');
      // 미리보기에서는 같은 계정으로 연 다른 탭도 별도의 방장이다.
      const user=r.players[0]?.officeId;
      if(r.phase==='waiting'&&user&&!local){
        add(user,r.game,false);
        advertise(user,r.host,r.id,r.title,r.game,r.players.length,r.max,r.host===clientId);
      }
    }
    // 방장에게는 자기 공지가 되돌아오지 않는다. 이 화면의 방 상태를 우선한다.
    if(local && local.phase!=='result'){
      invites.clear();
      if(local.phase==='waiting'){
        const host=local.host===clientId?myId:local.players[0]?.officeId??local.host;
        advertise(host,local.host,local.id,local.title,local.game,local.players.length,local.max,true);
      }
      for(const p of local.players){
        if(p.offline)continue;
        const id=p.id===clientId?myId:p.officeId??p.id;
        if(id===myId && p.id!==clientId)continue;
        add(id,local.game,local.phase==='play');
      }
    }
    const key=JSON.stringify([[...ice],[...labels],[...invites]]);
    if(key!==last){last=key;notify([...ice],labels,invites)}
  };
  function listen(e:OfficeLiveEvent) {
    if(e.t==='status'&&!e.on){present=[];reports.clear();refresh()}
    if(e.t==='here'){seen=true;present=e.people.map(m=>m.u);refresh()}
    if(e.t!=='club')return;
    // 게임방 화면을 닫아도 사무실에 있는 동안은 끝난 방의 광고를 듣는다: 방장이 오래 비웠다 돌아와 옛 판을 다시 알리면, 그 방에
    // 들어 있던 이 PC 가 나가기를 보낸다(clubNetwork 의 overhear — 게임방이 열려 있으면 그쪽이 직접 듣는다). 다른 계정의 통로는 쓰지 않는다.
    if(network&&present.includes(e.u)&&(!myId||network.me.id===myId))network.overhear(e.u,e.frame);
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
    else reports.set(e.u,{id:q[1],revision:q[2],game,playing:q[5]===1,title:e.frame.title??'',count:q[9],max:q[4],tokens:new Set(q.slice(13,13+q[9]))});
    refresh();
  }
  const read=(e:StorageEvent)=>{if(e.key===roomsKey||e.key?.startsWith(ping)&&!e.newValue)refresh()};
  const off=preview?undefined:api?.onOfficeLive?.(listen);
  const sweep=preview?window.setInterval(refresh,15_000):undefined;
  if(preview){window.addEventListener('storage',read);refresh()}
  else void api?.officeLiveMeter?.().then(m=>{
    if(!m?.on||closed)return;
    if(!seen){present=m.here.filter(id=>id!==myId);refresh()}
    if(present.length)api.officeLiveDeed?.(frame([0]));
  }).catch(()=>{});
  return {
    update(room?:ClubRoom){local=room;refresh()},
    stop(){closed=true;if(sweep!==undefined)window.clearInterval(sweep);off?.();window.removeEventListener('storage',read)},
  };
}
