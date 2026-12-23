/**
 * '미친놈들 아케이드'의 인터넷 방이 쓰는 통로 — 메인의 채널(electron/crazyChannel.ts)과 하루 몫, 미리보기의 가짜, 열린 방을 알리는 일(officeDeed.ts 의 q),
 * 화면 쪽의 세션(online/crazySession.ts)과 방 목록(online/crazyRooms.ts). 실시간 SDK 와 시계는 가짜이고 성질은 진짜와 같다(officeLiveMain.test.ts 처럼).
 * 판이 PC 마다 같은지는 officeCrazyOnline.test.ts 가 본다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { mock } from 'node:test';
import { build } from 'esbuild';

import { memberKey } from '../src/features/office/club/clubWire.ts';
import { crazyRoom } from '../src/features/office/crazy/crazyRoom.ts';
import { CrazyRooms, crazyInvited, crazyOpen, crazyParties } from '../src/features/office/crazy/online/crazyRooms.ts';
import type { CrazyAd } from '../src/features/office/crazy/online/crazyRooms.ts';
import { CRAZY_END_WORDS, CrazySession } from '../src/features/office/crazy/online/crazySession.ts';
import type { CrazyPort, CrazySessionEnd } from '../src/features/office/crazy/online/crazySession.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { createCrazyLivePreview } from '../src/mocks/crazyLivePreview.ts';
import { CRAZY_LIVE } from '../src/shared/crazyLive.ts';
import type { CrazyLiveEvent, CrazyLiveOpened, CrazyPace } from '../src/shared/crazyLive.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const START = Date.parse('2026-12-24T03:00:00Z'); // 한국 시각 낮 12시
const ROOM = 'f00df00df00df00df00df00df00df00d', ROOM2 = 'beefbeefbeefbeefbeefbeefbeefbeef';

/** 이미 풀린 약속들을 모두 흘려보낸다. 시계는 가짜여도 setImmediate 는 진짜다. */
async function settle() { for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done)); }
async function pass(ms: number, step = 1000) {
  for (; ms > step; ms -= step) { mock.timers.tick(step); await settle(); }
  mock.timers.tick(ms);
  await settle();
}
const timed = (title: string, body: () => Promise<void>) => test(title, async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  try { await body(); } finally { mock.timers.reset(); mock.restoreAll(); }
});

// ─── 메인의 채널 ───

let bundle: Promise<string> | null = null;
async function load(): Promise<any> {
  bundle ??= build({ entryPoints: ['electron/crazyChannel.ts'], bundle: true, format: 'esm', platform: 'node', write: false }).then((result) => Buffer.from(result.outputFiles[0].text).toString('base64'));
  return import(`data:text/javascript;base64,${await bundle}`);
}

function fakeClient() {
  class Channel {
    readonly name: string;
    readonly config: any;
    state: 'joining' | 'joined' | 'errored' | 'closed' = 'joining';
    sent: any[] = []; http: any[] = [];
    answer = 'ok';
    private hears: ((message: any) => void)[] = [];
    private say: (status: string) => void = () => {};
    constructor(name: string, config: any) { this.name = name; this.config = config; }
    on(type: string, { event }: { event: string }, work: (message: any) => void) { assert.deepEqual([type, event], ['broadcast', 'n']); this.hears.push(work); return this; }
    subscribe(say: (status: string) => void) { this.say = say; return this; }
    async send(message: any) { (this.state === 'joined' && client.open ? this.sent : this.http).push(message); return this.answer; }
    up() { if (this.state !== 'closed') this.state = 'joined'; this.say('SUBSCRIBED'); }
    drop(status: string) { this.state = 'errored'; this.say(status); }
    hear(payload: unknown) { for (const work of this.hears) work({ payload }); }
    leave() { this.state = 'closed'; this.say('CLOSED'); }
  }
  const channels: Channel[] = [];
  const client = {
    channels, open: true, realtime: { isConnected: () => client.open }, last: () => channels.at(-1)!,
    live: () => channels.filter(({ state }) => state !== 'closed').map(({ name }) => name),
    channel(name: string, config: any) { const made = new Channel(name, config); channels.push(made); return made; },
    async removeChannel(channel: Channel) { channel.leave(); return 'ok'; },
  };
  return client;
}

type Now = { userId: string; epoch: number; room: string; access: { live: boolean; people: string[]; offline?: true } };
const ME = { userId: 'me', epoch: 4 };
async function main(options: { dev?: boolean; up?: boolean } = {}) {
  const module = await load(), client = fakeClient(), events: CrazyLiveEvent[] = [], usage: any = { day: '', sent: 0, received: 0, billed: 0, requests: 0 }, written: string[] = [];
  mock.method(console, 'log', () => {});
  const app = {
    module, client, events, usage, written,
    now: { ...ME, room: ROOM, access: { live: true, people: ['me', 'ann', 'bob'] } } as Now | null,
    live: undefined as any,
    of: (t: CrazyLiveEvent['t']) => events.filter((event) => event.t === t),
    async enter(number = 77) { const answer = app.live.open(ME, number); client.last().up(); await settle(); return answer; },
    change(next: Partial<Now['access']> & { room?: string } | null) { app.now = next && { ...ME, room: next.room ?? ROOM, access: { live: next.live ?? true, people: next.people ?? ['me', 'ann', 'bob'], ...(next.offline ? { offline: true as const } : {}) } }; app.live.room(app.now); },
    /** 남의 접속에서 온 소식 하나. */
    say: (s: string, u: string, n: unknown = { k: 'beat' }) => client.last().hear({ s, u, n }),
  };
  app.live = module.createCrazyChannel({
    client, access: () => app.now, usage: { of: () => usage, touch: () => { written.push('touch'); }, flush: () => { written.push('flush'); } }, event: (event: CrazyLiveEvent) => events.push(event), dev: options.dev ?? false,
  });
  if (options.up !== false) app.live.mainStatus('SUBSCRIBED');
  return app;
}

