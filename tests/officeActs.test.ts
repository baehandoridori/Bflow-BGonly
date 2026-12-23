/**
 * 액팅의 순수 자료(묶음 ② — docs/superpowers/plans/2026-12-23-office-acting-2-wide-and-seated.md 작업 1):
 * 넓은 그림, 행동의 목록, 옷 한 벌의 문서, 옛 저장본 옮기기, 색 짝.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as released from './fixtures/office/released/officeActsDoc.v1187.mjs';
import { OFFICE_ACTS, OFFICE_CLIP, OFFICE_CLIPS, officeClipsOf, officePlayClip } from '../src/features/office/domain/officeActs.ts';
import { matchOfficeColors, officeColorPlan, officeColorsOf, officeSlotPictures, recolorOfficePixels, recolorOfficeSlots } from '../src/features/office/domain/officeActsColors.ts';
import { officeActsDoc, officeActsFromOld, officeArtMark, readOfficeActsDoc, writeOfficeActsDoc } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficeAnimationStore, decodeOfficeAnimation, encodeOfficeAnimation, officeHandDrawn, officeRestyled } from '../src/features/office/domain/officeAnimation.ts';
import { eyesPixels, officeEyesShift } from '../src/features/office/domain/eyeStore.ts';
import type { EyePair, OfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FACINGS, officeArtFromPalette, officeDefaultArt, officePalette } from '../src/features/office/domain/officeSprite.ts';
import { OFFICE_WIDE, officeNarrow, officeRise, officeSpills, officeTrim, officeWiden } from '../src/features/office/domain/officeWide.ts';

const red = officeArtFromPalette(officePalette('#2f2a35', '#d63031', '#3a3d52', '#f1c9a5'));
const green = officeArtFromPalette(officePalette('#2f2a35', '#00b894', '#3a3d52', '#f1c9a5'));
/** 팔을 오른쪽 위로 뻗은 그림(몸 밖까지). */
function wave(from: OfficePixels, reach = 10): OfficePixels {
  const px = officeWiden(from), out = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE);
  out.data.set(px.data);
  fillOfficeRect(out, '#f1c9a5', 46, 16 - reach, 6, reach + 10);
  return out;
}

test('넓히면 가운데 아래에 놓이고, 몸 밖에 그리지 않았으면 도로 같은 그림이다', () => {
  const wide = officeWiden(red.D);
  assert.deepEqual([wide.w, wide.h], [64, 64]);
  // 발이 있는 맨 아랫줄은 그대로 맨 아랫줄이고, 왼쪽 끝은 16점 들어간다.
  for (const [x, y] of [[0, 0], [16, 24], [12, 47], [31, 47]]) {
    const a = (y * 32 + x) * 4, b = ((y + 16) * 64 + x + 16) * 4;
    assert.deepEqual([...wide.data.subarray(b, b + 4)], [...red.D.data.subarray(a, a + 4)]);
  }
  assert.equal(officeSpills(wide), false);
  assert.deepEqual(officeTrim(wide), red.D);
  assert.equal(officeRise(wide), 0);
  const arm = wave(red.D);
  assert.equal(officeSpills(arm), true);
  assert.equal(officeTrim(arm), arm);
  assert.equal(officeRise(arm), 10);
  assert.equal(officeNarrow(arm).w, 32);
});

test('행동의 목록: 앞의 다섯은 옛 앱의 차례이고, 앉으면 같은 번호가 앉아서 하는 동작이 된다', () => {
  assert.deepEqual(OFFICE_CLIPS.slice(0, 5).map((one) => one.act), ['stand', 'act1', 'act2', 'act3', 'act4']);
  assert.deepEqual(officeClipsOf('sit'), [OFFICE_CLIP.SIT, OFFICE_CLIP.SIT_START, OFFICE_CLIP.SIT_END]);
  for (const n of [1, 2, 3, 4]) {
    assert.equal(OFFICE_CLIPS[officePlayClip(n, false)].act, 'act' + n);
    assert.equal(OFFICE_CLIPS[officePlayClip(n, true)].act, 'seat' + n);
  }
  // 편집기의 목록과 칸 줄이 같은 행동을 말한다.
  assert.deepEqual([...new Set(OFFICE_CLIPS.map((one) => one.act))].sort(), OFFICE_ACTS.map((one) => one.act).sort());
});

