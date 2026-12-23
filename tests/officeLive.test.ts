/**
 * 사무실의 실시간 통로 B1 — 규칙 쪽(src/shared/officeLive.ts): 받은 것을 읽는 법, 프레즌스에서 사람 추리기, 받는 양의 묶음, 보내는 예산.
 * 시계는 가짜다(node:test 의 mock.timers). 채널을 붙이고 떼는 일은 tests/officeLiveMain.test.ts 가 본다.
 */
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { OFFICE_LIVE, OfficeLiveRoom, officeKoreanDay, officeSteadyClock, officeUsageToday, parseOfficeHello, parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeClubFrame, OfficeLiveEvent, OfficeLiveHello, OfficeLiveMove, OfficeLiveUsage } from '../src/shared/officeLive.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';

const START = Date.parse('2026-12-14T03:00:00Z'); // 한국 시각 낮 12시
const stand = (x: number, z = 0): OfficeLiveMove => ({ v: 1, x, z, k: 's', d: 'D' });
const go = (x: number, i: [number, number] = [1, 0]): OfficeLiveMove => ({ v: 1, x, z: 0, k: 'g', i });
const sit = (p: string): OfficeLiveMove => ({ v: 1, x: 1, z: 2, k: 'c', d: 'U', p });
const fart = (x: number): OfficeLiveDeed => ({ v: 1, k: 'f', x, z: 0, d: 'D', h: '#b5d568' });
const vent = (p: string, o: 0 | 1 = 1): OfficeLiveDeed => ({ v: 1, k: 'w', p, o });
const hello = (u: string, over: Partial<OfficeLiveHello> = {}): OfficeLiveHello => ({ v: 1, u, x: 5, z: 6, d: 'L', ...over });
/** 시간을 보낸다. mock.timers 는 한 번에 간 만큼 시계를 먼저 옮기고 나서 부르므로, 부르는 때의 시각이 맞게 잘게 나눈다. */
function tick(ms: number): void {
  const step = ms > 60_000 ? 1000 : 10;
  for (; ms > step; ms -= step) mock.timers.tick(step);
  mock.timers.tick(ms);
}
/** 접속 이름 여덟 자. */
const name = (n: number) => `s${String(n).padStart(7, '0')}`;

const PEOPLE = ['me', 'ann', 'bob'];
/** 방 하나에 붙은 나. others 는 같이 있는 접속들(이름 → 올린 것). */
function open(others: Record<string, OfficeLiveHello> = {}, options: { usage?: Partial<OfficeLiveUsage>; people?: string[]; random?: number } = {}) {
  const usage: OfficeLiveUsage = { day: officeKoreanDay(Date.now()), sent: 0, received: 0, billed: 0, requests: 0, ...options.usage };
  const sent: (OfficeLiveMove & { s: string })[] = [], times: number[] = [], events: OfficeLiveEvent[] = [];
  const live = new OfficeLiveRoom({
    me: 'me', usage, random: () => options.random ?? 0.5, event: (event) => events.push(event),
    out: (payload) => { sent.push(payload as OfficeLiveMove & { s: string }); times.push(Date.now()); },
  });
  const app = {
    live, usage, sent, times, events,
    /** 프레즌스를 바꾼다. 내 것은 늘 함께 있다. */
    presence(state: Record<string, unknown>) { live.presence({ [name(0)]: [{ ...app.hello, presence_ref: 'r0' }], ...Object.fromEntries(Object.entries(state).map(([s, one]) => [s, [one]])) }); },
    hello: undefined as unknown as OfficeLiveHello,
    of: (t: OfficeLiveEvent['t']) => events.filter((event) => event.t === t) as any[],
    here: () => (app.of('here').at(-1)?.people ?? []).map((person: { s: string }) => person.s) as string[],
  };
  live.setPeople(options.people ?? PEOPLE);
  live.enter(name(0));
  app.hello = live.hello();
  app.presence(others);
  return app;
}
const timed = (title: string, body: () => void) => test(title, () => { mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }); try { body(); } finally { mock.timers.reset(); } });

// ─── 읽기 ───

test('움직임 네 가지를 읽는다: 아는 칸만 남기고 좌표는 소수 둘째 자리까지', () => {
  const table: [unknown, OfficeLiveMove][] = [
    [{ v: 1, x: 1.23456, z: -0.001, k: 'g', i: [1, -1], s: 'abcd1234', junk: 'x' }, { v: 1, x: 1.23, z: 0, k: 'g', i: [1, -1] }],
    [{ v: 1, x: 1088, z: -1088, k: 'p', t: [3.999, 0] }, { v: 1, x: 1088, z: -1088, k: 'p', t: [4, 0] }],
    [{ v: 1, x: 0, z: 0, k: 's', d: 'L', u: 'me' }, { v: 1, x: 0, z: 0, k: 's', d: 'L' }],
    [{ v: 1, x: 0, z: 0, k: 'c', d: 'R', p: 'x'.repeat(56) }, { v: 1, x: 0, z: 0, k: 'c', d: 'R', p: 'x'.repeat(56) }],
  ];
  for (const [given, expected] of table) assert.deepEqual(parseOfficeMove(given), expected);
  assert.equal(JSON.stringify(parseOfficeMove({ v: 1, x: -0.001, z: 0, k: 'g', i: [-0, 0] })), '{"v":1,"x":0,"z":0,"k":"g","i":[0,0]}');
});

test('움직임의 검사 목록: 한 줄이라도 어긋나면 버린다', () => {
  const good = { v: 1, x: 1, z: 2, k: 's', d: 'D' };
  assert.ok(parseOfficeMove(good));
  const bad: [string, unknown][] = [
    ['값이 아님', null], ['배열', [good]], ['글', JSON.stringify(good)], ['다른 버전', { ...good, v: 2 }], ['버전 없음', { ...good, v: undefined }],
    ['모르는 종류', { ...good, k: 'z' }], ['종류 없음', { ...good, k: undefined }],
    ['x 가 수가 아님', { ...good, x: '1' }], ['NaN', { ...good, x: Number.NaN }], ['끝없음', { ...good, z: Infinity }], ['너무 멂', { ...good, x: 1088.01 }], ['너무 멂', { ...good, z: -1089 }],
    ['모르는 쪽', { ...good, d: 'X' }], ['쪽 없음', { ...good, d: undefined }],
    ['방향 하나', { ...good, k: 'g', i: [1] }], ['방향 셋', { ...good, k: 'g', i: [1, 0, 0] }], ['방향이 소수', { ...good, k: 'g', i: [0.5, 0] }], ['방향이 2', { ...good, k: 'g', i: [2, 0] }], ['방향 없음', { ...good, k: 'g' }],
    ['목적지가 너무 멂', { ...good, k: 'p', t: [0, 5000] }], ['목적지가 글', { ...good, k: 'p', t: ['0', 0] }], ['목적지 없음', { ...good, k: 'p' }],
    ['자리 id 없음', { ...good, k: 'c' }], ['빈 자리 id', { ...good, k: 'c', p: '' }], ['긴 자리 id', { ...good, k: 'c', p: 'x'.repeat(57) }], ['자리 id 가 수', { ...good, k: 'c', p: 7 }],
  ];
  for (const [what, value] of bad) assert.equal(parseOfficeMove(value), null, what);
});

