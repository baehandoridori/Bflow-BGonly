/**
 * 사무실 '같이 있기'의 미리보기 가짜(src/mocks/officeTogetherPreview.ts).
 * - 가짜 서버: 진짜 서버 글과 **같은 표**(tests/fixtures/office/together-cases.ts)를 하나도 빠짐없이 통과하는지, 두 창이 같은 순간에 저장하면 하나만 이기는지,
 *   저장 공간이 가득 차면 조용히 잃지 않고 알리는지.
 * - 가짜 메인(다리): 방 이름이 화면으로 가지 않는지, 출입을 기억하는지, 실패를 어떻게 읽는지, 이 PC 의 파일 몫과 시험 손잡이.
 * - 가짜 실시간 채널: 두 창이 서로의 드나듦과 움직임을 보는지(예산과 검사는 진짜와 같은 클래스라 tests/officeLive.test.ts 가 본다).
 * 창은 저장소 · 잠금 · 채널을 나눠 쓰는 두 인스턴스로 흉내 낸다.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { mock } from 'node:test';
import { build } from 'esbuild';
import {
  OFFICE_LIVE_PREVIEW_CHANNEL, OFFICE_SAVED_AT_PREVIEW_KEY, OFFICE_SYNC_PREVIEW_KEY, OFFICE_TOGETHER_PREVIEW_CHANNEL, OFFICE_TOGETHER_PREVIEW_KEY, OFFICE_TOGETHER_PREVIEW_LOCK,
  createOfficeTogetherBridge, createOfficeTogetherPreview, stampPreviewOfficeSavedAt,
} from '../src/mocks/officeTogetherPreview.ts';
import type { OfficeTogetherPreview, OfficeTogetherSignal } from '../src/mocks/officeTogetherPreview.ts';
import { OFFICE_ART_PREVIEW_KEY, OFFICE_PREVIEW_KEY, writePreviewOfficeArt, writePreviewOfficeLayout } from '../src/mocks/officePreviewStore.ts';
import type { OfficeLiveEvent, OfficeLiveMove } from '../src/shared/officeLive.ts';
import { officeGaze, packOfficeMotion, unpackOfficeMotion } from '../src/features/office/domain/officeMotion.ts';
import { decodeOfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { emptyOfficeSyncFile } from '../src/shared/officeTogether.ts';
import type { OfficeAccess, OfficeAnswer, OfficeSceneSave } from '../src/shared/officeTogether.ts';
import { deskFineCases, deskFunCases, guestArtCases, noPrankCases, stickyPlaceCases, titleCases, togetherArt, togetherAvatar, togetherCases, togetherLayout } from './fixtures/office/together-cases.ts';
import type { TogetherPeople, TogetherWho } from './fixtures/office/together-cases.ts';

const people: TogetherPeople = { owner: { id: '1', name: '배한솔' }, alice: { id: '2', name: '장삐쭈' }, bob: { id: '3', name: '허혜원' }, admin: { id: '4', name: '다른 관리자' } };

/** 같은 브라우저의 창들이 나눠 쓰는 것: 저장소(한도를 좁힐 수 있다) · 잠금 · 채널 · 시계 · 사용자. */
function browser() {
  type End = { hear?: (event: { data: unknown }) => void };
  const values = new Map<string, string>(), posted: unknown[] = [], channels = new Set<End>(), rooms = new Map<string, Set<End>>(), locked: string[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  const world = {
    values, posted, locked, room: Infinity, broken: false, clock: Date.UTC(2026, 11, 14, 3), users: Object.values(people),
    storage: {
      get length() { return values.size; },
      key: (index: number) => [...values.keys()][index] ?? null,
      getItem: (key: string) => { if (world.broken) throw new Error('SecurityError'); return values.get(key) ?? null; },
      setItem: (key: string, value: string) => {
        const used = [...values].reduce((sum, [name, text]) => sum + (name === key ? 0 : name.length + text.length), 0);
        if (used + key.length + value.length > world.room) throw new DOMException('', 'QuotaExceededError');
        values.set(key, value);
      },
      removeItem: (key: string) => { values.delete(key); },
    },
    locks: { request<T>(name: string, run: () => Promise<T>): Promise<T> { locked.push(name); const turn = tail.then(run); tail = turn.catch(() => undefined); return turn; } },
    openChannel: () => {
      const self: { hear?: (event: { data: unknown }) => void } = {};
      channels.add(self);
      return {
        postMessage(message: unknown) { posted.push(message); for (const other of channels) if (other !== self) other.hear?.({ data: structuredClone(message) }); },
        addEventListener(_type: 'message', hear: (event: { data: unknown }) => void) { self.hear = hear; },
      };
    },
    /** 방 이름 → 지금 열려 있는 실시간 채널들. */
    rooms,
    openLive: (name: string) => {
      const self: End = {}, ends = rooms.get(name) ?? rooms.set(name, new Set()).get(name)!;
      ends.add(self);
      return {
        postMessage(message: unknown) { if (ends.has(self)) for (const other of [...ends]) if (other !== self) other.hear?.({ data: structuredClone(message) }); },
        addEventListener(_type: 'message', hear: (event: { data: unknown }) => void) { self.hear = hear; },
        close() { ends.delete(self); },
      };
    },
    server: () => createOfficeTogetherPreview({ users: () => world.users, storage: () => world.storage, locks: world.locks, openChannel: world.openChannel, now: () => world.clock }),
    /** 창 하나: 로그인한 계정과 다리. 로그인을 바꾸면 앞의 세션은 끝난다. */
    window(id: string | null, online: string[] = []) {
      let me = id, epoch = 0;
      const changes: OfficeAccess[] = [], live: OfficeLiveEvent[] = [];
      const { api, handle } = createOfficeTogetherBridge({
        server: world.server(), storage: () => world.storage, now: () => world.clock, openLive: world.openLive, online: () => online,
        session: (as) => {
          if (me === null) throw new Error('로그인이 필요합니다.');
          if (as !== undefined && as !== me) throw new Error('다른 계정');
          const mine = epoch;
          return { actor: { id: me }, assertCurrent() { if (mine !== epoch) throw new Error('세션이 바뀌었다'); } };
        },
      });
      api.onOfficeLive((event) => live.push(event));
      return { api, handle, changes, live, listen: () => api.onOfficeAccessChanged((access) => changes.push(access)), login(next: string | null) { me = next; epoch++; } };
    },
  };
  return world;
}
const value = <T>(answer: OfficeAnswer<T>): T => { assert.equal(answer.ok, true, JSON.stringify(answer)); return (answer as { value: T }).value; };
const why = (answer: OfficeAnswer<unknown>) => (answer.ok ? 'ok' : answer.why);
const save = (over: Partial<OfficeSceneSave> = {}): OfficeSceneSave => ({ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [], ...over });
/** 빈 그림 파일(officeArt.ts 의 OfficeSavedArt). */
const art = { version: 1 as const, avatar: null, arts: [], colors: [] };
const settle = async () => { for (let turn = 0; turn < 30; turn++) await Promise.resolve(); };

// ─── 가짜 서버 ───

test('진짜 서버와 같은 표를 하나도 빠짐없이 통과한다 — 답 · 거절의 글 · 신호, 그리고 다른 창이 듣는 것까지', async (t) => {
  const world = browser(), server = world.server(), other = world.server();
  const heard: OfficeTogetherSignal[] = [], there: OfficeTogetherSignal[] = [];
  server.subscribe((what) => heard.push(what));
  other.subscribe((what) => there.push(what));
  const names = { access: 'access', viewer_set: 'viewerSet', live_set: 'liveSet', sync: 'sync', scene_save: 'sceneSave', me_save: 'meSave', title_set: 'titleSet', doodle_save: 'doodleSave', sticky_add: 'stickyAdd', sticky_remove: 'stickyRemove', loose_set: 'looseSet', chat_send: 'chatSend', chat_read: 'chatRead', sticky_add_at: 'stickyAddAt', sticky_move: 'stickyMove', deco_save: 'decoSave', noprank_set: 'noprankSet' } as const;
  const idOf = (who: TogetherWho) => (who === 'stranger' ? null : people[who].id);
  const reasons = { 42501: 'denied', 22023: 'refused', PT409: 'conflict' } as const;
  let calls = 0;
  // 칭호의 장과 또렷한 소품의 장, 책상에서 놀기의 첫 장(낙서), 쪽지의 자리의 장, 손님 그림의 첫 장은 앞 장들이 남긴 서버를 비우고 처음부터 돈다.
  const current = { permanentStickies: true };
  const chapters = [...togetherCases(people), ...titleCases(people), ...deskFineCases(people), ...deskFunCases(people, current), ...stickyPlaceCases(people, current), ...guestArtCases(people), ...noPrankCases(people)];
  for (const chapter of chapters) {
    if (/^(칭호|또렷한|낙서|쪽지의 자리|손님 그림|장난 받지 않기)/.test(chapter.title)) { await server.reset(); heard.length = there.length = 0; world.locked.pop(); }
    await t.test(chapter.title, async () => {
      for (const step of chapter.steps) {
        try {
          if ('wait' in step) { world.clock += step.wait; continue; }
          calls++;
          const answer = await (server[names[step.call]] as (me: string | null, ...args: unknown[]) => Promise<OfficeAnswer<unknown>>)(idOf(step.who), ...(step.args?.() ?? []));
          if (step.fails) {
            assert.equal(why(answer), step.who === 'stranger' ? 'sign-in' : reasons[step.fails.code]);
            if (step.fails.says) assert.equal((answer as { message: string }).message, step.fails.says);
          } else step.see?.(value(answer));
          assert.deepEqual(heard.splice(0), step.signals ?? [], '신호');
          assert.deepEqual(there.splice(0), step.signals ?? [], '다른 창이 들은 신호');
        } catch (error) { throw new Error(`[${step.what}] ${(error as Error).message}`, { cause: error }); }
      }
    });
  }
  assert.ok(calls > 100, `표의 부르기 ${calls}번`);
  assert.equal(world.locked.length, calls, '부르기마다 잠금 하나');
  assert.deepEqual([...new Set(world.locked)], [OFFICE_TOGETHER_PREVIEW_LOCK]);
  assert.ok(world.posted.length > 20);
  for (const message of world.posted) assert.match(JSON.stringify(message), /^\{"what":"(access|scene|chat)"\}$/, '신호에는 무엇이 바뀌었는지만 있다');
  assert.deepEqual([...world.values.keys()], [OFFICE_TOGETHER_PREVIEW_KEY], '값은 하나뿐이다');
});

test('기존 자료에 여섯 장이 넘으면 최근 여섯 장을 보여 주고, 한 장을 떼면 가려졌던 쪽지가 돌아온다', async () => {
  const world = browser(), server = world.server();
  value(await server.sceneSave('1', save()));
  const rows = Array.from({ length: 7 }, (_, i) => ({
    desk: '1', by: '1', id: randomUUID(), body: String(i), color: 'yellow', at: new Date(world.clock - (90 - i) * 86_400_000).toISOString(),
  }));
  const stored = () => JSON.parse(world.values.get(OFFICE_TOGETHER_PREVIEW_KEY)!);
  world.values.set(OFFICE_TOGETHER_PREVIEW_KEY, JSON.stringify({ ...stored(), stickies: rows }));
  const api = world.window('1').api;
  const read = async () => value(await api.officeSceneSync!({ scene: 0, pending: [], arts: {}, people: {}, stickies: {} }, '1')).stickies!.changed['1'].map(p => p.text);
  assert.deepEqual(await read(), ['1', '2', '3', '4', '5', '6']);
  assert.equal(why(await server.stickyAdd('1', '1', randomUUID(), '추가', 'yellow')), 'refused');
  assert.equal(stored().stickies.length, 7);
  value(await server.stickyRemove('1', rows[6].id));
  assert.deepEqual(await read(), ['0', '1', '2', '3', '4', '5']);
});

test('두 창이 같은 순간에 저장하면 하나만 이기고 다른 하나는 conflict — 진 쪽의 배치도 그림도 남지 않는다', async () => {
  const world = browser(), a = world.server(), b = world.server();
  await a.sceneSave('1', save());
  for (let round = 1; round <= 5; round++) {
    const answers = await Promise.all([
      a.sceneSave('1', save({ expected: round, layout: togetherLayout(10 + round), arts: [togetherArt(`art-f11-${round}`, 'A')] })),
      b.sceneSave('1', save({ expected: round, layout: togetherLayout(20 + round), arts: [togetherArt(`art-f11-${50 + round}`, 'B')] })),
    ]);
    assert.deepEqual(answers.map(why).sort(), ['conflict', 'ok']);
    const now = value(await a.sync('1', {})) as { scene: { version: number; layout: unknown }; arts: { now: Record<string, number> } };
    const won = answers[0].ok ? [10 + round, `art-f11-${round}`] as const : [20 + round, `art-f11-${50 + round}`] as const;
    assert.deepEqual([now.scene.version, now.scene.layout], [round + 1, togetherLayout(won[0])]);
    assert.equal(Object.keys(now.arts.now).length, round);
    assert.equal(now.arts.now[won[1]], round + 1);
  }
  // 두 사람이 같은 순간에 자기 책상을 저장하면 둘 다 남는다(한 값을 나눠 써도 서로 덮지 않는다).
  await a.viewerSet('1', '2', true);
  await Promise.all([a.meSave('1', 'desk', { items: [{ kind: 'mug', x: 0, z: 0 }] }), b.meSave('2', 'desk', { items: [] })]);
  assert.deepEqual((value(await a.sync('1', {})) as { people: { now: unknown } }).people.now, { 1: [1, 0], 2: [1, 0] });
});

test('저장 공간이 가득 차면 그 사실을 말하고 아무것도 바꾸지 않는다 · 자리가 나면 그대로 이어진다', async () => {
  const world = browser(), server = world.server(), signals: string[] = [];
  await server.sceneSave('1', save());
  server.subscribe((what) => signals.push(what));
  const before = world.values.get(OFFICE_TOGETHER_PREVIEW_KEY);
  world.room = 8_000;
  const next = save({ expected: 1, layout: togetherLayout(2), arts: [togetherArt('art-s22-1', 'A')] });
  assert.deepEqual(await server.sceneSave('1', next), { ok: false, why: 'refused', message: '미리보기의 저장 공간(브라우저 5MB)이 가득 차서 저장하지 못했어요.' });
  assert.equal(world.values.get(OFFICE_TOGETHER_PREVIEW_KEY), before);
  assert.deepEqual([signals, world.posted.filter((message) => (message as { what: string }).what === 'scene')], [[], []]);
  world.room = Infinity;
  assert.equal((value(await server.sceneSave('1', next)) as { version: number }).version, 2);
  assert.deepEqual(signals, ['scene']);
});

test('저장소에 닿지 못하면 offline · 깨진 값은 지우지 않고 옆으로 옮긴다', async () => {
  const world = browser(), server = world.server();
  world.broken = true;
  assert.equal(why(await server.access('1')), 'offline');
  world.broken = false;
  for (const text of ['{"live":tru', '[]', '{"live":true}']) {
    world.values.clear();
    world.values.set(OFFICE_TOGETHER_PREVIEW_KEY, text);
    assert.equal((value(await server.access('1')) as { version: number }).version, 0);
    assert.equal(world.values.get(`${OFFICE_TOGETHER_PREVIEW_KEY}.broken`), text);
  }
});

test('크기는 서버처럼 잰다: JSONB 를 글로 적은 바이트(쉼표와 쌍점 뒤의 한 칸까지) 400,000 · 24,000 · 40,000 에서 갈린다', async () => {
  const world = browser(), server = world.server();
  // {"version": 1, "rooms": [{}], "props": [], "wallItems": [], "note": "…"} 는 글자를 빼고 71바이트다. '가' 는 3바이트.
  const layout = (bytes: number) => ({ version: 1, rooms: [{}], props: [], wallItems: [], note: '가'.repeat(100_000) + 'y'.repeat(bytes - 300_000 - 71) });
  assert.equal(why(await server.sceneSave('1', save({ layout: layout(400_001) }))), 'refused');
  assert.equal(why(await server.sceneSave('1', save({ layout: layout(400_000) }))), 'ok');
  // {"items": [], "note": "…"} 는 25바이트
  assert.equal(why(await server.meSave('1', 'desk', { items: [], note: 'y'.repeat(24_000 - 24) })), 'refused');
  assert.equal(why(await server.meSave('1', 'desk', { items: [], note: 'y'.repeat(24_000 - 25) })), 'ok');
  // {"x": "…"} 는 9바이트
  assert.equal(why(await server.sync('1', { x: 'y'.repeat(40_000 - 8) })), 'refused');
  assert.equal(why(await server.sync('1', { x: 'y'.repeat(40_000 - 9) })), 'ok');
});

test('번호 자리가 UUID 나 정수가 아니면 거절한다(서버의 22P02 · 22003) · 대문자 UUID 는 소문자와 같은 번호다', async () => {
  const world = browser(), server = world.server(), id = randomUUID();
  for (const wrong of [save({ requestId: 'r1' }), save({ unanswered: ['r1'] }), save({ expected: 0.5 }), save({ format: 2 ** 31 })]) {
    assert.deepEqual(await server.sceneSave('1', wrong), { ok: false, why: 'refused', message: '저장할 사무실 배치의 모양이 올바르지 않아요.' });
  }
  assert.equal(why(await server.sceneSave('1', save({ requestId: id.toUpperCase() }))), 'ok');
  assert.equal((value(await server.sync('1', { pending: [id] })) as { scene: { mine: boolean } }).scene.mine, true);
  assert.equal((value(await server.sceneSave('1', save({ requestId: id, layout: togetherLayout(5) }))) as { version: number }).version, 1);
  assert.equal(why(await server.chatSend('1', 'c1', '안녕')), 'refused');
});

test('계정이 지워진 사람은 명단에도 책상에도 나오지 않는다 · 한국의 자정에서 하루가 바뀐다', async () => {
  const world = browser(), server = world.server();
  await server.sceneSave('1', save());
  await server.viewerSet('1', '2', true);
  await server.meSave('2', 'desk', { items: [] });
  world.users = world.users.filter((user) => user.id !== '2');
  const now = value(await server.sync('1', {})) as { access: OfficeAccess; people: unknown };
  assert.deepEqual([now.access.people, now.people], [['1'], { now: {}, desks: {}, avatars: {} }]);
  assert.equal(why(await server.access('2')), 'sign-in', '계정이 지워지면 그 세션도 끝난다');

  world.clock = Date.UTC(2026, 11, 14, 14, 59, 59); // 서울 12월 14일 23:59:59
  await server.chatSend('1', randomUUID(), '어제의 글');
  assert.deepEqual((({ day, lines }) => [day, lines.length])(value(await server.chatRead('1', 0)) as { day: string; lines: unknown[] }), ['2026-12-14', 1]);
  world.clock += 1_000;
  assert.deepEqual(value(await server.chatRead('1', 0)), { day: '2026-12-15', lines: [] });
});

test('채팅은 가장 새 것 200줄이 차례대로 온다 · 딱 자정의 줄은 오늘의 것이고 · 다섯 줄 뒤에는 꼭 10초가 지나야 다시 말한다', async () => {
  const world = browser(), server = world.server();
  const say = (body: string) => server.chatSend('1', randomUUID(), body);
  const read = async (after: number) => (value(await server.chatRead('1', after)) as { lines: { id: number; body: string }[] }).lines;
  world.clock = Date.UTC(2026, 11, 14, 15); // 서울 12월 15일 00:00:00.000
  value(await say('1'));
  const [first] = await read(0);
  assert.equal(first?.body, '1', '자정에 쓴 줄을 어제의 것으로 지우지 않는다');
  for (let line = 2; line <= 201; line++) {
    if (line % 5 === 1) {
      world.clock += 9_999;
      assert.equal(why(await say('아직')), 'refused', `${line}번째`);
      world.clock += 1;
    }
    value(await say(String(line)));
  }
  const newest = Array.from({ length: 200 }, (_, index) => String(index + 2)), lines = await read(0);
  assert.deepEqual(lines.map((line) => line.body), newest, '빠지는 것은 가장 오래된 줄이다');
  assert.deepEqual((value(await server.sync('1', { chat: 0 })) as { chat: { lines: unknown } }).chat.lines, lines, '사무실을 열 때 함께 오는 채팅도 같다');
  assert.deepEqual((await read(first.id)).map((line) => line.body), newest, '첫 줄만 아는 창에 빠짐없이 온다');
  assert.deepEqual((await read(lines[197].id)).map((line) => line.body), ['200', '201']);
});

// ─── 다리 ───

test('다리: 화면에 주는 답에는 방 이름이 없고 canSave 가 들어 있다 · 명단 밖은 닫힘이다', async () => {
  const world = browser(), a = world.window('1'), b = world.window('2');
  a.listen();
  const opened = value(await a.api.officeAccessGet());
  assert.deepEqual(opened, { allowed: true, owner: true, live: true, canSave: true, version: 0, savedAt: null, people: ['1'] });
  assert.deepEqual(value(await b.api.officeAccessGet()), { allowed: false, owner: false, live: false, canSave: false, version: 0, savedAt: null, people: [] });
  value(await a.api.officeSceneSave(save(), '1'));
  const added = value(await a.api.officeAccessSetViewer('2', true));
  assert.deepEqual([added.people, added.version], [['1', '2'], 1]);
  const answers: unknown[] = [opened, added, await a.api.officeAccessSetLive(true), await a.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {}, chat: 0 }, '1'),
    await b.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '2'), await b.api.officeAccessGet(true), ...a.changes];
  const { room } = a.handle.state() as { room: string };
  assert.match(room, /^[0-9a-f]{32}$/);
  for (const answer of answers) assert.ok(!JSON.stringify(answer).includes(room) && !/"room"/.test(JSON.stringify(answer)), JSON.stringify(answer).slice(0, 200));
  const read = value(await b.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '2'));
  assert.deepEqual([read.access.canSave, read.access.owner, read.scene.layout], [true, false, togetherLayout(1)]);
});

