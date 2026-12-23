import test from 'node:test';
import assert from 'node:assert/strict';
import { EyeStore, OFFICE_EYES_READ_ERROR, OFFICE_EYES_UNDO_LIMIT, OFFICE_EYES_WRITE_ERROR, decodeOfficeEyes, eyesPixels, officeEyesShift } from '../src/features/office/domain/eyeStore.ts';
import type { EyeArea, EyePair, OfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import {
  OFFICE_ANIMATION_BOARD_ABOVE, OFFICE_ANIMATION_BOARD_MIN, OFFICE_ANIMATION_UNDO_LIMIT,
  OfficeAnimationStore, officeAnimation, officeAnimationBoard, officeAnimationFixedArt, officeFreshSlots,
} from '../src/features/office/domain/officeAnimation.ts';
import { OfficeArtStore, emptyOfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeMotionSender, officeGaze, officeMotionDrawing, packOfficeMotion, unpackOfficeMotion, watchOfficeMotionDrawing } from '../src/features/office/domain/officeMotion.ts';
import { OFFICE_MOTION_BYTES } from '../src/shared/officeLive.ts';
import type { OfficeMotionFrame } from '../src/shared/officeLive.ts';
import { OfficePixelEditor, officeTraceRestore, officeTraceSave } from '../src/features/office/domain/officePixelEditor.ts';
import type { OfficePixelDoc } from '../src/features/office/domain/officePixelEditor.ts';
import { officeMotionRedraw } from '../src/features/office/render/BaeMotion.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeArt } from '../src/features/office/domain/officeSprite.ts';
import { OfficeActsBook } from '../src/features/office/domain/officeActsBook.ts';
import { officeNarrow } from '../src/features/office/domain/officeWide.ts';

// 2026-12 점검(내 캐릭터 갈래): 그림 · 동작 · 시선 탭의 규칙 가운데 순수한 것. 화면의 글과 모양은 tests/officeAuditCharScreen.test.ts.

/** 이 PC 의 저장 공간 대신(쓰기를 실패하게 할 수도 있다). */
function memory() {
  const saved = new Map<string, string>();
  let broken = false;
  return {
    saved,
    breakWrites(on: boolean) { broken = on; },
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { if (broken) throw new Error('가득 참'); saved.set(key, value); },
  };
}
/** 기본 캐릭터 한 벌(새로 만든 것 — officeDefaultArt() 는 모두가 같이 쓰는 한 벌이라 고치면 안 된다). */
const officeDefaultArt = (): OfficeArt => officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
const sameData = (a: OfficePixels, b: OfficePixels) => a.w === b.w && a.h === b.h && a.data.every((v, i) => v === b.data[i]);
const rgba = (px: OfficePixels, x: number, y: number) => Array.from(px.data.slice((y * px.w + x) * 4, (y * px.w + x) * 4 + 4));
/** 그림을 통째로 (dx, dy) 옮긴 것(빈 곳은 투명). */
function moved(px: OfficePixels, dx: number, dy: number): OfficePixels {
  const out = createOfficePixels(px.w, px.h);
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= px.w || ty >= px.h) continue;
    out.data.set(px.data.subarray((y * px.w + x) * 4, (y * px.w + x) * 4 + 4), (ty * px.w + tx) * 4);
  }
  return out;
}
// 기본 캐릭터의 앞모습: 두 눈은 16~19줄의 x 10~11 · 20~21 이다.
const eye = (x: number, extra: Partial<EyeArea> = {}): EyeArea => ({ x, y: 16, w: 2, h: 4, rangeX: 1, rangeY: 2, pupil: { 2: '#101010' }, fill: null, ...extra });
const PAIR: EyePair = [eye(10), eye(20)];

