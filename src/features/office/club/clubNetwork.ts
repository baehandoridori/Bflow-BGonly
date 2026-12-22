import type { OfficeClubFrame, OfficeLiveEvent, OfficeLiveMeter } from '../../../shared/officeLive.ts';
import { parseOfficeClubFrame } from '../../../shared/officeLive.ts';
import {isCardGame} from '../cards/cardRules.ts';
import {gangAction} from '../cards/gang.ts';
import { changeRoom, decodeMove, encodeMove, isMember, newRoom, randomId } from './clubRules.ts';
import type { ClubRoom, Member, Profile, RoomCommand } from './clubRules.ts';
import { frame, memberKey, roomFrames, RoomDecoder } from './clubWire.ts';
import { readFreeze } from './freezeWire.ts';
import { matchRecord, type MatchRecord } from './matchRecords.ts';

const GRACE = 125_000;
const REJOIN_MS = 5_500;
/** 끝난 방의 광고가 나를 명단에 담고 있을 때 나가기를 다시 보내기까지(광고 한 차례 — 조각들과 다시 보내기 — 에 한 번). */
const PART_MS = 1_000;
/** 한 방에 그 나가기를 보내는 횟수의 끝. 방장이 받으면 한 번으로 끝나고, 무엇이 어긋나 방장이 계속 나를 담아 알려도 서로 주고받기를 끝없이 잇지 않는다. */
const PART_TRIES = 3;
/** 참가(3)에 싣는 '이 앱이 아는 것'(OfficeClubFrame 의 can). 1 = 술래 고르기(v1.170.0) · 2 = 거지갱스터에서 칩을 바꿀 시간(v1.175.0) ·
 * 4 = 얼음땡의 기믹(v1.177.0). */
