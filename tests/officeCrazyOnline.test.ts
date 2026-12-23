// '미친놈들 아케이드'의 인터넷 방: 여러 PC 가 저마다 같은 판을 돌리고 누른 키만 나눈다. 여기서는 PC 여럿과 그 사이의 인터넷을 흉내 내어, 늦고 막히고
// 끊겨도 모두의 판이 끝자리까지 같은지 · 방장이 사라지면 다음 사람이 잇는지 · 들어올 수 없는 사람을 막는지를 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CRAZY_BEAT } from '../src/features/office/crazy/online/crazyGame.ts';
import { crazyRulesMark } from '../src/features/office/crazy/online/crazyRules.ts';
import { crazyMark, packInput, readCrazyNote, unpackInput } from '../src/features/office/crazy/online/crazyWire.ts';
import type { CrazyNote } from '../src/features/office/crazy/online/crazyWire.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import type { CrazyTune } from '../src/features/office/crazy/rules/types.ts';
import { CALM, Internet, ROUGH, gather, kick } from './helpers/crazyOnline.ts';
import type { Pc } from './helpers/crazyOnline.ts';

/** 25초부터 빠르게 조여 와 금세 끝나는 판. */
const SHORT: Partial<CrazyTune> = { closeAt: 25, closeGap: 1 };
/** 저마다 8초마다 2.5초씩 막히고 백 개에 하나는 사라지는, 있을 법하지 않게 나쁜 인터넷. */
const STORM = { way: 110, shake: 40, stall: 2500, every: 12_000, loss: 0.01 };

const names = (pc: Pc) => pc.room.seats.map((seat) => (seat ? `${seat.kind === 'me' ? '*' : ''}${seat.name}` : '-')).join(' ');
const leaders = (pcs: readonly Pc[]) => pcs.filter((pc) => pc.party.leading && !pc.ended).map((pc) => pc.who).join();
const finish = (net: Internet, pcs: readonly Pc[]) => { assert.ok(net.run(240_000, () => pcs.every((pc) => pc.game.over)), '판이 끝나지 않는다'); net.run(CRAZY_BEAT.tail + 3000); };

/** 모두의 확정된 판과 방이 같고, 도중에 갈린 적이 없다. */
function alike(net: Internet, pcs: readonly Pc[]): void {
  assert.equal(new Set(pcs.map((pc) => crazyMark(pc.sure))).size, 1, '확정된 판이 갈렸다');
  assert.deepEqual(pcs.map((pc) => pc.game.splits), pcs.map(() => 0));
  assert.equal(new Set(pcs.map((pc) => JSON.stringify(pc.room.seats.map((seat) => seat && [seat.name, seat.look, seat.wins, seat.ready])))).size, 1, '방이 갈렸다');
  assert.equal(net.bad, 0, '모양이 어긋난 소식이 있다');
}

test('여덟이 잔잔하지 않은 인터넷에서 한 판을 끝까지 해도 모두의 판이 끝자리까지 같다', () => {
  const net = new Internet(ROUGH, 3), pcs = gather(net, 8);
  assert.deepEqual(pcs.map((pc) => pc.at), [0, 1, 2, 3, 4, 5, 6, 7]);
  kick(net, pcs, 3, SHORT);
  assert.ok(pcs.every((pc) => pc.room.seats.every((seat) => !seat?.ready)));
  finish(net, pcs);
  alike(net, pcs);
  assert.equal(leaders(pcs), 'p0');
  const { over, players } = pcs[0].sure;
  assert.equal(pcs[0].room.seats.reduce((sum, seat) => sum + seat!.wins, 0), over!.winner < 0 ? 0 : 1);
  if (over!.winner >= 0) assert.equal(players[over!.winner].state === 'out', false);
  // 다음 판도 그대로 이어 할 수 있다.
  kick(net, pcs, 4, SHORT); net.run(500); // 판이 도는 중이라는 방의 소식은 판보다 조금 뒤에 닿는다
  assert.ok(pcs.every((pc) => pc.game.g === 2 && pc.party.playing && pc.game.driving));
});

