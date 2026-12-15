// 사무실 v1.163.0 조각 ②: 모니터 낙서의 또렷한 판(256 × 144) — 적는 법(shared/officeArt.ts)과 앱 안의 셈(domain/officeDoodle.ts),
// 그리고 옛 앱(v1.162.0)의 읽기 코드가 새 앱이 보낸 글을 읽는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS, OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_H, OFFICE_DOODLE_W,
  isOfficeDoodleFine, officeDoodleFinePack, officeDoodleFineUnpack, officeDoodleLarge, officeDoodlePack, officeDoodleSmall,
} from '../src/shared/officeArt.ts';
import { officeDoodleUnpack as officeDoodleUnpackV1162 } from './fixtures/office/released/officeArt.v1162.ts';
import { OFFICE_DOODLE_PAPER, officeDoodleBlank, officeDoodleFromSent, officeDoodleSend } from '../src/features/office/domain/officeDoodle.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';

const put = (px: OfficePixels, x: number, y: number, rgb: readonly number[]) => px.data.set([...rgb, 255], (y * px.w + x) * 4);
const at = (px: OfficePixels, x: number, y: number) => [...px.data.slice((y * px.w + x) * 4, (y * px.w + x) * 4 + 4)];
const RED = [220, 40, 40], BLUE = [40, 60, 220], GREEN = [40, 160, 80];

test('크기: 또렷한 판은 옛 판의 두 배이고, 적은 글은 50,172자(색 255가지 765바이트 + 점 36,864바이트)', () => {
  assert.deepEqual([OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_FINE_H], [OFFICE_DOODLE_W * 2, OFFICE_DOODLE_H * 2]);
  assert.equal(OFFICE_DOODLE_FINE_CHARS, Math.ceil((765 + 256 * 144) / 3) * 4);
  assert.equal(OFFICE_DOODLE_PAPER, '#ffffff', '흰 화면');
  assert.deepEqual([officeDoodleBlank().w, officeDoodleBlank().h], [256, 144]);
});

test('또렷한 판을 적고 읽는다: 그대로 돌아오고, 모양이 어긋난 글은 읽지 않는다', () => {
  const px = officeDoodleBlank();
  put(px, 0, 0, RED); put(px, 255, 143, BLUE); put(px, 128, 70, GREEN);
  const text = officeDoodleFinePack(px)!;
  assert.equal(text.length, OFFICE_DOODLE_FINE_CHARS);
  assert.equal(isOfficeDoodleFine(text), true);
  const back = officeDoodleFineUnpack(text)!;
  assert.deepEqual([back.w, back.h, at(back, 0, 0), at(back, 255, 143), at(back, 128, 70), at(back, 1, 1)], [256, 144, [...RED, 255], [...BLUE, 255], [...GREEN, 255], [0, 0, 0, 0]]);
  for (const bad of [null, undefined, 7, '', text.slice(1), `${text.slice(1)}=`, text.replace(/A/, '*')]) {
    assert.equal(officeDoodleFineUnpack(bad), null, String(bad).slice(0, 8));
    assert.equal(isOfficeDoodleFine(bad), false);
  }
  assert.equal(officeDoodleFinePack(createOfficePixels(128, 72)), null, '크기가 다르면 적지 않는다');
});

