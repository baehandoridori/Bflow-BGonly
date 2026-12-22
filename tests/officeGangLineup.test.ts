// 거지갱스터의 사람들(v1.176.0): 칩 앞에 서기 · 밀치기 · 방향키 · 방장이 대신 넘기는 기다림 · 거의 같은 때에 고른 칩 · 노려보기 소식.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chipHeld, createGang, gangAction as cmd, inOrder, playGang, type GangState } from '../src/features/office/cards/gang.ts';
import { castFacing, castX, gangShoves, stepChip } from '../src/features/office/cards/gangLineup.ts';
import { GANG_FLIP, GANG_NEXT, flipOwner, gangAuto } from '../src/features/office/cards/gangWait.ts';
import { changeRoom, newRoom, type ClubRoom, type Member, type RoomCommand } from '../src/features/office/club/clubRules.ts';
import { parseOfficeClubFrame } from '../src/shared/officeLive.ts';

const send = (s: GangState, seat: number, code: number) => { const next = playGang(s, seat, code); assert.notEqual(next, s, `거절 ${code}`); return next; };
/** 칩을 바꿀 시간이 있는 판(v1.175.0 부터의 앱끼리). */
const deal = (players: number, seed: number) => send(createGang(players, seed), 0, cmd.wait);
const settle = (s: GangState) => send(s, 0, cmd.settle);
const lineUp = (s: GangState) => { for (let i = 0; i < s.players; i++) s = send(s, i, i + 1); return s; };
/** 네 번의 칩을 모두 차례대로 골라 패를 여는 데까지. */
function toReveal(players = 4, seed = 7): GangState {
  let s = deal(players, seed);
  for (let round = 0; round < 4; round++) s = settle(lineUp(s));
  assert.equal(s.phase, 'reveal');
  return s;
}

test('밀치기: 남의 칩을 집은 순간에만, 누가 누구를 밀었는지 앞뒤의 판만 보고 안다', () => {
  let s = lineUp(deal(4, 7));
  const pushed = send(s, 2, 1);
  assert.deepEqual(gangShoves(s, pushed).map(({ seat, by, chip }) => ({ seat, by, chip })), [{ seat: 0, by: 2, chip: 1 }]);
  assert.ok(gangShoves(s, pushed)[0].wait > 100, '뛰어온 사람이 닿은 뒤에 밀린다');
  assert.deepEqual(gangShoves(pushed, send(pushed, 0, 3)), [], '빈 칩으로 옮긴 것');
  assert.deepEqual(gangShoves(s, send(s, 1, 2)), [], '내 칩을 내려놓은 것');
  assert.deepEqual(gangShoves(s, settle(s)), [], '라운드가 넘어가 모두 내려온 것');
  assert.deepEqual(gangShoves(s, s), []);
  // 여러 수가 한꺼번에 온 화면: 마지막 모습에서 그 칩을 쥔 사람이 민 것이다.
  s = send(send(s, 3, 1), 1, 1);
  assert.deepEqual(gangShoves(lineUp(deal(4, 7)), s).filter((one) => one.seat === 0).map((one) => one.by), [1]);
});

test('서는 자리와 보는 쪽: 칩이 있으면 그 앞, 없으면 대기줄의 자기 자리', () => {
  const s = createGang(4, 7);
  assert.deepEqual([castX(s, 0, 0), castX(s, 0, 4), castX(s, 3, 0)], [0.125, 0.875, 0.875]);
  assert.deepEqual([castFacing(0.5, 0.1, true), castFacing(0.5, 0.9, false), castFacing(0.5, 0.5, false), castFacing(0.5, 0.5, true)], ['L', 'R', 'U', 'D']);
});

