/**
 * club-01(리뷰 뒤): 참가자가 '방장과 연결이 끊겨 방이 닫혔어요'를 보거나 방장이 없는 사이 방을 나간 뒤 게임방 화면을 닫고 사무실에 있어도,
 * 방장이 돌아와 옛 판을 다시 알리면 판이 끝난다 — 사무실에 있는 동안 늘 듣는 줄(rooms.ts 의 watchClubPlayers)이 끝난 방의 광고를
 * 게임방 통로(ClubNetwork.overhear)에 넘기고, 그 방에 들어 있던 PC 가 나가기(kind 5 — 통로 모양 그대로)를 보낸다.
 * 그 나가기는 끝났을 때 이 PC 가 들어 있던 방에만(같은 계정의 다른 PC 가 들어간 방을 빼지 않게), 한 방에 세 번까지만 보낸다
 * (어긋난 방장과 주고받기를 끝없이 잇지 않게). 다른 계정으로 들어온 사무실은 옛 계정의 통로로 보내지 않는다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { OfficeClubFrame, OfficeLiveEvent } from '../src/shared/officeLive.ts';
import { CLUB_GONE, ClubNetwork } from '../src/features/office/club/clubNetwork.ts';
import type { Member } from '../src/features/office/club/clubRules.ts';
import { roomFrames } from '../src/features/office/club/clubWire.ts';

type Rooms = typeof import('../src/features/office/club/rooms.ts');
type Office = ReturnType<typeof office>;
type Api = ReturnType<Office['api']>;
const people: Member[] = ['a', 'b', 'c'].map((id, i) => ({ id, name: '사람' + i, bot: false }));
const [a, b, c] = people;
const GRACE = 125_000;

/**
 * 같은 사무실. PC 마다 계정이 있고(한 계정이 PC 두 대일 수 있다), 메인처럼 게임 소식은 다른 계정의 PC 에만 가고 '누가 있나'에서는 내 계정이 빠진다.
 * 한 PC 의 화면이 듣는 것(게임방 통로 · 사무실의 줄)은 모두 같은 소식을 받는다. 사무실을 떠나는 것은 online 에서 빼기다.
 */
function office(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 18, 5) });
  /** 끝나고 할 일. 나중에 단 것부터 한다(화면의 window 는 그것을 쓰는 줄들이 모두 내려간 뒤에 되돌린다). */
  const undo: (() => void)[] = [];
  const later = (fn: () => void) => { undo.push(fn); };
  t.after(() => { for (const fn of undo.reverse()) fn(); t.mock.timers.reset(); });
  const online = new Set<string>();
  const account = new Map<string, string>();
  const ears = new Map<string, Set<(e: OfficeLiveEvent) => void>>();
  const sent: { pc: string; q: number[] }[] = [];
  const api = (pc: string, user: string) => {
    account.set(pc, user);
    if (!ears.has(pc)) ears.set(pc, new Set());
    return {
      onOfficeLive: (fn: (e: OfficeLiveEvent) => void) => { ears.get(pc)!.add(fn); return () => { ears.get(pc)!.delete(fn); }; },
      officeLiveDeed: (packet: unknown) => {
        const frame = packet as OfficeClubFrame;
        sent.push({ pc, q: frame.q.slice() });
        if (!online.has(pc)) return;
        for (const [peer, fns] of [...ears]) {
          if (peer === pc || !online.has(peer) || account.get(peer) === user) continue;
          for (const fn of [...fns]) fn({ t: 'club', u: user, frame: structuredClone(frame) });
        }
      },
      officeLiveMeter: async () => ({ on: online.has(pc), here: [...new Set([...online].map((one) => account.get(one)!))], pace: 'normal' as const }),
    };
  };
  const presence = () => {
    for (const [pc, fns] of [...ears]) {
      const here = online.has(pc) ? [...online].filter((one) => account.get(one) !== account.get(pc))
        .map((one) => ({ s: ('pc' + one + '000000').slice(0, 8), u: account.get(one)!, at: { v: 1 as const, k: 's' as const, x: 0, z: 0, d: 'D' as const } })) : [];
      for (const fn of [...fns]) fn({ t: 'here', people: here });
    }
  };
  /** 시간을 잘게 보낸다(타이머가 부르는 때의 시각이 맞게). */
  const tick = (ms: number) => { for (; ms > 0; ms -= 500) t.mock.timers.tick(Math.min(500, ms)); };
  const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  const net = (pc: string, me: Member) => {
    const link = api(pc, me.id);
    const made = new ClubNetwork(me, people, { send: link.officeLiveDeed, listen: link.onOfficeLive, meter: link.officeLiveMeter });
    later(() => made.dispose());
    return made;
  };
  /** 게임방 쪽(rooms.ts)이 없는 PC 의 사무실 줄: 듣는 게임 소식을 그 PC 의 게임방 통로에 넘긴다(watchClubPlayers 가 하는 일). */
  const lounge = (pc: string, user: string, network: ClubNetwork) => api(pc, user).onOfficeLive((e) => { if (e.t === 'club') network.overhear(e.u, e.frame); });
  const leaves = (pc: string) => sent.filter((one) => one.pc === pc && one.q[0] === 5).length;
  return { online, sent, api, presence, tick, settle, net, lounge, leaves, later };
}

