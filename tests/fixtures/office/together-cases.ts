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
    call: 'access' | 'viewer_set' | 'live_set' | 'sync' | 'scene_save' | 'me_save' | 'title_set' | 'doodle_save' | 'sticky_add' | 'sticky_remove' | 'loose_set' | 'chat_send' | 'chat_read'
      | 'sticky_add_at' | 'sticky_move' | 'deco_save' | 'noprank_set';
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

/** 한 글자로 채운 낙서(128×72점 16색의 글 13,308자). */
export const togetherDoodle = (letter: string) => letter.repeat(13_308);
/** 한 글자로 채운 또렷한 판(256×144점의 글 50,172자 — DEVLOG/migrations/2026-12-17-office-doodle-fine.sql). */
export const togetherDoodleFine = (letter: string) => letter.repeat(50_172);

/**
 * 책상에서 놀기(DEVLOG/migrations/2026-12-16-office-desk-fun.sql): 낙서 · 쪽지 · 나가 있는 물건. 앞 표와 따로, 빈 서버에서 첫 장부터 차례로 돈다.
 * 인자는 서버 글의 차례 그대로다(loose_set 은 [주인, 종류, 적힌 x, 적힌 z, 바닥 x, 바닥 z]). wait 는 쪽지의 때와 물건의 날도 그만큼 당긴다(하루 단위로만 쓴다).
 */
