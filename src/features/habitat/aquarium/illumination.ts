import { terraceLight, type TerraceSelection } from '../../office/render/terraceWeather.ts';

import { officeLightOutside } from '../../office/domain/officeLightSky.ts';

export type RoomLights = { dark:boolean; indoor:boolean; fx:boolean };

// Only this adapter knows the terrace's color stops. The aquarium and the office
// use the same Seoul clock and season, but local preview never sets office weather.
export const periods=['dawn','day','sunset','night'] as const;
export type Period = typeof periods[number];
export type Adjustment = { brightness:number; rays:number; warmth:number };
export type Adjustments = Record<Period,Adjustment>;
export type LightingChoice = Period | 'auto' | number;
const baseline = {brightness:100,rays:100,warmth:0};
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));
export function readAdjustments(input?:unknown):Adjustments {
  const next={} as Adjustments;
  for(const key of periods) {
    const row=(input as Partial<Adjustments> | null)?.[key];
    const value=(field:keyof Adjustment,lo:number,hi:number)=>{
      const x=row?.[field];
      return typeof x==='number' && Number.isFinite(x) ? clamp(Math.round(x),lo,hi) : baseline[field];
    };
    next[key]={brightness:value('brightness',60,135),rays:value('rays',0,160),warmth:value('warmth',-50,50)};
  }
  return next;
}

function rgb(color:string) {
  const n=parseInt(color.slice(1),16);
  return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255] as const;
}
export function clockLabel(minutes:number) {
  return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function tankLight(clock:Pick<TerraceSelection,'minutes'|'weather'> & Partial<Pick<TerraceSelection,'blind'>>,
  choice:LightingChoice, looks:Adjustments, at=Date.now(), lights?: RoomLights | null) {
  const {rise,set}=terraceLight(clock.minutes,clock.weather,at);
  const preset={dawn:rise,day:720,sunset:set-12,night:1260,auto:clock.minutes};
  const minutes=typeof choice==='number' && Number.isFinite(choice) ? clamp(Math.round(choice),0,1439)
    : typeof choice==='string' ? preset[choice] : clock.minutes;
  const tone=terraceLight(minutes,clock.weather,at);
  const stops:[number,Period][]=[
    [0,'night'],[rise-55,'night'],[rise,'dawn'],[rise+92,'day'],[set-100,'day'],
    [set-12,'sunset'],[set+80,'night'],[1440,'night'],
  ];
  const i=stops.findIndex(([time])=>time>minutes);
  const [a,first]=stops[i-1], [b,second]=stops[i];
  const x=(minutes-a)/(b-a), weight=x*x*(3-2*x);
  const interpolate=(key:keyof Adjustment)=>(looks[first][key]*(1-weight)+looks[second][key]*weight)/100;
  const period=weight<.5?first:second;
  // Keep the unclamped phase so the sun can pass below the window sill.
  const solarPhase=2*(minutes-rise)/(set-rise)-1;
  const direction=clamp(solarPhase,-1,1);
  const outdoors=officeLightOutside(minutes,clock.weather);
  const blind=clock.blind ?? 0;
  const transmittance=[1,.52,.08][blind];
  const ceiling=lights?.indoor && lights.dark ? 0 : 1;
  return {
    windowLight:transmittance,
    ambient:outdoors.ambient * transmittance,
    ceiling, effects:lights?.fx ?? true,
    shade:rgb(tone.sky[4]), sunlight:rgb(tone.sky[6]), haze:rgb(tone.sky[5]),
    minutes,period,weather:clock.weather,solarPhase,
    skyTop:rgb(tone.sky[0]),skyMid:rgb(tone.sky[1]),skyLow:rgb(tone.sky[2]),
    sun:(1-tone.n)*(1-.25*tone.over), dusk:tone.dusk, cloud:tone.over,
    direction:direction*(1-tone.n), dawn:minutes<720?tone.dusk:0,
    gain:interpolate('brightness'), rays:interpolate('rays')*(1-.6*tone.over),
    warmth:interpolate('warmth'),
  };
}
export type TankLight = ReturnType<typeof tankLight>;