test('char-02: the eyes ride on the head — found by matching the eye box of the standing picture, hidden where the face is not there', () => {
  const art = officeDefaultArt();
  assert.deepEqual(officeEyesShift(art.D, art.D, PAIR), { x: 0, y: 0 }, 'the standing picture itself');
  assert.deepEqual(officeEyesShift(art.D, moved(art.D, 2, 3), PAIR), { x: 2, y: 3 }, 'a picture moved as a whole');
  assert.deepEqual(officeEyesShift(art.D, moved(art.D, -3, -2), PAIR), { x: -3, y: -2 });
  assert.deepEqual(officeEyesShift(art.D, moved(art.D, 2, 3), [null, null]), { x: 0, y: 0 }, 'no eyes drawn: nothing to look for');
  assert.equal(officeEyesShift(art.D, art.U, PAIR), null, 'the back of the head: no eyes on it');
  // a key whose face was redrawn: the eyes are not put on it
  const redrawn = officeDefaultArt().D;
  for (let y = 15; y <= 20; y++) for (let x = 9; x <= 22; x++) redrawn.data.set([240, 200, 180, 255], (y * 32 + x) * 4);
  assert.equal(officeEyesShift(art.D, redrawn, PAIR), null);
  // a key that only changed the feet: the eyes stay where they were
  const feet = officeDefaultArt().D;
  feet.data.set([1, 2, 3, 255], (45 * 32 + 12) * 4);
  assert.deepEqual(officeEyesShift(art.D, feet, PAIR), { x: 0, y: 0 });
  // a picture of another size is never matched
  assert.equal(officeEyesShift(art.D, createOfficePixels(16, 16), PAIR), null);
  // the same frame object edited in place is looked at again (the answer is not kept by the object alone)
  const frame = moved(art.D, 0, 1);
  assert.deepEqual(officeEyesShift(art.D, frame, PAIR), { x: 0, y: 1 });
  frame.data.set(moved(art.D, 1, 0).data);
  assert.deepEqual(officeEyesShift(art.D, frame, PAIR), { x: 1, y: 0 });
});

test('char-02: on the sample motions the eyes follow the body, and while standing (breathing) they never blink out', () => {
  const art = officeDefaultArt();
  const store = new OfficeAnimationStore();
  try {
    // breathing is the automatic slot: every frame finds the head, moved down by the breath
    const drops = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0];
    for (const [frame, drop] of drops.entries()) {
      assert.deepEqual(officeEyesShift(art.D, store.pixels(0, 'D', frame, art), PAIR), { x: 0, y: drop }, `breathing frame ${frame}`);
    }
    store.sample(1, art);
    store.sample(2, art);
    store.sample(4, art);
    // jump: up by the lift (no higher than the empty rows above the head allow), down on landing
    const lift = [0, 0, 1, 3, 5, 6, 6, 5, 3, 1, 0, 0].map((n) => Math.min(3, n)), land = [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0];
    for (let frame = 0; frame < 12; frame++) {
      assert.deepEqual(officeEyesShift(art.D, store.pixels(1, 'D', frame, art), PAIR), { x: 0, y: land[frame] - lift[frame] }, `jump frame ${frame}`);
    }
    // sway: sideways with the head
    const sway = [0, 2, 3, 4, 3, 2, 0, -2, -3, -4, -3, -2];
    for (let frame = 0; frame < 12; frame++) {
      assert.deepEqual(officeEyesShift(art.D, store.pixels(2, 'D', frame, art), PAIR), { x: sway[frame], y: 0 }, `sway frame ${frame}`);
    }
    // spin: the front frames keep the eyes, the frame showing the back has none
    assert.deepEqual(officeEyesShift(art.D, store.pixels(4, 'D', 0, art), PAIR), { x: 0, y: 0 });
    assert.equal(officeEyesShift(art.D, store.pixels(4, 'D', 4, art), PAIR), null);
    assert.deepEqual(officeEyesShift(art.D, store.pixels(4, 'D', 8, art), PAIR), { x: 0, y: 0 });
  } finally { store.dispose(); }
});

