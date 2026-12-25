/** 고른 그림의 오른쪽 칸 (설계 5.7): 누구의 그림이고 어디까지 됐는지에 따라 할 수 있는 일. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { recGraph } from '../src/features/bae-gyeong/records/model.ts';

const out = await build({ entryPoints: ['src/features/bae-gyeong/records/RecordSide.tsx'], bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' },
  plugins: [{ name: 'look', setup(b) { b.onResolve({ filter: /looks\/CompareView$/ }, () => ({ path: 'compare', namespace: 'look' })); b.onLoad({ filter: /.*/, namespace: 'look' }, () => ({ contents: 'export const CompareView = () => null;' })); } }] });
const mod: any = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url)); const { RecordSide } = mod.exports;
const rec = (id: string, o: any = {}): any => ({ id, kind: 'new', status: 'done', parentJobId: null, name: id, createdAt: '2026-11-05T10:00:00.000Z', userName: '', images: { result: `https://x/${id}.jpg`, thumb: `https://x/${id}-s.jpg` }, result: { w: 2048, h: 1152 }, summary: {}, ...o });
function side(jobs: any[], id: string | null, o: any = {}): string {
  const g = recGraph(jobs, (j: any) => j.name); const row = (x: string) => { const j = jobs.find((r) => r.id === x); return j && { id: x, thumb: j.images.thumb ?? null, name: j.name, title: j.name, kindLabel: '새 배경', when: '11월 5일 19:00', took: '', cost: '', state: j.status === 'done' ? 'done' : j.status === 'failed' ? 'failed' : 'live' }; };
  return renderToStaticMarkup(createElement(RecordSide, { graph: g, job: jobs.find((j) => j.id === id) ?? null, jobOf: (x: string) => jobs.find((j) => j.id === x), rowOf: row, mine: true, busy: false, local: null, onPick() {}, onClear() {}, onZoom() {}, onAct() {}, ...o }));
}
const buttons = (h: string) => [...h.split('bae-rs-acts')[1].matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/g)].map((m) => m[1]);

test('아무것도 안 골랐으면 무엇을 하는 칸인지 적혀 있다', () => { assert.match(side([rec('a')], null), /그림을 누르면 무엇에서 나왔고/); });
test('무엇에서 나왔는지와 여기서 나온 그림이 보이고, 다음 일을 시작할 수 있다', () => {
  const h = side([rec('a', { name: '거실 낮' }), rec('b', { name: '거실 저녁', parentJobId: 'a', kind: 'same' }), rec('c', { name: '거실 밤', parentJobId: 'b', kind: 'same' })], 'b');
  assert.match(h, /“거실 낮”을 기준으로 그렸어요\./); assert.match(h, /<small>기준<\/small><b>거실 낮<\/b>/); assert.match(h, /여기서 나온 그림 <span class="bae-num">1<\/span>/); assert.deepEqual(buttons(h), ['고치기', '다른 각도로', '같은 장소 새 컷', '기준과 견주기', '이어진 것 모아 보기', '기준 정하기', '자세히 보기']);
});
test('내가 그리는 중이면 작업대로, 남이 그리는 중이면 자세히 보기로', () => {
  const live = [rec('a', { status: 'drawing', images: {} })]; assert.deepEqual(buttons(side(live, 'a')), ['작업대에서 보기']); assert.deepEqual(buttons(side(live, 'a', { mine: false })), ['이어진 것 모아 보기', '자세히 보기'], '남의 그림은 내 작업대에 올릴 수 없다');
});
