// '미친놈들 아케이드'의 방: 누가 있고, 무엇을 골랐고, 언제 시작할 수 있는가. 그리고 로비의 칸은 미리보기에서만 보인다.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { memberKey } from '../src/features/office/club/clubWire.ts';
import { changeCrazyRoom, crazyBlocked, crazyCompany, crazyEntry, crazyGoal, crazyHire, crazyNext, crazyReady, crazyRoom, crazySetup, crazyTalk, crazyUnplug } from '../src/features/office/crazy/crazyRoom.ts';
import type { CrazyRoom, CrazyRoomAction } from '../src/features/office/crazy/crazyRoom.ts';
import type { CrazyAd } from '../src/features/office/crazy/online/crazyRooms.ts';
import type { CrazyRoomLive } from '../src/features/office/crazy/ui/CrazyRoom.tsx';
import { CrazyCloset } from '../src/features/office/crazy/crazyCloset.ts';
import { CRAZY_PREFS } from '../src/features/office/crazy/crazyPrefs.ts';
import { CRAZY_HUES, CRAZY_STYLES, CRAZY_TOOTS, readCrazyStyles } from '../src/features/office/crazy/crazyStyles.ts';
import { crazyTuned, tunedChanges, tunedLine } from '../src/features/office/crazy/crazyTuned.ts';
import { CRAZY_PARTS, CRAZY_SETS } from '../src/features/office/crazy/crazyWear.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { CRAZY_MAPS, CRAZY_SIDES } from '../src/features/office/crazy/rules/maps.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyGoal, CrazyTune } from '../src/features/office/crazy/rules/types.ts';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { canPlayCrazyArcade } from '../src/features/playground/featureFlag.ts';
import { CALM, Internet, gather, kick } from './helpers/crazyOnline.ts';

const open = (max = 8, quick = false) => crazyRoom({ title: '점심 내기', max, quick }, '한솔');
const after = (room: CrazyRoom, ...actions: CrazyRoomAction[]) => actions.reduce(changeCrazyRoom, room);
const who = (room: CrazyRoom) => room.seats.map((seat) => seat?.name ?? '-').join(' ');
const kinds = (room: CrazyRoom) => room.seats.map((seat) => seat?.kind ?? '-').join(' ');
const teams = (room: CrazyRoom) => room.seats.map((seat, at) => (seat ? CRAZY_SIDES[at] : '-')).join('');
const ready = (room: CrazyRoom) => room.seats.map((seat) => (seat ? Number(seat.ready) : '-')).join('');
const everyone = (room: CrazyRoom) => after(room, ...room.seats.flatMap((seat, at): CrazyRoomAction[] => (seat && !seat.ready ? [{ type: 'ready', at }] : [])));

test('처음에는 나와 연습 상대 셋이고, 정원이 작으면 그만큼이다. 바로 시작은 정원을 채운다', () => {
  assert.equal(who(open()), '한솔 뿡대리 가스과장 구린내차장 - - - -');
  assert.equal(kinds(open(2)), 'me bot - - - - - -');
  assert.equal(kinds(open(3)), 'me bot bot - - - - -');
  assert.equal(kinds(open(8, true)), 'me bot bot bot bot bot bot bot');
  assert.equal(kinds(open(5, true)), 'me bot bot bot bot - - -');
  // 이름과 생김새는 겹치지 않고, 앞에서부터 채우는 동안 두 편의 수는 하나까지만 벌어진다.
  const full = open(8, true);
  assert.equal(new Set(full.seats.map((seat) => seat!.name)).size, 8);
  assert.equal(new Set(full.seats.map((seat) => seat!.look)).size, 8);
  assert.equal(teams(full), '01100101');
  for (let n = 1; n <= 8; n++) assert.ok(Math.abs(CRAZY_SIDES.slice(0, n).filter((side) => side === 0).length * 2 - n) <= 1, `${n}명`);
});

test('처음 방의 네 사람은 비상용 네 가지를 하나씩 들고 있다', () => {
  assert.deepEqual(open().seats.flatMap((seat) => (seat ? [seat.kit] : [])), ['spray', 'mask', 'sande', 'poop']);
});

test('방귀 색과 소리: 나와 옆 사람은 고른 것을 쓰고, 바꿔도 준비가 풀리지 않는다. 자리를 옮겨도 따라간다', () => {
  const styles = [{ hue: 2, toot: 3 }, { hue: 4, toot: 0 }], room = after(crazyRoom({ title: '', max: 8, quick: false }, '한솔', styles), { type: 'guest' });
  const at = (one: CrazyRoom, kind: string) => one.seats.find((seat) => seat?.kind === kind)!.style;
  assert.deepEqual([at(room, 'me'), at(room, 'guest')], styles);
  const all = everyone(room), pink = after(all, { type: 'style', at: 0, style: { hue: 1, toot: 3 } });
  assert.deepEqual([at(pink, 'me'), at(pink, 'guest'), ready(pink)], [{ hue: 1, toot: 3 }, { hue: 4, toot: 0 }, ready(all)]);
  assert.equal(after(pink, { type: 'style', at: 0, style: { hue: 1, toot: 3 } }), pink); // 같은 것을 다시 고르면 그대로
  assert.deepEqual(after(pink, { type: 'move', at: 0, to: 6 }).seats[6]!.style, { hue: 1, toot: 3 });
  // 고르지 않았으면 처음 값이고, 연습 상대들도 저마다 색과 소리가 있다.
  const first = open(8, true).seats.map((seat) => seat!.style);
  assert.deepEqual(first[0], CRAZY_STYLES[0]);
  assert.ok(new Set(first.map(({ hue }) => hue)).size >= 4 && new Set(first.map(({ toot }) => toot)).size === 4);
  assert.ok(first.every(({ hue, toot }) => CRAZY_HUES[hue] && CRAZY_TOOTS[toot]));
});

test('연습 상대는 치장을 입지 않는다: 처음부터 있던 이도, 나중에 부른 이도, 입은 동료가 나간 자리에 온 이도', () => {
  const style = { ...CRAZY_STYLES[0], wear: [1, 2, 3, 4] as const }, full = crazyRoom({ title: '', max: 8, quick: true }, '한솔', [style, style]);
  const joined = after(full, { type: 'join', who: 'pc2', user: 'bob', name: '밥', kit: 'mask', style }), at = joined.seats.findIndex((seat) => seat?.kind === 'net');
  const rooms = [full, after(full, { type: 'guest' }), after(full, { type: 'leave', at: 3 }, { type: 'bot', at: 3 }), after(joined, { type: 'leave', at }, { type: 'bot', at }), crazyCompany(crazyUnplug({ ...joined, seats: joined.seats.map((seat) => (seat?.kind === 'bot' ? null : seat)) }, style))];
  for (const room of rooms) {
    const bots = room.seats.filter((seat) => seat?.kind === 'bot');
    assert.ok(bots.length >= 3, `${bots.length}명`);
    assert.deepEqual(bots.filter((seat) => seat!.style.wear), []);
    assert.deepEqual(room.seats[0]!.style.wear, style.wear, '사람이 입은 것은 그대로다');
  }
});

