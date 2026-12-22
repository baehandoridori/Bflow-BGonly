/**
 * 사무실의 칭호(이름 앞에 붙는 작은 색 표) — 맞추는 줄(먼저 바뀌고 안 되면 되돌리기 · 달라진 것이 없으면 같은 객체 · 옛 서버), 이름표(남과 나),
 * 서버 글의 글자 모양, 배포된 앱이 새 답을 그대로 읽는지, 칸에 채우는 보기와 색의 대비.
 * 권한 · 신호 · 다듬기의 규칙은 tests/officeTogetherDatabase.test.ts(진짜 Postgres)와 officeTogetherPreview.test.ts 가 같은 표로 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OFFICE_SYNC_NOTES, OfficeSceneSync } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneBridge, OfficeSceneCopy, OfficeSceneSyncOptions } from '../src/features/office/domain/officeSceneSync.ts';
import { OFFICE_TITLE_IDEAS, OFFICE_TITLE_TONE_NAMES, officeTitlesKept } from '../src/features/office/domain/officeTitles.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';
import { officeMembersFrom } from '../src/features/office/officeOpening.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { OFFICE_TITLE_MAX, OFFICE_TITLE_TONES, officeTitleClean, readOfficeSync } from '../src/shared/officeTogether.ts';
import type { OfficeAnswer, OfficeSyncAnswer, OfficeTitle } from '../src/shared/officeTogether.ts';
import { readOfficeSync as readReleasedSync } from './fixtures/office/released/officeTogether.v1160.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { WorldClock } from './helpers/officeTogetherWorld.ts';

const ME = 'guest-1', MATE = 'owner-1';
const FART: OfficeTitle = { text: '방구대장', tone: 3 }, BOSS: OfficeTitle = { text: '마감의 신', tone: 4 };
type Titles = Record<string, OfficeTitle> | null;

/** 맞추기의 답 한 벌(배치 하나와 두 사람). */
const answerWith = (titles?: Titles): OfficeSyncAnswer => ({
  access: { allowed: true, owner: false, people: [MATE, ME], live: true, version: 1, savedAt: '2026-12-15T01:00:00.000Z', canSave: true } as never,
  scene: { version: 1, format: 1, savedAt: '2026-12-15T01:00:00.000Z', mine: false, layout: DEFAULT_OFFICE_LAYOUT },
  arts: { now: {}, changed: [] }, people: { now: { [MATE]: [1, 0] }, desks: { [MATE]: { items: [] } }, avatars: {} }, chat: null,
  ...(titles === undefined ? {} : { titles }),
});
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done)); };

/** 손님 한 사람의 맞추는 줄과, 손으로 답하는 서버. */
function open(options: Partial<OfficeSceneSyncOptions> = {}) {
  const clock = new WorldClock(), world = { titles: { [MATE]: BOSS } as Titles | undefined, reads: 0, saves: [] as [string, OfficeTitle | null][] };
  /** 저장의 답을 쥐고 있는 손잡이(차례대로). */
  const replies: ((answer: OfficeAnswer<Record<string, OfficeTitle>>) => void)[] = [];
  const bridge: OfficeSceneBridge = {
    sync: async () => { world.reads++; return { ok: true, value: structuredClone(answerWith(world.titles)) }; },
    saveScene: async () => { throw new Error('손님은 배치를 보내지 않는다'); }, saveMe: async () => ({ ok: true, value: { version: 1 } }),
    saveTitle: (userId, title) => { world.saves.push([userId, title]); return new Promise((done) => { replies.push(done); }); },
    readFile: async () => null, writeFile: async () => undefined, keepOther: async () => true, localSavedAt: async () => null,
  };
  const sync = new OfficeSceneSync({
    bridge, clock, me: ME, owner: false, canSave: true, opened: { stored: false, writable: true, known: true }, lines: new Map(),
    host: { scene: () => ({ layout: DEFAULT_OFFICE_LAYOUT, arts: [] }), me: () => ({ desk: { items: [] }, avatar: null }), applyScene: async () => undefined, applyMe: async () => undefined, editing: () => false },
    ...options,
  });
  const look = (id: string) => sync.getState().titles?.get(id)?.text ?? null;
  /** 시계를 그만큼 보낸다(신호를 모았다 읽는 시간). */
  const pass = async (ms: number) => { for (const until = clock.time + ms; ;) { const next = clock.take(until); if (!next) { clock.time = until; break; } clock.time = Math.max(clock.time, next.at); next.run(); await settle(); } await settle(); };
  return { sync, world, replies, look, pass };
}