test('몹시 나쁜 인터넷에서도 갈리지 않고, 잔잔해지면 방장이 하나다', () => {
  const net = new Internet(CALM, 14), pcs = gather(net, 6, (host) => { host.party.act({ type: 'mode', mode: 'team' }, net.now); });
  kick(net, pcs, 14, SHORT);
  net.weather = STORM;
  net.run(20_000);
  net.weather = CALM;
  net.run(8000);
  assert.equal(leaders(pcs).split(',').length, 1);
  finish(net, pcs);
  alike(net, pcs);
});

test('방장이 말없이 끊기면 다음 사람이 이어받고, 돌아온 사람은 제 자리를 되찾는다', () => {
  const net = new Internet(CALM, 5), pcs = gather(net, 4), [first, second] = pcs, rest = pcs.slice(1);
  kick(net, pcs, 5, SHORT);
  net.run(5000);
  first.cut = true;
  net.run(4500);
  assert.equal(leaders(rest), 'p1');
  assert.deepEqual(second.game.owners, [null, 'p1', 'p2', 'p3']);
  // 끊긴 방장은 제가 방장인 줄 알아도 아무것도 확정하지 않는다.
  const stopped = first.sure.tick;
  assert.ok(second.sure.tick > stopped + 60);
  net.run(1500);
  assert.equal(first.sure.tick, stopped);
  first.cut = false;
  net.run(3500);
  assert.equal(leaders(pcs), 'p1');
  assert.equal(first.party.host, 'p1');
  assert.ok(first.game.driving && first.at === 0);
  assert.deepEqual(rest.map((pc) => pc.game.owners[0]), ['p0', 'p0', 'p0']);
  finish(net, pcs);
  alike(net, pcs);
});

test('방장이 화면을 가리면 바로 다음 사람이 잇고, 모두 가리면 판이 기다린다', () => {
  const net = new Internet(CALM, 6), pcs = gather(net, 3), hide = (pc: Pc, on: boolean) => { pc.frozen = on; pc.party.hide(on, net.now); };
  kick(net, pcs, 6, SHORT);
  net.run(4000);
  hide(pcs[0], true);
  net.run(600);
  assert.equal(leaders(pcs), 'p1');
  assert.deepEqual(pcs[2].game.owners, [null, 'p1', 'p2']);
  hide(pcs[2], true);
  net.run(600);
  assert.deepEqual(pcs[1].game.owners, [null, 'p1', null]);
  hide(pcs[1], true);
  net.run(1000);
  const waits = pcs[1].sure.tick;
  net.run(20_000);
  assert.ok(pcs.every((pc) => pc.sure.tick === waits && !pc.ended), '아무도 보지 않는데 판이 흐른다');
  for (const pc of [pcs[2], pcs[0], pcs[1]]) { hide(pc, false); net.run(2500); assert.ok(pc.game.driving, `${pc.who} 가 제 자리를 되찾지 못했다`); }
  assert.ok(pcs[0].sure.tick > waits + 60);
  assert.equal(leaders(pcs).split(',').length, 1);
  finish(net, pcs);
  alike(net, pcs);
});

test('판을 두고 방으로 나와도 판은 이어지고 돌아갈 수 있다. 모두 나오면 판을 접고, 그 방에서 다시 할 수 있다', () => {
  const net = new Internet(CALM, 15), pcs = gather(net, 3), [a, b, c] = pcs, toRoom = (pc: Pc, on = true) => pc.party.hide(on, net.now, on);
  kick(net, pcs, 15);
  net.run(4000);
  toRoom(a); toRoom(c); net.run(2000);
  assert.deepEqual([leaders(pcs), ...pcs.map((pc) => pc.party.playing && pc.game.driving)], ['p1', false, true, false]);
  toRoom(a, false); net.run(1500);
  assert.ok(a.game.driving, '끝나기 전이면 제 자리로 돌아간다');
  toRoom(a); net.run(1500);
  assert.ok(b.party.playing, '하는 사람이 하나라도 있으면 판은 돈다');
  toRoom(b); net.run(1500);
  assert.deepEqual(pcs.map((pc) => [pc.party.playing, pc.party.game]), pcs.map(() => [false, null]));
  for (const pc of pcs) assert.equal(pc.room.chat.at(-1)!.text, '모두 방으로 나와서 판을 접었어요');
  assert.equal(leaders(pcs).split(',').length, 1);
  const before = pcs.map((pc) => pc.games.length);
  for (const pc of pcs) toRoom(pc, false);
  kick(net, pcs, 16, SHORT);
  assert.deepEqual(pcs.map((pc) => pc.games.length), before.map((n) => n + 1), '접은 판이 다시 열리지 않는다');
  finish(net, pcs);
  alike(net, pcs);
});

