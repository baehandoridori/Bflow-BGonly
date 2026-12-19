// v1.170.0(한솔 결정 3): 기록 창에서 얻은 칭호를 '달기'로 내 이름 위에 바로 단다 — '내 캐릭터' 창의 칭호 칸과 같은 길(OfficeView 의
// changeTitle → 서버의 칭호 표)이고 같은 낱말(달기 · 떼기 · 내 칭호)이다. 달 수 없으면(같이 있기 명단 밖 · 서버 없음) 전처럼 미리 보기만 되고
// 까닭 한 줄이 보인다. 디자인을 견주던 '칭호 시안' 탭과 '예시 보기'는 사무실 주인에게만 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { OFFICE_TITLE_MAX, officeTitleClean } from '../src/shared/officeTogether.ts';
import type { OfficeTitle } from '../src/shared/officeTogether.ts';
import { achievements, challenges } from '../src/features/office/domain/officeRecordStats.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ─── the panel, run here: hooks give their first values (no clicks between renders), effects do not run ───
const require = createRequire(import.meta.url);
const still = {
  ...React,
  useState: (first: unknown) => [typeof first === 'function' ? (first as () => unknown)() : first, () => undefined],
  useMemo: (make: () => unknown) => make(),
  useRef: (first: unknown) => ({ current: first }),
  useEffect: () => undefined,
  useLayoutEffect: () => undefined,
};
const bundle = await build({
  entryPoints: ['src/features/office/ui/OfficeRecordPanel.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty', '.svg': 'empty' }, logLevel: 'silent', alias: { '@': './src' },
});
const panel = { exports: {} as Record<string, any> };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)((id: string) => (id === 'react' ? still : require(id)), panel, panel.exports);
const { Challenges, OfficeRecordPanel, OFFICE_RECORD_WEAR_WHY, officeRecordTitle } = panel.exports;

type El = React.ReactElement<Record<string, any>>;
/** every host element the tree draws, with the function components (DecoHead · Progress · the title tag …) run in place */
function walk(node: unknown, out: El[] = []): El[] {
  if (node == null || typeof node === 'boolean') return out;
  if (Array.isArray(node)) { for (const one of node) walk(one, out); return out; }
  if (typeof node !== 'object') return out;
  const el = node as El;
  if (typeof el.type === 'function') return walk((el.type as (props: unknown) => unknown)(el.props), out);
  out.push(el);
  return walk(el.props?.children, out);
}
const words = (node: unknown): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(words).join('');
  const el = node as El;
  return typeof el.type === 'function' ? words((el.type as (props: unknown) => unknown)(el.props)) : words(el.props?.children);
};
const buttons = (tree: El[]) => tree.filter((el) => el.type === 'button');
const named = (tree: El[], word: string) => buttons(tree).filter((el) => words(el) === word);

/** the challenges with the first `n` earned (the rest at nothing) */
function items(n: number) {
  const scores = Object.fromEntries(challenges.slice(0, n).map(([key, goal]) => [key, goal]));
  return achievements(scores);
}

test('every title the records give fits a name tag: at most 12 letters (the app\'s and the server\'s limit) and nothing to clean', () => {
  assert.equal(OFFICE_TITLE_MAX, 12);
  assert.match(read('DEVLOG/migrations/2026-12-15-office-titles.sql'), /IF length\(v_title\) > 12 THEN/, 'the server says the same');
  for (const [, , , title] of challenges) {
    assert.ok([...title].length <= OFFICE_TITLE_MAX, title);
    assert.equal(officeTitleClean(title), title, `${title} is put on as it is`);
  }
  // the tone of the title already worn stays (the first one when none)
  assert.deepEqual(officeRecordTitle('승부사', null), { text: '승부사', tone: 0 });
  assert.deepEqual(officeRecordTitle('승부사', { text: '방구대장', tone: 4 }), { text: '승부사', tone: 4 });
});

