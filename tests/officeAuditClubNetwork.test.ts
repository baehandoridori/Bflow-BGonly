/**
 * 게임방 통로의 점검 고침(club 갈래) — 가짜 시계와 같은 사무실의 PC 여럿(ClubNetwork 여러 개)으로 본다.
 *  - club-01: 방장이 자리를 오래 비웠다 돌아와도 끝난 방이 되살아나지 않는다(참가자가 나가기를 한 번 보낸다 — 통로 모양은 그대로).
 *  - club-02: 참가하던 방이 내가 나가지 않았는데 사라지면 까닭을 한 번 알린다. 내가 나간 것 · 같은 방장의 새 방으로 치운 것은 알리지 않는다.
 *  - club-04 · live-02: 하루 몫을 다 쓰면(spent) 사람이 드나들어도 보내지 않고, 까닭을 안내하며, 닫기 · 나가기만 보낸다. 사람 목록은 지우지 않는다.
 *  - club-10: 연습 상대하고만 하는 판에서 수만 늘어난 광고는 한 번 더 보내지 않는다(단계 · 명단이 바뀐 광고는 그대로 한 번 더).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';
import { CLUB_GONE, CLUB_LIMIT, ClubNetwork } from '../src/features/office/club/clubNetwork.ts';
import type { ClubRoom, Member } from '../src/features/office/club/clubRules.ts';
import { legalActions } from '../src/features/office/board/index.ts';
import { gangAction, type GangState } from '../src/features/office/cards/gang.ts';

const people: Member[] = ['a', 'b', 'c'].map((id, i) => ({ id, name: '사람' + i, bot: false }));
const [a, b, c] = people;
const GRACE = 125_000;
const play = (r: ClubRoom) => ({ type: 'play' as const, started: r.started, ply: r.state!.ply, action: legalActions(r.state!)[0] });

/** 같은 사무실: 접속해 있는(online) PC 끼리만 서로 보이고, 보낸 것은 곧바로 받는다. 사무실을 떠나는 것은 dispose() + online 에서 빼기다. */
function office(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 18, 3) });
  const sockets = new Map<string, (e: OfficeLiveEvent) => void>();
  const online = new Set<string>();
  const sent: { from: string; q: number[] }[] = [];
  const nets: ClubNetwork[] = [];
  const meters = new Map<string, 'normal' | 'slow' | 'spent'>();
  const join = (me: Member) => {
    online.add(me.id);
    const net = new ClubNetwork(me, people, {
      meter: async () => ({ on: online.has(me.id), here: [...online], ...(meters.has(me.id) ? { gamePace: meters.get(me.id) } : {}) }),
      listen: (fn) => { sockets.set(me.id, fn); return () => { if (sockets.get(me.id) === fn) sockets.delete(me.id); }; },
      send: (packet) => {
        sent.push({ from: me.id, q: packet.q.slice() });
        if (!online.has(me.id)) return;
        for (const [peer, fn] of [...sockets]) if (peer !== me.id && online.has(peer)) fn({ t: 'club', u: me.id, frame: structuredClone(packet) });
      },
    });
    nets.push(net);
    return net;
  };
  /** 누가 있는지를 모두에게 다시 알린다(메인의 here). */
  const presence = () => {
    for (const [id, fn] of [...sockets]) fn({ t: 'here', people: online.has(id) ? [...online].filter((p) => p !== id).map((u) => ({ s: '0000000' + u, u, at: { v: 1, k: 's', x: 0, z: 0, d: 'D' } })) : [] });
  };
  /** 게임 몫(game — v1.170.0 부터 걷기 몫 pace 와 따로 센다)의 상태를 알린다. 걷기 몫은 넉넉하다. */
  const status = (id: string, game: 'normal' | 'slow' | 'spent', on = true) => sockets.get(id)?.({ t: 'status', on, pace: 'normal', ...(game === 'normal' ? {} : { game }) });
  /** 걷기 몫만 다 썼다(게임 몫은 넉넉하다). */
  const walked = (id: string) => sockets.get(id)?.({ t: 'status', on: true, pace: 'spent' });
  /** 시간을 잘게 보낸다(타이머가 부르는 때의 시각이 맞게). */
  const tick = (ms: number) => { for (; ms > 0; ms -= 500) t.mock.timers.tick(Math.min(500, ms)); };
  const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  const open = async (net: ClubNetwork) => { net.open(); await settle(); tick(100); };
  t.after(() => { for (const net of nets) net.dispose(); t.mock.timers.reset(); });
  return { online, sent, join, presence, status, walked, tick, settle, open, meters };
}

