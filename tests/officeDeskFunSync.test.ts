/**
 * 책상에서 놀기(낙서 · 쪽지 · 나가 있는 물건)를 맞추는 줄(OfficeSceneSync) — 가짜 서버(officeTogetherPreview.ts) 위에서 앱이 쓰는 다리 그대로 돌린다.
 * 보는 것: 바뀐 것만 받는가(번호 · 표식 · 다시 들어올 때) · 겹쳐 그리면 남의 점을 잃지 않는가 · 안 됐을 때의 글 · 옛 서버와 옛 앱 · 서버 글의 글자 모양.
 * 권한과 한도의 규칙은 tests/officeTogetherDatabase.test.ts(진짜 Postgres)와 officeTogetherPreview.test.ts 가 같은 표로 본다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { officeDoodleBlank } from '../src/features/office/domain/officeDoodle.ts';
import { OFFICE_SYNC_NOTES, OfficeSceneSync } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneBridge, OfficeSceneCopy } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OfficeThings } from '../src/features/office/domain/officeThings.ts';
import { createOfficeTogetherBridge, createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import { OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS, officeDoodlePack, officeDoodleSmall } from '../src/shared/officeArt.ts';
import type { OfficeThingKey } from '../src/shared/officeDeed.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { readOfficeSync } from '../src/shared/officeTogether.ts';
import type { OfficeAnswer, OfficeSyncAnswer, OfficeSyncHave } from '../src/shared/officeTogether.ts';
import { readOfficeSync as readReleasedSync } from './fixtures/office/released/officeTogether.v1161.ts';
import { WorldClock } from './helpers/officeTogetherWorld.ts';

const OWNER = '1', ME = '2', MATE = '3';
const value = <T>(answer: OfficeAnswer<T>): T => { assert.equal(answer.ok, true, JSON.stringify(answer)); return (answer as { value: T }).value; };
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done)); };
/**
 * 점 하나하나에 색을 준 낙서. 자리는 옛 판(128 × 72)의 칸이고, 앱 안의 또렷한 판(256 × 144)에서는 2 × 2 점이다 — 옛 앱이 보낸 것(data 만)을
 * 받아도, 새 앱이 보낸 것(fine)을 받아도 같은 그림이다. 또렷한 판에만 있는 점은 tests/officeDoodleFine.test.ts 가 본다.
 */
const dots = (...at: [x: number, y: number, rgb: number][]): OfficePixels => {
  const px = officeDoodleBlank();
  for (const [x, y, rgb] of at) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], ((y * 2 + dy) * px.w + x * 2 + dx) * 4);
  return px;
};
const inkAt = (px: OfficePixels | null | undefined, x: number, y: number): number | null => { const i = (y * 2 * (px?.w ?? 0) + x * 2) * 4; return px && px.data[i + 3] === 255 ? (px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2] : null; };
const RED = 0xd94f4f, BLUE = 0x4f6fd9, INK = 0x222222;

