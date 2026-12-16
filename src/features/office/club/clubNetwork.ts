import type { OfficeClubFrame, OfficeLiveEvent } from '../../../shared/officeLive.ts';
import { parseOfficeClubFrame } from '../../../shared/officeLive.ts';
import {isCardGame} from '../cards/cardRules.ts';
import { changeRoom, decodeMove, encodeMove, isMember, newRoom, randomId } from './clubRules.ts';
import type { ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
import { frame, memberKey, roomFrames, RoomDecoder } from './clubWire.ts';
import { readFreeze } from './freezeWire.ts';
import { matchRecord, type MatchRecord } from './matchRecords.ts';

const GRACE = 125_000;
const REJOIN_MS = 5_500;
type Pending = { id:string; nonce:number; leaving:boolean; resolve:(error:string)=>void; done:(r:ClubRoom)=>boolean; timer:ReturnType<typeof setTimeout> };
type Bridge = {
  send(frame:OfficeClubFrame):void;
  listen(fn:(event:OfficeLiveEvent)=>void):()=>void;
  meter():Promise<{on:boolean;here:string[]}|null>;
  match?(result:MatchRecord):void;
};
type Retry = ReturnType<typeof setTimeout>;

/** 정상 계정의 사무실 접속 한 개와 게임 대기실 하나. DB와 별도 채널, 주기적인 생존 방송 없이 사용한다.
 * 방장이 순서를 정하고 현재 판을 발행한다. 늦게 온 사람은 저장된 기보의 합법 수만 다시 적용한다.
 */
export class ClubNetwork {
  readonly me:Member;
  private users:Profile[];
  private bridge:Bridge;
  private rooms=new Map<string,ClubRoom>();
  private decoder=new RoomDecoder();
  private present=new Set<string>();
  private missing=new Map<string,number>();
  private active='';
  private pending:Pending|null=null;
  private optimistic:ClubRoom|null=null;
  private listeners=new Set<()=>void>();
  private off:(()=>void)|null=null;
  private tasks=new Set<Retry>();
  private scheduled:Retry|null=null;
  private lastSeen=new Map<string,number>();
  private closedIds=new Set<string>();
  private rejoining='';
  private checkRoom:Retry|null=null;
  private wasHere=false;
  private up=false;
  private receivedPresence=false;
  private stats:Retry|null=null;
  onFreeze?: (value:unknown)=>void;

  constructor(me:Profile, users:readonly Profile[], bridge:Bridge){
    this.me={ ...me, bot:false };
    this.users=users.filter(p=>p.id!==me.id).concat(this.me);
    this.bridge=bridge;
  }
  setUsers(users:readonly Profile[]){
    const existing=new Set(this.users.map(p=>p.id));
    this.users=users.filter(p=>p.id!==this.me.id).concat(this.me);
    if(this.off && this.users.some(p=>!existing.has(p.id)&&this.present.has(p.id)))this.discover();
  }
  private notify(){for(const listener of this.listeners)listener()}
  watch(listener:()=>void){this.listeners.add(listener);return ()=>{this.listeners.delete(listener)}}
  private after(fn:()=>void,ms:number){
    const timer=setTimeout(()=>{this.tasks.delete(timer);fn()},ms);
    this.tasks.add(timer);
    return timer;
  }
  open() {
    if(this.off)return;
    // 사무실에 접속한 방장이 게임방까지 계속 열어 둔 것은 아니다. 복귀하면 현재 판을 다시 확인한다.
    if(this.active&&this.rooms.get(this.active)?.host!==this.me.id)this.rejoining=this.active;
    this.off=this.bridge.listen(event=>{
      if(event.t==='here'){
        this.receivedPresence=true;
        this.here(event.people.map(p=>p.u));
      }else if(event.t==='status'){
        this.up=event.on && event.pace!=='spent';
        if(!this.up)this.here([]);
        else this.discover();
      }else if (event.t==='club')this.receive(event.u,event.frame);
    });
    const subscription=this.off;
    void this.bridge.meter().then(m=>{
      if(!m||this.off!==subscription||this.receivedPresence)return;
      this.up=m.on;
      this.here(m.here.filter(id=>id!==this.me.id));
    }).catch(()=>{});
  }
  dispose(){
    this.off?.();this.off=null;
    this.clearPending('방을 나갔어요.');
    for(const id of this.tasks)clearTimeout(id);
    this.tasks.clear();this.scheduled=null;this.stats=null;
    this.checkRoom=null;this.rejoining='';
    // 로비의 다른 방들은 다음 입장 때 새로 수신한다. 보지 못했던 폐쇄 신호를 보완한다.
    for(const room of this.rooms.values())if(room.id!==this.active)this.rooms.delete(room.id);
    this.receivedPresence=false;this.wasHere=false;this.up=false;this.present.clear();
    this.listeners.clear();
  }
  private stopCheck(){
    if(this.checkRoom){clearTimeout(this.checkRoom);this.tasks.delete(this.checkRoom);this.checkRoom=null}
  }
  private checkRejoin() {
    const room=this.rooms.get(this.rejoining);
    if(!room||!this.present.has(room.host)){this.stopCheck();return}
    if(this.checkRoom)return;
    this.checkRoom=this.after(()=>{
      this.checkRoom=null;
      if(this.rejoining===room.id&&this.present.has(room.host))this.retire(room);
    },REJOIN_MS);
  }
  private here(ids:string[]){
    const arrivals=ids.some(id=>!this.present.has(id));
    this.present=new Set(ids);
    const current=this.rooms.get(this.active);
    if(current&&current.host!==this.me.id&&!this.present.has(current.host))this.rejoining=current.id;
    if(ids.length)this.up=true;
    const now=Date.now();
    const linked = new Set<string>();
    for (const r of this.rooms.values()){
      for(const m of [...r.players,...r.spectators]){
        if(m.bot||m.id===this.me.id)continue;
        linked.add(m.id);
        if(this.present.has(m.id))this.missing.delete(m.id);
        else if (!this.missing.has(m.id))this.missing.set(m.id,now);
      }
    }
    for(const id of this.missing.keys())if(!linked.has(id))this.missing.delete(id);
    if(this.stats){clearTimeout(this.stats);this.tasks.delete(this.stats);this.stats=null}
    if(this.missing.size){
      this.stats=this.after(()=>this.expire(),Math.max(0,GRACE+Math.min(...this.missing.values())-now));
    }
    if(arrivals || (!this.wasHere&&ids.length))this.discover();
    this.checkRejoin();
    this.wasHere=ids.length>0;
    this.notify();
  }
  private expire(){
    for(const [id,time] of this.missing) {
      if(Date.now()-time<GRACE)continue;
      this.missing.delete(id);
      for(const r of this.rooms.values()){
        if(r.host===id)this.retire(r);
        else if(r.host===this.me.id && isMember(r,id)){
          this.commit(changeRoom(r,{type:'leave'},{id,name:'',bot:false}));
        }
      }
    }
    // 남의 방의 참가자 퇴실은 방장이 판단한다.
    const rest=[...this.missing.values()];
    if(rest.length)this.stats=this.after(()=>this.expire(),Math.max(1,GRACE+Math.min(...rest)-Date.now()));
    this.notify();
  }
  private discover() {
    if(!this.up)return;
    if(this.active && this.rooms.get(this.active)?.host===this.me.id) this.publish();
    else {
      this.send(frame([0]));
      this.after(()=>{if(!this.rooms.size||this.active)this.send(frame([0]))},1450);
    }
  }
  private send(packet:OfficeClubFrame) {if(this.up&&this.present.size)this.bridge.send(packet)}
  sendFreeze(packet:OfficeClubFrame) {this.send(packet)}
  read():ClubRoom[]{
    const mark=(m:Member):Member=>({
      ...m,...(!m.bot?this.users.find(u=>u.id===m.id):undefined),
      offline:!m.bot&&m.id!==this.me.id&&!this.present.has(m.id),
    });
    return [...this.rooms.values()].filter(r => r.id===this.active || this.present.has(r.host))
      .map(r=>{
        const shown=this.optimistic?.id===r.id&&this.optimistic.revision>r.revision?this.optimistic:r;
        return {...shown,players:shown.players.map(mark),spectators:shown.spectators.map(mark)};
      });
  }
  private rememberClosed(sender:string,id:string){
    this.closedIds.add(sender+':'+id);
    if(this.closedIds.size>256)this.closedIds.delete(this.closedIds.values().next().value!);
  }
  private retire(room:ClubRoom){
    this.rememberClosed(room.host,room.id);
    this.decoder.clear(room.host);
    this.remove(room.id);
  }
  private remove(id:string){
    if(this.rejoining===id){this.stopCheck();this.rejoining=''}
    if(this.active===id)this.active='';
    this.rooms.delete(id);
    if(this.pending?.id===id)this.clearPending(this.pending.leaving?'':'방이 닫혔어요.');
    this.notify();
  }
  private publish() {
    if(this.scheduled)return;
    this.scheduled=this.after(()=>{
      this.scheduled=null;
      const room=this.rooms.get(this.active);
      if(!room||room.host!==this.me.id)return;
      const packets=roomFrames(room);
      const send=()=>packets.forEach((p,i)=>{
        if(!i)this.send(p);
        else this.after(()=>{if(this.rooms.get(room.id)===room)this.send(p)},i*210);
      });
      send();
      if(room.players.length+room.spectators.length>1) {
        this.after(()=>{if(this.rooms.get(room.id)===room)send()},Math.max(1150,packets.length*260));
      }
    },55);
  }
  /** read()에는 아직 방장이 확인하지 않은 착수도 보인다. 확정된 판을 반영할 때만 전적을 남긴다. */
  private confirm(room:ClubRoom) {
    const before=this.rooms.get(room.id);
    this.rooms.set(room.id,room);
    if(room.phase!=='result'||before?.phase!=='play'||before.started!==room.started||
       before.players.length!==room.players.length||before.players.some((p,i)=>p.id!==room.players[i].id))return;
    const match=matchRecord(room,this.me.id);
    if(match)this.bridge.match?.(match);
  }
  private commit(room:ClubRoom|null) {
    if(room) {
      this.active=room.id;
      this.confirm(room);
      this.publish();
    }else{
      const id=this.active;
      const close=frame([2,Number(id)]);
      this.send(close);
      this.after(()=>this.send(close),500);
      this.remove(id);
    }
    this.notify();
  }
  private clearPending(error:string){
    const p=this.pending;
    if(!p)return;
    clearTimeout(p.timer);
    this.pending=null;
    if(this.optimistic){this.optimistic=null;this.notify()}
    p.resolve(error);
  }
  private receive(sender:string,raw:OfficeClubFrame){
    const packet=parseOfficeClubFrame(raw);
    if(!packet||!this.present.has(sender)||sender===this.me.id)return;
    const q=packet.q, [kind,number,nonce]=q, id=String(number);
    const room=this.rooms.get(id);
    if(kind===0){
      if(this.rooms.get(this.active)?.host===this.me.id)this.publish();
      return;
    }
    if(kind===1){
      if(this.closedIds.has(sender+':'+id))return;
      // 방장이 보내 준 같은 판도 재접속 확인으로 인정한다. 더 오래된 판이나 다른 사람의 광고는 무시한다.
      if(this.rejoining===id&&room?.host===sender&&room.revision===q[2]&&room.title===packet.title&&room.table===packet.table&&
        q[12]===0&&JSON.stringify(roomFrames(room)[0].q)===JSON.stringify(q)){
        this.stopCheck();this.rejoining='';return;
      }
      const next=this.decoder.read(sender,packet,this.users,room);
      if(!next)return;
      const involved=isMember(next,this.me.id);
      // 초대받지 않은 방장이 다른 사용자를 임의로 자기 게임 화면으로 끌고 가지 못한다.
      if(involved && this.active!==id&&this.pending?.id!==id)return;
      for(const old of this.rooms.values())if(old.host===sender&&old.id!==id)this.retire(old);
      if(this.rejoining===id){this.stopCheck();this.rejoining=''}
      this.confirm(next);
      if(involved)this.active=id;
      else if(this.active===id)this.active='';
      if(this.pending?.id===id&&this.pending.done(next))this.clearPending('');
      this.notify();
      return;
    }
    if(kind===2){
      // 닫기 신호가 첫 방 광고보다 먼저 도착할 수도 있다. 다른 방장의 동명 번호는 그대로 둔다.
      if(room?.host===sender)this.retire(room);
      else this.rememberClosed(sender,id);
      return;
    }
    if(!room)return;
    if(kind===8||kind===9) {
      if(this.active===id&&this.onFreeze){
        const data=readFreeze(room,this.me.id,sender,q);
        if(data)this.onFreeze(data);
      }
      return;
    }
    if(kind===7 && sender===room.host && this.pending && this.pending.nonce===nonce && this.pending.id===id){
      if(this.pending.leaving){this.retire(room);return}
      this.clearPending('방 상태가 바뀌었어요. 다시 선택해 주세요.');
      return;
    }
    if(room.host!==this.me.id||!nonce||kind<3||kind>6)return;
    if(this.lastSeen.get(sender)===nonce||
      (kind===3&&room.players.some(p=>p.id===sender))||
      (kind===4&&room.spectators.some(p=>p.id===sender))||
      (kind===5&&!isMember(room,sender))){this.publish();return}
    const user=this.users.find(p=>p.id===sender);
    if(!user)return;
    try {
      const cmd:RoomCommand=kind===3?{type:'join'}:kind===4?{type:'spectate'}:kind===5?{type:'leave'}:
        {type:'play',started:q[3],ply:q[4],action:decodeMove(room.game,q[5])};
      if(kind===6&&(q.length!==6||q[5]<0||q[5]>=(isCardGame(room.game)?4096:5*4096)))throw new Error();
      const next=changeRoom(room,cmd,{...user,bot:false});
      if(next===room)throw new Error();
      this.lastSeen.set(sender,nonce);
      this.commit(next);
    }catch{
      this.send(frame([7,number,nonce]));
      this.publish();
    }
  }

  async update(id:string,cmd:RoomCommand):Promise<string> {
    if(this.pending)return '이전 요청을 확인하고 있어요.';
    try {
      if(cmd.type==='create') {
        if(this.active)return '이미 방에 참가했어요.';
        this.commit(newRoom(cmd,this.me));
        return '';
      }
      const r=this.read().find(item=>item.id===id);
      if(!r)return '방이 닫혔어요.';
      if(r.host===this.me.id){
        const changed=changeRoom(r,cmd,this.me);
        if(changed!==r)this.commit(changed);
        return '';
      }
      if(cmd.type==='leave'&&r.players[0].offline){this.retire(r);return ''}
      if(!this.up||r.players[0].offline)return '방장과 다시 연결되기를 기다려 주세요.';
      if(this.active&&this.active!==id)return '이미 다른 방에 있어요.';
      if(!['join','spectate','leave','play'].includes(cmd.type))return '방장만 할 수 있어요.';
      const changed=changeRoom(r,cmd,this.me);
      if(changed===r)return '';
      const nonce=randomId();
      const request=frame(cmd.type==='play'
        ?[6,Number(id),nonce,cmd.started,cmd.ply,isCardGame(r.game)?cmd.action!.to:encodeMove(cmd.action!)]
        :[cmd.type==='join'?3:cmd.type==='spectate'?4:5,Number(id),nonce]);
      const done=(room:ClubRoom)=>cmd.type==='play' ? room.started!==cmd.started||(room.cards??room.state)?.ply!==cmd.ply
        : isMember(room,this.me.id)===(cmd.type!=='leave');
      return new Promise(resolve=>{
        let tries=0;
        const retry=()=>{
          if(tries++>=3){
            // 나가기는 방장이 대답할 수 없는 상황에도 완료한다. 뒤늦은 광고로 재입장시키지 않는다.
            if(cmd.type==='leave')this.retire(r);
            else this.clearPending('방장에게 응답이 없어요. 연결을 확인해 주세요.');
            return;
          }
          this.pending={id,nonce,leaving:cmd.type==='leave',resolve,done,timer:setTimeout(retry,1250+tries*240)};
          // 참가자의 합법적인 착수는 즉시 보이되, 방장이 확인하지 않은 수를 정본으로 쓰지 않는다.
          if(tries===1&&cmd.type==='play'){this.optimistic=changed;this.notify()}
          this.send(request);
        };
        retry();
      });
    }catch(e){return e instanceof Error ? e.message:'다시 시도해 주세요.'}
  }
}
