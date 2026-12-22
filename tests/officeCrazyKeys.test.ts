// 조작과 이 PC 의 것: 키 → 입력, 키의 주인, 인터넷으로 했다면 나갔을 수, 저장된 값 읽기.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CrazyKeys, crazyOwnsKey, crazyPlayKey } from '../src/features/office/crazy/crazyKeys.ts';
import { CrazyNet } from '../src/features/office/crazy/crazyNet.ts';
import { CRAZY_PREFS, flipSound, moveCrazyPrefs, readCrazyPrefs } from '../src/features/office/crazy/crazyPrefs.ts';
import { IDLE } from './helpers/crazyMatch.ts';

test('혼자면 WASD 와 방향키가 모두 내 것이고, 둘이면 왼쪽과 오른쪽으로 갈린다', () => {
  const solo = new CrazyKeys(1);
  assert.equal(solo.down('ArrowLeft'), true);
  assert.equal(solo.input(0).dir, 3);
  solo.up('ArrowLeft');
  solo.down('KeyD');
  assert.equal(solo.input(0).dir, 4);
  assert.equal(solo.down('Slash'), false); // 혼자일 때는 게임 키가 아니다
  assert.equal(solo.down('ShiftLeft'), false);

  const duo = new CrazyKeys(2);
  for (const code of ['KeyD', 'Space', 'KeyE', 'KeyQ']) duo.down(code);
  assert.deepEqual([duo.input(0), duo.input(1)], [{ dir: 4, alt: 0, drop: true, toss: true, use: true }, IDLE]);
  duo.clear();
  for (const code of ['ArrowUp', 'Slash', 'Period', 'Comma']) duo.down(code);
  assert.deepEqual([duo.input(0), duo.input(1)], [IDLE, { dir: 1, alt: 0, drop: true, toss: true, use: true }]);
});

test('마지막에 누른 방향이 이기고, 떼면 앞의 방향으로 돌아온다. 함께 누르고 있는 앞의 방향은 alt 다', () => {
  const keys = new CrazyKeys(1), way = () => { const { dir, alt } = keys.input(0); return [dir, alt]; };
  keys.down('KeyW'); keys.down('KeyD');
  assert.deepEqual(way(), [4, 1]);
  keys.down('KeyD'); // 누르고 있어 되풀이된 것은 차례를 바꾸지 않는다
  keys.down('KeyS');
  assert.deepEqual(way(), [2, 4]);
  keys.up('KeyS'); keys.up('KeyD');
  assert.deepEqual(way(), [1, 0]);
  keys.down('KeyS'); // 마주 보는 방향은 alt 로 주지 않는다 — 막힌 벽 앞에서 왔다 갔다 떨린다
  assert.deepEqual(way(), [2, 0]);
});

test('창을 떠났다 오면(clear) 아무것도 눌리지 않은 것이다', () => {
  const keys = new CrazyKeys(1);
  keys.down('KeyD'); keys.down('Space'); keys.down('KeyE');
  keys.clear();
  assert.deepEqual(keys.input(0), IDLE);
  keys.up('KeyD');
  assert.deepEqual(keys.input(0), IDLE);
});

test('두 틱 사이에 톡 치고 뗀 키도 한 번은 들린다', () => {
  const keys = new CrazyKeys(1);
  keys.down('Space'); keys.up('Space');
  assert.equal(keys.input(0).drop, true);
  assert.equal(keys.input(0).drop, false);
});

test('키의 주인: 마우스로 만진 막대 · 단추에 포커스가 남아 있으면 판의 것, 키보드로 고른 것이면 그것의 것이다', () => {
  const slider = { tagName: 'INPUT', type: 'range' }, button = { tagName: 'BUTTON' }, text = { tagName: 'INPUT', type: 'text' };
  for (const code of ['ArrowLeft', 'Space', 'KeyD']) {
    assert.equal(crazyOwnsKey(code, slider, false), true);
    assert.equal(crazyOwnsKey(code, button, false), true);
    assert.equal(crazyOwnsKey(code, text, false), false);
    assert.equal(crazyOwnsKey(code, null, true), true);
  }
  assert.deepEqual([crazyOwnsKey('ArrowLeft', slider, true), crazyOwnsKey('KeyD', slider, true)], [false, true]);
  assert.deepEqual([crazyOwnsKey('Space', button, true), crazyOwnsKey('ArrowLeft', button, true)], [false, true]);
});

test('판의 키: 도는 판에서 Tab 은 어디로도 옮겨 가지 않는다 — 단추로 가면 다음 풍선 키가 그 단추를 누른다. 멈추거나 끝나면 단추를 고른다', () => {
  for (const phase of ['ready', 'play'] as const) for (const watching of [false, true]) assert.equal(crazyPlayKey('Tab', phase, watching), 'stay');
  for (const phase of ['paused', 'over'] as const) assert.equal(crazyPlayKey('Tab', phase, false), null);
});