/** 가짜 서버 하나와 그것을 쓰는 사람들. */
async function world() {
  const values = new Map<string, string>(), clock = new WorldClock();
  clock.time = Date.UTC(2026, 11, 16, 3);
  let tail: Promise<unknown> = Promise.resolve();
  const storage = { get length() { return values.size; }, key: (n: number) => [...values.keys()][n] ?? null, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, text: string) => { values.set(key, text); }, removeItem: (key: string) => { values.delete(key); } };
  const server = () => createOfficeTogetherPreview({
    users: () => [{ id: OWNER, name: '배한솔' }, { id: ME, name: '장삐쭈' }, { id: MATE, name: '허혜원' }], storage: () => storage, now: () => clock.time,
    locks: { request<T>(_name: string, run: () => Promise<T>): Promise<T> { const turn = tail.then(run); tail = turn.catch(() => undefined); return turn; } },
    openChannel: () => ({ postMessage: () => undefined, addEventListener: () => undefined }),
  });
  const person = (id: string) => createOfficeTogetherBridge({
    server: server(), storage: () => storage, now: () => clock.time, openLive: () => ({ postMessage: () => undefined, addEventListener: () => undefined, close: () => undefined }), online: () => [],
    session: () => ({ actor: { id }, assertCurrent: () => undefined }),
  });
  const owner = person(OWNER), mate = person(MATE);
  value(await owner.api.officeSceneSave!({ expected: 0, requestId: '00000000-0000-4000-8000-000000000001', unanswered: [], format: 1, layout: DEFAULT_OFFICE_LAYOUT, arts: [], drop: [] }, OWNER));
  for (const id of [ME, MATE]) value(await owner.api.officeAccessSetViewer!(id, true));
  let serial = 0;
  /** 내 화면 하나. wire 는 서버로 간 물음과 온 답이다(글자 수를 잰다). */
  const open = (more: { copy?: OfficeSceneCopy; bridge?: Partial<OfficeSceneBridge>; answer?: (value: OfficeSyncAnswer) => OfficeSyncAnswer } = {}) => {
    const { api } = person(ME), wire: { have: OfficeSyncHave; got: OfficeSyncAnswer }[] = [], bridge: OfficeSceneBridge = {
      sync: async (have) => {
        const answer = await api.officeSceneSync!(structuredClone(have), ME);
        if (!answer.ok) return answer;
        const got = more.answer?.(answer.value) ?? answer.value;
        wire.push({ have: structuredClone(have), got });
        return { ok: true, value: got };
      },
      saveScene: async () => { throw new Error('손님은 배치를 보내지 않는다'); }, saveMe: async () => ({ ok: true, value: { version: 1 } }),
      // 새 앱의 다리(officeOpening.ts 의 syncBridge 와 같다): 또렷한 판이 있으면 함께 건다.
      saveDoodle: (who, expected, data, fine) => (typeof fine === 'string' && data !== null ? api.officeDoodleSaveFine!(who, expected, data, fine, ME) : api.officeDoodleSave!(who, expected, data, ME)), addSticky: (who, id, text, color) => api.officeStickyAdd!(who, id, text, color, ME),
      removeSticky: (id) => api.officeStickyRemove!(id, ME), setLoose: (of, at) => api.officeLooseSet!(of, at, ME),
      readFile: async () => null, writeFile: async (file) => { assert.deepEqual(Object.keys(file).sort(), ['arts', 'avatar', 'desk', 'local', 'pending', 'scene', 'version'], '맞춤 표에는 아무것도 더 적지 않는다'); }, keepOther: async () => true, localSavedAt: async () => null,
      ...more.bridge,
    };
    const sync = new OfficeSceneSync({
      bridge, clock, me: ME, owner: false, canSave: true, opened: { stored: false, writable: true, known: true }, lines: new Map(), newId: () => `00000000-0000-4000-9000-${String(++serial).padStart(12, '0')}`,
      host: { scene: () => ({ layout: DEFAULT_OFFICE_LAYOUT, arts: [] }), me: () => ({ desk: { items: [] }, avatar: null }), applyScene: async () => undefined, applyMe: async () => undefined, editing: () => false },
      ...(more.copy ? { copy: more.copy } : {}),
    });
    /** 서버가 바뀌었다는 신호 → 모았다 한 번 읽는다. */
    const pass = async () => { for (const until = clock.time + 6_000; ;) { const next = clock.take(until); if (!next) { clock.time = until; break; } clock.time = Math.max(clock.time, next.at); next.run(); await settle(); } await settle(); };
    const heard = () => { sync.signal(); return pass(); };
    return { sync, wire, pass, heard, last: () => wire.at(-1)!, state: () => sync.getState() };
  };
  return { clock, owner, mate, open, person };
}
/** 옛 앱(v1.162.0)이 보내는 글: 옛 판만. */
const doodle = (px: OfficePixels) => officeDoodlePack(officeDoodleSmall(px))!;
const base = (one: { version: number; pixels: OfficePixels | null } | undefined) => ({ version: one?.version ?? 0, pixels: one?.pixels ?? null });

test('받기: 처음에는 전부, 그다음은 번호와 표식이 달라진 것만 · 같은 답이면 상태가 같은 객체다', async () => {
  const at = await world();
  value(await at.owner.api.officeDoodleSave!(MATE, 0, doodle(dots([3, 4, RED])), OWNER));
  value(await at.owner.api.officeDoodleSave!(OWNER, 0, doodle(dots([1, 1, BLUE])), OWNER));
  value(await at.owner.api.officeStickyAdd!(MATE, '00000000-0000-4000-8000-00000000000a', '커피', 'pink', OWNER));
  value(await at.owner.api.officeStickyAdd!(OWNER, '00000000-0000-4000-8000-00000000000b', '할 일', 'blue', OWNER));
  value(await at.owner.api.officeLooseSet!([MATE, 'mug', 1, 2], { x: 5, z: 6 }, OWNER));
  const me = at.open();
  assert.deepEqual([me.state().doodles, me.state().stickies, me.state().loose], [null, null, null], '묻기 전에는 모른다');
  await me.sync.start();
  const first = me.state();
  assert.deepEqual([me.wire[0].have.doodles, me.wire[0].have.stickies, me.wire[0].have.loose], [{}, {}, true], '가진 것이 없어도 칸은 싣는다');
  assert.deepEqual([first.doodles!.get(MATE)!.version, first.doodles!.get(MATE)!.by, inkAt(first.doodles!.get(MATE)!.pixels, 3, 4)], [1, OWNER, RED]);
  assert.deepEqual([first.stickies!.get(MATE)!.map((one) => one.text), first.loose], [['커피'], [[MATE, 'mug', 1, 2, 5, 6]]]);
  await me.heard();
  assert.deepEqual([me.last().got.doodles!.changed, me.last().got.stickies!.changed], [{}, {}], '가진 것은 또 오지 않는다');
  for (const part of ['doodles', 'stickies', 'loose'] as const) assert.equal(me.state()[part], first[part], part);

  value(await at.owner.api.officeDoodleSave!(OWNER, 1, doodle(dots([2, 2, BLUE])), OWNER));
  value(await at.owner.api.officeStickyAdd!(OWNER, '00000000-0000-4000-8000-00000000000c', '둘', 'blue', OWNER));
  await me.heard();
  assert.deepEqual([Object.keys(me.last().got.doodles!.changed), Object.keys(me.last().got.stickies!.changed)], [[OWNER], [OWNER]], '달라진 한 사람의 것만 온다');
  assert.equal(me.state().doodles!.get(MATE), first.doodles!.get(MATE), '그대로인 사람의 것은 그 객체 그대로다');
  assert.equal(me.state().stickies!.get(MATE), first.stickies!.get(MATE));
  assert.deepEqual([inkAt(me.state().doodles!.get(OWNER)!.pixels, 2, 2), me.state().stickies!.get(OWNER)!.length], [BLUE, 2]);

  // 지운 낙서는 번호만 남고, 명단에서 빠진 사람의 것은 사라진다.
  value(await at.mate.api.officeDoodleSave!(MATE, 1, null, MATE));
  await me.heard();
  assert.deepEqual(me.state().doodles!.get(MATE), { ...me.state().doodles!.get(MATE), version: 2, pixels: null });
  value(await at.owner.api.officeAccessSetViewer!(MATE, false));
  await me.heard();
  assert.deepEqual([[...me.state().doodles!.keys()], [...me.state().stickies!.keys()]], [[OWNER], [OWNER]]);
  me.sync.dispose();
});

