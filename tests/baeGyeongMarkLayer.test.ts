import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BaeMark } from '../src/shared/bae/edit/marks.ts';
import { MARK_POP, QUICK_SAYS, addMark, dropBlank, markKey, markPopAt, sayQuick } from '../src/features/bae-gyeong/make/markPlace.ts';
import { trimBooks, useBaeMarks } from '../src/features/bae-gyeong/state/useBaeMarks.ts';

// 그림 위에 번호를 찍고 그 자리에 적기 (설계 5.2 · 5.3)
const pin = (say: string, o: Partial<BaeMark> = {}): BaeMark => ({ id: `m-${say || 'blank'}`, kind: 'pin', x: 0.5, y: 0.5, say, ...o });
const S = () => useBaeMarks.getState();
beforeEach(() => useBaeMarks.setState({ books: {} }));

test('적는 칸은 오른쪽, 넘치면 왼쪽, 좁은 그림이면 아래', () => {
  assert.deepEqual(markPopAt([300, 200], { w: 1000, h: 560 }, 180), { x: 322, y: 110 });
  const left = markPopAt([900, 200], { w: 1000, h: 560 }, 180);
  assert.ok(left !== 'dock'); assert.equal(left.x, 900 - 22 - 292);
  assert.equal(markPopAt([100, 100], { w: 559, h: 315 }, 180), 'dock');
  const low = markPopAt([300, 555], { w: 1000, h: 560 }, 180); assert.ok(low !== 'dock' && low.y >= 0 && low.y + 180 <= 560);
  // 양쪽 다 넘치는 너비여도 그림 안에 남는다
  const mid = markPopAt([290, 10], { w: 580, h: 330 }, 200); assert.ok(mid !== 'dock' && mid.x >= 0 && mid.x + MARK_POP.W <= 580 && mid.y >= 0);
});
test('조합하는 중의 Enter 는 닫지 않는다', () => {
  assert.equal(markKey({ key: 'Enter', isComposing: true }), null); assert.equal(markKey({ key: 'Enter', isComposing: false, keyCode: 229 }), null);
  assert.equal(markKey({ key: 'Enter', isComposing: false }), 'close'); assert.equal(markKey({ key: 'Escape', isComposing: false }), 'close');
  assert.equal(markKey({ key: 'a', isComposing: false }), null);
});
test('빠른 말: 마지막 것만 지킬 자리로 하고, 다른 말을 고르면 풀린다', () => {
  assert.deepEqual([...QUICK_SAYS], ['지워 줘', '줄여 줘', '늘려 줘', '색을 바꿔 줘', '이대로 지켜 줘']);
  const kept = sayQuick(pin(''), '이대로 지켜 줘'); assert.deepEqual([kept.say, kept.keep], ['이대로 지켜 줘', true]);
  const erase = sayQuick(kept, '지워 줘'); assert.equal(erase.say, '지워 줘'); assert.ok(!erase.keep);
});
test('열두 곳이 차면 더 찍지 않는다', () => {
  const full = Array.from({ length: 12 }, (_, i) => pin(String(i)));
  assert.equal(addMark(full, pin('열셋')), null);
  assert.equal(addMark(full.slice(1), pin('열둘'))?.length, 12);
});
test('빈 번호는 칸을 닫을 때 사라지고, 빈 동그라미와 지킬 자리는 남는다', () => {
  const loop = pin('', { id: 'l', kind: 'loop', pts: [[0.1, 0.1], [0.2, 0.2], [0.1, 0.2]] }); const keep = pin('', { id: 'k', keep: true }); const blank = pin(' ', { id: 'b' });
  const list = [loop, keep, blank, pin('a')];
  assert.deepEqual(dropBlank(list, 'b').map((m) => m.id), ['l', 'k', 'm-a']);
  for (const id of ['l', 'k', 'm-a', '없는 것']) assert.equal(dropBlank(list, id), list, `${id} 는 그대로`);
});
test('찍은 것은 최근 스무 장까지, 초안에 담겼다 그대로 돌아온다', () => {
  const b = Object.fromEntries(Array.from({ length: 23 }, (_, i) => ['j' + i, { marks: [pin('a')], whole: '', at: i }]));
  assert.deepEqual(Object.keys(trimBooks(b)).sort(), Array.from({ length: 20 }, (_, i) => 'j' + (i + 3)).sort());
  S().restore(JSON.parse(JSON.stringify(b))); assert.equal(S().books.j22.marks[0].say, 'a'); assert.equal(Object.keys(S().books).length, 20);
  useBaeMarks.setState({ books: {} }); S().restore({ j1: 3 }); assert.deepEqual(S().books, {});
});
test('초안을 늦게 읽어도 그 사이에 찍은 것은 그대로다 (막 찍은 빈 번호도)', () => {
  S().put('now', { marks: [pin('')] });
  S().restore({ now: { marks: [pin('옛것')], whole: '', at: 9e15 }, old: { marks: [pin('지난번')], whole: '', at: 5 } });
  assert.deepEqual(S().books.now.marks.map((m) => m.say), ['']); assert.equal(S().books.old.marks[0].say, '지난번');
});
test('그림마다 따로 적고, 빈 책은 남기지 않는다', () => {
  S().put('a', { marks: [pin('하나')] }); S().put('b', { whole: '더 밝게' }); S().put('a', { whole: '전체' });
  assert.deepEqual([S().books.a.marks.length, S().books.a.whole, S().books.b.marks.length], [1, '전체', 0]);
  assert.ok(S().books.a.at >= S().books.b.at);
  S().put('b', { whole: '' }); assert.ok(!('b' in S().books), '적은 것이 없으면 자리를 차지하지 않는다');
  S().spend('a', S().books.a); assert.deepEqual(S().books, {});
});
test('초안에서 어긋난 표시는 버리고, 아무 말 없는 번호도 되살리지 않는다', () => {
  S().restore({ j: { marks: [pin('좋아요'), { id: 'x', kind: 'pin', x: 4, y: 0, say: '밖' }, pin(''), { kind: 'pin' }], whole: 7, at: 'x' }, k: { marks: 'no', whole: '밤처럼', at: 5 } });
  assert.deepEqual(S().books.j.marks.map((m) => m.say), ['좋아요']); assert.equal(S().books.j.whole, '');
  assert.deepEqual([S().books.k.marks.length, S().books.k.whole], [0, '밤처럼']);
});
test('적는 동안에는 번호에 말풍선 글이 없다 (앱의 말풍선이 처음 글을 들고 있다가 되돌려 놓아, 적은 뒤에도 안 적었다고 하지 않게)', async () => {
  const r = await build({ entryPoints: ['src/features/bae-gyeong/make/MarkLayer.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, outdir: 'x', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' }, loader: { '.css': 'empty' }, logLevel: 'silent' });
  const module = { exports: {} as Record<string, any> }; new Function('require', 'module', 'exports', r.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const titles = (openId: string | null) => [...renderToStaticMarkup(createElement(module.exports.MarkLayer, { aspect: 1.78, marks: [pin(''), pin('지워 줘')], openId, onChange() {}, onOpen() {}, drag: 'loop', hotId: null, dock: null })).matchAll(/<button[^>]*?(?:title="([^"]*)")?[^>]*aria-expanded/g)].map((m) => /title="([^"]*)"/.exec(m[0])?.[1] ?? null);
  assert.deepEqual(titles(null), ['아직 안 적었어요', '지워 줘']); assert.deepEqual(titles('m-blank'), [null, '지워 줘']);
});