test('프레즌스에 올라온 것: 누구 · 어디 · 앉은 자리만 읽는다', () => {
  assert.deepEqual(parseOfficeHello({ ...hello('ann'), presence_ref: 'r', x: 1.005, name: '이름' }), hello('ann', { x: 1 }));
  assert.deepEqual(parseOfficeHello(hello('ann', { c: 'seat-1' })), hello('ann', { c: 'seat-1' }));
  assert.deepEqual(parseOfficeHello(hello('ann', { j: 1 })), hello('ann', { j: 1 }));
  for (const j of [0, 2, true, '1', null]) assert.deepEqual(parseOfficeHello({ ...hello('ann'), j }), hello('ann'), `j 가 ${JSON.stringify(j)} 이면 없는 것이다 — 사람까지 버리지 않는다`);
  for (const [what, value] of [
    ['다른 버전', { ...hello('ann'), v: 2 }], ['누구인지 없음', { ...hello('ann'), u: '' }], ['누구인지가 수', { ...hello('ann'), u: 3 }], ['쪽 없음', { ...hello('ann'), d: 'Z' }],
    ['너무 멂', hello('ann', { x: 1089 })], ['긴 자리', hello('ann', { c: 'x'.repeat(57) })], ['값이 아님', null],
  ] as [string, unknown][]) assert.equal(parseOfficeHello(value), null, what);
});

test('간격을 재는 시계는 뒤로 가지 않고, 하루의 수는 한국의 자정에 0이 된다', () => {
  let now = 1000;
  const clock = officeSteadyClock(() => now), seen = [clock()];
  for (const at of [1500, 400, 900]) { now = at; seen.push(clock()); }
  assert.deepEqual(seen, [1000, 1500, 1500, 2000]);
  const usage = { day: '2026-12-14', sent: 1, received: 2, billed: 3, requests: 4 }, midnight = Date.parse('2026-12-14T15:00:00Z');
  assert.equal(officeUsageToday(usage, midnight - 1), usage);
  assert.equal(usage.billed, 3);
  assert.equal(officeUsageToday(usage, midnight), usage, '같은 객체를 고친다 — 함께 쥔 쪽이 같은 수를 본다');
  assert.deepEqual(usage, { day: '2026-12-15', sent: 0, received: 0, billed: 0, requests: 0, game: 0, crazy: 0 });
});

// ─── 누가 있나 ───

timed('들어온 사람: 나를 뺀 전부를 올려 둔 자리와 함께 알린다 — 달라졌을 때만', () => {
  const app = open({ [name(1)]: hello('ann'), [name(2)]: hello('bob', { c: 'sofa-1' }) });
  assert.deepEqual(app.events.map((event) => event.t), ['status', 'here']);
  assert.deepEqual(app.of('status'), [{ t: 'status', on: true, pace: 'normal' }]);
  assert.deepEqual(app.of('here')[0].people, [
    { s: name(1), u: 'ann', at: { v: 1, x: 5, z: 6, k: 's', d: 'L' } }, { s: name(2), u: 'bob', at: { v: 1, x: 5, z: 6, k: 'c', d: 'L', p: 'sofa-1' } },
  ]);
  app.presence({ [name(1)]: hello('ann'), [name(2)]: hello('bob', { c: 'sofa-1' }) });
  assert.equal(app.of('here').length, 1, '같은 사람들이면 또 알리지 않는다');
  // 그 뒤로 움직인 사람은 그 자리로 알려 준다(올려 둔 자리는 들어올 때의 것이다)
  app.live.message({ ...go(9), s: name(1) });
  app.presence({ [name(1)]: hello('ann') });
  assert.deepEqual(app.of('here').at(-1).people, [{ s: name(1), u: 'ann', at: go(9) }]);
  app.presence({});
  assert.deepEqual(app.here(), []);
});

timed('프레즌스의 검사 목록: 명단 밖 · 이상한 이름 · 어긋난 것 · 너무 큰 것은 없는 사람이다', () => {
  const app = open({
    [name(1)]: hello('ann'), [name(2)]: hello('stranger'), 'short': hello('bob'), 'nine-char': hello('bob'), [name(3)]: { ...hello('bob'), v: 2 },
    [name(4)]: hello('bob', { x: 5000 }), [name(5)]: { ...hello('bob'), junk: '가'.repeat(600) }, [name(6)]: null,
  });
  assert.deepEqual(app.here(), [name(1)]);
  app.live.presence({ [name(0)]: [app.hello], [name(1)]: 'x', [name(2)]: [] });
  assert.deepEqual(app.here(), [], '모양이 어긋난 줄은 그 줄만 버린다');
  app.live.presence(null);
  assert.deepEqual(app.here(), []);
});

timed('양의 묶음: 한 사람의 접속은 둘, 모두 합쳐 마흔(나 포함) — 이미 보이던 접속이 먼저다', () => {
  const app = open({ [name(5)]: hello('ann'), [name(6)]: hello('ann'), [name(7)]: hello('ann') });
  assert.deepEqual(app.here(), [name(5), name(6)]);
  app.presence({ [name(1)]: hello('ann'), [name(5)]: hello('ann'), [name(6)]: hello('ann') });
  assert.deepEqual(app.here(), [name(5), name(6)]);
  const crowd = Array.from({ length: 60 }, (_, i) => `p${i}`);
  const full = open(Object.fromEntries(crowd.map((id, i) => [name(i + 1), hello(id)])), { people: ['me', ...crowd] });
  assert.equal(full.here().length, 39);
});

timed('같은 계정 두 PC: 내 다른 PC 는 화면에 안 나오지만 보는 접속으로는 센다 · 사람 수는 계정으로 센다', () => {
  const app = open({ [name(1)]: hello('me'), [name(2)]: hello('me'), [name(3)]: hello('ann'), [name(4)]: hello('ann') });
  assert.deepEqual(app.here(), [name(3), name(4)]);
  assert.deepEqual(app.live.meter().here, ['me', 'ann']);
  app.live.message({ ...go(1), s: name(1) });
  assert.equal(app.of('move').length, 0);
  app.live.send(stand(3));
  tick(OFFICE_LIVE.gather);
  assert.equal(app.usage.billed, 4, '나 + 내 다른 PC 하나 + 앤의 둘');
});

timed('명단이 바뀌면 지금 보이는 사람들을 다시 거른다', () => {
  const app = open({ [name(1)]: hello('ann'), [name(2)]: hello('bob') });
  app.live.setPeople(['me', 'bob']);
  assert.deepEqual(app.here(), [name(2)]);
  app.live.message({ ...go(1), s: name(1) });
  assert.equal(app.of('move').length, 0, '빠진 사람의 움직임은 듣지 않는다');
  app.live.setPeople(['bob', 'me']);
  assert.equal(app.of('here').length, 2, '차례만 바뀐 명단은 같은 명단이다');
  app.live.setPeople(PEOPLE);
  assert.deepEqual(app.here().sort(), [name(1), name(2)], '다시 들이면 프레즌스를 새로 기다리지 않고 보인다');
});

// ─── 받은 움직임 ───

