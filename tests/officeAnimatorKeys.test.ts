/**
 * 동작 탭의 키 묶음과 단축키(v1.183.0, docs/superpowers/specs/2026-12-23-office-acting-design.md 6-1).
 * - 계산(domain/officeAnimation.ts): 여러 키 복사 · 붙여넣기 · 지우기 · 옮기기 · 칸 빼기. 한 번의 조작은 되돌리기 한 단계다.
 * - 키(domain/officeAnimatorKeys.ts): 어디에 포커스가 있을 때 무슨 키가 무슨 일인가.
 * - 화면(ui/OfficeAnimator.tsx · ui/OfficeTimeline.tsx)이 그 둘을 쓴다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { officeNarrow } from '../src/features/office/domain/officeWide.ts';
import type { OfficeFacing } from '../src/shared/officeLayout.ts';
import { OFFICE_ANIMATOR_HELP, officeAnimatorKey } from '../src/features/office/domain/officeAnimatorKeys.ts';
import type { OfficeAnimatorAct, OfficeAnimatorPlace } from '../src/features/office/domain/officeAnimatorKeys.ts';

const base = officeDefaultArt();
/** 번호로 알아보는 그림. */
const shade = (n: number): OfficePixels => { const px = createOfficePixels(32, 48); px.data.set([n, 0, 0, 255], 0); return px; };
const mark = (px: OfficePixels) => officeNarrow(px).data[0];
function fresh(keys: Record<number, number | null> = {}, length = 12, dir: OfficeFacing = 'D') {
  const store = new OfficeAnimationStore(null);
  store.setLength(1, length);
  for (const [at, n] of Object.entries(keys)) { if (n === null) store.blank(1, dir, Number(at)); else store.setPixels(1, dir, Number(at), shade(n)); }
  store.setLength(1, length);
  return store;
}
const keysOf = (store: OfficeAnimationStore, dir: OfficeFacing = 'D', index = 1) => store.keysIn(index, dir, 0, 47);
/** 한 번 되돌리면 처음과 같은가(그 사이의 조작이 한 단계였나). */
function oneStep(store: OfficeAnimationStore, act: () => void, index = 1) {
  const before = store.getState().slots[index];
  act();
  assert.notEqual(store.getState().slots[index], before, '무언가 바뀌었다');
  assert.ok(store.undo(index));
  const after = store.getState().slots[index];
  assert.deepEqual([after.length, after.tracks, !!after.automatic], [before.length, before.tracks, !!before.automatic], '되돌리기 한 번에 처음으로');
  assert.ok(store.redo(index));
}

test('구간의 키와 앞뒤의 키를 찾는다 — 지금 옷을 따라가는 숨쉬기도', () => {
  const store = fresh({ 0: 1, 4: null, 9: 3 });
  assert.deepEqual(store.keysIn(1, 'D', 0, 47), [0, 4, 9]);
  assert.deepEqual(store.keysIn(1, 'D', 1, 9), [4, 9]);
  assert.deepEqual(store.keysIn(1, 'D', 9, 1), [4, 9], '거꾸로 골라도 같다');
  assert.deepEqual(store.keysIn(1, 'U', 0, 47), []);
  assert.deepEqual([store.nextKey(1, 'D', 4, 1), store.nextKey(1, 'D', 4, -1), store.nextKey(1, 'D', 9, 1), store.nextKey(1, 'D', 0, -1)], [9, 0, null, null]);
  assert.equal(store.nextKey(0, 'D', 5, 1), 8, '숨쉬기의 저절로 만든 키');
  assert.deepEqual(store.keysIn(0, 'L', 0, 9), [0, 4, 8]);
});

