/**
 * 사무실 화면에 '같이 있기'를 잇는 자리: 들고 나기 · 소식 나누기 · 채팅의 차례 · 안내(domain/officeLiveLink.ts)와, 그것을 그리는 훅(useOfficeLive.tsx).
 * 무대와 통로는 흉내다. 채팅 책은 진짜를 쓴다(tests/officeChat.test.ts 가 책의 규칙을 지킨다).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OFFICE_LIVE_LINK, OFFICE_LIVE_NOTES, OfficeLiveLink } from '../src/features/office/domain/officeLiveLink.ts';
import type { OfficeLive, OfficeLiveOptions } from '../src/features/office/useOfficeLive.tsx';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveEvent, OfficeLiveMove } from '../src/shared/officeLive.ts';
import type { OfficeChatLine, OfficeChatPage } from '../src/shared/officeTogether.ts';

const DAY = '2026-12-14', AT = `${DAY}T05:03:00.000Z`;
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const at = (x: number): OfficeLiveMove => ({ v: 1, x, z: 0, k: 's', d: 'D' });
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const line = (id: number, userId: string, body: string): OfficeChatLine => ({ id, clientId: uuid(id), userId, name: `옛 ${userId}`, body, at: AT });
const page = (...lines: OfficeChatLine[]): OfficeChatPage => ({ day: DAY, lines });
const status = (on: boolean, pace: 'normal' | 'slow' | 'spent' = 'normal'): OfficeLiveEvent => ({ t: 'status', on, pace });
const here = (...ids: string[]): OfficeLiveEvent => ({ t: 'here', people: ids.map((u) => ({ s: `s-${u}`, u, at: at(1) })) });
const chatSignal: OfficeLiveEvent = { t: 'signal', what: 'chat' };

function fakeTimers() {
  let now = Date.parse(AT), serial = 0;
  const waiting = new Map<number, { run: () => void; at: number }>();
  return {
    set: (run: () => void, ms: number) => { waiting.set(++serial, { run, at: now + ms }); return serial; },
    clear: (timer: unknown) => { waiting.delete(timer as number); },
    now: () => now,
    waiting,
    async pass(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...waiting].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at;
        waiting.delete(next[0]);
        next[1].run();
        await settle();
      }
      now = end;
      await settle();
    },
  };
}

/** 무대의 흉내: 받은 소식과 말. seen 이 거짓인 사람의 말은 화면 밖의 말로 넘긴다(진짜 무대의 onSpeechAway). */
function fakeStage(spot: OfficeLiveMove, link: () => OfficeLiveLink | null, seen: (id: string) => boolean = () => true) {
  const heard: OfficeLiveEvent[] = [], said: string[] = [];
  return {
    heard, said, spot,
    applyLive(event: OfficeLiveEvent) { heard.push(event); },
    sayOf(id: string, text: string) { if (seen(id)) said.push(`${id}: ${text}`); else link()?.spokeAway(id, text); },
    liveSpot() { return this.spot; },
  };
}

let accounts = 0;
function fixture(options: { seen?: (id: string) => boolean; names?: Record<string, string> } = {}) {
  const timers = fakeTimers(), me = { id: `me-${++accounts}`, name: '한솔' };
  const watched: Array<[boolean, number | undefined]> = [], plays: Array<boolean | undefined> = [], deeds: OfficeLiveDeed[] = [], moved: number[] = [], said: string[] = [], reads: number[] = [];
  const server = { rows: [] as OfficeChatLine[], down: false, serial: 0 };
  let scenes = 0, arrivals = 0;
  const link: OfficeLiveLink = new OfficeLiveLink({
    bridge: {
      watch: (on, spot, does) => { watched.push([on, spot?.x]); plays.push(does); },
      move: (move) => { moved.push(move.x); },
      deed: (deed) => { deeds.push(deed); },
      send: async (clientId, body) => {
        if (server.down) return { ok: false, why: 'offline', message: '' };
        const row = { ...line(server.rows.length + 1, me.id, body), clientId };
        server.rows.push(row);
        return { ok: true, value: row };
      },
      read: async (after) => {
        reads.push(after);
        return server.down ? { ok: false, why: 'offline', message: '' } : { ok: true, value: page(...server.rows.filter((row) => row.id > after)) };
      },
    },
    me, nameOf: (id) => options.names?.[id] ?? '', say: (text) => said.push(text), sceneSignal: () => { scenes += 1; }, arrived: () => { arrivals += 1; },
    newId: () => uuid(900 + ++server.serial), timers,
  });
  const stage = fakeStage(at(3), () => link, options.seen);
  return {
    link, stage, timers, watched, plays, deeds, moved, said, reads, server, me,
    get scenes() { return scenes; },
    get arrivals() { return arrivals; },
    /** 무대까지 서고 통로에 붙었다. */
    async enter() {
      link.attach(stage);
      link.settle({ live: true, ready: true, visible: true, owner: true });
      link.hear(status(false));
      link.hear(status(true));
      await settle();
    },
    bodies: () => link.book.getState().lines.map((entry) => entry.body),
  };
}