// 이전 SQL만 설치해 보는 호환성 검증과, 기한을 없앤 현재 미리보기가 이 표를 함께 쓴다.
export function deskFunCases(people: TogetherPeople, { permanentStickies = false } = {}): TogetherChapter[] {
  const { owner, alice, bob, admin } = people, DAY = 86_400_000, id = Array.from({ length: 16 }, () => randomUUID()), all = { doodles: {}, stickies: {}, loose: true };
  const [A, B, C] = ['A', 'B', 'C'].map(togetherDoodle), kept: Record<string, any> = {};
  type Call = Extract<TogetherStep, { call: string }>;
  const go = (call: Call['call'], what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = {}): TogetherStep => ({ what, call, who, args: () => args, ...rest });
  const draw = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Call>) => go('doodle_save', what, who, args, rest);
  const add = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = { signals: ['scene'] }) => go('sticky_add', what, who, args, rest);
  const off = (what: string, who: TogetherWho, paper: string, rest: Partial<Call> = { signals: ['scene'] }) => go('sticky_remove', what, who, [paper], { see: (a) => assert.deepEqual(a, { id: paper }), ...rest });
  const put = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = { see: (a) => assert.deepEqual(a, { ok: true }) }) => go('loose_set', what, who, args, rest);
  const version = (want: number) => (a: any) => { assert.deepEqual(Object.keys(a).sort(), ['at', 'version']); assert.equal(a.version, want); assert.equal(typeof a.at, want ? 'string' : 'object'); };
  const saved = (want: number): Partial<Call> => ({ signals: ['scene'], see: version(want) });
  const loose = (what: string, want: unknown[]): TogetherStep => go('sync', what, 'bob', [{ loose: true }], { see: (a) => assert.deepEqual([a.loose, a.doodles, a.stickies], [want, null, null]) });
  const texts = (want: Record<string, string[]>) => (a: any) => assert.deepEqual(Object.fromEntries(Object.entries(a.stickies.changed).map(([desk, papers]) => [desk, (papers as any[]).map((paper) => paper.text)])), want);
  const outside = (who: 'stranger' | 'admin'): TogetherStep[] => {
    const fails: TogetherFail = who === 'admin' ? DENIED : { code: '42501', says: '' }, what = who === 'admin' ? '명단 밖의 관리자' : '틀린 토큰';
    return [draw(`${what}: 그리기`, who, [alice.id, 0, A], { fails }), draw(`${what}: 지우기`, who, [bob.id, 1, null], { fails }), add(`${what}: 붙이기`, who, [alice.id, id[0], '몰래', 'pink'], { fails }),
      off(`${what}: 떼기`, who, id[0], { fails }), put(`${what}: 옮기기`, who, [alice.id, 'mug', 1, 2, 3, 4], { fails })];
  };
  const NOT_THERE = refused('사무실에 들어올 수 있는 사람의 모니터에만 그릴 수 있어요.'), BAD = refused('저장할 낙서의 모양이 올바르지 않아요.'), FIRST: TogetherFail = { code: 'PT409', says: '그사이 다른 사람이 먼저 그렸어요.' };
  const NOT_YOURS = refused('낙서는 자리 주인과 그린 사람만 지울 수 있어요.');
  const NO_DESK = refused('사무실에 들어올 수 있는 사람의 책상에만 붙일 수 있어요.'), LONG = refused('쪽지는 80자까지 쓸 수 있어요.'), COLOR = refused('쪽지의 색이 올바르지 않아요.');
  const FULL = refused('이 책상에는 쪽지를 6장까지 붙일 수 있어요.'), TWO = refused('한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.'), NOT_MINE = refused('쪽지는 받은 사람과 붙인 사람만 뗄 수 있어요.');
  const NO_THING = refused('지금은 그 물건을 옮길 수 없어요.'), SPOT = refused('물건의 자리가 올바르지 않아요.');
  return [{
    title: '낙서: 누구의 모니터에나 그리고 · 지우기는 자리 주인 · 그린 사람 · 사무실의 주인만 · 번호가 어긋나면 먼저 그린 쪽이 남는다',
    steps: [
      go('scene_save', '배치를 올린다', 'owner', [{ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] }], { signals: ['access'] }),
      go('viewer_set', '앨리스를 고른다', 'owner', [alice.id, true], { signals: ['access'] }), go('viewer_set', '밥을 고른다', 'owner', [bob.id, true], { signals: ['access'] }),
      go('sync', '묻지 않은 앱에는 셋 다 null', 'alice', [{}], { see: (a) => assert.deepEqual([a.doodles, a.stickies, a.loose], [null, null, null]) }),
      go('sync', '물으면 빈 것', 'alice', [all], { see: (a) => assert.deepEqual([a.doodles, a.stickies, a.loose], [{ now: {}, changed: {} }, { now: {}, changed: {} }, []]) }),
      ...outside('stranger'), ...outside('admin'),
      draw('없는 것을 지운다: 이미 그렇다', 'alice', [owner.id, 0, null], { see: version(0) }),
      draw('남의 모니터에 그린다', 'alice', [bob.id, 0, A], saved(1)),
      draw('답을 잃고 같은 것을 다시 보낸다: 신호 없음', 'alice', [bob.id, 0, A], { see: version(1) }),
      draw('본 번호가 다르면 덮지 않는다', 'owner', [bob.id, 0, B], { fails: FIRST }), draw('지우기도 같다', 'bob', [bob.id, 0, null], { fails: FIRST }),
      draw('본 번호가 맞으면 덮어 그린다', 'bob', [bob.id, 1, B], saved(2)),
      draw('자리 주인도 그린 사람도 아니면 못 지운다(22023 — 42501 이면 앱이 사무실을 닫는다)', 'alice', [bob.id, 2, null], { fails: NOT_YOURS }),
      draw('다시 그리고', 'alice', [bob.id, 2, C], saved(3)), draw('그린 사람이 지운다(번호는 는다)', 'alice', [bob.id, 3, null], saved(4)),
      draw('이미 지운 것을 또 지운다: 신호 없음', 'bob', [bob.id, 4, null], { see: version(4) }),
      draw('남이 그리고', 'alice', [bob.id, 4, A], saved(5)), draw('자리 주인이 지운다', 'bob', [bob.id, 5, null], saved(6)),
      draw('남이 그리고', 'alice', [bob.id, 6, A], saved(7)), draw('사무실의 주인이 지운다', 'owner', [bob.id, 7, null], saved(8)),
      draw('한 자가 모자란 글', 'alice', [bob.id, 8, A.slice(1)], { fails: BAD }), draw('base64 가 아닌 글자', 'alice', [bob.id, 8, '!' + A.slice(1)], { fails: BAD }),
      draw('줄바꿈이 섞인 글', 'alice', [bob.id, 8, A.slice(1) + '\n'], { fails: BAD }), draw('번호가 없다', 'alice', [bob.id, null, A], { fails: BAD }), draw('0보다 작은 번호', 'alice', [bob.id, -1, A], { fails: BAD }),
      draw('명단 밖의 사람의 모니터', 'owner', [admin.id, 0, A], { fails: NOT_THERE }), draw('없는 사람의 모니터', 'alice', ['nobody', 0, A], { fails: NOT_THERE }), draw('누구의 것인지 없음', 'alice', [null, 0, A], { fails: NOT_THERE }),
      draw('주인의 모니터에도 그린다', 'bob', [owner.id, 0, B], saved(1)),
      go('sync', '처음 받는다: 전부', 'alice', [all], {
        see: (a) => {
          assert.deepEqual(a.doodles.now, { [bob.id]: 8, [owner.id]: 1 });
          assert.deepEqual([a.doodles.changed[bob.id].data, a.doodles.changed[bob.id].by, a.doodles.changed[owner.id].data, a.doodles.changed[owner.id].by], [null, owner.id, B, bob.id]);
        },
      }),
      go('sync', '가진 번호와 같은 것은 오지 않고, 다른 것만 온다', 'alice', [{ doodles: { [bob.id]: 8, [owner.id]: 9 } }], { see: (a) => assert.deepEqual([a.doodles.now, Object.keys(a.doodles.changed), a.stickies], [{ [bob.id]: 8, [owner.id]: 1 }, [owner.id], null]) }),
    ],
  }, {
    title: '쪽지: 누구의 책상에나 · 한 책상에 여섯 장, 남의 책상에는 두 장 · 떼기는 받은 사람 · 붙인 사람 · 사무실의 주인',
    steps: [
      add('다듬어 붙는다', 'alice', [bob.id, id[0], ' 커피\r\n\t고마워요​ ', 'pink'], { signals: ['scene'], see: (a) => { const { at, ...rest } = a; assert.equal(typeof at, 'string'); assert.deepEqual(rest, { id: id[0], by: alice.id, text: '커피 고마워요', color: 'pink' }); } }),
      add('같은 번호로 다시: 이미 붙은 그 한 장', 'alice', [bob.id, id[0], '다른 글', 'blue'], { see: (a) => assert.equal(a.text, '커피 고마워요') }),
      add('남이 그 번호를 쓴다', 'owner', [alice.id, id[0], '가로채기', 'blue'], { fails: refused('쪽지를 붙일 수 없어요.') }),
      add('둘째 장 · 여든 자(이모지도 한 자)', 'alice', [bob.id, id[1], '\u{1F369}'.repeat(80), 'yellow']),
      add('남의 책상에 셋째 장', 'alice', [bob.id, id[2], '셋', 'yellow'], { fails: TWO }),
      ...[3, 4, 5, 6].map((n) => add(`자기 책상에는 자리가 찰 때까지 ${n}`, 'bob', [bob.id, id[n], `할 일 ${n}`, 'green'])),
      add('일곱째 장은 자기 책상에도 못 붙인다', 'bob', [bob.id, id[7], '일곱', 'green'], { fails: FULL }), add('사무실의 주인도 그렇다', 'owner', [bob.id, id[7], '일곱', 'green'], { fails: FULL }),
      add('여든한 자', 'alice', [owner.id, id[7], '가'.repeat(81), 'pink'], { fails: LONG }), add('보이지 않는 글자뿐', 'alice', [owner.id, id[7], ' ​\n', 'pink'], { fails: LONG }),
      add('글이 없다', 'alice', [owner.id, id[7], null, 'pink'], { fails: LONG }), add('번호가 없다', 'alice', [owner.id, null, '번호', 'pink'], { fails: LONG }),
      add('없는 색', 'alice', [owner.id, id[7], '색', 'red'], { fails: COLOR }), add('색이 없다', 'alice', [owner.id, id[7], '색', null], { fails: COLOR }),
      add('명단 밖의 책상', 'owner', [admin.id, id[7], '밖', 'pink'], { fails: NO_DESK }), add('누구의 책상인지 없음', 'alice', [null, id[7], '밖', 'pink'], { fails: NO_DESK }),
      add('주인의 책상에 붙인다', 'bob', [owner.id, id[8], '고생하셨어요', 'blue']),
      off('남의 책상의 남의 쪽지는 못 뗀다', 'alice', id[8], { fails: NOT_MINE }),
      off('붙인 사람이 뗀다', 'alice', id[1]), off('받은 사람이 뗀다', 'bob', id[0]), off('사무실의 주인이 뗀다', 'owner', id[3]),
      off('이미 없는 것을 뗀다: 신호 없음', 'alice', id[0], {}),
      go('sync', '처음 받는다: 책상마다 붙인 차례로', 'alice', [all], { see: (a) => { kept.marks = a.stickies.now; texts({ [bob.id]: ['할 일 4', '할 일 5', '할 일 6'], [owner.id]: ['고생하셨어요'] })(a); assert.deepEqual(Object.keys(a.stickies.now).sort(), [bob.id, owner.id].sort()); } }),
      { what: '표식이 같으면 오지 않는다', call: 'sync', who: 'alice', args: () => [{ stickies: kept.marks }], see: (a) => { assert.deepEqual(a.stickies, { now: kept.marks, changed: {} }); assert.equal(a.doodles, null); } },
      add('한 책상만 바뀐다', 'alice', [owner.id, id[9], '저도요', 'purple']),
      { what: '표식이 달라진 책상의 것만 온다', call: 'sync', who: 'alice', args: () => [{ stickies: kept.marks }], see: texts({ [owner.id]: ['고생하셨어요', '저도요'] }) },
      { what: '열사흘', wait: 13 * DAY },
      go('sync', '아직 있다', 'bob', [all], { see: (a) => assert.equal(Object.keys(a.stickies.now).length, 2) }),
      add('열사흘째에 새로 붙인 것', 'owner', [alice.id, id[10], '새것', 'pink']),
      { what: '하루 더', wait: DAY },
      ...(permanentStickies ? [
        go('sync', '열나흘 전 쪽지도 그대로 남는다', 'bob', [all], { see: texts({ [bob.id]: ['할 일 4', '할 일 5', '할 일 6'], [owner.id]: ['고생하셨어요', '저도요'], [alice.id]: ['새것'] }) }),
        add('다른 쪽지를 붙여도 오래된 쪽지를 치우지 않는다', 'alice', [bob.id, id[11], '다시', 'pink']),
      ] : [
        go('sync', '옛 서버에서는 열나흘이 지난 것은 보이지 않는다', 'bob', [all], { see: texts({ [alice.id]: ['새것'] }) }),
        add('옛 서버는 붙일 때 지난 것을 치운다', 'alice', [bob.id, id[11], '다시', 'pink'], { signals: ['scene', 'scene'] }),
      ]),
      add('한 장 더 붙이면 신호는 하나다', 'alice', [bob.id, id[12], '둘', 'pink']),
    ],
  }, {
    title: '물건: 누구의 것이나 옮기고 · 신호가 없으며 · 오늘(한국)만 남는다 · 명단에서 빠진 사람의 것은 아무것도 안 보인다',
    steps: [
      put('남의 머그컵을 바닥에 둔다', 'alice', [bob.id, 'mug', 1, 2, 10.126, -3.5]), loose('소수 둘째 자리까지 적힌다', [[bob.id, 'mug', 1, 2, 10.13, -3.5]]),
      put('다른 사람이 또 옮긴다', 'owner', [bob.id, 'mug', 1, 2, 11, -0.001]), loose('한 줄이다', [[bob.id, 'mug', 1, 2, 11, 0]]),
      put('같은 종류의 다른 물건', 'bob', [bob.id, 'mug', -3, 2, 5, 5]), loose('옮긴 차례로', [[bob.id, 'mug', 1, 2, 11, 0], [bob.id, 'mug', -3, 2, 5, 5]]),
      put('책상에 다시 둔다', 'alice', [bob.id, 'mug', 1, 2, null, null]), put('이미 제자리다', 'alice', [bob.id, 'mug', 1, 2, null, null]), loose('하나만 남는다', [[bob.id, 'mug', -3, 2, 5, 5]]),
      ...([['자리가 반쪽이다', ['mug', 1, 2, 3, null]], ['방 밖의 자리', ['mug', 1, 2, 1089, 0]], ['적힌 자리가 벗어났다', ['mug', 65, 2, 3, 4]], ['종류의 이름이 아니다', ['머그', 1, 2, 3, 4]], ['긴 이름', ['a'.repeat(25), 1, 2, 3, 4]], ['종류가 없다', [null, 1, 2, 3, 4]], ['적힌 자리가 없다', ['mug', null, 2, 3, 4]]] as [string, unknown[]][])
        .map(([what, rest]) => put(what, 'alice', [bob.id, ...rest], { fails: SPOT })),
      put('명단 밖의 사람의 것', 'alice', [admin.id, 'mug', 1, 2, 3, 4], { fails: NO_THING }), put('누구의 것인지 없음', 'alice', [null, 'mug', 1, 2, 3, 4], { fails: NO_THING }),
      ...Array.from({ length: 39 }, (_, n) => put(`마흔까지 ${n}`, 'alice', [alice.id, 'plant', n, 0, n, 1])),
      put('마흔한 번째는 못 둔다', 'alice', [alice.id, 'plant', 39, 0, 3, 4], { fails: refused('오늘은 바닥에 더 둘 수 없어요.') }),
      put('이미 나가 있는 것은 옮긴다', 'bob', [bob.id, 'mug', -3, 2, 6, 6]),
      { what: '날이 바뀐다', wait: DAY }, loose('모두 제자리다', []),
      put('오늘의 첫 물건', 'bob', [bob.id, 'mug', 1, 2, 7, 7]), loose('오늘 것만', [[bob.id, 'mug', 1, 2, 7, 7]]),
      go('viewer_set', '밥을 뺀다', 'owner', [bob.id, false], { signals: ['access'] }),
      draw('빠진 사람의 모니터', 'alice', [bob.id, 8, A], { fails: NOT_THERE }), add('빠진 사람의 책상', 'alice', [bob.id, id[13], '어디', 'pink'], { fails: NO_DESK }), put('빠진 사람의 물건', 'alice', [bob.id, 'mug', 1, 2, 3, 4], { fails: NO_THING }),
      draw('빠진 사람은 그리지 못한다', 'bob', [alice.id, 0, A], { fails: DENIED }),
      go('sync', '빠진 사람의 낙서와 쪽지는 오지 않는다', 'alice', [all], { see: (a) => assert.deepEqual([Object.keys(a.doodles.now), Object.keys(a.stickies.now).sort()], [[owner.id], permanentStickies ? [owner.id, alice.id].sort() : [alice.id]]) }),
    ],
  }];
}