/** 한 PC 의 게임방 쪽(rooms.ts)을 따로 읽는다 — 모듈 하나가 PC 하나다. 화면의 window 는 그 PC 의 것이다. */
async function desk(w: Office, link: Api, tag: string): Promise<Rooms> {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: Object.assign(new EventTarget(), { electronAPI: link }) });
  w.later(() => { if (before) Object.defineProperty(globalThis, 'window', before); else Reflect.deleteProperty(globalThis, 'window'); });
  return (await import('../src/features/office/club/rooms.ts?away=' + tag)) as Rooms;
}

/** a(방장 PC 'A')가 연 오목에 b(PC 'B' — 게임방 화면과 사무실의 줄이 함께 듣는다)가 들어가 판을 시작한 데까지. */
async function playing(t: TestContext, tag: string) {
  const w = office(t);
  const host = w.net('A', a);
  const guest = await desk(w, w.api('B', b.id), tag);
  w.online.add('A'); w.online.add('B');
  guest.configureClub(b, people);
  let labels: ReadonlyMap<string, string> = new Map();
  const lounge = guest.watchClubPlayers(b.id, (_ice, board) => { labels = board; });
  let closeClub: (() => void) | null = guest.watchRooms(() => {});
  w.later(() => { lounge.stop(); closeClub?.(); });
  host.open(); await w.settle(); w.presence(); w.tick(300);
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '점심 대국', max: 2 }), '');
  w.tick(300);
  const id = host.read()[0].id;
  const joining = guest.updateRoom(id, { type: 'join' }, b.name); w.tick(300);
  assert.equal(await joining, '');
  assert.equal(await host.update(id, { type: 'start' }), ''); w.tick(300);
  assert.equal(guest.readRooms()[0]?.phase, 'play');
  assert.equal(labels.get(a.id), '오목 플레이 중', '사무실 머리 위의 방장 표시(내 표시는 게임방 화면이 따로 준다)');
  return {
    ...w, host, guest, id, lounge,
    labels: () => labels,
    /** 참가자가 게임방 화면을 닫는다(ClubHost 가 내려간다). 사무실에는 그대로 있다. */
    closeClub: () => { closeClub?.(); closeClub = null; },
    /** 방장이 사무실을 떠난다(게임방도 내려간다). */
    hostAway: () => { host.dispose(); w.online.delete('A'); w.presence(); },
    /** 방장이 돌아와 게임방을 연다 — 옛 판을 다시 알린다. */
    hostBack: async () => { w.online.add('A'); host.open(); w.presence(); await w.settle(); w.tick(3_000); },
  };
}