test('들고 나기: 켜져 있고 무대가 섰고 창이 보일 때만 보고, 그만 볼 때도 선 자리를 넘긴다', async () => {
  const { link, stage, watched, moved } = fixture();
  link.settle({ live: true, ready: false, visible: true, owner: false });
  link.settle({ ready: true });
  assert.deepEqual(watched, [], '무대가 없으면 알릴 자리가 없다');
  link.attach(stage);
  link.settle({ ready: true });
  assert.deepEqual(watched, [[true, 3]]);
  link.moved(at(4));
  stage.spot = at(5);
  link.settle({ visible: false });
  link.moved(at(6));
  link.settle({ visible: true });
  // 무대를 치우기 앞: 치우는 무대의 자리. 새 무대가 서면 다시 본다.
  stage.spot = at(7);
  link.attach(null);
  link.attach(stage);
  stage.spot = at(8);
  link.dispose();
  link.settle({ live: true, ready: true, visible: true });
  assert.deepEqual(watched, [[true, 3], [false, 5], [true, 5], [false, 7], [true, 7], [false, 8]]);
  assert.deepEqual(moved, [4], '보지 않는 동안의 움직임은 보내지 않는다');
});

test('꺼져 있으면(명단의 답이 live 가 아니다) 무대가 서고 창이 보여도 아무것도 하지 않는다', async () => {
  const { link, stage, watched, reads, said, timers } = fixture();
  link.attach(stage);
  link.settle({ live: false, ready: true, visible: true, owner: true });
  link.moved(at(4)); link.hear(here('bob')); link.hear(chatSignal); link.receiveChat(page(line(1, 'bob', '말')));
  assert.equal(await link.joined(), undefined);
  await timers.pass(600_000);
  assert.deepEqual([watched, reads, said, stage.heard, link.book.getState().on, link.book.getState().lines], [[], [], [], [], false, []]);
  assert.equal(link.book.send('말'), false);
});

test('소식은 저마다의 자리로: 사람은 무대 · 배치의 신호는 맞추기 · 채팅의 신호는 책. 무대를 새로 세우면 지금 자리까지 다시 넣는다', async () => {
  const world = fixture();
  await world.enter();
  const { link, stage } = world, before = world.scenes;
  stage.heard.length = 0;
  link.hear(here('bob', 'kim'));
  link.hear({ t: 'online', ids: ['lee'] });
  link.hear({ t: 'move', s: 's-bob', move: at(9) });
  link.hear({ t: 'signal', what: 'scene' });
  assert.deepEqual(stage.heard.map((event) => event.t), ['here', 'online', 'move']);
  assert.equal(world.scenes, before + 1);
  const fresh = fakeStage(at(0), () => link);
  link.attach(null);
  link.attach(fresh);
  assert.deepEqual(fresh.heard, [{ t: 'here', people: [{ s: 's-bob', u: 'bob', at: at(9) }, { s: 's-kim', u: 'kim', at: at(1) }] }, { t: 'online', ids: ['lee'] }]);
});

