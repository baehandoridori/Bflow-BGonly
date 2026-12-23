// 2026-12-20 한솔 피드백(v1.172.1): "테라스에서 동적 조명이 제대로 안 먹는 것 같아. 밤에 기본 색 그대로 유지되고,
// 테라스 조명 근처에 있어도 변화가 없어. 낮에는 캐릭터의 설정한 색이 너무 밝아지는 듯."
//  - 데크 위에 선 것(사람 · 화분 · 가구)은 밤의 어둠을 받지 않았다 → 데크처럼 푸르게 어둡고, 벽등 밑에서는 고른 색이 따뜻하게 살아난다.
//  - 낮에는 바닥처럼 볕에 1.4배를 곱해 고른 색이 바랬다(피부 #f1c9a5 → #fff1d7) → 볕에서는 고른 색 그대로, 그늘만 조금 어둡게.
//  - 골목의 행인도 가로등 밑을 지날 때 그 빛을 받는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERRACE_FIGURE, glNum, glVec } from '../src/features/office/render/terraceLight.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const terrace = read('src/features/office/render/OfficeTerrace.ts');
// 사람 · 가구가 받는 빛의 숫자는 terraceLight.ts 한 곳에 있고(고양이도 같은 것을 쓴다) 셰이더의 글에는 끼워 넣는다: 끼운 뒤의 글로 본다.
const FIGURE = TERRACE_FIGURE, LAMP = FIGURE.lamp;
const NUMBERS: Record<string, unknown> = { FIGURE, LAMP };
const pick = (path: string) => path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], NUMBERS);
const blit = terrace.slice(terrace.indexOf('export const terraceBlit'), terrace.indexOf('function paintMap'))
  .replace(/\$\{glVec\(([\w.]+)\)\}/g, (_, path: string) => glVec(pick(path) as number[])).replace(/\$\{glNum\(([\w.]+)\)\}/g, (_, path: string) => glNum(pick(path) as number));

test('데크 위에 선 것은 바닥 · 벽 · 난간과 따로 빛을 받는다', () => {
  assert.match(blit, /bool figure=above&&!deck&&!wall&&!rail&&p\.y>0\.;/, '사람 · 화분 · 가구를 가르는 줄');
  assert.match(blit, /vec3 albedo=src\.rgb;/, '빛은 고른 색에 곱해 받는다');
});

test('밤: 사람 · 가구도 어두워지고, 벽등 밑에서는 고른 색이 따뜻하게 살아난다', () => {
  const night = blit.slice(blit.indexOf('}else if(figure){'));
  assert.match(night, /^\}else if\(figure\)\{\s*(\/\/[^\n]*\s*)*rgb\*=mix\(vec3\(1\.\),vec3\([.\d,]+\),n\);/, '밤의 어둠을 곱한다(그 전에는 이 갈래가 없었다)');
  // 등 빛은 곱한 어둠 위에 고른 색만큼 더한다 — 어둠에 곱하기만 하면 밤에 등 밑에서도 거의 달라지지 않는다.
  assert.match(blit, /if\(figure\)\{\s*float f=0\.;\s*for\(int k=-1;k<=1;k\+\+\)/, '가까운 등 셋을 더한다');
  assert.match(blit, /rgb\+=albedo\*tlBand\(vec3\([.\d,]+\)\*min\(f,1\.\)\*[.\d]+\*power,bay,5\.\);/, '고른 색에 등 빛을 더하고 다섯 단으로 끊는다');
});

test('낮: 사람 · 가구는 볕에서 고른 색 그대로, 바닥 · 벽 · 난간은 예전처럼 볕을 곱한다', () => {
  const sun = blit.slice(blit.indexOf('if(tlSun.w>0.){'), blit.indexOf('rgb+=vec3(.7,.75,1.)*tlMisc.x*.25;'));
  const figure = sun.slice(sun.indexOf('if(figure){'), sun.indexOf('}else{'));
  assert.ok(figure.length > 0, '사람 · 가구의 갈래가 있다');
  assert.doesNotMatch(figure, /tlDirect\(/, '바닥용 볕(1.4배)을 쓰지 않는다');
  assert.match(figure, /rgb\*=mix\(vec3\(1\.\),mix\(vec3\(\.8,\.84,\.97\),vec3\(\.93\)\+\.09\*tlSunColor,lit\),tlSun\.w\);/);
  // 볕에 선 기본 캐릭터의 옷(#6c5ce7)은 원래 색에서 3% 안으로 — 해 빛깔(정오 #fff6ce)과 세기 1 로 계산해 본다.
  const sunColor = [1, 0xf6 / 255, 0xce / 255];
  for (const c of [0, 1, 2]) {
    const gain = 0.93 + 0.09 * sunColor[c];
    assert.ok(gain >= 0.97 && gain <= 1.03, `볕의 곱 ${gain.toFixed(3)}`);
  }
  assert.match(sun.slice(sun.indexOf('}else{')), /rgb=tlDirect\(rgb,p,nrm,k,bay\);/, '바닥 · 벽 · 난간은 그대로');
});

test('골목의 행인도 밤에 가로등 밑에서 밝아진다', () => {
  assert.match(terrace, /this\.pedestrians\.setLamps\(this\.spots\.filter\(s=>s\.kind==='lamp'\)\.map\(s=>s\.p\)\);/, '가로등 자리를 넘긴다');
  assert.match(terrace, /this\.pedestrians\.update\(this\.camera,tone,seconds,input,reduce,rearCut\)/);
  const street = read('src/features/office/render/TerraceStreet.ts');
  assert.match(street, /setLamps\(lamps: readonly Vector3\[\]\) \{ this\.lamps = lamps; \}/);
  assert.match(street, /p\.update\(dt,now,camera,tone,this\.frames\[p\.palette\],this\.projected,still,this\.lamps,rearCut\);/);
  assert.match(street, /const opacity = this\.side < 0 \? 1 - rearCut : 1;/, '뒷길이 사라질 때 뒷길의 행인만 함께 사라진다');
  assert.match(street, /mat\.opacity = opacity \* Math\.min\(/);
  assert.match(street, /mat\.color\.setRGB\(1 - n \+ warm,/, '빛은 행인의 색에 더해진다');
});