test('char-02: the eyes are drawn where the head went (eyesPixels with the offset), the saved eye data does not change', () => {
  const art = officeDefaultArt();
  const eyes: OfficeEyes = { enabled: true, poses: { D: PAIR, U: [null, null], L: [null, null], R: [null, null] } };
  const still = eyesPixels(art.D, 'D', 0, 0, eyes);
  assert.deepEqual(rgba(still, 10, 17), [16, 16, 16, 255], 'the pupil (key 2 of a 2-wide box = x 0, y 1)');
  const jumped = moved(art.D, 0, -3);
  const drawn = eyesPixels(jumped, 'D', 0, 0, eyes, { x: 0, y: -3 });
  assert.deepEqual(rgba(drawn, 10, 14), [16, 16, 16, 255], 'three rows up with the head');
  assert.deepEqual(rgba(drawn, 10, 17), rgba(jumped, 10, 17), 'and not left behind where the head was');
  // the shape that is saved and sent stays the old one (old apps read it)
  assert.deepEqual(decodeOfficeEyes(JSON.stringify(eyes)), eyes);
});

test('char-03: the breathing follows the drawing even when the picture is changed in place; a sample or clear that changes nothing leaves no step', () => {
  const avatar = officeDefaultArt();
  const store = new OfficeAnimationStore();
  try {
    const first = store.art(0, 4, avatar);
    assert.equal(store.art(0, 4, avatar), first, 'the same picture is not made twice');
    // a stroke changes the same picture object (the editor draws into it)
    avatar.D.data.set([1, 2, 3, 255], (10 * 32 + 15) * 4);
    const second = store.art(0, 4, avatar);
    assert.notEqual(second, first);
    assert.deepEqual(rgba(officeNarrow(second.D), 15, 11), [1, 2, 3, 255], 'the new dot breathes with the rest (one row down on this frame)');
    const state = store.getState();
    store.sample(0, avatar);
    store.clear(1);
    assert.equal(store.getState(), state, 'the breathing sample is already there and motion 1 is already empty');
    assert.equal(store.canUndo(0) || store.canUndo(1), false);
    store.clear(0);
    assert.equal(store.getState().slots[0].automatic, false);
    store.undo(0);
    assert.equal(store.getState().slots[0].automatic, true, 'clearing the breathing comes back with one step');
  } finally { store.dispose(); }
});

/** 셔츠만 다른 옷(dirs 의 방향만 바꾼다). */
function restyled(dirs: readonly ('D' | 'U' | 'L' | 'R')[]): OfficeArt {
  const art = officeDefaultArt();
  for (const dir of dirs) for (let y = 26; y < 34; y++) for (let x = 8; x < 24; x++) {
    if (art[dir].data[(y * 32 + x) * 4 + 3]) art[dir].data.set([200, 30, 60, 255], (y * 32 + x) * 4);
  }
  return art;
}
/** 그 옷으로 새로 불러온 점프 예시의 한 칸. */
function jumpOf(art: OfficeArt, dir: 'D' | 'U' | 'L' | 'R', frame: number): OfficePixels {
  const fresh = new OfficeAnimationStore();
  try { fresh.sample(1, art); return fresh.pixels(1, dir, frame, art); } finally { fresh.dispose(); }
}