timed('받은 움직임: 프레즌스에 있는 접속의 바른 것만 화면에 준다', () => {
  const app = open({ [name(1)]: hello('ann') });
  app.live.message({ ...go(2), s: name(1), u: 'bob' });
  assert.deepEqual(app.of('move'), [{ t: 'move', s: name(1), move: go(2) }]);
  for (const [what, raw] of [
    ['모르는 접속', { ...go(3), s: name(2) }], ['이름 없음', go(3)], ['이름이 수', { ...go(3), s: 7 }], ['내 것', { ...go(3), s: name(0) }], ['어긋난 모양', { ...go(3), s: name(1), v: 2 }],
    ['1,500바이트 초과', { ...go(3), s: name(1), junk: '가'.repeat(500) }], ['값이 아님', 'x'], ['없음', undefined],
  ] as [string, unknown][]) {
    app.live.message(raw);
    assert.equal(app.of('move').length, 1, what);
  }
  assert.equal(app.usage.received, 9, '버린 것도 온 것이라 센다');
  app.live.leave();
  app.live.message({ ...go(4), s: name(1) });
  assert.equal(app.usage.received, 9, '떨어진 뒤의 것은 온 것이 아니다');
});

timed('받는 양: 한 접속은 1초에 12건, 모두 합쳐 1초에 100건', () => {
  const crowd = Array.from({ length: 12 }, (_, i) => `p${i}`);
  const app = open(Object.fromEntries(crowd.map((id, i) => [name(i + 1), hello(id)])), { people: ['me', ...crowd] });
  for (let i = 0; i < 50; i++) app.live.message({ ...go(i), s: name(1) });
  assert.equal(app.of('move').length, 12);
  for (let i = 0; i < 12; i++) for (let s = 2; s <= 12; s++) app.live.message({ ...go(i), s: name(s) });
  assert.equal(app.of('move').length, 100, '제 몫을 넘겨 버려진 38건은 전체의 양을 쓰지 않는다');
  tick(999);
  app.live.message({ ...go(1), s: name(1) });
  assert.equal(app.of('move').length, 100);
  tick(1);
  app.live.message({ ...go(1), s: name(1) });
  assert.equal(app.of('move').length, 101);
});

timed('받는 양: 한 접속 · 명단 밖 · 모르는 이름이 초당 1,000건을 쏟아도 다른 사람의 움직임은 하나도 버려지지 않는다', () => {
  for (const [what, flood] of [
    ['한 접속', { ...go(1), s: name(1) }], ['명단 밖', { ...go(1), s: name(3) }], ['모르는 이름', { ...go(1), s: name(9) }], ['이름 없음', go(1)], ['어긋난 것', { s: name(1), v: 9 }],
  ] as [string, unknown][]) {
    const app = open({ [name(1)]: hello('ann'), [name(2)]: hello('bob'), [name(3)]: hello('stranger') });
    for (let ms = 0; ms < 10_000; ms++) {
      app.live.message(flood);
      if (ms % 250 === 0) app.live.message({ ...go(ms / 250), s: name(2) });
      tick(1);
    }
    const heard = (s: string) => app.of('move').filter((event) => event.s === s);
    assert.deepEqual(heard(name(2)).map((event) => event.move.x), Array.from({ length: 40 }, (_, i) => i), what);
    assert.equal(heard(name(1)).length, what === '한 접속' ? 120 : 0, `${what}: 쏟는 쪽은 1초에 12건까지`);
    assert.equal(app.of('move').length, 40 + heard(name(1)).length, what);
  }
});

timed('서버의 신호는 무엇이 바뀌었는지만 화면에 준다', () => {
  const app = open();
  app.live.signal('scene');
  app.live.signal('chat');
  assert.deepEqual(app.of('signal'), [{ t: 'signal', what: 'scene' }, { t: 'signal', what: 'chat' }]);
  assert.equal(app.usage.received, 2);
});

// ─── 보내기 ───

timed('보내기: 이번 접속의 이름만 싣고 계정 id 는 싣지 않는다 · 앞과 같은 것과 어긋난 것은 보내지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') });
  assert.deepEqual(app.hello, { v: 1, u: 'me', x: 0, z: 0, d: 'D', m: 1 });
  app.live.send({ ...go(1.23456), u: 'me' });
  tick(OFFICE_LIVE.gather);
  assert.deepEqual(app.sent, [{ ...go(1.23), s: name(0) }]);
  for (const same of [go(1.23), go(1.234), { ...go(1), v: 2 }, null]) { tick(1000); app.live.send(same); }
  assert.equal(app.sent.length, 1);
  assert.deepEqual([app.usage.sent, app.usage.billed], [1, 2], '보낸 1건 = 1 + 다른 접속 1');
});

timed('붙기 전 · 내 이름이 프레즌스에 보이기 전 · 떨어진 뒤에는 보내지 않고 자리만 기억한다', () => {
  const sent: unknown[] = [], usage = { day: '', sent: 0, received: 0, billed: 0, requests: 0 };
  const live = new OfficeLiveRoom({ me: 'me', usage, random: () => 0, event: () => {}, out: (payload) => sent.push(payload) });
  live.setPeople(PEOPLE);
  live.send(stand(1));
  live.enter(name(0));
  live.send(sit('sofa-1'));
  assert.deepEqual(live.hello(), { v: 1, u: 'me', x: 1, z: 2, d: 'U', c: 'sofa-1', m: 1 }, '마지막 자리로 올린다');
  live.send(go(2, [0, -1]));
  tick(5000);
  live.presence({ [name(1)]: [hello('ann')] });
  tick(5000);
  assert.equal(sent.length, 0, '받는 쪽이 아직 나를 모른다');
  live.presence({ [name(0)]: [{}], [name(1)]: [hello('ann')] });
  tick(OFFICE_LIVE.gather + 10);
  assert.deepEqual(sent, [{ ...go(2, [0, -1]), s: name(0) }], '올려 둔 자리와 달라졌으므로 한 번 알린다');
  live.leave();
  live.send(go(3, [-1, 0]));
  tick(5000);
  assert.equal(sent.length, 1);
  live.enter(name(9));
  assert.deepEqual(live.hello(), { v: 1, u: 'me', x: 3, z: 0, d: 'L', m: 1 }, '걷던 중이면 가던 쪽을 보고 선 모습으로 올린다');
});

timed('새로 온 사람에게: 올려 둔 자리에서 움직인 사람만 0~0.6초 흩어 한 번 알린다', () => {
  const still = open();
  still.presence({ [name(1)]: hello('ann') });
  tick(5000);
  assert.equal(still.sent.length, 0, '들어온 뒤로 그대로면 올려 둔 것으로 안다');
  const app = open();
  app.live.send(stand(7));
  tick(5000);
  assert.equal(app.sent.length, 0, '아직 아무도 없다');
  app.presence({ [name(1)]: hello('ann') });
  tick(200);
  app.presence({ [name(1)]: hello('ann'), [name(2)]: hello('bob') });
  tick(299);
  assert.equal(app.sent.length, 0);
  tick(1);
  assert.deepEqual(app.sent, [{ ...stand(7), s: name(0) }], '0.6초 × 무작위 0.5, 그리고 모으는 0.2초');
  tick(5000);
  assert.equal(app.sent.length, 1, '함께 온 둘에게 한 번');
  app.presence({ [name(2)]: hello('bob') });
  app.presence({ [name(2)]: hello('bob'), [name(3)]: hello('me') });
  app.presence({ [name(2)]: hello('bob'), [name(4)]: hello('stranger') });
  tick(5000);
  assert.equal(app.sent.length, 1, '나간 사람 · 내 다른 PC · 명단 밖의 사람 때문에는 보내지 않는다');
});