/** 두 색의 대비(WCAG). */
const contrast = (a: string, b: string) => {
  const [x, y] = [a, b].map((hex) => [0, 1, 2].reduce((sum, i) => { const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255; return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

test('방귀 색의 이름과 화면의 색: 어두운 화면에서도 밝은 화면에서도 글자로 읽힌다', () => {
  assert.deepEqual(CRAZY_HUES.map(({ name }) => name), ['초록', '분홍', '보라', '불방귀', '무지개']);
  assert.deepEqual(CRAZY_TOOTS.map(({ name }) => name), ['뽕', '부우욱', '삐이익', '뿌지직']);
  for (const { name, dark, light, ink } of CRAZY_HUES) {
    assert.ok(contrast(dark, '#0f1117') >= 7, `${name} ${contrast(dark, '#0f1117').toFixed(1)}`);
    assert.ok(contrast(light, '#ffffff') >= 2, `${name} ${contrast(light, '#ffffff').toFixed(1)}`);
    assert.ok(contrast(ink, '#ffffff') >= 4.8, `${name} ${contrast(ink, '#ffffff').toFixed(1)}`);
  }
});

test('이 PC 에 남긴 방귀 색과 소리는 성한 것만 살린다', () => {
  assert.deepEqual(readCrazyStyles(undefined), CRAZY_STYLES);
  assert.deepEqual(readCrazyStyles([{ hue: 3, toot: 2 }]), [{ hue: 3, toot: 2 }, CRAZY_STYLES[1]]);
  assert.deepEqual(readCrazyStyles([{ hue: 9, toot: 2 }, { hue: 1, toot: '뽕' }]), [{ hue: CRAZY_STYLES[0].hue, toot: 2 }, { hue: 1, toot: CRAZY_STYLES[1].toot }]);
  assert.deepEqual(readCrazyStyles([null, 7]), CRAZY_STYLES);
  assert.deepEqual(readCrazyStyles([{ hue: 1.5, toot: -1 }, {}]), CRAZY_STYLES);
});

test('선 자리가 곧 시작 자리이고 편이다: 빈자리로 옮기고, 누가 있으면 서로 바꾼다', () => {
  const room = after(open(), { type: 'mode', mode: 'team' });
  assert.equal(who(after(room, { type: 'move', at: 1, to: 4 })), '한솔 - 가스과장 구린내차장 뿡대리 - - -');
  assert.equal(who(after(room, { type: 'move', at: 0, to: 2 })), '가스과장 뿡대리 한솔 구린내차장 - - - -');
  assert.equal(after(room, { type: 'move', at: 0, to: 0 }), room);
  assert.equal(after(room, { type: 'move', at: 6, to: 1 }), room);
  // 닫힌 자리로 옮기면 거기까지 열린다.
  const small = after(open(2), { type: 'move', at: 1, to: 5 });
  assert.deepEqual([small.max, who(small)], [6, '한솔 - - - - 뿡대리 - -']);
});

test('팀 바꾸기: 반대편의 첫 빈자리로 가고, 반대편이 꽉 찼으면 그쪽 연습 상대와 바꾼다', () => {
  const room = after(open(), { type: 'mode', mode: 'team' });
  assert.equal(who(after(room, { type: 'team', at: 0 })), '- 뿡대리 가스과장 구린내차장 - 한솔 - -');
  assert.equal(who(after(room, { type: 'team', at: 1 })), '한솔 - 가스과장 구린내차장 뿡대리 - - -');
  // 정원이 넷이어도 셋 대 하나로 나눌 수 있다(닫힌 자리가 열린다).
  const four = after(open(4), { type: 'team', at: 0 });
  assert.deepEqual([four.max, teams(four)], [6, '-110-1--']);
  const full = after(open(8, true), { type: 'team', at: 0 });
  assert.equal(teams(full), '01100101');
  assert.equal(CRAZY_SIDES[full.seats.findIndex((seat) => seat!.kind === 'me')], 1);
  assert.equal(after(room, { type: 'team', at: 6 }), room);
});

test('자리 섞기: 같은 사람들이 같은 자리들에 다시 선다. 씨앗이 같으면 결과도 같다', () => {
  const room = everyone(open(5)), mixed = after(room, { type: 'shuffle', seed: 11 });
  assert.deepEqual(mixed.seats.map(Boolean), room.seats.map(Boolean));
  assert.deepEqual(who(mixed).split(' ').sort(), who(room).split(' ').sort());
  assert.doesNotMatch(ready(mixed), /1/);
  assert.equal(who(after(room, { type: 'shuffle', seed: 11 })), who(mixed));
  assert.ok([1, 2, 3, 4, 5].some((seed) => who(after(room, { type: 'shuffle', seed })) !== who(room)));
});

test('다음에 올 연습 상대를 미리 안다: 빈자리에 비쳐 보이는 사람이 그대로 온다', () => {
  const room = open(), next = crazyHire(room)!;
  assert.deepEqual([next.name, next.look], ['뿌직인턴', 4]);
  assert.equal(after(room, { type: 'bot', at: 6 }).seats[6]!.name, next.name);
  assert.equal(crazyHire(open(8, true)), null);
});

test('옆 사람은 한 명까지이고, 빈자리가 없으면 마지막 연습 상대 하나를 대신한다', () => {
  const beside = after(open(), { type: 'guest' });
  assert.equal(kinds(beside), 'me bot bot bot guest - - -');
  assert.equal(after(beside, { type: 'guest' }), beside);
  const packed = after(open(4), { type: 'guest' });
  assert.equal(kinds(packed), 'me bot bot guest - - - -');
  assert.equal(new Set(packed.seats.flatMap((seat) => (seat ? [seat.look] : []))).size, 4);
  // 정원 밖의 자리는 닫혀 있다. 열면 넣을 수 있다.
  assert.equal(after(packed, { type: 'bot', at: 5 }), packed);
  const opened = after(packed, { type: 'open', at: 5 }, { type: 'bot', at: 5 });
  assert.deepEqual([opened.max, kinds(opened)], [6, 'me bot bot guest - bot - -']);
});

test('빈자리를 채우고 비운다. 나는 뺄 수 없다', () => {
  const room = open();
  assert.equal(who(after(room, { type: 'leave', at: 1 }, { type: 'bot', at: 6 })), '한솔 - 가스과장 구린내차장 - - 뿡대리 -');
  assert.equal(after(room, { type: 'leave', at: 0 }), room);
  assert.equal(after(room, { type: 'bot', at: 1 }), room);
});

test('사람이 모두 준비해야 하고, 연습 상대까지 준비하면 시작한다. 준비를 풀면 연습 상대도 푼다', () => {
  const two = after(open(4), { type: 'guest' });
  assert.deepEqual(crazyReady(two), { people: false, all: false });
  const one = after(two, { type: 'ready', at: 0 });
  assert.deepEqual(crazyReady(one), { people: false, all: false });
  const both = after(one, { type: 'ready', at: 3 });
  assert.deepEqual(crazyReady(both), { people: true, all: false });
  const all = everyone(both);
  assert.deepEqual([ready(all), crazyReady(all)], ['1111----', { people: true, all: true }]);
  assert.equal(ready(after(all, { type: 'ready', at: 3 })), '1000----');
});

test('방이 스스로 하는 일: 사람이 모두 준비하면 연습 상대가 앞에서부터 하나씩, 다 되면 3 · 2 · 1. 나갈지 묻는 동안에는 아무것도 하지 않는다', () => {
  const room = open(), mine = after(room, { type: 'ready', at: 0 }), all = everyone(room), rest = { bot: -1, count: false };
  assert.deepEqual(crazyNext(room, false), rest);
  assert.deepEqual(crazyNext(mine, false), { bot: 1, count: false });
  assert.deepEqual(crazyNext(after(mine, { type: 'ready', at: 1 }), false), { bot: 2, count: false });
  assert.deepEqual(crazyNext(all, false), { bot: -1, count: true });
  assert.deepEqual([crazyNext(mine, true), crazyNext(all, true)], [rest, rest]);
  // 시작할 수 없는 방(한쪽 팀이 빔)에서는 준비해 두었어도 연습 상대가 따라 준비하지 않는다.
  const lopsided = after(open(2), { type: 'mode', mode: 'team' }, { type: 'move', at: 1, to: 3 }, { type: 'ready', at: 0 });
  assert.notEqual(crazyBlocked(lopsided), null);
  assert.deepEqual(crazyNext(lopsided, false), rest);
});

test('자리 · 팀 · 맵 · 방식을 바꾸면 준비가 풀린다. 비상용과 실력은 그대로 둔다', () => {
  const all = everyone(open(4));
  const changes: CrazyRoomAction[] = [
    { type: 'leave', at: 2 }, { type: 'guest' }, { type: 'team', at: 1 }, { type: 'move', at: 0, to: 2 }, { type: 'map', map: 'store' }, { type: 'mode', mode: 'team' },
    { type: 'goal', goal: 'time' }, { type: 'count', count: 3 }, { type: 'pace', pace: 2 },
  ];
  for (const action of changes) assert.doesNotMatch(ready(after(all, action)), /1/, action.type);
  assert.equal(ready(after(all, { type: 'kit', at: 0, kit: 'mask' }, { type: 'skill', skill: 2 })), '1111----');
  // 같은 것을 다시 고른 것은 바꾼 것이 아니다.
  assert.equal(after(all, { type: 'map', map: 'office' }), all);
  // 판에 들어갈 때도 풀린다 — 도중에 방으로 돌아와도 저절로 다시 시작하지 않는다.
  assert.equal(ready(after(all, { type: 'start' })), '0000----');
});

test('승패와 빠르기: 목숨의 수와 시간은 따로 기억하고, 판에는 고른 쪽만 들어간다', () => {
  const room = open(), goals = (...actions: CrazyRoomAction[]) => crazyGoal(after(room, ...actions));
  assert.deepEqual([crazyGoal(room), room.pace], [{ kind: 'lives', count: 1 }, 1]);
  assert.deepEqual(goals({ type: 'count', count: 3 }), { kind: 'lives', count: 3 });
  assert.deepEqual(goals({ type: 'count', count: 4 }, { type: 'goal', goal: 'time' }), { kind: 'time', count: 3 });
  assert.deepEqual(goals({ type: 'goal', goal: 'time' }, { type: 'count', count: 5 }, { type: 'goal', goal: 'lives' }), { kind: 'lives', count: 1 });
  for (const action of [{ type: 'goal', goal: 'lives' }, { type: 'count', count: 1 }, { type: 'pace', pace: 1 }] as const) assert.equal(after(room, action), room);
});

test('시작할 수 없으면 까닭을 말한다: 혼자 · 한쪽 팀이 빔', () => {
  assert.equal(crazyBlocked(open()), null);
  const alone = after(open(2), { type: 'leave', at: 1 });
  assert.match(crazyBlocked(alone)!, /혼자서는/);
  assert.equal(crazyReady(everyone(alone)).all, false);
  // 넷이 둘씩 나뉘어 있다.
  const oneSide = after(open(), { type: 'mode', mode: 'team' }, { type: 'team', at: 1 }, { type: 'team', at: 2 });
  assert.match(crazyBlocked(oneSide)!, /한쪽 팀이 비어/);
  assert.equal(crazyReady(everyone(oneSide)).all, false);
  assert.equal(crazyBlocked(after(oneSide, { type: 'mode', mode: 'solo' })), null);
  assert.equal(crazyBlocked(after(open(8, true), { type: 'mode', mode: 'team' })), null);
});

test('판에는 앉은 차례대로 들어가고, 이 키보드의 사람 번호는 나 · 옆 사람 차례다', () => {
  const room = after(open(), { type: 'leave', at: 1 }, { type: 'guest' }, { type: 'kit', at: 1, kit: 'poop' }, { type: 'bot', at: 7 });
  assert.equal(kinds(room), 'me guest bot bot - - - bot');
  const { people, players, mine } = crazyEntry(room);
  assert.deepEqual(people.map((seat) => seat.name), ['한솔', '옆 사람', '가스과장', '구린내차장', '뿡대리']);
  assert.deepEqual(players.map(({ team, spot }) => [team, spot]), [[0, 0], [1, 1], [1, 2], [0, 3], [1, 7]]);
  assert.equal(players[1].kit, 'poop');
  assert.deepEqual(mine, [0, 1]);
  // 옆 사람이 뒤에 앉아도 첫째(왼쪽 키)는 나다.
  assert.deepEqual(crazyEntry(after(open(), { type: 'guest' })).mine, [0, 4]);
});

test('판이 끝나면 이긴 횟수가 오르고 준비가 풀리고, 방에 지난 판을 적는다', () => {
  const room = everyone(after(open(), { type: 'leave', at: 1 }));
  const won = after(room, { type: 'end', winner: 1 });
  assert.deepEqual([won.seats.map((seat) => seat?.wins ?? '-').join(''), ready(won)], ['0-10----', '0-00----']);
  assert.equal(won.chat.at(-1)!.text, '지난 판 — 가스과장 승리');
  const team = after(everyone(after(open(), { type: 'mode', mode: 'team' })), { type: 'end', winner: 1 });
  assert.equal(team.seats.map((seat) => seat?.wins ?? '-').join(''), '0110----');
  assert.equal(team.chat.at(-1)!.text, '지난 판 — 빨강 팀 승리');
  const draw = after(room, { type: 'end', winner: -1 });
  assert.equal(draw.seats.map((seat) => seat?.wins ?? '-').join(''), '0-00----');
  assert.equal(draw.chat.at(-1)!.text, '지난 판 — 비겼어요');
});

test('채팅: 빈 말은 남지 않고, 긴 말은 자르고, 최근 것만 남긴다', () => {
  const room = after(open(), { type: 'say', at: 0, text: '  준비됐어요?  ' });
  assert.deepEqual([room.chat[0].name, room.chat[0].text], ['한솔', '준비됐어요?']);
  assert.equal(after(room, { type: 'say', at: 0, text: '   ' }), room);
  assert.equal(after(room, { type: 'say', at: 7, text: '아무도 없는 자리' }), room);
  assert.equal(after(room, { type: 'say', at: 0, text: '가'.repeat(200) }).chat[1].text.length, 80);
  const long = after(open(), ...Array.from({ length: 80 }, (_, i): CrazyRoomAction => ({ type: 'say', at: 0, text: `${i}` })));
  assert.deepEqual([long.chat.length, long.chat[0].text, long.chat.at(-1)!.text], [50, '30', '79']);
  for (const kind of ['hello', 'reply', 'after'] as const) for (const pick of [0, 0.5, 0.999]) assert.ok(crazyTalk(kind, pick).length > 1);
});

test('인터넷 방을 이 PC 안의 방으로 바꾸면 인터넷으로 온 사람만 빠지고, 나만 남았으면 연습 상대가 온다', () => {
  const alone = crazyRoom({ title: '점심 내기', max: 4, quick: false }, '한솔', [{ hue: 3, toot: 2 }, { hue: 4, toot: 0 }], 0);
  assert.equal(alone.seats.filter(Boolean).length, 1, '인터넷 방은 연습 상대 없이 연다');
  const shared = after({ ...alone, seats: alone.seats.map((seat) => seat && { ...seat, who: 'pc1', user: 'me', ready: true, wins: 2 }) }, { type: 'join', who: 'pc2', user: 'bob', name: '밥', kit: 'mask', style: { hue: 1, toot: 1 } }, { type: 'map', map: 'camp' });
  const more = { ...shared, host: 'pc1', rev: 9, games: 3, playing: true, acts: {} }, plain = crazyUnplug(more, { hue: 4, toot: 0 });
  assert.deepEqual(Object.keys(plain).sort(), Object.keys(alone).sort(), '인터넷 방의 칸이 남지 않는다');
  assert.deepEqual([plain.title, plain.map, plain.seats.filter(Boolean).length], ['점심 내기', 'camp', 1]);
  assert.deepEqual(plain.seats[0], { ...alone.seats[0], wins: 2 });
  const company = crazyCompany(plain);
  assert.deepEqual(company.seats.map((seat) => seat?.kind ?? '-').join(' '), 'me bot bot bot - - - -');
  assert.equal(crazyBlocked(company), null);
  assert.equal(crazyCompany(company), company, '이미 누가 있으면 그대로다');
});

test('세부 규칙: 조절판에서 바꾼 것만 방이 들고 있고, 판은 방이 가진 그 값으로 열린다. 바꾸면 준비가 풀린다', () => {
  assert.equal(crazyTuned({ ...CRAZY_TUNE, weights: [...CRAZY_TUNE.weights] }), undefined, '처음 값 그대로면 없다');
  const tuned = crazyTuned({ ...CRAZY_TUNE, fuse: 1, puffs: false })!, room = everyone(open()), changed = after(room, { type: 'tune', tune: tuned });
  assert.deepEqual(tuned, { fuse: 1, puffs: false });
  assert.equal(after(room, { type: 'tune' }), room);
  assert.equal(after(changed, { type: 'tune', tune: { ...tuned } }), changed, '같은 것을 다시 고르면 그대로');
  assert.doesNotMatch(ready(changed), /1/);
  assert.deepEqual([crazySetup(room, 3).tune, crazySetup(changed, 3).tune], [CRAZY_TUNE, { ...CRAZY_TUNE, fuse: 1, puffs: false }]);
  assert.deepEqual(crazySetup(after(changed, { type: 'tune' }), 3).tune, CRAZY_TUNE);
  // 새 방은 이 PC 의 조절판에서 바꾼 것으로 열리고, 인터넷 방에서 이 PC 안의 방으로 바뀌어도 규칙은 그대로다.
  assert.deepEqual(crazyRoom({ title: '', max: 8, quick: true }, '한솔', undefined, undefined, tuned).tune, tuned);
  assert.deepEqual(crazyUnplug(changed, CRAZY_STYLES[1]).tune, tuned);
});

test('세부 규칙의 말: 바꾼 것마다 처음 값과 지금 값을 적고, 한 줄로 쓸 때는 앞의 것만 적는다', () => {
  const tuned = (part: Partial<CrazyTune>) => crazyTuned({ ...CRAZY_TUNE, ...part })!, only = (...items: number[]) => CRAZY_TUNE.weights.map((_, item) => (items.includes(item) ? 10 : 0));
  assert.deepEqual(tunedChanges(tuned({ itemChance: 1, fuse: 1, walk: 9 })), [
    { label: '풍선이 터지기까지', from: '3초', to: '1초' }, { label: '걷는 속도', from: '3.6칸/초', to: '9칸/초' }, { label: '상자에서 아이템이 나올 확률', from: '45%', to: '100%' },
  ]);
  assert.deepEqual(tunedChanges(tuned({ gifts: false, puffs: false })), [{ label: '빈 곳에 뿌리기', to: '끔' }, { label: '진 사람의 창문 방구', to: '끔' }]);
  // 아이템의 몫은 몇 가지만 나오면 그 이름을, 아니면 달라졌다고만 적는다.
  assert.deepEqual([only(ITEM.banana), only(ITEM.banana, ITEM.cola), only(), CRAZY_TUNE.weights.map((w, item) => (item === ITEM.egg ? 40 : w))].map((weights) => tunedChanges(tuned({ weights }))[0]),
    ['바나나 껍질만', '바나나 껍질, 콜라만', '없음', '확률 바꿈'].map((to) => ({ label: '나오는 아이템', to })));
  assert.equal(tunedLine(tuned({ fuse: 1, jet: 1, trap: 9, walk: 9 }), 2), '풍선이 터지기까지 3초 → 1초 · 줄기가 남는 시간 0.5초 → 1초 외 2가지');
  assert.equal(tunedLine(tuned({ fuse: 1, gifts: false }), 2), '풍선이 터지기까지 3초 → 1초 · 빈 곳에 뿌리기 끔');
});

// ── 화면 ────────────────────────────────────────────────────────────────────

const bundle = await build({
  stdin: {
    contents: `
      export { ClubLobby } from './src/features/office/club/ClubLobby';
      export { CrazyGame } from './src/features/office/crazy/ui/CrazyGame';
      export { CrazyPlay } from './src/features/office/crazy/ui/CrazyPlay';
      export { CrazyResult } from './src/features/office/crazy/ui/CrazyResult';
      export { CrazyRoomScreen } from './src/features/office/crazy/ui/CrazyRoom';
      export { CrazyWardrobe } from './src/features/office/crazy/ui/CrazyWardrobe';
    `, resolveDir: process.cwd(), loader: 'tsx',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', packages: 'external', loader: { '.css': 'empty' }, alias: { '@': './src' },
});
const ui = { exports: {} as {
  ClubLobby: typeof import('../src/features/office/club/ClubLobby.tsx').ClubLobby;
  CrazyGame: typeof import('../src/features/office/crazy/ui/CrazyGame.tsx').CrazyGame;
  CrazyPlay: typeof import('../src/features/office/crazy/ui/CrazyPlay.tsx').CrazyPlay;
  CrazyResult: typeof import('../src/features/office/crazy/ui/CrazyResult.tsx').CrazyResult;
  CrazyRoomScreen: typeof import('../src/features/office/crazy/ui/CrazyRoom.tsx').CrazyRoomScreen;
  CrazyWardrobe: typeof import('../src/features/office/crazy/ui/CrazyWardrobe.tsx').CrazyWardrobe;
} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), ui, ui.exports);
const { ClubLobby, CrazyGame, CrazyPlay, CrazyResult, CrazyRoomScreen, CrazyWardrobe } = ui.exports;
const noop = () => {}, closet = new CrazyCloset(undefined);

test('로비의 칸은 게임방에 들어온 사람이면 누구에게나 보인다. 닫아 두면 로비는 예전 그대로다', () => {
  assert.equal(canPlayCrazyArcade(), true); // 미리보기 표지가 없는 앱에서도(v1.180.0)
  const lobby = (crazy?: () => void) => renderToStaticMarkup(React.createElement(ClubLobby, { room: undefined, rooms: [], nick: '한솔', send: noop, close: noop, crazy }));
  const plain = lobby(), withTile = lobby(noop);
  assert.doesNotMatch(plain, /미친놈들/);
  assert.match(withTile, /<button[^>]*aria-label="미친놈들 아케이드"/);
  assert.equal(withTile.replace(/<button[^>]*aria-label="미친놈들 아케이드".*?<\/button>/, ''), plain);
  const host = readFileSync('src/features/office/club/ClubHost.tsx', 'utf8');
  assert.match(host, /crazy=\{canPlayCrazyArcade\(\)\?/);
});

test('로비의 목록: 동료가 연 방이 다른 게임의 방과 함께 보이고, 들어갈 수 없으면 까닭이 보인다', () => {
  const ad = (room: number, more: Partial<CrazyAd> = {}): CrazyAd => ({ room, host: 'bob', title: `방 ${room}`, count: 1, max: 4, playing: false, rules: 'x', crew: [], left: [], ...more });
  const show = (crazies: CrazyAd[]) => renderToStaticMarkup(React.createElement(ClubLobby, { room: undefined, rooms: [], nick: '한솔', send: noop, close: noop, crazy: noop, crazies, nameOf: () => '밥', me: 'me' }));
  const rows = (html: string) => [...html.matchAll(/class="cl-entry".*?<strong[^>]*>(.*?)<\/strong><span>(.*?)<\/span><\/div><small>(.*?)<\/small><button([^>]*)>(.*?)<\/button>/g)].map(([, title, who, count, attrs, word]) => [title, who, count, /aria-disabled/.test(attrs), word.replace(/<svg.*?<\/svg>/, '')]);
  const html = show([ad(1, { count: 4 }), ad(2, { count: 3 }), ad(3, { playing: true, count: 2 }), ad(4, { playing: true, left: [memberKey('me')] })]);
  assert.deepEqual(rows(html), [
    ['방 2', '미친놈들 아케이드 · 밥 외 2명', '3/4명', false, '참가'], ['방 4', '미친놈들 아케이드 · 밥', '1/4명', false, '돌아가기'],
    ['방 1', '미친놈들 아케이드 · 밥 외 3명', '4/4명', true, '정원 마감'], ['방 3', '미친놈들 아케이드 · 밥 외 1명', '2/4명', true, '하는 중'],
  ]);
  assert.match(html, /전체 <span>4<\/span>.*모집 중 <span>2<\/span>.*진행 중 <span>2<\/span>/);
  assert.match(show([]), /아직 열린 방이 없어요/);
});

test('인터넷 방: 방장은 규칙을 고르고, 손님은 보기만 하며 제 자리의 것만 고른다. 판이 도는 중이면 돌아갈 수 있다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), room = after(crazyRoom({ title: '점심 내기', max: 4, quick: false }, '한솔', undefined, 0), { type: 'join', who: 'pc2', user: 'bob', name: '밥', kit: 'mask', style: { hue: 1, toot: 1 } });
  const show = (more: Partial<CrazyRoomLive>, others = 1) => renderToStaticMarkup(React.createElement(CrazyRoomScreen, {
    room: others ? room : after(room, { type: 'leave', at: 1 }), live: { leading: true, host: 'pc1', others, playing: false, cut: false, opened: false, onBegin: noop, onPair: noop, ...more },
    change: noop, artOf: () => art, air: null, back: false, prefs: CRAZY_PREFS, onPrefs: noop, closet, onStart: () => true, onLeave: noop,
  }));
  const lead = show({}), guest = show({ leading: false, host: 'pc2' }), busy = show({ playing: true }), alone = show({}, 0);
  const locked = (html: string) => [...html.matchAll(/<ul class="cz-maps".*?<\/ul>/gs)][0][0].match(/aria-disabled="true"/g)?.length ?? 0;
  assert.deepEqual([locked(lead), locked(guest), locked(busy)], [0, Object.keys(CRAZY_MAPS).length, Object.keys(CRAZY_MAPS).length]);
  assert.match(lead, /점심 내기 · 2\/4명/);
  assert.match(lead, /자리 섞기/); assert.doesNotMatch(guest, /자리 섞기/);
  assert.match(guest, /맵과 규칙은 방장만 바꿀 수 있어요\./);
  assert.match(guest, /자리로 옮기기/); assert.doesNotMatch(guest, /연습 상대 부르기/);
  assert.match(busy, /판으로 돌아가기/); assert.match(busy, /내 자리는 연습 상대가 잇고 있어요/);
  // 한 키보드로 둘이 하기는 아무도 없을 때만 고를 수 있다.
  assert.doesNotMatch(lead + guest, /옆 사람과 둘이/); assert.match(alone, /옆 사람과 둘이/);
  assert.match(alone, /혼자서는 시작할 수 없어요/);
  assert.match(show({ cut: true }), /인터넷이 잠깐 끊겼어요/);
});

test('세부 규칙의 줄: 바꾼 것이 있을 때만 보이고, 방장은 켜고 끄며 손님은 무엇이 바뀌었는지 본다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), tuned = { fuse: 1, gifts: false }, own = { ...CRAZY_PREFS, tune: { ...CRAZY_TUNE, walk: 9 } };
  const show = (tune: typeof tuned | undefined, prefs: typeof CRAZY_PREFS, live?: Partial<CrazyRoomLive>) => renderToStaticMarkup(React.createElement(CrazyRoomScreen, {
    room: { ...open(), tune }, live: live && { leading: true, host: 'pc1', others: 1, playing: false, cut: false, opened: false, onBegin: noop, onPair: noop, ...live },
    change: noop, artOf: () => art, air: null, back: false, prefs, onPrefs: noop, closet, onStart: () => true, onLeave: noop,
  }));
  /** 줄의 고르는 것마다 [글, 골랐는지, 잠겼는지]. 줄이 없으면 null. */
  const row = (html: string) => { const [found] = /aria-label="세부 규칙".*?<\/div>/s.exec(html) ?? []; return found ? [...found.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, name]) => [name, /aria-pressed="true"/.test(attrs), /aria-disabled/.test(attrs)]) : null; };
  assert.equal(row(show(undefined, CRAZY_PREFS)), null, '바꾼 것이 없으면 줄도 없다');
  // 방장(이 PC 안의 방도): 방이 처음 값이어도 내 조절판에 바꾼 것이 있으면 켤 수 있다.
  for (const live of [undefined, {}]) {
    assert.deepEqual(row(show(undefined, own, live)), [['기본', true, false], ['1가지 바꿈', false, false]]);
    assert.deepEqual(row(show(tuned, own, live)), [['기본', false, false], ['2가지 바꿈', true, false]], '방이 가진 것이 먼저다');
  }
  // 손님: 방이 바꾼 규칙으로 할 때만 보이고, 내 조절판은 상관없다.
  assert.equal(row(show(undefined, own, { leading: false })), null);
  assert.deepEqual(row(show(tuned, own, { leading: false })), [['기본', false, true], ['2가지 바꿈', true, true]]);
  // 가리키지 않아도 무엇이 바뀌었는지 적혀 있다.
  for (const live of [undefined, {}, { leading: false }]) assert.match(show(tuned, own, live), /바꾼 규칙: 풍선이 터지기까지 3초 → 1초 · 빈 곳에 뿌리기 끔</);
  assert.doesNotMatch(show(undefined, own), /바꾼 규칙:/);
  // 줄이 열이 되는 방(다른 PC 의 동료가 없을 때)은 먼저 촘촘해진다 — 앱 창의 처음 크기에서 맨 아래의 설명이 가려지지 않게(crazy.css).
  const long = (html: string) => /class="cz-picked" data-long="(\d)"/.exec(html)?.[1];
  assert.deepEqual([show(tuned, own), show(tuned, own, { others: 0 }), show(tuned, own, {}), show(undefined, CRAZY_PREFS)].map(long), ['1', '1', undefined, undefined]);
  // 한 키보드로 둘이 하면 '누구 것' 줄이 더 있다.
  const two = (tune?: typeof tuned) => renderToStaticMarkup(React.createElement(CrazyRoomScreen, { room: { ...after(open(), { type: 'guest' }), tune }, change: noop, artOf: () => art, air: null, back: false, prefs: CRAZY_PREFS, onPrefs: noop, closet, onStart: () => true, onLeave: noop }));
  assert.deepEqual([two(), two(tuned)].map(long), ['1', '2']);
});

test('인터넷 판의 화면: 멈춤 대신 메뉴이고 조절판이 없으며, 도는 판으로 돌아오면 준비를 거치지 않는다', () => {
  const net = new Internet(CALM, 21), pcs = gather(net, 2), art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]);
  kick(net, pcs, 21);
  const { game } = pcs[1].party, { mode, map, goal, pace, tune, players } = game!.sync.sure;
  const show = (cut = false) => renderToStaticMarkup(React.createElement(CrazyPlay, {
    setup: { seed: 0, mode, map, goal, pace, tune, players: players.map(({ team, kit, spot }) => ({ team: team as 0 | 1, kit, spot })) }, looks: game!.people.map(({ name }) => ({ name, art })), mine: [game!.mine], air: null, known: new Set<number>(), closet, skill: 1, onSkill: noop,
    prefs: { ...CRAZY_PREFS, panel: true }, onPrefs: noop, tune, onTune: noop, online: { session: {} as never, game: game!, cut }, onLeave: noop, onDone: noop,
  }));
  const ready = show();
  assert.match(ready, /aria-label="메뉴"/);
  assert.doesNotMatch(ready, /조절판|멈춤|빨리 감기/);
  assert.match(ready, /data-mine="true" title="p1"/);
  assert.match(ready, /방귀가 조여 오기까지/);
  assert.match(ready, /cz-keys/, '시작하기 전에는 키를 알려 준다');
  net.run(4000);
  assert.doesNotMatch(show(), /cz-keys/, '돌아온 판은 바로 이어진다');
  assert.match(show(true), /인터넷이 잠깐 끊겼어요/);
});