test('한 번짜리 일: 내 것은 붙어 있는 동안 통로로, 남의 것은 무대로. 장난 받기를 바꾸면 자리 없이 다시 알린다', async () => {
  const world = fixture(), { link, stage, watched, plays, deeds } = world, fart: OfficeLiveDeed = { v: 1, k: 'f', x: 1, z: 2, d: 'D', h: '#b5d568' };
  link.deed(fart);
  assert.deepEqual(deeds, [], '꺼져 있다');
  await world.enter();
  link.deed(fart);
  link.settle({ visible: false });
  link.deed({ v: 1, k: 'l', to: 'bob' });
  assert.deepEqual(deeds.map(({ k }) => k), ['f', 'l'], '창을 가리면서 내려놓은 것까지 — 붙어 있는지는 메인이 본다');
  link.settle({ visible: true });
  stage.heard.length = 0;
  link.hear({ t: 'deed', u: 'bob', deed: fart });
  assert.deepEqual(stage.heard, [{ t: 'deed', u: 'bob', deed: fart }]);
  const before = watched.length;
  link.settle({ plays: true });
  link.settle({ plays: true });
  link.settle({ visible: false });
  link.settle({ plays: false });
  link.settle({ visible: true });
  assert.deepEqual(watched.slice(before), [[true, undefined], [false, 3], [true, 3]]);
  assert.deepEqual(plays.slice(before), [true, true, false]);
  link.settle({ live: false });
  deeds.length = 0;
  link.deed(fart);
  assert.deepEqual(deeds, []);
});

test('담배를 문 채 사무실을 떠나면 통로가 놓이기 전에 껐다고 한 번 알린다. 벌써 껐거나 다 탔거나 문 적이 없으면 알리지 않는다', async () => {
  const smoke = (t: number): OfficeLiveDeed => ({ v: 1, k: 'k', t });
  const leave = async (...before: Array<OfficeLiveDeed | number>) => {
    const { enter, link, timers, deeds } = fixture();
    await enter();
    for (const one of before) { if (typeof one === 'number') await timers.pass(one); else link.deed(one); }
    deeds.length = 0;
    link.dispose();
    link.deed(smoke(0)); // 무대는 그다음에 치워진다
    return deeds;
  };
  assert.deepEqual(await leave(smoke(40), 10_000), [smoke(0)]);
  assert.deepEqual(await leave(smoke(40), smoke(0)), []);
  assert.deepEqual(await leave(smoke(40), 40_000), []);
  assert.deepEqual(await leave(), []);
});

test('물건을 든 채 사무실을 떠나거나 무대를 바꿔 끼우면 집기 전 자리를 한 번 알린다 — 내려가기(watch false)보다 먼저. 든 것이 없으면 알리지 않는다', async () => {
  const home: OfficeLiveDeed = { v: 1, k: 'o', of: ['2', 'mug', 0, 4], a: 'home' };
  for (const way of ['떠난다', '바꿔 끼운다'] as const) for (const held of [home, null]) {
    const { enter, link, deeds, watched } = fixture(), stage = { ...fakeStage(at(1), () => null), parting: () => held };
    await enter();
    link.attach(stage);
    deeds.length = watched.length = 0;
    const order: string[] = [], push = deeds.push.bind(deeds), watch = watched.push.bind(watched);
    deeds.push = (...all) => { order.push('소식'); return push(...all); };
    watched.push = (...all) => { order.push(all[0][0] ? '붙기' : '내려가기'); return watch(...all); };
    if (way === '떠난다') link.dispose(); else link.attach(fakeStage(at(2), () => null));
    assert.deepEqual([...deeds], held ? [home] : [], way);
    assert.equal(order[0], held ? '소식' : '내려가기');
    link.dispose();
    assert.equal(deeds.length, held ? 1 : 0, '한 번뿐이다');
  }
});

