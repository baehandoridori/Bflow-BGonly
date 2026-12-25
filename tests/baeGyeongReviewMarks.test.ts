import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { marksForRecord, type BaeMark } from '../src/shared/bae/edit/marks.ts';
import { benchStage, materialsOpen, needsPicture } from '../src/features/bae-gyeong/home/benchStage.ts';
import { isBlankReview, readReview, reviewFixes, reviewPane, reviewRecord, useBaeReviews } from '../src/features/bae-gyeong/state/useBaeReviews.ts';

// 그림에 표시하며 검수하기 (설계 5.8): 적던 검수, 기록에 남는 모양, 고칠 곳으로 옮기기, 내보내는 글, 표시한 그림.
let nonce = 0;
async function load(entry: string) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, external: ['electron'], alias: { '@': './src' } });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}#${nonce++}`);
}
const { baeFeedbackReviewOf } = await load('src/shared/bae/feedbackExport.ts');
const pin = (id: string, say = '', more: Partial<BaeMark> = {}): BaeMark => ({ id, kind: 'pin', x: 0.5, y: 0.5, say, ...more });
const loop = (id: string, say = ''): BaeMark => ({ id, kind: 'loop', x: 0.2, y: 0.1, pts: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], say });

test('표시가 있는 검수를 내보내면 번호마다의 말이 들어간다', () => {
  const r = baeFeedbackReviewOf({ rate: '다시', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '문이 벽보다 커 보여요' }, { n: 2, kind: 'loop', x: 0.2, y: 0.1, pts: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], say: '' }] });
  assert.equal(r.marks, 2); assert.deepEqual(r.notes, ['1. 문이 벽보다 커 보여요', '2. (말 없음)']);
});
test('예전 검수는 앞과 같다', () => {
  assert.deepEqual([baeFeedbackReviewOf({ rate: '좋음', marks: 3 }).marks, baeFeedbackReviewOf({ rate: '좋음', marks: 3 }).notes], [3, []]);
  assert.equal(baeFeedbackReviewOf({}), null); assert.equal(baeFeedbackReviewOf({ strokes: [1, 2] }).marks, 2);
});
test('검수에 찍은 표시를 다시 읽는다. 예전 검수의 숫자는 표시가 아니다', () => {
  assert.deepEqual(readReview({ marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '문을 줄여 줘' }] }, () => 'k').marks, [{ id: 'k', kind: 'pin', x: 0.5, y: 0.5, say: '문을 줄여 줘' }]);
  assert.deepEqual(readReview({ marks: 3 }).marks, []); assert.deepEqual(readReview(null).marks, []);
});

const R = () => useBaeReviews.getState();
const none = { rate: '' as const, good: '', bad: '', marks: [] };
test('적던 검수는 그림마다 남고, 저장하면 비운다', () => {
  R().open('a', none); R().put('a', { rate: '다시', bad: '문이 커요' }); R().open('b', none); R().put('b', { good: '빛이 좋아요' });
  assert.deepEqual([R().drafts.a.bad, R().drafts.a.rate, Object.keys(R().on)], ['문이 커요', '다시', ['a', 'b']]);
  R().close('b'); R().open('b', { ...none, good: '남긴 글' }); assert.equal(R().drafts.b.good, '빛이 좋아요', '적던 것이 남긴 검수보다 먼저다');
  R().drop('a'); assert.deepEqual([Object.keys(R().drafts), Object.keys(R().on)], [['b'], ['b']]);
});
test('껐다 켜도 이어진다: 깨진 것은 버리고, 읽는 사이에 적은 것은 덮지 않는다', () => {
  useBaeReviews.setState({ drafts: {}, on: {} }); R().put('b', { good: '새로 적은 말', marks: [pin('m1', '문이 커요'), pin('m2')] });
  const saved = JSON.parse(JSON.stringify(R().drafts)); useBaeReviews.setState({ drafts: {}, on: {} });
  R().restore({ ...saved, c: 3, d: { rate: '별로' }, e: null }); assert.deepEqual(Object.keys(R().drafts), ['b']);
  assert.deepEqual([R().drafts.b.good, R().drafts.b.marks.map((m) => m.say), Object.keys(R().on)], ['새로 적은 말', ['문이 커요', ''], []]);
  R().put('b', { good: '더 새로 적은 말' }); R().restore(saved); assert.equal(R().drafts.b.good, '더 새로 적은 말');
});
test('스무 장까지, 오래된 것부터 잊는다', () => {
  useBaeReviews.setState({ drafts: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`p${i}`, { ...none, good: '글', at: i + 1 }])), on: {} });
  R().put('new', { good: '새 글' }); assert.equal(Object.keys(R().drafts).length, 20); assert.equal('p0' in R().drafts, false); assert.equal(R().drafts.new.good, '새 글');
});
test('기록에 남는 모양: 번호를 다시 매기고, 비웠으면 지우고, 모르는 예전 칸은 둔다', () => {
  assert.deepEqual(reviewRecord({ rate: '좋음', good: ' 빛 ', bad: '', marks: [pin('a', '커요'), pin('b'), loop('c')] }, null),
    { rate: '좋음', good: '빛', bad: '', marks: marksForRecord([pin('a', '커요'), loop('c')]) });
  assert.equal(reviewRecord({ ...none, good: '  ', marks: [pin('b')] }, { rate: '좋음' }), null);
  assert.deepEqual(reviewRecord({ ...none, rate: '다시' }, { rate: '좋음', marks: 3, want: '더 밝게' }), { rate: '다시', good: '', bad: '', want: '더 밝게', marks: 3 });
});
test('고칠 곳에는 뒤에 붙고, 이미 옮긴 것은 건너뛰고, 넘친 수를 알려 준다', () => {
  let n = 0; const id = () => `n${++n}`; const have = [pin('x', '지워 줘')];
  const first = reviewFixes(have, [pin('a', '커요'), loop('b'), pin('c')], id); assert.deepEqual([first.marks.map((m) => m.say), first.left], [['지워 줘', '커요', ''], 0]);
  assert.deepEqual(first.marks.map((m) => m.id), ['x', 'n1', 'n2']); assert.equal(reviewFixes(first.marks, [pin('a', '커요'), loop('b')], id).marks.length, 3);
  const full = Array.from({ length: 11 }, (_, i) => pin(`f${i}`, `${i}`, { x: i / 20 })); const over = reviewFixes(full, [pin('a', '커요'), loop('b', '작아요')], id); assert.deepEqual([over.marks.length, over.left], [12, 1]);
});
test('검수하는 동안의 상태: 다 그린 그림과 기록에서만, 재료 칸은 그대로', () => {
  const job = (phase: string) => ({ phase, edit: null, revising: false });
  assert.equal(benchStage({ job: job('done'), fixing: false, record: false, reviewing: true }), 'reviewing'); assert.equal(benchStage({ job: job('done'), fixing: true, record: false, reviewing: true }), 'reviewing');
  assert.equal(benchStage({ job: null, fixing: false, record: true, reviewing: true }), 'reviewing'); assert.equal(benchStage({ job: job('drawing'), fixing: false, record: false, reviewing: true }), 'drawing');
  assert.equal(benchStage({ job: job('done'), fixing: false, record: false }), 'done');
  assert.deepEqual([materialsOpen(true, 'reviewing', 'auto', false), materialsOpen(false, 'reviewing', 'auto', true)], [true, false]);
});