test('다리: 고르면 그 사람의 창이 새로 읽지 않고 알게 되고, 빼면 닫힌다 · 출입은 기억으로 답한다', async () => {
  const world = browser(), a = world.window('1'), b = world.window('2'), c = world.window('3');
  for (const page of [a, b, c]) { page.listen(); await page.api.officeAccessGet(); }
  await b.api.officeAccessGet();
  await b.api.officeAccessGet();
  assert.equal(b.handle.calls().access, 1, '기억이 있으면 서버에 묻지 않는다');
  await a.api.officeAccessSetViewer('2', true);
  await settle();
  assert.deepEqual(b.changes, [], '첫 배치 전에는 고른 사람에게도 닫혀 있다');
  await a.api.officeSceneSave(save(), '1');
  await settle();
  assert.deepEqual(b.changes.map((access) => [access.allowed, access.people]), [[true, ['1', '2']]]);
  assert.equal(value(await b.api.officeAccessGet()).allowed, true, '신호로 고친 기억');
  await a.api.officeAccessSetViewer('2', false);
  await settle();
  assert.deepEqual(b.changes.map((access) => access.allowed), [true, false]);
  assert.equal(why(await b.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '2')), 'denied');
  assert.deepEqual(c.changes, [], '명단 밖의 사람에게는 아무 일도 없다');
  const { access, ...rest } = c.handle.calls();
  assert.ok(access >= 1);
  assert.deepEqual(new Set(Object.values(rest)), new Set([0]), '명단 밖의 사람은 출입만 묻는다');
});