/** a 가 연 오목 방에 b 가 들어가 판을 시작한 데까지. */
async function playing(t: TestContext) {
  const world = office(t);
  const host = world.join(a), guest = world.join(b);
  await world.open(host); await world.open(guest);
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '점심 대국', max: 2 }), '');
  world.tick(100);
  const id = host.read()[0].id;
  const joining = guest.update(id, { type: 'join' }); world.tick(200);
  assert.equal(await joining, '');
  assert.equal(await host.update(id, { type: 'start' }), ''); world.tick(200);
  assert.equal(guest.read()[0].phase, 'play');
  return { ...world, host, guest, id };
}

test('club-01 ①: 방장이 판 도중 사무실을 2분 넘게 비웠다 돌아오면 판은 "참가자가 나가서" 끝나고, 처음 온 사람에게도 진행 중으로 보이지 않는다', async (t) => {
  const w = await playing(t);
  // 방장이 다른 화면으로 갔다(게임방이 내려가고, 조금 뒤 사무실 접속도 떨어진다).
  w.host.dispose(); w.online.delete(a.id); w.presence();
  w.tick(GRACE + 2_000);
  assert.deepEqual(w.guest.read(), [], '참가자는 방장을 2분 넘게 못 보면 방을 치운다');
  assert.equal(w.guest.takeNotice(), CLUB_GONE.lost, '까닭을 알린다');
  assert.equal(w.guest.takeNotice(), '', '한 번만');
  assert.equal(w.host.read()[0].phase, 'play', '떠나 있던 방장의 판은 그대로다');
  // 방장이 돌아와 옛 판을 다시 광고한다 → 참가자가 나가기를 한 번 보낸다 → 방장의 판이 끝난다.
  w.online.add(a.id); w.host.open(); w.presence(); await w.settle(); w.tick(3_000);
  const ended = w.host.read()[0];
  assert.equal(ended.phase, 'result');
  assert.equal(ended.resultCode, 3);
  assert.equal(ended.result, '참가자가 나가서 게임을 마쳤어요.');
  assert.deepEqual(ended.players.map((p) => p.id), [a.id]);
  assert.equal(w.sent.filter((one) => one.from === b.id && one.q[0] === 5).length, 1, '나가기는 한 번(옛 앱의 방장도 그대로 받는 모양)');
  assert.deepEqual(w.guest.read(), [], '참가자에게 끝난 방이 되살아나지 않는다');
  // 그 뒤 로비를 처음 연 사람에게 진행 중인 판이 보이지 않는다.
  const viewer = w.join(c); w.presence(); await w.open(viewer); w.tick(3_000);
  assert.ok(viewer.read().every((room) => room.phase !== 'play'), JSON.stringify(viewer.read().map((room) => room.phase)));
});

test('club-01 ③: 방장이 1분 비운 사이 참가자가 나가기를 눌렀어도, 방장이 돌아오면 판이 끝난다', async (t) => {
  const w = await playing(t);
  w.host.dispose(); w.online.delete(a.id); w.presence();
  w.tick(30_000);
  assert.equal(await w.guest.update(w.id, { type: 'leave' }), '', '방장이 없어도 나가기는 바로 끝난다');
  assert.equal(w.guest.takeNotice(), '', '내가 나간 것은 알리지 않는다');
  w.tick(30_000);
  w.online.add(a.id); w.host.open(); w.presence(); await w.settle(); w.tick(3_000);
  assert.equal(w.host.read()[0].phase, 'result');
  assert.equal(w.host.read()[0].resultCode, 3);
  assert.deepEqual(w.guest.read(), []);
});

test('club-01: 끝난 방의 결과 광고나 나를 담지 않은 광고에는 나가기를 보내지 않는다', async (t) => {
  const w = await playing(t);
  w.host.dispose(); w.online.delete(a.id); w.presence();
  w.tick(GRACE + 2_000);
  // 방장이 돌아오기 전에 판을 끝냈다(결과 광고) — 참가자는 아무것도 보내지 않는다.
  w.online.add(a.id); w.host.open();
  assert.equal(await w.host.update(w.id, { type: 'leave' }), '', '방장이 방을 닫는다');
  w.presence(); await w.settle(); w.tick(3_000);
  assert.equal(w.sent.filter((one) => one.from === b.id && one.q[0] === 5).length, 0);
});