test('맞추기: 답마다 칭호 전부를 바꾸되, 달라진 것이 없으면 같은 객체다 · 칸이 없는 답(옛 서버)이면 null 이고 정할 수도 없다', async () => {
  const { sync, world, look, pass } = open();
  assert.equal(sync.getState().titles, null, '묻기 전에는 모른다');
  await sync.start();
  const first = sync.getState(), people = first.people;
  assert.deepEqual([look(MATE), look(ME)], ['마감의 신', null]);
  sync.signal(); await pass(6_000);
  assert.equal(world.reads, 2);
  assert.equal(sync.getState(), first, '같은 답이면 화면에 알릴 것이 없다');
  world.titles = { [MATE]: BOSS, [ME]: FART };
  sync.signal(); await pass(6_000);
  assert.deepEqual([look(MATE), look(ME)], ['마감의 신', '방구대장']);
  assert.equal(sync.getState().titles!.get(MATE), first.titles!.get(MATE), '그대로인 사람의 것은 그 객체 그대로');
  assert.equal(sync.getState().people, people, '칭호만 바뀌었으면 다른 칸은 그대로다');
  world.titles = undefined;
  sync.signal(); await pass(6_000);
  assert.equal(sync.getState().titles, null);
  assert.equal(await sync.setTitle(ME, FART), OFFICE_SYNC_NOTES.titleFailed);
  assert.equal(world.saves.length, 0);
  sync.dispose();
});

test('정하기: 화면이 먼저 바뀌고, 안 되면 되돌리고 까닭 한 줄을 준다 · 잇달아 정하면 차례대로 하나씩 · 떼기', async () => {
  const { sync, world, replies, look, pass } = open();
  await sync.start();
  const before = sync.getState().titles;
  const refused = sync.setTitle(MATE, FART);
  assert.equal(look(MATE), '방구대장', '저장하기 전에 먼저 보인다');
  await settle();
  replies.shift()!({ ok: false, why: 'refused', message: '칭호는 자기 것만 정할 수 있어요.' });
  assert.equal(await refused, '칭호는 자기 것만 정할 수 있어요.');
  assert.deepEqual([...sync.getState().titles!], [...before!], '되돌아왔다');

  const one = sync.setTitle(ME, FART), two = sync.setTitle(MATE, null);
  await settle();
  assert.deepEqual([look(ME), look(MATE), world.saves.length], ['방구대장', null, 2], '둘째는 첫째의 답을 기다린다');
  // 첫째의 답에는 둘째가 아직 없다 — 화면은 그래도 뒤로 가지 않는다.
  replies.shift()!({ ok: true, value: { [MATE]: BOSS, [ME]: FART } });
  assert.equal(await one, '');
  await settle();
  assert.deepEqual([look(ME), look(MATE), world.saves.length], ['방구대장', null, 3]);
  replies.shift()!({ ok: true, value: { [ME]: FART } });
  assert.equal(await two, '');
  assert.deepEqual([look(ME), look(MATE)], ['방구대장', null]);

  // 답을 잃었다: 되돌리고, 서버의 것을 한 번 다시 읽는다(저장은 되었을 수 있다).
  world.titles = { [ME]: BOSS };
  const lost = sync.setTitle(ME, BOSS), { reads } = world;
  await settle();
  replies.shift()!({ ok: false, why: 'offline', message: '' });
  assert.equal(await lost, OFFICE_SYNC_NOTES.titleOffline);
  assert.equal(look(ME), '방구대장');
  await pass(6_000);
  assert.deepEqual([look(ME), world.reads], ['마감의 신', reads + 1]);
  sync.dispose();
});

test('정하고 바로 떠나도 끝까지 보내고, 다시 열면 마지막에 본 칭호로 시작한다(파일에는 적지 않는다)', async () => {
  const { sync, world, replies } = open();
  await sync.start();
  const done = sync.setTitle(ME, FART);
  sync.dispose();
  const copy: OfficeSceneCopy = sync.copy();
  await settle();
  assert.deepEqual(world.saves, [[ME, FART]]);
  replies.shift()!({ ok: true, value: { [ME]: FART } });
  assert.equal(await done, '');
  assert.equal(open({ copy }).look(ME), '방구대장');
  assert.equal(open({ copy, owner: true, canSave: false }).sync.getState().titles, null, '개발 실행의 주인은 함께 보는 것을 쓰지 않는다');
});

