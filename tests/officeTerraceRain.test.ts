import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { TERRACE_LIGHT_GLSL as light } from '../src/features/office/render/terraceLight.ts';

const terrace = readFileSync('src/features/office/render/OfficeTerrace.ts', 'utf8');

test('비 오는 길에서 반사광 길이는 가로등의 조명 반경과 무관하며 가파른 시점에서도 1.4칸 이내다', () => {
  const glint = light.slice(light.indexOf('float tlGlint('), light.indexOf('float tlShopGlint('));
  assert.match(glint, /miss=lightDelta\.xz-slope\*lightDelta\.y/);
  assert.doesNotMatch(glint, /tlLightPos|lp\.w/);
  // 세로 반경의 상한은 최대 가로 반경 × 최대 세로 배율이다.
  const width = glint.match(/width=([.\d]+)\+([.\d]+)\*min\(lightDelta\.y,([.\d]+)\)/);
  const stretch = glint.match(/stretch=min\([^,]+,([.\d]+)\)/);
  assert.ok(width && stretch);
  const radius = Number(width[1]) + Number(width[2]) * Number(width[3]);
  assert.ok(radius > .1 && radius * Number(stretch[1]) <= 1.4);
  assert.match(glint, /max\(0\.,1\.-\(side2\+along\*along\/\(stretch\*stretch\)\)\/\(width\*width\)\)/);
  assert.match(terrace, /return tlGlint\(vec3\(lightX,/, '데크 벽등도 같은 한계를 쓴다');
});

test('노면과 옥상에만 반사를 붙이고, 가게의 색띠와 가로등을 구분한 뒤 조명과 합쳐 단을 끊는다', () => {
  assert.equal(terrace.match(/TL_RAIN_RECEIVER:1/g)?.length, 2);
  assert.match(terrace, /roofMat\.defines=\{[^}]*TL_RAIN_RECEIVER/);
  assert.match(terrace, /roadMat=new ShaderMaterial\(\{\s*defines:\{TL_RAIN_RECEIVER/);
  assert.match(light, /wet>0\.&&d\.y>\.12&&d\.y<lp\.w/);
  assert.match(light, /lc\.w<-\.5\?tlShopGlint\(d,slope\):tlGlint\(d,slope\)/);
  assert.match(light, /float share=tlShare\([^;]*L\.r[^;]*Rw\.r/);
  assert.match(terrace, /if\(!t\.wet&&l>/, '빗길에 가로등과 무관한 고정 원을 겹쳐 칠하지 않는다');
});

test('데크 물웅덩이는 화면 안의 실제 물체를 비추고 빗방울이 닿은 자리만 움직인다', () => {
  assert.match(terrace, /if\(c\.w<=0\./);
  assert.match(terrace, /if\(uv\.x<=0\.\|\|uv\.x>=1\.\)return 0\.;/);
  assert.match(terrace, /hit\.y>\.035&&length\(hit-q\)<\.26\)\{col=texture2D\(map,uv\)\.rgb/);
  assert.match(terrace, /float wob=pudQ\*step\(\.1,wave\)/);
  assert.match(terrace, /mirrorAt\(p,eye,vec2\(wob,0\.\),refl\)/);
});
