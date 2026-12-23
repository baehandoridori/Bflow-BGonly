// 판 둘레에 보이는 것: 남은 시간 · 내 아이템 · 지금 할 수 있는 일의 안내, 그리고 조절판의 '아이템 받기'.
import assert from 'node:assert/strict';
import test from 'node:test';

import { crazyHud, crazyVerdict, PICK_LINE, pickLine } from '../src/features/office/crazy/crazyHud.ts';
import { crazyPressure } from '../src/features/office/crazy/crazyStage.ts';
import { ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { grantCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CURSE, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyKit, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena } from './helpers/crazyMatch.ts';

const NAMES = ['한솔', '옆 사람', '뿡대리', '가스과장'];

test('시계: 조여 오기까지의 시간을 세고, 조여 오는 동안은 다음 겹까지를 센다', () => {
  const match = arena(2), clock = () => crazyHud(match, [0], NAMES).clock;
  assert.deepEqual(clock(), { label: '방귀가 조여 오기까지', time: '2:30', hurry: false });
  match.tick = 140 * 60 + 1;
  assert.deepEqual(clock(), { label: '방귀가 조여 오기까지', time: '0:10', hurry: true });
  startClosing(match);
  match.tick = match.closing!.from;
  assert.deepEqual(clock(), { label: '다음 칸이 차기까지', time: '0:06', hurry: true });
  match.tick = ringTick(match, 7);
  assert.deepEqual(clock(), { label: '방귀가 끝까지 찼어요', time: '', hurry: true });
});

test('시계: 점수전은 남은 시간을 센다. 판이 빠르면 모든 초가 실제 시간으로 보인다', () => {
  const match = arena(2, { goal: { kind: 'time', count: 3 }, pace: 1.5 }), clock = () => crazyHud(match, [0], NAMES).clock;
  assert.deepEqual(clock(), { label: '남은 시간', time: '3:00', hurry: false });
  match.tick = (3 * 60 - 10) * 90;
  assert.deepEqual(clock(), { label: '남은 시간', time: '0:10', hurry: true });
  const quick = arena(2, { pace: 1.5 });
  grantCrazy(quick, 0, ITEM.cola);
  assert.deepEqual([crazyHud(quick, [0], NAMES).clock.time, crazyHud(quick, [0], NAMES).mine[0].spells[0].left], ['1:40', 6]);
});

test('사람마다의 수: 목숨이 여럿이면 남은 목숨, 점수전이면 점수이고, 팀전이면 팀의 합도 보인다. 목숨이 하나뿐이면 없다', () => {
  const counts = (match: CrazyMatch) => { const { counts: each, sums } = crazyHud(match, [0], NAMES); return { each, sums }; }, teams = { mode: 'team', teams: [0, 0, 1, 1] } as const;
  assert.deepEqual(counts(arena(3)), { each: [null, null, null], sums: null });
  const lives = arena(4, { ...teams, teams: [...teams.teams], goal: { kind: 'lives', count: 3 } });
  lives.players[1].lives = 1;
  assert.deepEqual(counts(lives), { each: [3, 1, 3, 3], sums: [4, 6] });
  const time = arena(4, { ...teams, teams: [...teams.teams], goal: { kind: 'time', count: 3 } });
  time.players[0].tally.score = 5; time.players[1].tally.score = -1; time.players[3].tally.score = 2;
  assert.deepEqual(counts(time), { each: [5, -1, 0, 2], sums: [4, 2] });
  assert.deepEqual(counts(arena(2, { goal: { kind: 'time', count: 3 } })), { each: [0, 0], sums: null });
});

test('터져서 떠나 있는 동안에는 언제 다시 나오는지 알린다', () => {
  const said = (goal: CrazyMatch['goal']) => { const match = arena(2, { goal }); Object.assign(match.players[0], { state: 'away', lives: 2, backAt: 170 }); return crazyHud(match, [0], NAMES).alerts; };
  assert.deepEqual(said({ kind: 'lives', count: 3 }), ['3초 뒤에 다시 나와요. 남은 목숨은 2개예요']);
  assert.deepEqual(said({ kind: 'time', count: 3 }), ['3초 뒤에 다시 나와요']);
});

test('시계: 판이 끝나면 더 세지 않는다', () => {
  for (const tick of [100, 9400]) {
    const match = arena(2);
    Object.assign(match, { tick, over: { at: tick, winner: 0 } });
    assert.deepEqual(crazyHud(match, [0], NAMES).clock, { label: '판이 끝났어요', time: '', hurry: false });
  }
});

test('내 아이템: 응가는 던질 수 있게 되기까지 남은 초가 함께 보인다', () => {
  const match = arena(2, { kits: ['poop', 'none'] });
  match.tune.poopFrom = 20;
  const mine = () => crazyHud(match, [0], NAMES).mine[0];
  assert.deepEqual(mine(), { seat: 0, state: 'on', reach: 1, cap: 2, slippers: 0, boot: false, glove: false, hand: [ITEM.poop, ITEM.poop], next: -1, lock: 20, kit: 'none', ready: false, ride: 0, spells: [] });
  for (const item of [ITEM.pirate, ITEM.boot, ITEM.glove, ITEM.banana]) grantCrazy(match, 0, item);
  const { ride, boot, glove, hand, next } = mine();
  assert.deepEqual({ ride, boot, glove, hand, next }, { ride: 2, boot: true, glove: true, hand: [ITEM.poop, ITEM.poop, ITEM.banana], next: 2 }); // 응가가 잠긴 동안은 바나나부터 쓴다
  match.tick = 19 * 60 + 1;
  assert.equal(mine().lock, 1);
  match.tick = 20 * 60;
  assert.deepEqual([mine().lock, mine().next], [0, 0]);
});

test('내 아이템: 비상용은 지금 누르면 듣는 때에만 켜져 보인다. 갇히면 방향제, 걸어 다닐 때는 산데비스탄', () => {
  const ready = (kit: CrazyKit, over: Partial<CrazyMatch['players'][number]> = {}) => {
    const match = arena(2, { kits: [kit, 'none'] });
    Object.assign(match.players[0], over);
    return crazyHud(match, [0], NAMES).mine[0].ready;
  };
  assert.deepEqual([ready('spray'), ready('spray', { state: 'caught' })], [false, true]);
  assert.deepEqual([ready('sande'), ready('sande', { state: 'caught' }), ready('sande', { slide: 4 })], [true, false, false]);
  assert.deepEqual([ready('mask'), ready('mask', { state: 'caught' }), ready('none')], [false, false, false]); // 마스크는 저절로 쓴다
});

test('내 아이템: 잠깐 걸려 있는 것은 남은 초, 소리 없는 방귀는 남은 풍선의 수와 함께 보인다', () => {
  const match = arena(2), spells = () => crazyHud(match, [0], NAMES).mine[0].spells;
  grantCrazy(match, 0, ITEM.cola); grantCrazy(match, 0, ITEM.hush);
  Object.assign(match.players[0], { curse: CURSE.turn, curseFrom: 0, curseUntil: 420 });
  assert.deepEqual(spells(), [{ kind: 'cola', left: 8 }, { kind: 'turn', left: 7 }, { kind: 'hush', left: 3 }]);
  match.tick = 61;
  assert.deepEqual(spells().map((one) => one.left), [7, 6, 3]);
  match.players[0].curse = CURSE.none; match.players[0].hush = 0;
  match.tick = 480;
  assert.deepEqual(spells(), []);
});

test('갇힌 사람은 터지기까지 남은 만큼이, 화면의 공기는 판의 짙기가 함께 보인다', () => {
  const match = arena(3), hud = () => crazyHud(match, [0], NAMES);
  Object.assign(match.players[1], { state: 'caught', caughtAt: 100, popAt: 400 });
  match.tick = 100;
  assert.deepEqual(hud().breath, [1, 1, 1]);
  match.tick = 250;
  assert.deepEqual(hud().breath, [1, 0.5, 1]);
  match.tick = 400;
  assert.deepEqual(hud().breath, [1, 0, 1]);
  assert.equal(hud().air, crazyPressure(match));
});

test('안내: 갇힌 사람에게는 급한 말을, 진 사람에게는 할 일을 따로 말하고, 둘이면 누구의 말인지 붙인다', () => {
  const solo = arena(3, { kits: ['spray', 'none', 'none'] }), said = (match: CrazyMatch, mine: number[]) => { const { alerts, tips } = crazyHud(match, mine, NAMES); return { alerts, tips }; };
  assert.deepEqual(said(solo, [0]), { alerts: [], tips: [] });
  solo.players[0].state = 'caught';
  assert.deepEqual(said(solo, [0]), { alerts: ['Q 를 누르면 방향제로 바로 빠져나와요'], tips: [] });
  solo.players[0].kit = 'none';
  assert.deepEqual(said(solo, [0]), { alerts: ['개인전이라 구해 줄 사람이 없어요. 적에게 닿지 않게 버텨 보세요'], tips: [] });
  solo.players[0].state = 'out';
  assert.deepEqual(said(solo, [0]), { alerts: [], tips: ['A · D 로 창문을 고르고 Space 로 방구를 뀌어 넣어요'] });
  solo.tune.puffs = false;
  assert.deepEqual(said(solo, [0]), { alerts: [], tips: [] });

  const team = arena(4, { mode: 'team', teams: [0, 0, 1, 1] }), both = () => said(team, [0, 1]);
  team.players[1].state = 'caught';
  assert.deepEqual(both(), { alerts: ['옆 사람: 우리 팀이 와서 닿으면 살아요'], tips: [] });
  startClosing(team);
  team.tick = ringTick(team, 7);
  assert.deepEqual(both().alerts, ['옆 사람: 조여 온 방귀 속이라 우리 팀도 구할 수 없어요']);
  team.closing = null;
  team.players[0].state = 'out';
  assert.deepEqual(both(), { alerts: ['옆 사람: 구해 줄 우리 팀이 없어요. 적에게 닿지 않게 버텨 보세요'], tips: ['한솔: A · D 로 창문을 고르고 Space 로 방구를 뀌어 넣어요'] });
  team.players[1].state = 'out';
  assert.equal(both().tips[1], '옆 사람: ← · → 로 창문을 고르고 / 로 방구를 뀌어 넣어요');
  team.over = { at: 1, winner: 1 };
  assert.deepEqual(both(), { alerts: [], tips: [] });
});

test('구경: 이 키보드의 사람이 모두 지고 판이 아직이면 빨리 감을 수 있다', () => {
  const match = arena(4), watching = () => crazyHud(match, [0, 1], NAMES).watching;
  match.players[0].state = 'out';
  assert.equal(watching(), false);
  match.players[1].state = 'out';
  assert.equal(watching(), true);
  match.over = { at: 1, winner: 2 };
  assert.equal(watching(), false);
});

test('조절판에서 받은 아이템은 주운 것과 같다. 한도를 지키고, 진 사람은 받지 않는다', () => {
  const match = arena(2), p = match.players[0];
  assert.deepEqual(grantCrazy(match, 0, ITEM.beaker), [{ t: 'pick', seat: 0, x: Math.round(p.x), z: Math.round(p.z), item: ITEM.beaker, got: true }]);
  assert.equal(p.reach, 2);
  for (let i = 0; i < 20; i++) grantCrazy(match, 0, ITEM.potato);
  grantCrazy(match, 0, ITEM.pirate);
  assert.deepEqual([p.cap, p.ride], [8, 2]);
  match.players[1].state = 'out';
  assert.deepEqual([grantCrazy(match, 1, ITEM.slipper), match.players[1].slippers], [[], 0]);
});

test('결과의 말: 이 키보드의 사람이 이겼는지, 아니면 누가 이겼는지', () => {
  const say = (match: CrazyMatch, mine: number[], winner: number) => { match.over = { at: 1, winner }; return crazyVerdict(match, mine, NAMES); };
  const solo = arena(3), team = arena(4, { mode: 'team', teams: [0, 1, 0, 1] });
  assert.deepEqual(say(solo, [0], 0), { tone: 'win', title: '이겼어요!', sub: '끝까지 버틴 사람: 한솔' });
  assert.deepEqual(say(solo, [0], 2), { tone: 'lose', title: '졌어요', sub: '끝까지 버틴 사람: 뿡대리' });
  assert.deepEqual(say(solo, [0, 1], 1), { tone: 'win', title: '옆 사람 승리!', sub: '끝까지 버틴 사람: 옆 사람' });
  assert.deepEqual(say(solo, [0], -1), { tone: 'draw', title: '비겼어요', sub: '마지막 사람들이 한꺼번에 터졌어요' });
  assert.deepEqual(say(team, [0, 2], 0), { tone: 'win', title: '이겼어요!', sub: '파랑 팀: 한솔 · 뿡대리' });
  assert.deepEqual(say(team, [0], 1), { tone: 'lose', title: '졌어요', sub: '빨강 팀: 옆 사람 · 가스과장' });
  assert.deepEqual(say(team, [0, 1], 1), { tone: 'win', title: '빨강 팀 승리!', sub: '빨강 팀: 옆 사람 · 가스과장' });
});

test('마지막 사람들이 한꺼번에 터졌는데 이긴 편이 있으면, 버틴 것이 아니라 적을 더 많이 가둔 것이라고 말한다', () => {
  const solo = arena(3), team = arena(4, { mode: 'team', teams: [0, 1, 0, 1] });
  for (const match of [solo, team]) for (const p of match.players) p.state = 'out';
  solo.over = { at: 1, winner: 2 }; team.over = { at: 1, winner: 0 };
  assert.deepEqual(crazyVerdict(solo, [0], NAMES), { tone: 'lose', title: '졌어요', sub: '한꺼번에 터졌어요. 적을 더 많이 가둔 사람: 뿡대리' });
  assert.deepEqual(crazyVerdict(team, [0], NAMES), { tone: 'win', title: '이겼어요!', sub: '한꺼번에 터졌어요. 적을 더 많이 가둔 팀: 파랑 팀' });
});

test('점수전의 결과: 점수를 높은 쪽부터 적고, 점수가 같았으면 왜 이겼는지 말한다', () => {
  const score = (match: CrazyMatch, tallies: [score: number, fell: number][], winner: number) => { tallies.forEach(([points, fell], i) => Object.assign(match.players[i].tally, { score: points, fell })); match.over = { at: 1, winner }; return crazyVerdict(match, [0], NAMES); };
  const goal = { kind: 'time', count: 3 } as const, solo = () => arena(4, { goal }), team = () => arena(4, { mode: 'team', teams: [0, 1, 0, 1], goal });
  assert.deepEqual(score(solo(), [[2, 0], [5, 0], [-1, 0], [0, 0]], 1), { tone: 'lose', title: '졌어요', sub: '옆 사람 5점 · 한솔 2점 · 가스과장 0점' });
  assert.deepEqual(score(team(), [[2, 0], [5, 0], [4, 0], [-1, 0]], 0), { tone: 'win', title: '이겼어요!', sub: '파랑 팀 6점 · 빨강 팀 4점' });
  assert.deepEqual(score(team(), [[2, 1], [5, 2], [3, 0], [0, 2]], 0), { tone: 'win', title: '이겼어요!', sub: '파랑 팀 5점 · 빨강 팀 5점. 덜 터진 쪽이 이겼어요' });
  assert.deepEqual(score(solo(), [[2, 1], [2, 1], [0, 0], [0, 0]], -1), { tone: 'draw', title: '비겼어요', sub: '점수도 터진 수도 같아요' });
});

test('끝난 판의 사람 목록: 이긴 편은 탈락이 아니라 이긴 것으로 보인다', () => {
  const team = arena(4, { mode: 'team', teams: [0, 1, 0, 1] }), states = () => crazyHud(team, [0], NAMES).states;
  team.players[2].state = 'out'; team.players[1].state = 'out'; team.players[3].state = 'caught';
  assert.deepEqual(states(), ['on', 'out', 'out', 'caught']);
  team.over = { at: 1, winner: 0 };
  assert.deepEqual(states(), ['won', 'out', 'won', 'caught']);
  team.over = { at: 1, winner: -1 };
  assert.deepEqual(states(), ['on', 'out', 'out', 'caught']);
});

test('고른 글자 밑의 줄: 화면 배율이 125 · 150 · 175%여도 글자와 길이가 같다', () => {
  // 화면은 조각의 폭을 먼저 화면의 점에 맞춘 다음 늘린다. 1점짜리를 늘리면 150% 에서 2점이 되어 1.3배 길어졌다.
  for (const ratio of [1, 1.25, 1.5, 1.75, 2]) for (let width = 8; width <= 120; width++) {
    const drawn = Math.round(PICK_LINE * ratio) * Number(/scaleX\(([\d.]+)\)/.exec(pickLine(4, 32, width))![1]);
    assert.ok(Math.abs(drawn - width * ratio) < 1, `${ratio}배 화면에서 ${width}짜리 글자 밑의 줄이 ${drawn / ratio}`);
  }
  assert.match(pickLine(4, 32, 40), /^translate\(4px, 32px\) /);
});
