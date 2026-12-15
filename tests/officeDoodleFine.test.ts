// 사무실 v1.163.0 조각 ②: 모니터 낙서의 또렷한 판(256 × 144) — 적는 법(shared/officeArt.ts)과 앱 안의 셈(domain/officeDoodle.ts),
// 그리고 옛 앱(v1.162.0)의 읽기 코드가 새 앱이 보낸 글을 읽는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS, OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_H, OFFICE_DOODLE_W,
  isOfficeDoodleFine, officeDoodleFinePack, officeDoodleFineUnpack, officeDoodleLarge, officeDoodlePack, officeDoodleSmall,
} from '../src/shared/officeArt.ts';
import {
  isOfficeDoodle as isOfficeDoodleV1162, officeDoodlePack as officeDoodlePackV1162, officeDoodleUnpack as officeDoodleUnpackV1162,
} from './fixtures/office/released/officeArt.v1162.ts';
import {
  OFFICE_DOODLE_DARK, OFFICE_DOODLE_PAPER, officeDoodleBlank, officeDoodleFromSent, officeDoodleOnPaper, officeDoodlePaper, officeDoodleRead, officeDoodleSend,
} from '../src/features/office/domain/officeDoodle.ts';
import { OFFICE_SCREEN_DARK, officeSpotDraft, officeSpotDrawn } from '../src/features/office/domain/officeSpot.ts';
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
  // 옛 앱(v1.162.0)의 읽기 코드는 data 만 읽는다: 128 × 72, 굵은 것은 남고 1점짜리는 없다(빈 점은 흰색으로 칠해 보낸다 — 아래 시험)
  const old = officeDoodleUnpackV1162(sent.data)!;
  assert.deepEqual([old.w, old.h, [...old.data.slice((20 * 128 + 20) * 4, (20 * 128 + 20) * 4 + 4)], [...old.data.slice((5 * 128 + 5) * 4, (5 * 128 + 5) * 4 + 4)]], [128, 72, [...BLUE, 255], [255, 255, 255, 255]]);
  // 옛 앱이 건 것(fine 없음) · 어긋난 fine: data 를 두 배로 키워 보인다
  for (const fine of [undefined, null, 'AAAA']) {
    const shown = officeDoodleFromSent(sent.data, fine)!;
    assert.deepEqual([shown.w, shown.h, at(shown, 40, 40), at(shown, 10, 10)], [256, 144, [...BLUE, 255], [255, 255, 255, 255]], String(fine));
  }
  assert.deepEqual([officeDoodleFromSent(null, sent.fine), officeDoodleFromSent('AAAA', null)], [null, null], '지운 것 · 풀 수 없는 것');
  assert.equal(officeDoodleSend(createOfficePixels(128, 72)), null, '크기가 다르면 보내지 않는다');
});

test('종이(F1): 옛 앱이 그린 낙서(fine 없음)는 그린 사람이 본 어두운 종이 · 새 앱이 그린 것은 흰 종이 · 이어 그리면 어두운 종이째 올린다', () => {
  assert.equal(OFFICE_DOODLE_DARK, OFFICE_SCREEN_DARK, 'v1.162.0 의 종이와 같은 색');
  assert.equal(OFFICE_DOODLE_DARK, '#141824');
  // 옛 앱이 건 것: 흰 붓 한 획(v1.162.0 에서 가장 잘 보이던 색)
  const oldPx = createOfficePixels(128, 72);
  for (let x = 10; x < 30; x++) put(oldPx, x, 20, [255, 255, 255]);
  const oldData = officeDoodlePackV1162(oldPx)!;
  const seen = officeDoodleRead(oldData);
  assert.deepEqual([seen.dark, at(seen.pixels!, 20, 40), at(seen.pixels!, 0, 0)], [true, [255, 255, 255, 255], [0, 0, 0, 0]], '그림은 그대로 · 빈 점은 비어 있다(종이가 칠한다)');
  assert.deepEqual([officeDoodlePaper({ dark: true }), officeDoodlePaper({ dark: false }), officeDoodlePaper(null)], [OFFICE_DOODLE_DARK, OFFICE_DOODLE_PAPER, OFFICE_DOODLE_PAPER]);
  // 새 앱이 건 것(fine 있음)은 흰 종이
  const fresh = officeDoodleBlank();
  put(fresh, 5, 5, RED);
  const sent = officeDoodleSend(fresh)!;
  assert.equal(officeDoodleRead(sent.data, sent.fine).dark, false);
  assert.deepEqual(officeDoodleRead(null, sent.fine), { pixels: null, dark: false }, '지운 것');
  // 이어 그리기: 빈 점을 어두운 종이색으로 칠해 올리고, 아무것도 안 그렸으면 바꾼 점이 없다. 그린 것은 그대로.
  const doodle = { version: 3, by: 'bob', at: '', pixels: seen.pixels, dark: true };
  const onPaper = officeDoodleOnPaper(doodle)!;
  assert.deepEqual([at(onPaper, 0, 0), at(onPaper, 20, 40)], [[0x14, 0x18, 0x24, 255], [255, 255, 255, 255]]);
  assert.deepEqual(at(seen.pixels!, 0, 0), [0, 0, 0, 0], '받은 그림은 고치지 않는다');
  const draft = officeSpotDraft(doodle);
  assert.deepEqual([at(draft.pixels, 0, 0), at(draft.base.pixels!, 0, 0), officeSpotDrawn(draft)], [[0x14, 0x18, 0x24, 255], [0x14, 0x18, 0x24, 255], false]);
  assert.equal(officeDoodleOnPaper({ pixels: fresh, dark: false }), fresh, '흰 종이의 것은 그대로');
  // 걸면 그 판이 fine 이 된다: 새 앱에서는 흰 종이 위의 '어두운 종이 그림' — 보던 그대로다.
  const hung = officeDoodleSend(draft.pixels)!, back = officeDoodleRead(hung.data, hung.fine);
  assert.deepEqual([back.dark, at(back.pixels!, 0, 0), at(back.pixels!, 20, 40)], [false, [0x14, 0x18, 0x24, 255], [255, 255, 255, 255]]);
});