test('club-01 ①: "방장과 연결이 끊겨 방이 닫혔어요"를 본 참가자가 게임방 화면을 닫고 사무실에 있어도, 돌아온 방장의 판은 "참가자가 나가서" 끝난다', async (t) => {
  const w = await playing(t, 'lost');
  w.hostAway();
  w.tick(GRACE + 2_000);
  assert.deepEqual(w.guest.readRooms(), []);
  assert.equal(w.guest.takeClubNotice(), CLUB_GONE.lost);
  w.closeClub();
  w.tick(60_000);
  await w.hostBack();
  const ended = w.host.read()[0];
  assert.equal(ended.phase, 'result', '방장이 멈춘 판을 보지 않는다');
  assert.equal(ended.resultCode, 3);
  assert.equal(ended.result, '참가자가 나가서 게임을 마쳤어요.');
  assert.deepEqual(ended.players.map((p) => p.id), [a.id]);
  assert.equal(w.leaves('B'), 1, '나가기는 한 번(옛 앱의 방장도 그대로 받는 모양)');
  assert.equal(w.labels().size, 0, '사무실 머리 위의 "오목 플레이 중"이 다시 남지 않는다');
  // 그 뒤 로비를 처음 연 사람에게도 진행 중인 판이 보이지 않는다.
  const viewer = w.net('C', c); w.online.add('C'); viewer.open(); w.presence(); await w.settle(); w.tick(3_000);
  assert.ok(viewer.read().every((room) => room.phase !== 'play'), JSON.stringify(viewer.read().map((room) => room.phase)));
});

test('club-01 ③: 방장이 1분 비운 사이 방을 나가고 게임방 화면을 닫은 참가자도, 방장이 돌아오면 판을 끝낸다', async (t) => {
  const w = await playing(t, 'left');
  w.hostAway();
  w.tick(30_000);
  assert.equal(await w.guest.updateRoom(w.id, { type: 'leave' }, b.name), '', '방장이 없어도 나가기는 바로 끝난다');
  assert.equal(w.guest.takeClubNotice(), '', '내가 나간 것은 알리지 않는다');
  w.closeClub();
  w.tick(30_000);
  await w.hostBack();
  assert.equal(w.host.read()[0].phase, 'result');
  assert.equal(w.host.read()[0].resultCode, 3);
  assert.equal(w.leaves('B'), 1);
  assert.equal(w.labels().size, 0);
});

test('club-01: 게임방 화면이 열려 있으면 그 통로가 듣고, 사무실의 줄은 같은 나가기를 또 보내지 않는다', async (t) => {
  const w = await playing(t, 'open');
  w.hostAway();
  w.tick(GRACE + 2_000);
  assert.equal(w.guest.takeClubNotice(), CLUB_GONE.lost);
  await w.hostBack();
  assert.equal(w.host.read()[0].phase, 'result');
  assert.equal(w.leaves('B'), 1);
});

test('club-01: 다른 계정으로 들어온 사무실은 옛 계정의 게임방 통로로 나가기를 보내지 않는다', async (t) => {
  const w = await playing(t, 'switch');
  w.hostAway();
  w.tick(GRACE + 2_000);
  w.closeClub();
  // 이 PC 에서 b 가 나가고 c 가 들어와 사무실을 새로 세웠다. 게임방 통로는 c 가 게임방을 열 때 새로 만들므로 아직 b 의 것이다.
  w.lounge.stop();
  const next = w.guest.watchClubPlayers(c.id, () => {});
  w.later(() => next.stop());
  await w.hostBack();
  assert.equal(w.leaves('B'), 0, '옛 계정(b)의 나가기를 지금 계정의 사무실이 보내지 않는다');
  assert.equal(w.host.read()[0].phase, 'play');
});

