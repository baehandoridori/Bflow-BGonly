import assert from 'node:assert/strict';
import test from 'node:test';
import { CrazySound } from '../src/features/office/crazy/crazySound.ts';
import { CRAZY_TOOTS } from '../src/features/office/crazy/crazyStyles.ts';
import type { CrazyEvent, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena } from './helpers/crazyMatch.ts';

/** 소리를 내는 대신 무엇을 냈는지 적는다. */
const listen = (toots: readonly number[]) => {
  const said: string[] = [], sound = new CrazySound();
  const note = (name: string) => (...args: number[]) => { said.push(name === 'toot' ? `${name} ${args.join(' ')}` : name); };
  Object.assign(sound, { ctx: { state: 'running' }, level: 1, toots, toot: note('toot'), slow: note('slow'), wake: () => undefined });
  return { said, hear: (match: CrazyMatch, events: readonly CrazyEvent[]) => { said.length = 0; sound.hear(match, events, []); return [...said]; } };
};
const boom = (seat: number, reach: number): CrazyEvent => ({ t: 'boom', seat, x: 3, z: 3, reach, arms: [1, 1, 1, 1] });

test('터지는 소리는 터뜨린 사람의 것이다: 한 틱에 소리마다 한 번, 그 소리 가운데 가장 긴 방귀로', () => {
  const match = arena(4), { hear } = listen([3, 0, 3, 1]);
  assert.equal(CRAZY_TOOTS.length, 4);
  assert.deepEqual(hear(match, [boom(0, 3), boom(1, 2), boom(2, 6), boom(1, 5)]), ['toot 3 6', 'toot 0 5']);
  assert.deepEqual(hear(match, [boom(3, 4)]), ['toot 1 4']);
  // 창문으로 뀌는 방귀도 그 사람의 소리다. 고르지 않은 자리는 부우욱이다.
  assert.deepEqual(hear(match, [{ t: 'puff', seat: 2, x: 4, len: 5 }]), ['toot 3 4']);
  assert.deepEqual(listen([]).hear(match, [boom(2, 3)]), ['toot 1 3']);
});

test('산데비스탄이 켜질 때와 풀릴 때 한 번씩 소리가 바뀐다. 갇혀서 풀려도 그렇다', () => {
  const match = arena(2), { hear } = listen([1, 1]);
  assert.deepEqual(hear(match, []), []);
  match.players[1].sandeUntil = match.tick + 100;
  assert.deepEqual(hear(match, [{ t: 'sande', seat: 1 }]), ['slow']);
  match.tick += 50;
  assert.deepEqual(hear(match, []), []);
  match.tick += 50;
  assert.deepEqual(hear(match, []), ['slow']);
  match.tick += 1;
  assert.deepEqual(hear(match, []), []);
  match.players[1].sandeUntil = match.tick + 100;
  assert.deepEqual(hear(match, []), ['slow']);
  match.players[1].sandeUntil = 0;
  assert.deepEqual(hear(match, []), ['slow']);
});

test('판이 끝나는 소리는 이김 · 짐 · 비김이 저마다 다르다', () => {
  const match = arena(2), sound = new CrazySound(), chimes: string[] = [];
  Object.assign(sound, { ctx: { state: 'running' }, level: 1, chime: (notes: number[]) => { chimes.push(notes.join()); } });
  for (const winner of [match.players[0].team, match.players[1].team, -1]) sound.hear(match, [{ t: 'over', winner }], [0]);
  assert.equal(new Set(chimes).size, 3);
});