test('새 앱이 건 낙서의 옛 판(F1): 빈 점을 흰색으로 칠해 보낸다 — v1.162.0 의 읽기 코드로 풀면 흰 바탕 · 크기 · 글자 · 같은 내용 · 옛 앱의 이어 그리기가 그대로', () => {
  const px = officeDoodleBlank();
  for (const [x, y] of [[40, 40], [41, 40], [40, 41], [41, 41]]) put(px, x, y, BLUE);
  const sent = officeDoodleSend(px)!, again = officeDoodleSend(officeDoodleFromSent(sent.data, sent.fine)!)!;
  assert.deepEqual(again, sent, '같은 그림이면 같은 글(서버의 \'같은 내용이면 쓰지 않는다\')');
  assert.equal(sent.data.length, OFFICE_DOODLE_CHARS);
  assert.equal(isOfficeDoodleV1162(sent.data), true, '옛 앱 · 서버의 글자 규칙');
  // v1.162.0 이 풀면 칠하지 않은 점이 하나도 없다(그 버전은 빈 점만 어두운 종이로 칠한다 — 그래서 흰 바탕에 그린 선으로 보인다).
  const old = officeDoodleUnpackV1162(sent.data)!;
  let blank = 0, white = 0;
  for (let i = 0; i < old.data.length; i += 4) { if (old.data[i + 3] !== 255) blank++; else if (old.data[i] === 255 && old.data[i + 1] === 255 && old.data[i + 2] === 255) white++; }
  assert.deepEqual([blank, white, at(old, 20, 20)], [0, 128 * 72 - 1, [...BLUE, 255]]);
  // 옛 앱의 이어 그리기: 받은 그대로 다시 적으면 같은 글(그대로 걸면 쓰지 않는다), 한 점을 더 그려도 적을 수 있다.
  assert.equal(officeDoodlePackV1162(old), sent.data);
  put(old, 100, 60, RED);
  assert.equal(officeDoodlePackV1162(old)?.length, OFFICE_DOODLE_CHARS);
  // 옛 앱이 고쳐 건 것(fine 없음)은 새 앱에서 어두운 종이지만, 흰색으로 칠해 둔 곳은 흰 화면 그대로다.
  const back = officeDoodleRead(officeDoodlePackV1162(old)!);
  assert.deepEqual([back.dark, at(back.pixels!, 0, 0), at(back.pixels!, 200, 120)], [true, [255, 255, 255, 255], [...RED, 255]]);
  // 255가지 색을 다 쓴 그림은 흰색을 더할 수 없다: 칠하지 않고 보낸다(보내지 못하는 것보다 낫다).
  const many = officeDoodleBlank();
  for (let n = 0; n < 255; n++) for (const [dx, dy] of [[0, 0], [1, 0]]) put(many, (n % 128) * 2 + dx, Math.floor(n / 128) * 2 + dy, [n, 255 - n, 7]);
  const full = officeDoodleSend(many)!;
  assert.equal(full.data.length, OFFICE_DOODLE_CHARS);
  assert.deepEqual(at(officeDoodleUnpackV1162(full.data)!, 100, 50), [0, 0, 0, 0]);
});