test('char-03: undoing a change of clothes in the drawing takes the motions back to the old clothes too, redoing brings the new ones (one step for both)', async () => {
  const then = officeDefaultArt(), now = restyled(['D', 'U', 'L', 'R']);
  const store = new OfficeAnimationStore();
  // what the character panel does (ui/OfficeCharPanel.tsx): the drawing is my picture itself, and a marked undo follows the clothes
  const art = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  const marks: (string | undefined)[] = [];
  const book = new OfficeActsBook(store);
  await book.open('me', { all: async () => ({}), put: async () => undefined }, () => art.getState().avatar);
  const editor = new OfficePixelEditor({
    onChange: (_doc, save, mark) => {
      art.touchAvatar(save);
      marks.push(mark);
      if (mark === 'outfit') book.wear(art.getState().avatar);
    },
  });
  editor.open(art.avatarDoc('D'));
  try {
    store.sample(1, then);
    assert.ok(sameData(store.pixels(1, 'D', 4, then), jumpOf(then, 'D', 4)));
    // put on the new clothes: the motions follow first (with the clothes before), then the drawing changes with a mark
    book.wear(now, art.getState().avatar);
    editor.replaceAll(now, '옷을 입었어요. 되돌리기로 취소할 수 있어요.', 'outfit');
    assert.deepEqual(marks, [undefined], 'doing it carries no mark (the panel already followed)');
    assert.ok(sameData(store.pixels(1, 'D', 4, now), jumpOf(now, 'D', 4)));
    editor.undo();
    assert.deepEqual(marks, [undefined, 'outfit']);
    assert.ok(sameData(art.getState().avatar.D, then.D), 'the old clothes are back in the drawing');
    assert.ok(sameData(store.pixels(1, 'D', 4, then), jumpOf(then, 'D', 4)), 'and in the jump');
    editor.redo();
    assert.deepEqual(marks, [undefined, 'outfit', 'outfit']);
    assert.ok(sameData(store.pixels(1, 'D', 4, now), jumpOf(now, 'D', 4)), 'redone: the new clothes in the jump again');
    // an ordinary stroke and its undo carry no mark; the step before it is still the change of clothes
    editor.pointerDown(3, 3);
    editor.pointerUp();
    editor.undo();
    assert.ok(marks.length >= 5 && marks.slice(3).every((mark) => mark === undefined), JSON.stringify(marks));
    editor.undo();
    assert.equal(marks.at(-1), 'outfit');
    assert.ok(sameData(store.pixels(1, 'D', 4, then), jumpOf(then, 'D', 4)));
    // the trace and other whole-picture changes carry no mark
    editor.replaceAll(now, '밑그림');
    assert.equal(marks.at(-1), undefined);
    editor.undo();
    assert.equal(marks.at(-1), undefined);
  } finally { editor.close(); book.close(); store.dispose(); }
});

test('char-02: a copy the player keeps is not compared dot by dot again for the breathing; the picture being drawn still is', () => {
  const store = new OfficeAnimationStore();
  const copyOf = (art: OfficeArt): OfficeArt => ({
    D: { ...art.D, data: art.D.data.slice() }, U: { ...art.U, data: art.U.data.slice() },
    L: { ...art.L, data: art.L.data.slice() }, R: { ...art.R, data: art.R.data.slice() },
  });
  try {
    const live = officeDefaultArt();
    const fixed = officeAnimationFixedArt(copyOf(live));
    assert.equal(officeAnimationFixedArt(fixed), fixed, 'given back as it is');
    const first = store.art(0, 4, fixed);
    assert.equal(store.art(0, 4, fixed), first, 'asked again with the same copy: the same picture');
    // the copy is trusted to stay as it is: a dot changed behind the store's back is not looked for (no compare on every frame)
    fixed.D.data.set([1, 2, 3, 255], (10 * 32 + 15) * 4);
    assert.equal(store.art(0, 4, fixed), first);
    // a new copy with other dots makes a new breathing
    const next = officeAnimationFixedArt(copyOf(fixed));
    const second = store.art(0, 4, next);
    assert.notEqual(second, first);
    assert.deepEqual(rgba(officeNarrow(second.D), 15, 11), [1, 2, 3, 255]);
    // a new copy with the same dots keeps the breathing already made
    assert.equal(store.art(0, 4, officeAnimationFixedArt(copyOf(next))).D, second.D);
    // the picture being drawn (not a fixed copy) is compared every time: changed in place, a new breathing
    const third = store.art(0, 4, live);
    live.D.data.set([4, 5, 6, 255], (10 * 32 + 16) * 4);
    const fourth = store.art(0, 4, live);
    assert.notEqual(fourth, third);
    assert.deepEqual(rgba(officeNarrow(fourth.D), 16, 11), [4, 5, 6, 255]);
  } finally { store.dispose(); }
});