test('남의 방에 들어가는 동안에는 기다리는 화면이 뜨고 그만둘 수 있다', () => {
  const html = renderToStaticMarkup(React.createElement(CrazyGame, { order: { room: 7, host: 'bob', title: '밥의 방', count: 1, max: 4, playing: false, rules: 'x', crew: [], left: [] }, me: { name: '한솔', user: 'me' }, onExit: noop }));
  assert.match(html, /밥의 방<\/b>방에 들어가고 있어요/);
  assert.match(html, /그만두기/);
  assert.doesNotMatch(html, /놀이판|방 채팅/);
});

test('방: 여덟 자리와 고르는 것 · 채팅 · 준비가 있고, 바로 시작이면 판이 열린다', () => {
  const show = (quick: boolean) => renderToStaticMarkup(React.createElement(CrazyGame, { order: { title: '점심 내기', max: 4, quick }, me: { name: '한솔' }, onExit: noop }));
  const room = show(false), play = show(true);
  assert.match(room, /점심 내기/);
  assert.deepEqual([...room.matchAll(/data-spot="(\d)"/g)].map((found) => found[1]).sort(), [...'01234567']); // 시작 자리마다 사람이나 부르기 단추가 하나씩
  assert.equal(room.match(/연습 상대 부르기/g)!.length, 4);
  for (const word of ['한솔', '뿡대리', '개인전', '팀전', '승패', '버티기', '점수전', '목숨', '빠르기', '느긋', '미친', ...Object.values(CRAZY_MAPS).map(({ short }) => short), '순한 맛', '방향제', '마스크', '산데비스탄', '응가 2개', '옆 사람', '방귀 색', '초록', '무지개', '방귀 소리', '부우욱', '뿌지직', '준비', '자리 섞기', '아이템 설명', '로비로']) assert.ok(room.includes(word), word);
  assert.match(room, /aria-label="방 채팅"/);
  assert.doesNotMatch(room + play, / disabled=""/);
  assert.match(play, /aria-label="놀이판"/);
  for (const word of ['방귀가 조여 오기까지', '내 아이템', '길이', '풍선', '속도', '안전화', '장갑', '탈것', '빈손', '규칙 조절판', '방으로']) assert.ok(play.includes(word), word);
});

