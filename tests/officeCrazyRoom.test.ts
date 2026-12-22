// '미친놈들 아케이드'의 방: 누가 있고, 무엇을 골랐고, 언제 시작할 수 있는가. 그리고 로비의 칸은 미리보기에서만 보인다.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { changeCrazyRoom, crazyBlocked, crazyEntry, crazyNext, crazyReady, crazyRoom, crazyTalk } from '../src/features/office/crazy/crazyRoom.ts';
import type { CrazyRoom, CrazyRoomAction } from '../src/features/office/crazy/crazyRoom.ts';
import { canPlayCrazyArcade } from '../src/features/playground/featureFlag.ts';

const open = (max = 8, quick = false) => crazyRoom({ title: '점심 내기', max, quick }, '한솔');
const after = (room: CrazyRoom, ...actions: CrazyRoomAction[]) => actions.reduce(changeCrazyRoom, room);
const who = (room: CrazyRoom) => room.seats.map((seat) => seat?.name ?? '-').join(' ');
const kinds = (room: CrazyRoom) => room.seats.map((seat) => seat?.kind ?? '-').join(' ');
const teams = (room: CrazyRoom) => room.seats.map((seat) => seat?.team ?? '-').join('');
const ready = (room: CrazyRoom) => room.seats.map((seat) => (seat ? Number(seat.ready) : '-')).join('');
const everyone = (room: CrazyRoom) => after(room, ...room.seats.flatMap((seat, at): CrazyRoomAction[] => (seat && !seat.ready ? [{ type: 'ready', at }] : [])));

test('처음에는 나와 연습 상대 셋이고, 정원이 작으면 그만큼이다. 바로 시작은 정원을 채운다', () => {
  assert.equal(who(open()), '한솔 뿡대리 가스과장 구린내차장 - - - -');
  assert.equal(kinds(open(2)), 'me bot - - - - - -');
  assert.equal(kinds(open(3)), 'me bot bot - - - - -');
  assert.equal(kinds(open(8, true)), 'me bot bot bot bot bot bot bot');
  assert.equal(kinds(open(5, true)), 'me bot bot bot bot - - -');
  // 이름과 생김새는 겹치지 않고, 팀은 번갈아 나뉜다.
  const full = open(8, true);
  assert.equal(new Set(full.seats.map((seat) => seat!.name)).size, 8);
  assert.equal(new Set(full.seats.map((seat) => seat!.look)).size, 8);
  assert.equal(teams(full), '01010101');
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
  const lopsided = after(open(2), { type: 'mode', mode: 'team' }, { type: 'team', at: 1 }, { type: 'ready', at: 0 });
  assert.notEqual(crazyBlocked(lopsided), null);
  assert.deepEqual(crazyNext(lopsided, false), rest);
});

test('자리 · 팀 · 맵 · 방식을 바꾸면 준비가 풀린다. 비상용과 실력은 그대로 둔다', () => {
  const all = everyone(open(4));
  const changes: CrazyRoomAction[] = [
    { type: 'leave', at: 2 }, { type: 'guest' }, { type: 'team', at: 1 }, { type: 'map', map: 'store' }, { type: 'mode', mode: 'team' },
  ];
  for (const action of changes) assert.doesNotMatch(ready(after(all, action)), /1/, action.type);
  assert.equal(ready(after(all, { type: 'kit', at: 0, kit: 'mask' }, { type: 'skill', skill: 2 })), '1111----');
  // 같은 것을 다시 고른 것은 바꾼 것이 아니다.
  assert.equal(after(all, { type: 'map', map: 'office' }), all);
  // 판에 들어갈 때도 풀린다 — 도중에 방으로 돌아와도 저절로 다시 시작하지 않는다.
  assert.equal(ready(after(all, { type: 'start' })), '0000----');
});

test('시작할 수 없으면 까닭을 말한다: 혼자 · 한쪽 팀이 빔 · 한 팀이 다섯', () => {
  assert.equal(crazyBlocked(open()), null);
  const alone = after(open(2), { type: 'leave', at: 1 });
  assert.match(crazyBlocked(alone)!, /혼자서는/);
  assert.equal(crazyReady(everyone(alone)).all, false);
  // 넷이 0 1 0 1 로 나뉘어 있다.
  const oneSide = after(open(), { type: 'mode', mode: 'team' }, { type: 'team', at: 1 }, { type: 'team', at: 3 });
  assert.match(crazyBlocked(oneSide)!, /한쪽 팀이 비어/);
  assert.equal(crazyReady(everyone(oneSide)).all, false);
  assert.equal(crazyBlocked(after(oneSide, { type: 'mode', mode: 'solo' })), null);
  const five = after(open(8, true), { type: 'mode', mode: 'team' }, { type: 'team', at: 1 });
  assert.match(crazyBlocked(five)!, /네 명까지/);
});