test('char-02: the player looks at the dots of my picture only when the picture store says it changed, and at a colleague’s only when a new picture comes', () => {
  const art = officeDefaultArt();
  const seen = { source: art, stamp: (['D', 'U', 'L', 'R'] as const).map((dir) => art[dir].data.slice()), rev: 3 };
  assert.equal(officeMotionRedraw(null, art, true, 3), true, 'nothing made yet');
  assert.equal(officeMotionRedraw(seen, officeDefaultArt(), true, 3), true, 'another picture object');
  assert.equal(officeMotionRedraw(seen, officeDefaultArt(), false), true, 'a colleague’s new picture');
  assert.equal(officeMotionRedraw(seen, art, true, 3), false);
  // my picture changed in place: with the same rev the dots are not compared (the store bumps rev on every change of my picture)
  art.D.data[(20 * 32 + 5) * 4] ^= 1;
  assert.equal(officeMotionRedraw(seen, art, true, 3), false, 'same rev: not compared');
  assert.equal(officeMotionRedraw(seen, art, true, 4), true, 'a new rev: compared, and changed');
  assert.equal(officeMotionRedraw(seen, art, true), true, 'no rev given: compared every time (as before)');
  assert.equal(officeMotionRedraw(seen, art, false, 4), false, 'a colleague’s picture is never changed in place: the same object is the same picture');
  art.D.data[(20 * 32 + 5) * 4] ^= 1;
  assert.equal(officeMotionRedraw(seen, art, true, 5), false, 'a new rev with the same dots (another kind of change): nothing to remake');
});

test('cross-07: the motion board follows the panel and, on a low office screen, gets smaller so the time row stays in sight (never below 256×256)', () => {
  // the motion picture is a square (64×64): as wide as the panel has room for beside the colours
  const normal = 384, full = { w: 384, h: 384 };
  assert.deepEqual(officeAnimationBoard(normal, 0), full, 'not measured yet: as the panel gives');
  assert.deepEqual(officeAnimationBoard(normal, Number.NaN), full);
  assert.deepEqual(officeAnimationBoard(normal, 1400), full, 'a tall screen: as the panel gives');
  assert.deepEqual(officeAnimationBoard(normal, OFFICE_ANIMATION_BOARD_ABOVE + 384), full);
  assert.deepEqual(officeAnimationBoard(normal, OFFICE_ANIMATION_BOARD_ABOVE + 300), { w: 300, h: 300 });
  assert.deepEqual(officeAnimationBoard(600, 944, true), { w: 544, h: 544 }, 'asked to be big: bigger dots, with the time line still beside it once the head is scrolled past');
  assert.deepEqual(officeAnimationBoard(normal, 700), OFFICE_ANIMATION_BOARD_MIN, 'a very low screen: the smallest (the panel scrolls)');
  assert.deepEqual(officeAnimationBoard(128, 2000), OFFICE_ANIMATION_BOARD_MIN, 'a narrow panel: never smaller than four screen dots for one');
});

test('char-15: the trace is kept by account until this window closes — the office opened again (a new picture store) finds it, another account does not', () => {
  const account = 'audit-char-15';
  assert.deepEqual(officeTraceRestore(account), { traces: {}, show: false }, 'nothing kept yet');
  const pinned = createOfficePixels(32, 48);
  pinned.data.set([10, 20, 30, 255], 0);
  // the panel was open in one visit of the office…
  const first = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  officeTraceSave(account, { traces: { D: pinned }, show: true });
  // …and the office is opened again: a new picture store, the same account
  const second = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  assert.notEqual(second, first);
  const kept = officeTraceRestore(account);
  assert.equal(kept.traces.D, pinned);
  assert.equal(kept.show, true);
  assert.deepEqual(officeTraceRestore(account + '-other'), { traces: {}, show: false }, 'another account starts empty');
  officeTraceSave(account, { traces: {}, show: false });
  assert.deepEqual(officeTraceRestore(account), { traces: {}, show: false }, 'what was put away stays put away');
});