timed('방을 열 때만 채널이 붙는다: 이름은 메인이 짓고, 붙은 뒤에만 보내며, 보낸 1건과 받는 사람을 함께 센다', async () => {
  const app = await main({ dev: true });
  assert.deepEqual(app.client.channels, []);
  const { ok, me } = app.live.open(ME, 77), channel = app.client.last();
  assert.equal(ok, true);
  assert.match(me, /^[0-9a-f]{8}$/);
  assert.equal(channel.name, `bflow-crazy-${ROOM}-77-dev`);
  assert.deepEqual(channel.config, { config: { broadcast: { ack: true, self: false } } });
  app.live.send({ k: 'beat' }, 4);
  assert.deepEqual([channel.sent, channel.http, app.usage.crazy ?? 0], [[], [], 0], '붙기 전에 보내면 요청이 된다 — 보내지 않는다');
  channel.up();
  await settle();
  assert.deepEqual(app.events.map(({ t }) => t), ['up']);
  app.live.send({ k: 'beat' }, 4);
  assert.deepEqual(channel.sent, [{ type: 'broadcast', event: 'n', payload: { s: me, u: 'me', n: { k: 'beat' } } }]);
  assert.equal(app.usage.crazy, 1);
  app.say('aaaaaaaa', 'ann'); app.say('bbbbbbbb', 'bob');
  assert.deepEqual(app.of('note'), [{ t: 'note', from: 'aaaaaaaa', user: 'ann', note: { k: 'beat' } }, { t: 'note', from: 'bbbbbbbb', user: 'bob', note: { k: 'beat' } }]);
  app.live.send({ k: 'beat' }, 4);
  assert.equal(app.usage.crazy, 1 + 3);
  await pass(CRAZY_LIVE.near + 1000);
  app.live.send({ k: 'beat' }, 4);
  assert.equal(app.usage.crazy, 4 + 1, '한동안 말이 없던 사람은 세지 않는다');
  // 소켓이 닫히는 중이면 채널이 아직 붙은 줄 알아도 보내지 않는다.
  app.client.open = false;
  app.live.send({ k: 'beat' }, 4);
  assert.deepEqual([channel.sent.length, channel.http.length, app.usage.crazy], [3, 0, 5]);
  assert.deepEqual([app.usage.billed, app.usage.game ?? 0], [0, 0], '걷기 · 다른 게임의 몫은 그대로다');
});

timed('열 수 없으면 까닭을 준다: 같이 있기가 꺼짐 · 로그인이 바뀜 · 번호가 이상함 · 오늘 몫을 다 씀', async () => {
  const app = await main();
  for (const number of [0, -1, 1.5, 2 ** 31, '7', null]) assert.deepEqual(app.live.open(ME, number), { ok: false, why: 'off' }, String(number));
  assert.deepEqual(app.live.open({ userId: 'me', epoch: 3 }, 7), { ok: false, why: 'off' });
  app.now = { ...app.now!, access: { live: false, people: ['me'] } };
  assert.deepEqual(app.live.open(ME, 7), { ok: false, why: 'off' });
  app.now = null;
  assert.deepEqual(app.live.open(ME, 7), { ok: false, why: 'off' });
  app.change({});
  Object.assign(app.usage, { day: '2026-12-24', crazy: CRAZY_LIVE.budget });
  assert.deepEqual(app.live.open(ME, 7), { ok: false, why: 'spent' });
  assert.deepEqual(app.live.share('me'), { used: 60_000, budget: 60_000, pace: 'spent' });
  assert.deepEqual(app.client.channels, []);
  mock.timers.setTime(Date.parse('2026-12-24T15:00:00Z')); // 한국의 자정
  assert.equal(app.live.open(ME, 7).ok, true);
});

timed('명단 밖의 계정 · 모양이 어긋난 것 · 접속 하나에 계정 둘 · 쏟아지는 것은 듣지 않는다', async () => {
  const app = await main(), { me } = await app.enter();
  for (const raw of [null, 'x', [], {}, { s: 'aaaaaaaa', n: 1 }, { s: 'short', u: 'ann', n: 1 }, { s: 'aaaaaaa!', u: 'ann', n: 1 }, { s: me, u: 'me', n: 1 }, { s: 'cccccccc', u: 'eve', n: 1 }]) app.client.last().hear(raw);
  assert.deepEqual(app.of('note'), []);
  app.say('aaaaaaaa', 'ann'); app.say('aaaaaaaa', 'bob');
  assert.deepEqual(app.of('note').map((event: any) => event.user), ['ann']);
  for (let i = 0; i < 500; i++) app.say('aaaaaaaa', 'ann');
  assert.equal(app.of('note').length, CRAZY_LIVE.heard);
  app.say('bbbbbbbb', 'bob');
  assert.equal(app.of('note').length, CRAZY_LIVE.heard + 1, '쏟아지는 접속 하나가 남의 것까지 막지 않는다');
  app.change({ people: ['me', 'ann'] });
  await pass(1000);
  app.say('bbbbbbbb', 'bob');
  assert.equal(app.of('note').length, CRAZY_LIVE.heard + 1, '명단에서 빠졌다');
});

timed('매 장면 보내는 고장을 막는다: 몰아서 48 · 1초 24 · 1분 1,400', async () => {
  const app = await main();
  await app.enter();
  const channel = app.client.last(), flood = () => { for (let i = 0; i < 200; i++) app.live.send({ k: 'beat' }, 4); };
  flood();
  assert.equal(channel.sent.length, 48);
  await pass(1000);
  flood();
  assert.equal(channel.sent.length, 48 + 24);
  for (let i = 0; i < 58; i++) { await pass(1000); flood(); }
  assert.equal(channel.sent.length, CRAZY_LIVE.minute, '1분');
  assert.equal(app.usage.crazy, CRAZY_LIVE.minute, '버린 것은 세지 않는다');
  app.live.send({ k: 'x', junk: 'x'.repeat(CRAZY_LIVE.chars) }, 4);
  app.live.send('x', 4);
  await pass(2000);
  app.live.send({ k: 'x', junk: 'x'.repeat(CRAZY_LIVE.chars) }, 4);
  assert.equal(channel.sent.length, CRAZY_LIVE.minute, '너무 큰 것도 보내지 않는다');
});

