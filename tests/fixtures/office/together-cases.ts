/**
 * 사무실 '같이 있기' 서버 함수 여덟의 규칙을 '부르기 순서와 기대하는 답'으로 적은 표 하나.
 * 진짜 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql)과 미리보기의 가짜 서버가 **같은 표**를 통과해야 한다.
 * 규칙을 바꿀 때는 서버 글 → 이 표 → 가짜 서버 차례로 고친다.
 *
 * 돌리는 쪽이 할 일(tests/officeTogetherDatabase.test.ts 의 runTogetherCases 가 본보기다):
 * - 아무것도 없는 서버 하나에서 장을 차례로, 한 장 안의 걸음을 차례로 부른다(앞 걸음의 결과 위에 선다).
 * - args 는 부르기 직전에 편다(앞 답의 번호를 쓰는 걸음이 있다). scene_save 의 args 는 OfficeSceneSave 하나다.
 * - see 는 서버가 준 답 그대로를 받는다. 출입의 답에는 방 이름(room)이 들어 있다.
 * - fails 가 있으면 그 번호와 글로 거절돼야 한다(42501 → denied · 22023 → refused · PT409 → conflict. stranger 의 42501 은 sign-in).
 * - signals 는 그 걸음이 낸 신호 전부다. **적지 않은 걸음은 신호가 하나도 없어야 한다.**
 * - wait 는 시간이 흐른 것이다(ms). 진짜 서버에서는 채팅 줄의 때를 그만큼 앞으로 당기고, 가짜 서버에서는 시계를 민다.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { officeChatClean } from '../../../src/shared/officeTogether.ts';
import type { OfficeSceneSave } from '../../../src/shared/officeTogether.ts';

export type TogetherWho = 'owner' | 'alice' | 'bob' | 'admin' | 'stranger';
export type TogetherSignal = 'access' | 'scene' | 'chat';
export type TogetherFail = { code: '42501' | '22023' | 'PT409'; says: string };
export type TogetherStep =
  | { what: string; wait: number }
  | {
    what: string;
    call: 'access' | 'viewer_set' | 'live_set' | 'sync' | 'scene_save' | 'me_save' | 'title_set' | 'chat_send' | 'chat_read';
    who: TogetherWho;
    args?: () => unknown[];
    fails?: TogetherFail;
    see?: (answer: any) => void;
    signals?: readonly TogetherSignal[];
  };
export interface TogetherChapter { title: string; steps: TogetherStep[] }
/** owner 는 사무실의 주인, alice · bob 은 보통 사람, admin 은 주인이 아닌 관리자. stranger 는 로그인이 안 된 부르기(틀린 토큰)다. */
export type TogetherPeople = Record<Exclude<TogetherWho, 'stranger'>, { id: string; name: string }>;

// ─── 자료 ───