test('판을 하던 마지막 사람이 나가거나 끊기면, 방에 나와 있던 사람이 방장이 되어 판을 접는다', () => {
  for (const how of ['leave', 'cut'] as const) {
    const net = new Internet(CALM, 17), pcs = gather(net, 3), [last, ...rest] = pcs;
    kick(net, pcs, 17);
    net.run(3000);
    for (const pc of rest) pc.party.hide(true, net.now, true);
    net.run(1500);
    if (how === 'leave') last.party.leave(net.now); else last.cut = true;
    net.run(20_000);
    assert.deepEqual(rest.map((pc) => [pc.party.playing, pc.party.game]), rest.map(() => [false, null]), how);
    assert.equal(leaders(rest), 'p1', how);
  }
});

test('손님이 끊기면 연습 상대가 잇고, 나가면 자리가 비며, 새 접속으로 돌아오면 제 자리에 다시 앉는다', () => {
  const net = new Internet(CALM, 7), pcs = gather(net, 4), [host, away, quit, crash] = pcs;
  kick(net, pcs, 7, SHORT);
  net.run(3000);
  away.cut = true; quit.party.leave(net.now); crash.cut = true;
  net.run(4000);
  assert.deepEqual(host.game.owners, ['p0', null, null, null]);
  assert.equal(names(host), '*p0 p1 - p3 - - - -');
  // 앱을 껐다 켠 사람은 접속 이름이 새것이다. 같은 계정이면 그 판의 제 자리로 돌아간다.
  const back = net.pc('q3', 'u-p3').join(), stranger = net.pc('q9').join();
  away.cut = false;
  net.run(4000);
  assert.equal(stranger.ended, 'playing');
  assert.deepEqual(host.game.owners, ['p0', 'p1', null, 'q3']);
  assert.ok(away.game.driving && back.game.driving && back.at === 3);
  const live = [host, away, back];
  finish(net, live);
  alike(net, live);
  assert.equal(quit.ended, null); // 스스로 나간 사람에게는 까닭을 말하지 않는다
});

test('버전이 다르거나 · 꽉 찼거나 · 판이 돌면 들어오지 못하고 까닭을 듣는다. 내보낸 사람도 까닭을 듣고, 다시 들어올 수는 있다. 같은 계정은 나중에 온 쪽만 남는다', () => {
  const net = new Internet(CALM, 8), host = net.pc('p0').open('방', 3), join = (who: string, user?: string, rules?: string) => { const pc = net.pc(who, user).join(rules); net.run(700); return pc; };
  assert.equal(join('p1', undefined, 'r2').ended, 'version');
  const one = join('p2'), again = join('p3', 'u-p2');
  assert.equal(one.ended, 'twice');
  assert.equal(names(again), 'p0 *p2 - - - - - -');
  assert.equal(join('p4', 'u-p0').ended, 'twice');
  // 연습 상대는 사람에게 자리를 비켜 준다.
  host.party.act({ type: 'bot', at: 2 }, net.now); net.run(400);
  assert.equal(names(again), 'p0 *p2 뿡대리 - - - - -');
  const third = join('p5');
  assert.equal(names(host), '*p0 p2 p5 - - - - -');
  assert.equal(join('p6').ended, 'full');
  host.party.act({ type: 'leave', at: 2 }, net.now); net.run(400);
  assert.equal(third.ended, 'out');
  assert.equal(names(again), 'p0 *p2 - - - - - -');
  const back = join('p8', 'u-p5');
  assert.deepEqual([back.ended, names(host)], [null, '*p0 p2 p8 - - - - -']);
  host.party.act({ type: 'leave', at: 2 }, net.now); net.run(400);
  kick(net, [host, again], 1, SHORT);
  assert.equal(join('p7').ended, 'playing');
  // 아무도 없는 방에 들어가려 하면 조금 기다렸다가 그만둔다.
  const nobody = new Internet(CALM, 1), lost = nobody.pc('z').join();
  nobody.run(7000);
  assert.equal(lost.ended, 'gone');
});

