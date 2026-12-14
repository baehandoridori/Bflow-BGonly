import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OfficeArtStore } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import type { OfficeSceneAsk } from '../src/features/office/domain/officeSceneSync.ts';
import { decoratedOffice } from './helpers/officeTogetherWorld.ts';

// The parts of the screen that come with 'seen together': who a seat belongs to (the decorating panel), what a guest without a seat is
// told (my desk), and 'which office?' (the dialog). The panels are bundled the way the app does it and drawn without a browser.

const require = createRequire(import.meta.url);
type Component = (props: never) => React.ReactNode;
async function load(file: string, react: object): Promise<Record<string, Component>> {
  const result = await build({
    entryPoints: [`src/features/office/ui/${file}.tsx`], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
  });
  const module = { exports: {} as Record<string, Component> };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports;
}
// the stores are read as they are now (the app gives no server snapshot)
const still = { ...React, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() };
const panels = load('OfficeDecoPanel', still), myDesk = load('OfficeMyDeskPanel', still);

const PEOPLE = [{ id: 'u-1', name: '가나' }, { id: 'u-2', name: '다라' }, { id: 'u-3', name: '마바' }];
const press = (store: OfficeDecoStore, x: number, z: number): void => { store.pointerDown({ x, z }); store.pointerUp(); };
function deciding() {
  const { layout, mySeat } = decoratedOffice();
  const store = new OfficeDecoStore({ initial: { layout, mySeat }, canEdit: true, me: 'u-1' }), art = new OfficeArtStore({ initial: { avatar: null, arts: [], colors: [] } });
  store.setOn(true);
  return { store, art };
}
/** The panel as it stands, with the options of the owner list. */
async function drawn({ store, art }: ReturnType<typeof deciding>, people: readonly { id: string; name: string }[] | undefined = PEOPLE) {
  const { OfficeDecoPanel } = await panels;
  const html = renderToStaticMarkup(React.createElement(OfficeDecoPanel as React.FC<Record<string, unknown>>, { store, art, note: '', artNote: '', userName: '가나', me: 'u-1', people }));
  const list = html.match(/<select[^>]*aria-label="자리의 주인"[^>]*>(.*?)<\/select>/)?.[1] ?? null;
  return {
    html, place: html.match(/aria-label="자리 이름"[^>]*placeholder="([^"]*)"/)?.[1],
    names: list === null ? null : [...list.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((match) => match[1]), chosen: list?.match(/<option[^>]*selected=""[^>]*>([^<]*)</)?.[1],
  };
}

test('a seat picked while decorating has an owner row above its name: nobody, or one of the team', async () => {
  const at = deciding();
  assert.equal((await drawn(at)).names, null, 'no seat picked, no row');
  press(at.store, 2, 1.5);
  assert.equal((await drawn(at)).names, null, 'a desk is no seat');
  press(at.store, 2, 2.5);
  let now = await drawn(at);
  assert.deepEqual([now.names, now.chosen, now.place], [['없음', '가나 (자리 있음)', '다라', '마바'], '없음', '이름표 없음']);
  assert.ok(now.html.indexOf('자리의 주인') < now.html.indexOf('자리 이름'), 'above the name');

  at.store.setSeatOwner('p-2', 'u-2', '다라');
  now = await drawn(at);
  assert.deepEqual([now.names, now.chosen, now.place], [['없음', '가나 (자리 있음)', '다라', '마바'], '다라', '다라'], 'their own seat is not "another seat", and their name is on the plate');
  press(at.store, 5, 2.5);
  assert.deepEqual((await drawn(at)).names, ['없음', '가나 (자리 있음)', '다라 (자리 있음)', '마바']);

  // an account that is gone still shows that somebody sits here
  at.store.setSeatOwner('p-4', 'gone');
  now = await drawn(at);
  assert.deepEqual([now.names!.at(-1), now.chosen, now.place], ['없는 계정', '없는 계정', '이름표 없음']);
  // and without the list of the team the panel is what it was
  now = await drawn(at, undefined);
  const { OfficeDecoPanel } = await panels, plain = renderToStaticMarkup(React.createElement(OfficeDecoPanel as React.FC<Record<string, unknown>>, { store: at.store, art: at.art, note: '', artNote: '' }));
  assert.equal(plain.includes('주인'), false);
  assert.ok(plain.includes('내 자리로'));
});

