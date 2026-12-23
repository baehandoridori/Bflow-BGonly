/**
 * 사무실 화면(OfficeView)에 '같이 있기'를 건 자리. 조각마다의 규칙은 저마다의 테스트가 지킨다(officeOpening · officeSceneSync · officeLiveHook · officeChat).
 * 여기는 그것들을 함께 세웠을 때의 차례와, 화면이 무엇을 누구에게 보이는지만 본다.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { OFFICE_CHAT_SIGNAL_MS } from '../src/features/office/domain/officeChat.ts';
import { OfficeLiveLink } from '../src/features/office/domain/officeLiveLink.ts';
import { openOffice } from '../src/features/office/officeOpening.ts';
import type { OfficeBridge } from '../src/features/office/officeOpening.ts';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';
import { OFFICE_ACCESS_CLOSED } from '../src/shared/officeTogether.ts';
import type { OfficeAccess, OfficeChatLine, OfficeSyncHave } from '../src/shared/officeTogether.ts';
import { decoratedOffice } from './helpers/officeTogetherWorld.ts';

const text = (file: string) => readFileSync(new URL(`../src/features/office/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const view = text('OfficeView.tsx');
/** 주석을 뺀 화면. */
const bare = view.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const DAY = '2026-12-14', AT = `${DAY}T05:03:00.000Z`;
const settle = async () => { for (let n = 0; n < 6; n++) await new Promise((done) => { setImmediate(done); }); };
const status: OfficeLiveEvent = { t: 'status', on: true, pace: 'normal' };
let accounts = 0;

/** 화면이 하는 그대로 둘을 잇는다: 여는 길의 beforeSync · onChat 은 실시간의 joined · receiveChat 이다(아래의 테스트가 그 줄을 쥔다). */
function screen(owner: boolean) {
  const me = `${owner ? 'owner' : 'guest'}-${++accounts}`, rows: OfficeChatLine[] = [{ id: 7, clientId: '00000000-0000-4000-8000-000000000007', userId: 'x', name: '장삐쭈', body: '아침에 한 말', at: AT }];
  const calls: string[] = [], said: string[] = [], asked: OfficeSyncHave[] = [], layout = decoratedOffice('mine');
  const access: OfficeAccess = { ...OFFICE_ACCESS_CLOSED, allowed: true, owner, live: true, canSave: true, version: 1, people: [me] };
  const files: Record<string, unknown> = { layout: owner ? layout : null, art: null, sync: null };
  const read = (what: string) => async () => structuredClone(files[what]), write = (what: string) => async (value: unknown) => { files[what] = structuredClone(value); };
  const bridge: OfficeBridge = {
    officeLayoutGet: read('layout'), officeArtGet: read('art'), officeLayoutPut: write('layout'), officeArtPut: write('art'),
    officeSceneSync: async (have) => {
      calls.push('sync');
      asked.push(structuredClone(have));
      return {
        ok: true,
        value: {
          access, arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} },
          scene: { version: 1, format: 1, savedAt: AT, mine: true, ...(have.scene === 1 ? {} : { layout: structuredClone(layout.layout) }) },
          chat: have.chat === undefined ? null : { day: DAY, lines: rows.filter((row) => row.id > have.chat!) },
        },
      };
    },
    officeSceneSave: async () => ({ ok: true, value: { version: 2, savedAt: AT, arts: {} } }), officeMeSave: async () => ({ ok: true, value: { version: 1 } }),
    officeSyncFileGet: read('sync'), officeSyncFilePut: write('sync'), officeLayoutKeep: async () => true, officeArtKeep: async () => true, officeLayoutSavedAt: async () => null,
  };
  let serial = 0;
  const link = new OfficeLiveLink({
    bridge: {
      watch: (on) => { calls.push(`watch ${on}`); }, move: () => undefined,
      send: async () => ({ ok: false, why: 'offline', message: '' }),
      read: async (after) => { calls.push(`read ${after}`); return { ok: true, value: { day: DAY, lines: rows.filter((row) => row.id > after) } }; },
    },
    me: { id: me, name: me }, nameOf: () => '', say: () => undefined, sceneSignal: () => { calls.push('scene signal'); }, newId: () => `00000000-0000-4000-9000-${String(++serial).padStart(12, '0')}`,
  });
  const stage = { applyLive: () => undefined, sayOf: (id: string, body: string) => { said.push(`${id}: ${body}`); }, liveSpot: () => ({ v: 1 as const, x: 0, z: 0, k: 's' as const, d: 'D' as const }) };
  link.settle({ live: true, owner, visible: true });
  const open = (given: OfficeAccess | null = access) => openOffice({
    bridge, me, owner, canEdit: owner, access: given, onNote: () => undefined, onArtNote: () => undefined,
    beforeSync: async () => { await null; return link.joined(); }, onChat: (page) => link.receiveChat(page),
  });
  /** 무대가 섰다(화면은 배치를 받은 뒤에 세운다). */
  const stand = () => { link.settle({ ready: true }); link.attach(stage); };
  return { calls, said, asked, link, rows, access, open, stand, lines: () => link.book.getState().lines.map((line) => line.body) };
}