test('다리: 로그인이 없으면 sign-in, as 가 다르면 보내지 않고 held, 기다리는 사이 계정이 바뀌면 답을 버린다', async () => {
  const world = browser(), page = world.window(null);
  assert.equal(why(await page.api.officeAccessGet()), 'sign-in');
  assert.equal(why(await page.api.officeChatRead(0, '1')), 'sign-in');
  page.login('1');
  value(await page.api.officeAccessGet());
  for (const answer of [
    await page.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '2'), await page.api.officeSceneSave(save(), '2'),
    await page.api.officeMeSave('desk', { items: [] }, '2'), await page.api.officeChatSend(randomUUID(), 'x', '2'), await page.api.officeChatRead(0, '2'),
  ]) assert.equal(why(answer), 'held');
  assert.deepEqual(page.handle.calls(), { access: 1, viewerSet: 0, liveSet: 0, sync: 0, sceneSave: 0, meSave: 0, titleSet: 0, doodleSave: 0, stickyAdd: 0, stickyRemove: 0, looseSet: 0, chatSend: 0, chatRead: 0, stickyAddAt: 0, stickyMove: 0, decoSave: 0, kitRead: 0, kitSave: 0, noprankSet: 0, catRead: 0, catAdd: 0, catMess: 0, catTune: 0, catMail: 0, catPost: 0, catDiary: 0, actsRead: 0, actsSave: 0 });
  const late = page.api.officeSceneSave(save(), '1');
  page.login('2');
  assert.equal(why(await late), 'held', '서버에는 저장됐어도 답은 새 계정의 화면에 가지 않는다');
  assert.equal(value(await page.api.officeAccessGet()).allowed, false, '앞 계정의 기억을 쓰지 않는다');
});