test('낮은 창에서 굴러가는 것은 고르는 줄뿐이다: 안내 한 줄과 준비 단추는 그 밖에 남아 늘 보인다', () => {
  const room = renderToStaticMarkup(React.createElement(CrazyGame, { order: { title: '점심 내기', max: 4, quick: false }, me: { name: '한솔' }, onExit: noop }));
  const [, rolls, stays] = /class="cz-picked">(.*?)<\/div><span class="cz-spring">(.*)/s.exec(room.split('<aside')[1])!;
  for (const word of ['방식', '승패', '목숨', '빠르기', '연습 상대', '사람', '비상용', '방귀 색', '방귀 소리']) assert.ok(rolls.includes(`aria-label="${word}"`), word);
  assert.doesNotMatch(rolls, /cz-tank|cz-status/);
  assert.match(stays, /class="cz-status".*class="cz-tank"/s);
});

test('판과 아이템 그림을 도트째로 늘리지 않는다: 배율 125 · 175%에서 글자가 깨지고 도트의 크기가 들쭉날쭉해진다', () => {
  const css = readFileSync('src/features/office/crazy/ui/crazy.css', 'utf8');
  for (const [rule] of css.matchAll(/[^{}]*\{[^{}]*image-rendering[^{}]*\}/g)) assert.doesNotMatch(rule, /cz-frame|cz-pixels|cz-icon|cz-face|cz-swatch|cz-stand/);
});

