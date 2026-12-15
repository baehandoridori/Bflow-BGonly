// 사무실 v1.163.0 고치기: 쪽지 묶음을 끄는 사이 책상이 차도 그림자가 남지 않는다(F2) · 큰 쪽지의 글은 줄 단위로 잘린다(F5) · 키보드로 쪽지를
// 읽고 닫으면 포커스가 제자리로 온다(F6) · 내 자리 화면의 작은 그림은 작아지고 위 줄의 접기가 그것도 치운다(F7). 화면은 앱처럼 묶어 브라우저 없이 그린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { officeDoodleBlank } from '../src/features/office/domain/officeDoodle.ts';
import { fillOfficeRect } from '../src/features/office/domain/officePixels.ts';

const require = createRequire(import.meta.url);
async function load(file: string, react: object): Promise<Record<string, any>> {
  const result = await build({
    entryPoints: [`src/features/office/ui/${file}.tsx`], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty' }, logLevel: 'silent',
  });
  const module = { exports: {} as Record<string, any> };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports;
}
const layer = load('OfficeStickyLayer', React);
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const paper = (text: string, color = 'yellow') => ({ id: `00000000-0000-4000-8000-${String(text.length).padStart(12, '0')}`, owner: 'u1', by: 'u2', text, color, at: '2026-12-15T01:00:00Z' });