// ─── picking from a list with the keyboard ───

function pickList(onPick: (value: string) => void, onSettle: () => void) {
  const hooks = { ...React, useContext: () => onSettle, useRef: (value: unknown) => ({ current: value }) };
  return load('OfficeDecoKit', hooks).then(({ DecoPick }) => (DecoPick as unknown as (props: object) => React.ReactElement<Record<string, (event: unknown) => void>>)({ label: '자리의 주인', value: '', options: [{ value: '', name: '없음' }, { value: 'u-2', name: '다라' }], onPick }).props);
}
test('walking through a closed list with the keyboard picks nobody on the way: it only opens the list', async () => {
  const picked: string[] = [];
  let settled = 0, opened = 0, stopped = 0;
  const list = await pickList((value) => { picked.push(value); }, () => { settled += 1; });
  const press = (key: string, more: object = {}) => list.onKeyDown({ key, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => { stopped += 1; }, currentTarget: { showPicker: () => { opened += 1; } }, ...more });
  for (const key of ['ArrowDown', 'ArrowUp', 'End', 'PageDown', '김', 'k', 'Enter', ' ']) press(key);
  assert.deepEqual([opened, stopped, picked], [8, 8, []]);
  // what moves on, closes, or opens the list by itself is left alone
  for (const key of ['Tab', 'Escape', 'Shift', 'F4']) press(key);
  press('ArrowDown', { altKey: true }); press('z', { ctrlKey: true });
  assert.deepEqual([opened, stopped], [8, 8]);
  // a list that cannot be opened keeps its value
  press('ArrowDown', { currentTarget: { showPicker: () => { throw new Error('NotAllowedError'); } } });
  assert.deepEqual([stopped, picked], [9, []]);
  // one choice, one call — with the keyboard the focus stays, with the mouse it goes back to the office
  list.onChange({ currentTarget: { value: 'u-2' } });
  assert.deepEqual([picked, settled], [['u-2'], 0]);
  list.onPointerDown({});
  list.onChange({ currentTarget: { value: '' } });
  assert.deepEqual([picked, settled], [['u-2', ''], 1]);
});

// ─── my desk ───

test('a guest without a seat is told who decides it; the line under the desk says whether others see it', async () => {
  const { OfficeMyDeskPanel } = await myDesk, { layout } = decoratedOffice(), art = new OfficeArtStore({ initial: { avatar: null, arts: [], colors: [] } });
  const show = (mySeat: string | null, canDecorate: boolean, more: object = {}) => renderToStaticMarkup(React.createElement(OfficeMyDeskPanel as React.FC<Record<string, unknown>>, {
    deco: new OfficeDecoStore({ initial: { layout, mySeat }, canEdit: canDecorate }), desk: new OfficeDeskStore({ initial: null }), art, note: '', artNote: '', canDecorate, onClose: () => {}, ...more,
  }));
  assert.match(show(null, false), /<p class="office-mydesk-none">내 자리가 정해지면 책상을 꾸밀 수 있어요\. 자리는 한솔이 정해 줘요\.<\/p>/);
  assert.match(show(null, true), /꾸미기에서 의자를 고르고 ‘내 자리로’를 누르면/);
  const alone = '내 책상은 이 PC에 저장되고, 아직 다른 사람 화면에는 보이지 않습니다.', together = '내 책상은 같이 보는 사람들에게도 보입니다.';
  assert.deepEqual([show('p-34', true), show('p-34', false, { shared: true }), show('p-34', true, { shared: true })].map((html) => [html.includes(alone), html.includes(together)]), [[true, false], [false, true], [false, true]]);
});

// ─── which office? ───

const ASK: OfficeSceneAsk = { here: { props: 73, savedAt: new Date(2026, 11, 14, 15, 20).toISOString() }, there: { props: 71, savedAt: new Date(2026, 11, 14, 4, 2).toISOString() } };