test('club-02: 방장이 방을 닫으면 참가자에게 까닭을 알리고, 내가 나간 것에는 알리지 않는다', async (t) => {
  const w = await playing(t);
  assert.equal(await w.host.update(w.id, { type: 'leave' }), '');
  w.tick(1_000);
  assert.deepEqual(w.guest.read(), []);
  assert.equal(w.guest.takeNotice(), CLUB_GONE.closed);
  assert.equal(w.host.takeNotice(), '', '닫은 방장 자신에게는 알리지 않는다');
  // 내가 나가면 조용하다.
  assert.equal(await w.host.update('', { type: 'create', game: 'chess', title: '두 번째', max: 2 }), '');
  w.tick(200);
  const second = w.host.read()[0].id;
  const joining = w.guest.update(second, { type: 'join' }); w.tick(200);
  assert.equal(await joining, '');
  const leaving = w.guest.update(second, { type: 'leave' }); w.tick(500);
  assert.equal(await leaving, '');
  assert.equal(w.guest.takeNotice(), '');
});

test('club-02: 돌아왔는데 그사이 방이 끝났으면 알리고, 같은 방장의 새 방으로 옛 방을 치울 때는 알리지 않는다', async (t) => {
  const w = await playing(t);
  // 참가자가 잠깐 다른 화면을 본 사이 방장이 방을 닫았다(닫는 신호를 놓쳤다).
  w.guest.dispose();
  assert.equal(await w.host.update(w.id, { type: 'leave' }), '');
  w.tick(1_000);
  await w.open(w.guest);
  w.tick(6_000);
  assert.deepEqual(w.guest.read(), []);
  assert.equal(w.guest.takeNotice(), CLUB_GONE.rejoin);
  // 다시 같은 일인데 이번에는 방장이 곧바로 새 방을 열었다 → 새 방의 광고가 옛 방을 치운다(알리지 않는다).
  assert.equal(await w.host.update('', { type: 'create', game: 'gomoku', title: '새 판', max: 2 }), '');
  w.tick(200);
  const second = w.host.read()[0].id;
  const joining = w.guest.update(second, { type: 'join' }); w.tick(200);
  assert.equal(await joining, '');
  w.guest.dispose();
  assert.equal(await w.host.update(second, { type: 'leave' }), '');
  assert.equal(await w.host.update('', { type: 'create', game: 'gomoku', title: '또 새 판', max: 2 }), '');
  w.tick(200);
  await w.open(w.guest); w.tick(6_000);
  assert.ok(w.guest.read().every((room) => room.id !== second));
  assert.equal(w.guest.takeNotice(), '');
});

test('club-02 · club-04: 하루 몫을 다 쓴 참가자가 게임방을 다시 열면, 방이 끝났다고 하지 않고 하루 몫 때문이라고 알린다', async (t) => {
  const w = await playing(t);
  // 참가자가 잠깐 다른 화면을 본 사이 하루 몫을 다 썼다. 방장의 방은 그대로다.
  w.guest.dispose();
  w.meters.set(b.id, 'spent');
  w.tick(5_000); // 방장이 판을 시작하며 한 번 더 보낸 광고까지 지나간 뒤(방장은 바뀐 것이 없으면 다시 광고하지 않는다)
  const before = w.sent.filter((s) => s.from === b.id).length;
  await w.open(w.guest);
  w.tick(6_000);
  assert.equal(w.sent.filter((s) => s.from === b.id).length, before, '다시 왔다는 소식을 보내지 못한다');
  assert.deepEqual(w.guest.read(), [], '그 판은 이어 갈 수 없어 치운다(앞 버전과 같다)');
  assert.equal(w.guest.takeNotice(), CLUB_GONE.spent, '까닭은 하루 몫이다 — 방이 끝났다고 하지 않는다');
  assert.equal(w.host.read()[0].phase, 'play', '방장의 방은 실제로 끝나지 않았다');
});