test('손님은 제 자리의 것만 바꾼다. 내 화면에서는 바로 되고, 방장이 받아들이면 모두에게 같아진다', () => {
  const net = new Internet(CALM, 9), pcs = gather(net, 3), [host, guest, other] = pcs, seat = (pc: Pc, at = 1) => pc.room.seats[at]!;
  guest.party.act({ type: 'ready', at: 1 }, net.now);
  guest.party.act({ type: 'kit', at: 1, kit: 'mask' }, net.now);
  guest.party.act({ type: 'style', at: 1, style: { hue: 2, toot: 1 } }, net.now);
  guest.party.act({ type: 'say', at: 1, text: '안녕' }, net.now);
  assert.deepEqual([seat(guest).ready, seat(guest).kit, seat(guest).style.hue, seat(host).ready], [true, 'mask', 2, false]);
  net.run(500);
  for (const pc of pcs) assert.deepEqual([seat(pc).ready, seat(pc).kit, seat(pc).style.hue, pc.room.chat.map(({ name, text }) => `${name} ${text}`).join()], [true, 'mask', 2, 'p1 안녕'], pc.who);
  // 남의 자리 · 맵 · 방식 · 내보내기는 부탁할 수도 없다.
  for (const action of [{ type: 'ready', at: 0 }, { type: 'leave', at: 2 }, { type: 'map', map: 'toilet' }, { type: 'mode', mode: 'team' }, { type: 'move', at: 1, to: 2 }] as const) guest.party.act(action, net.now);
  net.run(500);
  assert.deepEqual([names(host), host.room.map, host.room.mode, seat(host, 0).ready], ['*p0 p1 p2 - - - - -', 'office', 'solo', false]);
  // 빈자리로는 스스로 옮긴다. 옮기면 모두의 준비가 풀린다.
  guest.party.act({ type: 'move', at: 1, to: 5 }, net.now);
  assert.equal(guest.at, 5);
  net.run(500);
  assert.deepEqual(pcs.map((pc) => names(pc).replace('*', '')), Array(3).fill('p0 - p2 - - p1 - -'));
  // 방장이 바꾼 것은 모두에게 간다.
  host.party.act({ type: 'mode', mode: 'team' }, net.now); host.party.act({ type: 'map', map: 'toilet' }, net.now); net.run(500);
  assert.ok(pcs.every((pc) => pc.room.mode === 'team' && pc.room.map === 'toilet'));
  // 판이 도는 동안에는 말 · 비상용 · 방귀만 바꾼다.
  kick(net, pcs, 2, SHORT);
  other.party.act({ type: 'team', at: 2 }, net.now); other.party.act({ type: 'say', at: 2, text: '아야' }, net.now); host.party.act({ type: 'map', map: 'ship' }, net.now);
  net.run(500);
  assert.ok(pcs.every((pc) => pc.room.map === 'toilet' && pc.room.chat[pc.room.chat.length - 1].text === '아야' && pc.room.seats[2]?.name === 'p2'));
});

test('치장은 들어올 때와 바꿀 때 한 번씩만 오가고, 모두의 방과 판에서 보인다. 판의 규칙에는 들어가지 않는다', () => {
  const net = new Internet(CALM, 12), host = net.pc('p0').open(), guest = net.pc('p1'), third = net.pc('p2');
  guest.style = { hue: 1, toot: 0, wear: [1, 0, 2, 0] };
  for (const pc of [guest, third]) { pc.join(); net.run(400); }
  net.run(1500);
  const pcs = [host, guest, third], wears = () => pcs.map((pc) => pc.room.seats[1]!.style.wear);
  assert.deepEqual(wears(), Array(3).fill([1, 0, 2, 0]));
  // 입은 것만 바꿔도 전해진다. 부탁 하나와 방장의 답 하나면 된다.
  const before = pcs.map(({ sent }) => sent);
  guest.party.act({ type: 'style', at: 1, style: { hue: 1, toot: 0, wear: [7, 7, 7, 7] } }, net.now);
  net.run(450);
  assert.deepEqual(wears(), Array(3).fill([7, 7, 7, 7]));
  assert.ok(pcs.reduce((sum, { sent }, i) => sum + sent - before[i], 0) <= 4, '바꿀 때 말고는 치장 때문에 보내는 것이 없다');
  // 다음 판에도 그대로 입고 나오고, 판의 규칙은 치장을 모른다.
  kick(net, pcs, 5, SHORT);
  assert.deepEqual(pcs.map((pc) => pc.game.people[1].style.wear), Array(3).fill([7, 7, 7, 7]));
  assert.doesNotMatch(JSON.stringify(host.sure), /wear/);
});