test('방향키: 잠긴 칩을 건너뛰고 끝에서 멈춘다. 칩이 없으면 내 자리에서 가까운 것부터', () => {
  const free = () => false;
  assert.equal(stepChip(5, 2, 0, 1, free), 3);
  assert.equal(stepChip(5, 5, 0, 1, free), 5);
  assert.equal(stepChip(5, 1, 0, -1, free), 1);
  assert.equal(stepChip(5, 2, 0, 1, (chip) => chip === 3), 4);
  assert.equal(stepChip(5, 4, 0, 1, (chip) => chip === 5), 4);
  assert.equal(stepChip(5, 0, 2, 1, free), 3);
  assert.equal(stepChip(5, 0, 2, 1, (chip) => chip === 3), 4);
  assert.equal(stepChip(5, 0, 2, -1, (chip) => chip === 3), 2);
  assert.equal(stepChip(3, 0, 0, 1, () => true), 0);
});

test('방장이 대신 넘기는 것: 칩 바꿀 시간 → 제때 안 뒤집은 패 → 다음 금고. 연습 상대와 끊긴 사람은 오래 기다리지 않는다', () => {
  const people = [0, 1, 2, 3].map(() => ({ bot: false }));
  const s = lineUp(deal(4, 7));
  assert.equal(gangAuto(deal(4, 7), people), null);
  assert.equal(gangAuto(s, people)?.code, cmd.settle);
  let r = toReveal();
  for (let i = 0; i < 4; i++) {
    const owner = flipOwner(r);
    assert.equal(owner, inOrder(r)[i]);
    const auto = gangAuto(r, people)!, away = gangAuto(r, people.map((p, seat) => seat === owner ? { ...p, offline: true } : p))!;
    assert.equal(auto.code, cmd.flip);
    assert.ok(auto.ms >= GANG_FLIP && auto.ms <= GANG_FLIP + 2_400, `${auto.ms}`);
    assert.ok(away.ms <= 3_000 && away.key !== auto.key);
    r = send(r, owner, cmd.flip);
  }
  assert.equal(r.phase, 'report');
  const next = gangAuto(r, people)!;
  assert.deepEqual([next.code, next.ms > GANG_NEXT - 200 && next.ms <= GANG_NEXT], [cmd.next, true]);
  assert.equal(flipOwner(r), -1);
  assert.equal(gangAuto({ ...r, winners: [] }, people), null);
});

test('여럿이 거의 같은 때에 고른 칩: 늦게 닿아도 서로 다른 칩이면 둘 다, 같은 칩이면 먼저 닿은 사람이 임자', () => {
  const who: Member[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, bot: false }));
  let room: ClubRoom = newRoom({ type: 'create', game: 'gang', title: '한 판', max: 3 }, who[0]);
  const run = (by: Member, one: RoomCommand) => { const next = changeRoom(room, one, by)!; const changed = next !== room; room = next; return changed; };
  for (const one of who.slice(1)) run(one, { type: 'join' });
  run(who[0], { type: 'start' });
  const state = () => room.cards as GangState;
  const pick = (chip: number, ply: number) => ({ type: 'play' as const, started: room.started, ply, action: { type: 'place' as const, to: chip, label: '' } });
  const at = state().ply;
  assert.equal(run(who[0], pick(1, at)), true);
  assert.equal(run(who[1], pick(3, at)), true, '남의 수로 번호만 늘었다');
  assert.equal(run(who[2], pick(3, at)), false, '그사이 남이 집은 칩을 모르고 뺏지 않는다');
  assert.equal(run(who[2], pick(3, state().ply)), true, '보고 다시 고르면 뺏는다');
  assert.deepEqual(state().chips[0], [1, 0, 3]);
  assert.equal(run(who[1], pick(2, at + 2)), false, '밀려난 줄 모르고 옮기려던 것');
  assert.equal(chipHeld(state(), 1), 0);
});

test('노려보기 소식(10): 방 · 무엇 · 값 셋뿐이고, 어긋나면 버린다', () => {
  const read = (...q: number[]) => parseOfficeClubFrame({ v: 1, k: 'b', q });
  assert.deepEqual(read(10, 77, 1, 3)?.q, [10, 77, 1, 3]);
  assert.deepEqual(read(10, 77, 1, 0)?.q, [10, 77, 1, 0]);
  for (const bad of [[10, 77, 1], [10, 77, 0, 1], [10, 77, 1, -1], [10, 77, 1, 5000], [10, 0, 1, 1], [11, 77, 1, 1]]) assert.equal(read(...bad), null, bad.join());
});