test('열린 창문: 무대를 새로 세우면 지금 열려 있는 것들을 한 번에 넣어 준다. 아무도 만진 적이 없으면 넣지 않는다', async () => {
  const world = fixture();
  await world.enter();
  const { link } = world, again = () => { const fresh = fakeStage(at(0), () => link); link.attach(null); link.attach(fresh); return fresh.heard.filter((event) => event.t === 'deed'); };
  assert.deepEqual(again(), []);
  link.hear({ t: 'deed', u: 'bob', deed: { v: 1, k: 'n', w: ['window-1', 'terrace-1'] } });
  link.deed({ v: 1, k: 'w', p: 'window-2', o: 1 });
  link.attach(null);
  link.hear({ t: 'deed', u: 'bob', deed: { v: 1, k: 'w', p: 'window-1', o: 0 } }); // 무대가 없는 사이에 닫았다
  assert.deepEqual(again(), [{ t: 'deed', u: world.me.id, deed: { v: 1, k: 'n', w: ['terrace-1', 'window-2'] } }]);
});

test('고양이: 무대를 새로 세우면 마지막으로 사람에게 반응한 일을, 처음 한 사람과 함께 넣어 준다. 늦게 온 옛일과 물건 소식은 적지 않는다', async () => {
  const world = fixture();
  await world.enter();
  const { link, me } = world, again = () => { const fresh = fakeStage(at(0), () => link); link.attach(null); link.attach(fresh); return fresh.heard.filter((event) => event.t === 'deed'); };
  const pet = (n: number, more: object = {}) => ({ v: 1, k: 'd', a: 'pet', c: 0, n, t: n, r: 7, x: 3, z: 4, ...more }) as OfficeLiveDeed;
  assert.deepEqual(again(), []);
  link.hear({ t: 'deed', u: 'bob', deed: pet(2000) });
  assert.deepEqual(again(), [{ t: 'deed', u: me.id, deed: pet(2000, { u: 'bob', again: 1 }) }]);
  link.hear({ t: 'deed', u: 'amy', deed: pet(1500) });
  link.hear({ t: 'deed', u: 'amy', deed: { v: 1, k: 'd', a: 'pat' } as OfficeLiveDeed });
  assert.deepEqual(again(), [{ t: 'deed', u: me.id, deed: pet(2000, { u: 'bob', again: 1 }) }], '앞선 일이 남는다');
  // 다시 알린 소식은 알린 사람이 아니라 처음 한 사람의 일이다
  link.hear({ t: 'deed', u: 'amy', deed: pet(2500, { u: 'cho', again: 1 }) });
  assert.deepEqual(again(), [{ t: 'deed', u: me.id, deed: pet(2500, { u: 'cho', again: 1 }) }]);
  link.deed(pet(3000));
  assert.deepEqual(again(), [{ t: 'deed', u: me.id, deed: pet(3000, { u: me.id, again: 1 }) }]);
});

test('통로에 붙을 때마다 한 번씩 알린다(고양이가 서버의 기억을 다시 읽는다)', async () => {
  const world = fixture(), { link } = world;
  assert.equal(world.arrivals, 0);
  await world.enter();
  assert.equal(world.arrivals, 1);
  link.hear(status(true, 'slow'));
  assert.equal(world.arrivals, 1);
  link.settle({ visible: false }); link.hear(status(false));
  link.settle({ visible: true }); link.hear(status(true));
  assert.equal(world.arrivals, 2);
});

test('채팅의 차례: 첫 쪽이 오기 전의 신호는 모아 두었다가, 첫 쪽(옛글 · 말풍선 없음) 뒤에 읽는다', async () => {
  const { link, stage, server, reads, timers, bodies } = fixture();
  server.rows.push(line(1, 'bob', '아침에 한 말'));
  link.attach(stage);
  link.settle({ live: true, ready: true, visible: true, owner: true });
  const asked = link.joined();
  link.hear(status(true));
  assert.equal(await asked, 0, '붙자마자 답한다');
  link.hear(chatSignal);
  await timers.pass(1000);
  assert.deepEqual(reads, [], '맞추기의 답에 첫 쪽이 실려 오기를 기다린다');
  link.receiveChat(page(server.rows[0]));
  server.rows.push(line(2, 'bob', '방금 한 말'));
  await timers.pass(1000);
  assert.deepEqual([reads, bodies(), stage.said], [[1], ['아침에 한 말', '방금 한 말'], ['bob: 방금 한 말']]);
});