test('대기실에서 방장이 나가거나 조용하면 다음 사람이 방장이 되고, 조용한 손님은 자리를 비운다', () => {
  const net = new Internet(CALM, 10), pcs = gather(net, 4), [first, second, third, fourth] = pcs;
  first.party.leave(net.now);
  net.run(800);
  assert.deepEqual([leaders([second, third, fourth]), names(second)], ['p1', '- *p1 p2 p3 - - - -']);
  second.cut = true;
  net.run(20_000);
  assert.equal(leaders([third, fourth]), 'p2');
  assert.equal(names(fourth), '- - p2 *p3 - - - -');
  // 끊겼던 방장은 돌아오면 손님으로 다시 들어온다.
  second.cut = false;
  net.run(6000);
  assert.deepEqual([leaders([second, third, fourth]), second.party.inside, second.ended], ['p2', true, null]);
  assert.equal(new Set([second, third, fourth].map((pc) => names(pc).replace('*', ''))).size, 1);
  fourth.cut = true;
  net.run(40_000);
  assert.ok(!names(third).includes('p3'));
  // 제 줄이 끊긴 사람은 1분을 기다렸다가 방에서 나온다.
  net.run(25_000);
  assert.equal(fourth.ended, 'cut');
  assert.equal(third.ended, null);
});

test('이 PC 안에서만 하는 판 동안에는 아무도 들어오지 못하고, 혼자 있는 방은 아무것도 보내지 않는다', () => {
  const net = new Internet(CALM, 11), host = net.pc('p0').open();
  net.run(30_000);
  assert.equal(host.sent, 0);
  host.party.act({ type: 'bot', at: 1 }, net.now); host.party.act({ type: 'ready', at: 0 }, net.now);
  host.party.alone(true, net.now);
  const late = net.pc('p1').join(); net.run(500);
  assert.equal(late.ended, 'playing');
  assert.equal(host.room.seats[0]!.ready, true, '넘어가는 동안 방의 모습이 바뀌지 않는다');
  host.party.alone(false, net.now); host.party.settle(0, net.now);
  assert.deepEqual([host.room.seats[0]!.wins, host.room.seats[0]!.ready, host.party.playing], [1, false, false]);
  const next = net.pc('p2').join(); net.run(500);
  assert.equal(names(next), 'p0 뿡대리 *p2 - - - - -');
});

test('방장이 바꾼 규칙은 방에 실려 모두에게 보이고, 판은 보이는 그 값으로 열린다. 방장이 바뀌어도 방의 규칙이고 손님은 바꾸지 못한다', () => {
  const net = new Internet(CALM, 18), pcs = gather(net, 3), [host, second, third] = pcs, tune = { gifts: false, closeAt: 25, closeGap: 1 }, seen = (list: readonly Pc[]) => list.map((pc) => pc.room.tune);
  assert.deepEqual(seen(pcs), [undefined, undefined, undefined]);
  host.party.act({ type: 'ready', at: 0 }, net.now);
  host.party.act({ type: 'tune', tune }, net.now); net.run(500);
  assert.deepEqual(seen(pcs), [tune, tune, tune]);
  assert.equal(third.room.seats[0]!.ready, false, '규칙이 바뀌면 준비가 풀린다');
  second.party.act({ type: 'tune' }, net.now); net.run(500);
  assert.deepEqual(seen(pcs), [tune, tune, tune], '손님은 바꾸지 못한다');
  kick(net, pcs, 18);
  assert.deepEqual(pcs.map((pc) => pc.sure.tune), pcs.map(() => ({ ...CRAZY_TUNE, ...tune })));
  host.party.act({ type: 'tune' }, net.now); net.run(500);
  assert.deepEqual(seen(pcs), [tune, tune, tune], '판이 도는 동안에는 바뀌지 않는다');
  finish(net, pcs); alike(net, pcs);
  host.party.leave(net.now); net.run(3000);
  assert.deepEqual([leaders([second, third]), seen([second, third])], ['p1', [tune, tune]]);
  kick(net, [second, third], 19);
  assert.deepEqual([second, third].map((pc) => pc.sure.tune.closeAt), [25, 25]);
  finish(net, [second, third]);
  second.party.act({ type: 'tune' }, net.now); net.run(500);
  assert.deepEqual(seen([second, third]), [undefined, undefined], '새 방장은 처음 값으로 되돌릴 수 있다');
});

