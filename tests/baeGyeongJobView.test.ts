/** 한 건 보기의 겉모습: 표시한 곳만 이어 붙이기 전의 그림을 다 된 그림처럼 보이지 않는다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const STUB: Record<string, string> = { BaeJobCommentsDock: 'export const BaeJobCommentsDock = () => null;', ImageViewer: 'export const ImageViewer = () => null;', MarkLayer: 'export const MarkLayer = () => null;' };
const out = await build({ entryPoints: ['src/features/bae-gyeong/records/JobView.tsx'], bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' },
  plugins: [{ name: 'part', setup(b) { b.onResolve({ filter: /\/(BaeJobCommentsDock|ImageViewer|MarkLayer)$/ }, (a) => ({ path: a.path.split('/').at(-1)!, namespace: 'part' })); b.onLoad({ filter: /.*/, namespace: 'part' }, (a) => ({ contents: STUB[a.path] })); } }] });
const mod: any = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const no = () => undefined; const fix = { title: '표시한 곳만 고쳤어요', marks: [{ id: 'e1', kind: 'pin', x: 0.5, y: 0.5, say: '간판을 지워 줘' }], whole: '', changed: [], heard: '' };
const view = (o: object) => renderToStaticMarkup(createElement(mod.exports.JobView, { backLabel: '기록으로', onBack: no, title: '옥상', kindLabel: '고치기', when: '11월 5일', live: null, failed: null, facts: [], mat: { rough: null, refs: [], refMax: 0, bases: [], baseMax: 3, sheet: null, stripSrc: '', styleRow: '', descLabel: '설명', desc: '', facts: [] }, pd: null, fix, half: null,
  result: { src: 'https://x/r.jpg', alt: '만든 배경 그림', aspect: 16 / 9, facts: [], tools: null }, ...o } as never));
const names = (h: string) => [...h.matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g)].map((m) => m[1]).filter(Boolean);
const half = (o: object = {}) => ({ title: '아직 이어 붙이지 않은 그림이에요', text: '새로 그린 그림 전체가 보여요. 표시 밖도 조금 달라요.', heard: '', why: '표시한 곳만 이어 붙이기 전에 멈췄어요.', inset: { busy: false, onGo: no }, swap: null, ...o });

test('이어 붙이기 전이면 그림 바로 아래에 그렇다고 적고, 거기서 이어 붙인다. 저장은 그 뒤다', () => {
  const h = view({ half: half() }); assert.match(h, /아직 이어 붙이지 않은 그림이에요/); assert.match(h, /표시 밖도 조금 달라요/); assert.match(h, /role="status"[^>]*>.*표시한 곳만 이어 붙이기 전에 멈췄어요/); assert.match(h, /이어 붙인 뒤에 저장하거나 이어서 만들 수 있어요/);
  assert.deepEqual(names(h), ['기록으로', '표시한 곳만 이어 붙이기', '크게 보기']); assert.ok(h.indexOf('아직 이어 붙이지') < h.indexOf('>재료<'), '재료보다 먼저');
});
test('원본이 없는 PC 에서는 까닭만, 붙이는 중이면 누를 수 없는 단추', () => {
  assert.deepEqual(names(view({ half: half({ why: '이 PC 에 원본이 없어요. 만든 PC 에서 열면 표시한 곳만 이어 붙여요.', inset: null }) })), ['기록으로', '크게 보기']);
  assert.match(view({ half: half({ title: '표시한 곳만 이어 붙이는 중이에요', why: '', inset: { busy: true, onGo: no } }) }), /<button[^>]*disabled=""[^>]*>.*?이어 붙이는 중<\/button>/);
});
test('다 붙인 그림에는 그 알림이 없고 저장할 수 있다', () => { const h = view({ onSave: no }); assert.doesNotMatch(h, /이어 붙/); assert.ok(names(h).includes('PNG 저장')); });