test('첫 쪽이 맞추기의 답에 실려 오지 않으면 스스로 읽는다. 통로에 다시 붙으면 배치와 채팅을 한 번 더 맞추고 밀린 말은 말풍선으로 띄우지 않는다', async () => {
  const world = fixture(), { link, stage, server, reads, timers, bodies } = world;
  server.rows.push(line(1, 'bob', '하나'));
  link.attach(stage);
  link.settle({ live: true, ready: true, visible: true, owner: true });
  const asked = link.joined();
  link.hear(status(true));
  await asked;
  await timers.pass(OFFICE_LIVE_LINK.page);
  assert.deepEqual([reads, bodies()], [[0], ['하나']]);
  assert.equal(world.scenes, 0);
  link.settle({ visible: false });
  link.hear(status(false));
  server.rows.push(line(2, 'bob', '둘'));
  link.settle({ visible: true });
  link.hear(status(false));
  link.hear(status(true));
  await settle();
  assert.deepEqual([reads, bodies(), stage.said, world.scenes], [[0, 1], ['하나', '둘'], [], 1]);
});

test('붙기를 기다리기: 주인은 최대 1.5초, 손님은 무대가 서기 전이면 바로 묻고 붙은 뒤 한 번 더 맞춘다. 꺼지면 기다리던 것도 바로 끝난다', async () => {
  const slow = fixture();
  slow.link.settle({ live: true, ready: false, visible: true, owner: true });
  let got: unknown = '아직';
  void slow.link.joined().then((after) => { got = after; });
  await slow.timers.pass(OFFICE_LIVE_LINK.join - 1);
  assert.equal(got, '아직');
  await slow.timers.pass(1);
  assert.equal(got, 0);
  void slow.link.joined().then((after) => { got = after; });
  slow.link.settle({ live: false });
  await settle();
  assert.equal(got, undefined);

  const guest = fixture();
  guest.link.settle({ live: true, ready: false, visible: true, owner: false });
  assert.equal(await guest.link.joined(), 0);
  await guest.enter();
  assert.deepEqual([guest.reads, guest.scenes], [[0], 1]);
});

test('꺼지면 남들과 앉은 사람이 무대에서 사라지고 목록이 빈다. 그 앞에 물은 채팅의 답은 버린다', async () => {
  const world = fixture({ seen: (id) => id !== 'far' }), { link, stage, server } = world;
  server.rows.push(line(1, 'bob', '옛말'));
  link.attach(stage);
  link.settle({ live: true, ready: true, visible: true, owner: true });
  link.hear(status(true));
  link.settle({ live: false });
  await settle();
  assert.deepEqual(stage.heard.slice(-2), [status(false), { t: 'online', ids: [] }]);
  assert.deepEqual([world.bodies(), link.book.getState().on, world.watched.at(-1)], [[], false, [false, 3]]);
  assert.deepEqual(world.said, [OFFICE_LIVE_NOTES.off]);
  link.hear(here('bob'));
  assert.equal(stage.heard.at(-1)?.t, 'online', '꺼진 뒤에 늦게 온 소식은 무대에 넣지 않는다');
  link.settle({ live: true });
  link.hear(status(true));
  await settle();
  assert.deepEqual([world.bodies(), stage.said], [['옛말'], []]);
});