test('방의 세부 규칙은 성한 값만 받는다. 이상한 값이 섞여도 방은 그대로 받고, 앞 버전의 방처럼 아예 없어도 된다', () => {
  const net = new Internet(CALM, 19), [host] = gather(net, 2), { post } = net;
  let room: Record<string, unknown> | null = null;
  net.post = (from, note) => { if (note.k === 'room') room = JSON.parse(JSON.stringify(note.room)); post.call(net, from, note); };
  host.party.act({ type: 'map', map: 'camp' }, net.now); net.run(500);
  const read = (tune: unknown) => { const note = readCrazyNote({ k: 'room', e: 1, room: { ...room, tune } }); assert.ok(note?.k === 'room'); return note.room.tune; };
  assert.deepEqual([undefined, null, 'x', [], { fuse: 99, walk: '빠름', 모르는것: 1 }, { ...CRAZY_TUNE }].map(read), Array(6).fill(undefined));
  assert.deepEqual(read({ fuse: 2, walk: 99, puffs: false, weights: 'x' }), { fuse: 2, puffs: false });
});

test('여덟이 가만히 있는 방은 1분에 오백 건, 판은 1분에 만 이천 건을 넘지 않는다', () => {
  const net = new Internet(CALM, 12), pcs = gather(net, 8);
  let from = net.billed;
  net.run(60_000);
  assert.ok(net.billed - from < 500, `방 ${net.billed - from}`);
  kick(net, pcs, 12);
  from = net.billed;
  net.run(20_000);
  assert.ok(net.billed - from < 4000, `판 ${net.billed - from}`);
});

test('소식은 모양을 보고, 어긋나면 그것만 버린다', () => {
  const net = new Internet(CALM, 13), pcs = gather(net, 2), seen = new Map<string, CrazyNote>(), { post } = net;
  net.post = (from, note) => { seen.set(note.k, note); post.call(net, from, note); };
  kick(net, pcs, 13, SHORT);
  net.run(4000);
  for (const [kind, note] of seen) assert.deepEqual(readCrazyNote(JSON.parse(JSON.stringify(note))), JSON.parse(JSON.stringify(note)), kind);
  const world = JSON.parse(JSON.stringify(seen.get('world'))) as Record<string, unknown>;
  for (const bad of [null, [], 'x', {}, { k: 'what' }, { ...world, owners: [] }, { ...world, lanes: 'x' }, { ...world, match: { tick: 1 } }, { ...world, at: Infinity }, { k: 'keys', g: 1, l: [[9, 0, 0, 0, 0]] }, { k: 'keys', g: 1, l: [[0, 0, 0, 0]] },
    { k: 'act', n: 1, a: { type: 'map', map: 'toilet', at: 0 } }, { k: 'act', n: 1, a: { type: 'say', at: 0, text: 'ㅋ'.repeat(500) } }, { k: 'no', to: 'p1', why: 'mood' }, { k: 'room', e: 1, room: { seats: [] } }]) assert.equal(readCrazyNote(bad), null, JSON.stringify(bad)?.slice(0, 60));
  for (let v = 0; v < 512; v++) if ((v & 7) < 5 && ((v >> 3) & 7) < 5) assert.equal(packInput(unpackInput(v)), v);
});

test('규칙의 지문은 늘 같고, 판의 지문은 값 하나만 달라도 달라진다', () => {
  assert.match(crazyRulesMark(), /^[0-9a-f]{16}$/);
  assert.equal(crazyRulesMark(), crazyRulesMark());
  const value = { a: [1, 0.1 + 0.2, 'x', null, true], b: { c: -0 } };
  assert.equal(crazyMark(value), crazyMark(JSON.parse(JSON.stringify(value))));
  assert.notEqual(crazyMark(value), crazyMark({ ...value, a: [1, 0.3, 'x', null, true] }));
});