test('쪽지의 자리(v1.163.0): 놓은 자리로 붙고 · 옮기면 바로 그 자리이며 다른 사람도 받는다 · 자리를 모르는 서버에는 옛 붙이기로 같은 번호를 보낸다', async () => {
  const at = await world(), mine = at.person(ME).api, sent: string[] = [];
  const me = at.open({ bridge: {
    addStickyAt: (who, id, text, color, place) => { sent.push(`at:${id}`); return mine.officeStickyAddAt!(who, id, text, color, place, ME); },
    addSticky: (who, id, text, color) => { sent.push(`add:${id}`); return mine.officeStickyAdd!(who, id, text, color, ME); },
    moveSticky: (id, place) => mine.officeStickyMove!(id, place, ME),
  } });
  await me.sync.start();
  assert.equal(await me.sync.stick(MATE, '여기', 'pink', { x: 0.25, y: 0.5, size: 1.5 }), '');
  const [paper] = me.state().stickies!.get(MATE)!;
  assert.deepEqual([paper.text, paper.x, paper.y, paper.size], ['여기', 0.25, 0.5, 1.5], '답의 자리를 곧바로 쥔다');
  assert.equal(await me.sync.stick(MATE, '옛것', 'blue'), '', '자리 없이 붙이면 옛 붙이기다');
  assert.deepEqual(sent.map((one) => one.split(':')[0]), ['at', 'add']);
  assert.equal(await me.sync.moveSticky(paper.id, { x: 0.75, y: 0.25, size: 0.6 }), '');
  assert.deepEqual(me.state().stickies!.get(MATE)!.map((one) => [one.text, one.x ?? null, one.size ?? null]), [['여기', 0.75, 0.6], ['옛것', null, null]], '옮긴 것만 바뀐다(차례는 그대로)');
  // 받은 사람(다른 화면)은 신호를 받고 다시 읽어 같은 자리를 본다.
  const seen = value(await at.mate.api.officeSceneSync!({ scene: 0, pending: [], arts: {}, people: {}, stickies: {} }, MATE));
  assert.deepEqual(seen.stickies!.changed[MATE].map((one) => [one.text, one.x ?? null, one.y ?? null, one.size ?? null]), [['여기', 0.75, 0.25, 0.6], ['옛것', null, null, null]]);
  // 그사이 떨어진 쪽지를 옮기면 그렇다고 알리고 다시 읽는다.
  value(await at.mate.api.officeStickyRemove!(paper.id, MATE));
  const failed = await me.sync.moveSticky(paper.id, { x: 0.5, y: 0.5, size: 1 });
  assert.notEqual(failed, '');
  await me.pass();
  assert.deepEqual(me.state().stickies!.get(MATE)!.map((one) => one.text), ['옛것']);
  me.sync.dispose();

  // 자리를 모르는 서버(이 글을 적용하기 전): 같은 번호로 옛 붙이기를 보낸다 — 두 장이 되지 않는다.
  const old = await world(), oldApi = old.person(ME).api, tried: string[] = [];
  const them = old.open({ bridge: {
    addStickyAt: async (_who, id) => { tried.push(`at:${id}`); return { ok: false, why: 'not-ready', message: '' }; },
    addSticky: (who, id, text, color) => { tried.push(`add:${id}`); return oldApi.officeStickyAdd!(who, id, text, color, ME); },
  } });
  await them.sync.start();
  assert.equal(await them.sync.stick(MATE, '여기', 'pink', { x: 0.25, y: 0.5, size: 1.5 }), '');
  assert.deepEqual([tried.length, tried[0].split(':')[1] === tried[1].split(':')[1], tried[1].startsWith('add:')], [2, true, true], '같은 번호로 다시 보낸다');
  assert.deepEqual(them.state().stickies!.get(MATE)!.map((one) => [one.text, one.x ?? null]), [['여기', null]]);
  assert.equal(await them.sync.moveSticky(them.state().stickies!.get(MATE)![0].id, { x: 0.5, y: 0.5, size: 1 }), OFFICE_SYNC_NOTES.errandFailed, '옮기는 다리가 없으면 안 된다고만 한다');
  them.sync.dispose();
});