test('손잡이 loseNextAnswer: 저장은 되고 답만 잃는다 → 잃은 번호를 실어 보내면 충돌 없이 이어진다', async () => {
  const world = browser(), page = world.window('1');
  value(await page.api.officeSceneSave(save(), '1'));
  page.handle.loseNextAnswer();
  assert.deepEqual([why(await page.api.officeChatRead(0, '1')), why(await page.api.officeAccessGet(true))], ['ok', 'ok'], '읽기의 답은 잃지 않고 다음 저장을 기다린다');
  const lost = save({ expected: 1, layout: togetherLayout(2) });
  assert.equal(why(await page.api.officeSceneSave(lost, '1')), 'offline');
  assert.equal((page.handle.state() as { layout: { version: number } }).layout.version, 2, '서버에는 닿았다');
  assert.equal(value(await page.api.officeSceneSync({ scene: 1, pending: [lost.requestId], arts: {}, people: {} }, '1')).scene.mine, true);
  assert.equal(why(await page.api.officeSceneSave(save({ expected: 1, layout: togetherLayout(3) }), '1')), 'conflict', '잃은 번호를 싣지 않으면 남의 것과 가릴 수 없다');
  assert.equal(value(await page.api.officeSceneSave(save({ expected: 1, unanswered: [lost.requestId], layout: togetherLayout(3) }), '1')).version, 3);
  // 이름을 주면 그 저장의 답만 잃는다. 읽기는 잃지 않는다.
  page.handle.loseNextAnswer('sceneSave');
  assert.equal(why(await page.api.officeMeSave('desk', { items: [] }, '1')), 'ok');
  assert.equal(why(await page.api.officeSceneSync({ scene: 3, pending: [], arts: {}, people: {} }, '1')), 'ok');
  assert.equal(why(await page.api.officeSceneSave(save({ expected: 3, layout: togetherLayout(4) }), '1')), 'offline');
  assert.equal(why(await page.api.officeSceneSave(save({ expected: 4, layout: togetherLayout(5) }), '1')), 'ok');
});