test('판의 키: Esc 는 멈춤이고 끝난 뒤에는 방으로, V 는 각도, F 는 구경할 때만 빨리 감기, Enter 는 끝난 뒤에만 방으로. 멈춘 동안에는 걷는 키를 받지 않는다', () => {
  const phases = ['ready', 'play', 'paused', 'over'] as const, all = (code: string, watching = false) => phases.map((phase) => crazyPlayKey(code, phase, watching));
  assert.deepEqual(all('Escape'), ['hold', 'hold', 'hold', 'room']);
  assert.deepEqual(all('KeyV'), ['angle', 'angle', 'angle', 'angle']);
  assert.deepEqual(all('Enter'), ['board', 'board', null, 'room']);
  assert.deepEqual(all('KeyD'), ['board', 'board', null, 'board']);
  assert.deepEqual([crazyPlayKey('KeyF', 'play', true), crazyPlayKey('KeyF', 'play', false)], ['fast', 'board']);
});

test('인터넷으로 했다면: 사람마다 바뀐 입력을 세어 1초 · 1분의 가장 많은 수와 하루에 할 수 있는 시간을 준다', () => {
  const quick = new CrazyNet();
  for (let tick = 1; tick <= 9; tick++) { quick.note(tick, 0, { ...IDLE, drop: tick % 2 === 1 }); quick.note(tick, 1, IDLE); }
  assert.deepEqual(quick.report(), { second: 9, minute: 9, minutesPerDay: null }); // 10초는 해 봐야 빠르기를 안다

  const steady = new CrazyNet();
  for (let tick = 1; tick <= 7200; tick++) steady.note(tick, 0, { ...IDLE, drop: Math.ceil(tick / 30) % 2 === 1 });
  // 2분 동안 0.5초에 한 번: 1분에 120번. 여덟이 하면 한 번이 8건으로 세어지고 하루 몫은 PC 마다 60,000건이다.
  assert.deepEqual(steady.report(), { second: 2, minute: 120, minutesPerDay: 60000 / (120 * 8) });
});

test('처음 값이 바뀐 뒤: 예전에 바꿔 둔 조절판은 처음 값으로 돌아가고, 각도 · 소리 · 펴 둔 것은 그대로 옮긴다', () => {
  const old = JSON.stringify({ tune: { ...CRAZY_PREFS.tune, walk: 9, fuse: 1 }, angle: 'b', volume: 0.6, muted: true, panel: true });
  assert.deepEqual(moveCrazyPrefs(null, old), { ...CRAZY_PREFS, angle: 'b', volume: 0.6, muted: true, panel: true });
  // 새로 남긴 것이 있으면 그것만 본다.
  const saved = JSON.stringify({ ...CRAZY_PREFS, tune: { ...CRAZY_PREFS.tune, walk: 5 } });
  assert.deepEqual(moveCrazyPrefs(saved, old), { ...CRAZY_PREFS, tune: { ...CRAZY_PREFS.tune, walk: 5 } });
  assert.deepEqual(moveCrazyPrefs(null, null), CRAZY_PREFS);
});

test('소리 단추: 켰는데 들리지 않는 일이 없다 — 크기를 0 으로 내려 두었으면 처음 크기로 켜진다', () => {
  assert.deepEqual(flipSound({ ...CRAZY_PREFS, volume: 0, muted: true }), CRAZY_PREFS);
  assert.deepEqual(flipSound({ ...CRAZY_PREFS, volume: 0.6, muted: true }), { ...CRAZY_PREFS, volume: 0.6 });
  assert.deepEqual(flipSound({ ...CRAZY_PREFS, volume: 0.6 }), { ...CRAZY_PREFS, volume: 0.6, muted: true });
  assert.equal(readCrazyPrefs('{"volume":0,"muted":false}').muted, true); // 그렇게 남아 있던 것도 꺼진 것으로 보인다
});

test('이 PC 에 남긴 값이 없거나 깨져 있으면 처음 값이고, 성한 것만 살린다', () => {
  assert.deepEqual(readCrazyPrefs(null), CRAZY_PREFS);
  assert.deepEqual(readCrazyPrefs('{깨짐'), CRAZY_PREFS);
  assert.deepEqual(readCrazyPrefs('[]'), CRAZY_PREFS);
  const read = readCrazyPrefs(JSON.stringify({ tune: { fuse: 2.5, walk: '빠름', 모르는것: 1 }, angle: 'c', volume: 7, muted: true }));
  assert.deepEqual(read, { ...CRAZY_PREFS, tune: { ...CRAZY_PREFS.tune, fuse: 2.5 }, muted: true });
  assert.equal(readCrazyPrefs(JSON.stringify({ angle: 'b', volume: 0.4 })).angle, 'b');
  assert.deepEqual([CRAZY_PREFS.panel, readCrazyPrefs('{"panel":true}').panel, readCrazyPrefs('{"panel":1}').panel], [false, true, false]);
});