timed('나 말고 보는 사람이 없으면 하나도 보내지 않는다 — 누가 오면 그때의 나를 한 번 알리고, 그 뒤로는 바뀔 때마다 보낸다', () => {
  const app = open();
  for (let x = 1; x <= 50; x++) { app.live.send(go(x)); tick(300); }
  app.presence({ [name(1)]: hello('me'), [name(2)]: hello('stranger') });
  app.live.send(stand(51)); tick(5000);
  app.live.send(go(52)); tick(5000);
  assert.deepEqual([app.sent.length, app.usage.sent, app.usage.billed], [0, 0, 0], '내 다른 PC 와 명단 밖의 사람은 내 움직임을 보지 않는다');
  assert.equal(app.live.meter().pace, 'normal');
  // 걷는 중에 왔다: 그 걷기를 알린다. 올려 둔 자리(들어올 때의 자리)에 서 있는 것으로 남지 않는다
  app.presence({ [name(1)]: hello('me'), [name(3)]: hello('ann') });
  tick(1000);
  assert.deepEqual(app.sent, [{ ...go(52), s: name(0) }]);
  app.live.send(stand(53)); tick(1000);
  assert.deepEqual(app.sent.at(-1), { ...stand(53), s: name(0) });
  // 모으는 사이에 떠났으면 그것도 나가지 않고, 새로 온 사람은 그것까지 안다
  app.live.send(go(54));
  app.presence({});
  tick(5000);
  assert.equal(app.sent.length, 2);
  app.presence({ [name(4)]: hello('bob') });
  tick(1000);
  assert.deepEqual(app.sent.slice(2), [{ ...go(54), s: name(0) }]);
});

timed('모으기: 서 있다가 달라지면 0.2초 안의 것은 마지막 하나만 나간다 — 이어져도 미뤄지지 않고, 마지막 것은 반드시 나간다', () => {
  const app = open({ [name(1)]: hello('ann') }), out = () => app.sent.map(({ x, k }) => [x, k]);
  for (const x of [1, 2, 3, 4]) { app.live.send(go(x)); tick(20); }
  app.live.send(stand(5));
  tick(119);
  assert.deepEqual(out(), []);
  tick(1);
  assert.deepEqual(out(), [[5, 's']], '첫 바뀜에서 0.2초');
  tick(5000);
  assert.equal(app.sent.length, 1);
  // 방향을 50ms 마다 바꿔도 이어서 나가고, 멈춘 소식이 다른 소식보다 더 늦지 않는다
  for (let x = 10; x < 30; x++) { app.live.send(go(x)); tick(50); }
  app.live.send(stand(40));
  tick(OFFICE_LIVE.gather);
  assert.deepEqual(out().at(-1), [40, 's']);
  const gaps = app.times.slice(2).map((at, i) => at - app.times[i + 1]);
  assert.ok(gaps.length >= 5 && gaps.every((gap) => gap >= OFFICE_LIVE.gap[0] && gap <= OFFICE_LIVE.gather), `${gaps}`);
});

timed('걷는 중의 다음 소식은 앞의 소식이 늦은 만큼만 기다린다 — 남의 화면이 그리던 자리와 맞아, 모퉁이를 지나쳤다가 되돌아오지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') });
  const late = (change: number) => app.times.at(-1)! - START - change;
  app.live.send(go(0)); // 0초에 걷기 시작
  tick(1000);
  assert.equal(late(0), OFFICE_LIVE.gather, '서 있다가 걷기 시작한 것은 다 모은다');
  app.live.send(stand(4)); // 1초에 떼고 0.12초 뒤 다른 쪽으로: 하나로 나간다
  tick(120);
  app.live.send(go(4, [0, 1]));
  tick(880);
  assert.deepEqual([app.sent.length, app.sent.at(-1)!.k, late(1000)], [2, 'g', OFFICE_LIVE.gather], '모퉁이에 닿는 그때 꺾는다');
  app.live.send(stand(8)); // 2초에 섰다. 앞의 것은 0.08초 늦었다
  tick(80 + OFFICE_LIVE.drift - 1);
  assert.equal(app.sent.length, 2);
  tick(1);
  assert.deepEqual([app.sent.length, app.sent.at(-1)!.k, late(2000)], [3, 's', 80 + OFFICE_LIVE.drift], '0.2초를 다 기다리면 그만큼 지나쳐 보인다');
  tick(1000);
  app.live.send(go(9)); // 서 있었으니 다시 다 모은다
  tick(1000);
  assert.equal(late(3000 + 80 + OFFICE_LIVE.drift), OFFICE_LIVE.gather);
});

timed('예산 ①: 간격 = 걷는 사람 × 보는 사람 ÷ 200초 — 사람이 많을수록 뜸하고 2초를 넘지 않는다', () => {
  const gapOf = (viewers: number, walkers: number) => {
    const crowd = Array.from({ length: viewers - 1 }, (_, i) => `p${i}`);
    const app = open(Object.fromEntries(crowd.map((id, i) => [name(i + 1), hello(id)])), { people: ['me', ...crowd] });
    app.live.send(go(1));
    tick(OFFICE_LIVE.gather);
    for (let s = 1; s < walkers; s++) app.live.message({ ...go(1), s: name(s) });
    app.live.send(go(2));
    tick(10_000);
    const gap = app.times[1] - app.times[0];
    tick(60_000);
    // 3초 넘게 조용하면 걷는 사람이 아니다
    app.live.send(go(3));
    tick(OFFICE_LIVE.gather);
    app.live.send(go(4));
    tick(10_000);
    return [gap, app.times[3] - app.times[2]];
  };
  assert.deepEqual(gapOf(2, 1), [200, 200], '0.1초 간격은 모으는 0.2초 안에 든다');
  assert.deepEqual(gapOf(10, 5), [250, 200]);
  assert.deepEqual(gapOf(20, 20), [2000, 200]);
  assert.deepEqual(gapOf(30, 30), [2000, 200], '900 ÷ 200 = 4.5초지만 2초까지');
});

timed('예산 ②: 48,000 부터 0.5초 간격, 60,000 이면 세우는 것 하나만 더 나가고 그날은 조용하다 — 다음 날 다시 보낸다', () => {
  const app = open({ [name(1)]: hello('ann') }, { usage: { billed: 47_998 } });
  app.live.send(go(1));
  tick(OFFICE_LIVE.gather);
  assert.deepEqual(app.of('status').at(-1), { t: 'status', on: true, pace: 'slow' });
  app.live.send(go(2));
  tick(499);
  assert.equal(app.sent.length, 1);
  tick(1);
  assert.equal(app.sent.length, 2);
  app.usage.billed = 59_998;
  tick(1000);
  app.live.send(go(3));
  tick(OFFICE_LIVE.gather);
  assert.equal(app.usage.billed, 60_000);
  assert.deepEqual(app.of('status').at(-1), { t: 'status', on: true, pace: 'spent' });
  tick(1000);
  app.live.send(go(4));
  tick(1000);
  app.live.send(stand(5));
  tick(1000);
  assert.deepEqual(app.sent.slice(3).map(({ x, k }) => [x, k]), [[5, 's']], '걷는 채로 남지 않게 세우는 것은 나간다');
  for (const x of [6, 7, 8]) { app.live.send(go(x)); tick(1000); app.live.send(stand(x)); tick(1000); }
  app.presence({ [name(1)]: hello('ann'), [name(2)]: hello('bob') });
  tick(1000);
  assert.equal(app.sent.length, 4, '이미 서 있는 것으로 알려졌으니 더 나가지 않는다');
  assert.deepEqual([app.live.meter().pace, app.live.meter().billed], ['spent', 60_002]);
  app.live.message({ ...go(1), s: name(1) });
  assert.equal(app.of('move').length, 1, '보는 것은 그대로다');
  tick(12 * 3_600_000);
  app.live.send(go(9));
  tick(OFFICE_LIVE.gather);
  assert.equal(app.sent.length, 5, '한국의 자정이 지나면 0부터');
  assert.deepEqual(app.of('status').at(-1), { t: 'status', on: true, pace: 'normal' });
  assert.deepEqual([app.usage.day, app.usage.sent, app.usage.billed], ['2026-12-15', 1, 3]);
});