test('판의 사람 목록: 목숨이 여럿이면 남은 목숨이, 점수전이면 점수와 남은 시간이 보인다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), looks = ['한솔', '뿡대리', '가스과장', '트림주임'].map((name) => ({ name, art }));
  const show = (goal?: CrazyGoal) => renderToStaticMarkup(React.createElement(CrazyPlay, {
    setup: { seed: 1, mode: 'team', map: 'office', goal, tune: { ...CRAZY_TUNE }, players: looks.map((_, spot) => ({ team: CRAZY_SIDES[spot], kit: 'none', spot })) },
    looks, mine: [0], air: null, known: new Set<number>(), closet, skill: 1, onSkill: noop, prefs: CRAZY_PREFS, onPrefs: noop, onLeave: noop, onDone: noop,
  }));
  const once = show(), lives = show({ kind: 'lives', count: 3 }), time = show({ kind: 'time', count: 2 });
  assert.match(once, /2명 남음/);
  assert.doesNotMatch(once, /목숨|점</);
  assert.equal(lives.match(/aria-label="목숨 3개"/g)!.length, 4);
  assert.match(lives, /목숨 6개/);
  assert.match(time, /남은 시간<\/span><b>2:00/);
  assert.equal(time.split('cz-folks')[1].split('</section>')[0].match(/<b>0<\/b>/g)!.length, 6); // 네 사람과 두 팀
});