test('char-04: undo and redo belong to the motion — they survive moving between frames and cover every key change, 50 steps', () => {
  const store = new OfficeAnimationStore();
  const base = officeDefaultArt();
  try {
    store.setPixels(1, 'D', 3, base.D);
    store.blank(1, 'U', 5);
    store.setEnabled(1, true);
    store.key(1, 'L', 2, base);
    store.removeKeys(1, 'L', [2]);
    store.hold(1, 'D', 3);
    for (const length of [20, 24, 30]) store.setLength(1, length);
    assert.equal(store.getState().slots[1].length, 30);
    // the slider's run is one step
    assert.deepEqual(store.undo(1), { at: null });
    assert.equal(store.getState().slots[1].length, 12, 'back to before the slider');
    assert.deepEqual(store.undo(1), { at: { dir: 'D', frame: 3 } }, 'F5');
    assert.deepEqual(store.undo(1), { at: { dir: 'L', frame: 2 } }, 'key removed');
    assert.equal(store.kind(1, 'L', 2), 'key');
    assert.deepEqual(store.undo(1), { at: { dir: 'L', frame: 2 } }, 'F6');
    assert.deepEqual(store.undo(1), { at: { dir: 'U', frame: 5 } }, 'F7');
    assert.equal(store.kind(1, 'U', 5), 'hold');
    assert.equal(store.getState().slots[1].enabled, true, 'switching on is not undone');
    assert.deepEqual(store.redo(1), { at: { dir: 'U', frame: 5 } });
    assert.equal(store.kind(1, 'U', 5), 'blank');
    // a paste is one step too
    const clip = store.copyKeys(1, 'D', 3, 3, base)!;
    store.pasteKeys(1, 'R', 7, clip, base);
    assert.equal(store.canRedo(1), false, 'a new change drops what could be redone');
    assert.deepEqual(store.undo(1), { at: { dir: 'R', frame: 7 } });
    // each motion has its own record
    assert.equal(store.canUndo(2), false);
    for (let i = 0; i < 60; i++) store.setPixels(2, 'D', i % 48, i % 2 ? base.D : base.U);
    let steps = 0;
    while (store.undo(2)) steps++;
    assert.equal(steps, OFFICE_ANIMATION_UNDO_LIMIT);
    // another outfit's bundle starts a new record
    store.load(officeFreshSlots());
    assert.equal(store.canUndo(1), false);
  } finally { store.dispose(); }
});