/**
 * 쪽지의 자리(v1.163.0, DEVLOG/migrations/2026-12-17-office-sticky-place.sql)의 장. 책상에서 놀기 뒤에 아무것도 없는 서버에서 돈다.
 * sticky_add_at 의 인자는 [누구의 책상, 번호, 글, 색, x, y, 크기], sticky_move 는 [번호, x, y, 크기] 이고 답은 쪽지 한 장(자리 포함)이다.
 */
export function stickyPlaceCases(people: TogetherPeople, { permanentStickies = false } = {}): TogetherChapter[] {
  const { owner, alice, bob } = people, DAY = 86_400_000, id = Array.from({ length: 8 }, () => randomUUID()), kept: Record<string, any> = {};
  type Call = Extract<TogetherStep, { call: string }>;
  const go = (call: Call['call'], what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = {}): TogetherStep => ({ what, call, who, args: () => args, ...rest });
  const at = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = { signals: ['scene'] }) => go('sticky_add_at', what, who, args, rest);
  const move = (what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = { signals: ['scene'] }) => go('sticky_move', what, who, args, rest);
  const placed = (x: number, y: number, size: number) => (a: any) => assert.deepEqual([a.x, a.y, a.size], [x, y, size]);
  const PLACE = refused('쪽지의 자리가 올바르지 않아요.'), GONE: TogetherFail = { code: 'PT409', says: '그사이 쪽지가 떨어졌어요.' }, NOT_MOVER = refused('쪽지는 받은 사람과 붙인 사람만 옮길 수 있어요.');
  const TWO = refused('한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.');
  return [{
    title: '쪽지의 자리: 놓은 자리에 붙고 · 받은 사람 · 붙인 사람 · 사무실의 주인이 옮기고 크기를 바꾸며 · 자리가 바뀌면 그 책상의 표식이 바뀐다',
    steps: [
      go('scene_save', '배치를 올린다', 'owner', [{ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] }], { signals: ['access'] }),
      go('viewer_set', '앨리스를 고른다', 'owner', [alice.id, true], { signals: ['access'] }), go('viewer_set', '밥을 고른다', 'owner', [bob.id, true], { signals: ['access'] }),
      at('놓은 자리에 붙는다(자리는 소수 셋째 · 크기는 둘째 자리까지)', 'alice', [bob.id, id[0], '여기', 'pink', 0.1234, 0.9, 1.234], {
        signals: ['scene'], see: (a) => { const { at: when, ...rest } = a; assert.equal(typeof when, 'string'); assert.deepEqual(rest, { id: id[0], by: alice.id, text: '여기', color: 'pink', x: 0.123, y: 0.9, size: 1.23 }); },
      }),
      at('같은 번호로 다시: 이미 붙은 그 한 장(자리도 그대로)', 'alice', [bob.id, id[0], '여기', 'pink', 0.5, 0.5, 1], { see: placed(0.123, 0.9, 1.23) }),
      ...([['오른쪽 밖', [1.01, 0.5, 1]], ['위쪽 밖', [0.5, -0.01, 1]], ['너무 작다', [0.5, 0.5, 0.59]], ['너무 크다', [0.5, 0.5, 2.01]], ['자리가 반쪽', [null, 0.5, 1]], ['크기가 없다', [0.5, 0.5, null]], ['숫자가 아니다', [Number.NaN, 0.5, 1]]] as [string, unknown[]][])
        .map(([what, place]) => at(`붙일 자리: ${what}`, 'alice', [bob.id, id[1], '자리', 'pink', ...place], { fails: PLACE })),
      at('글이 틀리면 글의 거절이 먼저다', 'alice', [bob.id, id[1], '', 'pink', 2, 2, 9], { fails: refused('쪽지는 80자까지 쓸 수 있어요.') }),
      go('sticky_add', '옛 앱이 붙인 것에는 자리가 없다', 'alice', [owner.id, id[1], '옛 앱', 'blue'], { signals: ['scene'], see: (a) => assert.deepEqual(['x', 'y', 'size'].filter((key) => key in a), []) }),
      at('둘째 장', 'alice', [bob.id, id[2], '둘', 'yellow', 0.9, 0.1, 0.6], { signals: ['scene'], see: placed(0.9, 0.1, 0.6) }),
      at('남의 책상의 한도는 그대로', 'alice', [bob.id, id[3], '셋', 'yellow', 0.5, 0.5, 1], { fails: TWO }),
      go('sync', '맞추기의 답에 자리가 실린다(옛 앱이 붙인 것은 없다)', 'alice', [{ stickies: {} }], {
        see: (a) => {
          kept.marks = a.stickies.now;
          const where = (desk: string) => a.stickies.changed[desk].map((paper: any) => [paper.id, paper.x ?? null, paper.y ?? null, paper.size ?? null]);
          assert.deepEqual([where(bob.id), where(owner.id)], [[[id[0], 0.123, 0.9, 1.23], [id[2], 0.9, 0.1, 0.6]], [[id[1], null, null, null]]]);
        },
      }),
      move('받은 사람이 옮긴다', 'bob', [id[0], 0.5, 0.5, 1], { signals: ['scene'], see: (a) => { assert.equal(a.text, '여기'); placed(0.5, 0.5, 1)(a); } }),
      move('같은 자리로 또: 신호 없음', 'bob', [id[0], 0.5, 0.5, 1], { see: placed(0.5, 0.5, 1) }),
      { what: '자리가 바뀐 책상의 것만 온다', call: 'sync', who: 'alice', args: () => [{ stickies: kept.marks }], see: (a) => assert.deepEqual(Object.keys(a.stickies.changed), [bob.id]) },
      move('붙인 사람이 크기를 바꾼다', 'alice', [id[0], 0.5, 0.5, 2], { signals: ['scene'], see: placed(0.5, 0.5, 2) }),
      move('사무실의 주인이 옮긴다', 'owner', [id[2], 0.25, 0.75, 1.5], { signals: ['scene'], see: placed(0.25, 0.75, 1.5) }),
      move('받은 사람도 붙인 사람도 아니면 못 옮긴다', 'bob', [id[1], 0.5, 0.5, 1], { fails: NOT_MOVER }),
      move('옛 앱이 붙인 것에 받은 사람이 자리를 준다', 'owner', [id[1], 0.2, 0.3, 0.8], { signals: ['scene'], see: placed(0.2, 0.3, 0.8) }),
      move('옮길 자리가 틀렸다', 'bob', [id[0], 0.5, 1.5, 1], { fails: PLACE }), move('번호가 없다', 'bob', [null, 0.5, 0.5, 1], { fails: PLACE }),
      move('없는 쪽지', 'bob', [id[4], 0.5, 0.5, 1], { fails: GONE }),
      move('틀린 토큰', 'stranger', [id[0], 0.5, 0.5, 1], { fails: { code: '42501', says: '' } }), move('명단 밖의 관리자', 'admin', [id[0], 0.5, 0.5, 1], { fails: DENIED }),
      go('sticky_remove', '받은 사람이 뗀다', 'bob', [id[2]], { signals: ['scene'] }), move('뗀 쪽지는 옮기지 못한다', 'alice', [id[2], 0.5, 0.5, 1], { fails: GONE }),
      { what: '열나흘', wait: 14 * DAY },
      permanentStickies
        ? move('열나흘이 지나도 옮길 수 있다', 'bob', [id[0], 0.1, 0.1, 1], { signals: ['scene'], see: placed(0.1, 0.1, 1) })
        : move('옛 서버에서는 열나흘이 지난 것도 떨어진 것이다', 'bob', [id[0], 0.1, 0.1, 1], { fails: GONE }),
    ],
  }];
}