test('서버에 닿지 못해 꺼졌으면 보고 있는 동안 세 번까지 두드려 본다: 주인이 끈 것 · 가려진 창에서는 두드리지 않고, 되풀이하지 않는다', async () => {
  const world = fixture(), { link, server, reads, timers } = world;
  await world.enter();
  reads.length = 0;
  link.settle({ live: false, lost: false });
  await timers.pass(600_000);
  assert.deepEqual(reads, [], '주인이 껐다');
  link.settle({ live: true });
  server.down = true;
  link.settle({ live: false, lost: true });
  await timers.pass(OFFICE_LIVE_LINK.back[0] - 1);
  assert.equal(reads.length, 0);
  await timers.pass(1);
  assert.equal(reads.length, 1);
  link.settle({ visible: false });
  await timers.pass(600_000);
  assert.equal(reads.length, 1, '가려진 동안');
  link.settle({ visible: true });
  await timers.pass(600_000);
  assert.equal(reads.length, 4);
  assert.equal(timers.waiting.size, 0);
  // 닿아서 켜졌다가 곧 다시 꺼지면 이어서 세고, 1분 넘게 켜져 있었으면 처음부터 센다.
  link.settle({ live: true, lost: false });
  await timers.pass(10_000);
  link.settle({ live: false, lost: true });
  reads.length = 0;
  await timers.pass(600_000);
  assert.equal(reads.length, 0);
  link.settle({ live: true, lost: false });
  await timers.pass(OFFICE_LIVE_LINK.steady);
  reads.length = 0;
  link.settle({ live: false, lost: true });
  await timers.pass(OFFICE_LIVE_LINK.back[0]);
  assert.equal(reads.length, 1);
  link.dispose();
  assert.equal(timers.waiting.size, 0);
});

test('서버가 오래 안 되면: 세 번을 다 두드린 뒤 어떻게 다시 이어지는지 한 번만 알린다. 그 전에 닿았거나 켜져 있던 적이 없으면 말하지 않는다', async () => {
  const world = fixture(), { link, server, said, timers } = world;
  await world.enter();
  await timers.pass(OFFICE_LIVE_LINK.steady);
  server.down = true;
  link.settle({ live: false, lost: true });
  const all = OFFICE_LIVE_LINK.back.reduce((sum, ms) => sum + ms, 0);
  await timers.pass(all - 1);
  assert.deepEqual(said, [OFFICE_LIVE_NOTES.off]);
  await timers.pass(1);
  assert.deepEqual(said, [OFFICE_LIVE_NOTES.off, OFFICE_LIVE_NOTES.gone]);
  link.settle({ visible: false });
  link.settle({ visible: true });
  await timers.pass(600_000);
  assert.deepEqual([said.length, timers.waiting.size], [2, 0], '창을 가렸다 와도 되풀이하지 않는다');

  const back = fixture();
  await back.enter();
  back.link.settle({ live: false, lost: true });
  await back.timers.pass(600_000);
  assert.deepEqual(back.said, [OFFICE_LIVE_NOTES.off], '서버에는 닿는다');
  const never = fixture();
  never.server.down = true;
  never.link.attach(never.stage);
  never.link.settle({ live: false, lost: true, ready: true, visible: true, owner: true });
  await never.timers.pass(600_000);
  assert.deepEqual([never.reads.length, never.said], [3, []]);
});

test('안내: 끊기면 한 번, 오래 안 붙으면 앱을 다시 켜라고 한 번. 짧게 붙었다 끊기기를 되풀이해도 되풀이하지 않고, 가려서 떠난 것은 말하지 않는다', async () => {
  const world = fixture(), { link, timers, said } = world;
  await world.enter();
  link.settle({ visible: false });
  link.hear(status(false));
  await timers.pass(600_000);
  assert.deepEqual(said, [], '내가 가려서 떠났다');
  link.settle({ visible: true });
  link.hear(status(false));
  await timers.pass(9_000);
  link.hear(status(true));
  assert.deepEqual(said, [], '쉬었다 다시 붙는 동안은 조용하다');
  for (let again = 0; again < 3; again += 1) {
    link.hear(status(false));
    await timers.pass(10_000);
    link.hear(status(true));
    await timers.pass(5_000);
  }
  assert.deepEqual(said, [OFFICE_LIVE_NOTES.off]);
  link.hear(status(false));
  await timers.pass(600_000);
  assert.deepEqual(said, [OFFICE_LIVE_NOTES.off, OFFICE_LIVE_NOTES.stayOff]);

  const never = fixture();
  never.link.attach(never.stage);
  never.link.settle({ live: true, ready: true, visible: true, owner: true });
  never.link.hear(status(false));
  await never.timers.pass(OFFICE_LIVE_LINK.late - 1);
  assert.deepEqual(never.said, []);
  await never.timers.pass(OFFICE_LIVE_LINK.stay);
  assert.deepEqual(never.said, [OFFICE_LIVE_NOTES.off, OFFICE_LIVE_NOTES.stayOff]);
  assert.equal(never.timers.waiting.size, 0, '되풀이 타이머가 없다');
});

