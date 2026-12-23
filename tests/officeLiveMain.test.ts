/**
 * 사무실의 실시간 통로 B1 — 메인 쪽: 채널을 붙이고 떼는 때(electron/officeLiveChannel.ts), 하루의 수를 적는 파일(electron/officeUsageFile.ts), 배선.
 * 실시간 SDK 는 가짜지만 성질은 진짜와 같다: 오류 뒤에는 **같은 채널로 스스로 다시 붙으려 하고**, removeChannel 은 그 자리에서 CLOSED 를 알리며,
 * 붙지 않은 채널의 send 는 HTTP 요청이 된다. 시계도 가짜라 진짜로 기다리지 않는다. 진짜 채널로 한 확인은 PR 에 적었다.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { mock } from 'node:test';
import { build } from 'esbuild';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const START = Date.parse('2026-12-14T03:00:00Z'); // 한국 시각 낮 12시
const ROOM = 'f00df00df00df00df00df00df00df00d', ROOM2 = 'beefbeefbeefbeefbeefbeefbeefbeef';
const AT = { v: 1, x: 3, z: 4, k: 's', d: 'D' }, go = (x: number) => ({ v: 1, x, z: 0, k: 'g', i: [1, 0] });
const fart = (x: number) => ({ v: 1, k: 'f', x, z: 0, d: 'D', h: '#b5d568' });

/** 네 파일을 한 묶음으로 읽는다 — 프레즌스 호출의 수는 realtime.ts 와 officeLiveChannel.ts 가 같은 것을 세어야 한다. 부를 때마다 새것이다. */
let bundle: Promise<string> | null = null, nonce = 0;
async function load(): Promise<any> {
  bundle ??= build({
    stdin: { contents: ['officeLiveChannel', 'officeUsageFile', 'officeServerIpc', 'realtime'].map((file) => `export * from './electron/${file}.ts';`).join('\n'), resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'no-runtime-io', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, ({ path }) => ({ contents: path === 'db' ? 'export const supabase = globalThis.__officeLiveClient;' : 'export const ipcMain = {};' }));
    } }],
  }).then((result) => Buffer.from(result.outputFiles[0].text).toString('base64'));
  return import(`data:text/javascript;base64,${await bundle}#${nonce++}`);
}

// ─── 가짜 SDK ───

type Status = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';
function fakeClient() {
  const channels: Channel[] = [], log: string[] = [];
  class Channel {
    readonly name: string;
    readonly config: any;
    state: 'joining' | 'joined' | 'errored' | 'closed' = 'closed';
    /** 서버에 붙겠다고 한 횟수. 스스로 다시 붙은 것까지 센다. */
    joins = 0;
    sent: any[] = []; http: any[] = []; tracked: any[] = [];
    trackAnswer = 'ok';
    private hears: { type: string; event: string; work: (message: any) => void }[] = [];
    private say: (status: Status) => void = () => {};
    private people: Record<string, unknown[]> = {};
    private rejoin: ReturnType<typeof setTimeout> | null = null;
    constructor(name: string, config: any) { this.name = name; this.config = config; }
    on(type: string, { event }: { event: string }, work: (message: any) => void) { this.hears.push({ type, event, work }); return this; }
    subscribe(say: (status: Status) => void) { this.say = say; this.state = 'joining'; this.joins++; return this; }
    presenceState() { return this.people; }
    async track(payload: any) {
      this.tracked.push(payload);
      if (this.trackAnswer === 'ok') this.here({ ...this.people, [this.config.config.presence.key]: [{ presence_ref: 'r', ...payload }] });
      return this.trackAnswer;
    }
    // 채널이 붙은 것으로 보여도 소켓이 닫히는 중이면 HTTP 로 간다(RealtimeChannel 의 _canPush).
    async send(message: any) { (this.state === 'joined' && client.open ? this.sent : this.http).push(message); return 'ok'; }
    // ── 서버가 하는 일 ──
    up() { if (this.state !== 'closed') this.state = 'joined'; this.say('SUBSCRIBED'); }
    drop(status: Exclude<Status, 'SUBSCRIBED'>) {
      this.state = 'errored';
      // 진짜 SDK 는 구독한 쪽에 알리기 전에 먼저 다시 붙기를 예약한다(RealtimeChannel 의 rejoinTimer).
      const again = () => { this.rejoin = setTimeout(() => { this.state = 'joining'; this.joins++; again(); }, 1000); };
      again();
      this.say(status);
    }
    here(people: Record<string, unknown[]>) { this.people = people; this.hear('presence', 'sync', {}); }
    hear(type: string, event: string, message: any) { for (const one of this.hears) if (one.type === type && one.event === event) one.work(message); }
    leave() { if (this.rejoin) clearTimeout(this.rejoin); this.state = 'closed'; this.say('CLOSED'); }
  }
  const client = {
    channels, log,
    /** 소켓이 열려 있나. 채널들은 이것이 닫힌 것을 늦게 안다. */
    open: true, realtime: { isConnected: () => client.open },
    last: () => channels.at(-1)!,
    /** 지금 붙어 있거나 붙으려 하는 것들. */
    live: () => channels.filter((one) => one.state !== 'closed').map((one) => one.name),
    channel(name: string, config: any) {
      const same = channels.find((one) => one.name === name && one.state !== 'closed');
      if (same) return same; // 진짜도 있던 채널을 돌려준다
      const made = new Channel(name, config);
      channels.push(made);
      log.push('channel');
      return made;
    },
    async removeChannel(channel: Channel) { log.push('remove'); channel.leave(); return 'ok'; },
  };
  return client;
}

/** 앤도 보고 있다 — 보는 사람이 없으면 움직임도 한 번짜리 일도 나가지 않는다. */
const meet = (channel: any) => channel.here({ ...channel.presenceState(), aaaaaaaa: [{ v: 1, u: 'ann', x: 1, z: 1, d: 'D' }] });

/** 이미 풀린 약속들을 모두 흘려보낸다. 시계는 가짜여도 setImmediate 는 진짜다. */
async function settle() { for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done)); }
/** 시간을 보낸다. 부르는 때의 시각이 맞게 나눠 간다(mock.timers 는 간 만큼 시계를 먼저 옮긴다). */
async function pass(ms: number) {
  for (; ms > 1000; ms -= 1000) { mock.timers.tick(1000); await settle(); }
  mock.timers.tick(ms);
  await settle();
}