test('같은 것인지 보기와 무대에 줄 사람들', () => {
  const was = new Map([[ME, FART], [MATE, BOSS]]);
  assert.equal(officeTitlesKept(was, new Map([[MATE, { ...BOSS }], [ME, { ...FART }]])), was);
  const next = officeTitlesKept(was, new Map([[ME, { ...FART, tone: 0 }], [MATE, { ...BOSS }]]))!;
  assert.deepEqual([next === was, next.get(MATE) === BOSS, next.get(ME)!.tone], [false, true, 0]);
  assert.equal(officeTitlesKept(was, null), null);
  const users = [{ id: ME, name: '허혜원' }, { id: MATE, name: '배한솔' }];
  assert.deepEqual(officeMembersFrom([ME, MATE], users, new Map(), ME, was).map(({ name, title }) => [name, title]), [['배한솔', BOSS]]);
  assert.deepEqual(officeMembersFrom([ME, MATE], users, new Map(), ME).map(({ title }) => title), [null]);
});

// ─── 이름표 ───

const member = (id: string, name: string, title: OfficeTitle | null = null): OfficeMember => ({ id, name, desk: null, avatar: null, title });
const tags = (run: OfficeStageRun) => run.texts('office-person-name').filter((one) => one.shown).map((one) => one.text);
const rest = (run: OfficeStageRun) => { run.frames(600); assert.equal(run.asks(), false, '무대는 다시 쉰다'); };

test('이름표: 칭호는 이름 앞에 붙고, 칭호만 바뀌어도 글이 바뀌며, 없으면 예전의 이름표 그대로다 — 무대는 한 장 그리고 쉰다', async () => {
  const run = await runOfficeStage({ myId: 'u1', members: [member('u2', '장삐쭈')] }, DEFAULT_OFFICE_LAYOUT);
  const { x, z } = run.dev.stats().me;
  run.stage.applyLive({ t: 'here', people: [{ s: 'aaaaaaaa', u: 'u2', at: { v: 1, x: x + 1, z, k: 's', d: 'D' } }] });
  run.frames(2); rest(run);
  assert.deepEqual([tags(run), run.texts('office-title')], [['장삐쭈'], []]);
  run.stage.setMembers([member('u2', '장삐쭈', FART)]);
  run.frames(2);
  assert.deepEqual([tags(run), run.texts('office-title').map((one) => one.text)], [['방구대장장삐쭈'], ['방구대장']]);
  assert.deepEqual(run.texts('office-person-name--titled').length, 1);
  assert.equal(run.dev.stats().people[0].name, '장삐쭈', '이름은 이름 그대로다');
  rest(run);
  // 같은 칭호가 새 객체로 와도 할 일이 없다.
  run.stage.setMembers([member('u2', '장삐쭈', { ...FART })]);
  assert.equal(run.asks(), false);
  run.stage.setMembers([member('u2', '장삐쭈')]);
  run.frames(2);
  assert.deepEqual([tags(run), run.texts('office-person-name--titled').length], [['장삐쭈'], 0]);
  rest(run);
  run.stage.dispose();
});

test('내 머리 위: 칭호를 정했을 때만 이름표가 뜨고, 걸으면 따라오고, 떼면 사라진다', async () => {
  const run = await runOfficeStage({ myId: 'u1', members: [], nameOf: (id) => (id === 'u1' ? '배한솔' : null) }, DEFAULT_OFFICE_LAYOUT);
  rest(run);
  assert.deepEqual([run.texts('office-people'), tags(run)], [[], []], '없으면 화면에 더한 것도 없다');
  run.stage.setMyTitle(FART);
  run.frames(2);
  assert.deepEqual(tags(run), ['방구대장배한솔']);
  const { at } = run.texts('office-person-name')[0];
  rest(run);
  run.key('keydown', { code: 'KeyD' }); run.frames(60); run.key('keyup', { code: 'KeyD' });
  rest(run);
  assert.notEqual(run.texts('office-person-name')[0].at, at);
  run.stage.setMyTitle(null);
  run.frames(2);
  assert.deepEqual(tags(run), []);
  rest(run);
  run.stage.dispose();
});