export const CLUB_CAN_HUNTER = 1;
export const CLUB_CAN_SETTLE = 2;
export const CLUB_CAN_TRICKS = 4;
type Pace = OfficeLiveMeter['pace'];
type Pending = { id:string; nonce:number; leaving:boolean; resolve:(error:string)=>void; done:(r:ClubRoom)=>boolean; redo:(r:ClubRoom)=>ClubRoom; timer:ReturnType<typeof setTimeout> };
type Bridge = {
  send(frame:OfficeClubFrame):void;
  listen(fn:(event:OfficeLiveEvent)=>void):()=>void;
  /** gamePace 는 게임 소식의 따로 센 하루 몫(v1.170.0). 없으면 status 소식으로만 안다. */
  meter():Promise<{on:boolean;here:string[];gamePace?:Pace}|null>;
  match?(result:MatchRecord):void;
};
/** 참가하던 방이 내가 나가지 않았는데 사라진 까닭. 게임방이 한 번 알린다(takeNotice). */
export const CLUB_GONE = {
  closed:'방장이 방을 닫았어요.',
  lost:'방장과 연결이 끊겨 방이 닫혔어요.',
  rejoin:'방에 다시 들어가지 못했어요. 그사이 방이 끝난 것 같아요.',
  // 게임 몫을 다 써서 방장에게 '다시 왔어요'를 보내지 못한 때 — 방은 끝나지 않았으니 rejoin 의 말을 쓰지 않는다.
  spent:'오늘 게임에 쓸 수 있는 양을 다 써서 방에 다시 들어가지 못했어요. 내일 다시 함께할 수 있어요.',
} as const;
/** 게임 몫(게임 소식이 하루에 쓸 수 있는 양 — v1.170.0 부터 걷기와 따로 센다)에 걸렸을 때의 안내. 게임방의 글은 모두 여기서 고른다. */
export const CLUB_LIMIT = {
  spent:'오늘 게임에 쓸 수 있는 양을 다 써서 게임 소식을 보낼 수 없어요. 내일 다시 함께할 수 있어요.',
  practice:'오늘 게임에 쓸 수 있는 양을 다 써서 다른 사람과 하는 게임은 내일 다시 할 수 있어요. 연습 상대와는 지금도 할 수 있어요.',
  slow:'오늘 게임에 쓸 수 있는 양이 얼마 남지 않았어요. 다 쓰면 다른 사람과 하는 게임은 내일 다시 할 수 있어요.',
} as const;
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
  /** 실시간 채널이 붙어 있는지 · 게임 몫의 상태. 보낼 수 있는지(up)는 둘을 함께 본다 — 프레즌스가 바뀌어도 게임 몫을 다 쓴 것은 그대로다. */
  private on=false;
  private pace:Pace='normal';
  private statusHeard=false;
  private get up(){return this.on&&this.pace!=='spent'}
  private notice='';
  /** 끝난 방에 보낸 나가기(방장:번호 → 마지막으로 보낸 때 · 보낸 횟수). */
  private parted=new Map<string,{at:number;count:number}>();
  /**
   * 끝났을 때 이 PC 가 들어 있던 방(방장:번호). 끝난 방의 광고에 나가기를 보내는 것은 이 방들뿐이다 — 한 계정이 PC 두 대로 볼 수 있으므로,
   * 이 PC 가 로비에서 보기만 하다 치운 방에 같은 계정의 다른 PC 가 들어가 있어도 그 사람을 빼지 않는다. 게임방 화면을 닫아도 지우지 않는다.
   */
  private wasIn=new Set<string>();
  /** 방장이 마지막으로 광고한 방의 단계 · 명단(수만 늘어난 광고인지 가른다). */
  private sentShape=new Map<string,string>();
  private receivedPresence=false;
  /** 참가할 때 알린 '이 앱이 아는 것'(v1.170.0). 방장 화면에만 쓴다 — 모르는 사람이 낀 방은 옛 규칙으로 한다(legacy). */
  private modern=new Map<string,number>();
  private stats:Retry|null=null;
  onFreeze?: (value:unknown)=>void;
  /** 같은 방 사람의 잠깐의 몸짓(통로의 10 — 판을 바꾸지 않는다). */
  onGesture?: (from:string,what:number,value:number)=>void;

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
        this.statusHeard=true;
        this.on=event.on;
        // 게임은 따로 센 몫을 쓴다(v1.170.0) — 움직임의 몫(event.pace)을 다 써도 게임은 이어지고, 게임 몫을 다 써도 걷기는 보인다.
        this.pace=event.game??'normal';
        // 하루 몫을 다 써도 받는 것과 누가 있는지는 그대로다 — 사람 목록을 비우면 125초 뒤 남의 방을 지우고 내 방의 사람을 내보낸다.
        if(!event.on)this.here([]);
        else if(this.up)this.discover();
        this.notify();
      }else if (event.t==='club')this.receive(event.u,event.frame);
    });
    const subscription=this.off;
    void this.bridge.meter().then(m=>{
      if(!m||this.off!==subscription)return;
      if(!this.statusHeard&&m.gamePace)this.pace=m.gamePace;
      if(this.receivedPresence){this.notify();return}
      this.on=m.on;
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
    this.receivedPresence=false;this.wasHere=false;this.on=false;this.present.clear();
    // 하루 몫은 다시 열 때 계기(meter)에서 새로 읽는다. 안내는 이번에 연 게임방의 것이다.
    this.pace='normal';this.statusHeard=false;this.notice='';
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
      if(this.rejoining===room.id&&this.present.has(room.host))this.retire(room,this.pace==='spent'?CLUB_GONE.spent:CLUB_GONE.rejoin);
    },REJOIN_MS);
  }
  private here(ids:string[]){
    const arrivals=ids.some(id=>!this.present.has(id));
    this.present=new Set(ids);
    const current=this.rooms.get(this.active);
    if(current&&current.host!==this.me.id&&!this.present.has(current.host))this.rejoining=current.id;
    if(ids.length)this.on=true;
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
        if(r.host===id)this.retire(r,CLUB_GONE.lost);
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
  private send(packet:OfficeClubFrame) {
    // 하루 몫을 다 쓴 뒤에도 방 닫기(2) · 나가기(5)는 보낸다 — 남의 화면에 끝난 방이나 떠난 사람이 남지 않게(메인도 이 둘은 넘긴다).
    const parting=packet.q[0]===2||packet.q[0]===5;
    if(this.on&&this.present.size&&(this.pace!=='spent'||parting))this.bridge.send(packet);
  }
  sendFreeze(packet:OfficeClubFrame) {this.send(packet)}
  /** 잠깐의 몸짓을 같은 방에 알린다. 남이 보지 않는 판이거나 하루 몫이 얼마 남지 않았으면 보내지 않는다. */
  sendGesture(what:number,value:number) {
    const room=this.rooms.get(this.active);
    if(room&&this.pace==='normal'&&this.shared(room))this.send(frame([10,Number(room.id),what,value]));
  }
  /** 게임 몫의 상태(v1.170.0 — 걷기와 따로 센 하루 몫). 게임방이 안내를 고르는 데 쓴다. */
  limit():Pace {return this.pace}
  /** 참가하던 방이 남의 사정으로 사라진 까닭(CLUB_GONE). 한 번 읽으면 비운다. */
  takeNotice() {const notice=this.notice;this.notice='';return notice}
  /** 남이 보는 방: 사람 참가자나 관전자가 있다. */
  private shared(r:ClubRoom) {return r.spectators.length>0||r.players.some(p=>!p.bot&&p.id!==this.me.id)}
  /**
   * 내 방의 참가자 가운데 참가 소식에 '술래 고르기를 안다'(can)가 없던 사람 — 옛 앱(v1.169.0 이하)이다. 그런 앱은 방장이 술래라고 여기므로
   * 방장이 아닌 술래를 고르면 판이 어긋난다. 방장의 화면만 안다(남의 방이면 빈 목록).
   */
  legacy(r:ClubRoom,bit=CLUB_CAN_HUNTER):string[] {
    if(r.host!==this.me.id)return [];
    return r.players.filter(p=>!p.bot&&p.id!==this.me.id&&!((this.modern.get(p.id)??0)&bit)).map(p=>p.id);
  }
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
  /** why: 참가하던 방이 내가 나가지 않았는데 사라진 까닭(CLUB_GONE). 내가 나간 것 · 같은 방장의 새 방으로 옛 방을 치우는 것에는 주지 않는다. */
  private retire(room:ClubRoom,why=''){
    this.rememberClosed(room.host,room.id);
    if(isMember(room,this.me.id)){
      this.wasIn.add(room.host+':'+room.id);
      if(this.wasIn.size>64)this.wasIn.delete(this.wasIn.values().next().value!);
    }
    this.decoder.clear(room.host);
    this.remove(room.id,why);
  }
  private remove(id:string,why=''){
    // 그 방에 보낸 요청의 답을 기다리는 중이면 그 답으로 알린다(나가는 중이면 알리지 않는다).
    if(why&&this.active===id&&this.pending?.id!==id)this.notice=why;
    if(this.rejoining===id){this.stopCheck();this.rejoining=''}
    if(this.active===id)this.active='';
    this.rooms.delete(id);
    this.sentShape.delete(id);
    if(this.pending?.id===id)this.clearPending(this.pending.leaving?'':why||'방이 닫혔어요.');
    this.notify();
  }
  /**
   * 끝났다고 알고 있는 방(닫혔거나 방장이 오래 보이지 않아 치운 방)의 광고가 아직 나를 명단에 담고 있다 — 방장이 자리를 오래 비웠다
   * 돌아와 옛 판을 다시 광고한 것이다. 그 방에 나가기를 보낸다: 옛 앱의 방장도 이 나가기로 판을 '참가자가 나가서 게임을 마쳤어요'로
   * 끝내므로 끝난 방이 되살아나지 않고, 그 결과 광고가 남의 화면 머리 위 표시도 지운다. 통로의 모양은 그대로다.
   * 끝났을 때 이 PC 가 들어 있던 방에만 보낸다(wasIn). direct: 게임방 화면이 닫혀 있어 내 통로 상태를 모른다(overhear).
   */
  private part(sender:string,number:number,q:readonly number[],direct=false){
    const key=sender+':'+number;
    if(!this.wasIn.has(key))return;
    const players=q[9],watchers=q[10];
    if(q[5]===2||!Number.isInteger(players)||!Number.isInteger(watchers)||players<1||watchers<0||
      q.length<13+players+watchers||q[13]!==memberKey(sender))return;
    if(!q.slice(13,13+players+watchers).includes(memberKey(this.me.id)))return;
    const now=Date.now(),last=this.parted.get(key);
    if(last&&(now-last.at<PART_MS||last.count>=PART_TRIES))return;
    this.parted.delete(key);this.parted.set(key,{at:now,count:(last?.count??0)+1});
    if(this.parted.size>64)this.parted.delete(this.parted.keys().next().value!);
    const leave=frame([5,number,randomId()]);
    if(direct)this.bridge.send(leave);
    else this.send(leave);
  }
  /**
   * 게임방 화면이 닫혀 있는 동안(사무실에는 있다) 사무실이 들은 방 광고 — watchClubPlayers(rooms.ts)가 넘긴다. 끝난 방이 되살아나지
   * 않게 하는 일(part)만 한다: '방이 닫혔어요' 안내를 보거나 방을 나간 뒤 게임방 화면을 닫은 참가자도, 방장이 돌아와 옛 판을 다시
   * 알리면 나가기를 보낸다. 게임방이 열려 있으면 이 통로가 직접 들으므로 아무것도 하지 않는다. 닫혀 있는 동안에는 내 통로 상태(on ·
   * present)를 모르므로 나가기를 메인에 바로 넘긴다 — 방장의 광고를 방금 들었고, 메인이 사람 유무 · 하루 몫(나가기는 다 쓴 뒤에도 나간다)을 본다.
   */
  overhear(sender:string,raw:OfficeClubFrame){
    if(this.off||sender===this.me.id)return;
    const packet=parseOfficeClubFrame(raw);
    if(packet?.q[0]===1)this.part(sender,packet.q[1],packet.q,true);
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
      // 놓친 광고를 메우려 한 번 더 보낸다. 연습 상대하고만 하는 판(다른 사람 · 관전자 없음)에서 수만 늘어난 광고는 다시 보내지 않는다 —
      // 받아 볼 사람이 없어 하루 몫만 쓴다. 단계 · 명단이 바뀐 광고(대기 → 진행 → 결과)는 그대로 한 번 더 보낸다(놓치면 남의 머리 위 표시가 남는다).
      const shape=JSON.stringify([room.phase,room.started,room.players.map(p=>p.id),room.spectators.map(p=>p.id)]);
      const moved=this.sentShape.get(room.id)===shape;
      this.sentShape.set(room.id,shape);
      if(room.players.length+room.spectators.length>1&&(this.shared(room)||!moved)) {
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
      if(this.closedIds.has(sender+':'+id)){this.part(sender,number,q);return}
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
      if(this.pending?.id===id){
        if(this.pending.done(next))this.clearPending('');
        // 아직 답을 못 받은 내 수는 새로 온 판 위에 다시 얹어 보인다(남이 먼저 '이대로 좋아요'를 눌러도 내 것이 꺼져 보이지 않게).
        else if(this.optimistic)this.optimistic=this.pending.redo(next);
      }
      this.notify();
      return;
    }
    if(kind===2){
      // 닫기 신호가 첫 방 광고보다 먼저 도착할 수도 있다. 다른 방장의 동명 번호는 그대로 둔다.
      if(room?.host===sender)this.retire(room,CLUB_GONE.closed);
      else this.rememberClosed(sender,id);
      return;
    }
    if(!room)return;
    if(kind===8||kind===9||kind===11||kind===12) {
      if(this.active===id&&this.onFreeze){
        const data=readFreeze(room,this.me.id,sender,q);
        if(data)this.onFreeze(data);
      }
      return;
    }
    if(kind===10){
      if(this.active===id&&room.players.some(p=>p.id===sender))this.onGesture?.(sender,nonce,q[3]);
      return;
    }
    if(kind===7 && sender===room.host && this.pending && this.pending.nonce===nonce && this.pending.id===id){
      if(this.pending.leaving){this.retire(room);return}
      this.clearPending('방 상태가 바뀌었어요. 다시 선택해 주세요.');
      return;
    }
    if(room.host!==this.me.id||!nonce||kind<3||kind>6)return;
    if(kind===3&&packet.can!==undefined)this.modern.set(sender,packet.can);
    // 하루 몫을 다 써 답(광고)을 보낼 수 없으면 남의 요청을 받지 않는다 — 받으면 내 판만 바뀌어 화면끼리 어긋난다.
    // 나가기는 받는다: 떠난 사람이 내 판에 남지 않게(그쪽은 답이 없어도 스스로 나간다).
    if(this.pace==='spent'&&kind!==5)return;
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
    const spent=this.pace==='spent';
    try {
      if(cmd.type==='create') {
        if(this.active)return '이미 방에 참가했어요.';
        // 하루 몫을 다 쓴 뒤에는 남에게 보일 방을 열 수 없다. 연습 상대하고만 하는 판은 이 PC 안에서 그대로 논다.
        if(spent&&!cmd.quick)return CLUB_LIMIT.spent;
        this.commit(newRoom(cmd,this.me));
        return '';
      }
      const r=this.read().find(item=>item.id===id);
      if(!r)return '방이 닫혔어요.';
      if(r.host===this.me.id){
        // 남이 보는 방에서 하루 몫을 다 쓰면 방장의 판이 남에게 닿지 않는다. 방 닫기와 얼음땡 끝내기만 한다.
        if(spent&&cmd.type!=='leave'&&cmd.type!=='finish'&&this.shared(r))return CLUB_LIMIT.spent;
        // 옛 앱이 낀 방의 얼음땡은 방장이 술래다(옛 앱은 늘 방장을 술래로 여긴다 — 다른 술래를 고르면 판이 어긋난다).
        // 거지갱스터의 칩 바꿀 시간도 모두가 아는 앱일 때만 쓴다(옛 앱은 그 수를 몰라 판을 읽지 못한다).
        const changed=changeRoom(r,cmd.type==='start'?{...cmd,...(cmd.hunter&&this.legacy(r).length?{hunter:'host'}:{}),settle:!this.legacy(r,CLUB_CAN_SETTLE).length,tricks:!this.legacy(r,CLUB_CAN_TRICKS).length}:cmd,this.me);
        if(changed!==r)this.commit(changed);
        return '';
      }
      if(cmd.type==='leave'&&r.players[0].offline){this.retire(r);return ''}
      if(spent&&cmd.type!=='leave')return CLUB_LIMIT.spent;
      if(!this.on||r.players[0].offline)return '방장과 다시 연결되기를 기다려 주세요.';
      if(this.active&&this.active!==id)return '이미 다른 방에 있어요.';
      if(!['join','spectate','leave','play'].includes(cmd.type))return '방장만 할 수 있어요.';
      const changed=changeRoom(r,cmd,this.me);
      if(changed===r)return '';
      const nonce=randomId();
      const request=frame(cmd.type==='play'
        ?[6,Number(id),nonce,cmd.started,cmd.ply,isCardGame(r.game)?cmd.action!.to:encodeMove(cmd.action!)]
        :[cmd.type==='join'?3:cmd.type==='spectate'?4:5,Number(id),nonce]);
      // 참가에는 이 앱이 아는 것을 싣는다(옛 방장은 이 칸을 버리고 읽는다).
      if(cmd.type==='join')request.can=CLUB_CAN_HUNTER|CLUB_CAN_SETTLE|CLUB_CAN_TRICKS;
      // 거지갱스터의 칩과 '이대로 좋아요'는 남의 수로 번호가 늘어도 내 것이 실릴 때까지 끝난 것이 아니다 — 여럿이 거의 같은 때에 누른다(clubRules 의 stillFits).
      // 패 뒤집기 · 다음 금고는 누가 했든 넘어갔으면 끝난 것이다.
      const seat=r.players.findIndex(p=>p.id===this.me.id),to=cmd.type==='play'?cmd.action?.to??0:0;
      const own=r.game==='gang'&&to>0&&(to<=r.players.length||to===gangAction.ready);
      const redo=(room:ClubRoom)=>{try{return changeRoom(room,cmd,this.me)??room}catch{return room}};
      const done=(room:ClubRoom)=>cmd.type==='play' ? room.started!==cmd.started||room.phase!=='play'||
          (own?room.moves.indexOf(seat*4096+to,cmd.ply)>=0:(room.cards??room.state)?.ply!==cmd.ply)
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
          this.pending={id,nonce,leaving:cmd.type==='leave',resolve,done,redo,timer:setTimeout(retry,1250+tries*240)};
          // 참가자의 합법적인 착수는 즉시 보이되, 방장이 확인하지 않은 수를 정본으로 쓰지 않는다.
          if(tries===1&&cmd.type==='play'){this.optimistic=changed;this.notify()}
          this.send(request);
        };
        retry();
      });
    }catch(e){return e instanceof Error ? e.message:'다시 시도해 주세요.'}
  }
}