test('내 아이템: 비상용 칸에 산데비스탄이 있으면 무엇이 되는지 말한다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), looks = ['한솔', '뿡대리'].map((name) => ({ name, art }));
  const play = renderToStaticMarkup(React.createElement(CrazyPlay, {
    setup: { seed: 1, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE }, players: looks.map((_, spot) => ({ team: spot, kit: 'sande', spot })) },
    looks, mine: [0], air: null, known: new Set<number>(), closet, skill: 1, onSkill: noop, prefs: CRAZY_PREFS, onPrefs: noop, onLeave: noop, onDone: noop,
  }));
  assert.match(play, /title="Q 를 누르면 3초 동안 남들만 느려져요"/);
  assert.match(play, /<small>산데비스탄<\/small>/);
});

test('둘이 할 때의 아이템 칸은 좁으므로 비상용의 이름을 짧게 적는다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), looks = ['한솔', '옆 사람'].map((name) => ({ name, art }));
  const show = (mine: number[]) => renderToStaticMarkup(React.createElement(CrazyPlay, {
    setup: { seed: 1, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE }, players: looks.map((_, spot) => ({ team: spot, kit: 'mask', spot })) },
    looks, mine, air: null, known: new Set<number>(), closet, skill: 1, onSkill: noop, prefs: CRAZY_PREFS, onPrefs: noop, onLeave: noop, onDone: noop,
  }));
  assert.match(show([0]), /<small>마스크, 저절로 써요<\/small>/);
  assert.equal(show([0, 1]).match(/<small>마스크<\/small>/g)!.length, 2);
  assert.match(show([0, 1]), /<section class="cz-screen cz-play"[^>]*data-pair/);
  assert.doesNotMatch(show([0]), /data-pair/);
});