test('내 이름 앞의 접두사와 위의 도전과제 칭호는 각각 바꾸고 뗄 수 있다', async () => {
  const badge = { title: '승부사', look: 0 } as const;
  const run = await runOfficeStage({ myId: 'u1', userName: '한솔', myTitle: FART, myBadge: badge }, DEFAULT_OFFICE_LAYOUT);
  try {
    assert.deepEqual(tags(run), ['승부사방구대장한솔']);
    assert.equal(run.texts('office-person-name--record').length, 1);
    assert.equal(run.texts('or-title')[0].text, '승부사');
    assert.equal(run.texts('office-titled')[0].text, '방구대장한솔');
    assert.equal(run.texts('office-title')[0].text, '방구대장');
    // 무대 모형은 만든 요소를 모두 기록한다. 글이 같아도 모양만 바뀌면 딱 한 번 다시 만든다.
    run.stage.setMyTitle(FART, { ...badge, look: 2 }); run.frames(3);
    assert.equal(run.texts('or-title').length, 2);
    run.stage.setMyTitle(FART, { ...badge, look: 2 }); run.frames(2);
    assert.equal(run.texts('or-title').length, 2);
    run.stage.setMyTitle(null, badge); run.frames(2);
    assert.deepEqual(tags(run), ['승부사한솔']);
    run.stage.setMyTitle(BOSS, badge); run.frames(2);
    assert.deepEqual(tags(run), ['승부사마감의 신한솔']);
    run.stage.setMyTitle(BOSS, null); run.frames(2);
    assert.deepEqual(tags(run), ['마감의 신한솔']);
    assert.equal(run.texts('office-person-name--record').length, 0);
    run.stage.setMyTitle(null); run.frames(2);
    assert.deepEqual(tags(run), []);
  } finally { run.stage.dispose(); }
});

test('동료가 서 있는 동안에도 접속 정보에서 칭호 변경과 해제를 읽고 접두사는 그대로 둔다', async () => {
  const run = await runOfficeStage({ myId: 'u1', members: [member('u2', '동료', BOSS)] }, DEFAULT_OFFICE_LAYOUT);
  try {
    const { x, z } = run.dev.stats().me;
    const person = { s:'aaaaaaaa', u:'u2', at:{ v:1, x:x+1, z, k:'s', d:'D' } } as const;
    const here = (b?: string) => {
      run.stage.applyLive({ t:'here', people:[{ ...person, b }] }); run.frames(2);
      return tags(run);
    };
    assert.deepEqual(here('win.1'), ['승부사마감의 신동료']);
    assert.deepEqual(here('chess.2'), ['세 수 앞을 보는마감의 신동료']);
    assert.deepEqual(here('bogus.2'), ['마감의 신동료']);
    assert.deepEqual(here('win.0'), ['승부사마감의 신동료']);
    assert.deepEqual(here(), ['마감의 신동료']);
    // 같은 계정의 접속 두 개 중 실제로 그리는 접속의 칭호가 보인다.
    run.stage.applyLive({ t:'here', people:[{...person, b:'win.1'}, {...person, s:'bbbbbbbb', b:'chess.2'}] }); run.frames(2);
    assert.deepEqual(tags(run), ['세 수 앞을 보는마감의 신동료']);
    run.stage.applyLive({ t:'move', s:person.s, move:{ ...person.at, d:'L' } }); run.frames(2);
    assert.deepEqual(tags(run), ['승부사마감의 신동료']);
    run.stage.applyLive({ t:'here', people:[] }); run.frames(2);
    assert.deepEqual(tags(run), []);
    assert.deepEqual(here(), ['마감의 신동료']);
  } finally { run.stage.dispose(); }
});

test('보드게임 모집과 상태는 칭호 위에 남고 얼음땡이 끝나면 원래 이름표가 돌아온다', async () => {
  const run = await runOfficeStage({ myId:'u1', userName:'한솔', myTitle:FART, myBadge:{title:'승부사', look:1} }, DEFAULT_OFFICE_LAYOUT);
  try {
    const labels = new Map([['u1','체스 대기 중']]);
    const invite = { id:'chess', host:'u1', title:'두실 분', game:'체스', count:1, max:2, mine:true };
    run.stage.setBoardPlayers(labels, new Map([['u1',invite]]), () => {}); run.frames(2);
    assert.deepEqual(tags(run), ['두실 분체스 파티 구함 (1/2)모집 중승부사방구대장한솔']);
    run.stage.setBoardPlayers(labels, new Map(), () => {}); run.frames(2);
    assert.deepEqual(tags(run), ['체스 대기 중승부사방구대장한솔']);
    run.stage.setBoardPlayers(new Map(), new Map(), () => {});
    run.stage.setFreezePlayers(['u1']); run.frames(2);
    assert.deepEqual(tags(run), ['얼음땡 플레이 중한솔']);
    run.stage.setFreezePlayers([]); run.frames(2);
    assert.deepEqual(tags(run), ['승부사방구대장한솔']);
  } finally { run.stage.dispose(); }
});

