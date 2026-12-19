import type { OfficeLiveEvent } from '../../../shared/officeLive.ts';
import { OFFICE_EXTRA_SKIES, officeSkyBase } from '../../../shared/officeDeed.ts';
import type { OfficeExtraSky, OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import { districtLight } from './terraceSky.js';
import type { TerraceTone } from './terraceSky.js';

/** 동료에게 보내는 번호(m)는 앞 다섯(옛 앱이 아는 것)뿐이다. 새 날씨는 바탕 날씨의 번호에 이름(w)을 얹어 보낸다(officeDeed.ts). */
const modes = ['auto','sun','cloud','rain','snow'] as const;
type Mode = typeof modes[number] | OfficeExtraSky;
type Sky = Exclude<Mode,'auto'>;
type WeatherBridge = {
  onOfficeLive?:(callback:(event:OfficeLiveEvent)=>void)=>()=>void;
  officeLiveDeed?:(deed:OfficeLiveDeed)=>void;
};
export type TerraceSelection = { enabled:boolean; blind:0|1|2; live:boolean; minutes:number; mode:Mode; weather:Sky };
const KST = 9 * 3_600_000;
const HALF_HOUR = 30 * 60_000;
// 서울의 시계는 9시간을 더한 UTC 값으로 읽는다(한국은 서머타임이 없다). 매 장 부르는 곳이 있어 Intl 로 바꾸지 않는다.
const seoul = (at:number) => new Date(at + KST);
function minuteAt(at:number) {
  const d = seoul(at);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
/**
 * 서울의 이번 달(0~11). 테라스 하늘 · 창가 햇빛 · 날씨 창의 '새벽' · '노을' 시각이 모두 이것 하나를 쓴다 —
 * 따로 세면 한쪽만 바뀌었을 때 '노을'을 눌러도 하늘은 노을이 아니게 된다.
 */
/** 서울의 요일(0 = 일요일). 일요일에 쉬는 가게의 불빛에 쓴다. */
export function terraceWeekdayAt(at = Date.now()):number {
  return seoul(at).getUTCDay();
}
export function terraceMonthAt(at = Date.now()):number {
  return seoul(at).getUTCMonth();
}
/** 고른 시각 · 날씨의 테라스 빛(해 뜨고 지는 시각 · 밤 · 노을). 달은 terraceMonthAt 이 정한다. */
export function terraceLight(minutes:number, weather:string, at = Date.now()):TerraceTone {
  return districtLight(minutes, weather, terraceMonthAt(at));
}
/**
 * 자동으로 되돌려도 서울 시간으로 같은 30분 구간이면 어느 기기에서나 같은 날씨다. 새 날씨(꽃비 · 낙엽 · 안개 · 뇌우)는 철 · 때에 맞는
 * 바탕 날씨의 몫 안에서만 나오므로, 새 날씨를 모르는 옛 앱도 그 구간을 같은 바탕 날씨(맑음 · 흐림 · 비)로 본다.
 */
export function terraceSkyAt(at:number):Sky {
  const local = at + KST;
  const index = Math.floor(local / HALF_HOUR);
  let hash = Math.imul(index,0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16),0x45d9f3b);
  const u = ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
  const month = terraceMonthAt(at), minute = minuteAt(at), winter = [11,0,1].includes(month);
  if (u < .53) return month === 3 && u < .3 ? 'petal' : (month === 9 || month === 10) && u < .24 ? 'leaf' : 'sun';
  if (u < .75) return minute >= 300 && minute < 600 && u < .66 ? 'fog' : 'cloud';
  if (u < .96) return winter ? 'snow' : month >= 5 && month <= 8 && u >= .89 ? 'storm' : 'rain';
  return winter ? 'rain' : 'snow';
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
  if(input.minutes!==undefined&&(!Number.isInteger(input.minutes)||input.minutes<0||input.minutes>=1440))return;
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

/** 공유하는 값은 날씨와 고정 시각뿐이다. 실제 시계와 블라인드, 조명 표시 설정은 건드리지 않는다. */
export function shareTerraceWeather(canEdit:boolean,api?:WeatherBridge) {
  if(!api?.onOfficeLive)return;
  const fixed=()=>state.live?undefined:state.minutes;
  let mode=state.mode, minutes=fixed(), author='', present=new Set<string>();
  let pending:ReturnType<typeof setTimeout>|undefined;
  function cancel(){if(pending!==undefined)clearTimeout(pending);pending=undefined}
  function send(){
    cancel();
    if(!canEdit)return;
    const extra=(OFFICE_EXTRA_SKIES as readonly string[]).includes(mode)?mode as OfficeExtraSky:undefined;
    const m=modes.indexOf(extra?officeSkyBase(extra):mode as typeof modes[number]) as 0|1|2|3|4;
    api?.officeLiveDeed?.({v:1,k:'z',m,...(extra?{w:extra}:{}),...(minutes===undefined?{}:{t:minutes})});
  }
  function receive(next:Mode='auto',time?:number){
    if(next===state.mode&&fixed()===time)return;
    mode=next;minutes=time;
    changeWeather(time===undefined?{mode,live:true}:{mode,live:false,minutes:time});
  }
  const unwatch=api.onOfficeLive(event=>{
    if(event.t==='weather'){
      author=event.u;
      receive(event.sky??modes[event.mode],event.minutes);
    }else if(event.t==='status'&&!event.on){
      present.clear();cancel();
      if(!canEdit)receive();
    }else if(event.t==='here'){
      const arrived=event.people.some(person=>!present.has(person.s));
      present=new Set(event.people.map(person=>person.s));
      if(canEdit&&arrived&&(mode!=='auto'||minutes!==undefined)){
        cancel();pending=setTimeout(send,420);
      }
      if(!canEdit&&author&&!event.people.some(person=>person.u===author)){author='';receive()}
    }
  });
  const off=subscribeWeather(()=>{
    if(mode===state.mode&&minutes===fixed())return;
    const skyChanged=mode!==state.mode;
    mode=state.mode;minutes=fixed();
    if(!canEdit)return;
    // 드래그는 내 화면에서 바로 반영하고, 동료에게는 마지막 시각만 보낸다.
    cancel();
    if(skyChanged||state.live)send();
    else pending=setTimeout(send,220);
  });
  return ()=>{cancel();unwatch();off();if(!canEdit)receive()};
}