test('F2: 묶음에서 끄는 사이 손을 떼면(또는 놓치면) 창이 받아 그림자를 치운다 — 묶음의 단추가 사라져도 · 다른 손가락의 것은 넘긴다', async () => {
  const { officeStickyWatchRelease } = await layer;
  const target = new EventTarget(), up = (type: string, pointerId: number) => target.dispatchEvent(Object.assign(new Event(type), { pointerId }));
  let done = 0, pointer: number | null = 3;
  const stop = officeStickyWatchRelease(target, () => pointer, () => { done += 1; });
  up('pointerup', 9);
  assert.equal(done, 0, '다른 손가락');
  up('pointerup', 3);
  up('pointercancel', 3);
  assert.equal(done, 2);
  pointer = null;   // 단추의 손 떼기가 먼저 끝냈다(그래도 치운다 — 이미 치웠으면 같은 일)
  up('pointerup', 5);
  assert.equal(done, 3);
  stop();
  up('pointerup', 3);
  assert.equal(done, 3, '그만 들으면 아무 일도 없다');
  // 끄는 동안(그림자가 있는 동안)만 창이 듣는다 — 묶음의 단추가 사라져도(책상이 참) 손을 떼면 그림자가 사라진다
  assert.match(read('src/features/office/ui/OfficeStickyLayer.tsx'), /useEffect\(\(\) => \(dragging \? officeStickyWatchRelease\(window, /);
});

test('F5: 쪽지 한 장의 글은 그 크기에 들어가는 줄 수로 자르고 마지막 줄 끝이 말줄임이다(글자 가운데서 잘리지 않는다)', async () => {
  const { StickyFace, stickyLines } = await layer;
  // 글 칸의 높이(한 변의 82% — 위아래 여백 9%)를 줄의 높이(글자 크기 × 1.3)로 나눈 것
  for (const side of [24, 40, 72, 100, 144, 200, 320]) {
    const font = Math.max(8, Math.min(15, Math.round(side * 0.11))), lines = stickyLines(side);
    assert.ok(lines >= 1 && lines * font * 1.3 <= side * 0.82 + 1e-6 && (lines + 1) * font * 1.3 > side * 0.82, `${side}: ${lines}줄`);
  }
  const text = '가'.repeat(80);
  const html = renderToStaticMarkup(React.createElement(StickyFace, { paper: paper(text), side: 200, label: '쪽지' }));
  assert.match(html, new RegExp(`<span class="office-sticky-text" style="-webkit-line-clamp:${stickyLines(200)}">${text}</span>`));
  const css = read('src/features/office/ui/office-sticky.css'), rule = css.match(/\.office-sticky-text \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /display:-webkit-box; -webkit-box-orient:vertical; overflow:hidden;/);
  assert.doesNotMatch(rule, /max-height/, '줄이 아니라 높이로 자르면 마지막 줄이 글자 가운데서 잘린다');
  assert.match(css, /\.office-sticky-paper \{[^}]*padding:9% 10%;[^}]*line-height:1\.3;/, '줄 수의 셈과 같은 값');
});

test('F6: 쪽지를 크게 읽으면 포커스가 읽는 자리의 첫 단추로 · 닫으면 누른 쪽지로 돌아간다 — 그사이 다른 것을 눌렀거나 쪽지가 사라졌으면 건드리지 않는다', async () => {
  const { officeStickyReaderFocus } = await layer;
  type El = { isConnected: boolean; focus(): void };
  const world = () => {
    const doc: { activeElement: unknown; body: unknown } = { activeElement: null, body: { isConnected: true } };
    const el = (): El => { const one: El = { isConnected: true, focus: () => { doc.activeElement = one; } }; return one; };
    const sticky = el(), first = el(), other = el();
    const here = { querySelector: () => first, contains: (node: unknown) => node === first } as unknown as HTMLElement;
    sticky.focus();
    return { doc: doc as unknown as Document, sticky, first, other, here, now: () => doc.activeElement };
  };
  let w = world();
  let close = officeStickyReaderFocus(w.here, w.doc);
  assert.equal(w.now(), w.first, '열면 첫 단추(떼기 또는 닫기)');
  close();
  assert.equal(w.now(), w.sticky, 'Esc · 닫기 뒤에는 누른 쪽지');
  w = world();
  close = officeStickyReaderFocus(w.here, w.doc);
  w.other.focus();
  close();
  assert.equal(w.now(), w.other, '그사이 다른 것을 눌렀으면 그대로');
  w = world();
  close = officeStickyReaderFocus(w.here, w.doc);
  w.sticky.isConnected = false;   // 뗐다
  close();
  assert.equal(w.now(), w.first);
  assert.match(read('src/features/office/ui/OfficeStickyLayer.tsx'), /useLayoutEffect\(\(\) => officeStickyReaderFocus\(root\.current, document\), \[\]\);/);
});

test('F7: 내 자리 화면의 작은 그림은 192 × 108 · 위 줄의 접기가 작은 그림과 쪽지를 함께 치우고 다시 누르면 둘 다 돌아온다 · 옛 앱의 낙서는 어두운 종이', async () => {
  // 상태를 정해 놓고 그린다: 훅의 useState 차례(크게 보기 · 접기 · 읽기 · 지우기 확인 · 보내는 중 · 까닭 · 배율)대로 값을 주고, 바꾸기는 적어 둔다.
  let given: Record<number, unknown> = {}, calls: [number, unknown][] = [], turn = 0;
  const scripted = {
    ...React,
    useState: (init: unknown) => { const at = turn++; return [at in given ? given[at] : typeof init === 'function' ? (init as () => unknown)() : init, (next: unknown) => { calls.push([at, next]); }]; },
    useEffect: () => undefined, useLayoutEffect: () => undefined, useRef: (current: unknown) => ({ current }),
  };
  const { useOfficeDeskMine } = await load('OfficeDeskMine', scripted);
  const pixels = officeDoodleBlank();
  fillOfficeRect(pixels, '#ffffff', 10, 10, 40, 4);
  const draw = (state: { cover: boolean; folded: boolean }, input: { dark?: boolean; papers?: number; doodle?: boolean }) => {
    given = { 0: state.cover, 1: state.folded }; calls = []; turn = 0;
    const doodle = input.doodle === false ? null : { version: 2, by: 'u2', at: '2026-12-15T01:00:00Z', pixels, ...(input.dark ? { dark: true } : {}) };
    const mine = useOfficeDeskMine({
      me: 'u1', nameOf: () => '장삐쭈', host: false, canSave: true, doodle, papers: Array.from({ length: input.papers ?? 2 }, (_, n) => paper('쪽'.repeat(n + 1))),
      onErase: async () => '', onUnstick: async () => '',
    });
    return { mine, layer: renderToStaticMarkup(React.createElement(React.Fragment, null, mine.layer)), tools: renderToStaticMarkup(React.createElement(React.Fragment, null, mine.tools)) };
  };
  let at = draw({ cover: false, folded: false }, {});
  assert.match(at.layer, /class="office-mine-thumb"/);
  assert.match(at.layer, /class="office-doodle-face" style="--office-spot-paper:#ffffff;width:192px;height:108px"/, '0.75배');
  assert.equal((at.layer.match(/class="office-sticky /g) ?? []).length + (at.layer.match(/class="office-sticky"/g) ?? []).length, 2);
  assert.match(at.tools, /aria-pressed="false"[^>]*>낙서 · 쪽지 접기</);
  // 누르면: 크게 보던 낙서도 접고(지우기 확인도 거두고) 접는다
  draw({ cover: true, folded: false }, {}).mine.tools.props.onClick();
  assert.deepEqual(calls, [[0, false], [3, false], [1, true], [2, null]]);
  at = draw({ cover: false, folded: true }, {});
  assert.doesNotMatch(at.layer, /office-mine-thumb|office-sticky/, '작은 그림도 쪽지도 없다 — 대시보드가 가려지지 않는다');
  assert.match(at.tools, /aria-pressed="true"[^>]*>낙서 · 쪽지 보기</);
  at.mine.tools.props.onClick();
  assert.deepEqual(calls.slice(-2), [[1, false], [2, null]], '다시 누르면 둘 다 돌아온다(크게 보기는 그대로)');
  // 있는 것만 이름에
  assert.match(draw({ cover: false, folded: false }, { papers: 0 }).tools, />낙서 접기</);
  assert.match(draw({ cover: false, folded: true }, { papers: 0 }).tools, />낙서 보기</);
  assert.match(draw({ cover: true, folded: false }, { doodle: false }).tools, />쪽지 접기</);
  assert.match(draw({ cover: true, folded: true }, { doodle: false, papers: 3 }).tools, />쪽지 3장 보기</);
  assert.deepEqual([draw({ cover: true, folded: false }, { doodle: false, papers: 0 }).mine.tools, draw({ cover: true, folded: false }, { doodle: false, papers: 0 }).mine.layer], [null, null], '둘 다 없으면 아무것도 없다');
  // 옛 앱이 그린 낙서(dark)는 그린 사람이 본 어두운 화면 그대로(작은 그림 · 크게 보기)
  at = draw({ cover: false, folded: false }, { dark: true });
  assert.match(at.layer, /class="office-mine-thumb" style="background:#141824"/);
  assert.match(at.layer, /--office-spot-paper:#141824;width:192px/);
  at = draw({ cover: true, folded: false }, { dark: true });
  assert.match(at.layer, /class="office-mine-face" style="background:#141824"/);
  assert.match(draw({ cover: true, folded: false }, {}).layer, /class="office-mine-face" style="background:#ffffff"/);
});
