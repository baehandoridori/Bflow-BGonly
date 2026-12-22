import test from 'node:test';
import assert from 'node:assert/strict';
import { mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';
import { terraceLight } from '../src/features/office/render/terraceWeather.ts';
import { fishFrame } from '../src/features/habitat/aquarium/fish.ts';
import { species } from '../src/features/habitat/aquarium/model.ts';
import { finishingPass } from '../src/features/habitat/aquarium/scales.ts';
import { readAdjustments, tankLight } from '../src/features/habitat/aquarium/illumination.ts';

test('28종의 확대 도트가 치어와 성체의 세 가지 헤엄 자세에서 클릭 영역과 좌우 대칭을 보존한다', () => {
  assert.equal(species.length,28);
  for (const k of species.keys()) for (const juvenile of [true,false]) for(const pose of [0,1,2]) {
    const source=fishFrame(k,false,juvenile,pose,false);
    const result=finishingPass(source,k);
    assert.deepEqual([result.w,result.h],[source.w*2,source.h*2]);
    assert.deepEqual(finishingPass(mirrorOfficePixels(source),k,true),mirrorOfficePixels(result));
    let detail=0;
    for(let y=0;y<result.h;y++)for(let x=0;x<result.w;x++){
      const i=(result.w*y+x)*4, j=(source.w*(y>>1)+(x>>1))*4;
      assert.equal(result.data[i+3],source.data[j+3]);
      if(result.data[i]!==source.data[j]) detail++;
    }
    assert.ok(detail>0);
  }
});

test('수조의 그늘과 빛은 8종 날씨와 4개 시각에서 테라스와 같고 블라인드와 전등은 독립이다', () => {
  const at=Date.UTC(2026,11,21,3);
  const preferences=readAdjustments();
  const off={indoor:true, dark:true, fx:false};
  for(const weather of ['sun','cloud','rain','snow','fog','storm','leaf','petal'] as const) {
    for(const period of ['dawn','day','sunset','night'] as const){
      const snapshot={minutes:720,weather};
      const light=tankLight(snapshot,period,preferences,at);
      const partial=tankLight({...snapshot,blind:1},period,preferences,at);
      const closed=tankLight({...snapshot,blind:2},period,preferences,at,off);
      const tone=terraceLight(light.minutes,weather,at);
      assert.equal(light.ceiling,1);
      assert.equal(closed.ceiling,0);
      assert.equal(closed.effects,false);
      assert.equal(closed.minutes,light.minutes);
      assert.ok(light.ambient>partial.ambient && partial.ambient>closed.ambient);
      for(const [index,key] of [[4,'shade'],[5,'haze'],[6,'sunlight']] as const){
        const hex=light[key].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('');
        assert.equal('#'+hex,tone.sky[index].toLowerCase());
      }
    }
  }
});