/** parseOfficeLayout 이 받는 작은 배치. x 만 다르면 다른 배치다. */
export const togetherLayout = (x: number) => ({
  version: 1, rooms: [{ id: 'r1', name: '방', rects: [{ x: 0, z: 0, w: 8, d: 6 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [],
  props: [{ id: 'p-1', kind: 'chair', x, z: 2, rot: 0 }], spawn: { x: 4, z: 3, dir: 'D' },
});
/** 이름에 적힌 규격과 글자 수가 맞는 그림(한 글자로 채운다). */
export const togetherArt = (id: string, letter: string) => ({ id, data: letter.repeat(Math.ceil(Number(id[5]) * Number(id[6]) * 4096 / 3) * 4 - 2) + '==' });
export const togetherDeskArt = (id: string, letter: string) => ({ id, data: letter.repeat(1366) + '==' });
/** 또렷한 그림까지 든 소품: 64점(6,484자) 또는 128점(22,868자). */
export const togetherFineArt = (id: string, letter: string, size: 64 | 128) => ({ ...togetherDeskArt(id, letter), fine: letter.repeat((size === 64 ? 6484 : 22868) - 2) + '==' });
export const togetherAvatar = (letter: string) => ({ D: letter.repeat(8192), U: letter.repeat(8192), L: letter.repeat(8192), R: letter.repeat(8192) });

const DENIED: TogetherFail = { code: '42501', says: '지금은 사무실을 볼 수 없어요.' };
const OWNER_ONLY: TogetherFail = { code: '42501', says: '사무실의 주인만 할 수 있어요.' };
const CONFLICT: TogetherFail = { code: 'PT409', says: '다른 곳에서 먼저 바뀌었어요.' };
const refused = (says: string): TogetherFail => ({ code: '22023', says });
const BAD_SCENE = refused('저장할 사무실 배치의 모양이 올바르지 않아요.');
const BAD_ART = refused('저장할 그림의 모양이 올바르지 않아요.');
const BAD_DESK = refused('저장할 책상의 모양이 올바르지 않아요.');
const BAD_AVATAR = refused('저장할 캐릭터의 모양이 올바르지 않아요.');
const BAD_CHAT = refused('채팅은 200자까지 쓸 수 있어요.');
const LIVE_OFF = refused('지금은 같이 있기가 꺼져 있어요.');
const CLOSED = { allowed: false };

/**
 * 칭호(DEVLOG/migrations/2026-12-15-office-titles.sql)의 장. 앞 장들과 같이 아무것도 없는 서버에서 시작하거나 그 뒤에 이어 돈다.
 * title_set 의 인자는 [누구의, 글, 색의 차례] 이고 답은 {"titles": {…전부…}} 다.
 */
export function titleCases(people: TogetherPeople): TogetherChapter[] {
  const { owner, alice, bob, admin } = people;
  const OWN_ONLY = refused('칭호는 자기 것만 정할 수 있어요.'), NOT_HERE = refused('사무실에 들어올 수 있는 사람의 칭호만 정할 수 있어요.');
  const LONG = refused('칭호는 12자까지 쓸 수 있어요.'), TONE = refused('칭호의 색이 올바르지 않아요.');
  const all = (want: Record<string, { text: string; tone: number }>) => (a: any) => assert.deepEqual(a, { titles: want });
  const mine = { text: '방구 대장', tone: 2 }, family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467} 대장';
  const step = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Extract<TogetherStep, { call: string }>> = {}): TogetherStep => ({ what, call: 'title_set', who, args: () => args, ...rest });
  return [{
    title: '칭호: 자기 것은 자기가 · 주인은 누구의 것이든 · 나중에 정한 쪽이 남고 · 바뀐 때에만 신호 한 번',
    steps: [
      { what: '배치를 올린다', call: 'scene_save', who: 'owner', signals: ['access'], args: () => [{ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] }] },
      { what: '앨리스를 고른다', call: 'viewer_set', who: 'owner', args: () => [alice.id, true], signals: ['access'] },
      { what: '밥을 고른다', call: 'viewer_set', who: 'owner', args: () => [bob.id, true], signals: ['access'] },
      { what: '아무도 없으면 빈 것이다(칸은 있다)', call: 'sync', who: 'alice', args: () => [{}], see: (a) => assert.deepEqual(a.titles, {}) },
      step('로그인이 안 됨', 'stranger', [alice.id, '방구대장', 0], { fails: { code: '42501', says: '' } }),
      step('명단 밖의 사람(관리자여도)은 자기 것도 못 정한다', 'admin', [admin.id, '방구대장', 0], { fails: DENIED }),
      step('자기 것: 다듬어서 담는다', 'alice', [alice.id, '  방구\r\n\t대장\u200B ', 2], { signals: ['scene'], see: all({ [alice.id]: mine }) }),
      step('같은 값: 신호 없음', 'alice', [alice.id, '방구 대장', 2], { see: all({ [alice.id]: mine }) }),
      step('색만 바꾼다', 'alice', [alice.id, '방구 대장', 5], { signals: ['scene'], see: all({ [alice.id]: { ...mine, tone: 5 } }) }),
      step('다른 손님의 것은 못 정한다(22023 — 42501 이면 앱이 사무실을 닫는다)', 'alice', [bob.id, '꼴찌', 0], { fails: OWN_ONLY }),
      step('주인의 것도 못 정한다', 'alice', [owner.id, '꼴찌', 0], { fails: OWN_ONLY }),
      step('남의 것을 떼지도 못한다', 'bob', [alice.id, null, null], { fails: OWN_ONLY }),
      step('누구의 것인지 없음', 'alice', [null, '방구대장', 0], { fails: OWN_ONLY }),
      step('주인은 누구의 것이든 정한다', 'owner', [bob.id, '야근요정', 1], { signals: ['scene'], see: all({ [alice.id]: { ...mine, tone: 5 }, [bob.id]: { text: '야근요정', tone: 1 } }) }),
      step('나중에 정한 쪽이 남는다', 'bob', [bob.id, '커피 중독', 1], { signals: ['scene'], see: (a) => assert.deepEqual(a.titles[bob.id], { text: '커피 중독', tone: 1 }) }),
      step('들어올 수 없는 사람의 것', 'owner', [admin.id, '밖', 0], { fails: NOT_HERE }),
      step('없는 사람의 것', 'owner', ['nobody', '밖', 0], { fails: NOT_HERE }),
      step('주인도 누구의 것인지는 적는다', 'owner', [null, '밖', 0], { fails: NOT_HERE }),
      step('열세 자', 'alice', [alice.id, '가'.repeat(13), 0], { fails: LONG }),
      step('색이 없다', 'alice', [alice.id, '색', null], { fails: TONE }),
      step('일곱 번째 색', 'alice', [alice.id, '색', 6], { fails: TONE }),
      step('열두 자 · 이모지도 한 자이고 이어 붙인 것은 끊기지 않는다', 'alice', [alice.id, family + '가'.repeat(4), 0], { signals: ['scene'], see: (a) => assert.equal(a.titles[alice.id].text, family + '가'.repeat(4)) }),
      { what: '맞추기의 답에 전부가 실린다(나도, 주인도 같은 것을 본다)', call: 'sync', who: 'bob', args: () => [{}], see: (a) => assert.deepEqual(a.titles, { [alice.id]: { text: family + '가'.repeat(4), tone: 0 }, [bob.id]: { text: '커피 중독', tone: 1 } }) },
      step('보이지 않는 글자뿐이면 떼는 것이다(색은 보지 않는다)', 'alice', [alice.id, ' \u200B\n', 9], { signals: ['scene'], see: (a) => assert.deepEqual(Object.keys(a.titles), [bob.id]) }),
      step('이미 없는 것을 또 뗀다: 신호 없음', 'alice', [alice.id, null, null], { see: (a) => assert.deepEqual(Object.keys(a.titles), [bob.id]) }),
      step('주인이 남의 것을 뗀다', 'owner', [bob.id, null, null], { signals: ['scene'], see: all({}) }),
    ],
  }];
}

/** 소품의 또렷한 그림(DEVLOG/migrations/2026-12-15-office-desk-fine.sql). 앞 표와 따로, 빈 서버에서 돈다. */
export function deskFineCases(people: TogetherPeople): TogetherChapter[] {
  const { owner, alice } = people, items = [{ kind: 'drawn-1', x: 0, z: 4 }], A = togetherFineArt('drawn-1', 'A', 64);
  const plain = { items, arts: [togetherDeskArt('drawn-1', 'A')] }, both = { items, look: { screens: 2 }, arts: [A, togetherFineArt('drawn-2', 'B', 128), togetherDeskArt('drawn-3', 'C')] };
  const full = { items: [], arts: Array.from({ length: 12 }, (_, n) => togetherFineArt(`drawn-${n + 1}`, 'D', 128)) };
  const step = (what: string, desk: unknown, rest: Partial<Extract<TogetherStep, { call: string }>> = { fails: BAD_DESK }): TogetherStep => ({ what, call: 'me_save', who: 'alice', args: () => ['desk', desk], ...rest });
  const saved = (version: number) => ({ signals: ['scene'] as const, see: (a: any) => assert.deepEqual(a, { version }) });
  const seen = (desk: unknown): TogetherStep => ({ what: '주인이 받은 책상이 글자 그대로다', call: 'sync', who: 'owner', args: () => [{}], see: (a) => assert.deepEqual(a.people.desks, { [alice.id]: desk }) });
  return [{
    title: '또렷한 소품: 64점 · 128점 그림이 함께 저장되고 · 예전 앱의 저장은 그대로 되며 · 모양이 틀리면 거절된다',
    steps: [
      { what: '배치를 올린다', call: 'scene_save', who: 'owner', signals: ['access'], args: () => [{ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] }] },
      step('명단 밖', both, { fails: DENIED }),
      { what: '앨리스를 고른다', call: 'viewer_set', who: 'owner', args: () => [alice.id, true], signals: ['access'] },
      step('틀린 토큰', both, { who: 'stranger', fails: { code: '42501', says: '' } }),
      step('예전 앱의 책상(16점만)', plain, saved(1)), seen(plain),
      step('16점 · 64점 · 128점이 섞인 책상', both, saved(2)), seen(both),
      step('같은 책상: 신호 없음', both, { see: (a) => assert.deepEqual(a, { version: 2 }) }),
      step('128점 열두 장', full, saved(3)), seen(full),
      step('예전 앱이 다시 저장하면 16점만 남는다', plain, saved(4)),
      step('길이가 다른 그림', { items, arts: [{ ...A, fine: A.fine.slice(4) }] }),
      step('base64 가 아닌 글자', { items, arts: [{ ...A, fine: '!' + A.fine.slice(1) }] }),
      step('줄바꿈이 섞인 글', { items, arts: [{ ...A, fine: A.fine.slice(0, -1) + '\n' }] }),
      step('글이 아닌 값', { items, arts: [{ ...A, fine: 6484 }] }),
      step('null', { items, arts: [{ ...A, fine: null }] }),
      step('16점 그림이 빠진 것', { items, arts: [{ id: 'drawn-1', fine: A.fine }] }),
      step('열세 장', { items: [], arts: Array.from({ length: 13 }, (_, n) => togetherFineArt(`drawn-${n + 1}`, 'D', 64)) }),
      step('또렷한 그림을 뺀 크기가 예전 한도를 넘는다', { ...both, look: { note: 'y'.repeat(24_000) } }),
      step('또렷한 그림이 없는 책상의 한도는 예전 그대로다', { ...plain, look: { note: 'y'.repeat(24_000) } }),
      { what: '주인도 자기 것을 둔다 · 남의 것은 그대로', call: 'me_save', who: 'owner', args: () => ['desk', both], signals: ['scene'], see: (a) => assert.deepEqual(a, { version: 1 }) },
      { what: '둘의 책상', call: 'sync', who: 'alice', args: () => [{}], see: (a) => assert.deepEqual(a.people.desks, { [alice.id]: plain, [owner.id]: both }) },
    ],
  }];
}

