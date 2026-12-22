/**
 * 얼음땡 술래 고르기(v1.170.0 — 한솔 결정 8): 방장이 대기실에서 '방장 · 무작위 · 한 사람 지정'을 고른다.
 *  - 술래는 판이 시작될 때 정해지고(start 의 hunter), '다시 모이기'에서 지운다. 방장이 술래면 아무것도 싣지 않는다 — 옛 앱의 방과 같다.
 *  - 통로: 방 광고(1)의 없어도 되는 새 칸 hunter(술래의 자리 번호). 어긋난 값은 그 칸만 버린다(방은 그대로 읽는다).
 *  - 옛 앱(v1.169.0 이하)이 낀 방: 참가(3)에 '술래 고르기를 안다'(can)가 없던 사람이 있으면 방장이 술래로 남는다.
 *  - 판의 순서: 술래가 0번(freezeLineup). 연습 상대 판에서도 같다.
 * 그리고 위쪽 메뉴로 연 보드게임 방이 판을 시작할 때 고른 탁자(playTable — 결정 13)도 같은 꼴의 없어도 되는 칸이다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { parseOfficeClubFrame } from '../src/shared/officeLive.ts';
import type { OfficeClubFrame, OfficeLiveEvent } from '../src/shared/officeLive.ts';
import { changeRoom, gameNotes, hunterLegacyNote, newRoom, pickHunter } from '../src/features/office/club/clubRules.ts';
import type { ClubRoom, Member } from '../src/features/office/club/clubRules.ts';
import { RoomDecoder, roomFrames } from '../src/features/office/club/clubWire.ts';
import { CLUB_CAN_HUNTER, CLUB_CAN_SETTLE, ClubNetwork } from '../src/features/office/club/clubNetwork.ts';
import { freezeLineup } from '../src/features/office/club/freezeGame.ts';
import { matchRecord } from '../src/features/office/club/matchRecords.ts';

const people: Member[] = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, name: '사람' + i, bot: false }));
const [a, b, c, d] = people;
const join = (r: ClubRoom, who: Member) => changeRoom(r, { type: 'join' }, who)!;
const freezeRoom = () => join(join(join(newRoom({ type: 'create', game: 'freeze', title: '술래잡기', max: 8 }, a), b), c), d);

test('결정 8: 술래는 판이 시작될 때 정해진다 — 방장 · 무작위 · 지정. 방장이면 싣지 않고, 다시 모이면 지운다', () => {
  const room = freezeRoom();
  assert.equal(gameNotes.freeze, '술래는 방장이 정해요.');
  assert.equal(changeRoom(room, { type: 'start' }, a)!.hunter, undefined, '고르지 않으면 앞 버전처럼 방장');
  assert.equal(changeRoom(room, { type: 'start', hunter: 'host' }, a)!.hunter, undefined);
  assert.equal(changeRoom(room, { type: 'start', hunter: a.id }, a)!.hunter, undefined, '방장을 고른 것은 싣지 않는다');
  assert.equal(changeRoom(room, { type: 'start', hunter: c.id }, a)!.hunter, c.id);
  assert.equal(changeRoom(room, { type: 'start', hunter: 'nobody' }, a)!.hunter, undefined, '방에 없는 사람이면 방장');
  // 무작위는 방의 모든 사람(방장 포함)에서 고른다.
  assert.equal(pickHunter(room, 'random', () => 2), c.id);
  assert.equal(pickHunter(room, 'random', () => 4), undefined, '방장이 뽑히면 싣지 않는다');
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) seen.add(changeRoom(room, { type: 'start', hunter: 'random' }, a)!.hunter ?? 'host');
  assert.deepEqual([...seen].sort(), ['b', 'c', 'd', 'host']);
  // 방장만 시작한다(술래를 고른 시작도).
  assert.throws(() => changeRoom(room, { type: 'start', hunter: b.id }, b), /방장만/);
  // 다시 모이면 술래를 지운다 — 다음 판에 다시 고른다.
  const ended = changeRoom(changeRoom(room, { type: 'start', hunter: d.id }, a)!, { type: 'finish', winner: 'runners' }, a)!;
  assert.equal(ended.phase, 'result');
  assert.equal(ended.hunter, d.id);
  const again = changeRoom(ended, { type: 'reset' }, a)!;
  assert.equal(again.phase, 'waiting');
  assert.equal(again.hunter, undefined);
  assert.equal(changeRoom(again, { type: 'start', hunter: b.id }, a)!.hunter, b.id, '다시 모인 뒤에도 고른다');
  // 얼음땡이 아니면 술래가 없다.
  const chess = join(newRoom({ type: 'create', game: 'chess', title: '체스', max: 2 }, a), b);
  assert.equal(changeRoom(chess, { type: 'start', hunter: b.id }, a)!.hunter, undefined);
});

test('결정 8: 연습 상대 판도 술래를 고른다 — 나 · 무작위 · 연습 상대', () => {
  const practice = (hunter?: string) => newRoom({ type: 'create', game: 'freeze', title: '연습', max: 4, quick: true, ...(hunter ? { hunter } : {}) }, a);
  assert.equal(practice().hunter, undefined);
  const bot = practice('bot-1');
  assert.equal(bot.phase, 'play');
  assert.equal(bot.hunter, 'bot-1');
  assert.deepEqual(freezeLineup(bot.players, bot.hunter).map((p) => p.id), ['bot-1', a.id, 'bot-2', 'bot-3']);
  assert.ok(['bot-1', 'bot-2', 'bot-3', undefined].includes(practice('random').hunter));
});

test('결정 8: 판의 순서는 술래가 0번, 나머지는 방의 순서 그대로 — 술래가 방장이면 방의 순서와 같다(옛 앱과 같은 판)', () => {
  assert.deepEqual(freezeLineup(people, undefined).map((p) => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(freezeLineup(people, 'a').map((p) => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(freezeLineup(people, 'c').map((p) => p.id), ['c', 'a', 'b', 'd']);
  assert.deepEqual(freezeLineup(people, 'd').map((p) => p.id), ['d', 'a', 'b', 'c']);
  assert.deepEqual(freezeLineup(people, 'x').map((p) => p.id), ['a', 'b', 'c', 'd'], '모르는 사람이면 방의 순서');
  assert.equal(freezeLineup(people, 'b').length, 4);
});

test('결정 8: 통로 — 술래는 방 광고의 없어도 되는 칸 hunter(자리 번호)로, 옛 앱은 그 칸 없이 방장이 술래인 같은 방으로 읽는다', () => {
  const playing = changeRoom(freezeRoom(), { type: 'start', hunter: c.id }, a)!;
  const frames = roomFrames(playing);
  assert.equal(frames[0].hunter, 2, 'c 는 방의 세 번째 자리');
  const parsed = parseOfficeClubFrame(JSON.parse(JSON.stringify(frames[0])))!;
  assert.equal(parsed.hunter, 2);
  const decoded = new RoomDecoder().read(a.id, parsed, people);
  assert.equal(decoded?.hunter, c.id);
  assert.deepEqual(decoded?.players.map((p) => p.id), playing.players.map((p) => p.id), '참가 순서는 그대로');
  // 옛 앱: 모르는 칸을 버리고 읽는다 → 술래 없음(방장).
  const { hunter: _gone, ...old } = parsed;
  void _gone;
  assert.equal(new RoomDecoder().read(a.id, old as OfficeClubFrame, people)?.hunter, undefined);
  // 방장이 술래면 칸을 싣지 않는다 · 대기 중에는 싣지 않는다.
  assert.equal(roomFrames(changeRoom(freezeRoom(), { type: 'start' }, a)!)[0].hunter, undefined);
  assert.equal(roomFrames(freezeRoom())[0].hunter, undefined);
  // 어긋난 값은 그 칸만 버린다(방은 그대로 읽는다).
  for (const bad of [0, 4, 8, -1, 1.5, '2', null]) {
    const one = parseOfficeClubFrame({ ...frames[0], hunter: bad });
    assert.ok(one, String(bad));
    assert.equal(one!.hunter, undefined, String(bad));
  }
  const waiting = roomFrames(freezeRoom())[0];
  assert.equal(parseOfficeClubFrame({ ...waiting, hunter: 1 })!.hunter, undefined, '대기 중인 방의 술래는 읽지 않는다');
});

test('결정 13 · 통로: 위쪽 메뉴로 연 보드게임 방은 판을 시작할 때 고른 탁자를 없어도 되는 칸 playTable 로 싣는다', () => {
  const open = join(newRoom({ type: 'create', game: 'chess', title: '체스', max: 2 }, a), b);
  const started = changeRoom(open, { type: 'start', playTable: 77 }, a)!;
  assert.equal(started.playTable, 77);
  const packet = roomFrames(started)[0];
  assert.equal(packet.playTable, 77);
  assert.equal(packet.table, undefined, '방의 탁자(table)는 그대로 비어 있다 — 옛 앱은 앞 버전처럼 읽는다');
  assert.equal(new RoomDecoder().read(a.id, parseOfficeClubFrame(JSON.parse(JSON.stringify(packet)))!, people)?.playTable, 77);
  assert.equal(roomFrames(open)[0].playTable, undefined, '대기 중에는 싣지 않는다');
  // F 로 연 방(table 이 있다)은 그 탁자를 그대로 쓴다.
  const tabled = join(newRoom({ type: 'create', game: 'chess', title: '체스', max: 2, table: 5 }, a), b);
  const both = changeRoom(tabled, { type: 'start', playTable: 77 }, a)!;
  assert.equal(both.playTable, undefined);
  assert.equal(roomFrames(both)[0].playTable, undefined);
  // 다시 모이면 지운다. 어긋난 값은 그 칸만 버린다.
  const ended = changeRoom(changeRoom(started, { type: 'leave' }, b)!, { type: 'reset' }, a);
  assert.equal(ended?.playTable, undefined);
  for (const bad of [0, -3, 2 ** 33, 1.5, 'x']) assert.equal(parseOfficeClubFrame({ ...packet, playTable: bad })?.playTable, undefined, String(bad));
  // 연습 상대와 바로 시작하는 판도 고른 탁자를 쓴다.
  assert.equal(newRoom({ type: 'create', game: 'othello', title: '연습', max: 2, quick: true, playTable: 9 }, a).playTable, 9);
});

/** 같은 사무실의 PC 여럿. old 에 든 사람은 옛 앱 — 보낼 때 모르는 칸(can)을 싣지 않는다. */
function office(t: TestContext, old: ReadonlySet<string>) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 19, 3) });
  const sockets = new Map<string, (e: OfficeLiveEvent) => void>();
  const online = new Set<string>();
  const joins: OfficeClubFrame[] = [];
  const nets: ClubNetwork[] = [];
  const connect = (me: Member) => {
    online.add(me.id);
    const net = new ClubNetwork(me, people, {
      meter: async () => ({ on: true, here: [...online] }),
      listen: (fn) => { sockets.set(me.id, fn); return () => { sockets.delete(me.id); }; },
      send: (packet) => {
        const sent: OfficeClubFrame = structuredClone(packet);
        if (old.has(me.id)) delete sent.can;
        if (sent.q[0] === 3) joins.push(sent);
        for (const [peer, fn] of [...sockets]) if (peer !== me.id) fn({ t: 'club', u: me.id, frame: structuredClone(sent) });
      },
    });
    nets.push(net);
    return net;
  };
  const tick = (ms: number) => { for (; ms > 0; ms -= 100) t.mock.timers.tick(Math.min(100, ms)); };
  const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  t.after(() => { for (const net of nets) net.dispose(); t.mock.timers.reset(); });
  return { connect, tick, settle, joins };
}