test('char-09: the eye store keeps 50 steps of undo, one step for a slider run, and tells a failed read from a failed write', () => {
  const saved = memory();
  const store = new EyeStore(saved);
  store.selectAccount('me');
  assert.equal(store.setArea('D', 0, eye(10)), true);
  assert.equal(store.setArea('D', 1, eye(20)), true);
  assert.equal(store.setArea('D', 1, eye(11)), false, 'two eyes do not overlap');
  // a slider pulled through three values is one step
  for (const rangeX of [0, 1, 0]) store.setArea('D', 0, eye(10, { rangeX }), 'D:0:rangeX:1');
  assert.equal(store.getState().poses.D[0]?.rangeX, 0);
  assert.deepEqual(store.undo(), { dir: 'D', index: 0 });
  assert.equal(store.getState().poses.D[0]?.rangeX, 1);
  assert.deepEqual(store.undo(), { dir: 'D', index: 1 });
  assert.equal(store.getState().poses.D[1], null);
  assert.deepEqual(store.redo(), { dir: 'D', index: 1 });
  assert.ok(store.getState().poses.D[1]);
  // stored in this PC, in the same shape as before
  assert.deepEqual(decodeOfficeEyes(saved.getItem('bflow:office-eyes:1:me')).poses.D, store.getState().poses.D);
  for (let i = 0; i < 70; i++) store.setArea('U', 0, eye(3 + (i % 5)));
  let steps = 0;
  while (store.undo()) steps++;
  assert.equal(steps, OFFICE_EYES_UNDO_LIMIT);
  // a failed write: kept on the screen, '다시 저장' writes it
  saved.breakWrites(true);
  assert.equal(store.setArea('L', 0, eye(4)), false);
  assert.deepEqual([store.getState().failed, store.getState().error], ['write', OFFICE_EYES_WRITE_ERROR]);
  assert.ok(store.getState().poses.L[0]);
  saved.breakWrites(false);
  assert.equal(store.save(), true);
  assert.deepEqual([store.getState().failed, store.getState().error], [undefined, '']);
  // a failed read: nothing is written over it until 처음으로, and there is nothing to undo
  saved.saved.set('bflow:office-eyes:1:broken', '{ not json');
  store.selectAccount('broken');
  assert.deepEqual([store.getState().failed, store.getState().error], ['read', OFFICE_EYES_READ_ERROR]);
  assert.ok(OFFICE_EYES_READ_ERROR.includes('처음으로') && !OFFICE_EYES_READ_ERROR.includes('다시 저장'));
  assert.equal(store.setArea('D', 0, eye(10)), false);
  assert.equal(store.canUndo(), false);
  assert.equal(saved.getItem('bflow:office-eyes:1:broken'), '{ not json');
  assert.equal(store.reset(), true);
  assert.deepEqual(decodeOfficeEyes(saved.getItem('bflow:office-eyes:1:broken')), decodeOfficeEyes(null));
  assert.equal(store.setArea('D', 0, eye(10)), true);
  assert.equal(store.reset(), true);
  assert.equal(store.canUndo(), false, '처음으로 cannot be undone, so the record goes with it');
});

test('char-01: when 처음으로 cannot write over an unreadable save either, it is an ordinary failed write — 다시 저장 writes the fresh start, and the eyes can be drawn again', () => {
  const saved = memory();
  const key = 'bflow:office-eyes:1:twice';
  const store = new EyeStore(saved);
  saved.saved.set(key, '{ not json');
  store.selectAccount('twice');
  assert.equal(store.getState().failed, 'read');
  saved.breakWrites(true);
  assert.equal(store.reset(), false);
  assert.deepEqual([store.getState().failed, store.getState().error], ['write', OFFICE_EYES_WRITE_ERROR], 'said as a failed write (다시 저장 shows)');
  assert.equal(saved.getItem(key), '{ not json', 'nothing written yet');
  assert.equal(store.canUndo(), false, '처음으로 cannot be undone');
  assert.equal(store.setArea('D', 0, eye(10)), false, 'still not written…');
  assert.ok(store.getState().poses.D[0], '…but drawn on the screen, not blocked without a word');
  saved.breakWrites(false);
  assert.equal(store.save(), true, '다시 저장');
  assert.deepEqual([store.getState().failed, store.getState().error], [undefined, '']);
  assert.deepEqual(decodeOfficeEyes(saved.getItem(key)).poses.D, store.getState().poses.D);
  assert.equal(store.setArea('D', 1, eye(20)), true);
});

test('char-12: to an app from before the drawings lived in the account, a motion too big for one message goes thinned or not at all', async () => {
  const eyes = decodeOfficeEyes(null);
  const store = new OfficeAnimationStore();
  try {
    store.sample(1, officeDefaultArt());
    store.setEnabled(1, true);
    const whole = (await unpackOfficeMotion(await packOfficeMotion(eyes, store.getState().slots))).animation!;
    assert.deepEqual(Object.keys(whole.getState().slots[1].tracks.D), Object.keys(store.getState().slots[1].tracks.D), 'a small one goes whole');
    // a motion of noise on every frame cannot fit: it is left out for the others
    let seed = 7;
    const noise = () => { const px = createOfficePixels(32, 48); for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24; return px; };
    for (const dir of ['D', 'U', 'L', 'R'] as const) for (let frame = 0; frame < 48; frame++) store.setPixels(1, dir, frame, noise());
    const packed = await packOfficeMotion(eyes, store.getState().slots);
    assert.ok(packed.length <= OFFICE_MOTION_BYTES);
    const left = packed ? (await unpackOfficeMotion(packed)).animation!.getState().slots[1] : null;
    assert.ok(!left?.enabled || Object.keys(left.tracks.D).length < 48);
  } finally { store.dispose(); }
});