test('다시 들어오기: 사본으로 바로 보이고, 낙서도 쪽지도 또 받지 않는다 · 날이 바뀌었으면 물건만 비운다', async () => {
  const at = await world();
  value(await at.owner.api.officeDoodleSave!(MATE, 0, doodle(dots([3, 4, RED])), OWNER));
  value(await at.owner.api.officeStickyAdd!(MATE, '00000000-0000-4000-8000-00000000000a', '커피', 'pink', OWNER));
  value(await at.owner.api.officeLooseSet!([MATE, 'mug', 1, 2], { x: 5, z: 6 }, OWNER));
  const before = at.open();
  await before.sync.start();
  before.sync.dispose();
  const copy = before.sync.copy(), again = at.open({ copy });
  for (const part of ['doodles', 'stickies', 'loose'] as const) assert.equal(again.state()[part], before.state()[part], part);
  await again.sync.start();
  assert.deepEqual([again.wire.length, again.last().got.doodles!.changed, again.last().got.stickies!.changed], [1, {}, {}]);
  assert.ok(JSON.stringify([again.last().got.doodles, again.last().got.stickies, again.last().got.loose]).length < 200, '다시 들어오는 값은 이백 글자가 안 된다(낙서 한 장은 13KB)');
  assert.equal(again.state().doodles, before.state().doodles);
  again.sync.dispose();
  at.clock.time += 86_400_000;
  const tomorrow = at.open({ copy: again.sync.copy() });
  assert.deepEqual([tomorrow.state().loose, tomorrow.state().doodles], [[], before.state().doodles], '떠난 때가 아니라 받은 날로 가린다');
  await tomorrow.sync.start();
  assert.deepEqual(tomorrow.state().stickies?.get(MATE), before.state().stickies?.get(MATE));
  tomorrow.sync.dispose();
});

test('1년 뒤 다시 연 화면에도 낙서와 쪽지가 남고, 새로 붙이거나 옮겨도 직접 뗀 쪽지만 사라진다', async () => {
  const at = await world(), api = at.owner.api;
  const first = '00000000-0000-4000-8000-00000000000a', next = '00000000-0000-4000-8000-00000000000b';
  value(await api.officeDoodleSave!(MATE, 0, doodle(dots([3, 4, RED])), OWNER));
  value(await api.officeStickyAddAt!(MATE, first, '오래된 쪽지', 'pink', { x: .2, y: .5, size: 1 }, OWNER));
  at.clock.time += 365 * 86_400_000;
  value(await api.officeStickyAdd!(MATE, next, '새 쪽지', 'green', OWNER));
  const fresh = at.open();
  await fresh.sync.start();
  const papers = () => fresh.state().stickies?.get(MATE)?.map(p => [p.id, p.text, p.x, p.y, p.size]);
  const second = [next, '새 쪽지', undefined, undefined, undefined];
  assert.equal(inkAt(fresh.state().doodles?.get(MATE)?.pixels, 3, 4), RED);
  assert.deepEqual(papers(), [[first, '오래된 쪽지', .2, .5, 1], second]);
  value(await api.officeStickyMove!(first, { x: .6, y: .3, size: 1.5 }, OWNER));
  await fresh.heard();
  assert.deepEqual(papers(), [[first, '오래된 쪽지', .6, .3, 1.5], second]);
  value(await api.officeStickyRemove!(first, OWNER));
  await fresh.heard();
  assert.deepEqual(papers(), [second]);
  fresh.sync.dispose();
});

test('풀 수 없는 낙서도 번호를 적는다: 맞출 때마다 13KB 를 다시 받지 않는다', async () => {
  const at = await world();
  value(await at.owner.api.officeDoodleSave!(MATE, 0, doodle(dots([3, 4, RED])), OWNER));
  const me = at.open({ answer: (got) => ({ ...got, doodles: { ...got.doodles!, changed: Object.fromEntries(Object.entries(got.doodles!.changed).map(([id, one]) => [id, { ...one, data: '!!' }])) } }) });
  await me.sync.start();
  assert.deepEqual([me.state().doodles!.get(MATE)!.version, me.state().doodles!.get(MATE)!.pixels], [1, null]);
  await me.heard();
  assert.deepEqual([me.last().have.doodles, me.last().got.doodles!.changed], [{ [MATE]: 1 }, {}]);
  me.sync.dispose();
});