test('여는 차례(주인): 바로 열리고, 통로에 붙은 뒤에 채팅 번호를 실어 한 번만 맞춘다. 첫 쪽은 옛글이라 말풍선이 없고, 그 뒤의 신호부터 말풍선이 뜬다', async () => {
  const at = screen(true), opened = await at.open();
  assert.equal(opened.failed, false);
  at.stand();
  await settle();
  assert.deepEqual(at.calls, ['watch true'], '붙기를 기다리는 동안 서버에 묻지 않는다 — 화면은 벌써 열렸다');
  at.link.hear(status);
  await settle();
  assert.deepEqual([at.calls, at.asked.map((have) => have.chat)], [['watch true', 'sync'], [0]], '붙고 나서 한 번. 채팅을 따로 읽지 않는다');
  assert.deepEqual([at.lines(), at.said], [['아침에 한 말'], []]);
  at.rows.push({ ...at.rows[0], id: 8, clientId: '00000000-0000-4000-8000-000000000008', body: '새 말' });
  at.link.hear({ t: 'signal', what: 'chat' });
  await new Promise((done) => { setTimeout(done, OFFICE_CHAT_SIGNAL_MS + 50); });
  assert.deepEqual([at.calls.slice(2), at.said], [['read 7'], ['x: 새 말']]);
  opened.dispose();
  at.link.dispose();
});

test('여는 차례: 출입의 답이 늦게 온 주인도 붙은 뒤에 한 번 맞추고, 손님은 기다리지 않고 바로 받아 열린다', async () => {
  const late = screen(true), opened = await late.open(null);
  late.stand();
  assert.equal(opened.sync, null);
  assert.notEqual(opened.join(late.access), null);
  await settle();
  assert.deepEqual(late.calls, ['watch true']);
  late.link.hear(status);
  await settle();
  assert.deepEqual([late.calls, late.asked[0].chat, late.lines()], [['watch true', 'sync'], 0, ['아침에 한 말']]);

  const guest = screen(false), seen = await guest.open();
  assert.deepEqual([seen.failed, guest.calls, guest.asked[0].chat, guest.lines()], [false, ['sync'], 0, ['아침에 한 말']], '무대가 없으니 붙기를 기다리지 않는다');
  guest.stand();
  guest.link.hear(status);
  await settle();
  assert.deepEqual(guest.calls.slice(1), ['watch true', 'scene signal', 'read 7'], '붙은 뒤 그사이에 놓친 것을 한 번 더');
  for (const one of [late, guest]) one.link.dispose();
  for (const one of [opened, seen]) one.dispose();
});

test('화면에 건 줄: 위의 차례대로 잇고, 무대에는 세운 바로 뒤와 치우기 바로 앞에 알린다', () => {
  assert.match(bare, /beforeSync: async \(\) => \{ await null; return alive \? liveRef\.current\?\.joined\(\) : undefined; \},\n\s*onChat: \(page\) => \{ if \(alive\) liveRef\.current\?\.receiveChat\(page\); \},/);
  assert.equal(bare.split('useOfficeLive({').length - 1, 1);
  assert.ok(bare.indexOf('useOfficeLive({') < bare.indexOf('new OfficeStage(host'), '무대를 세우는 effect 보다 앞에서 부른다');
  assert.match(bare, /const live = useOfficeLive\(\{\n\s*access, me: \{ id: userId, name: userName \}, users, sync, ready: !!store && !!art && !!desk && problem === 'none', editing,\n\s*chatWanted: sideShown === 'chat', setChatWanted, focusStage, say, covered: open !== null && open\.type !== 'mydesk',\n\s*plays, setPlays: changePlays, titles, badge: encodeOfficeBadge\(badge\), activity: id=>clubLabels\.current\.get\(id\),\n\s*onSending: club \? markPreviewChat : undefined, onJoined: cat\.joined,\n\s*\}\);/);
  assert.match(bare, /\n\s*\.\.\.stageOptions, \.\.\.thingOptions, \.\.\.spotOptions, \.\.\.guestOptions, \.\.\.catOptions,\n\s*\}\);/);
  assert.match(bare, /stageRef\.current = stage;\n\s*attach\(stage\);\n\s*attachThings\(stage\);\n\s*attachSpot\(stage\);\n\s*attachGuests\(stage\);\n\s*attachCat\(stage\);\n\s*return \(\) => \{\n\s*attachCat\(null\);\n\s*attachGuests\(null\);\n\s*attachSpot\(null\);\n\s*attachThings\(null\);\n\s*attach\(null\);\n\s*stageRef\.current = null;\n\s*stage\?\.dispose\(\);/);
  // 창이 가려지면 훅이 알아서 떠난다(들고 나기의 규칙은 officeLiveHook 테스트)
  assert.match(text('useOfficeLive.tsx'), /subscribeBackgroundActivity\(look\)/);
  assert.doesNotMatch(view, /B4:/);
});