test('손잡이 offline: 볼 수 있나는 마지막 답 그대로, 실시간만 꺼진다 · 신호도 안 온다 · 다시 붙으면 한 번 묻는다', async () => {
  const world = browser(), a = world.window('1'), b = world.window('2');
  value(await a.api.officeSceneSave(save(), '1'));
  value(await a.api.officeAccessSetViewer('2', true));
  b.listen();
  value(await b.api.officeAccessGet());
  b.handle.offline(true);
  assert.equal(why(await b.api.officeChatRead(0, '2')), 'offline');
  assert.deepEqual((({ allowed, live, offline }) => [allowed, live, offline])(value(await b.api.officeAccessGet(true))), [true, false, true]);
  const asked = b.handle.calls().access;
  await a.api.officeAccessSetViewer('2', false);
  await settle();
  assert.equal(b.handle.calls().access, asked, '끊긴 동안에는 신호가 오지 않는다');
  b.handle.offline(false);
  await settle();
  assert.deepEqual([b.handle.calls().access, value(await b.api.officeAccessGet()).allowed], [asked + 1, false]);
  // 처음 물음부터 끊겨 있으면 닫힘이다(못 물은 까닭도 기억한다 — 화면이 열릴 때마다 다시 두드리지 않는다).
  const c = world.window('1');
  c.listen();
  c.handle.offline(true);
  for (let turn = 0; turn < 3; turn++) assert.equal(why(await c.api.officeAccessGet()), 'offline');
  assert.deepEqual([c.handle.calls().access, c.changes], [1, []]);
});

test('다리: 저장의 답 하나를 잃으면 실시간이 잠깐 꺼지고, 무엇이든 다시 닿으면 켜진다', async () => {
  const world = browser(), page = world.window('1');
  value(await page.api.officeSceneSave(save(), '1'));
  page.listen();
  value(await page.api.officeAccessGet());
  page.changes.length = 0;
  page.handle.loseNextAnswer();
  assert.equal(why(await page.api.officeMeSave('desk', { items: [] }, '1')), 'offline');
  assert.equal(why(await page.api.officeSceneSave(save({ expected: 9, layout: togetherLayout(2) }), '1')), 'conflict', '충돌도 서버에 닿은 답이다');
  assert.deepEqual(page.changes.map(({ allowed, live, offline }) => [allowed, live, offline]), [[true, false, true], [true, true, undefined]]);
});

test('손잡이 notReady · deny · signOut: 그 까닭으로 답하고 화면에는 닫힘을 알린다 · 풀면 돌아온다', async () => {
  for (const [knob, reason] of [['notReady', 'not-ready'], ['deny', 'denied'], ['signOut', 'sign-in']] as const) {
    const world = browser(), a = world.window('1'), b = world.window('2');
    value(await a.api.officeSceneSave(save(), '1'));
    value(await a.api.officeAccessSetViewer('2', true));
    b.listen();
    value(await b.api.officeAccessGet());
    b.handle[knob](true);
    assert.equal(why(await b.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '2')), reason);
    assert.deepEqual(b.changes.map((access) => access.allowed), [true, false], knob);
    assert.equal(b.handle.calls().access, knob === 'deny' ? 2 : 1, '빠졌는지는 출입을 한 번 다시 물어 가린다');
    assert.equal(why(await a.api.officeSceneSync({ scene: 0, pending: [], arts: {}, people: {} }, '1')), 'ok', '다른 창은 그대로다');
    const asked = b.handle.calls().access, kept = await b.api.officeAccessGet();
    assert.deepEqual([why(kept), b.handle.calls().access], [knob === 'deny' ? 'ok' : reason, asked], '까닭을 기억으로 답한다');
    b.handle[knob](false);
    assert.equal(value(await b.api.officeAccessGet(true)).allowed, true);
  }
});

test('손잡이 reset: 서버가 처음으로 돌아가고 다른 창도 안다 · 이 PC 의 파일 몫은 남는다', async () => {
  const world = browser(), a = world.window('1'), b = world.window('2');
  value(await a.api.officeSceneSave(save(), '1'));
  value(await a.api.officeAccessSetViewer('2', true));
  b.listen();
  value(await b.api.officeAccessGet());
  await a.api.officeSyncFilePut(emptyOfficeSyncFile(), '1');
  a.handle.offline(true);
  await a.handle.reset();
  await settle();
  assert.equal(b.changes.at(-1)?.allowed, false);
  assert.equal(value(await a.api.officeAccessGet(true)).version, 0, '끊김도 풀렸다');
  assert.ok(world.values.has(`${OFFICE_SYNC_PREVIEW_KEY}1`));
  assert.equal(a.handle.calls().sceneSave, 0);
});

test('이 PC 의 파일 몫: 맞춤 표는 계정마다 하나 · 깨졌으면 null · as 가 다르면 읽지도 쓰지도 않는다', async () => {
  const world = browser(), page = world.window('1'), file = { ...emptyOfficeSyncFile(), scene: { version: 3, mark: 'm' } };
  assert.equal(await page.api.officeSyncFileGet('1'), null);
  await page.api.officeSyncFilePut(file, '1');
  assert.deepEqual(await page.api.officeSyncFileGet('1'), file);
  assert.deepEqual([...world.values.keys()], [`${OFFICE_SYNC_PREVIEW_KEY}1`]);
  await assert.rejects(page.api.officeSyncFileGet('2'));
  await assert.rejects(page.api.officeSyncFilePut(file, '2'));
  await assert.rejects(page.api.officeSyncFilePut({ version: 2 } as never, '1'), /모양/);
  world.values.set(`${OFFICE_SYNC_PREVIEW_KEY}1`, '{"version":');
  assert.equal(await page.api.officeSyncFileGet('1'), null);
});

