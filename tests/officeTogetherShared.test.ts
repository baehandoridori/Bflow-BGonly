/**
 * 사무실 '같이 있기'의 공용 규격(src/shared/officeTogether.ts · officeLive.ts): 서버의 답과 이 PC 의 파일을 읽는 법, 내용의 표식, 채팅 글 다듬기.
 * 서버의 진짜 답이 이 읽는 함수를 그대로 지나는지는 tests/officeTogetherDatabase.test.ts 가 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  OFFICE_ACCESS_CLOSED, OFFICE_CHAT_MAX, OFFICE_SCENE_FORMAT, OFFICE_SYNC_PENDING_MAX, emptyOfficeSyncFile, officeChatClean, officeMark, officeSyncFileName,
  readOfficeAccess, readOfficeChatLine, readOfficeChatPage, readOfficePersonDesk, readOfficeSceneSaved, readOfficeSync, readOfficeSyncFile,
} from '../src/shared/officeTogether.ts';
import { OFFICE_LIVE_V } from '../src/shared/officeLive.ts';
import {
  OFFICE_DOOR_LEAVES, OFFICE_FLOOR_PATTERN_KINDS, OFFICE_WALL_ITEM_KINDS, OFFICE_WALL_SKIN_KINDS, OFFICE_WINDOW_FORMS, officeLayoutFileName, parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';

const source = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const fixture = (name: string) => JSON.parse(source(`tests/fixtures/office/${name}`));
/** 서버의 JSONB 처럼: 같은 내용이지만 모든 객체의 칸 순서가 다르다(길이 · 글자 차례). */
const asJsonb = (value: any): any => (Array.isArray(value) ? value.map(asJsonb)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((key) => [key, asJsonb(value[key])])) : value);

// ─── 내용의 표식 ───

test('표식: 서버(JSONB)를 다녀온 배치와 이 PC 의 배치가 같은 표식이다 · 한 군데라도 다르면 다르다', () => {
  for (const name of ['layout-split-rooms-2026-12.json', 'layout-desks-2026-12-11.json']) {
    const { layout } = parseOfficeSavedLayout(fixture(name))!;
    const back = asJsonb(JSON.parse(JSON.stringify(layout)));
    assert.notEqual(JSON.stringify(back), JSON.stringify(layout), '칸의 순서가 실제로 달라야 뜻이 있는 검사다');
    assert.equal(officeMark(back), officeMark(layout), name);
    const marks = new Set([officeMark(layout)]);
    for (const [index, prop] of layout.props.entries()) {
      marks.add(officeMark({ ...layout, props: layout.props.map((item, at) => (at === index ? { ...item, x: item.x + 0.5 } : item)) }));
      marks.add(officeMark({ ...layout, props: layout.props.filter((item) => item !== prop) }));
    }
    assert.equal(marks.size, 1 + layout.props.length * 2, name);
  }
});

test('표식: 없는 칸(undefined)과 칸의 순서는 무시하고, 배열의 순서와 null · 빈 글 · 0 은 가린다', () => {
  assert.equal(officeMark({ a: 1, b: { c: [1, 2], d: 'x' } }), officeMark({ b: { d: 'x', c: [1, 2], e: undefined }, a: 1, z: undefined }));
  const different = [undefined, null, '', 0, false, [], {}, [null], [0], { a: null }, { a: '' }, { a: 0 }, { a: [1, 2] }, { a: [2, 1] }, { a: { b: 1 } }, { ab: 1 }, 'A', 'B'];
  assert.equal(new Set(different.map(officeMark)).size, different.length);
  for (const value of different) assert.match(officeMark(value), /^[0-9a-f]{14}$/);
});

test('표식: 셈하는 법이 바뀌지 않는다 — 이 값은 모든 PC 의 맞춤 표에 적혀 있다(바꾸면 모두가 한 번씩 다시 묻는다)', () => {
  // 기대하는 값은 따로 만든 cyrb53(알려진 값 'a' → 7929297801672961 로 확인)에 '열쇠를 정렬한 빈칸 없는 JSON'을 넣어 얻었다.
  assert.deepEqual([officeMark(null), officeMark({ b: 2, a: [1, '가😀'] }), officeMark({ version: 1, rooms: [{ id: 'r1', x: -0.5 }] })], ['15e0da69fcb93a', '0a71606b42fb1a', '1b7167a0053fed']);
});

// ─── 배치의 세대 ───