timed('동작 설정은 전송 한도에 막혀도 최신 값 하나를 복구하고 퇴장 시 폐기한다', () => {
  const app = open({ [name(1)]: hello('ann') });
  const gaze = { v: 1, k: 'm', g: 12 };
  for (let i = 0; i < OFFICE_LIVE.burst; i++) app.live.deed(gaze);
  app.live.deed({ ...gaze, p: 'AAAA' });
  app.live.deed({ ...gaze, p: 'BBBB' });
  app.live.deed({ ...gaze, g: 3 });
  assert.equal(app.sent.length, OFFICE_LIVE.burst);
  tick(1050);
  assert.equal(app.sent.length, OFFICE_LIVE.burst + 1);
  assert.deepEqual(app.sent.at(-1), { ...gaze, p: 'BBBB', g: 3, s: name(0) });
  for (let i = 0; i < OFFICE_LIVE.burst; i++) app.live.deed(gaze);
  app.live.deed({ ...gaze, p: '' });
  tick(1050);
  assert.deepEqual(app.sent.at(-1), { ...gaze, p: '', s: name(0) });
  for (let i = 0; i < OFFICE_LIVE.burst; i++) app.live.deed(gaze);
  app.live.deed({ ...gaze, p: 'CCCC' });
  const count = app.sent.length;
  app.live.leave();
  tick(2000);
  assert.equal(app.sent.length, count);
});

timed('예산 ④: 매 프레임 1분을 불러도 나간 것은 240 을 넘지 않는다 — 초당 8, 몰아서 12, 종류를 가리지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') });
  for (let frame = 0; frame < 2 * 60 * 60; frame++) {
    app.live.send([go(frame % 900), stand(frame % 900), sit(`seat-${frame}`)][Math.floor(frame / 10) % 3]);
    tick(frame % 3 === 0 ? 17 : 16.5);
  }
  const most = (ms: number) => Math.max(...app.times.map((from) => app.times.filter((at) => at >= from && at < from + ms).length));
  assert.equal(most(60_000), 240, '어느 1분을 잘라 보아도');
  for (const ms of [1000, 5000, 20_000]) assert.ok(most(ms) <= 12 + 8 * ms / 1000, `${ms / 1000}초에 ${most(ms)}건`);
  // 1분의 문이 열릴 때까지 막혀 있어도 마지막 것은 남아 있다가 하나만 나간다
  app.live.send(stand(950));
  tick(120_000);
  assert.equal(app.sent.at(-1)?.x, 950);
  const kinds = new Set(app.sent.map(({ k }) => k));
  assert.deepEqual([...kinds].sort(), ['c', 'g', 's']);
});

timed('예산 ④: 막히면 다음 초에 그때의 마지막 것 하나만 나간다 · 채널을 다시 붙여도 처음부터 세지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') });
  for (let i = 0; i < 240; i++) { app.live.send(go(i)); tick(200); } // 48초
  assert.equal(app.sent.length, 240);
  app.live.leave();
  app.live.enter(name(0));
  app.hello = app.live.hello();
  app.presence({ [name(1)]: hello('ann') });
  tick(3000);
  app.live.send(go(500));
  app.live.send(stand(501));
  tick(8_999);
  assert.equal(app.sent.length, 240, '붙을 때마다 0이 되면 여기서 나간다');
  tick(1500);
  assert.deepEqual(app.sent.slice(240).map(({ x }) => x), [501]);
});

timed('떨어지면 모두 사라지고, 기다리던 것도 나가지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') });
  app.live.send(go(1));
  tick(OFFICE_LIVE.gather);
  app.live.send(go(2));
  app.live.leave();
  assert.deepEqual(app.events.slice(-2), [{ t: 'here', people: [] }, { t: 'status', on: false, pace: 'normal' }]);
  tick(10_000);
  assert.equal(app.sent.length, 1);
  assert.deepEqual([app.live.meter().on, app.live.meter().here], [false, []]);
  app.events.length = 0;
  app.live.leave();
  assert.deepEqual(app.events, []);
  app.live.tell();
  assert.deepEqual(app.events, [{ t: 'status', on: false, pace: 'normal' }, { t: 'here', people: [] }], '화면이 새로 보면 처음부터 알린다');
});

// ─── 한 번짜리 일(방구 · 창문 · 장난) ───

timed('장난 받기(j): 켜면 프레즌스에 싣고, 남의 것이 달라져도 다시 알린다 — 접속과 자리는 그대로다', () => {
  const app = open({ [name(1)]: hello('ann'), [name(2)]: hello('bob', { j: 1 }) });
  const ages = () => app.of('here').at(-1).people.map((one: { u: string; j?: 1 }) => [one.u, one.j]);
  assert.deepEqual(ages(), [['ann', undefined], ['bob', 1]]);
  assert.equal('j' in app.of('here')[0].people[0], false);
  app.live.message({ ...go(9), s: name(1) });
  app.presence({ [name(1)]: hello('ann', { j: 1 }), [name(2)]: hello('bob', { j: 1 }) });
  assert.deepEqual([app.of('here').length, ages()], [2, [['ann', 1], ['bob', 1]]]);
  assert.deepEqual(app.of('here')[1].people[0].at, go(9), '걷던 자리를 잃지 않는다');
  app.presence({ [name(1)]: hello('ann', { j: 1 }), [name(2)]: hello('bob') });
  assert.deepEqual([app.of('here').length, ages()], [3, [['ann', 1], ['bob', undefined]]]);
  app.presence({ [name(1)]: hello('ann', { j: 1 }), [name(2)]: hello('bob') });
  assert.equal(app.of('here').length, 3);
  assert.deepEqual([app.live.setPlays(false), app.live.setPlays(true), app.live.setPlays(true)], [false, true, false], '달라졌을 때만 다시 올리라고 한다');
  assert.equal(app.live.hello().j, 1);
  app.live.setPlays(false);
  assert.equal('j' in app.live.hello(), false);
});

