// 자유 접두사는 계속 이름 앞에, 달성한 도전과제는 이름표 위에 표시한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { encodeOfficeBadge, decodeOfficeBadge } from '../src/features/office/domain/officeBadgeWire.ts';
import type { OfficeRecordBadge } from '../src/features/office/domain/officeRecordBadge.ts';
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
const { Challenges, OfficeRecordPanel, OFFICE_RECORD_WEAR_WHY } = panel.exports;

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

test('위쪽 칭호는 과제 키와 모양만으로 복원하며 접두사 글과 색을 섞지 않는다', () => {
  for (const [key, , , title] of challenges) {
    for (let look = 0; look < 3; look++) {
      const code = encodeOfficeBadge({title,look});
      assert.equal(code, key + '.' + look);
      assert.deepEqual(decodeOfficeBadge(code), {title,look});
    }
  }
  for (const bad of [undefined,'','방구대장','win','win.3','chess.-1','unknown.1']) assert.equal(decodeOfficeBadge(bad),null);
  assert.equal(encodeOfficeBadge(null), undefined);
});

test('도전과제의 달기와 떼기는 독립된 칭호만 바꾸고, 새 과제를 달아도 선택한 모양을 유지한다', () => {
  const set: (OfficeRecordBadge | null)[] = [];
  let wear = { value: null as OfficeRecordBadge | null, onSet: (title: OfficeRecordBadge | null) => { set.push(title); } };
  const draw = (extra: Record<string, unknown> = {}) => walk(Challenges({ items: items(2), demo: false, design: false, wear, choose: () => undefined, tryOn: () => undefined, ...extra }));
  let tree = draw();
  // the two earned ones get 달기; the rest get nothing to press (no 시안 for a teammate)
  assert.equal(named(tree, '달기').length, 2);
  assert.equal(named(tree, '시안').length, 0);
  assert.equal(named(tree, '미리 보기').length, 0);
  named(tree, '달기')[0].props.onClick();
  assert.deepEqual(set, [{ title: challenges[0][3], look: 0 }]);
  // 내 칭호: nothing worn yet — 없음, and 떼기 dimmed (pressing it does nothing)
  assert.ok(tree.some((el) => el.props.className === 'or-wear' && words(el).includes('내 칭호') && words(el).includes('없음')));
  const off = named(tree, '떼기')[0];
  assert.equal(off.props['aria-disabled'], true);
  off.props.onClick();
  assert.equal(set.length, 1);

  // the server took it: the row shows it, its button says 달고 있어요 (dimmed, still there to keep the focus), 떼기 takes it off
  wear = { ...wear, value: { title: challenges[0][3], look: 2 } };
  tree = draw();
  assert.ok(tree.some((el) => el.props.className === 'or-wear' && words(el).includes(challenges[0][3])));
  const select = tree.find(el=>el.props['aria-label']==='칭호 모양')!;
  select.props.onChange({currentTarget:{value:'1'}});
  assert.deepEqual(set.pop(), { title: challenges[0][3], look: 1 });
  const worn = named(tree, '달고 있어요');
  assert.equal(worn.length, 1);
  assert.deepEqual([worn[0].props['aria-pressed'], worn[0].props['aria-disabled']], [true, true]);
  worn[0].props.onClick();
  assert.equal(set.length, 1, 'pressing the worn one does nothing');
  named(tree, '달기')[0].props.onClick();
  assert.deepEqual(set.at(-1), { title: challenges[1][3], look: 2 }, 'the style of the worn title stays');
  named(tree, '떼기')[0].props.onClick();
  assert.equal(set.at(-1), null);
});

test('when a title cannot be put on (no local user) the records preview it on my screen only, and say why', () => {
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
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /wear=\{userId \? \{ value: badge,/);
  assert.match(view, /setOfficeRecordBadge\(userId, next\)/);
  assert.match(view, /setMyTitle\(myTitle, trial \?\? badge\)/);
  assert.match(view, /title=\{canTitle \? \{ name: userName, value: myTitle, onSet: \(title\) => changeTitle\(userId, title\)/);
  // putting one on ends a preview (the preview would hide it)
  assert.match(read('src/features/office/ui/OfficeRecordPanel.tsx'), /onSet:\(title\)=>\{onTrial\(null\);wear\.onSet\(title\);\}/);
});
