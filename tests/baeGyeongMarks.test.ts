import test from 'node:test';
import assert from 'node:assert/strict';
import { BAE_MARK, editRecord, fixCount, markFromDrag, markPath, marksForRecord, marksText, marksToBook, readMarks, sentMarks, thinPoints, type BaeMark } from '../src/shared/bae/edit/marks.ts';

const pin = (say: string, more: Partial<BaeMark> = {}): BaeMark => ({ id: 'i', kind: 'pin', x: 0.5, y: 0.5, say, ...more });

test('너비의 3% 보다 짧게 끌면 번호, 길면 동그라미', () => {
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.52, 0.5]], 16 / 9).kind, 'pin');
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.54, 0.5], [0.52, 0.53]], 16 / 9).kind, 'loop');
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.5, 0.55]], 16 / 9).kind, 'pin');    // 세로 0.05 는 너비의 0.028
  assert.equal(markFromDrag('a', [[0.5, 0.5], [0.5, 0.52]], 9 / 16).kind, 'loop');   // 9:16 에서는 0.036
});

test('번호는 누른 자리, 동그라미의 이름표는 맨 위 점이고 그림 밖으로 나가지 않는다', () => {
  const p = markFromDrag('a', [[0.31, 0.62], [0.315, 0.62]], 16 / 9);
  assert.deepEqual([p.id, p.x, p.y, p.say, 'pts' in p], ['a', 0.31, 0.62, '', false]);
  const l = markFromDrag('b', [[0.5, 0.4], [0.7, -0.1], [0.6, 0.9]], 16 / 9);
  assert.deepEqual([l.x, l.y], [0.7, 0.03]);
  assert.ok(l.pts!.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1));
});

test('기록: 번호를 다시 매기고, 점은 마흔 개, 소수 셋째 자리', () => {
  const pts = Array.from({ length: 200 }, (_, i) => [0.5 + 0.1 * Math.cos(i / 31.83), 0.5 + 0.1 * Math.sin(i / 31.83)] as [number, number]);
  const [a, b] = marksForRecord([{ ...pin('지워 줘'), kind: 'loop', pts }, pin('', { keep: true })]);
  assert.deepEqual([a.n, b.n, b.keep, 'keep' in a, 'id' in a, a.pts!.length], [1, 2, true, false, false, 40]);
  assert.ok(a.pts!.flat().every((v) => v === Math.round(v * 1000) / 1000));
  assert.deepEqual(readMarks(JSON.parse(JSON.stringify([a, b]))), [a, b]);
});

test('점은 몰린 곳 없이 길이로 고르게 줄인다', () => {
  // 앞쪽에 백 개가 몰려 있고 뒤쪽은 듬성듬성한 한 줄
  const crowd = [...Array.from({ length: 100 }, (_, i) => [i / 10_000, 0] as [number, number]), [0.5, 0], [1, 0]] as [number, number][];
  const out = thinPoints(crowd, 11);
  assert.equal(out.length, 11);
  assert.deepEqual(out.map(([x]) => Math.round(x * 100) / 100), [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
  assert.deepEqual(thinPoints([[0, 0], [1, 1]], 40), [[0, 0], [1, 1]]);
});

test('어긋난 표시는 버리고, 예전 검수의 숫자는 빈 목록이다', () => {
  assert.deepEqual(readMarks(3), []); assert.deepEqual(readMarks(null), []);
  assert.deepEqual(readMarks([{ n: 1, kind: 'star', x: 0, y: 0, say: '' }, { n: 2, kind: 'pin', x: 7, y: 0, say: '' }]), []);
  assert.deepEqual(readMarks([{ n: 1, kind: 'loop', x: 0.1, y: 0.1, say: '' }]), []);                 // 점이 없는 동그라미
  assert.equal(readMarks(Array.from({ length: 30 }, (_, i) => ({ n: i + 1, kind: 'pin', x: 0.1, y: 0.1, say: '' }))).length, BAE_MARK.MAX);
  assert.equal(readMarks([{ n: 1, kind: 'pin', x: 0.1, y: 0.1, say: '가'.repeat(400) }])[0].say.length, BAE_MARK.SAY);
});

test('기록의 표시를 다시 고칠 곳으로 옮기면 저마다 새 이름을 받는다', () => {
  let n = 0;
  const back = marksToBook(marksForRecord([pin('지워 줘'), pin('', { keep: true })]), () => 'n' + ++n);
  assert.deepEqual(back.map((m) => [m.id, m.kind, m.say, m.keep ?? false, 'n' in m]), [['n1', 'pin', '지워 줘', false, false], ['n2', 'pin', '', true, false]]);
});

test('PD 에게 보내는 말', () => {
  const list = [pin('간판을 지워 줘'), pin('', { keep: true }), pin('')];
  assert.equal(sentMarks(list).length, 2);
  assert.equal(marksText(list, '조금 더 밝게', ['시간대: 낮 → 밤']), '1번 자리: 간판을 지워 줘\n2번 자리: 이대로 지켜 줘\n그림 전체: 조금 더 밝게\n시간대: 낮 → 밤');
  assert.equal(marksText([pin('  ')], '  '), '');
  assert.equal(marksText([pin('창틀 색은 그대로', { keep: true })], ''), '1번 자리: 이대로 지켜 줘 (창틀 색은 그대로)');
});

test('찍어 둔 곳 고치기는 전체를 주문서부터 다시 그린 것으로 적히고, 말 없는 번호는 빠진다', () => {
  const r = editRecord({ scope: 'all', by: 'order', marks: [pin('간판을 지워 줘'), pin(''), pin('', { keep: true })], whole: ' 조금 더 밝게 ' });
  assert.deepEqual([r.v, r.scope, r.by, r.marks.length, r.marks[0].n, r.marks[1].n, r.marks[1].keep, r.whole], [1, 'all', 'order', 2, 1, 2, true, '조금 더 밝게']);
  assert.deepEqual(['clean' in r, 'changed' in r], [false, false]);
  const m = editRecord({ scope: 'marks', by: 'picture', marks: [pin('지워 줘')], whole: '가'.repeat(400), changed: ['시간대: 낮 → 밤'], clean: true });
  assert.deepEqual([m.clean, m.changed, m.whole.length], [true, ['시간대: 낮 → 밤'], BAE_MARK.WHOLE]);
});

test('고칠 곳의 수에는 아무것도 안 적은 번호와 지킬 자리가 들지 않는다', () => {
  assert.equal(fixCount([pin('지워 줘'), pin(''), pin('', { keep: true }), pin('창틀은 그대로', { keep: true }), pin('줄여 줘')]), 2);
  assert.equal(fixCount([]), 0);
});

test('선으로 그리기: 번호는 동그란 테두리, 동그라미는 점 가운데를 잇는 부드러운 선', () => {
  assert.equal(markPath(pin('', { x: 0.5, y: 0.5 }), 1000, 500), 'M445.0 250.0a55.0 55.0 0 1 0 110.0 0a55.0 55.0 0 1 0 -110.0 0Z');
  const d = markPath(pin('', { kind: 'loop', pts: [[0, 0], [1, 0], [1, 1]] }), 100, 100);
  assert.match(d, /^M50\.0 50\.0Q0\.0 0\.0 50\.0 0\.0Q100\.0 0\.0 100\.0 50\.0Q100\.0 100\.0 50\.0 50\.0Z$/);
});