test('남기기: 본 값의 글을 그대로(null) 또는 받은 값을 같은 형식으로, 가장 새 세 벌까지 · 못 남기면 거짓이고 옛것을 지우지 않는다', async () => {
  const world = browser(), page = world.window('1'), key = `${OFFICE_PREVIEW_KEY}1`, others = () => [...world.values.keys()].filter((name) => name.includes(':other:')).sort();
  const saved = { version: 1 as const, layout: togetherLayout(1), mySeat: null } as never;
  assert.equal(await page.api.officeLayoutKeep(null, '1'), true, '남길 것이 없으면 잃을 것도 없다');
  assert.deepEqual(others(), []);
  writePreviewOfficeLayout(world.storage, '1', saved);
  const text = world.values.get(key)!;
  assert.equal(await page.api.officeLayoutKeep(null, '1'), true);
  assert.equal(world.values.get(`${key}:other:${world.clock}-1`), text, '글자까지 같은 사본');
  assert.equal(await page.api.officeLayoutKeep({ version: 1, layout: togetherLayout(2), mySeat: null, token: 'x' } as never, '1'), true);
  assert.deepEqual(JSON.parse(world.values.get(`${key}:other:${world.clock}-2`)!), { version: 1, layout: togetherLayout(2), mySeat: null }, '같은 순간이면 번호가 오르고, 모르는 칸은 싣지 않는다');
  world.clock += 5;
  for (let turn = 0; turn < 4; turn++) assert.equal(await page.api.officeLayoutKeep(null, '1'), true, '바로 앞에 남긴 것과 같으면 또 남기지 않는다');
  assert.deepEqual(others(), [`${key}:other:${world.clock - 5}-1`, `${key}:other:${world.clock - 5}-2`, `${key}:other:${world.clock}-1`]);
  world.clock += 5; await page.api.officeLayoutKeep({ version: 1, layout: togetherLayout(3), mySeat: null } as never, '1');
  assert.deepEqual(others(), [`${key}:other:${world.clock - 10}-2`, `${key}:other:${world.clock - 5}-1`, `${key}:other:${world.clock}-1`], '가장 새 세 벌');
  assert.equal(world.values.get(key), text, '본 값은 그대로다');
  assert.equal(await page.api.officeLayoutKeep({ version: 2 } as never, '1'), false);
  assert.equal(await page.api.officeLayoutKeep(null, '2'), false, '다른 계정');
  world.room = 0;
  world.clock += 5;
  const before = others();
  assert.equal(await page.api.officeLayoutKeep(null, '1'), false);
  assert.deepEqual(others(), before);
  world.room = Infinity;
  // 그림도 같은 규칙이고, 배치의 세 벌과 서로 세지 않는다.
  writePreviewOfficeArt(world.storage, '1', art);
  assert.equal(await page.api.officeArtKeep(null, '1'), true);
  assert.deepEqual([others().length, world.values.get(`${OFFICE_ART_PREVIEW_KEY}1:other:${world.clock}-1`)], [4, world.values.get(`${OFFICE_ART_PREVIEW_KEY}1`)]);
});

test('남기기: 남겼다고 답한 것은 시계가 거꾸로 갔어도, 같은 순간에 여럿을 남겨도 스스로 지우지 않는다 · 그래도 세 벌까지다', async () => {
  const world = browser(), page = world.window('1');
  const kept = () => [...world.values].filter(([name]) => name.includes(':other:')).map(([, text]) => (JSON.parse(text) as { layout: { props: { x: number }[] } }).layout.props[0].x).sort((a, b) => a - b);
  const keep = (x: number) => page.api.officeLayoutKeep({ version: 1, layout: togetherLayout(x), mySeat: null } as never, '1');
  for (const x of [11, 12, 13]) { world.clock += 1_000; assert.equal(await keep(x), true); }
  world.clock -= 3_600_000;
  assert.equal(await keep(14), true);
  assert.deepEqual(kept(), [12, 13, 14], '빠지는 것은 남아 있던 것 가운데 가장 오래된 것이다');
  for (const x of [15, 16, 17, 18, 19]) {
    assert.equal(await keep(x), true);
    assert.ok(kept().includes(x) && kept().length === 3, `${x}: ${kept()}`);
  }
});

test('배치를 고친 때: 쓸 때마다 적고, 배치가 없으면 null 이다 · 적지 못하면 옛 시각을 남기지 않는다', async () => {
  const world = browser(), page = world.window('1'), when = new Date(world.clock);
  stampPreviewOfficeSavedAt(world.storage, '1', when);
  assert.equal(await page.api.officeLayoutSavedAt('1'), null);
  world.values.set(`${OFFICE_PREVIEW_KEY}1`, '{}');
  assert.equal(await page.api.officeLayoutSavedAt('1'), when.toISOString());
  await assert.rejects(page.api.officeLayoutSavedAt('2'));
  world.room = 0;
  stampPreviewOfficeSavedAt(world.storage, '1', new Date(world.clock + 1));
  assert.deepEqual([world.values.has(`${OFFICE_SAVED_AT_PREVIEW_KEY}1`), await page.api.officeLayoutSavedAt('1')], [false, null]);
});

// ─── 가짜 실시간 채널 ───

const at = (x: number): OfficeLiveMove => ({ v: 1, x, z: 0, k: 's', d: 'D' }), go = (x: number): OfficeLiveMove => ({ v: 1, x, z: 0, k: 'g', i: [1, 0] });
const seen = (live: OfficeLiveEvent[]) => (live.filter((event) => event.t === 'here').at(-1)?.people ?? []).map(({ u, at: { x } }) => [u, x]);
const last = <T extends OfficeLiveEvent['t']>(live: OfficeLiveEvent[], t: T) => live.filter((event) => event.t === t).at(-1) as Extract<OfficeLiveEvent, { t: T }> | undefined;
/** 한솔(1)과 장삐쭈(2)가 사무실을 보고 있는 두 창. pass 는 두 시계를 함께 보낸다. */
const together = (title: string, body: (world: ReturnType<typeof browser>, a: ReturnType<ReturnType<typeof browser>['window']>, b: typeof a, pass: (ms: number) => Promise<void>) => Promise<void>) => test(title, async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const world = browser(), a = world.window('1', ['2', '3', '9']), b = world.window('2');
  const pass = async (ms: number) => { for (; ms > 0; ms -= 100) { world.clock += 100; mock.timers.tick(100); await settle(); } };
  try {
    value(await a.api.officeSceneSave(save(), '1'));
    value(await a.api.officeAccessSetViewer('2', true));
    value(await a.api.officeAccessGet());
    value(await b.api.officeAccessGet());
    a.listen(); b.listen();
    await a.api.officeLiveWatch(true, at(1));
    await b.api.officeLiveWatch(true, at(2));
    await body(world, a, b, pass);
  } finally { mock.timers.reset(); }
});