test('그리기: 바로 걸리고 방금 보낸 것을 또 받지 않는다 · 그사이 남이 그렸으면 남의 점 위에 내 점만 얹는다 · 지우기', async () => {
  const at = await world(), me = at.open();
  await me.sync.start();
  assert.deepEqual(await me.sync.drawDoodle(MATE, dots([1, 1, RED]), { version: 0, pixels: null }), { failed: '', over: null });
  const mine = me.state().doodles!.get(MATE)!;
  assert.deepEqual([mine.version, mine.by, inkAt(mine.pixels, 1, 1)], [1, ME, RED]);
  await me.heard();
  assert.deepEqual(me.last().got.doodles, { now: { [MATE]: 1 }, changed: {} });
  // 쥔 번호로 그리는 사이(신호도 못 들었다) 남이 먼저 걸었다: 충돌 → 다시 읽고 → 얹어 한 번 더.
  const open = base(mine), drawn = dots([1, 1, RED], [9, 9, INK]);
  value(await at.mate.api.officeDoodleSave!(MATE, 1, doodle(dots([1, 1, RED], [20, 20, BLUE])), MATE));
  assert.deepEqual(await me.sync.drawDoodle(MATE, drawn, open), { failed: '', over: MATE });
  const both = me.state().doodles!.get(MATE)!;
  assert.deepEqual([both.version, inkAt(both.pixels, 1, 1), inkAt(both.pixels, 9, 9), inkAt(both.pixels, 20, 20)], [3, RED, INK, BLUE]);
  assert.deepEqual([inkAt(both.pixels, 50, 50), both.dark ?? false], [0x141824, false], '옛 앱의 낙서 위에 얹으면 어두운 종이째(보던 그대로) · 건 것은 또렷한 판');
  // 이미 신호로 알고 있던 때도 같다. 내가 지운 점은 지워진다(그림판처럼 걸려 있던 것 위에서 그 점만 지운다 — 앞의 것은 옛 앱이 그린 것을
  // 얹었으니 어두운 종이째다: v1.163.0 F1).
  value(await at.mate.api.officeDoodleSave!(MATE, 3, doodle(dots([30, 30, BLUE], [9, 9, INK])), MATE));
  await me.heard();
  const rubbed: OfficePixels = { w: both.pixels!.w, h: both.pixels!.h, data: new Uint8ClampedArray(both.pixels!.data) };
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) rubbed.data.set([0, 0, 0, 0], ((9 * 2 + dy) * rubbed.w + 9 * 2 + dx) * 4);
  assert.deepEqual(await me.sync.drawDoodle(MATE, rubbed, base(both)), { failed: '', over: MATE });
  const erased = me.state().doodles!.get(MATE)!.pixels;
  assert.deepEqual([inkAt(erased, 9, 9), inkAt(erased, 30, 30)], [null, BLUE]);
  assert.equal(await me.sync.eraseDoodle(MATE), '');
  assert.deepEqual([me.state().doodles!.get(MATE)!.version, me.state().doodles!.get(MATE)!.pixels], [6, null]);
  // 지우려는 사이 남이 새로 그렸으면 지우지 않고 그렇게 말한다.
  value(await at.mate.api.officeDoodleSave!(MATE, 6, doodle(dots([5, 5, BLUE])), MATE));
  assert.equal(await me.sync.eraseDoodle(MATE), '그사이 다른 사람이 먼저 그렸어요.');
  await me.heard();
  assert.equal(inkAt(me.state().doodles!.get(MATE)!.pixels, 5, 5), BLUE);
  assert.equal(await me.sync.eraseDoodle(MATE), '낙서는 자리 주인과 그린 사람만 지울 수 있어요.');
  me.sync.dispose();
});

test('그리기(C1): 서버가 또렷한 판 없이 걸었으면(fine: false — 그 서버 글 앞) 그린 사람도 서버와 같게 옛 판만 쥔다', async () => {
  const at = await world(), mine = at.person(ME).api;
  // 메인이 옛 넷 인자로 다시 부른 때와 같다: data 만 걸고 답에 fine: false.
  const me = at.open({ bridge: { saveDoodle: async (who, expected, data) => { const answer = await mine.officeDoodleSave!(who, expected, data, ME); return answer.ok ? { ok: true, value: { ...answer.value, fine: false } } : answer; } } });
  await me.sync.start();
  // 또렷한 판에만 있는 한 점(1 × 1)은 옛 판에서 사라진다 — 그린 사람의 화면에서도 사라져야 남들과 같다.
  const drawn = dots([10, 10, RED]);
  drawn.data.set([0x22, 0x22, 0x22, 255], (100 * drawn.w + 101) * 4);
  assert.deepEqual(await me.sync.drawDoodle(MATE, drawn, { version: 0, pixels: null }), { failed: '', over: null });
  const hung = me.state().doodles!.get(MATE)!;
  assert.deepEqual([hung.version, inkAt(hung.pixels, 10, 10), hung.pixels!.data[(100 * 256 + 101) * 4 + 3], hung.pixels!.data[(100 * 256 + 101) * 4]], [1, RED, 255, 255], '그 점은 흰 바탕(옛 판의 칠한 빈 점)');
  await me.heard();
  assert.deepEqual(me.last().got.doodles, { now: { [MATE]: 1 }, changed: {} }, '방금 건 것을 또 받지 않는다');
  // 다른 사람이 서버에서 읽은 것과 점 하나 다르지 않다.
  const other = at.open();
  await other.sync.start();
  assert.deepEqual(other.state().doodles!.get(MATE)!.pixels, hung.pixels);
  assert.equal(other.state().doodles!.get(MATE)!.dark, hung.dark);
  me.sync.dispose(); other.sync.dispose();
});

test('그리기: 색이 많은 그림도 걸린다 · 두 번 잇달아 부딪히면 서버의 글이다', async () => {
  const at = await world();
  let saves = 0;
  const me = at.open({ bridge: { saveDoodle: async (_who, _expected, data, fine) => { saves++; assert.deepEqual([data!.length, fine!.length], [OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS]); return { ok: false, why: 'conflict', message: '그사이 다른 사람이 먼저 그렸어요.' }; } } });
  await me.sync.start();
  const many = dots(...Array.from({ length: 100 }, (_, n): [number, number, number] => [n, 7, (n * 2) << 16 | 0x30 << 8 | (255 - n)]));
  assert.deepEqual(await me.sync.drawDoodle(MATE, many, { version: 0, pixels: null }), { failed: '그사이 다른 사람이 먼저 그렸어요.', over: null });
  assert.equal(saves, 2, '한 번만 더 한다');
  me.sync.dispose();
});