test('여러 키를 복사하면 간격을 지켜 다른 방향에 붙고, 첫 칸은 보이는 그림 그대로다. 되돌리기는 한 번', () => {
  const store = fresh({ 0: 1, 4: 2, 6: null, 9: 4 });
  const clip = store.copyKeys(1, 'D', 2, 9, base)!;
  assert.deepEqual([clip.span, clip.keys.map((key) => [key.at, key.pixels && mark(key.pixels)])], [8, [[0, 1], [2, 2], [4, null], [7, 4]]]);
  store.setPixels(1, 'U', 6, shade(9));
  store.setPixels(1, 'U', 20, shade(8));
  let dropped = -1;
  oneStep(store, () => { dropped = store.pasteKeys(1, 'U', 5, clip, base); });
  assert.equal(dropped, 0);
  assert.deepEqual(keysOf(store, 'U'), [5, 7, 9, 12, 20], '붙인 길이 안에 있던 키(6)는 새것으로 바뀌고 밖의 키(20)는 남는다');
  assert.equal(mark(store.pixels(1, 'U', 7, base)), 2);
  assert.deepEqual(keysOf(store), [0, 4, 6, 9], '복사한 쪽은 그대로');
  // 복사한 그림을 뒤에 고쳐도 붙인 것은 달라지지 않는다(그림을 나눠 갖지 않는다)
  clip.keys[1].pixels!.data.fill(77);
  assert.equal(mark(store.pixels(1, 'U', 7, base)), 2);
});

test('키가 아닌 칸 하나를 복사하면 그 칸에 보이는 그림이 키 하나로 붙는다. 길이 밖은 복사하지 않는다', () => {
  const store = fresh({ 0: 5 });
  const clip = store.copyKeys(1, 'D', 3, 3, base)!;
  assert.deepEqual([clip.span, clip.keys.length, mark(clip.keys[0].pixels!)], [1, 1, 5]);
  assert.equal(store.copyKeys(1, 'D', 12, 14, base), null);
  assert.equal(store.copyKeys(1, 'D', 8, 30, base)!.span, 4, '고른 끝이 길이를 넘으면 길이까지만');
  // 아무 키도 없는 방향은 서 있는 그림이 담긴다
  assert.deepEqual(officeNarrow(store.copyKeys(1, 'L', 0, 0, base)!.keys[0].pixels!), base.L);
});

test('48칸을 넘는 키는 붙이지 않고 몇 개인지 알린다', () => {
  const store = fresh({ 0: 1, 2: 2, 4: 3 });
  const clip = store.copyKeys(1, 'D', 0, 4, base)!;
  assert.equal(store.pasteKeys(1, 'R', 45, clip, base), 1);
  assert.deepEqual(keysOf(store, 'R'), [45, 47]);
  assert.equal(store.getState().slots[1].length, 48);
});

test('여러 키를 지워도 되돌리기는 한 번이고, 지울 키가 없으면 기록하지 않는다', () => {
  const store = fresh({ 0: 1, 4: 2, 6: null, 9: 4 });
  oneStep(store, () => { assert.equal(store.removeKeys(1, 'D', [4, 5, 6], base), 2); });
  assert.deepEqual(keysOf(store), [0, 9]);
  assert.equal(store.getState().slots[1].length, 12, '길이는 그대로');
  const before = store.getState().slots[1];
  assert.equal(store.removeKeys(1, 'D', [3], base), 0);
  assert.equal(store.getState().slots[1], before);
});

test('키 옮기기: 0칸과 47칸에서 멈추고, 묶음의 간격은 줄지 않으며, 겹친 키는 새것으로 바뀐다', () => {
  const store = fresh({ 1: 1, 4: 2, 6: 3 });
  oneStep(store, () => { assert.equal(store.moveKeys(1, 'D', [1, 4], 2, base), 2); });
  assert.deepEqual(keysOf(store), [3, 6]);
  assert.deepEqual([mark(store.pixels(1, 'D', 3, base)), mark(store.pixels(1, 'D', 6, base))], [1, 2], '6칸에 있던 것은 옮겨 온 키로');
  assert.equal(store.moveKeys(1, 'D', [3, 6], -10, base), -3, '0칸에서 멈춘다');
  assert.deepEqual(keysOf(store), [0, 3]);
  assert.equal(store.moveKeys(1, 'D', [0, 3], 60, base), 44, '47칸에서 멈춘다');
  assert.deepEqual([keysOf(store), store.getState().slots[1].length], [[44, 47], 48], '길이가 따라 늘어난다');
  const before = store.getState().slots[1];
  assert.equal(store.moveKeys(1, 'D', [44, 47], 1, base), 0);
  assert.equal(store.moveKeys(1, 'D', [10], 1, base), 0, '키가 아닌 칸은 옮길 것이 없다');
  assert.equal(store.getState().slots[1], before, '바뀐 것이 없으면 기록하지 않는다');
});