export function togetherCases(people: TogetherPeople): TogetherChapter[] {
  const { owner, alice, bob } = people;
  const bodies = (page: { lines: { body: string }[] }) => page.lines.map((line) => line.body);
  const save = (over: Partial<OfficeSceneSave> & { requestId: string | null }) => [{ expected: 0, unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [], ...over }];
  const r = Array.from({ length: 20 }, () => randomUUID());
  const art = togetherArt, A = 'art-s22-1';
  let room = '', first = { id: 0 } as { id: number }, fifth = '', savedAt = '';
  const firstLine = randomUUID();

  return [
    {
      title: '출입과 명단: 주인만 고르고, 첫 배치가 올라오기 전에는 고른 사람에게도 닫혀 있다',
      steps: [
        { what: '로그인이 안 됨', call: 'access', who: 'stranger', fails: { code: '42501', says: '' } },
        { what: '명단 밖의 사람은 아니라는 답 하나뿐(명단도 방 이름도 없다)', call: 'access', who: 'bob', see: (a) => assert.deepEqual(a, CLOSED) },
        { what: '다른 관리자도 명단 밖이다', call: 'access', who: 'admin', see: (a) => assert.deepEqual(a, CLOSED) },
        { what: '주인은 늘 들어온다', call: 'access', who: 'owner', see: (a) => {
          room = a.room;
          assert.match(room, /^[0-9a-f]{32}$/);
          assert.deepEqual(a, { allowed: true, owner: true, live: true, room, version: 0, savedAt: null, people: [owner.id] });
        } },
        { what: '주인이 아닌 관리자가 고르기', call: 'viewer_set', who: 'admin', args: () => [alice.id, true], fails: DENIED },
        { what: '없는 사람 고르기', call: 'viewer_set', who: 'owner', args: () => ['nobody', true], fails: refused('없는 사용자예요.') },
        { what: '주인을 고르기', call: 'viewer_set', who: 'owner', args: () => [owner.id, true], fails: refused('고를 사람이 올바르지 않아요.') },
        { what: '주인을 빼기', call: 'viewer_set', who: 'owner', args: () => [owner.id, false], fails: refused('고를 사람이 올바르지 않아요.') },
        { what: '켤지 끌지 없이 고르기', call: 'viewer_set', who: 'owner', args: () => [alice.id, null], fails: refused('고를 사람이 올바르지 않아요.') },
        { what: '고른다: 답에 바로 보인다', call: 'viewer_set', who: 'owner', args: () => [alice.id, true], signals: ['access'],
          see: (a) => assert.deepEqual([a.people, a.room], [[alice.id, owner.id].sort(), room]) },
        { what: '이미 고른 사람을 또 고른다: 신호 없음', call: 'viewer_set', who: 'owner', args: () => [alice.id, true], see: (a) => assert.equal(a.people.length, 2) },
        { what: '안 고른 사람을 뺀다: 신호도 새 방 이름도 없음', call: 'viewer_set', who: 'owner', args: () => [bob.id, false], see: (a) => assert.equal(a.room, room) },
        { what: '고른 사람이 첫 배치 전에 물으면 아직 닫힘', call: 'access', who: 'alice', see: (a) => assert.deepEqual(a, CLOSED) },
        { what: '고른 사람이 첫 배치 전에 읽기', call: 'sync', who: 'alice', args: () => [{}], fails: DENIED },
        { what: '고른 사람이 첫 배치 전에 책상 저장', call: 'me_save', who: 'alice', args: () => ['desk', { items: [] }], fails: DENIED },
        { what: '주인이 배치 없이 읽기: 번호 0 하나뿐', call: 'sync', who: 'owner', args: () => [{}], see: (a) => {
          assert.deepEqual([a.scene, a.arts, a.people, a.chat], [{ version: 0 }, { now: {}, changed: [] }, { now: {}, desks: {}, avatars: {} }, null]);
          assert.equal(a.access.allowed, true);
        } },
      ],
    },
    {
      title: '배치 저장: 같은 요청은 한 번 · 답을 못 받은 뒤의 이어 쓰기는 통하고 · 늦은 옛 요청과 다른 PC 는 PT409 · 같은 내용이면 그대로',
      steps: [
        { what: '고른 사람이 저장', call: 'scene_save', who: 'alice', args: () => save({ requestId: r[0] }), fails: DENIED },
        { what: '첫 저장은 1번', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[0], arts: [art(A, 'A')] }), signals: ['access'], see: (a) => {
          savedAt = a.savedAt;
          assert.deepEqual(a, { version: 1, savedAt, arts: { [A]: 1 } });
          assert.ok(Number.isFinite(Date.parse(savedAt)));
        } },
        { what: '첫 배치가 올라오면 고른 사람에게 열린다', call: 'access', who: 'alice', see: (a) => assert.deepEqual([a.allowed, a.owner, a.version, a.savedAt], [true, false, 1, savedAt]) },
        { what: '열린 뒤에도 배치는 주인만', call: 'scene_save', who: 'alice', args: () => save({ requestId: r[1], expected: 1 }), fails: OWNER_ONLY },
        { what: '열린 뒤에도 고르기는 주인만', call: 'viewer_set', who: 'alice', args: () => [bob.id, true], fails: OWNER_ONLY },
        { what: '열린 뒤에도 명단 밖은 닫힘', call: 'sync', who: 'bob', args: () => [{}], fails: DENIED },
        { what: '같은 요청이 또 온다(다른 내용이 실렸어도 다시 쓰지 않는다)', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[0], layout: togetherLayout(9) }), see: (a) => assert.deepEqual([a.version, a.savedAt], [1, savedAt]) },
        { what: '1번의 답을 못 받은 채 고쳐 보낸다: 충돌 없이 2번', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[1], unanswered: [r[0]], layout: togetherLayout(2) }), signals: ['scene'], see: (a) => assert.equal(a.version, 2) },
        { what: '늦게 도착한 옛 요청', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[0] }), fails: CONFLICT },
        { what: '다른 PC 가 먼저 바꿨다(그때 실린 그림도 남지 않는다)', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[2], expected: 1, layout: togetherLayout(3), arts: [art('art-f11-7', 'Z')] }), fails: CONFLICT },
        { what: '남의 요청 번호로는 이어 쓸 수 없다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[2], expected: 1, unanswered: [r[3], r[4]], layout: togetherLayout(3) }), fails: CONFLICT },
        { what: '앞선 번호를 안다고 해도 충돌', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[2], expected: 3, layout: togetherLayout(3) }), fails: CONFLICT },
        { what: '같은 내용: 번호도 신호도 그대로', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[5], expected: 2, layout: togetherLayout(2) }), see: (a) => assert.equal(a.version, 2) },
        { what: '칸의 순서만 다른 같은 배치 · 같은 그림 · 없는 그림 지우기: 그대로', call: 'scene_save', who: 'owner', see: (a) => assert.deepEqual([a.version, a.arts], [2, { [A]: 1 }]),
          args: () => save({ requestId: r[6], expected: 2, layout: Object.fromEntries(Object.entries(togetherLayout(2)).reverse()), arts: [art(A, 'A')], drop: ['art-s11-9'] }) },
        { what: '그림만 바뀜: 그림의 번호는 배치의 새 번호', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[7], expected: 2, layout: togetherLayout(2), arts: [art(A, 'B')] }), signals: ['scene'], see: (a) => assert.deepEqual([a.version, a.arts], [3, { [A]: 3 }]) },
        { what: '그림을 지운다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[8], expected: 3, layout: togetherLayout(2), drop: [A] }), signals: ['scene'], see: (a) => assert.deepEqual([a.version, a.arts], [4, {}]) },
        { what: '같은 이름으로 다시 그린다: 번호가 다시 1이 되지 않는다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[9], expected: 4, layout: togetherLayout(2), arts: [art(A, 'A')] }), signals: ['scene'], see: (a) => assert.deepEqual([a.version, a.arts], [5, { [A]: 5 }]) },
        { what: '세대만 올라도 저장된다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[10], expected: 5, layout: togetherLayout(2), format: 2 }), signals: ['scene'], see: (a) => assert.equal(a.version, 6) },
        { what: '더 낮은 세대의 앱은 덮지 못한다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, layout: togetherLayout(3) }), fails: refused('더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.') },
        { what: '그림의 크기가 이름과 다르다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, layout: togetherLayout(3), format: 2, arts: [{ id: 'art-s11-1', data: art(A, 'A').data }] }), fails: BAD_ART },
        { what: '그림의 이름이 이상하다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, layout: togetherLayout(3), format: 2, arts: [{ id: 'mug', data: art(A, 'A').data }] }), fails: BAD_ART },
        { what: '요청 번호가 없다', call: 'scene_save', who: 'owner', args: () => save({ requestId: null, expected: 6, format: 2 }), fails: BAD_SCENE },
        { what: '방이 하나도 없는 배치', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, format: 2, layout: { ...togetherLayout(3), rooms: [] } }), fails: BAD_SCENE },
        { what: '형식 번호가 다른 배치', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, format: 2, layout: { ...togetherLayout(3), version: 2 } }), fails: BAD_SCENE },
        { what: '답을 못 받은 요청이 스물을 넘는다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, format: 2, unanswered: Array.from({ length: 21 }, () => randomUUID()) }), fails: BAD_SCENE },
        { what: '400,000바이트를 넘는 배치', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[11], expected: 6, format: 2, layout: { ...togetherLayout(3), note: 'y'.repeat(400_000) } }), fails: BAD_SCENE },
        { what: '거절된 저장은 아무것도 바꾸지 않았다', call: 'access', who: 'owner', see: (a) => assert.equal(a.version, 6) },
      ],
    },
    {
      title: '읽기: 번호가 같은 것은 본문 없이 번호만 · 내 저장이었는지 알려 준다',
      steps: [
        { what: '가진 것이 없으면 전부 온다', call: 'sync', who: 'alice', args: () => [{ scene: 0, pending: [], arts: {}, people: {} }], see: (a) => {
          assert.deepEqual(a.access.people, [alice.id, owner.id].sort());
          assert.deepEqual([a.scene.version, a.scene.format, a.scene.mine, a.scene.layout], [6, 2, false, togetherLayout(2)]);
          assert.deepEqual(a.arts, { now: { [A]: 5 }, changed: [art(A, 'A')] });
          assert.equal(a.chat, null, '채팅은 물을 때만');
        } },
        { what: '다 가졌으면 본문이 없다', call: 'sync', who: 'alice', args: () => [{ scene: 6, pending: [], arts: { [A]: 5 }, people: {}, chat: 0 }], see: (a) => {
          assert.equal('layout' in a.scene, false);
          assert.deepEqual(a.arts, { now: { [A]: 5 }, changed: [] });
          assert.deepEqual(a.chat.lines, []);
          assert.match(a.chat.day, /^\d{4}-\d{2}-\d{2}$/);
        } },
        { what: '서버의 마지막 저장이 내가 답을 못 받은 것이다', call: 'sync', who: 'owner', args: () => [{ scene: 5, pending: [r[9], r[10]], arts: { [A]: 4 }, people: {} }], see: (a) => {
          assert.equal(a.scene.mine, true);
          assert.deepEqual(a.scene.layout, togetherLayout(2));
          assert.equal(a.arts.changed.length, 1, '번호가 다르면(작아도 커도) 다시 온다');
        } },
        { what: '앞서 간 번호를 들고 와도(되돌린 서버) 전부 온다', call: 'sync', who: 'owner', args: () => [{ scene: 60, pending: [r[0]], arts: { [A]: 50 }, people: {} }], see: (a) => assert.deepEqual([a.scene.mine, 'layout' in a.scene, a.arts.changed.length], [false, true, 1]) },
        { what: '목록이 아닌 요청', call: 'sync', who: 'alice', args: () => [[1, 2]], fails: refused('사무실 읽기 요청이 올바르지 않아요.') },
        { what: '너무 긴 요청', call: 'sync', who: 'alice', args: () => [{ x: 'y'.repeat(41_000) }], fails: refused('사무실 읽기 요청이 올바르지 않아요.') },
      ],
    },
    {
      title: '내 책상과 캐릭터: 누구의 것인지는 로그인이 정하고 · 둘의 번호는 따로 오르며 · 같은 값이면 그대로',
      steps: [
        { what: '명단 밖', call: 'me_save', who: 'bob', args: () => ['desk', { items: [] }], fails: DENIED },
        { what: '캐릭터 1(모르는 칸은 버린다)', call: 'me_save', who: 'alice', args: () => ['avatar', { ...togetherAvatar('A'), extra: 1 }], signals: ['scene'], see: (a) => assert.deepEqual(a, { version: 1 }) },
        { what: '같은 캐릭터', call: 'me_save', who: 'alice', args: () => ['avatar', togetherAvatar('A')], see: (a) => assert.deepEqual(a, { version: 1 }) },
        { what: '책상 1', call: 'me_save', who: 'alice', signals: ['scene'], see: (a) => assert.deepEqual(a, { version: 1 }),
          args: () => ['desk', { items: [{ kind: 'drawn-1', x: -3, z: 4 }], look: { screens: 2 }, arts: [togetherDeskArt('drawn-1', 'A')] }] },
        { what: '소품 열하나', call: 'me_save', who: 'alice', args: () => ['desk', { items: Array.from({ length: 11 }, () => ({ kind: 'mug', x: 0, z: 0 })) }], fails: BAD_DESK },
        { what: '크기가 다른 소품 그림', call: 'me_save', who: 'alice', args: () => ['desk', { items: [], arts: [{ id: 'drawn-1', data: 'A'.repeat(1364) }] }], fails: BAD_DESK },
        { what: '소품 목록이 없는 책상', call: 'me_save', who: 'alice', args: () => ['desk', { look: {} }], fails: BAD_DESK },
        { what: '24,000바이트를 넘는 책상', call: 'me_save', who: 'alice', args: () => ['desk', { items: [], look: { note: 'y'.repeat(24_000) } }], fails: BAD_DESK },
        { what: '한 장이 모자란 캐릭터', call: 'me_save', who: 'alice', args: () => ['avatar', { ...togetherAvatar('A'), R: 'A' }], fails: BAD_AVATAR },
        { what: '모르는 칸에 저장', call: 'me_save', who: 'alice', args: () => ['seat', {}], fails: refused('저장할 내용의 모양이 올바르지 않아요.') },
        { what: '주인이 읽는다: 바뀐 사람의 본문', call: 'sync', who: 'owner', args: () => [{ scene: 6, pending: [], arts: { [A]: 5 }, people: {} }], see: (a) => {
          assert.deepEqual(a.people.now, { [alice.id]: [1, 1] });
          assert.deepEqual(a.people.desks, { [alice.id]: { items: [{ kind: 'drawn-1', x: -3, z: 4 }], look: { screens: 2 }, arts: [togetherDeskArt('drawn-1', 'A')] } });
          assert.deepEqual(a.people.avatars, { [alice.id]: togetherAvatar('A') });
        } },
        { what: '처음 모습으로(null)', call: 'me_save', who: 'alice', args: () => ['desk', null], signals: ['scene'], see: (a) => assert.deepEqual(a, { version: 2 }) },
        { what: '또 처음 모습으로: 그대로', call: 'me_save', who: 'alice', args: () => ['desk', null], see: (a) => assert.deepEqual(a, { version: 2 }) },
        { what: '되돌린 책상은 null 로 온다 · 안 바뀐 캐릭터는 오지 않는다', call: 'sync', who: 'owner', args: () => [{ scene: 6, pending: [], arts: { [A]: 5 }, people: { [alice.id]: [1, 1] } }],
          see: (a) => assert.deepEqual(a.people, { now: { [alice.id]: [2, 1] }, desks: { [alice.id]: null }, avatars: {} }) },
        { what: '주인도 자기 것을 둔다(남의 것은 그대로)', call: 'me_save', who: 'owner', args: () => ['desk', { items: [{ kind: 'mug', x: 1, z: 0 }] }], signals: ['scene'], see: (a) => assert.deepEqual(a, { version: 1 }) },
        { what: '둘의 번호', call: 'sync', who: 'alice', args: () => [{ scene: 6, pending: [], arts: {}, people: { [alice.id]: [2, 1], [owner.id]: [1, 0] } }], see: (a) => assert.deepEqual(a.people, { now: { [alice.id]: [2, 1], [owner.id]: [1, 0] }, desks: {}, avatars: {} }) },
      ],
    },
    {
      title: '채팅: 200자 · 10초에 다섯 줄 · 같은 요청은 한 줄 · 번호 뒤의 것만 · 어제 줄은 사라진다',
      steps: [
        { what: '명단 밖', call: 'chat_send', who: 'bob', args: () => [randomUUID(), 'x'], fails: DENIED },
        { what: '명단 밖의 읽기', call: 'chat_read', who: 'bob', args: () => [0], fails: DENIED },
        { what: '첫 줄: 공백과 줄바꿈은 한 칸으로, 이름은 서버가 채운다', call: 'chat_send', who: 'alice', args: () => [firstLine, ' 안녕\n\t하세요 '], signals: ['chat'], see: (a) => {
          first = a;
          assert.deepEqual([a.clientId, a.userId, a.name, a.body], [firstLine, alice.id, alice.name, '안녕 하세요']);
          assert.ok(a.id >= 1 && Number.isFinite(Date.parse(a.at)));
        } },
        { what: '같은 요청이 또 온다: 처음 줄 그대로', call: 'chat_send', who: 'alice', args: () => [firstLine, '다른 글'], see: (a) => assert.deepEqual(a, first) },
        { what: '남의 요청 번호', call: 'chat_send', who: 'owner', args: () => [firstLine, 'x'], fails: refused('채팅을 보낼 수 없어요.') },
        { what: '이모지도 한 자로 세어 200자', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '😀'.repeat(200)], signals: ['chat'], see: (a) => assert.equal([...a.body].length, 200) },
        { what: '201자', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '가'.repeat(201)], fails: BAD_CHAT },
        { what: '빈 글', call: 'chat_send', who: 'alice', args: () => [randomUUID(), ' \n '], fails: BAD_CHAT },
        { what: '화면이 다듬은 글(officeChatClean)과 서버가 다듬은 글이 같다', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '\r\n ㅎㅇ\u0007\u0085 반가워　 \t😀  '], signals: ['chat'],
          see: (a) => assert.deepEqual([a.body, a.body], ['ㅎㅇ 반가워 😀', officeChatClean('\r\n ㅎㅇ\u0007\u0085 반가워　 \t😀  ')]) },
        { what: '넷째 줄', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '넷'], signals: ['chat'] },
        { what: '다섯째 줄', call: 'chat_send', who: 'alice', args: () => [fifth = randomUUID(), '다섯'], signals: ['chat'] },
        { what: '10초에 여섯째', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '여섯'], fails: refused('조금만 천천히 말해 주세요.') },
        { what: '막힌 동안에도 이미 남은 줄의 다시 보내기는 된다', call: 'chat_send', who: 'alice', args: () => [fifth, '다섯'], see: (a) => assert.equal(a.body, '다섯') },
        { what: '다른 사람은 막히지 않는다', call: 'chat_send', who: 'owner', args: () => [randomUUID(), '주인'], signals: ['chat'], see: (a) => assert.equal(a.name, owner.name) },
        { what: '첫 줄 뒤의 것만, 차례대로', call: 'chat_read', who: 'owner', args: () => [first.id], see: (a) => assert.deepEqual(bodies(a), ['😀'.repeat(200), 'ㅎㅇ 반가워 😀', '넷', '다섯', '주인']) },
        { what: '처음이면 전부', call: 'sync', who: 'owner', args: () => [{ scene: 6, pending: [], arts: {}, people: {}, chat: 0 }], see: (a) => assert.deepEqual([a.chat.lines.length, a.chat.lines[0]], [6, first]) },
        { what: '이틀이 지난다', wait: 2 * 86_400_000 },
        { what: '다시 말할 수 있다', call: 'chat_send', who: 'alice', args: () => [randomUUID(), '오늘'], signals: ['chat'] },
        { what: '어제까지의 줄은 사라졌다(지우기는 신호를 내지 않는다)', call: 'chat_read', who: 'alice', args: () => [0], see: (a) => assert.deepEqual(bodies(a), ['오늘']) },
      ],
    },
    {
      title: '끄고 켜기: 꺼진 동안 채팅은 거절되고 지워지며 · 배치와 책상은 그대로 보인다',
      steps: [
        { what: '고른 사람이 끄기', call: 'live_set', who: 'alice', args: () => [false], fails: OWNER_ONLY },
        { what: '켤지 끌지가 없다', call: 'live_set', who: 'owner', args: () => [null], fails: refused('켤지 끌지가 올바르지 않아요.') },
        { what: '끈다', call: 'live_set', who: 'owner', args: () => [false], signals: ['access'], see: (a) => assert.deepEqual([a.live, a.room], [false, room]) },
        { what: '꺼진 동안 쓰기', call: 'chat_send', who: 'owner', args: () => [randomUUID(), 'x'], fails: LIVE_OFF },
        { what: '꺼진 동안 읽기', call: 'chat_read', who: 'alice', args: () => [0], fails: LIVE_OFF },
        { what: '꺼진 동안의 sync: 배치는 되고 채팅은 없다', call: 'sync', who: 'alice', args: () => [{ scene: 0, pending: [], arts: {}, people: {}, chat: 0 }], see: (a) => assert.deepEqual([a.access.live, a.chat, a.scene.layout], [false, null, togetherLayout(2)]) },
        { what: '또 끈다: 신호 없음', call: 'live_set', who: 'owner', args: () => [false], see: (a) => assert.equal(a.live, false) },
        { what: '켠다', call: 'live_set', who: 'owner', args: () => [true], signals: ['access'], see: (a) => assert.equal(a.live, true) },
        { what: '끄기 전의 채팅은 남아 있지 않다', call: 'chat_read', who: 'owner', args: () => [0], see: (a) => assert.deepEqual(a.lines, []) },
      ],
    },
    {
      title: '빼기: 바로 닫히고 방 이름이 바뀐다 · 다시 넣으면 책상이 그대로다',
      steps: [
        { what: '뺀다', call: 'viewer_set', who: 'owner', args: () => [alice.id, false], signals: ['access'], see: (a) => {
          assert.deepEqual(a.people, [owner.id]);
          assert.match(a.room, /^[0-9a-f]{32}$/);
          assert.notEqual(a.room, room);
          room = a.room;
        } },
        { what: '빠진 사람의 출입', call: 'access', who: 'alice', see: (a) => assert.deepEqual(a, CLOSED) },
        { what: '빠진 사람의 읽기', call: 'sync', who: 'alice', args: () => [{}], fails: DENIED },
        { what: '빠진 사람의 책상 저장', call: 'me_save', who: 'alice', args: () => ['desk', { items: [] }], fails: DENIED },
        { what: '빠진 사람의 채팅', call: 'chat_send', who: 'alice', args: () => [randomUUID(), 'x'], fails: DENIED },
        { what: '다시 넣는다: 방 이름은 그대로', call: 'viewer_set', who: 'owner', args: () => [alice.id, true], signals: ['access'], see: (a) => assert.equal(a.room, room) },
        { what: '책상과 캐릭터가 그대로다', call: 'sync', who: 'alice', args: () => [{}], see: (a) => assert.deepEqual([a.people.now[alice.id], a.people.avatars[alice.id]], [[2, 1], togetherAvatar('A')]) },
      ],
    },
    {
      title: '그림은 60장까지: 넘으면 통째로 거절되고, 한 장을 지우며 한 장을 더하는 것은 된다',
      steps: [
        { what: '예순 장을 채운다(앞의 한 장 포함)', call: 'scene_save', who: 'owner', signals: ['scene'], see: (a) => assert.deepEqual([a.version, Object.keys(a.arts).length], [7, 60]),
          args: () => save({ requestId: r[12], expected: 6, layout: togetherLayout(2), format: 2, arts: Array.from({ length: 59 }, (_, n) => art(`art-f11-${n + 1}`, 'A')) }) },
        { what: '예순한 장째', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[13], expected: 7, layout: togetherLayout(2), format: 2, arts: [art('art-f11-60', 'A')] }), fails: refused('그림은 60개까지 만들 수 있어요.') },
        { what: '하나 지우며 하나 더하기', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[13], expected: 7, layout: togetherLayout(2), format: 2, arts: [art('art-f11-60', 'A')], drop: [A] }), signals: ['scene'],
          see: (a) => assert.deepEqual([a.version, Object.keys(a.arts).length, a.arts['art-f11-60'], A in a.arts], [8, 60, 8, false]) },
      ],
    },
    {
      // 저장이 길에서 늦는 사이에 되돌리기를 눌러 서버와 같은 내용을 다시 보내는 길이다. 그 답이 '바뀐 것 없음'으로 끝나면
      // 늦은 저장의 expected 가 아직 맞는 번호라서, 되돌린 편집이 묻지 않고 살아난다.
      title: '답을 못 받은 저장이 남아 있으면 같은 내용이어도 번호가 오른다: 늦게 도착한 그 저장은 늘 PT409',
      steps: [
        { what: '저장 하나(r14)가 길에서 늦는 사이에 되돌려서 서버와 같은 내용을 보낸다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[15], expected: 8, unanswered: [r[14]], layout: togetherLayout(2), format: 2 }), signals: ['scene'],
          see: (a) => assert.deepEqual([a.version, a.arts['art-f11-60']], [9, 8], '그림의 번호는 그대로다') },
        { what: 'r14 가 이제 도착한다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[14], expected: 8, layout: togetherLayout(5), format: 2 }), fails: CONFLICT },
        { what: '답만 잃은 저장(r16): 서버에는 닿았다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[16], expected: 9, layout: togetherLayout(3), format: 2 }), signals: ['scene'], see: (a) => assert.equal(a.version, 10) },
        { what: 'r16 위에 이어 쓰는 저장(r17)이 늦는 사이에 r16 과 같은 내용을 또 보낸다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[18], expected: 9, unanswered: [r[16], r[17]], layout: togetherLayout(3), format: 2 }), signals: ['scene'], see: (a) => assert.equal(a.version, 11) },
        { what: 'r17 이 이제 도착한다', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[17], expected: 9, unanswered: [r[16]], layout: togetherLayout(4), format: 2 }), fails: CONFLICT },
        { what: '답을 다 받은 뒤의 같은 내용: 다시 번호도 신호도 그대로', call: 'scene_save', who: 'owner', args: () => save({ requestId: r[19], expected: 11, layout: togetherLayout(3), format: 2 }), see: (a) => assert.equal(a.version, 11) },
        { what: '되돌린 배치가 남아 있다', call: 'sync', who: 'owner', args: () => [{ scene: 8, pending: [], arts: {}, people: {} }], see: (a) => assert.deepEqual([a.scene.version, a.scene.layout], [11, togetherLayout(3)]) },
      ],
    },
  ];
}