test('쪽지: 붙이면 바로 보이고 그 책상만 다시 받는다 · 떼기 · 거절의 글은 서버의 것이다', async () => {
  const at = await world(), me = at.open();
  value(await at.owner.api.officeStickyAdd!(OWNER, '00000000-0000-4000-8000-00000000000b', '할 일', 'blue', OWNER));
  await me.sync.start();
  assert.equal(await me.sync.stick(MATE, ' 커피\n고마워요 ', 'pink'), '');
  const [paper] = me.state().stickies!.get(MATE)!;
  assert.deepEqual([paper.by, paper.text, paper.color], [ME, '커피 고마워요', 'pink']);
  await me.heard();
  assert.deepEqual(Object.keys(me.last().got.stickies!.changed), [MATE]);
  assert.equal(me.state().stickies!.get(MATE)![0], paper, '같은 것이 왔으니 그대로 둔다');
  assert.equal(await me.sync.stick(MATE, '둘', 'pink'), '');
  assert.equal(await me.sync.stick(MATE, '셋', 'pink'), '한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.');
  assert.equal(await me.sync.unstick('00000000-0000-4000-8000-00000000000b'), '쪽지는 받은 사람과 붙인 사람만 뗄 수 있어요.');
  assert.deepEqual([await me.sync.unstick(paper.id), me.state().stickies!.get(MATE)!.map((one) => one.text)], ['', ['둘']]);
  assert.equal(await me.sync.unstick(me.state().stickies!.get(MATE)![0].id), '');
  assert.equal(me.state().stickies!.has(MATE), false);
  me.sync.dispose();
});

test('물건: 놓고 옮기고 제자리로 — 상태에 바로 적히고, 서버에도 소수 둘째 자리까지 같은 값이다', async () => {
  const at = await world(), me = at.open();
  await me.sync.start();
  assert.equal(await me.sync.setLoose([MATE, 'mug', 1, 2], { x: 5.126, z: -0.001 }), '');
  const placed = me.state().loose;
  assert.deepEqual(placed, [[MATE, 'mug', 1, 2, 5.13, 0]]);
  await me.heard();
  assert.equal(me.state().loose, placed, '서버의 것이 같은 값이라 객체도 그대로다');
  await me.sync.setLoose([MATE, 'mug', -3, 2], { x: 1, z: 1 });
  await me.sync.setLoose([MATE, 'mug', 1, 2], { x: 7, z: 7 });
  assert.deepEqual(me.state().loose, [[MATE, 'mug', -3, 2, 1, 1], [MATE, 'mug', 1, 2, 7, 7]]);
  await me.sync.setLoose([MATE, 'mug', -3, 2], null);
  assert.deepEqual(me.state().loose, [[MATE, 'mug', 1, 2, 7, 7]]);
  // 자정을 넘긴 뒤 처음 놓았다: 어제의 자리를 이어 쥐지 않는다(무대가 제자리로 돌린 것이 바닥에 다시 나타난다).
  at.clock.time += 86_400_000;
  await me.sync.setLoose([MATE, 'pot', 4, 2], { x: 3, z: 3 });
  assert.deepEqual(me.state().loose, [[MATE, 'pot', 4, 2, 3, 3]]);
  me.sync.dispose();
});

test('무대에 줄 때를 세는 수: 서버의 답을 읽을 때마다 늘고(내용이 그대로여도), 내가 하나를 적은 것으로는 늘지 않는다 · 사본으로 연 동안은 0 이다', async () => {
  const at = await world(), me = at.open();
  assert.equal(me.state().reads, 0);
  await me.sync.start();
  assert.equal(me.state().reads, 1);
  // 남이 하나를 놓았는데(통로의 소식으로만 들었다) 내가 다른 것을 놓았다: 쥔 목록에는 남의 것이 없다 — 무대에 주면 안 되는 목록이다.
  value(await at.mate.api.officeLooseSet!([MATE, 'mug', 1, 2], { x: 5, z: 6 }, MATE));
  await me.sync.setLoose([ME, 'pot', 0, 0], { x: 1, z: 1 });
  assert.deepEqual([me.state().reads, me.state().loose], [1, [[ME, 'pot', 0, 0, 1, 1]]]);
  await me.heard();
  assert.deepEqual([me.state().reads, me.state().loose!.length], [2, 2]);
  const same = me.state().loose;
  await me.heard();
  assert.deepEqual([me.state().reads, me.state().loose === same], [3, true], '답이 그대로여도 무대는 다시 맞춘다(그사이 소식을 놓쳤을 수 있다)');
  me.sync.dispose();
  const again = at.open({ copy: me.sync.copy() });
  const started = again.sync.start();
  assert.deepEqual([again.state().phase, again.state().reads], ['ready', 0]);
  await started;
  assert.equal(again.state().reads, 1);
  again.sync.dispose();
});