test('which office: both sides say what they are, and the only other way out is "later"', async () => {
  const { OfficeWhichDialog } = await load('OfficeWhichDialog', React), show = (props: object) => renderToStaticMarkup(React.createElement(OfficeWhichDialog as React.FC<Record<string, unknown>>, { ask: ASK, onChoose: () => {}, ...props }));
  const html = show({});
  assert.match(html, /<h2[^>]*>어느 사무실을 쓸까요\?<\/h2>/);
  assert.match(html, /이 PC의 사무실과 함께 보는 사무실이 서로 달라요\. 고르지 않은 쪽은 이 PC에 따로 남겨 둬요\./);
  const names = (text: string) => [...text.matchAll(/<button[^>]*?(?:aria-label="([^"]*)")?[^>]*>(.*?)<\/button>/g)].map((match) => match[0].match(/aria-label="([^"]*)"/)?.[1] ?? match[2]);
  assert.deepEqual(names(html), ['이 PC 것으로 · 가구 73 · 12월 14일 15:20에 고침', '함께 보는 것으로 · 가구 71 · 12월 14일 04:02에 저장', '나중에']);
  assert.match(html, /role="dialog" aria-modal="true"/);
  // neither side is dressed up as the right answer
  assert.deepEqual([...html.matchAll(/class="(office-which-side[^"]*)"/g)].map((match) => match[1]), ['office-which-side', 'office-which-side']);
  // a time nobody knows is left out; a reason is shown inside the dialog
  assert.deepEqual(names(show({ ask: { here: { props: 2, savedAt: null }, there: { props: 1, savedAt: 'never' } } })).slice(0, 2), ['이 PC 것으로 · 가구 2', '함께 보는 것으로 · 가구 1']);
  // the same number of furniture in the same minute: the seconds tell which one is later
  const at = (second: number) => ({ props: 71, savedAt: new Date(2026, 11, 14, 19, 18, second).toISOString() });
  assert.deepEqual(names(show({ ask: { here: at(40), there: at(2) } })).slice(0, 2), ['이 PC 것으로 · 가구 71 · 12월 14일 19:18:40에 고침', '함께 보는 것으로 · 가구 71 · 12월 14일 19:18:02에 저장']);
  assert.equal(html.includes('role="alert"'), false);
  assert.match(show({ note: '남겨 두지 못해 바꾸지 않았어요.' }), /role="alert">남겨 두지 못해 바꾸지 않았어요\.</);
});

test('which office: Esc is "later" once, and pressing outside decides nothing', async () => {
  const effects: (() => void)[] = [], chosen: string[] = [], keys: ((event: unknown) => void)[] = [];
  const hooks = { ...React, useId: () => 'id', useRef: (value: unknown) => ({ current: value }), useEffect: (run: () => void) => { effects.push(run); } };
  const { OfficeWhichDialog } = await load('OfficeWhichDialog', hooks);
  const tree = (OfficeWhichDialog as unknown as (props: object) => React.ReactElement<{ onPointerDown?: unknown }>)({ ask: ASK, onChoose: (which: string) => { chosen.push(which); } });
  assert.equal(tree.props.onPointerDown, undefined);
  const had = { window: (globalThis as Record<string, unknown>).window, document: (globalThis as Record<string, unknown>).document };
  Object.assign(globalThis, { window: { addEventListener: (name: string, run: (event: unknown) => void) => { if (name === 'keydown') keys.push(run); }, removeEventListener: () => {} }, document: { activeElement: null, body: {} } });
  try {
    for (const run of effects) run();
    assert.equal(keys.length, 1);
    let stopped = 0;
    const press = (key: string, more: object = {}) => keys[0]({ key, defaultPrevented: false, repeat: false, preventDefault: () => { stopped += 1; }, ...more });
    press('Enter'); press('a'); press('Escape', { repeat: true }); press('Escape', { defaultPrevented: true });
    assert.deepEqual([chosen, stopped], [[], 0]);
    press('Escape');
    assert.deepEqual([chosen, stopped], [['later'], 1]);
  } finally { Object.assign(globalThis, had); }
});