timed('하루 몫: 60,000 에서 한 번 알리고 하던 판은 이어 가며, 70,000 에서는 멈춘다', async () => {
  const app = await main();
  await app.enter();
  Object.assign(app.usage, { day: '2026-12-24', crazy: CRAZY_LIVE.budget - 1 });
  const channel = app.client.last();
  app.live.send({ k: 'beat' }, 4); app.live.send({ k: 'beat' }, 4);
  assert.deepEqual(app.of('share'), [{ t: 'share', pace: 'spent' }]);
  assert.equal(channel.sent.length, 2);
  app.usage.crazy = CRAZY_LIVE.hard - 1;
  app.live.send({ k: 'beat' }, 4); app.live.send({ k: 'beat' }, 4);
  assert.deepEqual(app.of('share').at(-1), { t: 'share', pace: 'stopped' });
  assert.equal(channel.sent.length, 3);
  assert.deepEqual([app.usage.billed, app.usage.game ?? 0], [0, 0]);
});

timed('본 채널이 끊기면 함께 빠지고, 두 번까지는 5초 · 그다음은 60초 뒤에 다시 붙는다. 접속 이름은 그대로다', async () => {
  const app = await main(), { me } = await app.enter();
  for (const wait of [5000, 5000, 60_000]) {
    app.live.mainStatus('CHANNEL_ERROR');
    assert.deepEqual([app.events.at(-1)!.t, app.client.live()], ['down', []]);
    app.live.mainStatus('SUBSCRIBED');
    await pass(wait - 1);
    assert.deepEqual(app.client.live(), []);
    await pass(1);
    assert.equal(app.client.live().length, 1);
    app.client.last().up();
    await settle();
    assert.equal(app.events.at(-1)!.t, 'up');
  }
  app.live.send({ k: 'beat' }, 4);
  assert.equal(app.client.last().sent[0].payload.s, me);
  // 게임 채널만 끊겨도 같다. 이미 뗀 채널이 늦게 하는 말은 듣지 않는다.
  const old = app.client.last();
  old.drop('TIMED_OUT');
  old.up();
  old.hear({ s: 'aaaaaaaa', u: 'ann', n: {} });
  assert.deepEqual([app.events.at(-1)!.t, app.of('note').length, app.client.live()], ['down', 0, []]);
  assert.ok(app.client.channels.every(({ http }) => http.length === 0));
});

timed('내 줄이 살아 있다는 표시와 1초마다의 때: 방에서 나오면 그친다', async () => {
  const app = await main();
  await app.enter();
  app.live.send({ k: 'beat' }, 4); app.live.send({ k: 'beat' }, 4);
  await settle();
  assert.equal(app.of('sign').length, 1, '0.4초에 한 번까지');
  app.client.last().answer = 'timed out';
  await pass(500);
  app.live.send({ k: 'beat' }, 4);
  await settle();
  assert.equal(app.of('sign').length, 1, '서버가 받지 못했다');
  await pass(3000);
  assert.equal(app.of('tick').length, 3);
  app.live.close(true);
  assert.deepEqual([app.client.live(), app.events.at(-1)!.t, app.written.at(-1)], [[], 'down', 'flush']);
  await pass(5000);
  assert.equal(app.of('tick').length, 3);
});

timed('화면이 말없이 사라지면 대신 나간다고 말한다. 스스로 나올 때와 혼자일 때는 말하지 않는다', async () => {
  const app = await main(), byes = () => app.client.channels.flatMap(({ sent }) => sent).filter(({ payload }) => payload.n.k === 'bye').length;
  await app.enter();
  app.live.close();
  assert.equal(byes(), 0);
  await app.enter();
  app.say('aaaaaaaa', 'ann');
  app.live.close(true);
  assert.equal(byes(), 0);
  await app.enter();
  app.say('aaaaaaaa', 'ann');
  await app.enter(78);
  assert.deepEqual([byes(), app.client.live().map((name: string) => name.split('-').pop())], [1, ['78']], '다른 방을 열면 있던 방에서 나온다');
  app.say('aaaaaaaa', 'ann');
  app.live.dispose();
  assert.deepEqual([byes(), app.live.open(ME, 9)], [2, { ok: false, why: 'off' }]);
});

timed('사무실의 방이 바뀌면 옮겨 붙고, 같이 있기가 꺼지거나 로그인이 바뀌면 그만둔다', async () => {
  const app = await main();
  await app.enter();
  app.change({ room: ROOM2 });
  assert.deepEqual(app.client.live(), [`bflow-crazy-${ROOM2}-77`]);
  app.change({ room: ROOM2, live: false });
  assert.deepEqual([app.client.live(), app.events.at(-1)!.t], [[], 'closed']);
  app.change({});
  assert.deepEqual(app.client.live(), [], '스스로 되돌아오지 않는다');
  await app.enter();
  app.now = { ...app.now!, epoch: 5 };
  app.live.room(app.now);
  assert.deepEqual([app.client.live(), app.events.at(-1)!.t], [[], 'closed']);
});

timed('서버에 잠깐 닿지 못한 것으로는 하던 방을 닫지 않는다. 새로 열지는 못하고, 꺼진 것을 알게 되면 그때 그만둔다', async () => {
  const app = await main();
  await app.enter();
  app.change({ live: false, offline: true });
  assert.deepEqual([app.client.live().length, app.of('closed').length], [1, 0]);
  // 그사이 줄이 끊겨도 다시 붙는다.
  app.live.mainStatus('CHANNEL_ERROR'); app.live.mainStatus('SUBSCRIBED');
  await pass(5000);
  assert.equal(app.client.live().length, 1);
  app.live.send({ k: 'beat' }, 4);
  app.change({ live: false });
  assert.deepEqual([app.client.live(), app.events.at(-1)!.t], [[], 'closed']);
  app.change({ live: false, offline: true });
  assert.deepEqual(app.live.open(ME, 78), { ok: false, why: 'off' });
});