/** 떠 있는 글들의 네모(글자 하나 12 x 20). */
const boxes = (run: OfficeStageRun, className: string) => run.texts(className).filter((one) => one.shown).map(({ text, at }) => {
  const [, x, y] = /^translate\((-?\d+)px, (-?\d+)px\)/.exec(at)!.map(Number);
  return { text, x, y, w: text.length * 12, h: 20 };
});
test('말풍선은 칭호와 이름이 들어간 전체 높이만큼 올라가고 칭호는 대화 뒤에도 남는다', async () => {
  const run = await runOfficeStage({ myId: 'u1', userName: '한솔' }, DEFAULT_OFFICE_LAYOUT);
  try {
    run.page.letters = { w: 10, h: 40 };
    run.stage.setMyTitle(FART, { title: '승부사', look: 2 });
    run.frames(2);
    const tag = boxes(run, 'office-person-name')[0];
    run.stage.sayOf('u1', '안녕하세요'); run.frames(2);
    const speech = boxes(run, 'office-bubble')[0];
    assert.equal(speech.text, '안녕하세요');
    assert.equal(tag.y - 40 - speech.y, 4);
    run.frames(360);
    assert.deepEqual(boxes(run, 'office-bubble'), []);
    assert.deepEqual(tags(run), ['승부사방구대장한솔']);
  } finally { run.stage.dispose(); }
});

const covered = (run: OfficeStageRun) => {
  const all = [...boxes(run, 'office-person-name'), ...boxes(run, 'office-bubble')];
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y > b.y - b.h && a.y - a.h < b.y).map((b) => `${a.text} x ${b.text}`));
};

test('긴 칭호 곁의 말: 내 짧은 말도 앞사람의 말도 이름표를 덮지 않고, 말이 떴다고 이름표가 움직이지 않는다', async () => {
  const LONG: OfficeTitle = { text: '커피 중독자 모임 회장', tone: 1 };
  const run = await runOfficeStage({ myId: 'u1', members: [member('u2', '장삐쭈', LONG), member('u3', '허혜원')], nameOf: (id) => (id === 'u1' ? '배한솔' : null) }, DEFAULT_OFFICE_LAYOUT);
  run.page.letters = { w: 12, h: 20 };
  run.dev.place(6.2, 8.5, 'R');
  const stand = (...at: Array<[u: string, x: number, z: number]>) => { run.stage.applyLive({ t: 'here', people: at.map(([u, x, z]) => ({ s: u.padEnd(8, '0'), u, at: { v: 1, x, z, k: 's', d: 'D' } })) }); run.frames(60); };
  const say = (text: string) => boxes(run, 'office-bubble').find((one) => one.text === text);
  // 칭호가 없는 나 · 칭호를 단 나
  for (const mine of [null, FART]) {
    run.stage.setMyTitle(mine);
    stand(['u2', 7.2, 8.5]);
    assert.equal(run.stage.fart(), true);
    run.frames(3);
    assert.ok(say('뿡~'));
    assert.deepEqual(covered(run), []);
    run.frames(600);
  }
  // 앞에 선 허혜원이 말하고, 대각선 뒤에 긴 칭호가 있다
  run.stage.setMyTitle(null);
  run.dev.place(12, 8.5, 'L');
  stand(['u2', 6.6, 7.9], ['u3', 5.8, 8.5]);
  const still = boxes(run, 'office-person-name');
  run.stage.sayOf('u3', '점심 뭐 먹어요?'); run.frames(2);
  assert.deepEqual([covered(run), boxes(run, 'office-person-name')], [[], still]);
  // 뒤에 선 사람만 말하면 제 이름표 바로 위다: 있지도 않은 자리를 비워 두지 않는다
  run.frames(600);
  run.stage.sayOf('u2', '저도요'); run.frames(2);
  const own = boxes(run, 'office-person-name').find((one) => one.text.endsWith('장삐쭈'))!;
  assert.equal(own.y - own.h - say('저도요')!.y, 4);
  run.stage.dispose();
});