test('옛 저장본을 옮기면 켬 · 길이 · 빈 키 · 숨쉬기와 그림이 그대로다', async () => {
  const old = new OfficeAnimationStore();
  old.setEnabled(0, true);
  old.setEnabled(2, true);
  old.setLength(2, 30);
  old.setPixels(2, 'L', 3, green.L);
  old.blank(2, 'L', 9);
  old.sample(4, red);
  const raw = encodeOfficeAnimation(old.getState().slots);
  // 옛 앱의 글은 32×48 다섯 벌 그대로다.
  assert.equal(JSON.parse(raw).clips.length, 5);
  const doc = await readOfficeActsDoc(writeOfficeActsDoc(officeActsFromOld(raw, red, '2026-12-20T00:00:00.000Z')));
  assert.equal(doc.at, '2026-12-20T00:00:00.000Z');
  assert.deepEqual(doc.marks, [officeArtMark(red)]);
  assert.deepEqual(doc.base!.D, red.D);
  assert.equal(doc.slots.length, OFFICE_CLIPS.length);
  assert.deepEqual(doc.slots.slice(0, 5).map(({ enabled, length, automatic }) => [enabled, length, !!automatic]),
    [[true, 24, true], [false, 12, false], [true, 30, false], [false, 12, false], [false, 12, false]]);
  assert.deepEqual(officeNarrow(doc.slots[2].tracks.L[3]!), green.L);
  assert.equal(doc.slots[2].tracks.L[9], null);
  assert.equal(encodeOfficeAnimation(doc.slots), raw, '옛 앱에게는 옮기기 전과 글자까지 같은 것이 간다');
  assert.equal(doc.slots[OFFICE_CLIP.SIT].enabled, false);
});

test('문서: 앉아 있기의 세 토막과 넓은 그림이 읽고 다시 써도 같고, 같은 그림은 한 번만 적힌다', async () => {
  const store = new OfficeAnimationStore(), arm = wave(red.D);
  store.setPixels(OFFICE_CLIP.SIT, 'D', 0, arm);
  store.setPixels(OFFICE_CLIP.SIT, 'D', 4, arm);
  store.setPixels(OFFICE_CLIP.SIT_START, 'U', 2, red.U);
  store.setEnabled(OFFICE_CLIP.SIT, true);
  store.setPixels(officePlayClip(2, true), 'R', 0, arm);
  assert.ok(officeClipsOf('sit').every((index) => store.getState().slots[index].enabled), '세 토막은 함께 켜진다');
  const text = writeOfficeActsDoc(officeActsDoc(red, store.getState().slots, ['a']));
  const data = JSON.parse(text);
  assert.equal(data.images.length, 2);
  assert.equal(data.acts.sit.on, true);
  assert.equal(data.acts.sit.start.tracks.U[2], data.images.length - 1);
  assert.equal(data.acts.sit.end, undefined, '비운 토막은 적지 않는다');
  const doc = await readOfficeActsDoc(text);
  assert.equal(writeOfficeActsDoc(doc), text);
  assert.deepEqual(doc.slots[OFFICE_CLIP.SIT].tracks.D[4], arm);
  assert.equal(doc.slots[OFFICE_CLIP.SIT_END].enabled, true);
});