async function gathered(t: TestContext, old: ReadonlySet<string>, guests: Member[]) {
  const w = office(t, old);
  const host = w.connect(a), nets = guests.map((g) => w.connect(g));
  host.open(); for (const net of nets) net.open();
  await w.settle(); w.tick(100);
  assert.equal(await host.update('', { type: 'create', game: 'freeze', title: '술래잡기', max: 8 }), '');
  w.tick(100);
  const id = host.read()[0].id;
  for (const net of nets) { const p = net.update(id, { type: 'join' }); w.tick(300); assert.equal(await p, ''); }
  return { ...w, host, nets, id };
}

test('결정 8: 새 앱끼리는 방장이 고른 술래가 모두에게 같다 — 참가 소식에 "술래 고르기를 안다"를 싣는다', async (t) => {
  const w = await gathered(t, new Set(), [b, c]);
  assert.ok(w.joins.every((one) => one.can! & CLUB_CAN_HUNTER));
  const room = w.host.read()[0];
  assert.deepEqual(w.host.legacy(room), []);
  assert.equal(await w.host.update(w.id, { type: 'start', hunter: c.id }), '');
  w.tick(300);
  for (const net of [w.host, ...w.nets]) assert.equal(net.read()[0].hunter, c.id);
  for (const net of w.nets) assert.deepEqual(net.legacy(net.read()[0]), [], '남의 방이면 빈 목록');
});