timed('한 번짜리 일은 합치지 않고 차례대로 나간다: 걷기의 간격을 기다리지 않고, 접속 이름을 실어, 함께 센다', () => {
  const app = open({ [name(1)]: hello('ann') });
  app.live.send(go(1));
  tick(OFFICE_LIVE.gather);
  app.live.send(go(2)); // 간격(0.1초)과 모으기를 기다리는 중이다
  for (const deed of [fart(1.234), vent('window-1'), vent('window-1', 0), { ...fart(2), h: '빨강' }, { v: 1, k: 'z' }, null]) app.live.deed(deed);
  assert.deepEqual(app.sent, [go(1), go(2), { ...fart(1.23) }, vent('window-1'), vent('window-1', 0)].map((one) => ({ ...one, s: name(0) })), '모으던 걷기가 먼저, 그다음 차례대로');
  app.live.send(stand(3));
  tick(1000);
  assert.deepEqual(app.sent.slice(5), [{ ...stand(3), s: name(0) }], '걷기는 걷기대로 나간다 — 먼저 나간 것이 또 나가지 않는다');
  assert.deepEqual([app.usage.sent, app.usage.billed], [6, 12]);
});

timed('한 번짜리 일보다 먼저 달라진 자리는 그 일보다 먼저, 나중에 달라진 것은 뒤에 나간다 — 들기 · 던지기 · 빠져나오기의 자리가 맞게', () => {
  const app = open({ [name(1)]: hello('ann') }), out = () => app.sent.map(({ x, k }) => (k as string === 'l' || k as string === 'a' ? k : [x, k]));
  const ask = { v: 1, k: 'a', a: 'lift', to: 'ann' }, off = { v: 1, k: 'l', to: 'ann' };
  // 걸어와 서자마자 들자고 했다: 선 자리를 먼저 알아야 닿는 거리로 본다
  app.live.send(go(1)); tick(30);
  app.live.send(stand(2)); tick(10);
  app.live.deed(ask);
  assert.deepEqual(out(), [[2, 's'], 'a']);
  // 들렸다가 빠져나와 걷는다: 놓았다가 먼저다
  tick(1000);
  app.live.deed(off);
  app.live.send(go(3));
  tick(1000);
  assert.deepEqual(out().slice(2), ['l', [3, 'g']]);
  // 상한에 막혀 둘 다 기다려도 차례는 그대로다
  const full = open({ [name(1)]: hello('ann') });
  for (let x = 0; x < 12; x++) full.live.deed(fart(x));
  full.live.send(stand(20));
  full.live.deed(off);
  full.live.send(go(21));
  tick(1500);
  assert.deepEqual(full.sent.slice(12).map(({ k }) => k), ['l', 'g'], '막힌 사이에 겹친 걷기는 마지막 하나, 놓은 뒤다');
  for (let x = 0; x < 12; x++) full.live.deed(fart(x));
  const from = full.sent.length;
  full.live.send(stand(30));
  full.live.deed(off);
  tick(1500);
  assert.deepEqual(full.sent.slice(from).map(({ k }) => k).filter((k) => k as string !== 'f'), ['s', 'l']);
});

timed('나 말고 보는 사람이 없으면 한 번짜리 일도 보내지 않는다 — 창문만은 내 다른 PC 에 보내고, 새로 온 사람에게는 열린 목록이 간다', () => {
  const all = [fart(1), { v: 1, k: 'a', a: 'hi', to: 'ann' }, { v: 1, k: 'l', to: 'ann' }, vent('window-1'), { v: 1, k: 'n', w: ['window-1'] }], kinds = () => app.sent.map(({ k }) => k as string);
  const app = open();
  for (const deed of all) app.live.deed(deed);
  app.presence({ [name(2)]: hello('stranger') });
  for (const deed of all) app.live.deed(deed);
  tick(5000);
  assert.deepEqual([kinds(), app.usage.billed], [[], 0], '아무도 없다');
  app.presence({ [name(1)]: hello('me') });
  for (const deed of all) app.live.deed(deed);
  tick(5000);
  assert.deepEqual([kinds(), app.usage.billed], [['w', 'n'], 4], '이 PC 에만 열린 채로 남으면 새로 온 사람에게 옛 목록을 알린다');
  // 새로 온 사람이 있다고 듣는 그 자리에서 알려도 나간다(무대의 greetNew)
  const late = open();
  late.events.push = (event: OfficeLiveEvent) => { if (event.t === 'here' && event.people.length) late.live.deed({ v: 1, k: 'n', w: ['door-1'] }); return 0; };
  late.presence({ [name(3)]: hello('ann', { j: 1 }) });
  assert.deepEqual(late.sent, [{ v: 1, k: 'n', w: ['door-1'], s: name(0) }]);
  // 줄에서 기다리는 사이에 모두 떠났으면 버린다
  for (let x = 0; x < 18; x++) late.live.deed(fart(x));
  const before = late.sent.length;
  late.presence({});
  tick(5000);
  assert.equal(late.sent.length, before);
});

timed('한 번짜리 일의 상한: 막히면 짧게 다시 해 보고, 줄은 여섯까지, 2초가 지난 것은 버린다 · 하루 몫을 다 쓰면 보내지 않는다', () => {
  const app = open({ [name(1)]: hello('ann') }), xs = () => app.sent.map(({ x }) => x);
  for (let x = 0; x < 30; x++) app.live.deed(fart(x));
  assert.deepEqual(xs(), [...Array(12).keys()], '몰아서 12건');
  tick(1000);
  assert.deepEqual(xs(), [...Array(18).keys()], '줄에 선 여섯만 차례대로 — 그 뒤의 것은 버렸다');
  for (const [i, at] of app.times.entries()) assert.ok(app.times.filter((other) => other >= at && other < at + 1000).length <= 20, `${i}`);
  // 1분의 문(240건)이 닫혀 있으면 2초 뒤에 버린다
  const full = open({ [name(1)]: hello('ann') });
  for (let x = 0; x < 240; x++) { full.live.deed(fart(x)); tick(150); }
  assert.equal(full.sent.length, 240);
  full.live.deed(fart(900));
  tick(60_000);
  assert.equal(full.sent.length, 240, '한참 뒤에 뀐 것처럼 나가지 않는다');
  full.live.deed(fart(901));
  assert.equal(full.sent.length, 241);
  const spent = open({ [name(1)]: hello('ann') }, { usage: { billed: OFFICE_LIVE.budget } });
  spent.live.deed(fart(1));
  tick(5000);
  assert.equal(spent.sent.length, 0);
  for (const deed of [fart(2), { v: 1, k: 'l', to: 'ann' }, fart(3)]) spent.live.deed(deed);
  assert.deepEqual(spent.sent.map(({ k }) => k), ['l'], '놓았다는 것만은 나간다 — 내려놓은 사람이 남의 화면에 들린 채로 남지 않게');
});

timed("하루 몫을 다 쓴 뒤의 던지기: '놓았다'로 바꿔 내보내고, 내 화면에는 그 사람이 빠져나왔다고 알린다", () => {
  const thrown: OfficeLiveDeed = { v: 1, k: 't', to: 'ann', x: 1, z: 2, i: [1, 0], near: [['bob', 3, 2, 0]] }, all = { [name(1)]: hello('ann'), [name(2)]: hello('bob') };
  const spent = open(all, { usage: { billed: OFFICE_LIVE.budget } });
  for (const deed of [fart(1), thrown, fart(2)]) spent.live.deed(deed);
  tick(5000);
  assert.deepEqual(spent.sent, [{ v: 1, k: 'l', to: 'ann', s: name(0) }], '버리면 던져진 사람이 남의 화면에 계속 들려 있다');
  assert.deepEqual(spent.of('deed'), [{ t: 'deed', u: 'ann', deed: { v: 1, k: 'l', to: 'me' } }], '그대로 두면 내 화면에서만 날아가 엉뚱한 자리에 남는다');
  const enough = open(all);
  enough.live.deed(thrown);
  assert.deepEqual([enough.sent, enough.of('deed')], [[{ ...thrown, s: name(0) }], []]);
});