test('문서: 더 새 버전이 더한 행동 · 칸 · 토막은 읽고 고쳐 써도 그림까지 남는다', async () => {
  const store = new OfficeAnimationStore();
  store.setPixels(1, 'D', 0, wave(red.D));
  const data = JSON.parse(writeOfficeActsDoc(officeActsDoc(red, store.getState().slots)));
  const image = data.images[0];
  data.images.unshift(JSON.parse(writeOfficeActsDoc(officeActsDoc(red, (() => { const s = new OfficeAnimationStore(); s.setPixels(1, 'D', 0, green.D); return s.getState().slots; })()))).images[0]);
  data.acts.act1.tracks.D[0] = 1;
  data.acts.dance = { on: true, length: 6, tracks: { D: { 0: 0, 3: null } }, speed: 'fast' };
  data.acts.stand.start = { length: 2, tracks: { L: { 1: 1 } } };
  data.acts.act1.head = { 0: [1, 2] };
  data.hat = 'cap';
  const doc = await readOfficeActsDoc(JSON.stringify(data));
  const edited = new OfficeAnimationStore(doc.slots);
  edited.removeKeys(1, 'D', [0]);
  const next = JSON.parse(writeOfficeActsDoc({ ...doc, slots: edited.getState().slots }));
  assert.equal(next.hat, 'cap');
  assert.deepEqual(next.acts.act1.head, { 0: [1, 2] });
  assert.equal(next.acts.dance.speed, 'fast');
  assert.equal(next.acts.dance.tracks.D[3], null);
  assert.equal(next.images[next.acts.dance.tracks.D[0]], data.images[0]);
  assert.equal(next.images[next.acts.stand.start.tracks.L[1]], image);
});

test('문서: 새 행동을 그리지 않았으면 v1.187.0 이 적은 글과 글자까지 같다. 한 가지라도 손댔으면 그 행동만 더 적는다', async () => {
  const store = new OfficeAnimationStore();
  store.setPixels(1, 'D', 0, wave(red.D)); store.setEnabled(1, true);
  store.setPixels(OFFICE_CLIP.SIT_END, 'U', 1, red.U);
  const text = writeOfficeActsDoc(officeActsDoc(red, store.getState().slots, ['a'], '옷'));
  assert.equal(released.writeOfficeActsDoc(await released.readOfficeActsDoc(text)), text);
  assert.deepEqual(Object.keys(JSON.parse(text).acts), ['stand', 'act1', 'act2', 'act3', 'act4', 'sit', 'seat1', 'seat2', 'seat3', 'seat4']);
  const keys = (change: (one: OfficeAnimationStore) => void) => {
    const one = new OfficeAnimationStore();
    change(one);
    return Object.keys(JSON.parse(writeOfficeActsDoc(officeActsDoc(red, one.getState().slots))).acts).slice(10);
  };
  assert.deepEqual(keys((one) => one.setLength(OFFICE_CLIP.WALK, 9)), ['walk']);
  assert.deepEqual(keys((one) => one.setEnabled(OFFICE_CLIP.JUMP, true)), ['jump']);
  assert.deepEqual(keys((one) => one.setPixels(OFFICE_CLIP.SMOKE_END, 'L', 0, red.L)), ['smoke']);
});

test('문서: v1.187.0 이 새 행동이 든 글을 읽고 고쳐 적어도 새 행동의 그림 · 켬 · 길이가 그대로다', async () => {
  const store = new OfficeAnimationStore();
  for (const [index] of OFFICE_CLIPS.entries()) { store.setPixels(index, 'R', 2, index % 2 ? wave(red.R, index % 12) : green.R); store.blank(index, 'D', 1); store.setLength(index, 5 + index); store.setEnabled(index, index % 3 > 0); }
  const text = writeOfficeActsDoc(officeActsDoc(red, store.getState().slots, ['a'])), old = await released.readOfficeActsDoc(text);
  assert.equal(old.slots.length, 12, '옛 버전은 새 행동을 모른다');
  assert.equal(released.writeOfficeActsDoc(old), text, '읽고 다시 적으면 글자까지 같다');
  // 옛 버전에서 동작 1을 비우고 저장한다.
  old.slots[1] = { ...old.slots[1], tracks: { D: {}, U: {}, L: {}, R: {} } };
  const back = await readOfficeActsDoc(released.writeOfficeActsDoc(old)), mine = store.getState().slots;
  assert.deepEqual(back.slots.slice(2), mine.slice(2).map((slot) => ({ ...slot, automatic: false })));
  assert.deepEqual(released.officeActsDrawn(old).filter((id: string) => id !== 'act1').sort(), [...new Set(OFFICE_CLIPS.map((one) => one.act))].filter((id) => id !== 'act1').sort(), '그린 것이 있는 벌로 센다');
});