test('소식으로만 들은 남의 물건은 한참 뒤 내가 다른 것을 놓아도 그 자리에 있고, 놓친 소식은 다음에 읽을 때 맞는다', async () => {
  const at = await world(), me = at.open(), CUP: OfficeThingKey = [MATE, 'mug', 0, 4], POT: OfficeThingKey = [ME, 'pot', 1, 1];
  await me.sync.start();
  const things = new OfficeThings({ me: () => ME, now: () => at.clock.time, grid: () => ({}) as never, known: () => true, send: () => undefined, save: (of, spot) => { void me.sync.setLoose(of, spot); }, note: () => undefined, hit: () => undefined });
  let reads = me.state().reads;
  const stop = me.sync.subscribe(() => { const state = me.state(); if (state.reads === reads) return; reads = state.reads; things.take(state.loose ?? []); });   // useOfficeThings 의 이음
  const floor = () => things.floor().map(({ of, at: spot }) => [of[1], spot.x, spot.z]).sort();
  things.hear(MATE, { v: 1, k: 'o', of: CUP, a: 'up', t: 0 }); things.hear(MATE, { v: 1, k: 'o', of: CUP, a: 'put', x: 9, z: 9 });
  value(await at.mate.api.officeLooseSet!(CUP, { x: 9, z: 9 }, MATE));
  at.clock.time += 12_000;
  things.grab(POT); things.put(1, 2); await settle();
  assert.deepEqual(floor(), [['mug', 9, 9], ['pot', 1, 2]]);
  await me.heard(); at.clock.time += 12_000;
  // 창을 가린 사이 친구가 제자리에 두고 다시 같은 자리에 놓은 것을, 소식으로는 '제자리'까지만 들었다: 목록의 내용은 그대로다.
  things.hear(MATE, { v: 1, k: 'o', of: CUP, a: 'up', t: 0 }); things.hear(MATE, { v: 1, k: 'o', of: CUP, a: 'home' });
  at.clock.time += 12_000;
  assert.deepEqual(floor(), [['pot', 1, 2]]);
  await me.heard();
  assert.deepEqual(floor(), [['mug', 9, 9], ['pot', 1, 2]]);
  stop(); me.sync.dispose();
});

test('이음새: 무대에는 그 수가 늘 때의 목록만 주고, 내 책상의 쪽지 알림도 서버의 답을 읽은 뒤에 한 번이다', () => {
  const read = (name: string) => readFileSync(new URL(`../src/features/office/${name}`, import.meta.url), 'utf8');
  assert.match(read('useOfficeThings.ts'), /const reads = input\.state\?\.reads \?\? 0, there = loose !== null;\r?\n\s*useEffect\(\(\) => \{ stage\.current\?\.setLoose\(now\.current\.state\?\.loose \?\? null, may\); \}, \[reads, there, may\]\);/);
  assert.match(read('useOfficeSpot.tsx'), /const ready = state\?\.phase === 'ready' && state\.reads > 0 && prefsReady,/);
});

test('안 됐을 때: 까닭마다 쉬운 한 줄이고, 답을 잃으면 서버의 것을 다시 읽는다 · 떠난 뒤에도 줄에 선 것은 끝까지 간다', async () => {
  const at = await world();
  const lost = at.open({ bridge: { addSticky: async (who, id, text, color) => { value(await at.mate.api.officeStickyAdd!(who, id, text, color, MATE)); return { ok: false, why: 'offline', message: '' }; } } });
  await lost.sync.start();
  assert.equal(await lost.sync.stick(OWNER, '답을 잃었다', 'pink'), OFFICE_SYNC_NOTES.errandOffline);
  assert.equal(lost.state().stickies!.has(OWNER), false);
  await lost.pass();
  assert.deepEqual(lost.state().stickies!.get(OWNER)!.map((one) => one.text), ['답을 잃었다'], '다시 읽어 보니 붙어 있다 — 또 붙이지 않는다');
  lost.sync.dispose();
  for (const [why, message, said] of [['sign-in', '', OFFICE_SYNC_NOTES.errandSignIn], ['not-ready', 'x', OFFICE_SYNC_NOTES.errandFailed], ['held', '개발용으로 켠 앱', '개발용으로 켠 앱'], ['refused', '', OFFICE_SYNC_NOTES.errandFailed]] as const) {
    const me = at.open({ bridge: { setLoose: async () => ({ ok: false, why, message }) } });
    await me.sync.start();
    assert.deepEqual([await me.sync.setLoose([MATE, 'mug', 1, 2], { x: 1, z: 1 }), me.state().loose], [said, []], why);
    me.sync.dispose();
  }
  const leaving = at.open();
  await leaving.sync.start();
  const done = Promise.all([leaving.sync.stick(MATE, '가기 전에', 'blue'), leaving.sync.setLoose([ME, 'mug', 1, 2], { x: 2, z: 2 })]);
  leaving.sync.dispose();
  assert.deepEqual(await done, ['', '']);
  const seen = value(await at.mate.api.officeSceneSync!({ scene: 0, pending: [], arts: {}, people: {}, stickies: {}, loose: true }, MATE));
  assert.deepEqual([seen.stickies!.changed[MATE].map((one) => one.text), seen.loose], [['가기 전에'], [[ME, 'mug', 1, 2, 2, 2]]]);
  assert.equal(await leaving.sync.stick(MATE, '떠난 뒤', 'blue'), OFFICE_SYNC_NOTES.errandFailed);
});