test('하루 몫을 다 쓴 것은 한 번만 알린다(다시 보기 시작할 때마다 같은 상태가 또 온다)', async () => {
  const world = fixture();
  await world.enter();
  world.link.hear(status(true, 'slow'));
  for (let again = 0; again < 3; again += 1) world.link.hear(status(true, 'spent'));
  assert.deepEqual(world.said, [OFFICE_LIVE_NOTES.spent]);
});

test('게임 몫을 다 쓴 것은 걷기 몫과 따로, 한 번만 알린다(v1.170.0 — 결정 9)', async () => {
  const world = fixture();
  await world.enter();
  for (let again = 0; again < 3; again += 1) world.link.hear({ t: 'status', on: true, pace: 'normal', game: 'spent' });
  assert.deepEqual(world.said, [OFFICE_LIVE_NOTES.gameSpent]);
  world.link.hear({ t: 'status', on: true, pace: 'spent', game: 'spent' });
  assert.deepEqual(world.said, [OFFICE_LIVE_NOTES.gameSpent, OFFICE_LIVE_NOTES.spent]);
  // 걷기 몫의 알림은 게임을 말하지 않고(게임은 따로 센다), 게임 몫의 알림은 걷는 모습이 그대로라고 말한다.
  assert.doesNotMatch(OFFICE_LIVE_NOTES.spent, /게임 소식/);
  assert.match(OFFICE_LIVE_NOTES.gameSpent, /걷는 모습은 그대로/);
});

test('화면 밖의 말: 지금 이름으로 아래 줄에, 목록에 없는 사람이면 서버가 적은 이름으로. 꺼지면 바로 내린다', async () => {
  const world = fixture({ seen: () => false, names: { bob: '새 이름' } });
  await world.enter();
  world.server.rows.push(line(1, 'bob', '테라스예요'), line(2, 'kim', '저도요'));
  world.link.hear(chatSignal);
  await world.timers.pass(400);
  assert.deepEqual(world.link.away.getState().map(({ name, body }) => `${name}: ${body}`), ['새 이름: 테라스예요', '옛 kim: 저도요']);
  world.link.settle({ live: false });
  assert.equal(world.link.away.getState().length, 0);
});

test("'지우기'는 못 보낸 말만 이 PC 의 목록에서 뺀다: 보내는 중인 말과 보내진 말은 그대로고, 나갔다 와도 돌아오지 않는다", async () => {
  const world = fixture(), { link, server } = world;
  await world.enter();
  link.book.send('간 말');
  await settle();
  server.down = true;
  link.book.send('못 간 말');
  const [sent, going] = link.book.getState().lines;
  assert.equal(going.state, 'sending');
  link.book.drop(going.clientId);
  assert.equal(link.book.getState().lines.length, 2);
  await settle();
  assert.equal(link.book.getState().lines[1].state, 'failed');
  link.book.drop(sent.clientId);
  link.book.drop(going.clientId);
  assert.deepEqual(world.bodies(), ['간 말']);
  link.settle({ live: false });
  link.settle({ live: true });
  assert.deepEqual(world.bodies(), [], '안 보내진 말의 기억에서도 빠졌다');
});

// ─── 훅 ───

const bridge = { officeLiveWatch: async () => undefined, officeLiveMove: () => undefined, onOfficeLive: () => () => undefined, officeChatSend: async () => undefined, officeChatRead: async () => undefined };