/** 세운 그림의 옆면 · 뒷면처럼 앞면과 같은 길이의 글. */
export const togetherFace = (id: string, letter: string) => togetherArt(id, letter).data;

/**
 * 계정에 적는 '장난 받지 않기'(DEVLOG/migrations/2026-12-20-office-noprank.sql)의 장. 아무것도 없는 서버에서 시작한다.
 * noprank_set 의 인자는 [누구의, 켬/끔] 이고 답은 {"on": 그 값} 이다. 맞추기는 묻는 앱(have 에 "noprank": true)에게만 { 계정: 켬/끔 } 을 싣는다.
 */
export function noPrankCases(people: TogetherPeople): TogetherChapter[] {
  const { owner, alice, bob, admin } = people;
  type Call = Extract<TogetherStep, { call: string }>;
  const go = (call: Call['call'], what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = {}): TogetherStep => ({ what, call, who, args: () => args, ...rest });
  const MINE = refused('내 설정만 바꿀 수 있어요.'), BAD = refused('설정의 모양이 올바르지 않아요.');
  const on = (value: boolean) => (a: any) => assert.deepEqual(a, { on: value });
  return [{
    title: '장난 받지 않기: 자기 것만(주인도 남의 것은 22023) · 같은 값은 쓰지 않고 · 묻는 앱에만 적은 사람의 켬/끔이 · 명단 밖의 것은 싣지 않는다',
    steps: [
      go('scene_save', '배치를 올린다', 'owner', [{ expected: 0, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] }], { signals: ['access'] }),
      go('viewer_set', '앨리스를 고른다', 'owner', [alice.id, true], { signals: ['access'] }), go('viewer_set', '밥을 고른다', 'owner', [bob.id, true], { signals: ['access'] }),
      go('sync', '아무도 적지 않았으면 빈 것이다(칸은 있다)', 'bob', [{ noprank: true }], { see: (a) => assert.deepEqual(a.noprank, {}) }),
      go('noprank_set', '앨리스가 켠다', 'alice', [alice.id, true], { signals: ['scene'], see: on(true) }),
      go('noprank_set', '같은 값: 쓰지 않는다(신호 없음)', 'alice', [alice.id, true], { see: on(true) }),
      go('noprank_set', '밥은 앨리스의 것을 바꾸지 못한다(22023 — 42501 이면 앱이 사무실을 닫는다)', 'bob', [alice.id, false], { fails: MINE }),
      go('noprank_set', '주인도 남의 것은 못 바꾼다', 'owner', [alice.id, false], { fails: MINE }),
      go('noprank_set', '누구의 것인지 없음', 'alice', [null, true], { fails: BAD }),
      go('noprank_set', '켬/끔이 아니다', 'alice', [alice.id, null], { fails: BAD }),
      go('noprank_set', '틀린 토큰', 'stranger', [alice.id, true], { fails: { code: '42501', says: '' } }),
      go('noprank_set', '명단 밖의 관리자는 자기 것도 못 적는다', 'admin', [admin.id, true], { fails: DENIED }),
      go('noprank_set', '밥이 끈 것도 적힌다(적은 적 없음과 다르다)', 'bob', [bob.id, false], { signals: ['scene'], see: on(false) }),
      go('noprank_set', '주인도 자기 것은 적는다', 'owner', [owner.id, true], { signals: ['scene'], see: on(true) }),
      go('sync', '묻는 앱에는 적은 사람 모두의 켬/끔', 'alice', [{ noprank: true }], { see: (a) => assert.deepEqual(a.noprank, { [owner.id]: true, [alice.id]: true, [bob.id]: false }) }),
      go('sync', '묻지 않은 앱(v1.169.0)의 답에는 그 칸이 아예 없다', 'alice', [{}], { see: (a) => assert.equal('noprank' in a, false) }),
      go('sync', '참이 아닌 물음도 묻지 않은 것이다', 'alice', [{ noprank: 1 }], { see: (a) => assert.equal('noprank' in a, false) }),
      go('noprank_set', '앨리스가 끈다', 'alice', [alice.id, false], { signals: ['scene'], see: on(false) }),
      go('viewer_set', '밥을 뺀다', 'owner', [bob.id, false], { signals: ['access'] }),
      go('sync', '명단에서 빠진 사람의 것은 싣지 않는다', 'alice', [{ noprank: true }], { see: (a) => assert.deepEqual(a.noprank, { [owner.id]: true, [alice.id]: false }) }),
      go('noprank_set', '빠진 밥은 못 적는다', 'bob', [bob.id, true], { fails: DENIED }),
    ],
  }];
}