together('두 창이 서로를 본다: 올려 둔 자리 · 움직임 · 나감 · 명단과 겹치는 켜 둔 사람', async (world, a, b, pass) => {
  assert.deepEqual([seen(a.live), seen(b.live)], [[['2', 2]], [['1', 1]]]);
  assert.deepEqual(last(a.live, 'status'), { t: 'status', on: true, pace: 'normal' });
  assert.deepEqual(last(a.live, 'online'), { t: 'online', ids: ['2'] }, '명단 밖은 빠진다');
  a.api.officeLiveMove(go(3));
  a.api.officeLiveMove({ ...go(4), v: 2 } as never);
  await pass(300);
  assert.deepEqual(b.live.at(-1), { t: 'move', s: (last(b.live, 'here')!.people[0]).s, move: go(3) });
  await pass(20_000);
  assert.equal(seen(b.live).length, 1, '가만히 있어도 사라지지 않는다');
  await b.api.officeLiveWatch(false, null);
  assert.deepEqual([seen(a.live), last(b.live, 'status')!.on], [[], false]);
  // 다시 오면 그 사이 움직인 자리를 알려 준다
  await b.api.officeLiveWatch(true, at(2));
  assert.deepEqual(seen(b.live), [['1', 1]]);
  await pass(900);
  assert.deepEqual(b.live.at(-1), { t: 'move', s: (last(b.live, 'here')!.people[0]).s, move: go(3) });
  const meter = (await a.api.officeLiveMeter())!;
  assert.deepEqual([meter.on, meter.here, meter.sent, meter.billed, meter.budget, meter.requestBudget], [true, ['1', '2'], 2, 4, 60_000, 3000]);
  assert.equal(meter.requests, Object.values(a.handle.calls()).reduce((sum, n) => sum + n, 0));
  assert.deepEqual([...world.rooms.keys()].map((name) => name.startsWith(OFFICE_LIVE_PREVIEW_CHANNEL)), [true]);
  const room = [...world.rooms.keys()][0].slice(OFFICE_LIVE_PREVIEW_CHANNEL.length);
  assert.equal(JSON.stringify([a.live, b.live, meter]).includes(room), false, '화면으로 가는 것에 방 이름이 없다');
});

together('두 창이 눈과 키 그림을 공유한다. 이후에는 방향과 동작 번호만 전달하고 접속이 끝나면 멈춘다', async (_world, a, b, pass) => {
  const editor = new OfficeAnimationStore(null);
  const eyes = decodeOfficeEyes(null);
  eyes.enabled = true;
  eyes.poses.D[0] = { x: 7, y: 8, w: 3, h: 3, pupil: { 4: '#ff0000' }, fill: '#ffffff', rangeX: 1, rangeY: 1 };
  editor.setEnabled(0, true);
  editor.sample(3, officeDefaultArt());
  editor.setEnabled(3, true);
  const p = await packOfficeMotion(eyes, editor.getState().slots);
  const s = last(b.live, 'here')!.people[0].s;
  a.api.officeLiveDeed({ v: 1, k: 'm', g: 12, p });
  const event = last(b.live, 'motion')!;
  assert.equal(event.s, s);
  const profile = await unpackOfficeMotion(event.frame.p!);
  assert.deepEqual(profile.eyes, eyes);
  assert.deepEqual(profile.animation.getState().slots, editor.getState().slots);
  const action = { v: 1, k: 'm', g: officeGaze(1, -1), a: 3 } as const;
  a.api.officeLiveDeed(action);
  assert.deepEqual(last(b.live, 'motion'), { t: 'motion', s, frame: action });
  assert.equal(last(a.live, 'motion'), undefined);
  await pass(10_000);
  assert.equal(b.live.filter(ev => ev.t === 'motion').length, 2);
  await b.api.officeLiveWatch(false, null);
  a.api.officeLiveDeed(action);
  assert.equal((await a.api.officeLiveMeter())!.sent, 2);
  editor.dispose();
});

together('한 번짜리 일과 장난 받기: 남의 방구 · 창문이 계정 id 와 함께 오고, 장난 받기를 바꾸면 상대가 안다', async (world, a, b, pass) => {
  const fart = { v: 1, k: 'f', x: 1.5, z: 2, d: 'L', h: '#f0a6c8' } as const, plays = (live: OfficeLiveEvent[]) => last(live, 'here')!.people.map((one) => one.j);
  a.api.officeLiveDeed(fart);
  a.api.officeLiveDeed({ v: 1, k: 'w', p: 'window-1', o: 1 });
  a.api.officeLiveDeed({ ...fart, h: 'pink' } as never);
  assert.deepEqual(b.live.filter((event) => event.t === 'deed'), [{ t: 'deed', u: '1', deed: fart }, { t: 'deed', u: '1', deed: { v: 1, k: 'w', p: 'window-1', o: 1 } }]);
  assert.equal(a.live.some((event) => event.t === 'deed'), false, '내 것은 내게 돌아오지 않는다');
  assert.deepEqual(plays(b.live), [undefined]);
  await a.api.officeLiveWatch(true, null, true);
  assert.deepEqual([plays(b.live), seen(b.live)], [[1], [['1', 1]]]);
  const badge = () => last(b.live, 'here')!.people[0]?.b;
  await a.api.officeLiveWatch(true, null, true, 'win.1');
  assert.equal(badge(), 'win.1');
  await a.api.officeLiveWatch(true, null, true, 'chess.2');
  assert.equal(badge(), 'chess.2');
  await a.api.officeLiveWatch(true, null, true);
  assert.equal(badge(), undefined);
  assert.deepEqual([plays(b.live), seen(b.live)], [[1], [['1', 1]]]);
  const told = b.live.filter((event) => event.t === 'here').length;
  await pass(3000);
  assert.equal(b.live.filter((event) => event.t === 'here').length, told, '살아 있다는 말이 되풀이되어도 다시 알리지 않는다');
  await a.api.officeLiveWatch(true, null, false);
  assert.deepEqual(plays(b.live), [undefined]);
});

together('신호 · 명단에서 빠짐 · 끄고 켜기: 옛 방에서 나와 새 방으로 옮긴다', async (world, a, b) => {
  value(await a.api.officeChatSend(randomUUID(), '안녕', '1'));
  assert.deepEqual(last(b.live, 'signal'), { t: 'signal', what: 'chat' });
  value(await a.api.officeAccessSetViewer('2', false));
  await settle();
  assert.deepEqual([last(b.live, 'status')!.on, seen(a.live), last(a.live, 'status')!.on], [false, [], true]);
  const open = () => [...world.rooms].filter(([, ends]) => ends.size > 0).map(([, ends]) => ends.size);
  assert.deepEqual([world.rooms.size, open()], [2, [1]]);
  // 화면은 그대로인 채 다시 들어오면(방 이름만 새것) 같은 방에서 만난다
  value(await a.api.officeAccessSetViewer('2', true));
  await settle();
  assert.deepEqual([open(), seen(a.live), seen(b.live)], [[2], [['2', 2]], [['1', 1]]]);
  value(await a.api.officeAccessSetLive(false));
  await settle();
  assert.deepEqual([open(), last(a.live, 'online')!.ids, last(b.live, 'status')!.on], [[], [], false]);
  value(await a.api.officeAccessSetLive(true));
  await settle();
  assert.deepEqual(open(), [2]);
});