/** 훅을 한 번 그린 값(효과는 돌지 않는다 — 책이 서기 전의 첫 모습). */
async function hook() {
  const bundled = await build({
    entryPoints: ['src/features/office/useOfficeLive.tsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent', outdir: 'out',
    external: ['react', 'react/jsx-runtime'], loader: { '.css': 'empty' },
  });
  const module = { exports: {} as { useOfficeLive(options: OfficeLiveOptions): OfficeLive } };
  new Function('require', 'module', 'exports', bundled.outputFiles.find((file) => file.path.endsWith('.js'))!.text)(createRequire(import.meta.url), module, module.exports);
  return (over: Partial<OfficeLiveOptions>, electronAPI: object | undefined) => {
    const before = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { electronAPI };
    let live: OfficeLive | null = null;
    const nothing = () => undefined;
    const Probe = () => {
      live = module.exports.useOfficeLive({
        access: { allowed: true, owner: true, live: true, canSave: true, version: 1, savedAt: null, people: ['me'] }, me: { id: 'me', name: '한솔' }, users: [], sync: null,
        ready: true, editing: false, chatWanted: false, setChatWanted: nothing, focusStage: nothing, say: nothing, covered: false, plays: true, ...over,
      });
      return React.createElement(React.Fragment, null, live.button, live.overlay, live.panel);
    };
    try { return { html: renderToStaticMarkup(React.createElement(Probe)), live: live! as OfficeLive }; } finally { (globalThis as { window?: unknown }).window = before; }
  };
}

test('훅: 켜져 있을 때만 단추가 있고 Enter 를 쓴다. 꺼짐 · 명단 밖 · 다리 없는 실행 파일에서는 아무것도 없다', async () => {
  const render = await hook(), access = { allowed: true, owner: false, live: true, canSave: true, version: 1, savedAt: null, people: ['me'] };
  const open = render({}, bridge);
  assert.equal(open.live.on, true);
  assert.match(open.html, /^<button type="button" class="office-chat-toggle" aria-pressed="false">채팅<\/button>$/);
  assert.deepEqual(Object.keys(open.live.stageOptions).sort(), ['onChatKey', 'onDeed', 'onMotion', 'onMove', 'onSpeechAway']);
  for (const [what, over, api] of [
    ['꺼짐', { access: { ...access, live: false } }, bridge], ['명단 밖', { access: { ...access, allowed: false } }, bridge], ['답이 없음', { access: null }, bridge],
    ['옛 실행 파일', {}, {}], ['다리 없음', {}, undefined], ['로그인 전', { me: { id: '', name: '' } }, bridge],
  ] as const) {
    const off = render({ ...over, chatWanted: true }, api);
    assert.equal(off.live.on, false, what);
    assert.equal(off.html, '', what);
    assert.equal(off.live.stageOptions.onChatKey?.(), false, `${what}: Enter 를 건드리지 않는다`);
    assert.equal(await off.live.joined(), undefined, what);
  }
  assert.equal(render({ editing: true, chatWanted: true }, bridge).html, '', '꾸미는 동안에는 감춘다');
});

test('서버에는 다리로만 닿고 되풀이해 묻지 않는다. 겉모습은 토큰만, 움직임과 흐림이 없고 무대의 글에는 자리를 쓰는 규칙이 없다', () => {
  const read = (file: string) => readFileSync(`src/features/office/${file}`, 'utf8');
  for (const file of ['useOfficeLive.tsx', 'domain/officeLiveLink.ts']) assert.doesNotMatch(read(file), /supabase|@liveblocks|setInterval|fetch\(/i, file);
  const css = read('office-live.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /backdrop-filter|animation|transition|#[0-9a-f]{3,8}\b/i);
  for (const rule of css.match(/[^{}]*office-(?:person-name|person-say)[^{}]*\{[^}]*\}/g) ?? []) {
    // 위치는 무대 코드가 정한다. will-change의 값은 합성 힌트일 뿐 위치를 변경하지 않는다.
    assert.doesNotMatch(rule, /(?:^|[{;])\s*(?:-\w+-)?(?:transform(?:-[\w-]+)?|translate|rotate|scale)\s*:/i, rule);
  }
  assert.match(css, /\.office-person-name\s*\{[^}]*\bwill-change\s*:\s*transform\s*[;}]/);
});