test('줄이기(256 → 128): 2 × 2 가운데 둘 이상이 칠해졌으면 칠한 점, 색은 가장 많은 것(같으면 먼저 본 것) · 색 가짓수는 늘지 않는다', () => {
  const px = officeDoodleBlank();
  put(px, 0, 0, RED);                                                         // 하나뿐 → 빈 점
  put(px, 2, 0, RED); put(px, 3, 1, BLUE);                                    // 둘(한 가지씩) → 먼저 본 RED
  put(px, 4, 0, BLUE); put(px, 5, 0, RED); put(px, 4, 1, RED);                // 셋 → 많은 RED
  for (const [x, y] of [[6, 0], [7, 0], [6, 1], [7, 1]]) put(px, x, y, GREEN); // 넷 → GREEN
  const small = officeDoodleSmall(px);
  assert.deepEqual([small.w, small.h], [128, 72]);
  assert.deepEqual([0, 1, 2, 3].map((x) => at(small, x, 0)), [[0, 0, 0, 0], [...RED, 255], [...RED, 255], [...GREEN, 255]]);
  // 255가지 색으로 그린 것은 줄여도 255가지 안이다(옛 판으로 적을 수 있다)
  const many = officeDoodleBlank();
  for (let n = 0; n < 255; n++) for (const [dx, dy] of [[0, 0], [1, 0]]) put(many, (n % 128) * 2 + dx, Math.floor(n / 128) * 2 + dy, [n, 255 - n, 7]);
  assert.equal(officeDoodlePack(officeDoodleSmall(many))?.length, OFFICE_DOODLE_CHARS);
});

test('키우기(128 → 256): 점 하나가 2 × 2 가 된다', () => {
  const old = createOfficePixels(128, 72);
  put(old, 1, 2, RED); put(old, 127, 71, BLUE);
  const big = officeDoodleLarge(old);
  assert.deepEqual([big.w, big.h], [256, 144]);
  assert.deepEqual([[2, 4], [3, 4], [2, 5], [3, 5]].map(([x, y]) => at(big, x, y)), [0, 1, 2, 3].map(() => [...RED, 255]));
  assert.deepEqual([at(big, 255, 143), at(big, 254, 142), at(big, 4, 4)], [[...BLUE, 255], [...BLUE, 255], [0, 0, 0, 0]]);
});

test('보내기와 받기: 걸 때는 옛 앱이 읽을 data(줄인 것)와 fine 을 함께, 받을 때는 fine 이 맞으면 그것 · 아니면 data 를 키운 것', () => {
  const px = officeDoodleBlank();
  put(px, 10, 10, RED);                                                       // 1점짜리는 옛 판에서 사라진다(또렷한 판에만 있다)
  for (const [x, y] of [[40, 40], [41, 40], [40, 41], [41, 41]]) put(px, x, y, BLUE);
  const sent = officeDoodleSend(px)!;
  assert.deepEqual([sent.data.length, sent.fine.length], [OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS]);
  const sharp = officeDoodleFromSent(sent.data, sent.fine)!;
  assert.deepEqual([at(sharp, 10, 10), at(sharp, 41, 41)], [[...RED, 255], [...BLUE, 255]], '새 앱은 또렷한 판 그대로');
  // 옛 앱(v1.162.0)의 읽기 코드는 data 만 읽는다: 128 × 72, 굵은 것은 남고 1점짜리는 없다
  const old = officeDoodleUnpackV1162(sent.data)!;
  assert.deepEqual([old.w, old.h, [...old.data.slice((20 * 128 + 20) * 4, (20 * 128 + 20) * 4 + 4)], [...old.data.slice((5 * 128 + 5) * 4, (5 * 128 + 5) * 4 + 4)]], [128, 72, [...BLUE, 255], [0, 0, 0, 0]]);
  // 옛 앱이 건 것(fine 없음) · 어긋난 fine: data 를 두 배로 키워 보인다
  for (const fine of [undefined, null, 'AAAA']) {
    const shown = officeDoodleFromSent(sent.data, fine)!;
    assert.deepEqual([shown.w, shown.h, at(shown, 40, 40), at(shown, 10, 10)], [256, 144, [...BLUE, 255], [0, 0, 0, 0]], String(fine));
  }
  assert.deepEqual([officeDoodleFromSent(null, sent.fine), officeDoodleFromSent('AAAA', null)], [null, null], '지운 것 · 풀 수 없는 것');
  assert.equal(officeDoodleSend(createOfficePixels(128, 72)), null, '크기가 다르면 보내지 않는다');
});
