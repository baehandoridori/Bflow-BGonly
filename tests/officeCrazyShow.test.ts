// '미친놈들 아케이드' 인터넷 판의 화면: 늦게 온 키 때문에 고쳐 돌린 판을 보기 좋게 다듬는 셈(online/crazyShow.ts). 이미 보인 일을 두 번 보이지 않는지,
// 고쳐 돌린 사이에 생긴 일을 빠뜨리지 않는지, 남이 갇힌 것과 이겼다는 말을 서두르지 않는지를 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CrazyShow } from '../src/features/office/crazy/online/crazyShow.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import type { CrazyEvent, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';

/** 둘이 하는 판. 0 번이 나다. */
function table() {
  const match = createCrazyMatch({ seed: 3, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE }, players: [0, 1].map(() => ({ team: 0 as const, kit: 'none' as const })) }), show = new CrazyShow(match, (seat) => seat === 0);
  /** 한 틱을 넘긴다. 규칙은 돌리지 않고 판만 바꾼다. */
  const step = (events: CrazyEvent[] = [], over = false) => { match.tick++; return show.stepped(match, events, over ? match.over : null); };
  return { match, show, step, wait: (ticks: number) => Array.from({ length: ticks }, () => step()).flat() };
}
const drop = (seat: number, x = 3, z = 3) => ({ t: 'drop', seat, x, z }) as CrazyEvent;
const caught = (seat: number) => ({ t: 'caught', seat, by: 0, x: 3, z: 3 }) as unknown as CrazyEvent;
const at = (match: CrazyMatch, back: number, event: CrazyEvent) => ({ tick: match.tick - back, event });

test('보인 일은 고쳐 돌린 판에 다시 나와도 다시 보이지 않고, 새로 생긴 일은 다음 틱에 한 번 보인다', () => {
  const { match, show, step, wait } = table();
  wait(60);
  assert.deepEqual(step([drop(0)]), [drop(0)]);
  wait(3);
  show.mended(match, [at(match, 4, drop(0)), at(match, 2, drop(1, 5, 5))]);
  assert.deepEqual(step(), [drop(1, 5, 5)]);
  show.mended(match, [at(match, 6, drop(0)), at(match, 4, drop(1, 5, 5))]);
  assert.deepEqual(step(), []);
  // 같은 사람이 같은 자리에 두 번 놓은 것은 두 번이다.
  show.mended(match, [at(match, 7, drop(0)), at(match, 1, drop(0)), at(match, 5, drop(1, 5, 5))]);
  assert.deepEqual(step(), [drop(0)]);
  // 너무 오래된 일은 이제 와서 보이지 않는다.
  show.mended(match, [at(match, 50, drop(1, 7, 7))]);
  assert.deepEqual(step(), []);
});

test('내가 갇힌 것은 바로, 남이 갇힌 것은 조금 뒤에 보인다. 그 사이에 피했으면 없던 일이다', () => {
  const { match, show, step, wait } = table(), trap = (seat: number) => { match.tick++; Object.assign(match.players[seat], { state: 'caught', caughtAt: match.tick }); return show.stepped(match, [caught(seat)], null); };
  wait(30);
  assert.deepEqual(trap(0), [caught(0)]);
  assert.equal(show.shown.players[0].state, 'caught');
  assert.deepEqual(trap(1), []);
  assert.equal(show.shown.players[1].state, 'on', '아직은 걷는 모습이다');
  assert.deepEqual(wait(7), []);
  assert.deepEqual(step(), [caught(1)]);
  assert.equal(show.shown.players[1].state, 'caught');
  // 마지막에 피한 키가 늦게 왔다.
  match.players[1].state = 'on'; wait(60);
  trap(1); wait(3);
  match.players[1].state = 'on'; show.mended(match, []);
  assert.deepEqual(wait(20), []);
  assert.deepEqual([...trap(1), ...wait(8)], [caught(1)], '그 뒤에 정말 갇히면 보인다');
});

test('조금 어긋난 자리는 천천히 따라가고, 멀리 어긋났으면 바로 옮긴다. 규칙의 판은 건드리지 않는다', () => {
  const { match, show, step, wait } = table(), p = match.players[1], x = p.x;
  wait(5);
  p.x = x + 0.5; show.mended(match, []);
  assert.equal(show.shown.players[1].x, x, '고친 순간에는 그대로다');
  step();
  assert.ok(show.shown.players[1].x > x && show.shown.players[1].x < p.x);
  wait(30);
  assert.ok(Math.abs(show.shown.players[1].x - p.x) < 0.001);
  p.x += 3; show.mended(match, []);
  assert.equal(show.shown.players[1].x, p.x);
  assert.equal(match.players[1].x, x + 3.5);
});

test('이겼다는 말은 끝이 확정된 뒤에 한 번만 한다', () => {
  const { match, show, step, wait } = table();
  wait(10);
  match.over = { at: match.tick, winner: 0 };
  assert.deepEqual(step([{ t: 'over', winner: 0 }]), []);
  assert.equal(show.shown.over, null, '아직은 끝난 모습이 아니다');
  assert.deepEqual(step([], true), [{ t: 'over', winner: 0 }]);
  assert.deepEqual(show.shown.over, match.over);
  assert.deepEqual(step([], true), []);
});