type Now = { userId: string; epoch: number; room: string; access: { allowed: boolean; live: boolean; people: string[] } };
/** 메인 하나. 본 채널이 붙어 있고 같이 있기가 켜진 채로 시작한다(main: false 면 본 채널이 아직이다). */
async function open(options: { main?: boolean; dev?: boolean; folder?: string } = {}) {
  const module = await load(), client = fakeClient(), events: any[] = [], logs: string[] = [];
  mock.method(console, 'log', (...args: unknown[]) => { logs.push(args.join(' ')); });
  const usages = new Map<string, any>(), written: string[] = [];
  const store = options.folder ? module.createOfficeUsageStore(options.folder) : {
    of: (id: string) => usages.get(id) ?? usages.set(id, { day: '', sent: 0, received: 0, billed: 0, requests: 0 }).get(id),
    touch: (id: string) => { written.push(`touch ${id}`); }, flush: () => { written.push('flush'); },
  };
  const app = {
    module, client, events, logs, store, written,
    now: { userId: 'me', epoch: 4, room: ROOM, access: { allowed: true, live: true, people: ['me', 'ann', 'bob'] } } as Now | null,
    /** 출입을 다시 물은 때들과 그 답(무엇이 바뀌는지 · 물어볼 수 있었는지). */
    asked: [] as number[], answer: () => true as boolean,
    live: undefined as any,
    of: (t: string) => events.filter((event) => event.t === t),
    look: (at: unknown = AT, plays?: boolean) => app.live.watch({ userId: 'me', epoch: 4 }, at, plays),
    /** 사무실을 열고 채널까지 붙은 모습. */
    async enter() { app.look(); client.last().up(); await settle(); return client.last(); },
    change(next: Partial<Now['access']> & { room?: string } | null) {
      app.now = next && { userId: 'me', epoch: 4, room: next.room ?? app.now!.room, access: { ...app.now!.access, ...next, room: undefined } as Now['access'] };
      app.live.room(app.now);
    },
  };
  app.live = module.createOfficeLiveChannel({
    client, access: () => app.now, refresh: async () => { app.asked.push(Date.now() - START); return app.answer(); }, usage: store, requestBudget: 3000,
    event: (event: unknown) => events.push(event), dev: options.dev ?? false, random: () => 0.5,
  });
  if (options.main !== false) app.live.mainStatus('SUBSCRIBED');
  return app;
}
const timed = (title: string, body: () => Promise<void>) => test(title, async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  try { await body(); } finally { mock.timers.reset(); mock.restoreAll(); }
});

// ─── 붙는 때 ───

timed('사무실을 열지 않은 사람에게는 채널도 요청도 하나도 없다 — 출입이 바뀌고 본 채널이 끊겼다 붙어도', async () => {
  const app = await open();
  app.change({ people: ['me', 'ann'] });
  app.live.mainPresence({ a: [{ userId: 'ann' }] });
  app.live.mainStatus('CHANNEL_ERROR');
  await pass(3000);
  app.live.mainStatus('SUBSCRIBED');
  app.live.move(go(1), 4);
  app.change({ room: ROOM2 });
  await pass(600_000);
  assert.deepEqual([app.client.log, app.asked, app.events], [[], [], []]);
});

timed('붙는 조건은 셋 모두다: 보고 있음 · 같이 있기가 켜짐 · 본 채널이 붙어 있음', async () => {
  const app = await open({ main: false });
  app.look();
  await pass(60_000);
  assert.deepEqual(app.client.log, [], '본 채널이 아직이다');
  app.change({ live: false });
  app.live.mainStatus('SUBSCRIBED');
  assert.deepEqual(app.client.log, [], '꺼져 있다');
  app.change({ live: true });
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM}`], '처음 붙은 본 채널은 60초를 기다리지 않는다');
  assert.deepEqual(app.asked, []);
  const { config } = app.client.last().config;
  assert.deepEqual(config.broadcast, { ack: false, self: false });
  assert.match(config.presence.key, /^[0-9a-f]{8}$/);
  const other = await open();
  other.now = null;
  other.look();
  other.now = { userId: 'someone', epoch: 5, room: ROOM, access: { allowed: true, live: true, people: [] } };
  other.live.room(other.now);
  assert.deepEqual(other.client.log, [], '보고 있던 로그인의 출입이 아니면 붙지 않는다');
});

timed('개발 실행은 이름 뒤에 -dev 를 붙인 다른 방이다', async () => {
  const app = await open({ dev: true });
  await app.enter();
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM}-dev`]);
});

timed('붙으면 누구이고 어디에 있는지를 한 번만 올리고, 걸어도 다시 올리지 않는다 · 붙을 때마다 새 이름이다', async () => {
  const app = await open(), channel = await app.enter(), s = channel.config.config.presence.key;
  assert.deepEqual(channel.tracked, [{ v: 1, u: 'me', x: 3, z: 4, d: 'D', m: 1 }]);
  meet(channel);
  for (let x = 0; x < 20; x++) { app.live.move(go(x), 4); await pass(1000); }
  assert.equal(channel.tracked.length, 1);
  assert.equal(channel.sent.length, 20);
  assert.deepEqual(channel.sent[0], { type: 'broadcast', event: 'm', payload: { ...go(0), s } });
  app.live.gone();
  app.look();
  await pass(10_000);
  const next = app.client.last();
  next.up();
  assert.notEqual(next.config.config.presence.key, s);
  assert.deepEqual(next.tracked, [{ v: 1, u: 'me', x: 3, z: 4, d: 'D', m: 1 }], '화면이 말한 지금 자리로 올린다');
});

timed('붙기 전과 뗀 뒤에는 하나도 보내지 않는다(SDK 는 붙지 않은 채널의 보내기를 HTTP 요청으로 바꾼다)', async () => {
  const app = await open();
  app.look();
  const channel = app.client.last();
  for (let x = 0; x < 5; x++) { app.live.move(go(x), 4); await pass(200); }
  channel.up();
  await settle();
  meet(channel);
  app.live.move(go(9), 4);
  await pass(200);
  app.live.move(go(10), 4);
  channel.drop('CHANNEL_ERROR');
  app.live.move(go(11), 4);
  await pass(5000);
  assert.equal(channel.http.length, 0);
  assert.deepEqual(channel.sent.map(({ payload }) => payload.x), [9]);
});

timed('한 번짜리 일: 움직임과 같은 방송으로 차례대로 나가고, 남의 것은 계정 id 와 함께 화면으로 간다 · 가려진 뒤 20초 안의 것까지 보낸다', async () => {
  const app = await open(), channel = await app.enter(), s = channel.config.config.presence.key;
  meet(channel);
  for (const x of [1, 2]) app.live.deed(fart(x), 4);
  app.live.deed(fart(3), 5);
  assert.deepEqual(channel.sent, [1, 2].map((x) => ({ type: 'broadcast', event: 'm', payload: { ...fart(x), s } })));
  channel.here({ ...channel.presenceState(), aaaaaaaa: [{ v: 1, u: 'ann', x: 1, z: 1, d: 'D', j: 1 }] });
  assert.equal(app.of('here').at(-1).people[0].j, 1);
  channel.hear('broadcast', 'm', { payload: { v: 1, k: 'w', p: 'window-1', o: 1, s: 'aaaaaaaa' } });
  assert.deepEqual(app.events.at(-1), { t: 'deed', u: 'ann', deed: { v: 1, k: 'w', p: 'window-1', o: 1 } });
  app.live.watch(null, AT);
  app.live.deed({ v: 1, k: 'l', to: 'ann' }, 4);
  assert.equal(channel.sent.at(-1).payload.k, 'l', '창을 내리면서 놓은 것');
  await pass(20_000);
  app.live.deed(fart(4), 4);
  assert.deepEqual([channel.state, channel.sent.length, channel.http.length], ['closed', 3, 0]);
});