test('club-04 · live-02: 참가자가 하루 몫을 다 쓰면 사람이 드나들어도 보내지 않고 까닭을 말한다 — 나가기는 보낸다', async (t) => {
  const w = await playing(t);
  w.status(b.id, 'spent');
  assert.equal(w.guest.limit(), 'spent');
  assert.equal(w.guest.read()[0]?.players[0].offline, false, '사람 목록은 그대로다(지우면 125초 뒤 남의 방을 지운다)');
  w.presence(); w.tick(GRACE + 2_000);
  assert.equal(w.guest.read()[0]?.phase, 'play', '사람이 드나들어도 방은 그대로 보인다');
  assert.equal(w.guest.limit(), 'spent', '사람이 드나든다고 다시 보내는 상태로 돌아가지 않는다');
  const before = w.sent.filter((one) => one.from === b.id).length;
  w.presence(); w.tick(2_000);
  assert.equal(w.sent.filter((one) => one.from === b.id).length, before, '찾기 신호도 보내지 않는다');
  // 내 차례가 아니어도 같은 까닭 — 보낼 수 없는 것을 '방장과 연결' 문제로 말하지 않는다.
  assert.equal(await w.guest.update(w.id, { type: 'spectate' }), CLUB_LIMIT.spent);
  const leaving = w.guest.update(w.id, { type: 'leave' }); w.tick(500);
  assert.equal(await leaving, '');
  assert.equal(w.host.read()[0].phase, 'result', '나가기는 하루 몫을 다 쓴 뒤에도 방장에게 닿는다');
  assert.equal(w.host.read()[0].resultCode, 3);
});

test('club-04: 방장이 하루 몫을 다 쓰면 남이 보는 방의 판을 움직이지 않고, 연습 판과 방 닫기는 그대로 된다', async (t) => {
  const world = office(t);
  const host = world.join(a), guest = world.join(b);
  await world.open(host); await world.open(guest);
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '모집', max: 2 }), '');
  world.tick(100);
  const id = host.read()[0].id;
  const joining = guest.update(id, { type: 'join' }); world.tick(200);
  assert.equal(await joining, '');
  world.status(a.id, 'spent');
  world.presence(); world.tick(1_000);
  assert.equal(await host.update(id, { type: 'start' }), CLUB_LIMIT.spent, '방장 길(시작 · 수 · 연습 상대)도 같은 안내');
  assert.equal(await host.update(id, { type: 'bot' }), CLUB_LIMIT.spent);
  assert.equal(host.read()[0].phase, 'waiting');
  const sentBefore = world.sent.filter((one) => one.from === a.id && one.q[0] === 1).length;
  // 참가자가 나간다: 방장은 나가기는 받는다(광고는 못 보내도 그쪽은 스스로 나간다).
  const leaving = guest.update(id, { type: 'leave' }); world.tick(6_000);
  assert.equal(await leaving, '');
  assert.deepEqual(host.read()[0].players.map((p) => p.id), [a.id]);
  assert.equal(world.sent.filter((one) => one.from === a.id && one.q[0] === 1).length, sentBefore, '하루 몫을 다 쓴 방장은 광고를 보내지 않는다');
  // 방을 닫는 신호는 보낸다.
  assert.equal(await host.update(id, { type: 'leave' }), '');
  world.tick(1_000);
  assert.ok(world.sent.some((one) => one.from === a.id && one.q[0] === 2));
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '모집', max: 2 }), CLUB_LIMIT.spent, '남에게 보일 방은 열지 않는다');
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '연습', max: 2, quick: true }), '', '연습 상대하고만 하는 판은 된다');
  assert.equal(host.read()[0].phase, 'play');
});

test('club-04: 하루 몫을 다 쓴 방장은 관전하러 온 사람을 받지 않는다 — 받아 두면 그 사람 화면과 방장의 방이 갈린다', async (t) => {
  const w = await playing(t);
  const third = w.join(c); w.presence(); await w.open(third); w.tick(1_000);
  assert.equal(third.read()[0]?.phase, 'play');
  w.status(a.id, 'spent');
  const knocking = third.update(w.id, { type: 'spectate' }); w.tick(6_000);
  assert.equal(await knocking, '방장에게 응답이 없어요. 연결을 확인해 주세요.');
  assert.deepEqual(w.host.read()[0].spectators, []);
});

test('결정 9: 걷기 몫만 다 쓴 사람은 게임을 그대로 한다 — 게임방은 게임 몫만 본다', async (t) => {
  const w = await playing(t);
  w.walked(a.id); w.walked(b.id);
  assert.equal(w.host.limit(), 'normal');
  assert.equal(w.guest.limit(), 'normal');
  const room = w.host.read()[0];
  const move = w.host.update(w.id, play(room)); w.tick(500);
  assert.equal(await move, '');
  assert.equal(w.guest.read()[0].state!.ply, room.state!.ply + 1, '수가 참가자에게 닿는다');
});

