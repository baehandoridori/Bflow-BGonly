/** 고칠 때 어느 길로(그림을 보고 · 주문서부터), 어디까지(표시한 곳만 · 그림 전체) 다시 그릴지 정하는 표 (설계 5.3 · 7.3). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { baeEditCarry, fixRoute, picKindOf, type BaePicKind } from '../src/shared/bae/edit/route.ts';
import { autoScope, fixReady } from '../src/shared/bae/edit/scope.ts';
import { baeMatChanges, baeMatSentence, type BaeMatField, type BaeMatSnap } from '../src/shared/bae/edit/materials.ts';
import type { BaeEditRecord, BaeMark } from '../src/shared/bae/edit/marks.ts';

for (const [pic, scope, ink, changed, by, carry] of [
  // 주문서로 그린 그림: 재료(러프 · 설명 · 기준 배경 · 실내/실외 · 투시 · 그림체 기준)를 바꿨을 때만 주문서부터
  ['order', 'marks', false, [], 'picture', null], ['order', 'marks', false, ['rough'], 'picture', null], ['order', 'all', false, [], 'picture', null], ['order', 'all', false, ['time'], 'picture', null], ['order', 'all', true, ['time'], 'picture', null],
  ['order', 'all', false, ['refs'], 'picture', null], ['order', 'all', false, ['rough'], 'order', null], ['order', 'all', false, ['request', 'time'], 'order', null], ['order', 'all', false, ['bases'], 'order', null], ['order', 'all', true, ['place'], 'order', null],
  ['order', 'all', false, ['persp'], 'order', null], ['order', 'all', false, ['style'], 'order', null], ['mended', 'all', false, ['persp', 'style'], 'order', 'orders'],
  // 이어 고친 그림: 주문서로 돌아가면 앞서 고친 것이 사라지므로 적은 말을 이어 보낸다
  ['mended', 'marks', false, ['rough'], 'picture', null], ['mended', 'all', false, [], 'picture', null], ['mended', 'all', false, ['time'], 'picture', null],
  ['mended', 'all', false, ['request'], 'order', 'orders'], ['mended', 'all', false, ['bases'], 'order', 'orders'], ['mended', 'all', false, ['place'], 'order', 'orders'], ['mended', 'all', false, ['rough', 'time'], 'order', 'request'],
  // 다른 각도 · 불러온 그림 · 4K: 제 재료가 없다
  ['other', 'marks', false, [], 'picture', null], ['other', 'all', false, [], 'picture', null], ['other', 'all', false, ['rough'], 'picture', null],
] as [BaePicKind, 'marks' | 'all', boolean, BaeMatField[], string, string | null][]) test(`어느 길로: ${pic} ${scope} ${ink ? '그려서 ' : ''}${changed.join('+') || '그대로'} → ${by}`, () => { const r = fixRoute(pic, { scope, ink, changed }); assert.deepEqual([r.by, r.carry], [by, carry]); });

test('그린 것이 PD 에만 가는 때를 알린다', () => {
  assert.equal(fixRoute('order', { scope: 'all', ink: true, changed: ['rough'] }).note, '그린 것은 PD만 봐요'); assert.equal(fixRoute('order', { scope: 'all', ink: true, changed: ['time'] }).note, null); assert.equal(fixRoute('order', { scope: 'all', ink: false, changed: ['rough'] }).note, null);
});
test('어떤 그림인가: 그림을 보고 고친 것은 제 주문서가 없다 (메인이 그림 모델에 보낸 글을 pd.prompt 에 남겨도)', () => {
  const pd = { prompt: 'p' }; const k = (o: object) => picKindOf({ summary: {}, ...o } as any);
  assert.deepEqual([k({ kind: 'new', pd }), k({ kind: 'same', pd }), k({ kind: 'edit', pd, summary: { edit: { by: 'order' } } }), k({ kind: 'edit', pd, summary: { edit: { by: 'picture' } } }), k({ kind: 'edit', pd: {} }), k({ kind: 'new' }), k({ kind: 'new', pd: {} }), k({ kind: 'angle', pd }), k({ kind: 'import' }), k({ kind: 'upscale' })],
    ['order', 'order', 'order', 'mended', 'mended', 'order', 'other', 'other', 'other', 'other']);
});

const THEN: BaeMatSnap = { place: 'auto', placeName: '', time: 'day', request: '학교 옥상', refs: ['1'], bases: ['b'] };
test('무엇을 바꿨나: 이름만 바꾼 것과 빈칸은 바꾼 것이 아니다', () => {
  const f = (now: Partial<BaeMatSnap>, moved = false) => baeMatChanges(THEN, { ...THEN, ...now }, moved).map((c) => [c.field, c.text]);
  assert.deepEqual(f({}), []); assert.deepEqual(f({ placeName: '옥상' }), []); assert.deepEqual(f({ request: '  학교  옥상 ' }), []);
  assert.deepEqual(f({ time: 'night', place: 'interior' }, true), [['rough', '러프'], ['time', '시간대: 낮 → 밤'], ['place', '장소: 자동 → 실내']]);
  assert.deepEqual(f({ request: '학교 운동장', refs: ['1', '2'], bases: [] }), [['request', '설명'], ['bases', '기준 배경'], ['refs', '참고 그림']]);
  assert.equal(baeMatChanges(THEN, { ...THEN, time: 'u7' }, false, (id) => (id === 'u7' ? '새벽' : id))[0].text, '시간대: 낮 → 새벽');
});
test('그림은 그대로인데 적은 말이나 자른 자리, 투시, 그림체 기준을 바꾼 것도 바꾼 재료다. 그 칸이 없는 예전 초안은 그림의 번호로만 견준다', () => {
  const full: BaeMatSnap = { ...THEN, refSays: ['창문만'], baseSays: ['소파 쪽'], persp: '', style: 'auto' }; const f = (now: Partial<BaeMatSnap>, was = full) => baeMatChanges(was, { ...full, ...now }, false).map((c) => c.text);
  assert.deepEqual(f({}), []); assert.deepEqual(f({ baseSays: ['창문 쪽'] }), ['기준 배경']); assert.deepEqual(f({ refSays: ['조명만'] }), ['참고 그림']); assert.deepEqual(f({ persp: 'Camera: one-point' }), ['투시']);
  assert.deepEqual(f({ style: '["a"]' }), [], '기준 배경이 있으면 그림체 예시는 보내지 않는다'); assert.deepEqual(f({ style: '["a"]', bases: [], baseSays: [] }, { ...full, bases: [], baseSays: [] }), ['그림체 기준']);
  assert.deepEqual(f({ baseSays: ['창문 쪽'], refSays: ['조명만'], persp: 'Camera: one-point' }, THEN), []);
});
test('바꾼 재료를 부탁하는 말로', () => {
  const s = (now: Partial<BaeMatSnap>, moved = false) => baeMatSentence(baeMatChanges(THEN, { ...THEN, ...now }, moved));
  assert.equal(s({}), ''); assert.equal(s({ time: 'night' }), '시간대를 낮에서 밤으로 바꿔 줘'); assert.equal(s({ time: 'sunset' }), '시간대를 낮에서 노을로 바꿔 줘');
  assert.equal(s({ request: '운동장' }, true), '러프와 설명을 바꿨어요'); assert.equal(s({ time: 'night', bases: [], request: 'x' }, true), '러프 · 설명 · 기준 배경을 바꿨어요. 시간대를 낮에서 밤으로 바꿔 줘');
});

test('범위가 저절로 바뀌는 때와 까닭', () => {
  const s = { first: 'marks' as const, picked: null, changed: [], whole: '' }; const night = baeMatChanges(THEN, { ...THEN, time: 'night' }, false);
  assert.deepEqual(autoScope(s), { scope: 'marks', why: null, warn: null }); assert.deepEqual(autoScope({ ...s, first: 'all' }), { scope: 'all', why: null, warn: null });
  assert.deepEqual(autoScope({ ...s, changed: night }), { scope: 'all', why: '시간대를 밤으로 바꿔서 그림 전체를 다시 그려요', warn: null });
  assert.equal(autoScope({ ...s, changed: baeMatChanges(THEN, { ...THEN, request: 'x' }, true) }).why, '러프와 설명을 바꿔서 그림 전체를 다시 그려요');
  assert.equal(autoScope({ ...s, changed: baeMatChanges(THEN, { ...THEN, place: 'exterior' }, false) }).why, '장소를 실외로 바꿔서 그림 전체를 다시 그려요');
  assert.equal(autoScope({ ...s, whole: '더 밝게' }).why, '전체에 할 말이 있어서 그림 전체를 다시 그려요');
  assert.deepEqual(autoScope({ ...s, changed: baeMatChanges(THEN, { ...THEN, refs: [] }, false) }), { scope: 'marks', why: null, warn: null }, '참고 그림을 더한 것은 범위를 바꾸지 않는다');
  assert.deepEqual(autoScope({ ...s, picked: 'marks', changed: night }), { scope: 'marks', why: null, warn: '바꾼 시간대는 이번에 쓰지 않아요' });
  assert.equal(autoScope({ ...s, picked: 'marks', changed: night, whole: '더 밝게' }).warn, '바꾼 시간대와 전체에 할 말은 이번에 쓰지 않아요'); assert.equal(autoScope({ ...s, picked: 'marks', whole: '더 밝게' }).warn, '전체에 할 말은 이번에 쓰지 않아요');
  assert.deepEqual(autoScope({ ...s, picked: 'all' }), { scope: 'all', why: null, warn: null }, '고른 뒤로는 저절로 바꾸지 않는다');
});
const pin = (say: string, more: Partial<BaeMark> = {}): BaeMark => ({ id: say || 'x', kind: 'pin', x: 0.5, y: 0.5, say, ...more });
test('단추: 지킬 자리는 고칠 곳으로 세지 않는다', () => {
  const m = [pin('지워 줘'), pin('', { keep: true })]; const r = (o: object) => { const v = fixReady({ scope: 'marks', marks: [], whole: '', changed: [], ...o }); return [v.ok, v.label]; };
  assert.deepEqual(r({ marks: m }), [true, '1곳 고쳐 그리기']); assert.equal(r({ marks: m.slice(1) })[0], false); assert.equal(r({ whole: '더 밝게' })[0], false, '표시한 곳만이면 표시가 있어야 한다');
  assert.deepEqual(r({ scope: 'all', changed: ['time'] }), [true, '전체 다시 그리기']); assert.deepEqual(r({ scope: 'all', whole: '더 밝게' }), [true, '전체 다시 그리기']); assert.deepEqual(r({ scope: 'all', marks: m }), [true, '전체 다시 그리기']);
  assert.equal(r({ scope: 'all' })[0], false); assert.equal(r({ scope: 'all', marks: m.slice(1) })[0], false); assert.equal(r({ scope: 'all', changed: ['refs'] })[0], false, '참고 그림만 더하고 아무 말이 없으면 무엇을 따를지 모른다');
  assert.match(fixReady({ scope: 'all', marks: [], whole: '', changed: ['refs'] }).hint!, /참고 그림/); assert.equal(fixReady({ scope: 'marks', marks: m, whole: '', changed: [] }).hint, null);
});
test('이어 보낼 말: 자리는 말로 적고, 지킬 자리는 빼고, 한 번이 한 줄', () => {
  const at = (x: number, y: number, say: string, more = {}) => ({ n: 1, kind: 'pin' as const, x, y, say, ...more }); const e = (marks: BaeEditRecord['marks'], whole = '', heard?: string): BaeEditRecord => ({ v: 1, scope: 'marks', by: 'picture', marks, whole, ...(heard ? { heard } : {}) });
  assert.deepEqual(baeEditCarry([e([at(0.1, 0.1, '지워 줘'), at(0.9, 0.5, '나무를 줄여 줘')], '', '빨간 간판을 지우고 나무를 줄일게요.'), e([at(0.5, 0.5, '', { keep: true })], '조금 더 밝게'), e([at(0.5, 0.5, '', { keep: true })])]),
    ['왼쪽 위: 지워 줘, 오른쪽: 나무를 줄여 줘 (빨간 간판을 지우고 나무를 줄일게요.)', '그림 전체: 조금 더 밝게']);
  assert.deepEqual(baeEditCarry([{ ...e([]), scope: 'all', changed: ['시간대: 낮 → 밤'] }]), ['시간대: 낮 → 밤']);
  const long = baeEditCarry(Array.from({ length: 8 }, (_, i) => e([at(0.5, 0.5, i + 'ㄱ'.repeat(400))]))); assert.deepEqual([long.length, long[0].length, long[0].slice(0, 6)], [6, 301, '가운데: 2'.slice(0, 6)], 'carryList 와 같게: 여섯 줄, 300자 뒤에 …');
});