timed('착용한 칭호를 같은 채널에서 바꿀 때 마지막 선택만 보내고, 해제와 임의 문자열은 빈 칸으로 남긴다', async () => {
  const app = await open();
  const watch = (code?: string) => app.live.watch({ userId: 'me', epoch: 4 }, null, true, code);
  app.live.watch({ userId: 'me', epoch: 4 }, AT, true, '승부사');
  const channel = app.client.last();
  channel.up();
  await settle();
  meet(channel);
  assert.equal('b' in channel.tracked[0], false);
  watch('win.1');
  watch('chess.2');
  await pass(app.module.OFFICE_LIVE_WAIT.plays);
  assert.equal(channel.tracked.at(-1)?.b, 'chess.2');
  watch();
  await pass(app.module.OFFICE_LIVE_WAIT.plays);
  assert.deepEqual(channel.tracked.map(({b,j,x})=>[b,j,x]), [[undefined,1,3],['chess.2',1,3],[undefined,1,3]]);
  assert.equal(app.client.last(), channel);
});

timed('장난 받기: 프레즌스의 j 로 올리고, 보는 동안 바꾸면 그 채널에 한 번 더 올린다 — 떼었다 붙이지 않는다', async () => {
  const app = await open();
  app.look(AT, true);
  const channel = app.client.last();
  channel.up();
  await settle();
  assert.deepEqual(channel.tracked.map(({ j }) => j), [1]);
  meet(channel);
  app.live.move(go(7), 4);
  app.look(null, false);
  app.look(null, false);
  await pass(app.module.OFFICE_LIVE_WAIT.plays);
  assert.deepEqual(channel.tracked.map(({ j, x }) => [j, x]), [[1, 3], [undefined, 7]], '지금 자리로, 달라졌을 때만');
  for (const on of [true, false, true, false, true]) { app.look(null, on); await pass(300); }
  await pass(30_000);
  assert.deepEqual(channel.tracked.map(({ j }) => j), [1, undefined, 1], '잇따라 바꾸면 마지막 것 한 번만 — 프레즌스의 몫(30초에 5번)은 본 기능과 나눠 쓴다');
  assert.deepEqual([app.client.log, channel.sent.length], [['channel'], 1], '자리 없이 다시 불러도 걷던 것이 멈추지 않는다');
});

timed('선이 조용히 죽어 소켓이 닫히는 중이면, 채널이 아직 붙은 것으로 보여도 보내지 않는다 — 다시 붙을 때 그때의 자리로 올린다', async () => {
  const app = await open(), channel = await app.enter();
  meet(channel);
  app.live.move(go(1), 4);
  await pass(1000);
  app.client.open = false; // SDK 가 소켓을 닫기 시작했다. CHANNEL_ERROR 는 아직이다
  for (let x = 2; x < 12; x++) { app.live.move(go(x), 4); await pass(200); }
  assert.deepEqual([channel.state, channel.http.length, channel.sent.length], ['joined', 0, 1]);
  app.live.mainStatus('CHANNEL_ERROR');
  app.client.open = true;
  app.live.mainStatus('SUBSCRIBED');
  await pass(60_000);
  const next = app.client.last();
  next.up();
  await settle();
  assert.deepEqual(next.tracked, [{ v: 1, u: 'me', x: 11, z: 0, d: 'R', m: 1 }]);
  meet(next);
  app.live.move(go(12), 4);
  await pass(200);
  assert.deepEqual(next.sent.map(({ payload }) => payload.x), [12]);
});

timed('받기: 프레즌스 · 움직임 · 서버 신호가 화면으로 간다 — 이미 뗀 채널이 늦게 하는 말은 듣지 않는다', async () => {
  const app = await open(), channel = await app.enter(), ann = { v: 1, u: 'ann', x: 1, z: 1, d: 'D' };
  channel.here({ ...channel.presenceState(), aaaaaaaa: [ann], bbbbbbbb: [{ ...ann, u: 'stranger' }] });
  assert.deepEqual(app.of('here').at(-1).people, [{ s: 'aaaaaaaa', u: 'ann', at: { v: 1, x: 1, z: 1, k: 's', d: 'D' } }]);
  channel.hear('broadcast', 'm', { payload: { ...go(2), s: 'aaaaaaaa' } });
  channel.hear('broadcast', 'office-scene-changed', { payload: { table: 'office_scene' } });
  channel.hear('broadcast', 'office-chat-changed', {});
  assert.deepEqual(app.events.slice(-3), [{ t: 'move', s: 'aaaaaaaa', move: go(2) }, { t: 'signal', what: 'scene' }, { t: 'signal', what: 'chat' }]);
  app.live.mainStatus('CLOSED');
  const before = app.events.length;
  channel.hear('broadcast', 'm', { payload: { ...go(3), s: 'aaaaaaaa' } });
  channel.here({ aaaaaaaa: [ann] });
  channel.hear('broadcast', 'office-chat-changed', {});
  channel.up();
  assert.equal(app.events.length, before);
  // 새 채널에 붙은 뒤에도 마찬가지다
  app.live.mainStatus('SUBSCRIBED');
  await pass(60_000);
  const next = app.client.last();
  assert.notEqual(next, channel);
  next.up();
  await settle();
  next.here({ ...next.presenceState(), aaaaaaaa: [ann] });
  const now = app.events.length;
  channel.hear('broadcast', 'm', { payload: { ...go(4), s: 'aaaaaaaa' } });
  assert.equal(app.events.length, now);
  next.hear('broadcast', 'm', { payload: { ...go(4), s: 'aaaaaaaa' } });
  assert.equal(app.events.length, now + 1);
});

// ─── 떼는 때 ───