test('문서: 깨진 글 · 다른 판의 글은 던진다', async () => {
  const good = JSON.parse(writeOfficeActsDoc(officeActsDoc(red)));
  for (const wrong of ['', '[]', JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, images: ['rxx'] }),
    JSON.stringify({ ...good, acts: { act1: { on: true, length: 99, tracks: {} } } }),
    JSON.stringify({ ...good, acts: { act1: { on: true, length: 9, tracks: { D: { 0: 7 } } } } })]) await assert.rejects(readOfficeActsDoc(wrong));
});

test('표식: 같은 점이면 같고, 한 점이라도 다르면 다르다. 안 보이는 점의 색은 보지 않는다', () => {
  assert.equal(officeArtMark(officeDefaultArt()), officeArtMark(officeDefaultArt()));
  assert.notEqual(officeArtMark(red), officeArtMark(green));
  const art = officeDefaultArt(), mark = officeArtMark(art);
  const clear = [...art.L.data].findIndex((v, i) => i % 4 === 3 && v === 0) - 3;
  art.L.data[clear] = 9;
  assert.equal(officeArtMark(art), mark);
  art.L.data[clear + 3] = 255;
  assert.notEqual(officeArtMark(art), mark);
});

test('새 옷의 첫 벌: 숨쉬기와 손대지 않은 예시만 새 옷으로 만들어지고, 직접 그린 것은 비워진다', () => {
  const store = new OfficeAnimationStore();
  store.setEnabled(0, true);
  store.sample(1, red); store.setEnabled(1, true);
  store.sample(2, red); store.setPixels(2, 'D', 5, wave(red.D)); store.setEnabled(2, true);
  store.setPixels(OFFICE_CLIP.SIT, 'D', 0, wave(red.D)); store.setEnabled(OFFICE_CLIP.SIT, true);
  assert.deepEqual(officeHandDrawn(store.getState().slots), [2, OFFICE_CLIP.SIT]);
  const next = officeRestyled(store.getState().slots, green, true);
  assert.deepEqual(officeHandDrawn(next), []);
  assert.deepEqual([next[0].enabled, next[0].automatic], [true, true]);
  assert.deepEqual(officeNarrow(next[1].tracks.D[0]!), green.D);
  assert.equal(next[1].enabled, true);
  assert.deepEqual([next[2].enabled, Object.keys(next[2].tracks.D).length], [false, 0]);
  assert.ok(officeClipsOf('sit').every((index) => !next[index].enabled));
  // 비우지 않으면(같은 벌의 점 고치기) 손으로 그린 방향만 옛 옷 그대로다.
  const kept = officeRestyled(store.getState().slots, green);
  assert.equal(kept[2].tracks.D, store.getState().slots[2].tracks.D);
  assert.deepEqual(officeNarrow(kept[2].tracks.U[0]!), green.U);
});

test('색 짝: 셔츠는 셔츠로, 살은 그대로, 더 그린 그늘은 밝기 차이를 지켜 따라가고, 옷과 먼 색은 그대로다', () => {
  const pairs = matchOfficeColors(red, green);
  assert.equal(pairs.get('#d63031'), '#00b894');
  assert.equal(pairs.get('#f1c9a5'), '#f1c9a5');
  const plan = officeColorPlan(['#d63031', '#c42a2b', '#f1c9a5', '#ffff00', '#00b894'], red, green);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(plan.get('#c42a2b')!.slice(i, i + 2), 16));
  assert.ok(g > r && g > b && g < 0xb8, '어두운 빨강은 어두운 초록이 된다');
  assert.equal(plan.get('#ffff00'), '#ffff00');
  assert.equal(plan.get('#00b894'), '#00b894', '이미 새 옷에 있는 색은 그대로다');
  assert.equal(officeColorPlan(['#d63031'], red, green, new Map([['#d63031', '#123456']])).get('#d63031'), '#123456', '사람이 고른 짝이 먼저다');
  // 서 있는 그림에 짝을 입히면 새 옷의 서 있는 그림이 된다.
  assert.deepEqual(recolorOfficePixels(red.D, officeColorPlan(officeColorsOf([red.D]), red, green)), green.D);
});

