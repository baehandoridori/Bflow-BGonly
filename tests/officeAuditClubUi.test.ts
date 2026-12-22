/**
 * 게임방 화면의 점검 고침(club 갈래) — 그려 보거나(서버 그리기) 글을 읽어 본다.
 *  - club-03: 게임 중 Esc 는 열린 겹창(승격 · 게임 방법 · 규칙)부터 닫는다 — 겹창은 data-club-layer, 닫는 단추는 data-club-dismiss.
 *  - club-04 · live-02: 하루 몫이 얼마 안 남았거나 다 썼으면 로비가 까닭을 말한다.
 *  - club-05: 대기실을 떠나는 길은 아래 단추 하나(방장 '방 닫기' · 참가자 '방 나가기'), 게임 화면 · 결과 화면도 같은 이름.
 *  - club-07: 카드게임 관전자는 보드게임처럼 '끝'을 본다(결과 화면 머리글 '경기 끝'과 같은 말 — cross-04).
 *  - club-03(리뷰 뒤): 보드게임의 겹창은 문서 순서가 쌓인 순서다(Esc 가 위에 보이는 것부터 닫는다).
 *  - club-08: '게임 방법' 창 끝의 조작 · 채팅 안내는 모든 게임이 같은 문장.
 *  - club-11: '연습 상대 N명과 바로 시작'.
 *  - cross-04 · cross-09 · cross-12: 낱말표('빼기' · '닫기'), 꺼진 단추 대신 aria-disabled.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CLUB_CHAT_NOTE, newRoom, type ClubRoom } from '../src/features/office/club/clubRules.ts';
import { CLUB_LIMIT } from '../src/features/office/club/clubNetwork.ts';
import { deal } from '../src/features/office/cards/cardRules.ts';

const result = await build({
  stdin: { contents: `
    export {clientId} from './src/features/office/club/rooms';
    export {ClubLobby} from './src/features/office/club/ClubLobby';
    export {CardTable} from './src/features/office/cards/CardTable';
    export {PlayingCard} from './src/features/office/cards/PlayingCard';
    export {MatchFX} from './src/features/office/club/MatchFX';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  packages: 'external', loader: { '.css': 'empty' }, alias: { '@': './src' },
});
const ui = { exports: {} as {
  clientId: string;
  ClubLobby: typeof import('../src/features/office/club/ClubLobby.tsx').ClubLobby;
  CardTable: typeof import('../src/features/office/cards/CardTable.tsx').CardTable;
  PlayingCard: typeof import('../src/features/office/cards/PlayingCard.tsx').PlayingCard;
  MatchFX: typeof import('../src/features/office/club/MatchFX.tsx').MatchFX;
} };
new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), ui, ui.exports);
const { ClubLobby, CardTable, PlayingCard, MatchFX, clientId } = ui.exports;
const me = { id: clientId, name: '나', bot: false };
const other = { id: 'host', name: '방장', bot: false };
const noop = () => {};
const lobby = (props: Partial<Parameters<typeof ClubLobby>[0]>) =>
  renderToStaticMarkup(React.createElement(ClubLobby, { room: undefined, rooms: [], nick: '닉네임', send: noop, close: noop, ...props }));
const source = (path: string) => readFileSync(new URL('../src/features/office/' + path, import.meta.url), 'utf8');

test('club-05 · cross-12: 로비의 머리에는 글자 단추 "닫기", 대기실에는 머리 단추가 없고 아래 단추 하나로 떠난다', () => {
  const hub = lobby({});
  assert.match(hub, /<button type="button" class="cl-done">닫기<\/button>/);
  assert.doesNotMatch(hub, /로비 닫기/);
  const mine = newRoom({ type: 'create', game: 'chess', title: '체스 한 판', max: 2 }, me);
  const hosting = lobby({ room: mine });
  assert.doesNotMatch(hosting, /cl-done|로비 닫기/);
  assert.equal(hosting.match(/방 닫기/g)?.length, 1, '방장이 떠나는 길은 하나');
  assert.doesNotMatch(hosting, /방 나가기/);
  const guest = lobby({ room: { ...newRoom({ type: 'create', game: 'chess', title: '체스 한 판', max: 2 }, other), players: [other, me] } as ClubRoom });
  assert.equal(guest.match(/방 나가기/g)?.length, 1);
  assert.doesNotMatch(guest, /방 닫기/);
});

test('club-11 · play-13: 연습 상대 수가 단추에 보이고, 얼음땡 대기실은 술래가 누구인지 말한다', () => {
  assert.match(lobby({}), /연습 상대 1명과 바로 시작/, '처음 고른 체스는 연습 상대 하나');
  const ice = newRoom({ type: 'create', game: 'freeze', title: '술래잡기', max: 8 }, me);
  const waiting = lobby({ room: ice });
  assert.match(waiting, /<small class="cl-rule">술래는 방장이 정해요\.<\/small>/);
  const chess = lobby({ room: newRoom({ type: 'create', game: 'chess', title: '체스', max: 2 }, me) });
  assert.doesNotMatch(chess, /cl-rule/);
  // 얼음땡 연습 판은 정원을 따르되 4명을 넘지 않는다(정원 2 · 3 이면 그 수) — 안내가 '정원과 따로'라고 하지 않는다.
  const text = source('club/ClubLobby.tsx');
  assert.match(text, /'얼음땡 연습 판은 정원이 더 커도 4명까지예요\.'/);
  assert.doesNotMatch(text, /정원과 따로/);
});

test('cross-04 · cross-09: 연습 상대는 "빼기", 시작할 수 없는 시작 단추는 끄지 않고 aria-disabled', () => {
  const room = newRoom({ type: 'create', game: 'gang', title: '갱스터', max: 6 }, me);
  room.players.push({ id: 'bot-1', name: '연습 상대 1', bot: true });
  const html = lobby({ room });
  assert.match(html, /aria-label="연습 상대 1 연습 상대 빼기" title="연습 상대 빼기"/);
  assert.doesNotMatch(html, /삭제|치우기/);
  assert.match(html, /class="cl-action cl-prime" aria-disabled="true"[^>]*>.*게임 시작/, '셋이 모여야 하는 거지갱스터에 둘');
  assert.doesNotMatch(html, / disabled=""/);
  const hub = lobby({});
  assert.match(hub, /<select[^>]*aria-disabled="true"/, '정원이 둘로 정해진 게임의 정원 칸');
  assert.doesNotMatch(hub, / disabled=""/);
});

test('club-04 · live-02: 하루 몫이 얼마 안 남았거나 다 썼으면 로비가 까닭을 말한다', () => {
  assert.doesNotMatch(lobby({}), /cl-limit/);
  assert.doesNotMatch(lobby({ limit: 'normal' }), /cl-limit/);
  assert.ok(lobby({ limit: 'slow' }).includes(CLUB_LIMIT.slow));
  assert.ok(lobby({ limit: 'spent' }).includes(CLUB_LIMIT.practice));
  for (const text of Object.values(CLUB_LIMIT)) assert.doesNotMatch(text, /실시간|연결|서버|presence|budget/i, text);
});

function table(room: ClubRoom) {
  return renderToStaticMarkup(React.createElement(CardTable, { room, state: room.cards!, close: noop, send: noop }));
}

test('club-05 · club-07: 카드게임의 떠나는 단추 이름은 하나 · 관전자는 끝난 판에 "끝"을 본다 · 꺼진 단추 없음', () => {
  for (const game of ['gang', 'regicide'] as const) {
    const max = game === 'gang' ? 6 : 4;
    const room = newRoom({ type: 'create', game, title: '카드', max, quick: true }, other);
    room.cards = deal(game, max, 512);
    const player = table({ ...room, players: [me, ...room.players.slice(1)] });
    assert.match(player, /class="bt-exit"[^>]*>.*?방 나가기<\/button>/);
    assert.doesNotMatch(player, / disabled=""/, game);
    const watcher = table({ ...room, spectators: [me] });
    assert.doesNotMatch(watcher, / disabled=""/, game);
    // 끝난 판: 관전자는 '끝', 참가자는 승패.
    const done = { ...room, phase: 'result' as const, result: '함께 승리했어요!', cards: { ...room.cards, winners: [0, 1] } } as ClubRoom;
    assert.match(table({ ...done, spectators: [me] }), /class="match-fx fx-end"/);
    const won = table({ ...done, players: [me, ...room.players.slice(1)] });
    assert.match(won, /class="match-fx fx-win"/);
    assert.match(won, /<button>방 나가기<\/button>/, '결과 화면의 참가자 단추도 같은 이름(누르면 같은 확인을 거친다)');
  }
  const card = renderToStaticMarkup(React.createElement(PlayingCard, { card: 3, theme: 'gang', disabled: true, onClick: noop }));
  assert.match(card, /aria-disabled="true"/);
  assert.doesNotMatch(card, / disabled=""/);
});

test('cross-04: 판이 끝난 것은 한 말로 — 관전자의 글자 그림도 결과 화면 머리글처럼 "끝"이고, 모든 결과 글자에 도트 글자가 있다', () => {
  const end = renderToStaticMarkup(React.createElement(MatchFX, { result: 'end' }));
  assert.match(end, /aria-label="끝"/);
  assert.match(source('club/ClubHost.tsx'), /<small>경기 끝<\/small>/);
  for (const result of ['win', 'loss', 'draw', 'check', 'mate', 'end'] as const) {
    const html = renderToStaticMarkup(React.createElement(MatchFX, { result }));
    const glyphs = [...html.matchAll(/<g class="match-fx-letter"[^>]*>(.*?)<\/g>/g)];
    assert.ok(glyphs.length > 0, result);
    // 글자 하나는 겹 네 장이고, 모두 그릴 모양(d)이 있다 — 도트 글자가 없는 글자는 빈칸으로 보인다.
    for (const [, inner] of glyphs) assert.equal(inner.match(/<path d="M/g)?.length, 4, `${result}: ${inner.slice(0, 80)}`);
  }
  // '끝' 한 글자도 다른 결과와 같은 글자 크기로 보이게 그림 폭을 줄인다.
  assert.match(source('club/match-fx.css'), /\.match-fx\.fx-end svg\{width:min\(59%,317px\)\}/);
});

test('club-03 · club-08: 겹창은 Esc 가 가장 위의 것부터 닫고, 게임 방법 창 끝의 안내는 모든 게임이 같은 문장', () => {
  const host = source('club/ClubHost.tsx');
  assert.match(host, /querySelectorAll<HTMLElement>\('\.club-host \[data-club-layer\]'\)/);
  assert.match(host, /querySelector<HTMLElement>\('\[data-club-dismiss\]'\)/);
  assert.match(host, /if\(e\.repeat\)return;/, '누르고 있는 Esc 가 겹창과 방을 한꺼번에 닫지 않는다');
  for (const [path, layers] of [['club/GameTable.tsx', 2], ['cards/CardTable.tsx', 1], ['cards/GangBoard.tsx', 1]] as const) {
    const text = source(path);
    assert.equal(text.match(/data-club-layer=""/g)?.length, layers, path);
    assert.equal(text.match(/data-club-dismiss=""/g)?.length, layers, path);
  }
  for (const path of ['club/GameTable.tsx', 'cards/CardTable.tsx']) {
    const text = source(path);
    assert.match(text, /\{CLUB_CHAT_NOTE\}<\/p>/, path);
    assert.match(text, /휠을 누르/, path + ' — 휠을 누르면 처음으로 돌아간다는 안내');
    assert.match(text, /aria-label="게임 방법 닫기"/, path);
    assert.match(text, /\{leaveWord\(room,clientId\)\}/, path);
    assert.doesNotMatch(text, />나가기</, path);
  }
  assert.ok(CLUB_CHAT_NOTE.endsWith('보여요.'));
  assert.doesNotMatch(host, /경기 종료/);
});

test('club-03: 보드게임의 겹창은 문서 순서가 쌓인 순서다 — 승격을 고르는 동안 게임 방법을 열어도 Esc 는 위에 보이는 승격 창부터 닫는다', () => {
  // ClubHost 는 문서의 마지막 겹창을 닫는다. 그러니 뒤에 오는 겹창이 앞의 것보다 아래에 깔리면 안 된다.
  const css = ['club/club.css', 'club/table.css'].map(source).join('\n');
  const z = (name: string) => Number(new RegExp('(^|[}\\s])\\.' + name + '\\{[^}]*?z-index:(\\d+)', 'm').exec(css)?.[2] ?? 0);
  const layers = [...source('club/GameTable.tsx').matchAll(/className="([\w-]+)"[^>]*data-club-layer=""/g)].map((m) => m[1]);
  assert.deepEqual(layers, ['bt-guide', 'club-summary'], '게임 방법이 앞, 판을 덮는 승격 고르기가 뒤');
  assert.ok(z('club-summary') > z('bt-guide'), `승격 창(${z('club-summary')})이 게임 방법(${z('bt-guide')}) 위에 쌓인다`);
  const order = layers.map(z);
  assert.deepEqual(order, [...order].sort((p, q) => p - q));
});

test('cross-09: 게임방 화면은 진짜로 끈 단추를 쓰지 않는다(카드의 disabled 는 부품의 속성 이름)', () => {
  for (const path of ['club/ClubHost.tsx', 'club/ClubLobby.tsx', 'club/GameTable.tsx', 'club/FreezeRun.tsx', 'cards/CardTable.tsx', 'cards/GangBoard.tsx', 'cards/RegicideBoard.tsx', 'cards/PlayingCard.tsx']) {
    const text = source(path).replace(/aria-disabled/g, '');
    for (const match of text.matchAll(/\sdisabled=\{/g)) {
      const tag = text.slice(0, match.index).match(/<([A-Za-z]+)[^<]*$/)?.[1];
      assert.equal(tag, 'PlayingCard', `${path}: ${text.slice(match.index! - 60, match.index! + 30)}`);
    }
  }
  for (const path of ['club/lobby.css', 'club/freeze.css', 'cards/gang.css', 'cards/gang-ranks.css', 'cards/gang-show.css', 'club/freeze-signs.css', 'cards/regicide.css', 'cards/playing-card.css']) {
    assert.doesNotMatch(source(path), /:disabled|:enabled/, path);
  }
});

test('club-12: 팀이 지는 수는 두 번 눌러 보낸다 — 같은 단추, aria-pressed, 다른 것을 누르면 풀린다', () => {
  const text = source('cards/RegicideBoard.tsx');
  assert.match(text, /aria-pressed=\{riskyYield \? armed === 'yield' : undefined\}/);
  assert.match(text, /aria-pressed=\{fatal \? armed === 'attack' : undefined\}/);
  assert.match(text, /한 번 더 누르면 양보해요/);
  assert.match(text, /한 번 더 누르면 공격해요/);
  assert.match(text, /regicideArmed\(arm,\s*s,\s*mask\)/);
});

test('결정 8 · 13: 얼음땡 대기실의 방장은 술래를 고르고(방장 · 무작위 · 한 사람), 옛 앱이 낀 방은 까닭과 함께 방장으로 묶인다. 대기실을 접어 돌아다닐 수 있다', () => {
  const mate = { id: 'mate', name: '동료', bot: false };
  const ice = { ...newRoom({ type: 'create', game: 'freeze', title: '술래잡기', max: 8 }, me), players: [me, mate, { id: 'bot-1', name: '연습 상대 1', bot: true }] } as ClubRoom;
  const picker = lobby({ room: ice, hunter: 'random', onHunter: noop, fold: noop });
  assert.match(picker, /<label class="cl-hunter">술래<select>/);
  assert.match(picker, /<option value="host">방장\(나\)<\/option><option value="random" selected="">무작위<\/option><option value="mate">동료<\/option><option value="bot-1">연습 상대 1 \(연습 상대\)<\/option>/);
  assert.doesNotMatch(picker, /술래는 방장이 정해요/, '고르는 방장에게는 안내 대신 고르는 칸');
  assert.match(picker, /<button type="button" class="cl-walk">.*돌아다니며 기다리기<\/button>/);
  const legacy = lobby({ room: ice, hunter: 'mate', onHunter: noop, legacy: ['동료'] });
  assert.match(legacy, /<select aria-disabled="true">/);
  assert.match(legacy, /<option value="host" selected="">방장\(나\)<\/option>/, '고른 사람이 있어도 방장으로 보인다');
  assert.match(legacy, /<small class="cl-rule">동료 님은 옛 버전 앱이라 이번 판은 방장이 술래예요\.<\/small>/);
  // 참가자에게는 고르는 칸이 없고 안내 한 줄이다.
  const guest = lobby({ room: { ...ice, host: mate.id, players: [mate, me] } as ClubRoom, onHunter: noop });
  assert.doesNotMatch(guest, /cl-hunter/);
  assert.match(guest, /<small class="cl-rule">술래는 방장이 정해요\.<\/small>/);
  // 대기실을 접는 단추는 접을 수 있을 때만(fold 를 받았을 때).
  assert.doesNotMatch(lobby({ room: ice }), /cl-walk/);
  // 연습 판의 술래: 얼음땡을 고른 만들기 칸에만.
  const text = source('club/ClubLobby.tsx');
  assert.match(text, /\{game === 'freeze' && <label className="cl-wide">연습 판의 술래/);
  assert.match(text, /\.\.\.\(quick && game === 'freeze' && practiceHunter !== 'host' \? \{ hunter: practiceHunter \} : \{\}\)/);
});