test('club-01: 로비에서 보기만 하다 치운 방에는 나가기를 보내지 않는다 — 같은 계정의 다른 PC 가 그 방에 들어가 있어도 빼지 않는다', async (t) => {
  const w = office(t);
  const host = w.net('A', a), lobby = w.net('B2', b);
  w.lounge('B2', b.id, lobby);
  w.online.add('A'); w.online.add('B2');
  host.open(); lobby.open(); await w.settle(); w.presence(); w.tick(300);
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '모집', max: 2 }), '');
  w.tick(300);
  const id = host.read()[0].id;
  assert.equal(lobby.read()[0]?.id, id, 'b 의 PC 하나(B2)는 로비에서 방을 보기만 한다');
  // 방장이 2분 넘게 비운다 → B2 는 그 방을 치운다(들어 있지 않았으니 까닭도 알리지 않는다). B2 는 게임방 화면을 닫고 사무실에 있다.
  host.dispose(); w.online.delete('A'); w.presence(); w.tick(GRACE + 2_000);
  assert.deepEqual(lobby.read(), []);
  assert.equal(lobby.takeNotice(), '');
  lobby.dispose();
  // 방장이 돌아오고, b 의 다른 PC(B1)가 그 방에 들어가 판을 시작한다.
  w.online.add('A'); host.open(); w.presence(); await w.settle(); w.tick(300);
  const player = w.net('B1', b);
  w.online.add('B1'); player.open(); w.presence(); await w.settle(); w.tick(3_000);
  const joining = player.update(id, { type: 'join' }); w.tick(300);
  assert.equal(await joining, '');
  assert.equal(await host.update(id, { type: 'start' }), ''); w.tick(3_000);
  // B2 가 게임방을 다시 열어도 같다(그 통로가 직접 들어도).
  lobby.open(); await w.settle(); w.presence(); w.tick(3_000);
  assert.equal(w.leaves('B2'), 0);
  assert.equal(host.read()[0].phase, 'play');
  assert.deepEqual(host.read()[0].players.map((p) => p.id), [a.id, b.id]);
});

test('club-01: 방장이 나를 계속 담아 알려도 끝난 방의 나가기는 광고 한 차례에 한 번, 모두 세 번까지만', async (t) => {
  const w = office(t);
  const host = w.net('A', a), guest = w.net('B', b);
  w.lounge('B', b.id, guest);
  w.online.add('A'); w.online.add('B');
  host.open(); guest.open(); await w.settle(); w.presence(); w.tick(300);
  assert.equal(await host.update('', { type: 'create', game: 'gomoku', title: '점심 대국', max: 2 }), '');
  w.tick(300);
  const id = host.read()[0].id;
  const joining = guest.update(id, { type: 'join' }); w.tick(300);
  assert.equal(await joining, '');
  assert.equal(await host.update(id, { type: 'start' }), ''); w.tick(300);
  const old = host.read()[0];
  host.dispose(); w.online.delete('A'); w.presence(); w.tick(GRACE + 2_000);
  assert.equal(guest.takeNotice(), CLUB_GONE.lost);
  // 게임방 화면이 열려 있는 동안에는 사무실의 줄이 대신 보내지 않는다(그 통로가 직접 듣는다).
  guest.overhear(a.id, roomFrames(old)[0]);
  assert.equal(w.leaves('B'), 0);
  guest.dispose();
  // 방장 쪽의 무엇이 어긋나 나가기를 받지 않고 옛 판을 계속 알린다(여기서는 방장의 게임방 통로가 닫혀 있다).
  w.online.add('A'); w.presence();
  const say = w.api('A', a.id);
  for (let round = 0; round < 10; round++) {
    say.officeLiveDeed(roomFrames(old)[0]);
    say.officeLiveDeed(roomFrames(old)[0]); // 같은 차례의 조각 · 다시 보내기(1초 안)
    if (!round) assert.equal(w.leaves('B'), 1, '광고 한 차례에는 한 번');
    w.tick(2_000);
  }
  assert.equal(w.leaves('B'), 3);
});