test('live-03: while the motion or eye tab is open the changed package is held back and sent once on close; the gaze waits at least 2 s', async (t) => {
  const heard: boolean[] = [];
  const stop = watchOfficeMotionDrawing((on) => heard.push(on));
  officeMotionDrawing(true);
  officeMotionDrawing(true);
  officeMotionDrawing(false);
  officeMotionDrawing(false);
  officeMotionDrawing(false);
  stop();
  officeMotionDrawing(true);
  officeMotionDrawing(false);
  assert.deepEqual(heard, [false, true, false], 'told once when the first opens and once when the last closes');

  const sent: OfficeMotionFrame[] = [];
  const sender = new OfficeMotionSender((frame) => sent.push(frame));
  const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((done) => setTimeout(done, 10)); assert.ok(ok()); };
  try {
    officeAnimation.setEnabled(0, true);
    sender.audience(1, true);
    await until(() => sent.length === 1);
    const first = sent[0].p;
    assert.ok(first);
    sender.hold(true);
    officeAnimation.setLength(0, 30);
    sender.edited();
    await new Promise((done) => setTimeout(done, 760));
    assert.equal(sent.length, 1, 'nothing while drawing');
    // someone comes in meanwhile: they get the last package that was made
    sender.audience(2, true);
    await until(() => sent.length === 2);
    assert.equal(sent[1].p, first);
    sender.hold(false);
    await until(() => sent.length === 3);
    assert.ok(sent[2].p && sent[2].p !== first, 'the changed package, once, when the tab closes');
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    sender.look(1, 0);
    t.mock.timers.tick(1500);
    assert.equal(sent.length, 3, 'not after 1 s any more');
    t.mock.timers.tick(600);
    assert.deepEqual(sent[3], { v: 1, k: 'm', g: officeGaze(1, 0) }, 'the frame keeps its shape');
  } finally {
    sender.dispose();
    officeAnimation.setLength(0, 24);
    officeAnimation.setEnabled(0, false);
    officeAnimation.dispose();
  }
});

test('char-13: pasting onto one side turns 반대쪽에도 같이 off, says so after the paste message, and leaves the other side alone', () => {
  const doc: OfficePixelDoc = { kind: 'char', layers: { D: createOfficePixels(32, 48), U: createOfficePixels(32, 48), L: createOfficePixels(32, 48), R: createOfficePixels(32, 48) }, cur: 'D' };
  const editor = new OfficePixelEditor();
  editor.open(doc);
  editor.paste();
  assert.equal(editor.getState().message, '먼저 가져올 그림을 복사해 주세요.');
  editor.pointerDown(4, 4);
  editor.pointerUp();
  editor.copy();
  // what the screen does for 왼쪽에 (ui/OfficePixelPane.tsx pasteTo)
  editor.setPose('L');
  assert.equal(editor.getState().link, true);
  editor.toggleLink();
  editor.paste('‘반대쪽에도 같이’를 껐어요.');
  assert.match(editor.getState().message, /^붙여넣었어요\. .*‘반대쪽에도 같이’를 껐어요\.$/);
  assert.equal(editor.getState().link, false, 'not switched back on (the next stroke would overwrite the other side)');
  assert.ok(doc.layers.L.data.some((v) => v > 0));
  assert.ok(doc.layers.R.data.every((v) => v === 0), 'the right side is untouched');
  editor.paste();
  assert.equal(editor.getState().message, '붙여넣었어요. 되돌리기로 취소할 수 있어요.', 'no note, no extra words');
});