test('배치의 세대: 배치의 칸과 종류의 목록이 OFFICE_SCENE_FORMAT 과 함께 묶여 있다 — 여기가 실패하면 그 수를 하나 올리고 목록을 고친다', () => {
  // 더 낮은 세대의 앱은 서버에 저장하지 못한다: 모르는 칸(버린다) · 모르는 벽붙이 종류(배치를 통째로 거절한다)를 잃은 배치로 덮지 않게.
  // 가구 종류(props.kind)는 여기 없다: 모르는 가구는 지우지 않고 지니기 때문이다(domain/officeDeco.ts 의 sanitizeOfficeDeco).
  const text = source('src/shared/officeLayout.ts');
  const fields = (name: string) => {
    const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\}\\n`).exec(text)![1].replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    return [...body.matchAll(/(?:^|[;{\n])\s*(\w+)\??:/g)].map((match) => match[1]).join(' ');
  };
  assert.deepEqual({
    format: OFFICE_SCENE_FORMAT,
    fields: Object.fromEntries(['OfficeLayout', 'OfficeRoom', 'OfficeRect', 'OfficeFloorPattern', 'OfficeWallItem', 'OfficeWallSkin', 'OfficeProp', 'OfficeSeatTag', 'OfficeSpawn'].map((name) => [name, fields(name)])),
    kinds: { room: /export type OfficeRoomKind = ([^;]+);/.exec(text)![1], floor: OFFICE_FLOOR_PATTERN_KINDS.join(' '), wall: OFFICE_WALL_ITEM_KINDS.join(' '), leaf: OFFICE_DOOR_LEAVES.join(' '), form: OFFICE_WINDOW_FORMS.join(' '), skin: OFFICE_WALL_SKIN_KINDS.join(' ') },
  }, {
    format: 1,
    fields: {
      OfficeLayout: 'version rooms wallItems props spawn wallSkins', OfficeRoom: 'id name rects floor wall pattern kind', OfficeRect: 'x z w d', OfficeFloorPattern: 'kind second size art',
      OfficeWallItem: 'id kind side line from to y0 y1 leaf form blind', OfficeWallSkin: 'dir line from to kind dim blind', OfficeProp: 'id kind x z rot tint look seat', OfficeSeatTag: 'name owner', OfficeSpawn: 'x z dir',
    },
    kinds: { room: "'terrace'", floor: 'wood plain check tile mosaic herringbone carpet deck paver art', wall: 'door terrace window whiteboard notice calendar', leaf: 'wood glass frost', form: 'wide full', skin: 'glass frost rail' },
  });
});

// ─── 출입 ───

const ACCESS = { allowed: true, owner: false, live: true, room: 'f'.repeat(32), version: 3, savedAt: '2026-12-14T10:00:00+00:00', people: ['alice', 'owner'] };
const CLOSED = { allowed: false, owner: false, live: false, version: 0, savedAt: null, people: [], room: '' };

test('출입: 명단 밖의 답도 어긋난 답도 닫힘이다 — 반쯤 열린 값은 없다', () => {
  assert.deepEqual(readOfficeAccess(ACCESS), ACCESS);
  assert.deepEqual(readOfficeAccess({ ...ACCESS, version: 0, savedAt: null, extra: 1 }), { ...ACCESS, version: 0, savedAt: null });
  assert.deepEqual(readOfficeAccess({ allowed: false }), CLOSED);
  for (const broken of [null, undefined, 'yes', [], {}, { ...ACCESS, allowed: 'true' }, { ...ACCESS, allowed: 1 }, { ...ACCESS, owner: undefined }, { ...ACCESS, live: 'on' }, { ...ACCESS, room: null },
    { ...ACCESS, version: -1 }, { ...ACCESS, version: 1.5 }, { ...ACCESS, version: '3' }, { ...ACCESS, savedAt: 5 }, { ...ACCESS, people: null }]) {
    assert.deepEqual(readOfficeAccess(broken), CLOSED, JSON.stringify(broken));
  }
  assert.deepEqual(readOfficeAccess({ ...ACCESS, people: ['alice', 3, null, 'bob'] }).people, ['alice', 'bob']);
  assert.equal(readOfficeAccess({ ...ACCESS, people: Array.from({ length: 999 }, (_, n) => `u${n}`) }).people.length, 200);
  // 닫힌 값은 화면 여러 곳이 같이 쓴다: 고쳐 써지지 않는다.
  assert.throws(() => { (OFFICE_ACCESS_CLOSED as { allowed: boolean }).allowed = true; }, TypeError);
  assert.throws(() => { (OFFICE_ACCESS_CLOSED.people as string[]).push('x'); }, TypeError);
  assert.deepEqual(OFFICE_ACCESS_CLOSED, { allowed: false, owner: false, live: false, canSave: false, version: 0, savedAt: null, people: [] });
});

// ─── 함께 보는 사무실 ───

const SYNC = {
  access: ACCESS,
  scene: { version: 3, format: 1, savedAt: ACCESS.savedAt, mine: true, layout: { any: 'thing' } },
  arts: { now: { 'art-s11-1': 2, 'art-f11-2': 3 }, changed: [{ id: 'art-f11-2', data: 'AAAA' }] },
  people: { now: { alice: [2, 1], owner: [0, 4] }, desks: { alice: null }, avatars: { owner: { D: 'x' } } },
  chat: { day: '2026-12-14', lines: [{ id: 7, clientId: 'c', userId: 'alice', name: '앨리스', body: '안녕', at: ACCESS.savedAt }] },
  titles: { alice: { text: '방구대장', tone: 1 } },
  // v1.162.0 의 칸 셋. 없는 답(옛 서버)은 null 이다 — 자세한 읽기는 tests/officeDeskFunShared.test.ts.
  doodles: null, stickies: null, loose: null,
};

test('읽기의 답: 그대로 읽히고, 번호만 온 답에는 배치 칸이 없으며, 배치가 아직 없으면 번호 0 이다', () => {
  assert.deepEqual(readOfficeSync(SYNC), SYNC);
  const { layout: _layout, ...bare } = SYNC.scene;
  const same = readOfficeSync({ ...SYNC, scene: bare, chat: null })!;
  assert.deepEqual([same.scene, same.chat], [bare, null]);
  assert.equal('layout' in same.scene, false, "'배치가 안 왔다'와 '배치가 비었다'를 가를 수 있어야 한다");
  assert.equal(readOfficeSync({ ...SYNC, titles: undefined })!.titles, null, '칭호 칸이 없는 답(옛 서버)');
  // 배치 안의 잘못은 여기서 판단하지 않는다: 온 그대로 두고 쓰는 쪽이 검사한다(null 도 '왔다').
  assert.equal('layout' in readOfficeSync({ ...SYNC, scene: { ...bare, layout: null } })!.scene, true);
  assert.deepEqual(readOfficeSync({ ...SYNC, scene: { version: 0 } })!.scene, { version: 0, format: 0, savedAt: null, mine: false });
  // 읽는 사이에 명단에서 빠졌다: 답 전체를 버리지 않고 닫힌 출입을 알려 준다.
  assert.equal(readOfficeSync({ ...SYNC, access: { allowed: false } })!.access.allowed, false);
});

test('읽기의 답: 번호의 목록이 한 줄이라도 어긋나면 통째로 버린다(빼고 읽으면 받는 쪽이 있는 그림을 지운다) · 채팅만 어긋나면 채팅만 버린다', () => {
  const broken: unknown[] = [null, [], {}, { ...SYNC, access: null }, { ...SYNC, scene: null }, { ...SYNC, arts: [] }, { ...SYNC, people: 'x' },
    { ...SYNC, scene: { ...SYNC.scene, version: '3' } }, { ...SYNC, scene: { ...SYNC.scene, mine: 1 } }, { ...SYNC, scene: { ...SYNC.scene, savedAt: null } }, { ...SYNC, scene: { version: 3 } },
    { ...SYNC, arts: { ...SYNC.arts, now: { 'art-s11-1': '2' } } }, { ...SYNC, arts: { ...SYNC.arts, now: null } }, { ...SYNC, arts: { now: {}, changed: {} } }, { ...SYNC, arts: { now: {}, changed: [{ id: 'a' }] } },
    { ...SYNC, people: { ...SYNC.people, now: { alice: [1] } } }, { ...SYNC, people: { ...SYNC.people, now: { alice: [1, -1] } } }, { ...SYNC, people: { ...SYNC.people, desks: [] } }, { ...SYNC, people: { now: {}, desks: {} } }];
  for (const value of broken) assert.equal(readOfficeSync(value), null, JSON.stringify(value));
  for (const chat of [undefined, null, 'x', { day: 1, lines: [] }, { day: '2026-12-14' }]) assert.deepEqual(readOfficeSync({ ...SYNC, chat }), { ...SYNC, chat: null });
});

test('저장의 답 · 채팅의 답: 번호가 없으면 null, 목록의 어긋난 줄은 그 줄만 버린다', () => {
  const saved = { version: 4, savedAt: ACCESS.savedAt, arts: { 'art-s11-1': 4 } };
  assert.deepEqual(readOfficeSceneSaved(saved), saved);
  assert.deepEqual(readOfficeSceneSaved({ ...saved, arts: { 'art-s11-1': 4, 'art-s11-2': null, 'art-s11-3': 0.5 } }), saved);
  for (const broken of [null, {}, { ...saved, version: null }, { ...saved, savedAt: 1 }, { ...saved, arts: [] }]) assert.equal(readOfficeSceneSaved(broken), null);
  const line = SYNC.chat.lines[0];
  assert.deepEqual(readOfficeChatLine({ ...line, extra: 1 }), line);
  const bad = [null, { ...line, id: 0 }, { ...line, id: '7' }, ...['clientId', 'userId', 'name', 'body', 'at'].map((key) => ({ ...line, [key]: null }))];
  for (const value of bad) assert.equal(readOfficeChatLine(value), null, JSON.stringify(value));
  assert.deepEqual(readOfficeChatPage({ day: '2026-12-14', lines: [...bad, line] }), SYNC.chat);
  for (const value of [null, [], { lines: [] }, { day: '2026-12-14', lines: {} }]) assert.equal(readOfficeChatPage(value), null);
});

test('책상: 어긋난 소품 · 옵션 · 그림은 그것만 빼고, 책상이 아니면 null 이다', () => {
  const desk = { items: [{ kind: 'mug', x: -3, z: 4 }, { kind: 'drawn-1', x: 0, z: 0 }], look: { screens: 2 }, arts: [{ id: 'drawn-1', data: 'AAAA' }] };
  assert.deepEqual(readOfficePersonDesk(desk), desk);
  assert.deepEqual(readOfficePersonDesk({ items: [] }), { items: [] }, '없는 칸은 만들지 않는다');
  assert.deepEqual(readOfficePersonDesk({ items: [null, { kind: 'mug' }, { kind: 1, x: 0, z: 0 }, { kind: 'mug', x: NaN, z: 0 }, ...desk.items], look: { screens: 2, size: 'big' }, arts: [{ id: 'drawn-2' }, ...desk.arts] }), desk);
  for (const value of [null, undefined, [], 'x', {}, { items: {} }]) assert.equal(readOfficePersonDesk(value), null);
});

// ─── 채팅 글 ───

test('채팅 글: 줄바꿈과 조종 글자는 한 칸 · 이모지도 한 자로 200자 · 다듬은 글은 다시 다듬어도 같다', () => {
  const cases: [string, string][] = [
    ['  안녕\r\n\t하세요  ', '안녕 하세요'], ['a\u0000\u0007b\u0085c d　e f﻿g', 'a b c d e f g'], [' \n ', ''], ['', ''],
    ['가'.repeat(201), '가'.repeat(200)], ['😀'.repeat(201), '😀'.repeat(200)], ['가'.repeat(199) + ' 나', '가'.repeat(199)],
    // 반쪽만 남은 이모지는 서버가 받지 않는 글자다. 온전한 이모지와 이어 붙인 이모지(ZWJ)는 그대로다.
    ['a\ud83db', 'a b'], ['\udc00끝', '끝'], ['👨‍👩‍👧 우리', '👨‍👩‍👧 우리'],
  ];
  for (const [text, clean] of cases) {
    assert.equal(officeChatClean(text), clean, JSON.stringify(text));
    assert.equal(officeChatClean(clean), clean);
    assert.ok([...clean].length <= OFFICE_CHAT_MAX);
  }
});

// ─── 이 PC 의 맞춤 표 ───

/** 저장 요청의 번호(UUID) 본보기. */
const requestId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FILE = {
  version: 1, scene: { version: 3, mark: 'aa' }, local: 'bb', pending: [requestId(1), requestId(2)], arts: { 'art-s11-1': [2, 'cc'] },
  desk: { version: 1, mark: 'dd', unsent: { items: [{ kind: 'mug', x: 1, z: 2 }], look: { screens: 2 } } }, avatar: { version: 2, mark: 'ee' },
};

test('맞춤 표: 적은 그대로 읽히고, 한 칸이 상해도 나머지 — 특히 손님의 못 보낸 책상 — 는 살아남는다', () => {
  assert.deepEqual(readOfficeSyncFile(JSON.parse(JSON.stringify(FILE))), FILE);
  for (const value of [null, undefined, 'x', [], {}, { ...FILE, version: 2 }, { ...FILE, version: '1' }]) assert.equal(readOfficeSyncFile(value), null, JSON.stringify(value));
  assert.deepEqual(readOfficeSyncFile({ version: 1 }), emptyOfficeSyncFile());
  // 다른 칸이 모두 상했고 책상의 번호까지 상했다.
  assert.deepEqual(readOfficeSyncFile({ version: 1, scene: { version: 3 }, local: 5, pending: 'r1', arts: null, desk: { version: 'x', unsent: FILE.desk.unsent }, avatar: 0 }),
    { ...emptyOfficeSyncFile(), desk: { version: 0, mark: '', unsent: FILE.desk.unsent } });
  // '처음 모습으로'(null)는 못 보낸 값이고, 칸이 없는 것 · 읽을 수 없는 것은 아니다.
  assert.equal(readOfficeSyncFile({ ...FILE, desk: { ...FILE.desk, unsent: null } })!.desk.unsent, null);
  for (const desk of [{ version: 1, mark: 'dd' }, { version: 1, mark: 'dd', unsent: 'x' }]) assert.deepEqual(readOfficeSyncFile({ ...FILE, desk })!.desk, { version: 1, mark: 'dd' });
  // 어긋난 줄만 빠진다. 답을 못 받은 번호는 새 것 스무 개까지다(서버도 그만큼만 받는다).
  assert.deepEqual(readOfficeSyncFile({ ...FILE, arts: { ...FILE.arts, a: [1], b: ['1', 'x'], c: [1, 2], d: null } })!.arts, FILE.arts);
  assert.deepEqual(readOfficeSyncFile({ ...FILE, pending: [null, ...Array.from({ length: 25 }, (_, n) => requestId(n))] })!.pending, Array.from({ length: OFFICE_SYNC_PENDING_MAX }, (_, n) => requestId(n + 5)));
  // 앱이 적는 모양(소문자 UUID)이 아닌 번호는 버린다: 하나라도 섞이면 서버가 저장을 통째로 거절하고(22P02), 저장이 되어야 비는 목록이라 영영 못 올린다.
  const broken = ['', 'r1', requestId(3).slice(1), `${requestId(3)}0`, ` ${requestId(3)}`, `${requestId(3)}\n`, requestId(3).replace(/-/g, ''), randomUUID().replace(/^./, 'G'), '00000000-0000-4000-8000-00000000000A'];
  const real = randomUUID();
  assert.deepEqual(readOfficeSyncFile({ ...FILE, pending: [...broken, real] })!.pending, [real]);
  // 버린 줄이 스무 자리를 차지하지 않는다.
  assert.deepEqual(readOfficeSyncFile({ ...FILE, pending: [real, ...Array(OFFICE_SYNC_PENDING_MAX).fill('r1')] })!.pending, [real]);
});

test('맞춤 표: 빈 표는 부를 때마다 새것이고, 파일 이름은 배치 파일과 같은 규칙이다', () => {
  const one = emptyOfficeSyncFile();
  one.pending.push('r1');
  one.arts.a = [1, 'x'];
  one.desk.version = 9;
  assert.deepEqual(emptyOfficeSyncFile(), { version: 1, scene: null, local: null, pending: [], arts: {}, desk: { version: 0, mark: '' }, avatar: { version: 0, mark: '' } });
  for (const id of ['fcc4b438-2696-4e88-a03f-d6f34e73e08f', 'user_1', 'User_1', '../..\\x', '한솔', 'a'.repeat(65), '']) {
    assert.equal(officeSyncFileName(id), officeLayoutFileName(id).replace('office-layout.', 'office-sync.'), id);
    assert.match(officeSyncFileName(id), /^office-sync\.[a-z0-9_=-]*\.json$/);
  }
});

// ─── 다리와 파일의 경계 ───

test('다리: 같이 있기의 칸은 모두 없어도 된다(옛 실행 파일에는 없다) · 계정 표(as)는 늘 맨 뒤의 인자다', () => {
  const types = source('src/types/index.ts'), bridge = types.slice(types.indexOf('officeLayoutGet: ('), types.indexOf('backgroundPickImages?:'));
  const members = new Map([...bridge.matchAll(/^ {2}(\w+)(\??): \((.*?)\) => /gm)].map((match) => [match[1], { optional: match[2] === '?', args: match[3] }]));
  const together = ['officeActsAll', 'officeActsPut', 'officeActsRead', 'officeActsSave', 'officeActsSeen', 'habitatRead', 'habitatSave', 'onHabitatChanged', 'officePhotoSave', 'officeAccessGet', 'officeAccessSetViewer', 'officeAccessSetLive', 'onOfficeAccessChanged', 'officeSceneSync', 'officeSceneSave', 'officeMeSave', 'officeTitleSet',
    'officeDoodleSave', 'officeDoodleSaveFine', 'officeStickyAdd', 'officeStickyAddAt', 'officeStickyMove', 'officeStickyRemove', 'officeLooseSet', 'officeDecoSave', 'officeChatSend', 'officeChatRead',
    'officeSyncFileGet', 'officeSyncFilePut', 'officeLayoutKeep', 'officeArtKeep', 'officeLayoutSavedAt', 'officeLiveWatch', 'officeLiveMove', 'officeLiveDeed', 'officeLiveMeter', 'onOfficeLive', 'officeKitRead', 'officeKitSave', 'officeNoPrankSet', 'officeCatRead', 'officeCatAdd', 'officeCatMess', 'officeCatTune', 'officeCatMail', 'officeCatPost', 'officeCatDiary',
    'crazyLiveOpen', 'crazyLiveSend', 'crazyLiveClose', 'crazyLiveShare', 'onCrazyLive'];
  assert.deepEqual([...members].filter(([, { optional }]) => optional).map(([name]) => name).sort(), [...together].sort());
  // 화면이 아는 계정을 함께 보내는 것들. 1단계의 두 저장은 없어도 되고(as?), 새것은 꼭 보낸다.
  const signed = [...members].filter(([, { args }]) => /\bas\??: string$/.test(args)).map(([name, { args }]) => `${name}${/\bas\?/.test(args) ? '?' : ''}`).sort();
  assert.deepEqual(signed, ['habitatRead', 'habitatSave', 'officeActsAll', 'officeActsPut', 'officeActsRead', 'officeActsSave', 'officeActsSeen', 'officeArtKeep', 'officeArtPut?', 'officeCatAdd', 'officeCatDiary', 'officeCatMail', 'officeCatMess', 'officeCatPost', 'officeCatRead', 'officeCatTune', 'officeChatRead', 'officeChatSend', 'officeDecoSave', 'officeDoodleSave', 'officeDoodleSaveFine', 'officeKitRead', 'officeKitSave', 'officeLayoutKeep', 'officeLayoutPut?', 'officeLayoutSavedAt', 'officeLooseSet', 'officeMeSave', 'officeNoPrankSet', 'officeSceneSave', 'officeSceneSync',
    'officeStickyAdd', 'officeStickyAddAt', 'officeStickyMove', 'officeStickyRemove', 'officeSyncFileGet', 'officeSyncFilePut', 'officeTitleSet']);
});

test('공용 규격은 서로의 규격 말고는 가져오지 않고(메인 · 화면 · 미리보기가 같이 쓴다) 어디에서나 있는 것만 쓴다', () => {
  // 접속 정보는 공용 과제 목록의 키만 허용한다. 한 번짜리 일과 과제 규격에만 의존한다. 거꾸로는 모양(type)만 — 돌고 돌지 않는다.
  const known = { 'src/shared/officeCat.ts': ["import type { OfficeThingKey } from './officeDeed.ts';"], 'src/shared/officeTogether.ts': [], 'src/shared/officeActs.ts': [], 'src/shared/officeChallenges.ts': [], 'src/shared/officeLive.ts': ["import { isOfficeActsPiece, readOfficeWearText } from './officeActs.ts';", "import { officeBadgeCode } from './officeChallenges.ts';", "import { parseOfficeDeed } from './officeDeed.ts';", "import type { OfficeExtraSky, OfficeLiveDeed } from './officeDeed.ts';"], 'src/shared/officeDeed.ts': ["import { parseOfficeCatDeed } from './officeCat.ts';", "import type { OfficeCatDeed } from './officeCat.ts';", "import type { OfficeDir } from './officeLive.ts';"] };
  for (const [path, imports] of Object.entries(known)) {
    let code = source(path).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    for (const line of imports) { assert.equal(code.split(line).length, 2, `${path}: ${line}`); code = code.replace(line, ''); }
    assert.doesNotMatch(code, /\bimport\b|\brequire\(|\bexport\s+\*?\s*(?:\{[^}]*\}\s*)?from\b/, path);
    assert.doesNotMatch(code, /\bBuffer\b|\bprocess\.|\bwindow\b|\bdocument\b|crypto\.subtle|createHash/, path);
  }
  assert.equal(OFFICE_LIVE_V, 1);
});