test('결정 8: 옛 앱이 낀 방은 방장이 술래로 남는다 — 고른 술래를 싣지 않고, 대기실이 까닭을 말한다', async (t) => {
  const w = await gathered(t, new Set([c.id]), [b, c]);
  const room = w.host.read()[0];
  assert.deepEqual(w.host.legacy(room), [c.id]);
  assert.equal(hunterLegacyNote(['사람2']), '사람2 님은 옛 버전 앱이라 이번 판은 방장이 술래예요.');
  assert.equal(await w.host.update(w.id, { type: 'start', hunter: b.id }), '');
  w.tick(300);
  for (const net of [w.host, ...w.nets]) assert.equal(net.read()[0].hunter, undefined, '모두가 방장을 술래로 본다');
  // 옛 앱이 나가면 다시 고를 수 있다(연습 상대는 늘 이 앱 안이다).
  const left = w.nets[1].update(w.id, { type: 'leave' }); w.tick(300); await left;
  assert.deepEqual(w.host.legacy(w.host.read()[0]), []);
});

test('거지갱스터의 칩 바꿀 시간(v1.175.0)은 모두가 아는 앱일 때만 쓴다 — 옛 앱이 낀 판은 예전 규칙 그대로다', async (t) => {
  for (const old of [new Set<string>(), new Set([c.id])]) {
    const w = office(t, old), host = w.connect(a), nets = [w.connect(b), w.connect(c)];
    host.open(); for (const net of nets) net.open();
    await w.settle(); w.tick(100);
    assert.equal(await host.update('', { type: 'create', game: 'gang', title: '한 판', max: 4 }), '');
    w.tick(100);
    const id = host.read()[0].id;
    for (const net of nets) { const p = net.update(id, { type: 'join' }); w.tick(300); assert.equal(await p, ''); }
    assert.deepEqual(host.legacy(host.read()[0], CLUB_CAN_SETTLE), [...old]);
    assert.equal(await host.update(id, { type: 'start', settle: true }), '');
    w.tick(300);
    assert.equal(host.read()[0].moves.length, old.size ? 0 : 1);
    for (const net of nets) assert.deepEqual(net.read()[0].cards, host.read()[0].cards);
    for (const net of [host, ...nets]) net.dispose();
    t.mock.timers.reset();
  }
});

test('결정 8: 기록 — 얼음땡의 이기고 짐과 상대는 고른 술래 기준이다', () => {
  const ended = changeRoom(changeRoom(freezeRoom(), { type: 'start', hunter: c.id }, a)!, { type: 'finish', winner: 'hunter' }, a)!;
  assert.equal(ended.resultCode, 1);
  assert.equal(matchRecord(ended, c.id)?.outcome, 'win', '술래가 이겼다');
  assert.deepEqual(matchRecord(ended, c.id)?.peers.map((p) => p.id), [a.id, b.id, d.id], '술래의 상대는 도망자 모두');
  assert.equal(matchRecord(ended, a.id)?.outcome, 'loss', '방장은 이번 판의 도망자');
  assert.deepEqual(matchRecord(ended, a.id)?.peers.map((p) => p.id), [c.id], '도망자의 상대는 술래 하나');
  const plain = changeRoom(changeRoom(freezeRoom(), { type: 'start' }, a)!, { type: 'finish', winner: 'runners' }, a)!;
  assert.equal(matchRecord(plain, a.id)?.outcome, 'loss', '고르지 않으면 앞 버전처럼 방장이 술래');
  assert.equal(matchRecord(plain, b.id)?.outcome, 'win');
});