test('누구에게 무엇이: 꾸미기 · 같이 있기 · 계기는 주인에게만, 채팅은 켜져 있을 때만. 옆 패널은 한 번에 하나다', () => {
  assert.match(bare, /\{canEdit && store && problem === 'none' && \(\n\s*<button type="button" className="office-deco-toggle"/);
  assert.match(bare, /const canShare = canEdit && !!window\.electronAPI\?\.officeAccessGet;/);
  assert.match(bare, /\{canShare && art && store && problem === 'none' && !editing && \(\n\s*<button type="button" className="office-together-toggle"/);
  assert.match(bare, /togetherOpen = sideShown === 'together' && canEdit;/);
  const panel = /\{togetherOpen && art && layoutShown && \([\s\S]*?<\/OfficeSettleContext\.Provider>\n\s*\)\}/.exec(bare)?.[0] ?? '';
  assert.match(panel, /showLive meter=\{scene\.version > 0 \? <OfficeMeter users=\{users\} \/> : undefined\}/);
  assert.equal(bare.split('<OfficeMeter').length - 1, 1, '계기는 그 패널 안에만');
  assert.match(text('ui/OfficeMeter.tsx'), /name="움직임으로 쓴 하루 몫"[^\n]*\n\s*note="요금이 나가는 선이 아니에요\.[^"]*안전선이에요\.[^"]*다 쓰면 오늘은 내 움직임이 다른 사람에게 안 보이고, 내일 다시 보여요\."/, '하루 몫이 요금의 선으로 읽히지 않게');
  // 게임 소식은 따로 센 몫이다(v1.170.0 — 결정 9): 계기에 따로 보이고, 걷기 몫의 글은 게임을 말하지 않는다.
  assert.match(text('ui/OfficeMeter.tsx'), /name="게임으로 쓴 하루 몫" of=\{\[meter\.game, meter\.gameBudget\]\}/);
  assert.doesNotMatch(text('ui/OfficeMeter.tsx'), /움직임과 게임 소식/);
  // 채팅 단추 · 칸 · 목록은 훅이 켜져 있을 때만 준다(officeLiveHook 테스트). 화면은 자리만 내준다
  for (const part of ['{live.button}', '{live.overlay}', '{live.panel}']) assert.equal(bare.split(part).length - 1, 1, part);
  assert.match(bare, /\{live\.overlay\}\n\s*<\/div>\n/, '.office-main 의 맨 끝');
  assert.match(bare, /const TALK_HINT = ' · Enter로 채팅 · 겹친 사람은 Alt\+클릭';/);
  assert.match(bare, /: WALK_HINT \+ \(live\.on \? TALK_HINT : ''\) \+ JUMP_HINT\)\}<\/p>/);
  assert.match(bare, /const sideShown = !editing && !!store && !!art && problem === 'none' \? side : null;/);
  assert.match(bare, /setSide\('chat'\);\n\s*\}, \[keepMyDesk, closeSide\]\);/);
});

test('화이트보드의 방(@liveblocks)을 여는 사무실 파일은 하나뿐이고, 같이 있기는 그것도 서버도 직접 부르지 않는다', () => {
  const files = readdirSync(new URL('../src/features/office/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name)).map((name) => name.replace(/\\/g, '/'));
  assert.ok(files.length > 60, `${files.length}`);
  assert.deepEqual(files.filter((name) => /from '@liveblocks\//.test(text(name))), ['ui/OfficeWhiteboard.tsx']);
  assert.deepEqual(files.filter((name) => /from '[^']*supabase[^']*'/i.test(text(name))), []);
});