test('치장 창: 벌마다 한 줄 · 조각마다 한 칸이고, 못 연 것은 무엇을 하면 열리는지 말하며 눌러도 입지 않는다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]);
  const show = (names = ['한솔'], team = false) => renderToStaticMarkup(React.createElement(CrazyWardrobe, {
    counts: { crazyDone: 1, crazyBoom: 150 }, fresh: [{ set: 2, part: 0 }], look: { name: '한솔', art, style: CRAZY_STYLES[0] }, wear: [1, 0, 0, 0], onWear: noop,
    names, pad: 0, onPad: noop, team, angle: 'a', reduce: false, onToot: noop, onClose: noop,
  }));
  const html = show(), cells = [...html.matchAll(/<button[^>]*class="cz-piece"([^>]*)>(.*?)<\/button>/g)].map(([, attrs, inner]) => ({ name: /aria-label="([^"]*)"/.exec(attrs)![1], on: /aria-pressed="true"/.test(attrs), locked: /aria-disabled="true"/.test(attrs), fresh: inner.includes('새로') }));
  assert.equal(cells.length, (CRAZY_SETS.length + 1) * CRAZY_PARTS.length);
  assert.deepEqual(cells.filter(({ on }) => on).map(({ name }) => name), ['기본 풍선', '기본 방귀 줄기', '기본 몸', '별가루 꼬리']);
  assert.equal(cells.filter(({ locked }) => locked).length, CRAZY_SETS.length * CRAZY_PARTS.length - 2);
  assert.deepEqual(cells.filter(({ fresh }) => fresh).map(({ name }) => name), ['어니언 스킨']);
  assert.ok(cells.some(({ name, locked }) => locked && name === `러프 풍선, 아직 못 열었어요: ${CRAZY_SETS[1].pieces[1].feat.goal}`));
  assert.match(html, /role="dialog" aria-modal="true" aria-label="치장"/);
  assert.match(html, /28가지 가운데 2가지를 열었어요/);
  assert.match(html, /지금 입은 것.*별가루 꼬리/s);
  assert.doesNotMatch(html, / disabled=""|누구 것/);
  assert.match(show(['한솔', '옆 사람']), /aria-label="누구 것"/);
});