test('Alt+방향키로 이어서 옮기면 한 번에 옮긴 것과 같다: 지나간 칸의 키는 그대로 있고 되돌리기도 한 번이다', () => {
  const store = fresh({ 1: 1, 3: 2, 4: 3, 6: 4 });
  const nudge = (at: number, by: number, run = true) => store.moveKeys(1, 'D', [at], by, base, run);
  oneStep(store, () => {
    assert.equal(nudge(1, 1, false), 1);
    for (let at = 2; at < 5; at++) assert.equal(nudge(at, 1), 1);
    assert.deepEqual([keysOf(store), mark(store.pixels(1, 'D', 5, base))], [[3, 4, 5, 6], 1]);
    // 다른 키 위에 멈추면 새것이 자리를 차지하고, 더 가면 그 키가 돌아온다
    assert.equal(nudge(5, 1), 1);
    assert.deepEqual([keysOf(store), mark(store.pixels(1, 'D', 6, base))], [[3, 4, 6], 1]);
    assert.equal(nudge(6, 1), 1);
    assert.deepEqual([keysOf(store), mark(store.pixels(1, 'D', 6, base))], [[3, 4, 6, 7], 4]);
  });
  // 끝까지 갔다가 처음 자리로 돌아오면 길이도 처음 그대로다
  const before = store.getState().slots[1];
  store.moveKeys(1, 'D', [7], 1, base);
  assert.equal(nudge(8, 60), 39);
  assert.equal(nudge(47, 1), 0);
  assert.equal(nudge(47, -40), -40);
  assert.equal(store.getState().slots[1], before);
  assert.equal(nudge(7, 1), 1);
  assert.deepEqual(keysOf(store), [3, 4, 6, 8]);
  // 그 사이에 다른 일을 했으면 새로 시작한다
  store.removeKeys(1, 'D', [3], base);
  oneStep(store, () => { assert.equal(nudge(8, -1), -1); });
  assert.deepEqual(keysOf(store), [4, 6, 7]);
});

test('처음의 숨쉬기(지금 옷을 따라가는 것)를 옮기거나 지우면 보통 동작으로 굳고 다른 방향의 키가 그대로 남는다', () => {
  const store = new OfficeAnimationStore(null);
  const was = store.pixels(0, 'L', 8, base);
  oneStep(store, () => { assert.equal(store.moveKeys(0, 'D', [4], 1, base), 1); }, 0);
  assert.equal(store.getState().slots[0].automatic, false);
  assert.deepEqual(keysOf(store, 'D', 0), [0, 5, 8, 14, 18, 22]);
  assert.deepEqual(keysOf(store, 'L', 0), [0, 4, 8, 14, 18, 22]);
  assert.deepEqual(store.pixels(0, 'L', 8, base), was);
  assert.equal(store.removeKeys(0, 'U', [22], base), 1);
  assert.deepEqual(keysOf(store, 'U', 0), [0, 4, 8, 14, 18]);
});

test('칸 빼기는 칸 늘리기(F5)의 반대다 — 가운데 · 끝 칸 · 끝에 키가 있을 때 모두 처음으로 돌아온다', () => {
  for (const [keys, at] of [[{ 0: 1, 5: 2 }, 2], [{ 0: 1, 5: 2 }, 11], [{ 0: 1, 11: 2 }, 3], [{ 0: 1, 1: 2 }, 0]] as const) {
    const store = fresh({ ...keys });
    const before = store.getState().slots[1];
    assert.equal(store.hold(1, 'D', at), true);
    assert.equal(store.pull(1, 'D', at + 1), true);
    const after = store.getState().slots[1];
    assert.deepEqual([after.length, after.tracks], [before.length, before.tracks], JSON.stringify(keys) + ' @' + at);
  }
});