test('옛 서버(칸 셋이 없다)와 옛 실행 파일(다리가 없다): 셋 다 null 이거나 그 일만 못 한다 — 사무실은 그대로 열린다', async () => {
  const at = await world();
  const old = at.open({ answer: ({ doodles: _d, stickies: _s, loose: _l, ...rest }) => rest });
  await old.sync.start();
  assert.deepEqual([old.state().phase, old.state().doodles, old.state().stickies, old.state().loose], ['ready', null, null, null]);
  const tries = (sync: OfficeSceneSync) => Promise.all([sync.drawDoodle(MATE, dots([1, 1, RED]), { version: 0, pixels: null }).then((one) => one.failed), sync.eraseDoodle(MATE), sync.stick(MATE, '글', 'pink'), sync.unstick('x'), sync.setLoose([MATE, 'mug', 1, 2], null)]);
  assert.deepEqual(new Set(await tries(old.sync)), new Set([OFFICE_SYNC_NOTES.errandFailed]));
  old.sync.dispose();
  const plain = at.open({ bridge: { saveDoodle: undefined, addSticky: undefined, removeSticky: undefined, setLoose: undefined } });
  await plain.sync.start();
  assert.deepEqual([plain.state().doodles?.size, new Set(await tries(plain.sync))], [0, new Set([OFFICE_SYNC_NOTES.errandFailed])]);
  plain.sync.dispose();
});

test('배포된 v1.161.0 은 새 답에서 모르는 칸만 버리고 나머지를 그대로 읽는다', async () => {
  const at = await world(), answer = value(await at.owner.api.officeSceneSync!({ scene: 0, pending: [], arts: {}, people: {}, doodles: {}, stickies: {}, loose: true }, OWNER));
  const raw = { ...JSON.parse(JSON.stringify(answer)), doodles: { now: { [MATE]: 1 }, changed: { [MATE]: { by: OWNER, at: 'x', data: null } } } }, { doodles, stickies: _s, loose: _l, ...rest } = readOfficeSync(raw)!;
  assert.equal(doodles!.now[MATE], 1);
  assert.deepEqual(readReleasedSync(raw), rest);
});

// ─── 서버 글의 글자 모양 ───

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const titles = read('DEVLOG/migrations/2026-12-15-office-titles.sql'), migration = read('DEVLOG/migrations/2026-12-16-office-desk-fun.sql');
const smoke = read('DEVLOG/verification/2026-12-16-office-desk-fun-smoke.sql'), rollback = read('DEVLOG/verification/2026-12-16-office-desk-fun-rollback.sql');
const code = (text: string) => text.replace(/--[^\n]*/g, '');
const syncOf = (text: string) => { const at = text.indexOf('CREATE OR REPLACE FUNCTION public.office_session_sync('); assert.ok(at >= 0); return text.slice(at, text.indexOf('\nEND $$;', at)); };

test('서버 글: 맞추기의 답에는 칸 셋만 더했고, 되돌리기는 칭호 글의 것 그대로다 — 충돌은 PT409, 거절은 22023 뿐 · publication · 묶음 명령이 없다', () => {
  assert.equal(syncOf(rollback), syncOf(titles));
  const added = syncOf(migration).split('\n').filter((line) => /^ {4}'(doodles|stickies|loose)', CASE WHEN /.test(line));
  assert.equal(added.length, 3);
  assert.equal(added.reduce((text, line) => text.replace(`\n${line}`, ''), syncOf(migration)).replace('public.office_titles_all(),\n', 'public.office_titles_all()\n'), syncOf(titles));
  for (const text of [migration, smoke, rollback]) {
    assert.doesNotMatch(text, /40001|40P01/);
    assert.doesNotMatch(code(text), /^\s*(BEGIN|COMMIT|ROLLBACK);/m, '명시한 묶음을 열지 않는다');
    assert.match(code(text).trimStart(), /^SET LOCAL lock_timeout = '[35]s';/);
    for (const [line] of code(text).matchAll(/\b(?:DELETE FROM|UPDATE) public\.[\s\S]*?;/g)) assert.match(line, /\bWHERE\b/i, line);
  }
  const sql = code(migration);
  assert.doesNotMatch(sql, /publication|\bDROP\b|\bTRUNCATE\b|office_notes|42501/i);
  assert.deepEqual([...new Set([...sql.matchAll(/ERRCODE = '(\w+)'/g)].map((match) => match[1]))].sort(), ['22023', 'PT409']);
  assert.equal((sql.match(/RAISE EXCEPTION/g) ?? []).length, (sql.match(/ERRCODE = /g) ?? []).length, '거절마다 번호가 있다');
  assert.equal((sql.match(/CREATE TRIGGER/g) ?? []).length, 2, '물건에는 신호가 없다');
  for (const name of ['2026-12-16-office-desk-fun-smoke.sql', '2026-12-16-office-desk-fun-rollback.sql', '2026-12-15-office-titles.sql']) assert.ok(migration.includes(name), name);
});