timed('화면과의 채널: 사무실 화면의 지금 로그인만 듣는다', async () => {
  const app = await main(), handlers = new Map<string, (...args: unknown[]) => any>(), put = (channel: string, handler: (...args: unknown[]) => any) => { handlers.set(channel, handler); };
  app.module.registerCrazyLiveIpc({ ipc: { handle: put, on: put }, live: app.live, fromScreen: (event: unknown) => event === 'screen', getSessionOriginOrThrow: () => ME });
  assert.deepEqual([...handlers.keys()].sort(), ['crazy-live:close', 'crazy-live:open', 'crazy-live:send', 'crazy-live:share']);
  const call = (channel: string, ...args: unknown[]) => handlers.get(`crazy-live:${channel}`)!(...args);
  for (const args of [['popup', 7, 4], ['screen', 7, 3], ['screen', 7]]) assert.deepEqual(await call('open', ...args), { ok: false, why: 'off' });
  assert.equal((await call('open', 'screen', 7, 4)).ok, true);
  app.client.last().up();
  call('send', 'popup', { k: 'beat' }, 4); call('send', 'screen', { k: 'beat' }, 3);
  assert.deepEqual(app.client.last().sent, []);
  call('send', 'screen', { k: 'beat' }, 4);
  assert.equal(app.client.last().sent.length, 1);
  assert.deepEqual([await call('share', 'screen', 3), await call('share', 'popup', 4), (await call('share', 'screen', 4)).used], [null, null, 1]);
  call('close', 'popup');
  assert.equal(app.client.live().length, 1);
  call('close', 'screen');
  assert.deepEqual(app.client.live(), []);
});

test('배선: 방 번호만 메인으로 가고, 개발 실행은 다른 방을 쓰며, 창이 사라지거나 앱을 끄면 방에서 나온다', () => {
  const app = read('electron/main.ts'), preload = read('electron/preload.ts');
  assert.match(app, /crazyLive = createCrazyChannel\(\{\n {2}client: supabaseClient,\n {2}access: \(\) => officeServer\?\.access\(\) \?\? null,\n {2}usage: officeUsage,\n[^\n]*'crazy-live:event'[^\n]*\n {2}dev: !app\.isPackaged,\n\}\);/);
  assert.match(app, /officeLive\?\.mainStatus\(status\);[^\n]*\n {6}crazyLive\?\.mainStatus\(status\);/);
  assert.match(app, /gone: \(\) => \{ officeLive\?\.gone\(\); crazyLive\?\.close\(\); \},\n {2}handOver: \(\) => \{ officeLive\?\.watch\(null\); crazyLive\?\.close\(\); \},/);
  for (const line of [`ipcRenderer.invoke('crazy-live:open', room, canonicalSessionEpoch)`, `ipcRenderer.send('crazy-live:send', note, canonicalSessionEpoch)`, `ipcRenderer.send('crazy-live:close')`, `ipcRenderer.invoke('crazy-live:share', canonicalSessionEpoch)`]) assert.ok(preload.includes(line), line);
  assert.doesNotMatch(preload, /bflow-crazy/);
});

// ─── 열린 방을 알리는 일 ───

test('방 알림(q)의 모양: 묻기 · 닫힘 · 열림만 받고, 어긋나면 버린다', () => {
  const ad = { v: 1, k: 'q', r: 77, c: 2, m: 8, t: '점심 내기', p: 0, f: 'abcd1234', w: [4294967296, 12, -7] };
  for (const good of [{ v: 1, k: 'q', r: 0 }, { v: 1, k: 'q', r: 77, c: 0 }, ad, { ...ad, p: 1, c: 8 }]) assert.deepEqual(parseOfficeDeed(good), good);
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'q', r: 0, junk: 1 }), { v: 1, k: 'q', r: 0 });
  assert.equal((parseOfficeDeed({ ...ad, t: ` 한\u202e줄\n${'가'.repeat(40)}` }) as any).t.length, 20);
  for (const bad of [{ r: -1 }, { r: 2 ** 31 }, { r: 1.5 }, { c: 9 }, { c: 3, m: 2 }, { m: 9 }, { t: '  ' }, { t: 3 }, { p: 2 }, { f: 'NO' }, { f: undefined }, { w: undefined }, { w: [0] }, { w: [1.5] }, { w: ['앤'] }, { w: Array(9).fill(1) }]) assert.equal(parseOfficeDeed({ ...ad, ...bad }), null, JSON.stringify(bad));
});