timed('가려지면 20초 뒤에 뗀다 · 그 안에 돌아오면 그대로이고, 화면은 지금 모습을 처음부터 다시 듣는다', async () => {
  const app = await open(), channel = await app.enter();
  channel.here({ ...channel.presenceState(), aaaaaaaa: [{ v: 1, u: 'ann', x: 1, z: 1, d: 'D' }] });
  app.live.move(go(5), 4);
  await pass(200);
  app.live.watch(null, { ...AT, x: 6 });
  await pass(19_999);
  assert.deepEqual(channel.sent.map(({ payload }) => [payload.x, payload.k]), [[5, 'g'], [6, 's']], '걷다가 가려졌으면 선 자리를 남긴다');
  app.live.move(go(7), 4);
  app.events.length = 0;
  app.look({ ...AT, x: 6 });
  assert.deepEqual(app.events.map((event) => event.t), ['status', 'here', 'online']);
  assert.deepEqual([app.events[0].on, app.events[1].people.length], [true, 1]);
  await pass(60_000);
  assert.deepEqual([app.client.log, channel.sent.length], [['channel'], 2]);
  app.live.watch(null);
  app.live.watch(null);
  app.look({ ...AT, x: 6 });
  await pass(60_000);
  assert.deepEqual(app.client.log, ['channel'], '가려졌다는 말을 두 번 들었어도 돌아온 것은 한 번에 다 물린다');
  app.live.watch(null);
  await pass(19_999);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM}`]);
  await pass(1);
  assert.deepEqual([app.client.live(), app.client.log], [[], ['channel', 'remove']]);
});

timed('뗀 지 10초가 안 됐으면 채우고 붙는다 — 그 사이 꺼졌으면 붙지 않는다(들어 둔 값이 아니라 그때의 출입을 본다)', async () => {
  const app = await open();
  await app.enter();
  app.live.gone();
  await pass(4000);
  app.look();
  await pass(5999);
  assert.deepEqual(app.client.live(), []);
  await pass(1);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM}`]);
  app.live.gone();
  app.look();
  await pass(4000);
  app.now = { ...app.now!, access: { ...app.now!.access, live: false } };
  await pass(60_000);
  assert.deepEqual(app.client.live(), []);
  app.live.gone();
  app.now = { ...app.now!, access: { ...app.now!.access, live: true } };
  app.look();
  assert.equal(app.client.live().length, 1, '10초가 지났으면 바로 붙는다');
});

timed('새로 읽기 · 화면 프로세스가 죽음 · 창이 사라짐: 바로 떼고, 사라진 화면으로는 아무것도 보내지 않는다', async () => {
  const signs: [string, (win: EventEmitter & { webContents: EventEmitter }) => void][] = [
    ['새로 읽기', (win) => win.webContents.emit('did-start-navigation', {}, 'app://index', false, true)],
    ['화면 프로세스가 죽음', (win) => win.webContents.emit('render-process-gone', {}, {})], ['창이 사라짐', (win) => win.emit('closed')],
  ];
  for (const [what, sign] of signs) {
    const app = await open(), channel = await app.enter(), win = Object.assign(new EventEmitter(), { webContents: new EventEmitter() });
    let isMain = false;
    app.module.leaveOfficeWithWindow(win, () => isMain, app.live.gone);
    sign(win);
    assert.equal(channel.state, 'joined', `${what}: 예전 창의 일이다`);
    isMain = true;
    win.webContents.emit('did-start-navigation', {}, 'app://index#a', true, true);
    win.webContents.emit('did-start-navigation', {}, 'https://frame', false, false);
    assert.equal(channel.state, 'joined', '같은 화면 안의 이동과 안에 낀 화면은 아니다');
    const before = app.events.length;
    sign(win);
    assert.deepEqual([channel.state, app.client.log], ['closed', ['channel', 'remove']], what);
    app.live.mainPresence({ a: [{ userId: 'ann' }] });
    await pass(60_000);
    assert.deepEqual([app.client.live(), app.events.length], [[], before], what);
  }
});

timed('계정이 바뀜 · 꺼짐 · 명단에서 빠짐(null) · 앱 종료: 바로 뗀다', async () => {
  for (const [what, leave] of [
    ['닫힘(계정 바뀜 · 명단에서 빠짐)', (app: any) => app.change(null)], ['꺼짐', (app: any) => app.change({ live: false })], ['앱 종료', (app: any) => app.live.dispose()],
  ] as const) {
    const app = await open(), channel = await app.enter();
    leave(app);
    assert.equal(channel.state, 'closed', what);
    await pass(120_000);
    assert.deepEqual(app.client.live(), [], what);
    if (what === '앱 종료') {
      app.look();
      app.live.mainStatus('SUBSCRIBED');
      await pass(120_000);
      assert.deepEqual(app.client.live(), []);
    } else assert.deepEqual(app.of('status').at(-1), { t: 'status', on: false, pace: 'normal' });
  }
});

timed('명단에 사람을 더하기만 하면 떼지 않고, 새 사람이 바로 보인다 · 빠지면 사라진다', async () => {
  const app = await open(), channel = await app.enter();
  channel.here({ ...channel.presenceState(), cccccccc: [{ v: 1, u: 'cat', x: 1, z: 1, d: 'D' }] });
  app.change({ people: ['me', 'ann', 'bob', 'cat'] });
  assert.deepEqual(app.of('here').at(-1).people.map((person: any) => person.u), ['cat']);
  app.change({ people: ['me', 'ann', 'bob'] });
  assert.deepEqual(app.of('here').at(-1).people, []);
  assert.deepEqual([app.client.log, channel.state], [['channel'], 'joined']);
});