// ─── 서버 글과 옛 앱 ───

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const before = read('DEVLOG/migrations/2026-12-14-office-together.sql'), migration = read('DEVLOG/migrations/2026-12-15-office-titles.sql');
const smoke = read('DEVLOG/verification/2026-12-15-office-titles-smoke.sql'), rollback = read('DEVLOG/verification/2026-12-15-office-titles-rollback.sql');
const code = (text: string) => text.replace(/--[^\n]*/g, '');
const syncOf = (text: string) => { const at = text.indexOf('CREATE OR REPLACE FUNCTION public.office_session_sync('); assert.ok(at >= 0); return text.slice(at, text.indexOf('\nEND $$;', at)); };

test('서버 글: 맞추기의 답에는 칭호 칸 하나만 더했고, 되돌리기는 앞 글의 것 그대로다 — 충돌 번호 · publication · 묶음 명령이 없다', () => {
  assert.equal(syncOf(rollback), syncOf(before));
  assert.equal(syncOf(migration).replace(/,\s*'titles', public\.office_titles_all\(\)/, ''), syncOf(before));
  for (const text of [migration, smoke, rollback]) {
    assert.doesNotMatch(text, /40001|40P01/);
    assert.doesNotMatch(code(text), /^\s*(BEGIN|COMMIT|ROLLBACK);/m, '명시한 묶음을 열지 않는다');
    assert.match(text, /SET LOCAL lock_timeout = '[35]s';/);
  }
  const sql = code(migration);
  assert.doesNotMatch(sql, /publication|\bDROP TABLE\b|\bTRUNCATE\b|office_notes/i);
  assert.deepEqual([...sql.matchAll(/ERRCODE = '(\w+)'/g)].every((match) => ['22023', '42501'].includes(match[1])), true);
  assert.match(sql, /ALTER TABLE public\.office_titles ENABLE ROW LEVEL SECURITY;/);
  // 조건 없는 지우기 · 고치기는 운영에서 막힌다.
  for (const text of [sql, code(smoke), code(rollback)]) for (const [line] of text.matchAll(/\b(?:DELETE FROM|UPDATE) public\.[\s\S]*?;/g)) assert.match(line, /\bWHERE\b/i, line);
  for (const name of ['2026-12-15-office-titles-smoke.sql', '2026-12-15-office-titles-rollback.sql']) assert.ok(migration.includes(name), name);
});

test('배포된 v1.160.0 은 새 답에서 모르는 칸만 버리고 나머지를 그대로 읽는다', () => {
  const answer = JSON.parse(JSON.stringify({ ...answerWith({ [ME]: FART }), access: { allowed: true, owner: false, people: [MATE, ME], live: true, version: 1, savedAt: null } }));
  // (낙서 · 쪽지 · 나간 물건은 v1.162.0 의 칸이다 — 없는 답이면 null 로 읽힌다)
  const { titles, doodles, stickies, loose, ...rest } = readOfficeSync(answer)!;
  assert.deepEqual([doodles, stickies, loose], [null, null, null]);
  assert.deepEqual(titles, { [ME]: FART });
  assert.deepEqual(readReleasedSync(answer), rest);
});

// ─── 칸과 색 ───

test('보기는 규칙 안의 글이고 여섯 색의 이름이 다 있다 · 색마다 글의 대비가 4.5 이상이다(밝은 · 어두운 화면)', () => {
  assert.equal(OFFICE_TITLE_TONE_NAMES.length, OFFICE_TITLE_TONES);
  for (const { text, tone } of OFFICE_TITLE_IDEAS) assert.deepEqual([officeTitleClean(text), [...text].length <= OFFICE_TITLE_MAX, tone >= 0 && tone < OFFICE_TITLE_TONES], [text, true, true]);
  const css = read('src/features/office/office-live.css'), light = (rgb: string) => rgb.split(' ').map((n) => Number(n) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const pairs = [...css.matchAll(/^(\[data-color-mode="light"\] )?:is\(\.office-title, \.office-title-sw\)\[data-tone="(\d)"\] \{ --office-title-bg:([\d ]+); --office-title-ink:([\d ]+); \}/gm)];
  assert.deepEqual(pairs.map((pair) => `${pair[1] ? 'light' : 'dark'} ${pair[2]}`), ['dark', 'light'].flatMap((mode) => OFFICE_TITLE_TONE_NAMES.map((_, at) => `${mode} ${at}`)));
  for (const [line, , , bg, ink] of pairs) { const [a, b] = [light(bg), light(ink)]; assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, line); }
});