timed('한 번짜리 일: 내 이름이 보이기 전과 떨어진 뒤에는 보내지 않고, 떠나면 줄을 비운다', () => {
  const sent: unknown[] = [], usage = { day: '', sent: 0, received: 0, billed: 0, requests: 0 };
  const live = new OfficeLiveRoom({ me: 'me', usage, event: () => {}, out: (payload) => sent.push(payload) });
  live.setPeople(PEOPLE);
  live.deed(fart(1));
  live.enter(name(0));
  live.deed(fart(2));
  live.presence({ [name(0)]: [live.hello()], [name(1)]: [hello('ann')] });
  tick(1000);
  assert.deepEqual(sent, [], '보낼 수 없던 때의 일은 나중에 나가지 않는다');
  for (let x = 0; x < 18; x++) live.deed(fart(x));
  assert.equal(sent.length, 12);
  live.leave();
  live.enter(name(9));
  live.presence({ [name(9)]: [live.hello()], [name(1)]: [hello('ann')] });
  tick(5000);
  assert.equal(sent.length, 12);
});

timed('받은 한 번짜리 일: 아는 접속의 바른 것만, 보낸 사람의 계정 id 로 준다 · 받는 몫은 움직임과 한 문이다', () => {
  const app = open({ [name(1)]: hello('ann'), [name(2)]: hello('me') });
  app.live.message({ ...fart(2), s: name(1), u: 'bob', junk: 'x' });
  assert.deepEqual(app.of('deed'), [{ t: 'deed', u: 'ann', deed: fart(2) }]);
  for (const [what, raw] of [
    ['모르는 접속', { ...fart(3), s: name(3) }], ['이름 없음', fart(3)], ['내 다른 PC', { ...fart(3), s: name(2) }], ['어긋난 색', { ...fart(3), h: 'red', s: name(1) }],
    ['모르는 종류', { v: 1, k: 'z', s: name(1) }], ['1,500바이트 초과', { ...fart(3), s: name(1), junk: '가'.repeat(500) }],
  ] as [string, unknown][]) {
    app.live.message(raw);
    assert.equal(app.of('deed').length, 1, what);
  }
  // 내 다른 PC 의 창문만은 듣는다: 이 PC 에만 닫힌 채로 남으면 새로 온 사람에게 옛 목록을 알린다
  for (const deed of [vent('window-1'), { v: 1, k: 'n', w: ['window-1'] }]) {
    app.live.message({ ...deed, s: name(2) });
    assert.deepEqual(app.of('deed').pop(), { t: 'deed', u: 'me', deed });
  }
  tick(1000);
  const before = app.of('deed').length;
  for (let x = 0; x < 30; x++) app.live.message({ ...(x % 2 ? go(x) : fart(x)), s: name(1) });
  assert.equal(app.of('deed').length - before + app.of('move').length, 12);
});

timed('사무실 불(i)은 창문처럼 내 다른 PC 에도 가고 내 다른 PC 의 것도 듣는다 — 손전등(h)은 남이 볼 때만 (v1.172.0)', () => {
  const app = open(), kinds = () => app.sent.map(({ k }) => k as string);
  app.presence({ [name(1)]: hello('me') });
  for (const deed of [{ v: 1, k: 'i', o: 0 }, { v: 1, k: 'h', o: 1, a: 3 }] as OfficeLiveDeed[]) app.live.deed(deed);
  tick(5000);
  assert.deepEqual(kinds(), ['i'], '나만 있으면 불만 나간다');
  app.live.message({ v: 1, k: 'i', o: 1, s: name(1) });
  assert.deepEqual(app.of('deed').pop(), { t: 'deed', u: 'me', deed: { v: 1, k: 'i', o: 1 } });
  const heard = app.of('deed').length;
  app.live.message({ v: 1, k: 'h', o: 1, a: 3, s: name(1) });
  assert.equal(app.of('deed').length, heard, '내 다른 PC 의 손전등은 듣지 않는다');
  app.presence({ [name(1)]: hello('me'), [name(3)]: hello('ann') });
  app.live.deed({ v: 1, k: 'h', o: 1, a: 5 });
  tick(5000);
  assert.deepEqual(kinds().slice(-1), ['h'], '남이 있으면 손전등도 나간다');
  app.live.message({ v: 1, k: 'h', o: 0, a: 5, s: name(3) });
  assert.deepEqual(app.of('deed').pop(), { t: 'deed', u: 'ann', deed: { v: 1, k: 'h', o: 0, a: 5 } });
});

test('상한은 설계의 숫자 그대로다', () => {
  assert.deepEqual(
    [OFFICE_LIVE.budget, OFFICE_LIVE.slow, OFFICE_LIVE.second, OFFICE_LIVE.burst, OFFICE_LIVE.minute, OFFICE_LIVE.perUser, OFFICE_LIVE.links, OFFICE_LIVE.heard, OFFICE_LIVE.heardAll, OFFICE_LIVE.gather, OFFICE_LIVE.drift],
    [60_000, 48_000, 8, 12, 240, 2, 40, 12, 100, 200, 40],
  );
  // 게임 소식의 따로 센 몫(v1.170.0 — 한솔 결정 9). 걷기 몫과 같은 크기, 5분의 4부터 뜸하게.
  assert.deepEqual([OFFICE_LIVE.gameBudget, OFFICE_LIVE.gameSlow], [60_000, 48_000]);
});

timed('하루 몫을 다 쓴 뒤의 물건: 집었다고 벌써 알린 것의 끝(놓기 · 던지기 · 제자리) 하나만 나가고, 새로 집는 것은 나가지 않는다', () => {
  const of = ['ann', 'mug', 1, 2] as const, up = { v: 1, k: 'o', of, a: 'up', t: 0 } as unknown as OfficeLiveDeed;
  const ends = [{ v: 1, k: 'o', of, a: 'put', x: 1, z: 2 }, { v: 1, k: 'o', of, a: 'toss', x: 1, z: 2, i: [1, 0], near: [], e: [4, 2] }, { v: 1, k: 'o', of, a: 'home' }] as unknown as OfficeLiveDeed[];
  for (const end of ends) {
    const app = open({ [name(1)]: hello('ann') });
    app.live.deed(up);
    app.usage.billed = OFFICE_LIVE.budget;
    app.live.deed(end); app.live.deed(end); app.live.deed(up); app.live.deed(end);
    tick(5000);
    assert.deepEqual(app.sent.map((one) => (one as unknown as { a: string }).a), ['up', (end as unknown as { a: string }).a], '남의 화면에 든 채로 남지 않는다');
  }
  const spent = open({ [name(1)]: hello('ann') }, { usage: { billed: OFFICE_LIVE.budget } });
  for (const one of [up, ...ends]) spent.live.deed(one);
  tick(5000);
  assert.deepEqual(spent.sent, [], '알린 적 없는 것의 끝은 남들에게 없는 일이다(바닥의 자리는 서버 목록이 전한다)');
});

// ─── 게임방 소식(k:'b') — live-01 · live-02 ───