test('방의 치장 단추: 아직 보지 못한 조각이 있으면 몇 가지인지 알리고, 줄기를 입었으면 방귀 색 줄에 그 색이 골라져 있다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), mine = new CrazyCloset(undefined), room = open(), dressed = after(room, { type: 'style', at: 0, style: { ...CRAZY_STYLES[0], wear: [0, 0, 1, 0] } });
  mine.add('crazyDone', 5);
  const show = (at: CrazyRoom, closet: CrazyCloset, seen: number[] = []) => renderToStaticMarkup(React.createElement(CrazyRoomScreen, { room: at, change: noop, artOf: () => art, air: null, back: false, prefs: { ...CRAZY_PREFS, closet: seen }, onPrefs: noop, closet, onStart: () => true, onLeave: noop }));
  const button = (html: string) => /<\/svg>치장(.*?)<\/button>/.exec(html)![1].replace(/<[^>]*>/g, '');
  assert.deepEqual([show(room, closet), show(room, mine), show(room, mine, [10]), show(room, mine, [10, 11])].map(button), ['', '새로 2', '새로 1', '']);
  const hues = (html: string) => [...(/aria-label="방귀 색".*?<\/div>/s.exec(html)![0]).matchAll(/<button([^>]*)>/g)].map(([, attrs]) => /aria-pressed="true"/.test(attrs));
  assert.deepEqual(hues(show(room, mine)), [true, false, false, false, false]);
  assert.deepEqual(hues(show(dressed, mine)), [false, false, false, false, false, true]);
});

test('내 곁의 치장 단추: 이 화면에서 고르는 사람에게만 하나씩 달려 있다. 연습 상대와 다른 PC 의 동료에게는 없다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), live: CrazyRoomLive = { leading: true, host: 'pc1', others: 1, playing: false, cut: false, opened: false, onBegin: noop, onPair: noop };
  const show = (room: CrazyRoom, live?: CrazyRoomLive) => renderToStaticMarkup(React.createElement(CrazyRoomScreen, { room, live, change: noop, artOf: () => art, air: null, back: false, prefs: CRAZY_PREFS, onPrefs: noop, closet, onStart: () => true, onLeave: noop }));
  const beside = (html: string) => [...html.matchAll(/class="cz-hanger" aria-label="([^"]*)의 치장 고치기"/g)].map(([, name]) => name).sort();
  assert.deepEqual(beside(show(open())), ['한솔']);
  assert.deepEqual(beside(show(after(open(), { type: 'guest' }))), ['옆 사람', '한솔']);
  const net = after(open(), { type: 'join', who: 'pc2', user: 'bob', name: '밥', kit: 'mask', style: { hue: 1, toot: 1 } });
  assert.deepEqual([beside(show(net, live)), beside(show(net, { ...live, leading: false, host: 'pc2' }))], [['한솔'], ['한솔']], '손님도 제 것은 고친다');
});

test('결과: 이 판에서 열린 치장이 있으면 이름과 입는 곳을 알린다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), looks = ['한솔', '뿡대리'].map((name) => ({ name, art })), match = createCrazyMatch({ seed: 1, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE }, players: looks.map((_, team) => ({ team, kit: 'none' })) });
  match.over = { at: 10, winner: 0 };
  const show = (gained?: { set: number; part: 0 | 1 | 2 | 3 }[]) => renderToStaticMarkup(React.createElement(CrazyResult, { match, looks, mine: [0], gained, onRoom: noop }));
  assert.doesNotMatch(show(), /새 치장/); assert.doesNotMatch(show([]), /새 치장/);
  assert.match(show([{ set: 1, part: 0 }, { set: 2, part: 0 }]), /<b>별가루 꼬리 · 어니언 스킨<\/b>새 치장이 열렸어요\. 방의 치장 단추에서 입어요\./);
  assert.match(show([{ set: 1, part: 0 }, { set: 2, part: 0 }, { set: 3, part: 1 }]), /<b>별가루 꼬리 외 2가지<\/b>/);
});

test('재우기의 결과: 이기면 우리가 카드 위에 올라서고, 지면 잠들지 않은 거대 명훈카와가 앉는다', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[0]), looks = ['한솔', '뿡대리'].map((name) => ({ name, art }));
  const standing = (winner: number) => {
    const match = createCrazyMatch({ seed: 1, mode: 'boss', map: 'office', tune: { ...CRAZY_TUNE }, players: looks.map(() => ({ team: 0, kit: 'none' })) });
    match.over = { at: 10, winner };
    const html = renderToStaticMarkup(React.createElement(CrazyResult, { match, looks, mine: [0], onRoom: noop, onAgain: noop }));
    return [...(html.split('cz-stand')[1] ?? '').split('<h2>')[0].matchAll(/width="(\d+)" height="(\d+)"/g)].map((found) => `${found[1]}x${found[2]}`);
  };
  assert.deepEqual(standing(0), ['256x384', '256x384']); // 32×48 도트를 여덟 배로
  assert.deepEqual(standing(1), ['576x648']); // 96×108 도트를 여섯 배로
});

test('새 폴더의 글: 통로는 crazySession.ts 하나로만 쓰고 서버도 파일도 부르지 않으며, 앱에서 쓰지 않기로 한 말이 없다', () => {
  const files = (readdirSync('src/features/office/crazy', { recursive: true }) as string[]).filter((name) => /\.(ts|tsx|css)$/.test(name));
  assert.ok(files.length > 25);
  for (const name of files) {
    const text = readFileSync(`src/features/office/crazy/${name}`, 'utf8');
    assert.doesNotMatch(text, /supabase|(?<![a-z])fetch\(|WebSocket|liveblocks|officeLiveClient|sendDeed/i, name);
    if (!name.endsWith('crazySession.ts')) assert.doesNotMatch(text, /electronAPI/, name);
    // 주석은 빼고 본다.
    const shown = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const word of ['치우기', '치웁니다', '치웠', '삭제', '없애기', '초기화', '모션', '이 브라우저', '다시 실행', '종료', 'font-style:italic']) assert.ok(!shown.includes(word), `${name}: ${word}`);
  }
});