test('방 목록: 사무실에 와 있는 사람의 방만 보이고, 방장이 바뀌면 이어지며, 나가면 사라진다', () => {
  const told: OfficeLiveDeed[] = [], rooms = new CrazyRooms((deed) => told.push(deed), () => { changes++; });
  let changes = 0;
  const here = (...ids: string[]) => rooms.hear({ t: 'here', people: ids.map((u) => ({ s: u, u, at: { v: 1, x: 0, z: 0, k: 's', d: 'D' } })) } as OfficeLiveEvent);
  const deed = (u: string, one: object) => rooms.hear({ t: 'deed', s: u, u, deed: { v: 1, k: 'q', ...one } } as unknown as OfficeLiveEvent);
  const ad = (r: number, c = 1, p = 0) => ({ r, c, m: 8, t: `방 ${r}`, p, f: 'abcd1234', w: [11, -22] });
  rooms.ask(0);
  assert.deepEqual(told, [], '아무도 없으면 묻지 않는다');
  const late = new CrazyRooms((deed) => told.push(deed), () => undefined);
  late.meet(['ann']); late.ask(0);
  assert.equal(told.pop()!.k, 'q', '뒤늦게 붙은 화면은 이미 와 있던 사람들을 받아 묻는다');
  here('ann', 'bob');
  rooms.ask(1000); rooms.ask(2000);
  assert.deepEqual(told, [{ v: 1, k: 'q', r: 0 }]);
  deed('ann', ad(7));
  assert.deepEqual(rooms.list, [{ room: 7, host: 'ann', title: '방 7', count: 1, max: 8, playing: false, rules: 'abcd1234', crew: [11], left: [22] }]);
  deed('ann', ad(7));
  assert.equal(changes, 1, '같은 것이면 알리지 않는다');
  deed('bob', ad(3, 2, 1));
  assert.deepEqual(rooms.list.map(({ room }) => room), [3, 7]);
  // 앤의 방을 밥이 이어받았다: 밥은 한 방에만 있다. 앤이 뒤늦게 닫았다고 해도 이제 앤의 방이 아니다.
  deed('bob', ad(7, 2));
  assert.deepEqual(rooms.list.map(({ room, host }) => [room, host]), [[7, 'bob']]);
  deed('ann', { r: 7, c: 0 });
  assert.equal(rooms.list.length, 1);
  here('ann');
  assert.deepEqual(rooms.list, []);
  deed('ann', ad(9)); deed('ann', { r: 9, c: 0 });
  assert.deepEqual(rooms.list, []);
  deed('ann', ad(9));
  rooms.hear({ t: 'status', on: false, pace: 'normal' } as OfficeLiveEvent);
  assert.deepEqual(rooms.list, []);
});

test('사무실의 머리 위: 방에 와 있는 사람은 모두 하는 일이 보이고, 자리가 있는 방의 방장에게는 파티 구함이 보인다', () => {
  const ad = (room: number, host: string, more: Partial<CrazyAd> = {}): CrazyAd => ({ room, host, title: `${host}의 방`, count: 1, max: 4, playing: false, rules: 'abcd1234', crew: [memberKey(host)], left: [], ...more });
  const list = [ad(1, 'ann', { count: 2, crew: ['ann', 'bob'].map(memberKey) }), ad(2, 'cat', { playing: true, left: [memberKey('eve')] }), ad(3, 'dan', { count: 4 })];
  const { labels, invites } = crazyParties(list, ['ann', 'bob', 'cat', 'dan', 'eve']);
  assert.deepEqual(Object.fromEntries(labels), { ann: '미친놈들 아케이드 대기 중', bob: '미친놈들 아케이드 대기 중', cat: '미친놈들 아케이드 플레이 중', dan: '미친놈들 아케이드 대기 중' });
  assert.deepEqual([...invites.keys()], ['ann'], '도는 판과 꽉 찬 방은 부르지 않는다');
  const invite = invites.get('ann')!;
  assert.deepEqual({ ...invite, id: '' }, { id: '', host: 'ann', title: 'ann의 방', game: '미친놈들 아케이드', count: 2, max: 4, mine: false });
  assert.equal(crazyInvited(invite, list), list[0]);
  assert.equal(crazyInvited(invite, []), undefined, '그새 닫혔다');
  assert.equal(crazyInvited({ ...invite, id: '1' }, list), null, '다른 게임의 초대다');
  assert.deepEqual(list.map((one) => crazyOpen(one, 'eve')), [true, true, false], '판에 자리가 남은 사람은 도는 중에도 돌아간다');
  assert.equal(crazyOpen(list[1], 'ann'), false);
});

// ─── 화면의 세션 ───

/** 사무실 하나: 두 통로를 한자리에서 흉내 낸다. 소식은 40ms 뒤에 닿는다. */
class Office {
  private pcs: { user: string; number: number | null; me: string; hear: ((event: CrazyLiveEvent) => void)[]; office: ((event: OfficeLiveEvent) => void)[] }[] = [];
  told: { user: string; deed: OfficeLiveDeed }[] = [];
  answer: CrazyLiveOpened | null = null;
  slow = 30;
  private made = 0;

