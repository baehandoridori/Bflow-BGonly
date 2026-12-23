import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blankFish, cleanFishName, COLS, PAINTS, paintedFrame, ROWS, samples, stroke, validPainting,
  type FishPainting,
} from '../src/features/habitat/aquarium/painting.ts';
import {
  mirrorOfficePixels, officeHexToRgb, type OfficePixels,
} from '../src/features/office/domain/officePixels.ts';

function pixel(frame:OfficePixels,x:number,y:number) {
  const i = (y*frame.w+x)*4;
  return [...frame.data.subarray(i,i+4)];
}
const rgba = (c:string) => [...officeHexToRgb(PAINTS[c]),255];

test('이름을 12글자로 제한할 때 이모지는 온전히 두고 제어 문자는 지운다', () => {
  assert.equal(cleanFishName('한\n글\u0000\u202e로🐠'), '한글로🐠');
  assert.equal(cleanFishName('12345678901🐬!'), '12345678901🐬');
});

test('세 밑그림을 저장한 뒤에도 눈, 꼬리, 지느러미와 크기가 유지되고 반대쪽은 좌우 대칭이다', () => {
  for (const sample of samples) {
    const art = JSON.parse(JSON.stringify(sample.art));
    assert.ok(validPainting(art));
    for (const part of ['E','T','F']) assert.ok(art.parts.includes(part));
    const frames = [0,1,2].map(pose => paintedFrame(art,pose,false));
    for (const [pose,frame] of frames.entries()) {
      assert.equal(frame.w,frames[0].w);
      assert.equal(frame.h,frames[0].h);
      assert.ok(frame.w<=COLS+2 && frame.h<=ROWS+4);
      assert.deepEqual(mirrorOfficePixels(frame),paintedFrame(art,pose,true));
      assert.notDeepEqual(paintedFrame(art,pose,false,true),frame);
      assert.deepEqual(paintedFrame(art,pose,false),frame);
    }
    assert.equal(new Set(frames.map(f=>f.data.join(','))).size,3);
    assert.deepEqual(art,sample.art);
  }
});

test('빠른 붓질은 끊기지 않고, 네모 선택은 색칠한 곳에만 적용된다', () => {
  const a = {x:3,y:2}, b = {x:13,y:2};
  const art = stroke(blankFish,a,b,'pen','D');
  const start = COLS*2+3;
  assert.equal(art.pixels.slice(start,start+11),'D'.repeat(11));
  const tail = stroke(art,{x:6,y:5},{x:0,y:0},'T','A',true);
  assert.equal(tail.parts.slice(start,start+11),'TTTT.......');
  assert.equal(tail.pixels,art.pixels);
  assert.ok(validPainting(tail));
  const recolored = stroke(tail,a,a,'fill','Q');
  assert.equal(recolored.parts,tail.parts);
  assert.equal(recolored.pixels.slice(start,start+11),'Q'.repeat(11));
  const reset = stroke(recolored,a,a,'.','Q');
  assert.equal(reset.parts.slice(start,start+4),'.TTT');
  assert.equal(reset.pixels,recolored.pixels);
  const erased = stroke(reset,a,{x:5,y:2},'erase','Q');
  assert.equal(erased.parts.slice(start,start+4),'...T');
  assert.equal(erased.pixels.slice(start,start+4),'...Q');
  assert.ok(validPainting(erased));
  assert.equal(art.parts,blankFish.parts);
});

test('눈을 감거나 꼬리와 지느러미를 움직여도 몸의 위치와 색은 고정된다', () => {
  const point = (x:number,y:number) => ({x,y});
  let art = stroke(blankFish,point(0,2),point(8,2),'pen','D');
  art = stroke(art,point(0,2),point(2,2),'T','A',true);
  art = stroke(art,point(4,2),point(4,2),'pen','Q');
  art = stroke(art,point(4,2),point(4,2),'F','A');
  art = stroke(art,point(7,2),point(7,2),'pen','A');
  art = stroke(art,point(7,2),point(7,2),'E','A');
  const first = paintedFrame(art,0,false);
  const neutral = paintedFrame(art,1,false);
  const last = paintedFrame(art,2,false,true);
  for (const frame of [first,neutral,last]) assert.deepEqual(pixel(frame,4,2),rgba('D'));
  assert.deepEqual(pixel(first,1,1),rgba('D'));
  assert.deepEqual(pixel(first,5,3),rgba('Q'));
  assert.deepEqual(pixel(neutral,5,2),rgba('Q'));
  assert.deepEqual(pixel(last,5,1),rgba('Q'));
  assert.deepEqual(pixel(last,1,3),rgba('D'));
  assert.deepEqual(pixel(neutral,8,2),rgba('A'));
  assert.deepEqual(pixel(last,8,2),rgba('D'));
});

test('그림 가장자리의 점도 빠짐없이 잘라 내고 외곽선을 붙인다', () => {
  for (const p of [{x:0,y:0},{x:23,y:15}]) {
    const art = stroke(blankFish,p,p,'pen','T');
    const frame = paintedFrame(art,1,false);
    assert.deepEqual([frame.w,frame.h],[3,5]);
    assert.deepEqual(pixel(frame,1,2),rgba('T'));
    assert.deepEqual(pixel(frame,0,2),rgba('A'));
    assert.deepEqual(pixel(frame,1,3),rgba('A'));
  }
});

test('빈 그림과 잘못된 색, 움직임, 길이, 빈칸에 남은 움직임은 수조에 저장하지 않는다', () => {
  const good:FishPainting = samples[0].art;
  for (const bad of [
    null, [], {}, blankFish, {...good,pixels:null}, {...good,parts:[]},
    {...good,pixels:good.pixels.slice(1)}, {...good,parts:good.parts+'T'},
    {...good,pixels:'Z'+good.pixels.slice(1)}, {...good,parts:good.parts.replace('T','P')},
    {...good,parts:'E'+good.parts.slice(1)}, {...good,unexpected:1},
  ]) assert.equal(validPainting(bad),false);
});
