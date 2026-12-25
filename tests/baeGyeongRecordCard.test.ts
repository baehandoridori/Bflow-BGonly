/** 기록의 그림 한 장 (설계 5.7): 좁아서 빠진 칸의 내용이 어디로 가는지, 잘려도 보여야 하는 표시. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const out = await build({ entryPoints: ['src/features/bae-gyeong/records/RecordCard.tsx'], bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom'], alias: { '@': './src' } });
const mod: any = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const ROW = { id: 'a', thumb: 's.jpg', large: null, thumbAlt: null, title: '아파트 거실', name: '거실 낮', kindLabel: '고친 그림', when: '11월 5일 19:00', took: '28초', cost: '90원', sub: '', state: 'done', stateLabel: '', stamp: { label: '확인함', tone: 'seen' } };
const card = (o: any = {}, row: any = {}): string => renderToStaticMarkup(createElement(mod.exports.RecordCard, {
  row: { ...ROW, ...row }, box: { id: 'a', x: 0, y: 0, w: 900, ih: 55, h: 69 }, view: 'list', tray: false, base: '거실 저녁', baseThumb: null, refs: '소파', far: false, src: 's.jpg', cols: 'base refs when stamp', peek: false, on: false, role: null, dim: false, tail: false, stop: false, label: '', checked: null, naming: false, ...o,
}));
const text = (h: string) => h.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|'); const subOf = (h: string) => text(h.split('bae-rc-sub')[1].split('</span></span>')[0].replace(/^">/, '')).replace(/\|/g, ''); const pic = (h: string) => h.split('bae-rc-pic')[1].split('bae-rc-cap')[0];

test('목록에서 빠진 칸의 때와 만든 사람은 이름 아래 줄에, 도장은 그림 위에 보인다', () => {
  const full = card(); assert.equal(subOf(full), '고친 그림 · 28초 · 90원'); assert.match(text(full), /거실 저녁\|소파\|11월 5일 19:00\|/); assert.doesNotMatch(pic(full), /확인함/);
  const slim = card({ cols: 'base' }, { maker: '그린이' }); assert.equal(subOf(slim), '그린이 · 고친 그림 · 11월 5일 19:00 · 28초 · 90원'); assert.match(pic(slim), /확인함/); assert.doesNotMatch(text(slim), /소파/); assert.match(text(slim), /거실 저녁/);
  const none = card({ cols: '' }); assert.doesNotMatch(none, /bae-rc-col/);
});
test('기준이 목록 밖에 있는 그림은 카드에도 그렇게 적힌다', () => {
  const box = { id: 'a', x: 0, y: 0, w: 180, ih: 101, h: 147 }; assert.equal(subOf(card({ view: 'frames', box, far: true })), '기준이 목록 밖 · 고친 그림 · 11월 5일 19:00'); assert.equal(subOf(card({ view: 'frames', box })), '고친 그림 · 11월 5일 19:00');
});
test('새 도장 표시는 이름이 길어 잘려도 남는다', () => { const h = card({}, { fresh: true }); assert.match(h, /<span class="bae-rc-name"><span>거실 낮<\/span><span class="bae-fresh"/); });