  enter(user: string, name = user) {
    const pc: Office['pcs'][number] = { user, number: null, me: '', hear: [], office: [] }, ended: CrazySessionEnd[] = [];
    this.pcs.push(pc);
    const drop = <T>(list: T[], one: T) => { list.push(one); return () => { list.splice(list.indexOf(one), 1); }; };
    const port: CrazyPort = {
      open: async (number) => {
        if (this.answer) return this.answer;
        pc.number = number; pc.me = `pc${String(this.made++).padStart(6, '0')}`;
        if (this.slow < Infinity) setTimeout(() => this.tell(pc, { t: 'up' }), this.slow);
        return { ok: true, me: pc.me };
      },
      send: (note) => {
        const text = JSON.stringify(note), { me, number } = pc;
        for (const to of this.pcs) if (to !== pc && to.number === number) setTimeout(() => { if (to.number === number) this.tell(to, { t: 'note', from: me, user, note: JSON.parse(text) }); }, 40);
        setTimeout(() => this.tell(pc, { t: 'sign' }), 80);
      },
      close: () => { pc.number = null; },
      listen: (hear) => drop(pc.hear, hear),
      tell: (deed) => { assert.deepEqual(parseOfficeDeed(deed), deed); this.told.push({ user, deed }); for (const to of this.pcs) if (to !== pc) setTimeout(() => { for (const hear of [...to.office]) hear({ t: 'deed', s: user, u: user, deed } as OfficeLiveEvent); }, 40); },
      listenOffice: (hear) => drop(pc.office, hear),
    };
    const options = { port, me: { user, name, kit: 'spray' as const, style: { hue: 1, toot: 2 } }, onEnd: (why: CrazySessionEnd) => { ended.push(why); }, now: () => Date.now(), rules: 'abcd1234' };
    return { user, options, ended, pc };
  }
  private tell(pc: Office['pcs'][number], event: CrazyLiveEvent): void { for (const hear of [...pc.hear]) hear(event); }
  /** 모두에게 1초가 지났다고 알리며 시간을 보낸다. */
  async run(ms: number) { for (; ms > 0; ms -= 1000) { await pass(Math.min(1000, ms), 50); for (const pc of this.pcs) if (pc.number !== null) this.tell(pc, { t: 'tick' }); } }
  share(user: string, pace: CrazyPace): void { this.tell(this.pcs.find((pc) => pc.user === user)!, { t: 'share', pace }); }
  event(user: string, event: CrazyLiveEvent): void { this.tell(this.pcs.find((pc) => pc.user === user)!, event); }
  here(user: string, people: string[]): void { for (const hear of [...this.pcs.find((pc) => pc.user === user)!.office]) hear({ t: 'here', people: people.map((u) => ({ s: u, u, at: { v: 1, x: 0, z: 0, k: 's', d: 'D' } })) } as OfficeLiveEvent); }
  ads(user: string) { return this.told.filter((one) => one.user === user).map(({ deed }) => deed as any); }
}
const lunch = () => crazyRoom({ title: '점심 내기', max: 4, quick: false }, '앤', undefined, 0), names = (session: CrazySession) => session.view.room!.seats.map((seat) => (seat ? `${seat.kind}:${seat.name}` : '-')).slice(0, session.view.room!.max).join(' ');
const watcher = { mended() {}, stepped() {} };
type Entered = ReturnType<Office['enter']>;
const open = async (one: Entered, number = 77) => { const session = await CrazySession.open(one.options, () => ({ ...lunch(), seats: lunch().seats.map((seat) => seat && { ...seat, name: one.options.me.name }) }), number); assert.ok(session instanceof CrazySession); return session; };
const join = async (one: Entered, number = 77) => { const session = await CrazySession.join(one.options, number, 'abcd1234'); assert.ok(session instanceof CrazySession); return session; };

timed('방을 열면 붙은 뒤에 알리고, 들어온 사람과 함께 준비해 판을 연다', async () => {
  const office = new Office(), ann = office.enter('ann', '앤'), bob = office.enter('bob', '밥'), host = await open(ann);
  assert.deepEqual([host.view.leading, host.view.others, names(host)], [true, 0, 'me:앤 - - -']);
  assert.deepEqual(office.told, [], '붙기 전에는 들어올 수 없으니 알리지 않는다');
  await office.run(1000);
  assert.deepEqual(office.ads('ann'), [{ v: 1, k: 'q', r: 77, c: 1, m: 4, t: '점심 내기', p: 0, f: 'abcd1234', w: [memberKey('ann')] }]);
  const guest = await join(bob);
  assert.equal(guest.view.room, null);
  await office.run(1000);
  assert.deepEqual([names(host), names(guest)], ['me:앤 net:밥 - -', 'net:앤 me:밥 - -']);
  assert.deepEqual([guest.view.leading, guest.view.others, host.view.others], [false, 1, 1]);
  assert.equal(guest.view.host, host.view.host);
  await office.run(2000);
  assert.equal(office.ads('ann').at(-1).c, 2);
  assert.equal(office.ads('bob').length, 0, '손님은 알리지 않는다');
  // 보이는 것이 그대로면 같은 객체를 준다(화면이 헛되이 다시 그려지지 않게).
  const seen = guest.view;
  let changes = 0;
  guest.watch(() => { changes++; });
  await office.run(3000);
  assert.deepEqual([guest.view === seen, changes], [true, 0]);
  guest.act({ type: 'ready', at: 1 });
  assert.equal(guest.view.room!.seats[1]!.ready, true, '대답을 기다리지 않고 바로 보인다');
  await office.run(1000);
  assert.equal(host.view.room!.seats[1]!.ready, true);
  host.act({ type: 'ready', at: 0 });
  host.start(5, CRAZY_TUNE);
  await office.run(1000);
  assert.ok(host.view.game && guest.view.game);
  assert.deepEqual([host.view.game.mine, guest.view.game.mine, host.view.playing, guest.view.playing], [0, 1, true, true]);
  await office.run(2000);
  assert.deepEqual([office.ads('ann').at(-1).p, office.ads('ann').at(-1).c], [1, 2]);
  assert.ok(office.ads('ann').length <= 5, `${office.ads('ann').length}번 알렸다`);
});

timed('들어가지 못하면 까닭이 온다: 버전 · 통로 · 없는 방 · 꽉 찬 방 · 도는 판 · 같은 계정', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob');
  assert.equal(await CrazySession.join(bob.options, 77, 'zzzz9999'), 'version');
  for (const why of ['off', 'spent'] as const) { office.answer = { ok: false, why }; assert.equal(await CrazySession.join(bob.options, 77, 'abcd1234'), why); assert.equal(await CrazySession.open(ann.options, lunch), why); }
  office.answer = null;
  const lost = await join(bob);
  await office.run(8000);
  assert.deepEqual([bob.ended, lost.done, bob.pc.number], [['gone'], true, null], '아무도 없는 방');
  office.slow = Infinity;
  await join(bob);
  await office.run(9000);
  assert.deepEqual(bob.ended, ['gone', 'gone'], '붙지 못한다');
  office.slow = 30;
  const host = await open(ann, 5);
  for (let at = 1; at < 4; at++) if (host.view.room!.seats[at] === null) host.act({ type: 'bot', at });
  await office.run(1000);
  // 연습 상대는 자리를 비켜 준다. 사람 넷이면 꽉 찼다.
  const guests = [office.enter('c'), office.enter('d'), office.enter('e')];
  for (const one of guests) await join(one, 5);
  await office.run(2000);
  assert.deepEqual(host.view.room!.seats.slice(0, 4).map((seat) => seat!.kind), ['me', 'net', 'net', 'net']);
  await join(bob, 5);
  await office.run(2000);
  assert.equal(bob.ended.at(-1), 'full');
  const twin = office.enter('c');
  await join(twin, 5);
  await office.run(2000);
  assert.deepEqual([guests[0].ended, host.view.others], [['moved'], 3], '나중에 들어온 PC 를 믿는다');
  const same = office.enter('ann');
  await join(same, 5);
  await office.run(2000);
  assert.deepEqual(same.ended, ['twice']);
  host.act({ type: 'leave', at: host.view.room!.seats.findIndex((seat) => seat?.name === 'e') });
  await office.run(1000);
  assert.deepEqual(guests[2].ended, ['out']);
  host.start(3, CRAZY_TUNE);
  await office.run(1000);
  await join(bob, 5);
  await office.run(2000);
  assert.equal(bob.ended.at(-1), 'playing');
  for (const words of Object.values(CRAZY_END_WORDS)) assert.match(words, /[요다]\.$/);
});