test('한 줄로 쌓은 화면: 그림에 찍어야 하는 칸을 단추로 열면 그림이 보이게 올린다', () => {
  for (const s of ['drawing', 'mending', 'reviewing'] as const) assert.equal(needsPicture(s, 'auto'), true, s);
  assert.equal(needsPicture('fixing', 'button'), true);
  assert.equal(needsPicture('fixing', 'picture'), false);   // 그림을 눌러 들어왔으면 누르는 사이에 화면이 움직이지 않는다
  for (const s of ['empty', 'ordering', 'ordered', 'revising', 'done', 'failed', 'record'] as const) assert.equal(needsPicture(s, 'button'), false, s);
});
test('남긴 검수를 다 지운 채 앱을 껐다 켜도 지운 것이 적던 것으로 남는다. 열어만 본 것은 남지 않는다', () => {
  const was = { rate: '좋음', good: '빛', bad: '', marks: [{ n: 1, x: 0.5, y: 0.5, say: '여기', kind: 'pin' }] };
  useBaeReviews.setState({ drafts: {}, on: {} }); R().open('a', readReview(was)); R().put('a', { rate: '', good: '', marks: [] }); R().open('b', readReview(was));
  const file = JSON.parse(JSON.stringify(R().drafts)); useBaeReviews.setState({ drafts: {}, on: {} }); R().restore(file); assert.deepEqual(Object.keys(R().drafts), ['a']);
  const { draft } = reviewPane(was, R().drafts.a, false); assert.ok(draft && isBlankReview(draft), '지우던 것이 이어서 할 일로 보인다');
  R().open('a', readReview(was)); assert.equal(R().drafts.a.good, '', '다시 열어도 남긴 검수가 되살아나지 않는다');
});
test('열어만 보고 닫으면 적던 것이 아니다: 그사이 다른 PC 에서 고친 검수가 적던 것에 밀리지 않는다', () => {
  useBaeReviews.setState({ drafts: {}, on: {} }); R().open('a', { ...none, rate: '좋음' }); R().close('a');
  assert.deepEqual([R().drafts, R().on], [{}, {}]); assert.equal(reviewPane({ rate: '다시', good: '', bad: '문이 커요' }, R().drafts.a, false).draft, null);
});
test('되돌려 놓은 검수도 껐다 켜면 남는다: 그만두기를 되돌렸을 때, 저장이 안 됐을 때', () => {
  useBaeReviews.setState({ drafts: {}, on: {} }); R().open('a', none); R().put('a', { good: '빛' }); const was = R().drafts.a; R().drop('a'); R().open('a', was);
  const file = JSON.parse(JSON.stringify(R().drafts)); useBaeReviews.setState({ drafts: {}, on: {} }); R().restore(file); assert.equal(R().drafts.a?.good, '빛');
});
