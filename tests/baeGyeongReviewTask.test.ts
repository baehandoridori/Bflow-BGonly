/** 그 자리에서 검수하기 (설계 5.8)의 겉모습: 지금 할 일 칸이 검수로 바뀌고, 적는 말이 고칠 때와 다르다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const read = async (contents: string) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' },
    plugins: [{ name: 'after', setup(b) { b.onResolve({ filter: /\/AfterPick$/ }, () => ({ path: 'after', namespace: 'after' })); b.onLoad({ filter: /.*/, namespace: 'after' }, () => ({ contents: 'export const AfterPick = () => null; export const AfterDone = () => null;' })); } }] });
  const mod: any = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url)); return mod.exports;
};
const M = await read(`export { ReviewTask, ReviewDoor, ReviewNote } from './src/features/bae-gyeong/home/ReviewTask'; export { TaskPane } from './src/features/bae-gyeong/home/TaskPane'; export { LookBar } from './src/features/bae-gyeong/home/LookBar';`);
const draw = (c: any, p: object) => renderToStaticMarkup(createElement(c, p as never)); const no = () => undefined;
const pin = (id: string, say: string) => ({ id, kind: 'pin', x: 0.5, y: 0.5, say });
const draft = { rate: '다시', good: '', bad: '문이 커요', marks: [pin('m', '여기가 커 보여요')] };
const a = { onOpen: no, onEdit: no, onSave: no, onStop: no, onFix: no };
const names = (h: string) => [...h.matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g)].map((m) => m[1]).filter(Boolean);

test('검수하는 칸: 고른 것 · 적은 말 · 표시 목록과 할 수 있는 일 셋', () => {
  const h = draw(M.ReviewTask, { v: { saved: null, draft }, a, openId: null, onOpen: no, onHot: no });
  assert.deepEqual(names(h), ['좋음', '보통', '다시', '1', '저장', '그만두기', '이 표시로 고치기']); assert.match(h, /aria-pressed="true"[^>]*>다시</); assert.match(h, /문이 커요<\/textarea>/); assert.match(h, /value="여기가 커 보여요"/);
  assert.match(h, /관리자의 확인 도장과는 따로예요/); assert.doesNotMatch(h, /무엇을 바꿀까요/);
});
test('아무것도 안 적었으면 저장이 흐리고, 바로 고칠 수 없는 그림이나 표시가 없으면 고치기로 넘기지 않는다', () => {
  const blank = { rate: '', good: '', bad: '', marks: [] }; const h = draw(M.ReviewTask, { v: { saved: null, draft: blank }, a, openId: null, onOpen: no, onHot: no });
  assert.match(h, /aria-disabled="true"[^>]*title="고르거나 적은 것이 아직 없어요"[^>]*>저장</); assert.deepEqual(names(h).slice(-2), ['저장', '그만두기']); assert.match(h, /그림을 누르면 번호가 붙고/);
  assert.match(draw(M.ReviewTask, { v: { saved: draft, draft: blank }, a, openId: null, onOpen: no, onHot: no }), /aria-disabled="false"[^>]*>저장</, '남긴 것을 비우는 것도 저장이다');
  assert.ok(!names(draw(M.ReviewTask, { v: { saved: null, draft }, a: { ...a, onFix: undefined }, openId: null, onOpen: no, onHot: no })).includes('이 표시로 고치기'));
  const wiped = { ...draft, marks: [pin('m', ' ')] }; assert.ok(!names(draw(M.ReviewTask, { v: { saved: null, draft: wiped }, a, openId: null, onOpen: no, onHot: no })).includes('이 표시로 고치기'), '말을 지운 번호만 있으면 옮길 것이 없다');
});
test('검수로 들어가는 자리: 처음 · 적던 것 · 남긴 것', () => {
  const door = (v: object) => { const h = draw(M.ReviewDoor, { v, onOpen: no }); return [names(h)[0], h.match(/bae-hint">([^<]*)/)![1]]; };
  assert.deepEqual(door({ saved: null, draft: null }), ['검수 남기기', '원할 때만 남겨요. 남기지 않아도 저장하고 이어서 만들 수 있어요.']);
  assert.equal(door({ saved: null, draft })[0], '이어서 검수하기'); assert.deepEqual(door({ saved: { ...draft, marks: [pin('a', ''), pin('b', '')] }, draft: null }), ['검수 고치기', '남긴 검수: 다시 · 표시 2곳. 언제든 고칠 수 있어요.']);
  assert.match(door({ saved: { rate: '', good: '빛', bad: '', marks: [] }, draft: null })[1], /남긴 검수: 좋았던 점\. 언제든/);
});
test('검수하는 동안에는 지금 할 일이 검수뿐이다. 닫으면 다른 할 일이 돌아온다', () => {
  const b = (stage: string, review: object) => ({ id: 'a', stage, by: 'auto', pic: { canMark: true, clock: '' }, review, fixed: null, gate: null, failed: null, edit: null, auto: null, orderPane: null, read: { summary: '골목을 그려요.', notes: [] }, mend: null, rewind: false });
  const pane = (stage: string, review: object) => names(draw(M.TaskPane, { b: b(stage, review), a: { review: a, onFix: no, onSave: no, onBook: no }, book: { marks: [], whole: '' }, fixed: null, openId: null, onOpen: no, onHot: no }));
  assert.deepEqual(pane('reviewing', { saved: null, draft }), ['좋음', '보통', '다시', '1', '저장', '그만두기', '이 표시로 고치기']);
  assert.deepEqual(pane('done', { saved: null, draft: null }), ['여기서 바로 고치기', 'PNG 저장', '검수 남기기']);
});
test('한 건 보기: 남긴 말과 표시, 그림 위 표시를 끄는 스위치', () => {
  const h = draw(M.ReviewNote, { v: { saved: { ...draft, good: '빛이 좋아요' }, draft: null }, onEdit: no, shown: true, onShow: no, onHot: no });
  assert.match(h, /다시 · 표시 1곳/); assert.match(h, /<b>좋았던 점<\/b>빛이 좋아요/); assert.match(h, /여기가 커 보여요/); assert.match(h, /role="switch" aria-checked="true"/); assert.ok(names(h).includes('검수 고치기')); assert.doesNotMatch(h, /<input/);
  const none = draw(M.ReviewNote, { v: { saved: null, draft: null }, onEdit: no, shown: true, onShow: no, onHot: no }); assert.deepEqual(names(none), ['검수 남기기']); assert.doesNotMatch(none, /switch/);
});
test('보는 법의 첫 칸 이름이 하는 일을 따라간다', () => {
  const first = (o: object) => names(draw(M.LookBar, { look: 'fix', onLook: no, v: { before: null, under: null, share: null }, canMark: true, review: false, ...o }))[0];
  assert.deepEqual([first({}), first({ review: true }), first({ canMark: false })], ['고치기', '검수', '그림']);
});
test('겹쳐 볼 러프가 없는 까닭: 처음부터 없는 것과 처음 그림이 목록 밖인 것을 갈라 말한다', () => {
  const why = (far?: true) => draw(M.LookBar, { look: 'fix', onLook: no, v: { before: null, under: null, share: null, far }, canMark: true, review: false }).match(/title="([^"]*)"[^>]*>러프 겹치기</)![1];
  assert.deepEqual([why(), why(true)], ['겹쳐 볼 러프가 없는 그림이에요', '러프가 있는 처음 그림이 목록 밖에 있어요']);
});