timed('방장이 나가면 다음 사람이 이어받아 알리고, 마지막 사람이 나가면 닫혔다고 알린다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), host = await open(ann);
  await office.run(1000);
  const guest = await join(bob);
  await office.run(3000);
  host.leave();
  assert.deepEqual([host.done, ann.ended, ann.pc.number], [true, [], null], '스스로 나온 것은 알리지 않는다');
  await office.run(3000);
  assert.deepEqual([guest.view.leading, guest.view.others], [true, 0]);
  assert.deepEqual([office.ads('bob').at(-1).r, office.ads('bob').at(-1).c], [77, 1]);
  // 새로 온 사람과 묻는 사람에게 다시 알린다. 2초에 한 번까지다.
  const before = office.ads('bob').length;
  office.here('bob', ['cat']); office.here('bob', ['cat']);
  await office.run(2000);
  assert.equal(office.ads('bob').length, before + 1);
  office.enter('cat').options.port.tell({ v: 1, k: 'q', r: 0 });
  await office.run(3000);
  assert.equal(office.ads('bob').length, before + 2);
  guest.leave();
  assert.deepEqual(office.ads('bob').at(-1), { v: 1, k: 'q', r: 77, c: 0 });
  await office.run(3000);
  assert.deepEqual(office.ads('bob').at(-1), { v: 1, k: 'q', r: 77, c: 0 }, '나온 뒤에는 말이 없다');
});

timed('방장만 나가면 방은 목록에 이어지고, 둘이 함께 나가면 끝난 방이 남지 않는다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), cat = office.enter('cat'), rooms = new CrazyRooms(() => undefined, () => undefined);
  cat.options.port.listenOffice((event) => rooms.hear(event));
  office.here('cat', ['ann', 'bob']);
  const host = await open(ann);
  await office.run(1000);
  const guest = await join(bob), listed = () => rooms.list.map((one) => [one.room, one.host, one.count]);
  await office.run(3000);
  assert.deepEqual(listed(), [[77, 'ann', 2]]);
  host.leave();
  await office.run(1000);
  assert.deepEqual(listed(), [[77, 'bob', 1]]);
  const back = await join(ann);
  await office.run(3000);
  assert.deepEqual(listed(), [[77, 'bob', 2]]);
  // 방장의 인사가 닿기 전에 남은 사람도 나갔다: 이어받을 사람이 없다.
  guest.leave(); back.leave();
  await office.run(3000);
  assert.deepEqual(listed(), []);
});

timed('혼자일 때는 이 PC 안에서만 한다: 그동안 아무도 들어오지 못하고, 끝나면 방에 남는다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), host = await open(ann);
  await office.run(1000);
  host.alone(true);
  assert.equal(host.view.playing, true);
  await office.run(3000);
  assert.equal(office.ads('ann').at(-1).p, 1);
  await join(bob);
  await office.run(2000);
  assert.deepEqual(bob.ended, ['playing']);
  host.settle(0);
  assert.deepEqual([host.view.playing, host.view.room!.seats[0]!.wins, host.view.game], [false, 1, null]);
  await join(bob);
  await office.run(1000);
  assert.equal(host.view.others, 1);
  host.alone(true);
  assert.equal(host.view.playing, false, '다른 사람이 있으면 혼자 하지 못한다');
});

timed('방을 바꿔 열면 앞의 것이 늦게 답을 받거나 뒤늦게 나가도 새 방을 닫지 않는다', async () => {
  const office = new Office(), ann = office.enter('ann'), late = CrazySession.open(ann.options, lunch, 5), next = CrazySession.open(ann.options, lunch, 6);
  assert.equal(await late, 'off', '답을 기다리는 사이에 새 방이 열렸다');
  const session = await next;
  assert.ok(session instanceof CrazySession);
  await office.run(1000);
  assert.deepEqual([ann.pc.number, session.done, ann.ended, office.ads('ann').map(({ r }) => r)], [6, false, [], [6]]);
  const newer = await open(ann, 7);
  session.leave();
  assert.deepEqual([ann.pc.number, newer.done, office.ads('ann').at(-1)], [7, false, { v: 1, k: 'q', r: 6, c: 0 }]);
});

timed('도는 판에서 나간 사람은 방 알림에 표시되고, 판이 끝나기 전이면 다시 들어와 제 자리에 앉는다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), cat = office.enter('cat'), host = await open(ann);
  await office.run(1000);
  const guest = await join(bob);
  await office.run(1000);
  host.start(5, CRAZY_TUNE);
  await office.run(3000);
  assert.deepEqual(office.ads('ann').at(-1).w, [memberKey('ann'), memberKey('bob')]);
  guest.leave();
  await office.run(3000);
  assert.deepEqual([office.ads('ann').at(-1).w, office.ads('ann').at(-1).c], [[memberKey('ann'), -memberKey('bob')], 1]);
  await join(cat);
  await office.run(2000);
  assert.deepEqual(cat.ended, ['playing'], '그 판에 없던 사람은 끝난 뒤에 들어온다');
  const back = await join(bob);
  await office.run(2000);
  assert.deepEqual([bob.ended, back.view.playing, back.view.game!.g, back.view.game!.mine], [[], true, host.view.game!.g, 1]);
  assert.deepEqual(office.ads('ann').at(-1).w, [memberKey('ann'), memberKey('bob')]);
});