test('달기 on an earned title puts it on through the same way as 내 캐릭터 (onSet), 떼기 takes it off, a worn one says 달고 있어요', () => {
  const set: (OfficeTitle | null)[] = [];
  let wear = { value: null as OfficeTitle | null, onSet: (title: OfficeTitle | null) => { set.push(title); } };
  const draw = (extra: Record<string, unknown> = {}) => walk(Challenges({ items: items(2), demo: false, design: false, wear, choose: () => undefined, tryOn: () => undefined, ...extra }));
  let tree = draw();
  // the two earned ones get 달기; the rest get nothing to press (no 시안 for a teammate)
  assert.equal(named(tree, '달기').length, 2);
  assert.equal(named(tree, '시안').length, 0);
  assert.equal(named(tree, '미리 보기').length, 0);
  named(tree, '달기')[0].props.onClick();
  assert.deepEqual(set, [{ text: challenges[0][3], tone: 0 }]);
  // 내 칭호: nothing worn yet — 없음, and 떼기 dimmed (pressing it does nothing)
  assert.ok(tree.some((el) => el.props.className === 'or-wear' && words(el).includes('내 칭호') && words(el).includes('없음')));
  const off = named(tree, '떼기')[0];
  assert.equal(off.props['aria-disabled'], true);
  off.props.onClick();
  assert.equal(set.length, 1);

  // the server took it: the row shows it, its button says 달고 있어요 (dimmed, still there to keep the focus), 떼기 takes it off
  wear = { ...wear, value: { text: challenges[0][3], tone: 3 } };
  tree = draw();
  assert.ok(tree.some((el) => el.props.className === 'or-wear' && words(el).includes(challenges[0][3])));
  const worn = named(tree, '달고 있어요');
  assert.equal(worn.length, 1);
  assert.deepEqual([worn[0].props['aria-pressed'], worn[0].props['aria-disabled']], [true, true]);
  worn[0].props.onClick();
  assert.equal(set.length, 1, 'pressing the worn one does nothing');
  named(tree, '달기')[0].props.onClick();
  assert.deepEqual(set.at(-1), { text: challenges[1][3], tone: 3 }, 'the colour of the worn title stays');
  named(tree, '떼기')[0].props.onClick();
  assert.equal(set.at(-1), null);
});

test('when a title cannot be put on (outside 같이 있기, no server) the records preview it on my screen only, and say why', () => {
  const tried: string[] = [];
  const tree = walk(Challenges({ items: items(2), demo: false, design: false, wear: null, choose: () => undefined, tryOn: (title: string) => tried.push(title) }));
  assert.equal(named(tree, '달기').length, 0);
  assert.equal(named(tree, '떼기').length, 0);
  assert.equal(named(tree, '미리 보기').length, 2);
  assert.ok(tree.some((el) => words(el) === OFFICE_RECORD_WEAR_WHY));
  named(tree, '미리 보기')[1].props.onClick();
  assert.deepEqual(tried, [challenges[1][3]]);
  // the example (주인 only) puts nothing on
  const example = walk(Challenges({ items: items(2), demo: true, design: true, wear: { value: null, onSet: () => undefined }, choose: () => undefined, tryOn: () => undefined }));
  assert.equal(named(example, '달기').length, 0);
  assert.equal(example.filter((el) => el.props.className === 'or-wear').length, 0);
});

test('the design tab (칭호 시안) and 예시 보기 are the owner\'s only; a teammate sees 활동 통계 · 게임 전적 · 도전과제', () => {
  const props = { userId: 'u-1', name: '나', trial: null, onTrial: () => undefined, onClose: () => undefined, wear: null };
  const tabs = (tree: El[]) => tree.filter((el) => el.type === 'nav').flatMap((nav) => buttons(walk(nav.props.children)).map(words));
  const mate = walk(OfficeRecordPanel({ ...props, design: false }));
  assert.deepEqual(tabs(mate), ['활동 통계', '게임 전적', '도전과제']);
  assert.equal(named(mate, '예시 보기').length, 0);
  assert.ok(!words(mate).includes("'예시 보기'"), 'the line under my records does not point at a button that is not there');
  const owner = walk(OfficeRecordPanel({ ...props, design: true }));
  assert.deepEqual(tabs(owner), ['활동 통계', '게임 전적', '도전과제', '칭호 시안']);
  assert.equal(named(owner, '예시 보기').length, 1);
  // a teammate with a title preview on does not land on the (hidden) design tab
  const back = walk(OfficeRecordPanel({ ...props, design: false, trial: { title: '승부사', look: 0 } }));
  assert.equal(back.filter((el) => el.props.className === 'or-titles').length, 0);
  // what the office hands over: the title row's own way (same gate as 내 캐릭터), the owner's word for the design parts
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /const canTitle = titles !== null && access\?\.canSave === true;/);
  assert.match(view, /wear=\{canTitle \? \{ value: myTitle, onSet: \(title\) => changeTitle\(userId, title\) \} : null\} design=\{canEdit\}\/>\}/);
  assert.match(view, /title=\{canTitle \? \{ name: userName, value: myTitle, onSet: \(title\) => changeTitle\(userId, title\)/, '내 캐릭터 uses the same');
  // putting one on ends a preview (the preview would hide it)
  assert.match(read('src/features/office/ui/OfficeRecordPanel.tsx'), /onSet:\(title\)=>\{onTrial\(null\);wear\.onSet\(title\);\}/);
});