test('판에는 앉은 차례대로 들어가고, 이 키보드의 사람 번호는 나 · 옆 사람 차례다', () => {
  const room = after(open(), { type: 'leave', at: 1 }, { type: 'guest' }, { type: 'kit', at: 1, kit: 'poop' }, { type: 'bot', at: 7 });
  assert.equal(kinds(room), 'me guest bot bot - - - bot');
  const { people, players, mine } = crazyEntry(room);
  assert.deepEqual(people.map((seat) => seat.name), ['한솔', '옆 사람', '가스과장', '구린내차장', '뿡대리']);
  assert.deepEqual(players[1], { team: 1, kit: 'poop' });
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
  assert.equal(team.seats.map((seat) => seat?.wins ?? '-').join(''), '0101----');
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

// ── 화면 ────────────────────────────────────────────────────────────────────

const bundle = await build({
  stdin: {
    contents: `
      export { ClubLobby } from './src/features/office/club/ClubLobby';
      export { CrazyGame } from './src/features/office/crazy/ui/CrazyGame';
    `, resolveDir: process.cwd(), loader: 'tsx',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', packages: 'external', loader: { '.css': 'empty' }, alias: { '@': './src' },
});
const ui = { exports: {} as {
  ClubLobby: typeof import('../src/features/office/club/ClubLobby.tsx').ClubLobby;
  CrazyGame: typeof import('../src/features/office/crazy/ui/CrazyGame.tsx').CrazyGame;
} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), ui, ui.exports);
const { ClubLobby, CrazyGame } = ui.exports;
const noop = () => {};

test('로비의 칸은 미리보기에서만 보인다. 없을 때의 로비는 예전 그대로다', () => {
  assert.equal(canPlayCrazyArcade(), false); // 앱 · 시험에는 미리보기 표지가 없다
  assert.equal(canPlayCrazyArcade(true), true);
  const lobby = (crazy?: () => void) => renderToStaticMarkup(React.createElement(ClubLobby, { room: undefined, rooms: [], nick: '한솔', send: noop, close: noop, crazy }));
  const plain = lobby(), withTile = lobby(noop);
  assert.doesNotMatch(plain, /미친놈들/);
  assert.match(withTile, /<button[^>]*aria-label="미친놈들 아케이드"/);
  assert.equal(withTile.replace(/<button[^>]*aria-label="미친놈들 아케이드".*?<\/button>/, ''), plain);
  const host = readFileSync('src/features/office/club/ClubHost.tsx', 'utf8');
  assert.match(host, /crazy=\{canPlayCrazyArcade\(\)\?/);
});

test('방: 여덟 자리와 고르는 것 · 채팅 · 준비가 있고, 바로 시작이면 판이 열린다', () => {
  const show = (quick: boolean) => renderToStaticMarkup(React.createElement(CrazyGame, { order: { title: '점심 내기', max: 4, quick }, me: { name: '한솔' }, onExit: noop }));
  const room = show(false), play = show(true);
  assert.match(room, /점심 내기/);
  assert.equal(room.match(/class="cz-seat"/g)!.length, 8);
  for (const word of ['한솔', '뿡대리', '개인전', '팀전', '사무실', '창고', '테라스', '순한 맛', '방향제', '마스크', '응가 2개', '옆 사람', '준비']) assert.ok(room.includes(word), word);
  assert.match(room, /aria-label="방 채팅"/);
  assert.doesNotMatch(room + play, / disabled=""/);
  assert.match(play, /aria-label="놀이판"/);
  assert.match(play, /방귀가 조여 오기까지/);
});

test('새 폴더의 글: 서버도 실시간 통로도 파일도 부르지 않고, 앱에서 쓰지 않기로 한 말이 없다', () => {
  const files = (readdirSync('src/features/office/crazy', { recursive: true }) as string[]).filter((name) => /\.(ts|tsx|css)$/.test(name));
  assert.ok(files.length > 25);
  for (const name of files) {
    const text = readFileSync(`src/features/office/crazy/${name}`, 'utf8');
    assert.doesNotMatch(text, /electronAPI|supabase|(?<![a-z])fetch\(|WebSocket|liveblocks|officeLiveClient|sendDeed/i, name);
    // 주석은 빼고 본다.
    const shown = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const word of ['치우기', '치웁니다', '치웠', '삭제', '없애기', '초기화', '모션', '이 브라우저', '다시 실행', '종료', 'font-style:italic']) assert.ok(!shown.includes(word), `${name}: ${word}`);
  }
});