timed('방 이름이 바뀌면 옛 방에서 바로 떼고 10초 뒤 새 방에 붙는다', async () => {
  const app = await open(), channel = await app.enter();
  app.change({ room: ROOM2 });
  assert.equal(channel.state, 'closed');
  await pass(9999);
  assert.deepEqual(app.client.live(), []);
  await pass(1);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM2}`]);
});

// ─── 차단기 ───

timed('오류 · 시간 초과 · 닫힘: 먼저 떼고 10 · 30 · 60초 뒤 세 번만 다시 붙는다 — SDK 가 스스로 다시 붙는 일은 한 번도 없다', async () => {
  for (const status of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'] as const) {
    const app = await open();
    app.look();
    const from = Date.now(), times: number[] = [];
    for (let i = 0; i < 4; i++) {
      times.push(Date.now() - from);
      const channel = app.client.last();
      channel.drop(status);
      assert.equal(channel.state, 'closed', '알리는 그 자리에서 뗀다');
      assert.equal(app.client.log.at(-1), 'remove', '새 채널보다 떼는 것이 먼저다');
      const made = app.client.channels.length;
      for (let s = 0; s < 120 && app.client.channels.length === made; s++) await pass(1000);
    }
    assert.deepEqual(times, [0, 10_000, 40_000, 100_000], status);
    await pass(3_600_000);
    assert.equal(app.client.channels.length, 4, '세 번을 다 쓰면 쉰다');
    assert.deepEqual(app.client.channels.map((channel) => channel.joins), [1, 1, 1, 1]);
    app.live.watch(null);
    app.look();
    await pass(60_000);
    assert.equal(app.client.channels.length, 4, '메뉴를 나갔다 와도 쉰다');
  }
});

timed('쉬던 것은 본 채널이 다시 붙거나 주인이 다시 켜면 한 번 더 해 본다', async () => {
  const exhaust = async (app: any) => { for (let i = 0; i < 4; i++) { app.client.last().drop('CHANNEL_ERROR'); await pass(60_000); } assert.equal(app.client.channels.length, 4); };
  const app = await open();
  app.look();
  await exhaust(app);
  app.live.mainStatus('CLOSED');
  app.live.mainStatus('SUBSCRIBED');
  await pass(60_000);
  assert.equal(app.client.channels.length, 5);
  app.client.last().drop('CHANNEL_ERROR');
  await pass(600_000);
  assert.equal(app.client.channels.length, 5, '한 번뿐이다');
  app.change({ live: false });
  app.change({ live: true });
  assert.equal(app.client.channels.length, 6);
});

timed('오류의 셈은 5분 넘게 붙어 있었을 때만 처음으로 돌아간다', async () => {
  for (const [up, next] of [[300_000, 30_000], [300_001, 10_000]] as const) {
    const app = await open();
    app.look();
    app.client.last().drop('CHANNEL_ERROR');
    await pass(10_000);
    app.client.last().up();
    await pass(up);
    app.client.last().drop('CLOSED');
    await pass(next - 1);
    assert.equal(app.client.channels.length, 2, `${up}`);
    await pass(1);
    assert.equal(app.client.channels.length, 3, `${up}`);
  }
});

timed('가려진 동안 오류로 떨어지면 다시 붙지 않고, 돌아오면 붙는다', async () => {
  const app = await open(), channel = await app.enter();
  app.live.watch(null);
  await pass(5000);
  channel.drop('CHANNEL_ERROR');
  await pass(600_000);
  assert.equal(app.client.channels.length, 1);
  app.look();
  assert.equal(app.client.channels.length, 2);
});

timed('본 채널이 끊기면 사무실 채널을 바로 떼고, 다시 붙어 60초를 버틴 뒤 출입을 다시 물어 켜짐일 때만 붙는다', async () => {
  const app = await open(), channel = await app.enter();
  app.live.mainStatus('CHANNEL_ERROR');
  assert.equal(channel.state, 'closed');
  app.live.mainStatus('CLOSED');
  await pass(30_000);
  app.live.mainStatus('SUBSCRIBED');
  await pass(40_000);
  app.live.mainStatus('CLOSED'); // 60초를 못 버텼다
  app.live.mainStatus('SUBSCRIBED');
  app.live.mainStatus('SUBSCRIBED');
  await pass(59_999);
  assert.deepEqual([app.client.channels.length, app.asked], [1, []]);
  await pass(1);
  assert.deepEqual(app.asked, [130_000]);
  assert.equal(app.client.channels.length, 2);
  // 물어보니 꺼져 있다
  app.client.last().up();
  app.live.mainStatus('CLOSED');
  app.live.mainStatus('SUBSCRIBED');
  app.answer = () => { app.change({ live: false }); return true; };
  await pass(600_000);
  assert.deepEqual([app.asked.length, app.client.live()], [2, []], '한 번만 묻고 붙지 않는다');
});

timed('묻는 사이에 본 채널이 또 끊기면 붙지 않는다 · 요청 문이 막아 묻지 못했으면 다음 60초에 다시 본다', async () => {
  const app = await open();
  await app.enter();
  app.live.mainStatus('CLOSED');
  app.live.mainStatus('SUBSCRIBED');
  app.answer = () => { app.live.mainStatus('CLOSED'); return true; };
  await pass(60_000);
  assert.deepEqual([app.asked.length, app.client.live()], [1, []]);
  app.live.mainStatus('SUBSCRIBED');
  app.answer = () => false;
  await pass(120_000);
  assert.deepEqual([app.asked.length, app.client.live()], [3, []]);
  app.answer = () => true;
  await pass(60_000);
  assert.equal(app.client.live().length, 1);
});

/** 본 채널이 끊겼다가 1초 뒤 다시 붙어 있다. */
const blink = async (app: any) => { app.live.mainStatus('CHANNEL_ERROR'); await pass(1000); app.live.mainStatus('SUBSCRIBED'); };

timed('사무실이 붙을 때마다 본 채널까지 끊기면: 세 번만 다시 붙어 보고, 본 채널이 다시 붙어도 쉰다 — 주인이 다시 켜면 한 번 더', async () => {
  const kills: [string, (app: any) => void][] = [
    ['붙는 중에', () => {}],
    ['붙자마자', (app) => app.client.last().up()],
    ['사무실이 먼저 닫히고 바로 뒤따라', (app) => { app.client.last().up(); app.client.last().drop('CLOSED'); }],
  ];
  for (const [what, kill] of kills) {
    const app = await open();
    app.look();
    for (let made = 1; made <= 4; made++) {
      assert.equal(app.client.channels.length, made, what);
      kill(app);
      await pass(2000);
      await blink(app);
      await pass(120_000);
    }
    await pass(3_600_000);
    assert.equal(app.client.channels.length, 4, `${what}: 더 붙지 않는다`);
    await blink(app); // 이번에는 사무실과 상관없이 끊겼다
    await pass(3_600_000);
    app.live.watch(null);
    app.look();
    await pass(120_000);
    assert.deepEqual([app.client.channels.length, app.client.live()], [4, []], `${what}: 본 채널이 다시 붙거나 나갔다 와도 쉰다`);
    app.change({ live: false });
    app.change({ live: true });
    assert.equal(app.client.channels.length, 5, `${what}: 주인이 다시 켰다`);
    kill(app);
    await pass(2000);
    await blink(app);
    await pass(3_600_000);
    assert.equal(app.client.channels.length, 5, `${what}: 한 번뿐이다`);
  }
});

timed('사무실 탓이 아닌 끊김은 세지 않는다: 5분 넘게 붙어 있다가 · 사무실이 없을 때 · 떨어진 지 한참 뒤에 본 채널이 끊긴 것', async () => {
  const app = await open();
  app.look();
  for (let made = 1; made <= 10; made++) {
    assert.equal(app.client.channels.length, made, '5분 넘게 붙어 있었으면 몇 번이든 다시 붙는다');
    app.client.last().up();
    await pass(300_001);
    await blink(app);
    await pass(60_000);
  }
  app.client.last().drop('CHANNEL_ERROR');
  await pass(9999);
  assert.equal(app.client.channels.length, 11);
  await pass(1);
  assert.equal(app.client.channels.length, 12, '셈이 처음이라 10초 뒤다');
  app.live.gone();
  for (let i = 0; i < 10; i++) { await blink(app); await pass(1000); }
  await pass(60_000);
  app.look();
  assert.equal(app.client.live().length, 1, '사무실이 붙어 있지 않을 때 끊긴 것은 상관없다');
  // 사무실만 세 번을 다 쓰고(위에서 한 번 떨어졌다) 쉬던 중 한참 뒤에 본 채널이 끊겼다 → 본 채널이 다시 붙으면 해 본다
  for (let i = 0; i < 3; i++) { app.client.last().drop('CHANNEL_ERROR'); await pass(60_000); }
  const made = app.client.channels.length;
  assert.deepEqual(app.client.live(), []);
  await blink(app);
  await pass(60_000);
  assert.equal(app.client.channels.length, made + 1);
});

// ─── 프레즌스 호출 ───

timed('프레즌스 호출은 본 채널의 편집 표시와 합쳐 센다: 30초 안에 3번이 넘었으면 사무실이 기다린다', async () => {
  const main = fakeClient();
  (globalThis as any).__officeLiveClient = main;
  try {
    const app = await open(), off = () => {};
    app.module.setupRealtimeSubscription({
      onSceneChange: off, onCommentChange: off, onRevisionChange: off, onEpisodeChange: off, onPartChange: off, onCalendarChange: off, onActivityInsert: off, onStatusChange: off,
    });
    const shared = main.last();
    shared.config = { config: { presence: { key: 'main' } } };
    shared.up();
    for (let i = 0; i < 3; i++) { app.module.trackPresence({ userId: 'me', i }); await pass(1000); }
    const channel = await app.enter();
    assert.deepEqual([shared.tracked.length, channel.tracked.length], [3, 1], '세 번까지는 바로');
    app.live.gone();
    app.look();
    await pass(10_000); // 여기까지 넷(13초 동안)
    const next = app.client.last();
    next.up();
    await pass(16_999);
    assert.equal(next.tracked.length, 0, '처음 것이 30초를 벗어날 때까지');
    app.live.move(go(50), 4);
    await pass(1);
    assert.deepEqual(next.tracked, [{ v: 1, u: 'me', x: 50, z: 0, d: 'R', m: 1 }], '기다린 뒤 그때의 자리로 올린다');
  } finally { delete (globalThis as any).__officeLiveClient; }
});

timed('올리기에 실패하면 10초 뒤 한 번만 더 해 본다 — 뗀 뒤에는 하지 않는다', async () => {
  const app = await open();
  app.look();
  const channel = app.client.last();
  channel.trackAnswer = 'timed out';
  channel.up();
  await settle();
  await pass(9999);
  assert.equal(channel.tracked.length, 1);
  await pass(1);
  assert.equal(channel.tracked.length, 2);
  await pass(600_000);
  assert.deepEqual([channel.tracked.length, channel.state], [2, 'joined'], '남은 안 보여도 나는 본다');
  const other = await open();
  other.look();
  other.client.last().trackAnswer = 'error';
  other.client.last().up();
  await settle();
  other.live.gone();
  await pass(60_000);
  assert.equal(other.client.last().tracked.length, 1);
  // 답이 오기 전에 뗐다
  other.look();
  other.client.last().trackAnswer = 'error';
  other.client.last().up();
  other.live.gone();
  await pass(60_000);
  assert.deepEqual([other.client.channels.length, other.client.last().tracked.length], [2, 1]);
});

// ─── 앱을 켜 둔 사람 ───

timed('앱을 켜 둔 사람: 본 채널의 프레즌스에서 명단과 겹치는 계정 id 만 — 같은 사람 두 앱은 한 번, 나는 빼고, 보고 있을 때만', async () => {
  const app = await open(), meta = (userId: string) => ({ userId, username: '이름', editingSceneUuids: ['s1'] });
  const state = { a: [meta('ann')], b: [meta('ann'), meta('stranger')], c: [meta('me')], d: [null, { presence_ref: 'x' }], e: 'x' };
  app.live.mainPresence(state);
  assert.deepEqual(app.events, []);
  app.look();
  assert.deepEqual(app.of('online'), [{ t: 'online', ids: ['ann'] }], '보기 시작할 때 이미 아는 것으로 알린다');
  app.live.mainPresence({ ...state });
  assert.equal(app.of('online').length, 1, '달라졌을 때만');
  app.live.mainPresence({ ...state, f: [meta('bob')] });
  assert.deepEqual(app.of('online').at(-1).ids, ['ann', 'bob']);
  app.change({ people: ['me', 'bob'] });
  assert.deepEqual(app.of('online').at(-1).ids, ['bob']);
  app.change({ live: false });
  assert.deepEqual(app.of('online').at(-1).ids, [], '같이 있기가 꺼졌으면 아무도 그리지 않는다');
  app.change({ live: true });
  app.live.mainStatus('CLOSED');
  app.live.mainPresence({ ...state, f: [meta('bob')] });
  assert.deepEqual(app.of('online').at(-1).ids, [], '본 채널이 끊기면 알 수 없다');
  app.live.watch(null);
  const before = app.events.length;
  app.live.mainStatus('SUBSCRIBED');
  app.live.mainPresence(state);
  assert.equal(app.events.length, before);
});

// ─── 화면과의 채널 ───

timed('채널 셋: 본 창의 지금 로그인만 듣는다 · 그만 보는 것은 로그인이 바뀐 뒤에도 듣는다', async () => {
  const app = await open(), handlers = new Map<string, (...args: unknown[]) => any>();
  const put = (channel: string, handler: (...args: unknown[]) => any) => { assert.equal(handlers.has(channel), false); handlers.set(channel, handler); };
  let session: { userId: string; epoch: number } | null = { userId: 'me', epoch: 4 };
  app.module.registerOfficeLiveIpc({
    ipc: { handle: put, on: put }, live: app.live, fromScreen: (event: unknown) => event === 'main',
    getSessionOriginOrThrow: () => { if (!session) throw new Error('없음'); return session; },
  });
  assert.deepEqual([...handlers.keys()].sort(), ['office-live:deed', 'office-live:meter', 'office-live:move', 'office-live:watch']);
  const call = (channel: string, ...args: unknown[]) => handlers.get(`office-live:${channel}`)!(...args);
  for (const args of [['popup', true, AT, true, 4], ['main', true, AT, true, 3], ['main', true, AT, true, undefined], ['main', 'yes', AT, true, 4]]) await call('watch', ...args);
  session = null;
  await call('watch', 'main', true, AT, true, 4);
  assert.deepEqual([app.client.log, app.events], [[], []]);
  session = { userId: 'me', epoch: 4 };
  await call('watch', 'main', true, AT, 'yes', 4);
  const channel = app.client.last();
  channel.up();
  await settle();
  assert.equal('j' in channel.tracked[0], false, '참이 아닌 것은 장난을 받지 않는 것이다');
  meet(channel);
  call('deed', 'popup', fart(1), 4);
  call('deed', 'main', fart(2), 3);
  call('deed', 'main', { v: 1, junk: true }, 4);
  assert.equal(channel.sent.length, 0);
  call('move', 'popup', go(1), 4);
  call('move', 'main', go(2), 3);
  call('move', 'main', { v: 1, junk: true }, 4);
  call('move', 'main', go(4), 4);
  await pass(200);
  assert.deepEqual(channel.sent.map(({ payload }) => payload.x), [4]);
  assert.equal(await call('meter', 'main', 3), null);
  assert.equal(await call('meter', 'popup', 4), null);
  assert.deepEqual(await call('meter', 'main', 4), { on: true, pace: 'normal', here: ['me', 'ann'], day: '2026-12-14', sent: 1, received: 0, billed: 2, budget: 60_000, game: 0, gameBudget: 60_000, gamePace: 'normal', requests: 0, requestBudget: 3000 });
  session = { userId: 'other', epoch: 5 };
  await call('watch', 'main', false, null, false, 4);
  await pass(20_000);
  assert.equal(channel.state, 'closed');
});

timed('화면으로 나가는 것에 방 이름이 없고, 로그에는 앞 네 글자만 있다', async () => {
  const app = await open(), channel = await app.enter();
  channel.here({ ...channel.presenceState(), aaaaaaaa: [{ v: 1, u: 'ann', x: 1, z: 1, d: 'D', room: ROOM }] });
  channel.hear('broadcast', 'm', { payload: { ...go(2), s: 'aaaaaaaa', room: ROOM } });
  channel.hear('broadcast', 'office-scene-changed', { payload: { room: ROOM } });
  app.change({ room: ROOM2 });
  await pass(10_000);
  app.client.last().up();
  app.client.last().drop('CHANNEL_ERROR');
  const shown = JSON.stringify([app.events, app.live.meter('me')]), logs = app.logs.join('\n');
  assert.ok(shown.includes('"t":"move"') && shown.includes('"t":"signal"'));
  for (const room of [ROOM, ROOM2]) {
    assert.equal(shown.includes(room.slice(0, 5)), false);
    assert.ok(logs.includes(`(${room.slice(0, 4)}…)`));
    assert.equal(logs.includes(room.slice(0, 5)), false);
  }
  assert.ok(shown.includes('"u":"ann"') && !shown.includes('beef'));
});

// ─── 출입의 기억과 이은 모습 ───

timed('진짜 출입의 기억과 이으면: 뺐다가 바로 다시 넣은 명단은 화면에는 그대로지만, 옛 방에서 떼고 새 방에 붙는다', async () => {
  const app = await open(), handlers = new Map<string, (...args: unknown[]) => Promise<any>>(), told: unknown[] = [];
  const row = (over: Record<string, unknown> = {}) => ({ allowed: true, owner: true, live: true, version: 3, savedAt: null, people: ['me', 'ann'], room: ROOM, ...over });
  let reply: () => { data: unknown; error: unknown } = () => ({ data: row(), error: null }), calls = 0, live: any = null;
  const server = app.module.registerOfficeServerIpc({
    ipc: { handle: (channel: string, handler: (...args: unknown[]) => Promise<any>) => handlers.set(channel, handler) }, packaged: true, env: {}, random: () => 0,
    client: { rpc: () => Object.assign(Promise.resolve().then(() => { calls++; return reply(); }), { abortSignal() { return this; } }) }, session: { tokenFor: () => 'secret-token' },
    getSessionOriginOrThrow: () => ({ userId: 'me', epoch: 4 }), send: (access: unknown) => told.push(access), onRoomChange: (now: unknown) => live?.room(now),
  });
  live = app.module.createOfficeLiveChannel({ client: app.client, access: server.access, refresh: server.refresh, usage: app.store, requestBudget: 3000, event: (event: unknown) => app.events.push(event), dev: false });
  live.mainStatus('SUBSCRIBED');
  live.watch({ userId: 'me', epoch: 4 }, AT);
  assert.deepEqual(app.client.live(), []);
  assert.equal((await handlers.get('office-access:get')!({}, false, 4)).ok, true);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM}`], '출입의 답이 오면 붙는다');
  app.client.last().up();
  const before = told.length;
  reply = () => ({ data: row({ room: ROOM2 }), error: null });
  await handlers.get('office-access:set-viewer')!({}, 'ann', true, 4);
  assert.equal(told.length, before, '화면이 아는 것은 그대로다');
  assert.deepEqual(app.client.live(), []);
  await pass(10_000);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM2}`]);
  // 서버에 닿지 못하면 켜져 있는지 모른다 → 뗀다. 화면에는 '끔'이 아니라 '닿지 못함'으로.
  reply = () => ({ data: null, error: { code: '' } });
  await handlers.get('office-access:get')!({}, true, 4);
  assert.deepEqual([app.client.live(), (told.at(-1) as any).live, (told.at(-1) as any).offline], [[], false, true]);
  // 본 채널이 다시 붙은 뒤의 물음은 서버에 한 번 간다
  reply = () => ({ data: row({ room: ROOM2 }), error: null });
  const asked = calls;
  assert.equal(await server.refresh(), true);
  assert.equal(calls, asked + 1);
  await pass(10_000);
  assert.deepEqual(app.client.live(), [`bflow-office-${ROOM2}`]);
  // 로그아웃: 기억을 버리는 그 순간 채널도 떨어지고, 물을 것이 없다
  server.forget();
  assert.deepEqual(app.client.live(), []);
  assert.equal(await server.refresh(), true);
  assert.equal(calls, asked + 1);
});

// ─── 하루의 수를 적는 파일 ───

const inFolder = (title: string, body: (folder: string, files: () => Record<string, any>) => Promise<void>) => timed(title, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-usage-'));
  const files = () => Object.fromEntries(readdirSync(folder).map((file) => [file, JSON.parse(readFileSync(join(folder, file), 'utf8'))]));
  try { await body(folder, files); } finally { rmSync(folder, { recursive: true, force: true }); }
});

inFolder('하루의 수: 1분에 한 번과 뗄 때만 적고, 앱을 다시 켜도 이어진다', async (folder, files) => {
  const app = await open({ folder }), channel = await app.enter();
  meet(channel);
  for (let x = 1; x <= 30; x++) { app.live.move(go(x), 4); await pass(1000); }
  assert.deepEqual(files(), {}, '보낼 때마다 적지 않는다');
  await pass(31_000);
  assert.deepEqual(files(), { 'office-usage.me.json': { version: 1, day: '2026-12-14', sent: 30, received: 0, billed: 60, requests: 0, game: 0, crazy: 0 } });
  app.live.move(go(31), 4);
  await pass(200);
  channel.hear('broadcast', 'office-scene-changed', {});
  app.live.gone();
  assert.deepEqual(files()['office-usage.me.json'], { version: 1, day: '2026-12-14', sent: 31, received: 1, billed: 62, requests: 0, game: 0, crazy: 0 }, '뗄 때 바로');
  const again = await open({ folder });
  assert.deepEqual([again.live.meter('me').sent, again.live.meter('me').billed, again.live.meter('me').on], [31, 62, false]);
  await pass(12 * 3_600_000);
  assert.deepEqual([again.live.meter('me').day, again.live.meter('me').sent], ['2026-12-15', 0], '한국의 자정이 지나면 0부터');
});

inFolder('하루의 수: 요청 문이 같은 파일로 이어지고(기억 위에서 답한다), 계정마다 따로다 · 깨졌으면 0부터', async (folder, files) => {
  const { createOfficeUsageStore, createOfficeRequestGate, officeUsageFileName } = await load();
  let who = 'me';
  const store = createOfficeUsageStore(folder), gate = createOfficeRequestGate(store.gate(() => who));
  for (let i = 0; i < 5; i++) assert.equal(await gate.enter('person', 'x'), null);
  who = 'ann';
  await gate.enter('person', 'x');
  assert.deepEqual([store.of('me').requests, store.of('ann').requests], [5, 1]);
  store.of('me').sent = 2;
  store.flush();
  assert.deepEqual([files()['office-usage.me.json'].requests, files()['office-usage.me.json'].sent, files()['office-usage.ann.json'].requests], [5, 2, 1]);
  assert.equal(readdirSync(folder).length, 2, '임시 파일이 남지 않는다');
  for (const text of ['', '{"version":1', 'null', '[]', '{"version":2,"day":"2026-12-14","sent":1,"received":1,"billed":1,"requests":1}', '{"version":1,"day":"2026-12-14","sent":-1,"received":1,"billed":1,"requests":1}', '{"version":1,"day":"2026-12-14","sent":1}']) {
    writeFileSync(join(folder, 'office-usage.me.json'), text);
    assert.deepEqual({ ...createOfficeUsageStore(folder).of('me') }, { day: '2026-12-14', sent: 0, received: 0, billed: 0, requests: 0, game: 0, crazy: 0 }, text);
  }
  // 게임 몫(game, v1.170.0)과 미친놈들 아케이드의 몫(crazy, v1.182.0)은 없어도 되는 칸이다: 옛 파일은 0 으로, 어긋난 값은 그 칸만 0 으로 읽는다(걷기 몫은 그대로 이어진다).
  for (const [game, read] of [[undefined, 0], [700, 700], [-1, 0], ['9', 0], [1.5, 0]] as const) {
    writeFileSync(join(folder, 'office-usage.me.json'), JSON.stringify({ version: 1, day: '2026-12-14', sent: 3, received: 4, billed: 5, requests: 6, ...(game === undefined ? {} : { game, crazy: game }) }));
    assert.deepEqual({ ...createOfficeUsageStore(folder).of('me') }, { day: '2026-12-14', sent: 3, received: 4, billed: 5, requests: 6, game: read, crazy: read }, String(game));
  }
  assert.equal(officeUsageFileName('배한솔/..'), `office-usage.=${Buffer.from('배한솔/..').toString('hex')}.json`);
  // 하루를 다 쓴 채 껐다 켜도 막혀 있다
  writeFileSync(join(folder, 'office-usage.me.json'), '{"version":1,"day":"2026-12-14","sent":0,"received":0,"billed":0,"requests":3000}');
  who = 'me';
  assert.match(await createOfficeRequestGate(createOfficeUsageStore(folder).gate(() => who)).enter('auto', 'x'), /오늘/);
});

timed('하루의 수: 적지 못해도 던지지 않고 다음에 다시 적는다', async () => {
  const { createOfficeUsageStore } = await load();
  let broken = true;
  const wrote: string[] = [];
  const store = createOfficeUsageStore('folder', {
    readFileSync() { throw new Error('EBUSY'); }, mkdirSync() {}, writeFileSync(_file: string, text: string) { if (broken) throw new Error('ENOSPC'); wrote.push(text); }, renameSync() {},
  });
  store.of('me').sent = 3;
  store.touch('me');
  await pass(60_000);
  broken = false;
  await pass(600_000);
  assert.deepEqual(wrote, []);
  store.touch('me');
  await pass(60_000);
  assert.equal(JSON.parse(wrote[0]).sent, 3);
  store.flush();
  assert.equal(wrote.length, 1, '고친 것이 없으면 적지 않는다');
});

// ─── 배선 ───

test('배선: 본 채널의 상태와 프레즌스, 출입의 바뀜, 창과 앱의 끝이 모두 이어져 있다', () => {
  const main = read('electron/main.ts'), realtime = read('electron/realtime.ts');
  assert.match(main, /\.\.\.officeUsage\.gate\(\(\) => getSessionOriginOrThrow\(\)\.userId\),/);
  assert.match(main, /onRoomChange: \(now\) => \{ officeLive\?\.room\(now\); crazyLive\?\.room\(now\); \},/);
  assert.match(main, /access: \(\) => officeServer\?\.access\(\) \?\? null,\n {2}refresh: async \(\) => officeServer\?\.refresh\(\) \?\? false,/);
  assert.match(main, /dev: !app\.isPackaged,/);
  // 사무실 화면의 맨 위 프레임만 — 사무실 새 창(v1.169.0)이 열려 있으면 그 창, 아니면 본 창(electron/officeWindow.ts)
  assert.match(main, /fromScreen: \(event\) => officeWindows\.isScreen\(event\),/);
  assert.match(read('electron/officeWindow.ts'), /sender === win\.webContents && senderFrame === sender\.mainFrame/);
  assert.match(main, /bindDeepLinkWindow\(mainWindow\);\n {2}const officeWindow = mainWindow;\n(?: {2}\/\/[^\n]*\n)? {2}leaveOfficeWithWindow\(officeWindow, \(\) => mainWindow === officeWindow && officeWindows\.mainIsScreen\(officeWindow\), \(\) => \{ officeLive\?\.gone\(\); crazyLive\?\.close\(\); \}\);/);
  assert.match(main, /onPresenceSync: \(state\) => \{[\s\S]{0,200}officeLive\?\.mainPresence\(state\);\n {4}\},/);
  assert.match(main, /onStatusChange: \(status, metadata\) => \{[\s\S]{0,900}officeLive\?\.mainStatus\(status\);/);
  assert.match(main, /officeLive\?\.dispose\(\);\n {2}crazyLive\?\.dispose\(\);\n {2}teardownRealtime\(\);/, '본 채널을 내리기 전에');
  assert.doesNotMatch(main, /B1:/);
  assert.match(realtime, /function attemptTrackPresence\(\): void \{\n[^\n]*\n {2}notePresenceCall\(\);[^\n]*\n {2}channel\.track\(/);
});

test('지킴이: 새 파일에 되풀이하는 타이머가 없고, 토큰을 다루지 않는다', () => {
  for (const file of ['src/shared/officeLive.ts', 'electron/officeLiveChannel.ts', 'electron/officeUsageFile.ts']) {
    assert.doesNotMatch(read(file), /setInterval|[tT]oken(?!s\b)|\.rpc\(|fetch\(/, file);
  }
});