timed('오늘 몫을 다 쓰면 방에서는 바로 · 판에서는 끝까지 하고 방으로 돌아온 뒤 나온다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), host = await open(ann);
  await office.run(1000);
  const guest = await join(bob);
  await office.run(1000);
  host.start(5, { ...CRAZY_TUNE, closeAt: 1, closeGap: 1 });
  await office.run(1000);
  let heard = 0;
  host.watch(() => { heard++; });
  office.share('ann', 'spent');
  office.share('bob', 'spent');
  assert.deepEqual([heard, host.view.pace], [1, 'spent'], '화면에 바로 알린다');
  await office.run(2000);
  assert.deepEqual([ann.ended, bob.ended], [[], []], '하던 판은 이어 간다');
  for (let i = 0; i < 60 * 60 && !(host.view.game!.over && guest.view.game!.over); i++) { mock.timers.tick(16); const now = Date.now(); host.frame(now, () => 0, watcher); guest.frame(now, () => 0, watcher); }
  assert.ok(host.view.game!.over && guest.view.game!.over, '판이 끝나지 않는다');
  await office.run(2000);
  assert.deepEqual([ann.ended, host.view.playing], [[], false], '결과를 보는 동안은 그대로 둔다');
  host.stray(true);
  assert.deepEqual([ann.ended, host.done], [['spent'], true]);
  await office.run(3000);
  assert.equal(guest.view.leading, true);
  office.share('bob', 'stopped');
  assert.deepEqual(bob.ended, ['spent']);
  const cat = office.enter('cat');
  await open(cat, 9);
  await office.run(1000);
  office.share('cat', 'spent');
  assert.deepEqual(cat.ended, ['spent'], '방에 있을 때는 바로');
});

timed('도는 판을 두고 방으로 가면 연습 상대가 잇고, 돌아오면 자리를 되찾는다. 통로가 닫히면 나온다', async () => {
  const office = new Office(), ann = office.enter('ann'), bob = office.enter('bob'), host = await open(ann);
  await office.run(1000);
  const guest = await join(bob);
  await office.run(1000);
  host.start(5, CRAZY_TUNE);
  const play = async (ms: number) => { for (let i = 0; i < ms / 16; i++) { mock.timers.tick(16); if (i % 6 === 0) await settle(); const now = Date.now(); host.frame(now, () => 0, watcher); guest.frame(now, () => 0, watcher); } };
  await play(4000);
  assert.deepEqual([host.view.game!.driving, guest.view.game!.driving], [true, true]);
  guest.stray(true);
  await play(500);
  assert.equal(host.view.game!.owners[1], null);
  guest.stray(false);
  await play(500);
  assert.deepEqual([host.view.game!.owners[1], guest.view.game!.driving], [guest.view.game!.people[1].who, true]);
  guest.cover(true);
  await play(500);
  assert.equal(host.view.game!.owners[1], null);
  guest.cover(false);
  await play(500);
  assert.equal(guest.view.game!.driving, true);
  office.event('bob', { t: 'closed' });
  assert.deepEqual([bob.ended, guest.done], [['off'], true]);
});

// ─── 미리보기 ───

timed('미리보기의 방도 진짜와 같은 규칙으로 돈다: 같은 사무실의 창끼리만 듣고, 끊겼다 다시 붙는다', async () => {
  const rooms = new Map<string, Set<(event: { data: unknown }) => void>>();
  const openChannel = (name: string) => {
    const all = rooms.get(name) ?? rooms.set(name, new Set()).get(name)!;
    let mine: ((event: { data: unknown }) => void) | null = null;
    return { postMessage: (data: unknown) => { for (const hear of all) if (hear !== mine) hear({ data: structuredClone(data) }); }, addEventListener: (_: 'message', hear: (event: { data: unknown }) => void) => { mine = hear; all.add(hear); }, close: () => { all.delete(mine!); } };
  };
  const make = (userId: string) => {
    const events: CrazyLiveEvent[] = [], usage = { day: '', sent: 0, received: 0, billed: 0, requests: 0 }, at = { place: { userId, room: 'r', people: ['ann', 'bob'] } as { userId: string; room: string; people: string[] } | null };
    return { events, usage, at, live: createCrazyLivePreview({ place: () => at.place, usage: () => usage, event: (event) => events.push(event), openChannel, now: Date.now }) };
  };
  const ann = make('ann'), bob = make('bob');
  assert.deepEqual([ann.live.open(7).ok, bob.live.open(7).ok, bob.live.open(0)], [true, true, { ok: false, why: 'off' }]);
  ann.live.send({ k: 'beat' });
  assert.deepEqual(bob.events.filter(({ t }) => t === 'note').map((event: any) => event.user), ['ann']);
  bob.live.cut(3000);
  ann.live.send({ k: 'beat' }); bob.live.send({ k: 'beat' });
  assert.deepEqual([bob.events.at(-1)!.t, ann.events.filter(({ t }) => t === 'note').length], ['down', 0]);
  await pass(3000);
  bob.live.send({ k: 'beat' });
  assert.equal(ann.events.filter(({ t }) => t === 'note').length, 1);
  assert.deepEqual([ann.live.share('ann').used, bob.live.share('bob').used], [1 + 1, 2]);
  bob.live.close();
  assert.deepEqual((ann.events.filter(({ t }) => t === 'note').at(-1) as any).note, { k: 'bye' });
  ann.at.place = null;
  ann.live.settle();
  assert.deepEqual([ann.events.at(-1)!.t, ann.live.open(7)], ['closed', { ok: false, why: 'off' }]);
});
