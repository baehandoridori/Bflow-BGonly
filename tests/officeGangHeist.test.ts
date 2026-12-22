// 거지갱스터의 금고 · 경보 · 마지막 장면(v1.178.0): 장소의 순서와 이름, 경찰 불빛이 켜지는 때, 마지막까지 버티는 사람, 장면의 길이.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGang, gangAction as cmd, handRank, inOrder, lastToGo, playGang, policeNear, vaultSite, type GangState } from '../src/features/office/cards/gang.ts';
import { GANG_ALARM, GANG_NEXT, GANG_OPEN, finaleMs, gangEndMs, gangNextLeft } from '../src/features/office/cards/gangWait.ts';
import { nameVaults, vaultNames } from '../src/features/office/cards/cardCast.ts';

const send = (s: GangState, seat: number, code: number) => { const next = playGang(s, seat, code); assert.notEqual(next, s, `거절 ${code}`); return next; };
/** 한 금고를 끝까지: 마지막 칩을 패의 차례대로(right) 또는 거꾸로 집고 모두 뒤집는다. */
function heist(s: GangState, right: boolean): GangState {
  for (let round = 0; round < 4; round++) {
    const seats = Array.from({ length: s.players }, (_, i) => i);
    if (round === 3) seats.sort((a, b) => (handRank(s, a).key - handRank(s, b).key) * (right ? 1 : -1));
    seats.forEach((seat, i) => { s = send(s, seat, i + 1); });
  }
  while (s.phase === 'reveal') s = send(s, 0, cmd.flip);
  assert.equal(s.phase, 'report');
  return s;
}

test('금고 셋: 장소는 연 금고의 수를 따르고, 방금 연 장면은 그 금고의 장소다. 경보가 나면 같은 장소에 남는다', () => {
  let s = createGang(4, 11);
  const sites = [vaultSite(s)];
  for (const right of [true, false, true, true]) {
    s = heist(s, right); sites.push(vaultSite(s));
    if (!s.winners) { s = send(s, 0, cmd.next); sites.push(vaultSite(s)); }
  }
  assert.deepEqual(sites, [0, 0, 1, 1, 1, 1, 2, 2]);
  assert.equal(s.winners?.length, 4);
  assert.equal(s.vaults, 3);
});

test('경찰 불빛은 한 번만 더 틀리면 끝날 때부터, 판이 끝나면 꺼진다. 누가 틀렸는지는 판을 넘어 쌓인다', () => {
  let s = createGang(4, 5);
  assert.equal(policeNear(s), false);
  s = heist(s, false);
  assert.equal(s.alarms, 1);
  assert.equal(policeNear(s), false);
  assert.equal(s.wrong.reduce((a, b) => a + b), 1);
  const first = s.wrong.slice();
  s = heist(send(s, 0, cmd.next), false);
  assert.equal(policeNear(s), true, '두 번째 경보');
  assert.ok(s.wrong.every((n, i) => n >= first[i]) && s.wrong.reduce((a, b) => a + b) === 2);
  s = heist(send(s, 0, cmd.next), false);
  assert.deepEqual(s.winners, []);
  assert.equal(policeNear(s), false);
});

test('마지막까지 버티는 사람: 가장 많이 틀린 사람, 같으면 이번에 틀린 사람, 아무도 틀리지 않았으면 가장 큰 칩', () => {
  const s = heist(createGang(4, 5), false), order = inOrder(s), now = s.wrong.indexOf(1);
  assert.equal(lastToGo(s), now);
  assert.equal(lastToGo({ ...s, wrong: s.wrong.map((_, i) => i === order[0] ? 2 : 1) }), order[0]);
  assert.equal(lastToGo({ ...s, wrong: [1, 1, 1, 1] }), now);
  assert.equal(lastToGo({ ...s, wrong: [0, 0, 0, 0] }), order[3]);
});

test('장면의 길이: 뒤의 금고일수록 길고, 승패 글자는 금고 · 마지막 장면이 다 지나간 뒤다', () => {
  assert.ok(GANG_OPEN[0] < GANG_OPEN[1] && GANG_OPEN[1] < GANG_OPEN[2]);
  const base = { ...createGang(6, 9), phase: 'report' as const, reason: undefined };
  const won = { ...base, vaults: 3, winners: [0, 1, 2, 3, 4, 5] }, lost = { ...base, reason: '틀렸어요', alarms: 3, winners: [] };
  assert.equal(gangEndMs(won), GANG_OPEN[2] + finaleMs(won));
  assert.equal(gangEndMs(lost), GANG_ALARM + finaleMs(lost));
  // 다음 금고로 저절로 넘어가는 때도 여는 장면이 길어진 만큼 늦다.
  const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 60, `${got} / ${want}`);
  near(gangNextLeft({ ...base, seed: 1, vaults: 1 }), GANG_NEXT);
  near(gangNextLeft({ ...base, seed: 2, vaults: 2 }), GANG_NEXT + GANG_OPEN[1] - GANG_OPEN[0]);
  near(gangNextLeft({ ...base, seed: 3, vaults: 1, alarms: 1, reason: '틀렸어요' }), GANG_NEXT);
});

test('금고의 주인 이름은 앱에 묶는 파일에서만 온다. 없으면 이름 없는 장소로 부른다', () => {
  assert.equal(vaultNames.length, 3);
  assert.deepEqual(nameVaults(undefined), ['강변 금고', '별빛 타워', '언덕 저택']);
  assert.deepEqual(nameVaults(['나 · 덕은동', '가 · 마포구', '다']), ['마포구 가의 금고', '별빛 타워', '덕은동 나씨의 금고'], '적힌 순서와 무관하게 장소로 찾는다');
});

test('승패 글자: 거지갱스터는 이어 하는 다음 판에서도 장면부터, 장면이 없는 카드게임은 늘 바로 뜬다', () => {
  const source = readFileSync(new URL('../src/features/office/cards/CardTable.tsx', import.meta.url), 'utf8');
  assert.match(source, /useState\(s\.id!=='gang'\|\|!!s\.winners\)/);
  assert.match(source, /if\(!over\)\{setEnding\(s\.id!=='gang'\);return;\}/);
  assert.doesNotMatch(source, /setEnding\(false\)/, '무턱대고 지우면 레지사이드의 승패 글자가 아예 뜨지 않는다');
});