together('끊김 흉내(cutLive)는 10초 뒤 스스로 다시 붙는다 · 서버에 못 닿으면 나온다 · 말없이 닫힌 창은 5초 뒤 사라진다', async (world, a, b, pass) => {
  b.handle.cutLive();
  assert.deepEqual([last(b.live, 'status')!.on, seen(b.live), seen(a.live)], [false, [], []]);
  await pass(9900);
  assert.equal(last(b.live, 'status')!.on, false);
  await pass(100);
  assert.deepEqual([last(b.live, 'status')!.on, seen(b.live), seen(a.live)], [true, [['1', 1]], [['2', 2]]]);
  b.handle.offline(true);
  await b.api.officeChatRead(0, '2');
  assert.deepEqual([last(b.live, 'status')!.on, seen(a.live)], [false, []]);
  b.handle.offline(false);
  await settle();
  assert.deepEqual(seen(a.live), [['2', 2]]);
  for (const ends of world.rooms.values()) ends.delete([...ends][1]);
  await pass(4000);
  assert.equal(seen(a.live).length, 1);
  await pass(4000);
  assert.deepEqual(seen(a.live), []);
});

// ─── 미리보기의 electronAPI ───

test('미리보기에 걸려 있다: 창 둘에 두 계정으로 로그인하면 두 사람이고, 설치만으로는 저장소도 채널도 건드리지 않는다', async () => {
  const bundle = await build({ entryPoints: ['src/mocks/devElectronAPI.ts'], bundle: true, format: 'cjs', platform: 'browser', target: 'es2022', write: false });
  type Api = OfficeTogetherPreview & Record<string, (...args: any[]) => Promise<any>>;
  const world = browser(), opened: string[] = [];
  class Channel {
    private end = world.openChannel();
    constructor(name: string) { opened.push(name); }
    postMessage(message: unknown) { this.end.postMessage(message); }
    addEventListener(type: 'message', hear: (event: { data: unknown }) => void) { this.end.addEventListener(type, hear); }
  }
  const open = () => {
    const window = { electronAPI: undefined as Api | undefined, location: { protocol: 'http:', search: '?preview=1&officeOnline=2,3' }, localStorage: world.storage, __bflowMockOffice: undefined as { state(): unknown; calls(): Record<string, number> } | undefined };
    const document = { documentElement: { dataset: {} }, createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillStyle: '', font: '', fillRect() {}, fillText() {}, drawImage() {} }), toDataURL: () => 'data:image/webp;base64,UklGRg==' }) };
    const module = { exports: {} as { installDevElectronAPI(): void } };
    new Function('module', 'exports', 'window', 'document', 'navigator', 'Image', 'BroadcastChannel', 'fetch', bundle.outputFiles[0].text)(
      module, module.exports, window, document, { locks: world.locks }, undefined, Channel, () => { throw new Error('No external requests in preview'); },
    );
    module.exports.installDevElectronAPI();
    return window as { electronAPI: Api; __bflowMockOffice: { state(): unknown; calls(): Record<string, number> } };
  };
  const a = open(), b = open();
  assert.deepEqual([...world.values.keys()].filter((key) => key.includes('office')), []);
  assert.equal(opened.includes(OFFICE_TOGETHER_PREVIEW_CHANNEL), false);
  await a.electronAPI.loginCanonicalSession({ name: '배한솔', password: '1234', rememberMe: false });
  await b.electronAPI.loginCanonicalSession({ name: '장삐쭈', password: '1234', rememberMe: false });
  const heard: OfficeAccess[] = [];
  (b.electronAPI.onOfficeAccessChanged as unknown as (callback: (access: OfficeAccess) => void) => void)((access) => heard.push(access));
  assert.deepEqual([value(await a.electronAPI.officeAccessGet()).owner, value(await b.electronAPI.officeAccessGet()).allowed], [true, false]);
  value(await a.electronAPI.officeSceneSave(save(), '1'));
  value(await a.electronAPI.officeAccessSetViewer('2', true));
  await settle();
  assert.deepEqual(heard.map((access) => access.allowed), [true]);
  value(await b.electronAPI.officeMeSave('avatar', togetherAvatar('A'), '2'));
  assert.deepEqual(value(await a.electronAPI.officeSceneSync({ scene: 1, pending: [], arts: {}, people: {} }, '1')).people.now, { 2: [0, 1] });
  assert.equal(value(await b.electronAPI.officeChatSend(randomUUID(), '안녕하세요', '2')).name, '장삐쭈');
  // 이미 있던 put 둘도 as 를 받는다: 다르면 쓰지 않고, 없으면 예전 그대로다.
  const layout = { version: 1, layout: togetherLayout(1), mySeat: null };
  await assert.rejects(a.electronAPI.officeLayoutPut(layout, '2'), /계정/);
  await assert.rejects(a.electronAPI.officeArtPut(art, '2'), /계정/);
  assert.equal(await a.electronAPI.officeLayoutSavedAt('1'), null);
  await a.electronAPI.officeLayoutPut(layout, '1');
  assert.ok(Math.abs(Date.parse(await a.electronAPI.officeLayoutSavedAt('1')) - Date.now()) < 60_000);
  await a.electronAPI.officeLayoutPut(layout);
  await a.electronAPI.officeArtPut(art);
  assert.ok((a.__bflowMockOffice.state() as { layout: unknown }).layout);
  assert.deepEqual([a.__bflowMockOffice.calls().sceneSave, b.__bflowMockOffice.calls().sceneSave], [1, 0], '횟수는 창마다다');
  // 실시간: 두 창이 같은 방의 채널에서 만나고, 주소의 officeOnline 은 앱만 켜 둔 사람이다.
  assert.equal(opened.some((name) => name.startsWith(OFFICE_LIVE_PREVIEW_CHANNEL)), false, '보기 전에는 열지 않는다');
  const live: OfficeLiveEvent[] = [];
  a.electronAPI.onOfficeLive((event: OfficeLiveEvent) => live.push(event));
  try {
    await a.electronAPI.officeLiveWatch(true, at(1));
    await b.electronAPI.officeLiveWatch(true, at(2));
    await settle();
    assert.deepEqual([seen(live), last(live, 'online')!.ids], [[['2', 2]], ['2']]);
    assert.equal(opened.filter((name) => name.startsWith(OFFICE_LIVE_PREVIEW_CHANNEL)).length, 2);
  } finally {
    await a.electronAPI.officeLiveWatch(false, null);
    await b.electronAPI.officeLiveWatch(false, null);
  }
});
