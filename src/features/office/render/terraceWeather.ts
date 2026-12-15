import type { OfficeLiveEvent } from '../../../shared/officeLive.ts';
import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';

const modes = ['auto','sun','cloud','rain','snow'] as const;
type Mode = typeof modes[number];
type Sky = Exclude<Mode,'auto'>;
type WeatherBridge = {
  onOfficeLive?:(callback:(event:OfficeLiveEvent)=>void)=>()=>void;
  officeLiveDeed?:(deed:OfficeLiveDeed)=>void;
};
export type TerraceSelection = { enabled:boolean; blind:0|1|2; live:boolean; minutes:number; mode:Mode; weather:Sky };
const KST = 9 * 3_600_000;
const HALF_HOUR = 30 * 60_000;
function minuteAt(at:number) {
  const d = new Date(at + KST);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
/** 자동으로 되돌려도 서울 시간으로 같은 30분 구간이면 어느 기기에서나 같은 날씨다. */
export function terraceSkyAt(at:number):Sky {
  const local = at + KST;
  const index = Math.floor(local / HALF_HOUR);
  let hash = Math.imul(index,0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16),0x45d9f3b);
  const u = ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
  const winter = [11,0,1].includes(new Date(local).getUTCMonth());
  return u < .53 ? 'sun' : u < .75 ? 'cloud' : u < .96 ? winter ? 'snow' : 'rain' : winter ? 'rain' : 'snow';
}
const first = Date.now();
let state:TerraceSelection = {enabled:true,blind:0,live:true,minutes:minuteAt(first),mode:'auto',weather:terraceSkyAt(first)};
const subscribers = new Set<()=>void>();
let timer:ReturnType<typeof setInterval>|undefined;
function emit(next:TerraceSelection) {
  state=next;
  for(const fn of subscribers) fn();
}
function refresh() {
  const at=Date.now(), minutes=state.live?minuteAt(at):state.minutes;
  const weather=state.mode==='auto'?terraceSkyAt(at):state.mode;
  if(minutes!==state.minutes||weather!==state.weather)emit({...state,minutes,weather});
}
export function readWeather() {return state}
export function changeWeather(input:Partial<Omit<TerraceSelection,'weather'>>) {
  const next={...state,...input};
  const at=Date.now();
  if(next.live)next.minutes=minuteAt(at);
  next.weather=next.mode==='auto'?terraceSkyAt(at):next.mode;
  emit(next);
}
export function subscribeWeather(fn:()=>void) {
  subscribers.add(fn);
  if (!timer) {refresh();timer=setInterval(refresh,1000)}
  return ()=>{subscribers.delete(fn);if(!subscribers.size){clearInterval(timer);timer=undefined}};
}

/** 공유하는 것은 선택한 날씨 한 칸뿐이다. 표시 시간, 블라인드와 조명은 각자의 화면에 둔다. */
export function shareTerraceWeather(canEdit:boolean,api?:WeatherBridge) {
  if(!api?.onOfficeLive)return;
  let last=state.mode, author='', present=new Set<string>();
  let greet:ReturnType<typeof setTimeout>|undefined;
  function send(){
    if(canEdit)api?.officeLiveDeed?.({v:1,k:'z',m:modes.indexOf(state.mode) as 0|1|2|3|4});
  }
  function receive(mode:Mode){
    last=mode;
    if(state.mode!==mode)changeWeather({mode});
  }
  function cancel(){if(greet!==undefined)clearTimeout(greet);greet=undefined}
  const unwatch=api.onOfficeLive(event=>{
    if(event.t==='weather'){
      author=event.u;
      receive(modes[event.mode]);
    }else if(event.t==='status'&&!event.on){
      present.clear();cancel();
      if(!canEdit)receive('auto');
    }else if(event.t==='here'){
      const arrived=event.people.some(person=>!present.has(person.s));
      present=new Set(event.people.map(person=>person.s));
      if(canEdit&&arrived&&state.mode!=='auto'){
        // 뒤늦게 입장한 사람의 접속 명단이 도착할 때까지 잠시 모았다가 한 번만 보낸다.
        cancel();greet=setTimeout(send,420);
      }
      if(!canEdit&&author&&!event.people.some(person=>person.u===author))receive('auto');
    }
  });
  const off=subscribeWeather(()=>{
    if(last===state.mode)return;
    last=state.mode;
    if(canEdit){cancel();send()}
  });
  return ()=>{cancel();unwatch();off();if(!canEdit)receive('auto')};
}