test('칸 빼기: 키가 있는 칸이면 그 키는 남고 뒤가 당겨지며, 바로 뒤도 키면 뒤의 키가 자리를 차지한다', () => {
  const store = fresh({ 2: 1, 6: 2, 7: 3 });
  oneStep(store, () => { assert.equal(store.pull(1, 'D', 2), true); });
  assert.deepEqual(keysOf(store), [2, 5, 6]);
  assert.equal(store.pull(1, 'D', 5), true);
  assert.deepEqual([keysOf(store), mark(store.pixels(1, 'D', 5, base))], [[2, 5], 3]);
  // 끝 칸을 빼면 길이가 준다. 다른 방향의 키가 끝 칸에 있으면 길이는 그대로다(그 키가 보이지 않게 되지 않도록).
  assert.equal(store.pull(1, 'D', 11), true);
  assert.equal(store.getState().slots[1].length, 11);
  store.setPixels(1, 'U', 10, shade(7));
  const before = store.getState().slots[1];
  assert.equal(store.pull(1, 'D', 10), false);
  // 뒤에 당길 키가 없는 칸, 길이 밖, 한 칸짜리 동작에서는 아무것도 하지 않는다
  assert.equal(store.pull(1, 'D', 8), false);
  assert.equal(store.pull(1, 'D', 30), false);
  assert.equal(store.getState().slots[1], before);
  const single = fresh({ 0: 1 }, 1);
  assert.equal(single.pull(1, 'D', 0), false);
  // 길이를 줄여 가려 둔 키는 당겨져 되살아나지 않는다
  const trimmed = fresh({ 0: 1, 4: 2, 9: 3 });
  trimmed.setLength(1, 8);
  assert.equal(trimmed.pull(1, 'D', 2), true);
  assert.equal(trimmed.pull(1, 'D', 1), true);
  assert.deepEqual([keysOf(trimmed), trimmed.getState().slots[1].length], [[0, 2], 8]);
  trimmed.setLength(1, 12);
  assert.deepEqual(keysOf(trimmed), [0, 2, 9], '다시 늘리면 제자리에 있다');
});

// ─── 키 ───

const press = (code: string, chord = '', repeat = false) => ({
  code, ctrlKey: chord.includes('C'), altKey: chord.includes('A'), shiftKey: chord.includes('S'), metaKey: chord.includes('M'), repeat,
});
const ALL: readonly [string, string, OfficeAnimatorAct][] = [
  ['Comma', '', 'prev'], ['Period', '', 'next'], ['Comma', 'S', 'prevKey'], ['Period', 'S', 'nextKey'],
  ['Home', '', 'first'], ['End', '', 'last'],
  ['F5', '', 'hold'], ['F6', '', 'key'], ['F7', '', 'blank'], ['F5', 'S', 'pull'], ['F6', 'S', 'remove'],
  ['KeyC', 'A', 'copy'], ['KeyX', 'A', 'cut'], ['KeyV', 'A', 'paste'],
  ['ArrowLeft', 'A', 'left'], ['ArrowRight', 'A', 'right'],
  ['KeyZ', 'C', 'undo'], ['KeyZ', 'CS', 'redo'], ['KeyY', 'C', 'redo'], ['KeyZ', 'M', 'undo'],
];

test('단축키: 그림판 위에서도 시간 줄에서도 같은 일을 한다', () => {
  for (const place of ['board', 'time', 'other'] as OfficeAnimatorPlace[]) for (const on of [null, 'button'] as const) {
    for (const [code, chord, act] of ALL) assert.equal(officeAnimatorKey(press(code, chord), place, on), act, place + ' ' + chord + code);
  }
});

test('단축키: 그림판 위의 Ctrl+C · X · V · Delete · 방향키는 점의 것이고, 시간 줄에서는 키의 것이다', () => {
  for (const [code, act] of [['KeyC', 'copy'], ['KeyX', 'cut'], ['KeyV', 'paste']] as const) {
    assert.equal(officeAnimatorKey(press(code, 'C'), 'board'), null);
    assert.equal(officeAnimatorKey(press(code, 'C'), 'time'), act);
    assert.equal(officeAnimatorKey(press(code, 'C'), 'other'), act, '전처럼 그림판 밖이면 된다');
    assert.equal(officeAnimatorKey(press(code, 'C'), 'board', 'slider'), null, '그림판의 색 막대 위에서도 점의 것');
    assert.equal(officeAnimatorKey(press(code), 'time'), null, '글자만 누르면 도구의 것');
    assert.equal(officeAnimatorKey(press(code, 'CS'), 'time'), null);
  }
  assert.equal(officeAnimatorKey(press('Delete'), 'time'), 'remove');
  for (const place of ['board', 'other'] as const) assert.equal(officeAnimatorKey(press('Delete'), place), null, place);
  assert.equal(officeAnimatorKey(press('Delete'), 'time', 'slider'), null, '길이 막대 위에서는 키를 지우지 않는다');
  assert.equal(officeAnimatorKey(press('ArrowLeft'), 'board'), null);
  assert.equal(officeAnimatorKey(press('ArrowLeft'), 'time'), null, '방향키만은 시간 줄 막대가 스스로 쓴다');
});

