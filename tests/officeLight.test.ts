/**
 * 사무실 불(v1.172.0) — 불을 끈 실내의 소식 규격(k:'i' · k:'h')과 시각별 빛 계산, 이 PC 의 설정.
 * 그리기(render/light/)는 WebGL 이 있어야 하므로 여기서 보지 않는다(숨은 창의 확인으로 본다).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_DEED, parseOfficeDeed } from '../src/shared/officeDeed.ts';
import {
  OFFICE_LIGHT_LOOK, officeFacingAim, officeGlowOn, officeHandAim, officeHandAimVec, officeLightFxOn, officeLightGlows, officeLightLook, officeLightOutside,
  saveOfficeLightFx,
} from '../src/features/office/domain/officeLightSky.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';

test('사무실 불(i): 켜짐 · 꺼짐만 읽고, 다른 값이면 버린다', () => {
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'i', o: 0 }), { v: 1, k: 'i', o: 0 });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'i', o: 1, junk: 'x' }), { v: 1, k: 'i', o: 1 }, '모르는 칸은 버린다');
  for (const o of [2, -1, '0', null, undefined, true]) assert.equal(parseOfficeDeed({ v: 1, k: 'i', o }), null, String(o));
});

test('손전등(h): 켜짐 · 꺼짐과, 있으면 16방위 하나', () => {
  assert.equal(OFFICE_DEED.aims, 16);
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'h', o: 1, a: 0 }), { v: 1, k: 'h', o: 1, a: 0 });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'h', o: 0, a: 15 }), { v: 1, k: 'h', o: 0, a: 15 });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'h', o: 1 }), { v: 1, k: 'h', o: 1 }, '쪽 없이 켜짐만');
  for (const a of [16, -1, 1.5, '3', null, Number.NaN]) assert.equal(parseOfficeDeed({ v: 1, k: 'h', o: 1, a }), null, String(a));
  assert.equal(parseOfficeDeed({ v: 1, k: 'h', o: 3, a: 1 }), null);
});

test('손전등의 16방위: 0 이 북(-z), 시계 방향으로 22.5도씩 — 보내고 받는 쪽이 같은 계산이다', () => {
  assert.equal(officeHandAim(0, -1), 0);
  assert.equal(officeHandAim(1, 0), 4);
  assert.equal(officeHandAim(0, 1), 8);
  assert.equal(officeHandAim(-1, 0), 12);
  assert.equal(officeHandAim(1, -1), 2);
  assert.equal(officeHandAim(0, 0), null, '제자리면 쪽이 없다');
  for (let i = 0; i < 16; i++) {
    const [x, z] = officeHandAimVec(i);
    assert.equal(officeHandAim(x * 3, z * 3), i, `방위 ${i} 를 되읽는다`);
  }
  assert.deepEqual(['U', 'R', 'D', 'L'].map((d) => officeFacingAim(d as 'U')), [0, 4, 8, 12]);
});

test('시각별 바깥빛: 한낮이 밤보다 밝고, 흐리면 햇빛이 약해지며, 밤에는 모니터가 더 켜져 있다', () => {
  const noon = officeLightOutside(12 * 60, 'sun'), night = officeLightOutside(0, 'sun'), rain = officeLightOutside(12 * 60, 'rain');
  assert.ok(noon.ambient > night.ambient, '주변광');
  assert.ok(noon.sun > night.sun, '햇빛');
  assert.ok(rain.sun < noon.sun && rain.ambient < noon.ambient, '비');
  assert.ok(night.monitors > noon.monitors, '모니터');
  assert.equal(noon.night, 0);
  assert.equal(night.night, 1);
  // 같은 시각이면 늘 같은 값(같이 있는 사람들이 같은 빛을 본다)
  assert.deepEqual(officeLightOutside(17 * 60 + 30, 'cloud'), officeLightOutside(17 * 60 + 30, 'cloud'));
});

test('빛나는 가구: 책상 · 모니터 · 진열장 · 커피 · 프린터만, 켜진 것은 시각으로 정해진다', () => {
  const props = [
    { id: 'a', kind: 'desk', x: 1, z: 1, rot: 0 }, { id: 'b', kind: 'plant', x: 3, z: 1, rot: 0 }, { id: 'c', kind: 'monitor', x: 5, z: 1, rot: 1 },
  ] as unknown as OfficeProp[];
  const glows = officeLightGlows(props);
  assert.equal(glows.length, 2);
  const night = officeLightOutside(0, 'sun'), noon = officeLightOutside(12 * 60, 'sun');
  for (const glow of glows) assert.ok(officeGlowOn(glow, night) || !officeGlowOn(glow, noon), '밤에 꺼진 것이 낮에 켜지지 않는다');
});

test('이 PC 의 설정: 조명 효과는 기본 켬, 끈 것만 적는다 · 도트 명암은 한솔 설정(7 · 0.20)이 기본이고 범위 밖은 자른다', () => {
  const box = new Map<string, string>();
  const storage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
  assert.equal(officeLightFxOn(storage), true);
  saveOfficeLightFx(false, storage);
  assert.equal(officeLightFxOn(storage), false);
  saveOfficeLightFx(true, storage);
  assert.equal(officeLightFxOn(storage), true);
  assert.equal(box.size, 0, '켬은 적지 않는다');
  assert.equal(officeLightFxOn(null), true);

  assert.deepEqual(officeLightLook(storage), { bands: OFFICE_LIGHT_LOOK.bands, dither: OFFICE_LIGHT_LOOK.dither });
  assert.deepEqual([OFFICE_LIGHT_LOOK.bands, OFFICE_LIGHT_LOOK.dither], [7, 0.2]);
  box.set('bflow.officeLab.look.v3', JSON.stringify({ bands: 40, dither: -3 }));
  assert.deepEqual(officeLightLook(storage), { bands: OFFICE_LIGHT_LOOK.bandsMax, dither: 0 });
  box.set('bflow.officeLab.look.v3', '{망가짐');
  assert.deepEqual(officeLightLook(storage), { bands: 7, dither: 0.2 });
});