test('색 맞춰 복사: 여러 칸이 나눠 쓰던 그림은 바꾼 뒤에도 하나이고 원본은 그대로다', () => {
  const store = new OfficeAnimationStore(), arm = wave(red.D);
  store.setPixels(3, 'D', 0, arm);
  const [slot] = store.getState().slots.slice(3), shared = { ...slot, tracks: { ...slot.tracks, D: { 0: slot.tracks.D[0], 6: slot.tracks.D[0] } } };
  const plan = officeColorPlan(officeColorsOf(officeSlotPictures([shared])), red, green), [next] = recolorOfficeSlots([shared], plan);
  assert.equal(next.tracks.D[0], next.tracks.D[6]);
  assert.deepEqual(officeNarrow(next.tracks.D[0]!).data.slice(-400), green.D.data.slice(-400));
  assert.deepEqual(shared.tracks.D[0], arm);
});

test('재생이 깨울 때: 다음에 그림이 바뀌는 칸까지 쉬고, 자세 하나만 그린 반복은 깨우지 않는다', () => {
  const store = new OfficeAnimationStore();
  store.setPixels(OFFICE_CLIP.SIT, 'D', 0, red.D);
  store.setLength(OFFICE_CLIP.SIT, 24);
  assert.equal(store.nextChange(OFFICE_CLIP.SIT, 0), 0);
  store.setPixels(OFFICE_CLIP.SIT, 'U', 10, red.U);
  assert.equal(store.nextChange(OFFICE_CLIP.SIT, 0), 10);
  assert.equal(store.nextChange(OFFICE_CLIP.SIT, 10), 14, '끝에서 처음으로 돌아갈 때도 바뀐다');
  assert.equal(store.nextChange(0, 22), 2);
  assert.equal(store.rise(OFFICE_CLIP.SIT, 'D'), 0);
  store.setPixels(OFFICE_CLIP.SIT, 'D', 5, wave(red.D, 12));
  assert.equal(store.rise(OFFICE_CLIP.SIT, 'D'), 12);
  assert.equal(store.rise(OFFICE_CLIP.SIT, 'U'), 0);
});

test('옛 앱의 읽기는 줄여 보낸 묶음을 그대로 읽는다(그림은 몸의 자리만)', () => {
  const store = new OfficeAnimationStore();
  store.setPixels(1, 'D', 0, wave(red.D));
  store.setPixels(OFFICE_CLIP.SIT, 'D', 0, wave(red.D));
  const raw = encodeOfficeAnimation(store.getState().slots), slots = decodeOfficeAnimation(raw);
  assert.equal(JSON.parse(raw).version, 1);
  assert.equal(officeSpills(slots[1].tracks.D[0]!), false);
  assert.ok(OFFICE_FACINGS.every((dir) => Object.keys(slots[OFFICE_CLIP.SIT].tracks[dir]).length === 0));
});

test('넓은 그림 위의 시선: 몸이 옮겨 간 만큼 함께 옮겨 그리고, 몸 밖에 팔을 그려도 찾는다', () => {
  const pair: EyePair = [{ x: 11, y: 13, w: 3, h: 3, pupil: { 4: '#123456' }, rangeX: 1, rangeY: 1, fill: null }, null];
  const eyes: OfficeEyes = { enabled: true, poses: { D: pair, U: [null, null], L: [null, null], R: [null, null] } };
  const arm = wave(red.D), at = officeEyesShift(red.D, arm, pair);
  assert.deepEqual(at, { x: 0, y: 0 });
  const seen = eyesPixels(arm, 'D', 1, 0, eyes, at!), dot = ((14 + 16) * 64 + 12 + 1 + 16) * 4;
  assert.deepEqual([...seen.data.subarray(dot, dot + 3)], [0x12, 0x34, 0x56]);
  assert.equal(seen.w, 64);
  // 위로 6점 뛴 넓은 그림(점프의 예시)에서도 머리를 따라간다.
  const store = new OfficeAnimationStore();
  store.sample(1, red);
  const jumps = store.pixels(1, 'D', 5, red);
  assert.deepEqual(officeEyesShift(red.D, jumps, pair), officeEyesShift(red.D, officeNarrow(jumps), pair));
});
