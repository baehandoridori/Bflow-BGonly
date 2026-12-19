/**
 * 게임방 규칙 쪽 점검 고침(club 갈래):
 *  - play-12: 얼음땡 승패는 결과 글의 앞머리가 아니라 값(winner)으로 정한다. 통로의 결과 번호는 1 · 2 그대로이고 결과 글은 모두가 같은 번호로 만든다.
 *  - play-13: 얼음땡 대기실은 술래를 누가 정하는지 알린다(v1.170.0 부터 방장이 방장 · 무작위 · 한 사람 지정으로 고른다 — 결정 8).
 *  - club-11: '연습 상대와 바로 시작'의 사람 수는 그대로이고, 그 수를 한 곳(practicePlayers)에서 정해 단추와 판이 같은 수를 쓴다.
 *  - club-05: 방을 떠나는 단추의 이름은 방장이면 '방 닫기', 아니면 '방 나가기' 하나다.
 *  - club-12: 치이카와사이드의 '한 번 더 누르면' 상태는 수 · 단계 · 고른 카드가 바뀌면 풀린다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CLUB_CHAT_NOTE, changeRoom, gameNotes, games, leaveWord, newRoom, practicePlayers, resultText } from '../src/features/office/club/clubRules.ts';
import type { ClubGame, Member, RoomCommand } from '../src/features/office/club/clubRules.ts';
import { ICE, OUT, freeze, freezeOutcome, freezeResult, spawn } from '../src/features/office/club/freezeGame.ts';
import { createRegicide, regicideArmed } from '../src/features/office/cards/regicide.ts';

const a: Member = { id: 'a', name: '방장', bot: false }, b: Member = { id: 'b', name: '동료', bot: false };
const group = (...xs: number[]) => xs.map((x, i) => spawn({ x, z: 6 }, i));

test('play-12: 이긴 쪽은 결과를 만든 곳이 값으로 준다 — 글은 예전과 같다', () => {
  const pair = group(2, 7);
  assert.equal(freezeOutcome(pair, 1), null, '아직 진행 중');
  assert.deepEqual(freezeOutcome(pair, 0), { winner: 'runners', text: freezeResult(pair, 0) });
  assert.match(freezeResult(pair, 0), /^도망자 승리! 1명이/);
  freeze(pair[1], 10);
  assert.equal(pair[1].status, ICE);
  assert.equal(freezeOutcome(pair, 55_000)?.winner, 'hunter', '모두 얼면 술래가 이긴다');
  const out = group(2, 7, 9);
  out[1].status = OUT; out[2].status = OUT;
  assert.deepEqual(freezeOutcome(out, 30_000), { winner: 'hunter', text: '술래 승리! 도망자를 모두 잡았어요.' });
});

test('play-12: 끝내기는 이긴 쪽 값으로만 — 결과 번호는 1 · 2, 글은 그 번호로 모두가 같게 만든다', () => {
  const room = newRoom({ type: 'create', game: 'freeze', title: '술래잡기', max: 2 }, a);
  const joined = changeRoom(room, { type: 'join' }, b)!;
  const playing = changeRoom(joined, { type: 'start' }, a)!;
  for (const [winner, code] of [['hunter', 1], ['runners', 2]] as const) {
    const end = changeRoom(playing, { type: 'finish', winner }, a)!;
    assert.equal(end.phase, 'result');
    assert.equal(end.resultCode, code);
    assert.equal(end.result, resultText(end), '방장 화면만 다른 글이 되지 않는다');
  }
  // 글의 앞머리로 가르던 옛 모양이나 모르는 값은 받지 않는다(방장 화면 안의 일이라 옛 앱과는 무관하다).
  for (const odd of [{ type: 'finish', message: '술래 승리!' }, { type: 'finish', winner: 'draw' }, { type: 'finish' }]) {
    assert.throws(() => changeRoom(playing, odd as unknown as RoomCommand, a), /지금은 할 수 없는 동작이에요/);
  }
  assert.throws(() => changeRoom(playing, { type: 'finish', winner: 'hunter' }, b), /방장만/);
  const chess = changeRoom(changeRoom(newRoom({ type: 'create', game: 'chess', title: '체스', max: 2 }, a), { type: 'join' }, b)!, { type: 'start' }, a)!;
  assert.throws(() => changeRoom(chess, { type: 'finish', winner: 'hunter' }, a), /지금은 할 수 없는 동작이에요/);
});

test('play-13: 얼음땡만 대기실에 술래 안내가 붙는다 · 게임 방법 창의 채팅 안내는 한 문장', () => {
  assert.equal(gameNotes.freeze, '술래는 방장이 정해요.');
  assert.deepEqual(Object.keys(gameNotes), ['freeze']);
  assert.equal(CLUB_CHAT_NOTE, 'Enter로 보내는 채팅은 사무실 전체에 보여요.');
  assert.equal(games.gang.hint, '(The Gang)', '카드게임 이름 · 원제는 한솔이 정한 그대로');
  assert.equal(games.regicide.hint, '(Regicide)');
});

test('club-11: 연습 판의 사람 수(나 포함)는 예전 그대로 — 단추와 판이 같은 곳에서 읽는다', () => {
  const table: [ClubGame, number, number][] = [
    ['chess', 2, 2], ['gomoku', 2, 2], ['othello', 2, 2],
    ['freeze', 8, 4], ['freeze', 3, 3], ['freeze', 2, 2],
    ['gang', 6, 6], ['gang', 3, 3], ['gang', 2, 3],
    ['regicide', 4, 4], ['regicide', 2, 2],
  ];
  for (const [game, max, players] of table) {
    assert.equal(practicePlayers(game, max), players, `${game} ${max}`);
    const quick = newRoom({ type: 'create', game, title: '연습', max, quick: true }, a);
    assert.equal(quick.players.length, players, `${game} ${max} — 실제 판`);
    assert.equal(quick.players.filter((p) => p.bot).length, players - 1);
  }
});

test('club-05: 떠나는 단추의 이름은 방장이면 방 닫기, 아니면 방 나가기', () => {
  const room = newRoom({ type: 'create', game: 'chess', title: '체스', max: 2 }, a);
  assert.equal(leaveWord(room, a.id), '방 닫기');
  assert.equal(leaveWord(room, b.id), '방 나가기');
});

test('club-12: 한 번 누른 상태는 같은 수 · 같은 단계 · 같은 카드에서만 이어진다', () => {
  const s = createRegicide(2, 7);
  const arm = { ply: s.ply, phase: s.phase, mask: 3, act: 'attack' as const };
  assert.equal(regicideArmed(arm, s, 3), 'attack');
  assert.equal(regicideArmed(null, s, 3), null);
  assert.equal(regicideArmed(arm, s, 1), null, '고른 카드가 바뀜');
  assert.equal(regicideArmed(arm, { ...s, ply: s.ply + 1 }, 3), null, '누가 수를 둠');
  assert.equal(regicideArmed(arm, { ...s, phase: s.phase === 'attack' ? 'defend' : 'attack' }, 3), null, '단계가 바뀜');
  assert.equal(regicideArmed({ ...arm, act: 'yield', mask: 0 }, s, 0), 'yield');
});