test('단축키: 글을 적는 칸에서는 하나도 듣지 않는다(F5~F7 은 화면이 새로 고쳐지지 않게 삼키기만)', () => {
  for (const [code, chord] of ALL) {
    assert.equal(officeAnimatorKey(press(code, chord), 'text'), /^F[567]$/.test(code) ? 'swallow' : null, chord + code);
  }
  assert.equal(officeAnimatorKey(press('Space'), 'text'), null);
  assert.equal(officeAnimatorKey(press('Space', '', true), 'board'), 'swallow', '누르고 있어도 재생이 켜졌다 꺼졌다 하지 않는다');
  assert.equal(officeAnimatorKey(press('Delete'), 'text'), null);
});

test('단축키: 다른 막대(색 · 길이)의 Home · End 는 그 막대의 것이고, Space 는 단추 위에서 단추의 것이다', () => {
  for (const place of ['board', 'time', 'other'] as const) {
    assert.equal(officeAnimatorKey(press('Home'), place, 'slider'), null);
    assert.equal(officeAnimatorKey(press('End'), place, 'slider'), null);
    assert.equal(officeAnimatorKey(press('Comma'), place, 'slider'), 'prev');
    assert.equal(officeAnimatorKey(press('Space'), place, 'button'), null);
    assert.equal(officeAnimatorKey(press('Space'), place, 'slider'), 'play', '색을 고른 바로 뒤에도 재생된다');
  }
  for (const place of ['board', 'time', 'other'] as const) assert.equal(officeAnimatorKey(press('Space'), place), 'play', place);
});

test('단축키: 겹쳐 누른 것은 받지 않고, 누르고 있어도 복사 · 자르기 · 붙여넣기 · 지우기는 한 번만 한다', () => {
  for (const [code, chord] of [['KeyC', 'CA'], ['Comma', 'C'], ['Comma', 'A'], ['Home', 'C'], ['F5', 'C'], ['F6', 'A'], ['ArrowLeft', 'CA'], ['KeyZ', 'CA'], ['KeyY', 'CS'], ['Space', 'S']]) {
    assert.equal(officeAnimatorKey(press(code, chord), 'time'), null, chord + code);
  }
  for (const [code, chord] of [['KeyC', 'A'], ['KeyX', 'A'], ['KeyV', 'A'], ['F6', 'S'], ['Delete', '']]) {
    assert.equal(officeAnimatorKey(press(code, chord, true), 'time'), 'swallow', chord + code);
  }
  for (const [code, chord, act] of [['Comma', '', 'prev'], ['F5', '', 'hold'], ['F5', 'S', 'pull'], ['ArrowLeft', 'A', 'left']] as const) {
    assert.equal(officeAnimatorKey(press(code, chord, true), 'time'), act, '훑기 · 늘리기 · 옮기기는 누르고 있으면 이어진다');
  }
});

test('동작 탭: 키는 한 함수로만 가르고, 들은 키는 편집기 밖으로 새지 않으며, ? 의 표가 모든 키를 담는다', () => {
  const read = (path: string) => readFileSync(new URL('../src/features/office/' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const animator = read('ui/OfficeAnimator.tsx');
  assert.match(animator, /const act = officeAnimatorKey\(event\.nativeEvent, \.\.\.placeOf\(event\.target as HTMLElement\)\);\n\s*if \(!act\) return;\n\s*event\.preventDefault\(\);\n\s*if \(act === 'swallow'\) return;\n\s*event\.stopPropagation\(\);/);
  assert.doesNotMatch(animator, /event\.code/, '키 이름을 화면이 따로 보지 않는다');
  assert.match(animator, /OFFICE_ANIMATOR_HELP\.map/);
  const words = OFFICE_ANIMATOR_HELP.map((row) => row.keys).join(' ');
  for (const key of [',', '.', 'Home', 'End', 'F5', 'F6', 'F7', 'Shift+F5', 'Shift+F6', 'Alt+C', 'Alt+X', 'Alt+V', 'Alt+←', 'Alt+→', 'Space', 'Ctrl+Z']) assert.ok(words.includes(key), key);
  // 고른 키를 끌 때만 옮긴다: 고르지 않은 칸에서 끌면 전처럼 훑는다
  const line = read('ui/OfficeTimeline.tsx');
  assert.match(line, /const grab = picked && !event\.shiftKey && inside\(picked, at\) && isKey\(at\)/);
});
