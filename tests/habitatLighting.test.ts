import test from 'node:test';
import assert from 'node:assert/strict';
import { tankLight, readAdjustments, clockLabel, periods } from '../src/features/habitat/aquarium/illumination.ts';
import { terraceLight, readWeather } from '../src/features/office/render/terraceWeather.ts';

const winter=Date.UTC(2026,11,18,3), summer=Date.UTC(2026,5,18,3);
const clock={minutes:777,weather:'sun'} as const;

test('수조 자동 시각과 노을 색은 테라스 설정을 따르고 수동 미리보기는 사무실 상태를 보존한다',()=>{
  const initial=readWeather();
  const looks=readAdjustments();
  for (const at of [winter,summer]) {
    const day=terraceLight(720,'sun',at);
    assert.equal(tankLight(clock,'auto',looks,at).minutes,777);
    assert.equal(tankLight(clock,'dawn',looks,at).minutes,day.rise);
    assert.equal(tankLight(clock,day.rise,looks,at).solarPhase,-1);
    assert.equal(tankLight(clock,day.set,looks,at).solarPhase,1);
    assert.ok(tankLight(clock,day.set+10,looks,at).solarPhase>1);
    const sunset=tankLight(clock,'sunset',looks,at);
    assert.equal(sunset.minutes,day.set-12);
    const tone=terraceLight(sunset.minutes,'sun',at);
    const hex='#'+sunset.skyLow.map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('');
    assert.equal(hex,tone.sky[2].toLowerCase());
    for(const key of periods) assert.equal(tankLight(clock,key,looks,at).period,key);
  }
  assert.ok(tankLight(clock,'dawn',looks,winter).minutes>tankLight(clock,'dawn',looks,summer).minutes);
  assert.equal(readWeather(),initial);
});

test('수조 조명은 날씨와 계절별 해의 방향을 반영한다',()=>{
  const looks=readAdjustments();
  const sun=tankLight(clock,'day',looks,winter);
  for(const weather of ['rain','snow','cloud'] as const){
    const light=tankLight({...clock,weather},'day',looks,winter);
    assert.ok(light.rays<sun.rays && light.sun<sun.sun);
  }
  assert.ok(tankLight(clock,'dawn',looks,winter).direction<0);
  assert.ok(tankLight(clock,'sunset',looks,winter).direction>0);
  assert.equal(tankLight(clock,'night',looks,winter).sun,0);
});

test('밝기·빛줄기·따뜻함은 독립 저장하고 시각에 따라 경계부터 부드럽게 잇는다',()=>{
  const looks=readAdjustments({dawn:{brightness:60,rays:160,warmth:-50},day:{brightness:135,rays:0,warmth:50}});
  const light=(m:number)=>tankLight(clock,m,looks,winter);
  const rise=tankLight(clock,'dawn',looks,winter).minutes;
  assert.equal(light(rise).gain,.6);
  assert.ok(Math.abs(light(rise+46).gain-.975)<.0001);
  assert.equal(light(rise+46).rays,.8);
  assert.equal(light(rise+46).warmth,0);
  assert.equal(light(720).warmth,.5);
  assert.equal(light(1260).warmth,0);
  for(let t=0;t<1440;t++) assert.ok(Math.abs(light(t).gain-light((t+1)%1440).gain)<.02);
});

test('깨진 조명 설정과 자정 경계를 처리한다',()=>{
  const looks=readAdjustments({night:{brightness:-1,rays:999,warmth:NaN},dawn:null,day:'bad'});
  assert.deepEqual(looks.night,{brightness:60,rays:160,warmth:0});
  assert.deepEqual(looks.dawn,readAdjustments().dawn);
  assert.deepEqual(looks.day,readAdjustments().day);
  assert.equal(clockLabel(tankLight(clock,-1,looks,winter).minutes),'00:00');
  assert.equal(clockLabel(tankLight(clock,1440,looks,winter).minutes),'23:59');
  assert.equal(clockLabel(tankLight(clock,NaN,looks,winter).minutes),'12:57');
});