test('live-02: 하루 몫은 계기에서도 읽는다(소식을 못 받고 연 게임방) — 다음 날 소식이 오면 다시 보낸다', async (t) => {
  const world = office(t);
  world.meters.set(a.id, 'spent');
  const host = world.join(a);
  world.join(b);
  await world.open(host);
  assert.equal(host.limit(), 'spent');
  assert.equal(await host.update('', { type: 'create', game: 'chess', title: '모집', max: 2 }), CLUB_LIMIT.spent);
  world.status(a.id, 'normal');
  assert.equal(host.limit(), 'normal');
  assert.equal(await host.update('', { type: 'create', game: 'chess', title: '모집', max: 2 }), '');
});

test('club-10: 연습 상대하고만 하는 판은 수만 늘어난 광고를 한 번 더 보내지 않는다 — 관전자가 오면 다시 한 번 더 보낸다', async (t) => {
  const world = office(t);
  const host = world.join(a), viewer = world.join(b);
  await world.open(host); await world.open(viewer);
  const ads = () => world.sent.filter((one) => one.from === a.id && one.q[0] === 1).length;
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '혼자 연습', max: 2, quick: true }), '');
  world.tick(3_000);
  assert.equal(ads(), 2, '판이 시작된 광고(단계가 바뀜)는 한 번 더 보낸다');
  const id = host.read()[0].id;
  assert.equal(await host.update(id, play(host.read()[0])), ''); world.tick(3_000);
  const room = host.read()[0];
  assert.equal(await host.update(id, { type: 'play', ply: room.state!.ply, started: room.started }), ''); world.tick(3_000);
  assert.equal(ads(), 4, '수만 늘어난 광고는 한 번씩만');
  const watching = viewer.update(id, { type: 'spectate' }); world.tick(3_000);
  assert.equal(await watching, '');
  const watched = ads();
  assert.equal(await host.update(id, play(host.read()[0])), ''); world.tick(3_000);
  assert.equal(ads() - watched, 2, '보는 사람이 있으면 지금처럼 한 번 더 보낸다');
  assert.deepEqual(viewer.read()[0].state, host.read()[0].state);
});

test("거지갱스터: 두 사람이 같은 때에 '이대로 좋아요'를 눌러도 둘 다 실리고, 내 단추는 도중에 꺼져 보이지 않는다(v1.175.0)", async (t) => {
  const w = office(t);
  const host = w.join(a), one = w.join(b), two = w.join(c), nets = [host, one, two];
  for (const net of nets) await w.open(net);
  await host.update('', { type: 'create', game: 'gang', title: '한 판', max: 3 }); w.tick(100);
  const id = host.read()[0].id;
  for (const net of [one, two]) { const joining = net.update(id, { type: 'join' }); w.tick(300); assert.equal(await joining, ''); }
  assert.equal(await host.update(id, { type: 'start' }), ''); w.tick(2_000);
  const cards = (net: ClubNetwork) => net.read()[0].cards as GangState;
  const put = (net: ClubNetwork, to: number) => net.update(id, { type: 'play', started: net.read()[0].started, ply: cards(net).ply, action: { type: 'place', to, label: '' } });
  for (const [i, net] of nets.entries()) { const done = put(net, i + 1); w.tick(2_000); assert.equal(await done, ''); }
  const ply = cards(host).ply;
  const both = [put(one, gangAction.ready), put(two, gangAction.ready)];
  const seen: boolean[] = [];
  for (let i = 0; i < 40; i++) { w.tick(50); seen.push(cards(two).ready[2]); }
  assert.deepEqual(await Promise.all(both), ['', '']);
  for (const net of nets) assert.deepEqual([cards(net).ply, cards(net).ready], [ply + 2, [false, true, true]]);
  assert.ok(seen.every(Boolean), '누른 뒤로는 계속 눌린 모습이다');
  // 칩이 움직인 뒤에 닿은 동의는 받지 않는다: 바뀐 칩을 보고 다시 눌러야 한다.
  const late = { type: 'play' as const, started: host.read()[0].started, ply: cards(host).ply, action: { type: 'place' as const, to: gangAction.ready, label: '' } };
  await put(host, 2); w.tick(2_000); await put(host, 1); w.tick(2_000);
  const before = cards(host);
  await host.update(id, late);
  assert.equal(cards(host), before);
});