/** 얼음땡 걸음(8) 하나. n 은 구별용 요청 번호 자리. */
const ice = (n: number): OfficeClubFrame => ({ v: 1, k: 'b', q: [8, 7, n, 1, 2, 3, 0, 0, 0, 0] });
const club = (q: number[], title?: string): OfficeClubFrame => ({ v: 1, k: 'b', q, ...(title ? { title } : {}) });
const clubSent = (app: ReturnType<typeof open>) => (app.sent as unknown as OfficeClubFrame[]).map(({ q }) => q);

timed('얼음땡 소식: 평소에는 오는 대로 보내고, 게임 몫이 얼마 안 남으면 0.5초에 마지막 것 하나만 보낸다', () => {
  const app = open({ [name(1)]: hello('ann') });
  for (let n = 1; n <= 8; n++) { app.live.deed(ice(n)); tick(365); }
  assert.deepEqual(clubSent(app).map((q) => q[2]), [1, 2, 3, 4, 5, 6, 7, 8], '평소 간격(FREEZE_BEAT)은 늘리지 않는다 — 방장이 늦은 자리로 잡기를 판정하게 된다');
  const slow = open({ [name(1)]: hello('ann') }, { usage: { game: OFFICE_LIVE.gameSlow } });
  for (let n = 1; n <= 8; n++) { slow.live.deed(ice(n)); tick(365); }
  tick(1000);
  const sent = clubSent(slow).map((q) => q[2]);
  assert.ok(sent.length < 8, `드문드문 — ${sent}`);
  assert.equal(sent.at(-1), 8, '마지막 소식은 늦게라도 나간다(그때의 자리와 요청을 통째로 싣는다)');
  for (let i = 1; i < slow.times.length; i++) assert.ok(slow.times[i] - slow.times[i - 1] >= OFFICE_LIVE.slowGap, `${i}`);
  // 방장의 판 소식(9)도 같은 줄을 탄다. 게임방의 다른 소식(광고 · 수)은 늦추지 않는다.
  const host = open({ [name(1)]: hello('ann') }, { usage: { game: OFFICE_LIVE.gameSlow } });
  const state = club([9, 7, ...Array(28).fill(0)]);
  host.live.deed(state); host.live.deed(state);
  host.live.deed(club([6, 7, 99, 1, 1, 3]));
  assert.deepEqual(clubSent(host).map((q) => q[0]), [9, 6]);
  tick(1000);
  assert.deepEqual(clubSent(host).map((q) => q[0]), [9, 6, 9]);
});

timed('얼음땡을 하는 동안에는 걸음을 짧게만 모은다(v1.175.0) — 끝나고 잠시 뒤면 예전 간격으로 돌아온다', () => {
  const app = open({ [name(1)]: hello('ann') });
  const walks = () => (app.sent as Array<{ k: string }>).filter((one) => one.k === 'g').length;
  app.live.send(go(1)); tick(OFFICE_LIVE.iceGather); assert.equal(walks(), 0, '평소에는 더 모은다');
  tick(OFFICE_LIVE.gather); assert.equal(walks(), 1);
  tick(3000);
  app.live.deed(ice(1)); app.live.send(go(3)); tick(OFFICE_LIVE.iceGather); assert.equal(walks(), 2);
  tick(OFFICE_LIVE.iceMatch + 3000);
  app.live.send(go(9)); tick(OFFICE_LIVE.iceGather); assert.equal(walks(), 2);
  tick(OFFICE_LIVE.gather); assert.equal(walks(), 3);
});

timed('게임방 소식: 게임 몫을 다 쓰면 방 닫기와 나가기만 나간다 — 남의 화면에 끝난 방이나 떠난 사람이 남지 않게', () => {
  const spent = open({ [name(1)]: hello('ann') }, { usage: { game: OFFICE_LIVE.gameBudget } });
  const ad = club([1, 7, 1, 0, 2, 1, 0, 0, 0, 1, 0, 0, 0, 12345], '점심 대국');
  for (const frame of [ice(1), club([9, 7, ...Array(28).fill(0)]), ad, club([3, 7, 99]), club([6, 7, 99, 1, 1, 3]), club([2, 7]), club([5, 8, 98]), club([0])]) spent.live.deed(frame);
  tick(5000);
  assert.deepEqual(clubSent(spent), [[2, 7], [5, 8, 98]]);
  // 나 말고 보는 사람이 없으면 닫기도 보내지 않는다(받을 사람이 없다).
  const alone = open({}, { usage: { game: OFFICE_LIVE.gameBudget } });
  alone.live.deed(club([2, 7]));
  assert.deepEqual(alone.sent, []);
});

timed('게임 몫과 걷기 몫은 따로 센다(v1.170.0 — 결정 9): 게임을 많이 해도 걷는 모습은 남에게 보이고, 걷기를 다 써도 게임은 이어진다', () => {
  // 게임 소식은 game 에, 움직임은 billed 에 적는다. 보낸 수(sent)는 함께 센다.
  const app = open({ [name(1)]: hello('ann') });
  app.live.deed(club([0]));
  app.live.send(go(1));
  tick(OFFICE_LIVE.gather);
  assert.deepEqual([app.usage.sent, app.usage.billed, app.usage.game], [2, 2, 2]);
  assert.deepEqual([app.live.meter().game, app.live.meter().gameBudget, app.live.meter().gamePace], [2, 60_000, 'normal']);
  // 게임 몫을 다 썼다: 게임 소식은 막히지만(닫기 · 나가기 말고) 걷기는 평소대로 나가고, 상태에는 게임 몫만 다 썼다고 실린다.
  const played = open({ [name(1)]: hello('ann') }, { usage: { game: OFFICE_LIVE.gameBudget } });
  assert.deepEqual(played.of('status').at(-1), { t: 'status', on: true, pace: 'normal', game: 'spent' });
  played.live.deed(ice(1)); played.live.deed(club([0]));
  for (let x = 1; x <= 5; x++) { played.live.send(go(x)); tick(1000); }
  assert.deepEqual(played.sent.map((one) => (one as { k: string }).k), ['g', 'g', 'g', 'g', 'g'], '걷는 모습은 계속 보인다');
  assert.equal(played.live.meter().pace, 'normal');
  // 걷기 몫을 다 썼다: 걷기는 막히지만 게임 소식은 평소대로 나간다.
  const walked = open({ [name(1)]: hello('ann') }, { usage: { billed: OFFICE_LIVE.budget } });
  assert.deepEqual(walked.of('status').at(-1), { t: 'status', on: true, pace: 'spent' }, '게임 몫이 넉넉하면 game 칸은 싣지 않는다');
  walked.live.send(go(1)); tick(1000);
  for (let n = 1; n <= 3; n++) { walked.live.deed(ice(n)); tick(365); }
  assert.deepEqual(clubSent(walked).map((q) => q[2]), [1, 2, 3]);
  assert.equal(walked.usage.billed, OFFICE_LIVE.budget, '게임 소식은 걷기 몫에 적지 않는다');
  // 게임 몫이 얼마 안 남으면 상태가 알린다.
  const late = open({ [name(1)]: hello('ann') }, { usage: { game: OFFICE_LIVE.gameSlow - 1 } });
  late.live.deed(club([0]));
  assert.deepEqual(late.of('status').at(-1), { t: 'status', on: true, pace: 'normal', game: 'slow' });
});