/**
 * 손님 그림 묶음과 세운 그림의 옆면 · 뒷면(DEVLOG/migrations/2026-12-18-office-guest-art.sql)의 장 둘. 아무것도 없는 서버에서 시작하고, 둘째 장은 첫 장에 이어 돈다.
 * deco_save 의 인자는 [누구의, 본 번호, 묶음] 이고 답은 {"version": n} 이다.
 * 옆면 · 뒷면: 원소에 칸이 있으면 그 값(null 은 비움), 칸이 없으면(옛 앱) 앞면이 그대로일 때만 남긴다. 바닥 그림은 null 만 받는다.
 * 앞면이 같아도 옆면 · 뒷면이 달라지면 번호가 오르고 신호가 간다 — 셋 다 같으면 아무것도 쓰지 않는다.
 */
export function guestArtCases(people: TogetherPeople): TogetherChapter[] {
  const { alice, bob, admin } = people;
  type Call = Extract<TogetherStep, { call: string }>;
  const go = (call: Call['call'], what: string, who: TogetherWho, args: unknown[], rest: Partial<Call> = {}): TogetherStep => ({ what, call, who, args: () => args, ...rest });
  const stand = togetherArt('art-s11-1', 'A'), flat = togetherArt('art-f21-2', 'B');
  const item = (id: string, art: string, x: number, z: number, rot = 0) => ({ id, art, x, z, rot });
  const deco = { arts: [{ ...stand, side: togetherFace('art-s11-1', 'C') }, flat], items: [item('g-1', 'art-s11-1', 2.5, 3), item('g-2', 'art-f21-2', 4, 1, 1)] };
  const version = (n: number) => (a: any) => assert.deepEqual(a, { version: n });
  const BAD = refused('저장할 그림의 모양이 올바르지 않아요.'), NOT_MINE = refused('내가 놓은 그림만 고칠 수 있어요.');
  const with_ = (patch: (copy: any) => void) => { const copy = structuredClone(deco); patch(copy); return copy; };
  const save = (expected: number, arts: unknown[]) => [{ expected, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts, drop: [] }];
  const piece = (a: any, id: string) => a.arts.changed.find((one: any) => one.id === id);
  return [{
    title: '손님 그림: 명단의 사람은 자기 묶음만 · 사무실의 주인은 남의 것도 치우고 · 번호가 어긋나면 PT409 · 같은 것은 쓰지 않으며 · 묻는 앱에만 실린다',
    steps: [
      go('scene_save', '배치를 올린다', 'owner', save(0, []), { signals: ['access'] }),
      go('viewer_set', '앨리스를 고른다', 'owner', [alice.id, true], { signals: ['access'] }), go('viewer_set', '밥을 고른다', 'owner', [bob.id, true], { signals: ['access'] }),
      go('deco_save', '앨리스가 자기 묶음을 저장한다', 'alice', [alice.id, 0, deco], { signals: ['scene'], see: version(1) }),
      go('deco_save', '같은 것을 다시: 쓰지 않는다(본 번호가 옛것이어도)', 'alice', [alice.id, 0, deco], { see: version(1) }),
      go('deco_save', '모르는 칸은 버리고 null 은 없는 면이다 — 그래서 같은 것이다', 'alice', [alice.id, 1, { ...deco, junk: 1, arts: deco.arts.map((art) => ({ ...art, back: null, more: 'x' })) }], { see: version(1) }),
      go('deco_save', '밥은 앨리스의 것을 고치지 못한다', 'bob', [alice.id, 1, null], { fails: NOT_MINE }),
      go('deco_save', '옛 번호는 PT409', 'alice', [alice.id, 0, null], { fails: CONFLICT }),
      go('deco_save', '앞면은 그대로 옆면만 고친다: 번호가 오르고 신호가 간다', 'alice', [alice.id, 1, with_((c) => { c.arts[0].side = togetherFace('art-s11-1', 'D'); })], { signals: ['scene'], see: version(2) }),
      go('deco_save', '옆면을 되돌린다(바닥 그림의 옆면 · 뒷면은 null — 없음)', 'alice', [alice.id, 2, with_((c) => { c.arts[1].side = null; c.arts[1].back = null; })], { signals: ['scene'], see: version(3) }),
      ...([
        ['그림 7장', with_((c) => { c.arts = Array.from({ length: 7 }, (_, n) => togetherArt(`art-s11-${n + 1}`, 'A')); c.items = []; })],
        ['놓은 것 13개', with_((c) => { c.items = Array.from({ length: 13 }, (_, n) => item(`g-${n}`, 'art-s11-1', n, 0)); })],
        ['그림의 길이가 칸 수와 다르다', with_((c) => { c.arts[0].data = c.arts[0].data.slice(1); })],
        ['바닥 그림에 옆면', with_((c) => { c.arts[1].side = togetherFace('art-f21-2', 'C'); })],
        ['옆면의 길이가 앞면과 다르다', with_((c) => { c.arts[0].side = c.arts[0].side.slice(4); })],
        ['뒷면이 글이 아니다', with_((c) => { c.arts[0].back = 7; })],
        ['같은 그림이 둘', with_((c) => { c.arts.push(stand); })],
        ['묶음에 없는 그림을 놓았다', with_((c) => { c.items[0].art = 'art-s11-9'; })],
        ['돌린 횟수가 4', with_((c) => { c.items[0].rot = 4; })],
        ['자리가 숫자가 아니다', with_((c) => { c.items[0].x = '1'; })],
        ['놓은 것의 이름이 겹친다', with_((c) => { c.items[1].id = 'g-1'; })],
        ['놓은 것의 칸이 없다', with_((c) => { delete c.items; })],
        ['묶음이 배열이다', []],
      ] as [string, unknown][]).map(([what, value]) => go('deco_save', `모양: ${what}`, 'alice', [alice.id, 3, value], { fails: BAD })),
      go('deco_save', '번호가 틀렸다', 'alice', [alice.id, -1, null], { fails: BAD }),
      go('deco_save', '틀린 토큰', 'stranger', [alice.id, 3, null], { fails: { code: '42501', says: '' } }),
      go('deco_save', '명단 밖의 관리자', 'admin', [admin.id, 0, deco], { fails: DENIED }),
      go('deco_save', '주인도 명단 밖의 사람 것은 못 적는다', 'owner', [admin.id, 0, deco], { fails: refused('고를 사람이 올바르지 않아요.') }),
      go('deco_save', '저장한 적 없는 밥이 치운다: 쓸 것이 없다', 'bob', [bob.id, 0, null], { see: version(0) }),
      go('sync', '묻는 앱에는 묶음이 온다', 'bob', [{ deco: {} }], { see: (a) => assert.deepEqual(a.deco, { now: { [alice.id]: 3 }, changed: { [alice.id]: deco } }) }),
      go('sync', '번호가 같으면 본문은 오지 않는다', 'bob', [{ deco: { [alice.id]: 3 } }], { see: (a) => assert.deepEqual(a.deco, { now: { [alice.id]: 3 }, changed: {} }) }),
      go('sync', '묻지 않은 앱(v1.163.0)의 답에는 그 칸이 아예 없다', 'bob', [{}], { see: (a) => assert.equal('deco' in a, false) }),
      go('deco_save', '사무실의 주인이 앨리스의 것을 치운다', 'owner', [alice.id, 3, null], { signals: ['scene'], see: version(4) }),
      go('sync', '치운 것은 null 로 온다', 'alice', [{ deco: { [alice.id]: 3 } }], { see: (a) => assert.deepEqual(a.deco, { now: { [alice.id]: 4 }, changed: { [alice.id]: null } }) }),
      go('deco_save', '빈 묶음도 묶음이다', 'alice', [alice.id, 4, { arts: [], items: [] }], { signals: ['scene'], see: version(5) }),
      go('viewer_set', '밥을 뺀다', 'owner', [bob.id, false], { signals: ['access'] }),
      go('deco_save', '빠진 밥은 못 적는다', 'bob', [bob.id, 0, deco], { fails: DENIED }),
      go('viewer_set', '앨리스를 뺀다', 'owner', [alice.id, false], { signals: ['access'] }),
      go('sync', '명단에서 빠진 사람의 것은 싣지 않는다', 'owner', [{ deco: {} }], { see: (a) => assert.deepEqual(a.deco, { now: {}, changed: {} }) }),
      go('viewer_set', '앨리스를 다시 고른다', 'owner', [alice.id, true], { signals: ['access'] }),
    ],
  }, {
    title: '세운 그림의 옆면 · 뒷면: 받아 적고 · 옛 앱이 앞면을 그대로 보내면 남고 · 앞면을 고치면 비우며 · 옆면만 고쳐도 번호가 오르고 · 없는 그림의 답은 앞 글과 같다',
    steps: [
      go('scene_save', '세운 그림에 옆면 · 뒷면', 'owner', save(1, [{ ...stand, side: togetherFace(stand.id, 'S'), back: togetherFace(stand.id, 'K') }, flat]), { signals: ['scene'], see: (a) => assert.equal(a.version, 2) }),
      go('sync', '맞추기의 그림에 실린다(없는 그림은 id · data 뿐)', 'alice', [{}], {
        see: (a) => assert.deepEqual([piece(a, stand.id), piece(a, flat.id)], [{ ...stand, side: togetherFace(stand.id, 'S'), back: togetherFace(stand.id, 'K') }, flat]),
      }),
      go('scene_save', '옛 앱이 앞면 그대로 보낸다: 그대로(번호 · 신호 없음)', 'owner', save(2, [stand]), { see: (a) => assert.equal(a.version, 2) }),
      go('scene_save', '새 앱이 옆면만 비운다(null)', 'owner', save(2, [{ ...stand, side: null, back: togetherFace(stand.id, 'K') }]), { signals: ['scene'], see: (a) => assert.equal(a.version, 3) }),
      go('sync', '뒷면만 남았다', 'alice', [{}], { see: (a) => assert.deepEqual(piece(a, stand.id), { ...stand, back: togetherFace(stand.id, 'K') }) }),
      go('scene_save', '옛 앱이 앞면을 고친다: 옆면 · 뒷면이 비워진다', 'owner', save(3, [togetherArt(stand.id, 'Z')]), { signals: ['scene'], see: (a) => assert.equal(a.version, 4) }),
      go('sync', '앞면뿐이다', 'alice', [{}], { see: (a) => assert.deepEqual(piece(a, stand.id), togetherArt(stand.id, 'Z')) }),
      go('scene_save', '새 앱이 없는 면을 null 로 싣는다: 셋 다 같아 그대로(번호 · 신호 없음)', 'owner', save(4, [{ ...togetherArt(stand.id, 'Z'), side: null, back: null }, { ...flat, side: null, back: null }]), {
        see: (a) => { assert.equal(a.version, 4); assert.equal(a.arts[stand.id], 4); },
      }),
      go('scene_save', '앞면은 그대로 옆면만 그린다: 그 그림의 번호가 오르고 신호가 간다', 'owner', save(4, [{ ...togetherArt(stand.id, 'Z'), side: togetherFace(stand.id, 'S'), back: null }]), {
        signals: ['scene'], see: (a) => { assert.equal(a.version, 5); assert.equal(a.arts[stand.id], 5); },
      }),
      go('sync', '옆면이 실린다(뒷면은 없다)', 'alice', [{}], { see: (a) => assert.deepEqual(piece(a, stand.id), { ...togetherArt(stand.id, 'Z'), side: togetherFace(stand.id, 'S') }) }),
      go('scene_save', '바닥 그림에는 옆면이 없다', 'owner', save(5, [{ ...flat, side: togetherFace(flat.id, 'S') }]), { fails: BAD_ART }),
      go('scene_save', '옆면의 길이가 앞면과 다르다', 'owner', save(5, [{ ...stand, back: togetherFace('art-s21-1', 'S') }]), { fails: BAD_ART }),
      go('scene_save', '옆면이 글도 null 도 아니다', 'owner', save(5, [{ ...togetherArt(stand.id, 'Z'), side: 7 }]), { fails: BAD_ART }),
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
