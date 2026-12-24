// 고양이 수첩(src/features/office/cat/ui/CatBook.tsx)과 이름표(CatTag.tsx): 하트와 사이의 이름, 좋아하는 사람, 받은 선물, 기억을 못 읽을 때의 글, 주인에게만 보이는
// '얼마나 자주'와 놓았을 때 한 번만 알리기, 갈피 셋과 우편(CatPost.tsx) · 일기(CatDiary.tsx), 그림이 도는 박자, 모양의 규칙(밝은 화면 · 색 · 움직임). 화면은 앱처럼
// 묶어 브라우저 없이 그린다. 일기의 글을 짓는 것은 officeKittenDiary, 우편을 적는 서버는 officeKittenServer 의 시험이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import postcss from 'postcss';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OFFICE_CAT_GIFTS, OFFICE_CAT_LEVELS, OFFICE_CAT_STAGES, OFFICE_CAT_TIPS } from '../src/shared/officeCat.ts';

const require = createRequire(import.meta.url);
const bundles = new Map<string, Promise<string>>();
/** 화면 파일을 앱처럼 묶는다. given 은 그 묶음에게만 보이는 가짜(react · window · document …)다. */
async function load(file: string, { react = React, ...given }: Record<string, any> = {}): Promise<Record<string, any>> {
  if (!bundles.has(file)) bundles.set(file, build({
    entryPoints: [`src/features/office/cat/ui/${file}.tsx`], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'], loader: { '.css': 'empty' }, alias: { '@': './src' }, logLevel: 'silent',
  }).then((result) => result.outputFiles[0].text));
  const module = { exports: {} as Record<string, any> };
  new Function('require', 'module', 'exports', ...Object.keys(given), await bundles.get(file)!)((id: string) => (id === 'react' ? react : require(id)), module, module.exports, ...Object.values(given));
  return module.exports;
}

const VIEW = {
  mood: 'sleepy', doing: '소파에서 자고 있어요', memory: 'ready',
  top: [{ id: 'a', name: '가온' }, { id: 'b', name: '나래', me: true }, { id: 'c', name: '다솜' }],
  stage: 4, points: 74, next: 46, spilled: 23, fallen: 3, gifts: [2, 0, 1, 0, 0, 0, 0, 1], tune: null as readonly number[] | null, loud: true, rod: null as number | null,
  kitten: null as string | null,
  post: { state: 'ready', people: [{ id: 'a', name: '가온' }, { id: 'c', name: '다솜' }], mine: null as object | null, others: 0, draft: { to: '', text: '', color: 'yellow' } },
  diary: { state: 'ready', pages: [] as object[] },
};
const NOTHING = {
  paintCat() {}, paintKitten() {}, paintFace() {}, paintGift() {}, paintLure() {}, paintWait() {}, paintPost() {}, paintWriter() {},
  onVisit() {}, onTidy() {}, onLoud() {}, onTune() {}, onRod() {}, onDiary() {}, onDraft() {}, onSend: async () => '', onTake: async () => '', onClose() {},
};

const flat = load('CatBook', { react: { ...React, useLayoutEffect: () => undefined } });
const page = async (view: object = {}) => renderToStaticMarkup(React.createElement((await flat).CatBook, { ...NOTHING, view: { ...VIEW, ...view } }));
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** 하트마다 또렷한 점의 수. 다 찬 하트는 34점이고, 아래 줄부터 1 · 3 · 5 · 7 · 7 · 7 · 4점이다. */
const hearts = (html: string) => [...html.matchAll(/<g [^>]*>(.*?)<\/g>/g)].map(([, dots]) => (dots.match(/<rect [^>]*>/g) ?? []).filter((dot) => !dot.includes('opacity')).length);

/**
 * 브라우저 없이 화면을 움직여 본다: 함수 컴포넌트를 차례로 부르며(훅의 값은 자리마다 기억한다) 태그를 모은다. 손잡이는 태그의 props 를 부르고 draw 로 다시
 * 그린다. effect 는 그린 뒤에 돌고, leave 는 화면이 사라질 때처럼 모두 치운다.
 */
async function stand(file: string, props: Record<string, any>, { reduce = false } = {}) {
  let cells: any[] = [], turn = 0, later: (() => void)[] = [];
  const kept = new Map<string, any[]>(), nodes = new Map<string, any>(), tags: { tag: string; props: Record<string, any>; text: string; node: any }[] = [];
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.every((one, at) => Object.is(one, b[at]));
  const react = {
    ...React,
    useState: (first: any) => {
      const mine = cells, at = turn++;
      if (!(at in mine)) mine[at] = typeof first === 'function' ? first() : first;
      return [mine[at], (next: any) => { mine[at] = typeof next === 'function' ? next(mine[at]) : next; }];
    },
    useRef: (current: unknown) => (cells[turn++] ??= { current }),
    useId: () => `id${turn++}`,
    useCallback: (run: unknown, deps: unknown[]) => { const mine = cells, at = turn++; if (!same(mine[at]?.deps, deps)) mine[at] = { run, deps }; return mine[at].run; },
    useEffect: (run: () => any, deps?: unknown[]) => { const mine = cells, at = turn++; if (!same(mine[at]?.deps, deps)) later.push(() => { mine[at]?.stop?.(); mine[at] = { deps, stop: run() }; }); },
    useLayoutEffect: () => { turn += 1; },
  };
  const world = { clock: 5000, room: 9999, timers: new Map<number, { run(): void; every: number }>(), watched: new Map<object, { tell(entries: object[]): void; seen: [object, object][] }>() };
  let timer = 0;
  const body = {}, opener = { focus: () => { document.activeElement = opener; } };
  const document: any = Object.assign(new EventTarget(), { hidden: false, body, activeElement: opener, contains: () => true });
  const window: any = Object.assign(new EventTarget(), {
    matchMedia: () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} }),
    setInterval: (run: () => void, every: number) => { world.timers.set(timer += 1, { run, every }); return timer; }, clearInterval: (id: number) => { world.timers.delete(id); },
  });
  class ResizeObserver {
    constructor(tell: (entries: object[]) => void) { world.watched.set(this, { tell, seen: [] }); }
    observe(node: object, options: object) { world.watched.get(this)!.seen.push([node, options]); }
    disconnect() { world.watched.delete(this); }
  }
  const Component = (await load(file, { react, document, window, ResizeObserver, performance: { now: () => world.clock } }))[file], held = { current: null };

  const walk = (node: any, path: string): string => {
    if (node == null || typeof node === 'boolean') return '';
    if (Array.isArray(node)) return node.map((one, at) => walk(one, `${path}.${one?.key ?? at}`)).join('');
    if (typeof node !== 'object') return String(node);
    const { type, props: given, ref } = node;
    if (type === React.Fragment) return walk(given.children, path);
    if (typeof type !== 'string') {
      const run = type.render ?? type, here = `${path}/${run.name}`;
      if (!kept.has(here)) kept.set(here, []);
      cells = kept.get(here)!; turn = 0;
      return walk(run(given, ref), here);
    }
    const here = `${path}/${type}`;
    if (!nodes.has(here)) {
      // offsetHeight 는 그 태그가 화면에서 차지하는 키, room 은 내려 보는 칸(.office-panel-body)이 한 번에 보이는 키다. 시험이 적는다.
      const made: any = { shown: 0, offsetHeight: 0, focus: () => { document.activeElement = made; }, contains: () => false, scrollIntoView: () => { made.shown += 1; }, closest: () => ({ clientHeight: world.room }), previousElementSibling: { offsetHeight: 40 } };
      nodes.set(here, made);
    }
    const tag = { tag: type, props: given, text: '', node: nodes.get(here) };
    if (ref) ref.current = tag.node;
    tags.push(tag);
    return (tag.text = walk(given.children, here));
  };
  const draw = () => { tags.length = 0; walk(React.createElement(Component, { ...props, ref: held } as any), ''); const run = later; later = []; run.forEach((one) => one()); };
  draw();
  return {
    props, draw, world, document, window, opener, held,
    all: (tag: string) => tags.filter((one) => one.tag === tag),
    /** 이름(읽어 주는 이름이나 글)으로 단추를 찾는다. */
    button: (name: string) => tags.find((one) => one.tag === 'button' && (one.props['aria-label'] ?? one.text).startsWith(name))!,
    press(name: string) { this.button(name).props.onClick({}); draw(); },
    /** 화면의 글 모두(맨 바깥 칸의 것). */
    text: () => tags.reduce((long, { text }) => (text.length > long.length ? text : long), ''),
    /** 기다리던 답이 온 뒤의 화면. */
    async settle() { for (let i = 0; i < 6; i++) await null; draw(); },
    /** 캔버스의 자리가 화면의 몇 점인지 알려 준다(브라우저가 처음 한 번, 크기가 바뀔 때마다 그런다). */
    measure: (dots: number) => [...world.watched.values()].forEach(({ tell }) => tell([{ devicePixelContentBoxSize: [{ inlineSize: dots, blockSize: dots }] }])),
    leave: () => { for (const mine of kept.values()) for (const cell of mine) cell?.stop?.(); },
  };
}

test('사이: 하트는 단계만큼 차고 글로도 읽히며, 다음 사이의 이름과 점수는 알려 주지 않는다', async () => {
  for (const [at, { name, points }] of OFFICE_CAT_STAGES.entries()) {
    const next = OFFICE_CAT_STAGES[at + 1], html = await page({ stage: at + 1, points, next: next ? next.points - points : null });
    assert.deepEqual(hearts(html), [0, 1, 2, 3, 4].map((one) => (one <= at ? 34 : 0)), name);
    assert.match(html, new RegExp(`role="img" aria-label="하트 다섯 칸 가운데 ${['하나', '둘', '셋', '넷', '다섯'][at]}"`));
    assert.deepEqual(OFFICE_CAT_STAGES.filter((one) => html.includes(one.name)).map((one) => one.name), [name], '다른 사이의 이름은 없다');
    assert.equal(html.includes('조금 더 놀아 주면 달라져요'), !!next, name);
  }
  assert.doesNotMatch(words(await page({ stage: 4, points: 74, next: 46 })), /74|46/, '점수는 숫자로 보이지 않는다');
});

test('사이: 다음 하트는 온 만큼 아래에서부터 차고, 다 온 것처럼 보이지는 않는다', async () => {
  const last = async (points: number, next: number) => hearts(await page({ stage: 4, points, next })).slice(3);
  assert.deepEqual(await last(60, 60), [34, 0]);
  assert.deepEqual(await last(90, 30), [34, 1 + 3 + 5], '절반이면 세 줄');
  assert.deepEqual(await last(119, 1), [34, 30], '하루 앞이어도 맨 윗줄은 비어 있다');
  assert.deepEqual([await last(120, 0), await last(59, 61), await last(60, 0)], [[34, 30], [34, 0], [34, 0]], '점수와 사이가 잠깐 어긋나게 와도 넘치거나 깨지지 않는다');
});

test('요즘 제일 좋아하는 사람: 앞이 1등이고 셋까지이며 나는 "나"로 적힌다 · 아무도 없으면 그렇다고 적는다', async () => {
  assert.match(words(await page({ top: [...VIEW.top, { id: 'd', name: '라온' }] })), /요즘 제일 좋아하는 사람 1 가온 2 나 3 다솜 나와는/);
  const html = await page({ top: [] });
  assert.match(html, /아직 아무하고도 친하지 않아요/);
  assert.doesNotMatch(html, /office-cat-top/);
});

test('받은 선물: 받은 것은 이름과 수, 못 받은 것은 이름 없이 "아직 못 받았어요"', async () => {
  const all = await page(), html = all.slice(all.indexOf('office-cat-gifts')), cells = [...html.matchAll(/<li( data-got="true")?><canvas[^>]*><\/canvas><span>([^<]*)<\/span><\/li>/g)];
  assert.deepEqual(cells.map(([, got, text]) => [!!got, text]), VIEW.gifts.map((count, at) => [count > 0, count > 0 ? `${OFFICE_CAT_GIFTS[at].name} ${count}개` : '아직 못 받았어요']));
  assert.match(html, /<h3>받은 선물<\/h3><p>3 \/ 8<\/p>/);
  OFFICE_CAT_GIFTS.forEach(({ name }, at) => assert.equal(html.includes(name), VIEW.gifts[at] > 0, `${name}: 못 받은 것의 이름은 알려 주지 않는다`));
});

test('기억을 불러올 수 없으면 그렇게 적고, 모르는 것을 없다고 하지 않는다 · 기억에서 오지 않는 것은 그대로 보인다', async () => {
  const blank = { top: [], stage: 1, points: 0, next: 5, gifts: [0, 0, 0, 0, 0, 0, 0, 0] };
  for (const [memory, says] of [['off', '지금은 기억을 불러올 수 없어요'], ['loading', '기억을 읽는 중이에요…']]) {
    const html = await page({ ...blank, memory, fallen: 3 });
    assert.match(html, new RegExp(`role="status">${says}<`));
    assert.doesNotMatch(html, /아직 아무하고도|아직 못 받았어요|0 \/ 8|하트 다섯 칸|눈만 마주치는 사이|조금 더 놀아 주면|data-got/, memory);
    assert.match(words(html), /정대준 졸림 지금 소파에서 자고 있어요 .*오늘 떨어뜨린 물건 23개 모두 제자리로/);
    assert.equal((html.match(/<li><canvas/g) ?? []).length, 8, '선물 칸은 윤곽으로 남는다');
    assert.equal(await page({ memory, fallen: 3 }), html, '전에 읽어 둔 것이 함께 와도 아는 것처럼 보이지 않는다');
  }
  assert.doesNotMatch(await page({ ...blank, memory: 'off' }), /요즘 제일 좋아하는 사람|나와는/);
});

test('기분은 다섯 낱말이고, 화면의 글에는 영어나 기술 용어가 없다', async () => {
  const moods = [];
  for (const mood of ['sleepy', 'excited', 'bored', 'aloof', 'relaxed']) moods.push((await page({ mood })).match(/<b>정대준<\/b><p>([^<]*)<\/p>/)?.[1]);
  assert.deepEqual(moods, ['졸림', '신남', '심심함', '새침함', '느긋함']);
  assert.deepEqual(words(await page({ tune: [3, 3, 3, 2] })).match(/[A-Za-z]+/g), ['Esc']);
});

test('고양이를 누르면 곁으로 간다 · 바닥에 물건이 있을 때만 제자리로 돌린다 · 닫기는 단추 · Esc · 바깥 누르기', async () => {
  const done: string[] = [], book = await stand('CatBook', { ...NOTHING, view: VIEW, onVisit: () => done.push('곁으로'), onTidy: () => done.push('제자리로'), onClose: () => done.push('닫기') });
  assert.notEqual(book.document.activeElement, book.opener, '포커스는 창 안에서 시작한다');
  book.press('정대준 곁으로 가기');
  assert.equal(book.button('모두 제자리로').props['aria-disabled'], false);
  book.press('모두 제자리로');
  book.props.view = { ...VIEW, fallen: 0 }; book.draw();
  assert.equal(book.button('모두 제자리로').props['aria-disabled'], true);
  book.press('모두 제자리로');
  assert.deepEqual(done.splice(0), ['곁으로', '제자리로']);
  book.press('닫기');
  book.window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
  const outside = book.all('div').find((one) => one.props.className === 'office-over')!, here = {};
  outside.props.onPointerDown({ target: here, currentTarget: here });
  outside.props.onPointerDown({ target: {}, currentTarget: here });
  assert.deepEqual(done, ['닫기', '닫기', '닫기'], '창 안을 누른 것은 닫기가 아니다');
  book.leave();
  assert.equal(book.document.activeElement, book.opener, '닫으면 연 자리로 돌아간다');
});

test('소리: 누구에게나 끄고 켜는 단추가 있고, 누르면 할 일이 적혀 있다', async () => {
  assert.match(await page(), /title="이 PC에서만 바뀌어요"[^>]*>.*?소리 끄기</);
  assert.match(await page({ loud: false }), />소리 켜기</);
  const told: boolean[] = [], book = await stand('CatBook', { ...NOTHING, view: VIEW, onLoud: (on: boolean) => told.push(on) });
  book.press('소리 끄기');
  book.props.view = { ...VIEW, loud: false }; book.draw();
  book.press('소리 켜기');
  assert.deepEqual(told, [false, true]);
});

test('얼마나 자주: 주인이 아니면 없고, 주인은 눌러서 편다 — 다섯 단계의 막대 넷', async () => {
  assert.doesNotMatch(await page(), /얼마나 자주|type="range"/);
  assert.match(await page({ tune: [3, 3, 3, 2] }), /aria-expanded="false"[^>]*>얼마나 자주</);
  const book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, tune: [3, 0, 4, 2] } });
  assert.equal(book.all('input').length, 0, '접혀 있다');
  book.press('얼마나 자주');
  const button = book.button('얼마나 자주'), opened = book.all('div').find((one) => one.props.id === button.props['aria-controls'])!;
  assert.equal(button.props['aria-expanded'], true);
  assert.equal(opened.node.shown, 1, '낮은 창에서도 펼친 것이 보이게 내린다');
  assert.deepEqual(book.all('input').map(({ props }) => [props['aria-label'], props.type, props.min, props.max, props.step, props.value, props['aria-valuetext']]),
    ['툭툭', '우당탕탕', '수족관 앞', '테라스'].map((name, at) => [name, 'range', 0, 4, 1, [3, 0, 4, 2][at], OFFICE_CAT_LEVELS[[3, 0, 4, 2][at]]]));
  assert.match(opened.text, /바꾸면 다음 10분부터 모두에게 똑같이 바뀌어요\./);
  book.press('얼마나 자주');
  assert.equal(book.all('input').length, 0, '다시 누르면 접는다');
});

test('얼마나 자주: 끄는 동안에는 알리지 않고, 놓았을 때 달라진 것이 있으면 한 번만 알린다', async () => {
  const told: number[][] = [], book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, tune: [3, 3, 3, 2] }, onTune: (next: number[]) => told.push(next) });
  book.press('얼마나 자주');
  const box = () => book.all('div').find((one) => one.props.onPointerUp)!.props, levels = () => book.all('output').map((one) => one.text);
  const slide = (at: number, ...to: number[]) => to.forEach((level) => { book.all('input')[at].props.onChange({ currentTarget: { value: String(level) } }); book.draw(); });
  const release = (how: 'onPointerUp' | 'onKeyUp' | 'onBlur') => { box()[how]({}); book.draw(); };

  slide(0, 2, 1, 0);
  assert.deepEqual([levels(), told], [['안 함', '자주', '자주', '보통'], []], '끄는 동안 글과 막대만 따라온다');
  release('onPointerUp');
  assert.deepEqual(told, [[0, 3, 3, 2]]);
  assert.deepEqual(levels(), ['자주', '자주', '자주', '보통'], '놓은 뒤에는 넘겨받은 값을 그대로 보인다(못 적었으면 제자리)');
  release('onPointerUp'); release('onBlur');
  assert.equal(told.length, 1, '놓은 뒤에 떠나도 다시 알리지 않는다');

  book.props.view = { ...VIEW, tune: [0, 3, 3, 2] }; book.draw();
  slide(3, 3); release('onKeyUp'); slide(3, 3, 4); release('onKeyUp');
  assert.deepEqual(told.slice(1), [[0, 3, 3, 3], [0, 3, 3, 4]], '화살표는 키를 뗄 때마다 한 번');
  slide(1, 4, 3); release('onPointerUp');
  assert.equal(told.length, 3, '제자리로 되돌려 놓으면 알리지 않는다');
  slide(2, 1); release('onBlur');
  assert.deepEqual(told.slice(3), [[0, 3, 1, 2]], '놓은 것을 모른 채 칸을 떠나도 잃지 않는다');
});

test('그림: 화면의 점 그대로 한 장씩 — 고양이는 1초에 11장, 창이 가려지면 쉬고 닫으면 멈춘다', async () => {
  const cat: number[][] = [], faces: any[][] = [], gifts: any[][] = [], lures: number[][] = [];
  const paint = {
    paintCat: (canvas: any, seconds: number) => cat.push([canvas.width, canvas.height, seconds]), paintFace: (canvas: any, id: string) => faces.push([canvas.width, id]),
    paintGift: (canvas: any, at: number, owned: boolean) => gifts.push([canvas.width, at, owned]), paintLure: (canvas: any, tip: number) => lures.push([canvas.width, tip]),
  };
  const book = await stand('CatBook', { ...NOTHING, view: VIEW, ...paint }), { world } = book;
  assert.equal(cat.length + faces.length + gifts.length + lures.length, 0, '크기를 알기 전에는 그리지 않는다');
  assert.deepEqual([...world.watched.values()].flatMap(({ seen }) => seen.map(([, options]) => options)), Array(15).fill({ box: 'device-pixel-content-box' }), '고양이 하나 · 얼굴 셋 · 낚싯대 끝 셋 · 선물 여덟');
  for (const { props } of book.all('canvas')) assert.deepEqual([props.style, props['aria-hidden']], [{ width: '100%', aspectRatio: 1 }, 'true'], '자리의 크기가 그림의 점 수를 따라 커지지 않는다');
  book.measure(225);
  assert.deepEqual(cat, [[225, 225, 0]]);
  assert.deepEqual(faces, [[225, 'a'], [225, 'b'], [225, 'c']]);
  assert.deepEqual(lures, [[225, 0], [225, 1], [225, 2]]);
  assert.deepEqual(gifts, VIEW.gifts.map((count, at) => [225, at, count > 0]));

  const [{ run, every }] = world.timers.values();
  assert.deepEqual([world.timers.size, Math.round(1000 / every)], [1, 11], '움직이는 것은 고양이뿐이다');
  world.clock += 1500; run();
  assert.deepEqual(cat.at(-1), [225, 225, 1.5]);
  assert.equal(faces.length, 3);
  book.document.hidden = true; book.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(world.timers.size, 0, '가려지면 쉰다');
  book.document.hidden = false; book.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(world.timers.size, 1, '다시 보이면 이어 간다');
  book.leave();
  assert.deepEqual([world.timers.size, world.watched.size], [0, 0]);

  const still = await stand('CatBook', { ...NOTHING, view: VIEW, ...paint }, { reduce: true });
  cat.length = 0; still.world.clock += 900; still.measure(150);
  assert.deepEqual([cat, still.world.timers.size], [[[150, 150, 0]], 0], "움직임 '최소'면 처음 장 하나뿐이다");
});

test('낚싯대: 고르면 그 끝을 달고 든다 · 들고 있는 것을 다시 누르면 넣고, 다른 것을 누르면 바꾼다', async () => {
  const told: (number | null)[] = [], book = await stand('CatBook', { ...NOTHING, view: VIEW, onRod: (tip: number | null) => told.push(tip) }), held = () => OFFICE_CAT_TIPS.map(({ name }) => book.button(name).props['aria-pressed']);
  assert.deepEqual(held(), [false, false, false]);
  OFFICE_CAT_TIPS.forEach(({ name }) => book.press(name));
  book.props.view = { ...VIEW, rod: 1 }; book.draw();
  assert.deepEqual(held(), [false, true, false]);
  assert.match(book.text(), /다시 누르면 넣어요/);
  book.press(OFFICE_CAT_TIPS[1].name); book.press(OFFICE_CAT_TIPS[2].name);
  assert.deepEqual(told, [0, 1, 2, null, 2]);
});

test('아기 고양이: 상자를 열기 전에는 그림도 이름도 일기 갈피도 없고, 만난 뒤에는 정대준 아래에 있으며 그 곁으로도 간다', async () => {
  const went: number[] = [], book = await stand('CatBook', { ...NOTHING, view: VIEW, onVisit: (who: number) => went.push(who) }), tabs = () => book.all('button').filter(({ props }) => props.role === 'tab').map(({ text }) => text);
  assert.deepEqual(tabs(), ['지금', '우편']);
  assert.doesNotMatch(book.text(), /정대준주니어|일기/);
  assert.equal(book.world.timers.size, 1);
  book.props.view = { ...VIEW, kitten: '물고기 구경' }; book.draw();
  assert.deepEqual(tabs(), ['지금', '우편', '일기']);
  assert.match(book.text(), /정대준졸림.*정대준주니어물고기 구경/);
  assert.equal(book.world.timers.size, 2, '둘 다 움직인다');
  book.press('정대준 곁으로 가기'); book.press('정대준주니어 곁으로 가기');
  assert.deepEqual(went, [0, 1]);
});

test('갈피: 화살표와 Home · End 로도 넘기고 포커스가 따라가며, 일기는 펼칠 때마다 그때 읽어 온다', async () => {
  let asked = 0;
  const book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, kitten: '낮잠' }, onDiary: () => { asked++; } }), bar = () => book.all('div').find(({ props }) => props.role === 'tablist')!, tabs = () => book.all('button').filter(({ props }) => props.role === 'tab');
  const open = () => { const at = tabs().map(({ props }) => props['aria-selected']), page = book.all('div').find(({ props }) => props.role === 'tabpanel')!, [on] = tabs().filter(({ props }) => props['aria-selected']); assert.deepEqual([tabs().map(({ props }) => props.tabIndex), page.props['aria-labelledby'], page.props.id], [at.map((one) => (one ? 0 : -1)), on.props.id, on.props['aria-controls']]); return on.text; };
  const key = (name: string) => { let kept = 0; bar().props.onKeyDown({ key: name, preventDefault: () => { kept++; }, currentTarget: { querySelectorAll: () => tabs().map(({ node }) => node) } }); book.draw(); return kept; };
  assert.equal(open(), '지금');
  for (const [name, to] of [['ArrowRight', '우편'], ['ArrowRight', '일기'], ['ArrowRight', '지금'], ['ArrowLeft', '일기'], ['Home', '지금'], ['End', '일기'], ['ArrowLeft', '우편']] as const) {
    assert.equal(key(name), 1);
    assert.equal(open(), to, name);
    assert.equal(book.document.activeElement, tabs().find(({ text }) => text === to)!.node, '포커스가 따라간다');
  }
  assert.equal(key('a'), 0, '다른 키는 그대로 지나간다');
  assert.equal(asked, 3);
  book.press('일기');
  assert.equal(asked, 4);
});

test('갈피: 넘겨도 창의 키가 줄지 않고, 낮은 창이면 한눈에 보이는 만큼까지만이다', async () => {
  for (const [room, low] of [[9999, 640], [500, 460]]) {
    const book = await stand('CatBook', { ...NOTHING, view: VIEW }), page = () => book.all('div').find(({ props }) => props.role === 'tabpanel')!;
    book.world.room = room; page().node.offsetHeight = 640;
    assert.equal(page().props.style.minHeight, undefined);
    book.press('우편');
    assert.equal(page().props.style.minHeight, low);
  }
});

test('우편: 받는 사람과 글이 있어야 맡기고, 까닭은 그 자리에 적힌다 · 띄어쓰기는 다듬어 센다 · 쓴 것은 바로바로 적어 둔다', async () => {
  const sent: object[] = [], kept: any[] = [];
  let answer = '';
  const book = await stand('CatBook', { ...NOTHING, view: VIEW, onSend: async (draft: object) => { sent.push(draft); return answer; }, onDraft: (draft: object) => kept.push(draft) });
  const says = () => book.all('p').find(({ props }) => props.role === 'alert')?.text ?? '', type = (value: string) => { book.all('textarea')[0].props.onChange({ currentTarget: { value } }); book.draw(); };
  const pick = (at: number) => { book.all('input')[at].props.onChange({}); book.draw(); };
  book.press('우편');
  assert.deepEqual(book.all('label').slice(0, 2).map(({ text }) => text), ['가온', '다솜']);
  book.press('정대준에게 맡기기');
  assert.equal(says(), '누구에게 보낼지 골라 주세요.');
  pick(1);
  assert.equal(says(), '', '고치면 까닭이 사라진다');
  book.press('정대준에게 맡기기');
  assert.equal(says(), '쪽지에 적을 말을 써 주세요.');
  type('  점심   뭐예요?\n'); pick(2 + 3);
  assert.deepEqual(kept.at(-1), { to: 'c', text: '  점심   뭐예요?\n', color: 'blue' });
  assert.match(book.text(), /7\/80|8\/80/);
  answer = '이 책상에는 쪽지를 6장까지 붙일 수 있어요.';
  book.button('정대준에게 맡기기').props.onClick(); book.draw();
  assert.equal(book.button('맡기는 중…').props['aria-disabled'], true);
  assert.equal(book.all('textarea')[0].props.readOnly, true);
  book.button('맡기는 중…').props.onClick();
  await book.settle();
  assert.deepEqual(sent, [{ to: 'c', text: '점심 뭐예요?', color: 'blue' }], '두 번 눌러도 한 번만 맡긴다');
  assert.equal(says(), answer, '서버가 적어 준 까닭 그대로');
  assert.equal(book.all('textarea')[0].props.value, '  점심   뭐예요?\n', '쓴 글은 남아 있다');
});

test('우편: 여든 자를 넘으면 맡길 수 없다 · Enter 로 맡기고, 한글을 조합하는 Enter 는 아니다', async () => {
  const sent: any[] = [], book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, post: { ...VIEW.post, draft: { to: 'a', text: '가'.repeat(81), color: 'pink' } } }, onSend: async (draft: object) => { sent.push(draft); return ''; } });
  const enter = (isComposing: boolean) => { let kept = 0; book.all('textarea')[0].props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing }, preventDefault: () => { kept++; } }); return kept; };
  book.press('우편');
  assert.equal(book.all('small').find(({ text }) => text === '81/80')?.props['data-over'], true);
  assert.equal(book.button('정대준에게 맡기기').props['aria-disabled'], true);
  book.press('정대준에게 맡기기'); enter(false);
  assert.deepEqual(sent, []);
  book.all('textarea')[0].props.onChange({ currentTarget: { value: '가'.repeat(80) } }); book.draw();
  assert.equal(enter(true), 0);
  assert.deepEqual(sent, []);
  assert.equal(enter(false), 1, '줄이 바뀌지 않는다');
  await book.settle();
  assert.equal(sent.length, 1);
});

test('우편: 기다리는 고양이는 적은 것이 있으면 들여다보고, 맡긴 뒤에는 누구에게 가는지와 되돌려 받기가 있다', async () => {
  const waits: boolean[] = [], ways: string[] = [], take: string[] = ['지금은 돌려받지 못했어요.'];
  const book = await stand('CatBook', { ...NOTHING, view: VIEW, paintWait: (_: unknown, __: number, reads: boolean) => waits.push(reads), paintPost: (_: unknown, __: number, color: string) => ways.push(color), onTake: async () => take.shift() ?? '' });
  book.press('우편'); book.measure(120);
  assert.equal(waits.at(-1), false);
  book.all('textarea')[0].props.onChange({ currentTarget: { value: '안녕' } }); book.draw();
  assert.equal(waits.at(-1), true);
  const mine = { name: '다솜', text: '점심 뭐예요?', color: 'green', ago: 0 }, show = (post: object) => { book.props.view = { ...VIEW, post: { ...VIEW.post, ...post } }; book.draw(); };
  show({ mine });
  assert.match(book.text(), /다솜 님에게 가는 중방금 맡겼어요\. 가는 길에 세수하고 자느라 10분에서 40분쯤 걸려요\.점심 뭐예요\?/);
  assert.equal(book.all('textarea').length, 0, '한 번에 한 장이다');
  book.measure(120);
  assert.equal(ways.at(-1), 'green');
  show({ mine: { ...mine, ago: 12 }, others: 2 });
  assert.match(book.text(), /맡긴 지 12분 됐어요\..*다른 쪽지 2장도 함께 물고 있어요\./);
  book.press('되돌려 받기'); await book.settle();
  assert.match(book.text(), /지금은 돌려받지 못했어요\./);
});

test('우편: 읽는 중 · 아직 쓸 수 없음 · 받을 사람이 없음을 저마다 그렇게 적는다', async () => {
  const said = async (post: object) => { const book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, post: { ...VIEW.post, ...post } } }); book.press('우편'); return book.all('p').map(({ text }) => text).join(' '); };
  assert.equal(await said({ state: 'loading' }), '맡긴 쪽지가 있는지 보고 있어요…');
  assert.equal(await said({ state: 'off' }), '지금은 쪽지를 맡길 수 없어요. 잠시 뒤에 다시 열어 주세요.');
  assert.match(await said({ people: [] }), /^쪽지를 받을 동료가 아직 없어요\./);
});

const PAGES = [
  { day: '2026-12-22', title: '12월 22일 주니어 일기', lines: ['배한솔 님이 상자를 열었다. 내가 있었다.'], done: true },
  { day: '2026-12-23', title: '12월 23일 주니어 일기', lines: ['정대준이 쪽지를 세 장 배달했다. 가는 길에 세수도 했다.', '나는 아니다.'], done: true },
  { day: '2026-12-24', title: '12월 24일 주니어 일기', lines: ['꼬리를 또 봤다.'], done: false },
];

test('일기: 마지막 쪽부터 펴고 앞뒤로 넘기며, 글은 한 글자씩 놓아도 통째로 읽힌다 · 다 쓴 날에만 발도장이 찍힌다', async () => {
  const book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, kitten: '낮잠', diary: { state: 'ready', pages: PAGES } } }), read = () => book.all('span').filter(({ props }) => props.className === 'sr-only').map(({ text }) => text);
  const shown = () => book.all('span').filter(({ props }) => props['aria-hidden'] === 'true').map(({ text }) => text), sheet = () => book.all('article')[0], ends = () => [book.button('앞 장').props['aria-disabled'], book.button('다음 장').props['aria-disabled']];
  book.press('일기');
  assert.deepEqual(read(), [PAGES[2].title, ...PAGES[2].lines]);
  assert.deepEqual([ends(), sheet().text.includes('아직 쓰는 중'), book.all('svg').some(({ props }) => props.className === 'office-cat-stamp')], [[false, true], true, false]);
  book.press('다음 장');
  assert.deepEqual(read(), [PAGES[2].title, ...PAGES[2].lines], '마지막 쪽에서 더 넘어가지 않는다');
  book.press('앞 장');
  assert.deepEqual(read(), [PAGES[1].title, ...PAGES[1].lines]);
  assert.deepEqual(shown(), read(), '놓인 글자를 이으면 같은 글이다');
  assert.deepEqual([ends(), sheet().text.includes('아직 쓰는 중'), book.all('svg').some(({ props }) => props.className === 'office-cat-stamp')], [[false, false], false, true]);
  assert.deepEqual(book.all('span').filter(({ props }) => props.className === 'office-cat-pair').map(({ text }) => text), ['주니어 일기', '세수도 했다.', '나는 아니다.'.slice(-6)].slice(0, 2), '짧은 끝 낱말은 앞 낱말과 묶인다');
  book.press('앞 장'); book.press('앞 장');
  assert.deepEqual([read()[0], ends(), book.text().includes('1 / 3')], [PAGES[0].title, [true, false], true]);
});

test('일기: 수첩을 열고 처음 펼친 쪽만 한 글자씩 적히고, 그동안 아기 고양이는 쓰고 있다 · 넘긴 쪽 · 다시 펼친 것 · 움직임 최소는 바로 다 적혀 있다', async () => {
  const wrote: number[] = [], view = { ...VIEW, kitten: '낮잠', diary: { state: 'ready', pages: PAGES } }, given = { ...NOTHING, view, paintWriter: (_: unknown, __: number, writing: number) => wrote.push(writing) };
  const book = await stand('CatBook', given), fresh = () => book.all('article')[0].props['data-fresh'];
  book.press('일기'); book.measure(116);
  assert.equal(fresh(), true);
  assert.ok(wrote.at(-1)! > 0.5 && wrote.at(-1)! < 4, `${wrote.at(-1)}`);
  const order = book.all('span').map(({ props }) => props.style?.['--n']).filter((n) => n !== undefined);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), '차례대로 적힌다');
  book.press('앞 장'); book.measure(116);
  assert.deepEqual([fresh(), wrote.at(-1)], [undefined, 0]);
  book.press('지금'); book.press('일기'); book.measure(116);
  assert.deepEqual([fresh(), wrote.at(-1)], [undefined, 0], '수첩을 닫지 않고 다시 펼친 일기');
  const still = await stand('CatBook', given, { reduce: true });
  still.press('일기');
  assert.equal(still.all('article')[0].props['data-fresh'], undefined);
});

test('일기: 읽는 중과 펼 수 없음을 그렇게 적는다', async () => {
  const said = async (diary: object) => { const book = await stand('CatBook', { ...NOTHING, view: { ...VIEW, kitten: '낮잠', diary } }); book.press('일기'); return book.all('p').map(({ text }) => text); };
  assert.deepEqual(await said({ state: 'loading', pages: [] }), ['일기장을 가져오고 있어요…']);
  assert.deepEqual(await said({ state: 'off', pages: [] }), ['지금은 일기장을 펼 수 없어요. 잠시 뒤에 다시 열어 주세요.']);
});

test('이름표: 이름과 도움말 · 누르면 수첩 · 마우스가 올라 있는 채로 사라지면 떠났다고 알린다', async () => {
  const { CatTag } = await load('CatTag'), tag = (hint?: string) => renderToStaticMarkup(React.createElement(CatTag, { name: '정대준', hint, onOpen() {}, onHover() {} }));
  assert.equal(tag(), '<button type="button" class="office-cat-tag" aria-label="정대준 수첩 열기"><span><b>정대준</b></span></button>');
  assert.match(tag('누르면 쓰다듬기'), /<b>정대준<\/b><small>누르면 쓰다듬기<\/small>/);
  for (const [over, after] of [[true, [true, false]], [false, [true, false]]] as const) {
    const done: unknown[] = [], one = await stand('CatTag', { name: '정대준', onOpen: () => done.push('수첩'), onHover: (now: boolean) => done.push(now) }), { props, node } = one.all('button')[0];
    let held = 0;
    props.onMouseDown({ preventDefault: () => { held += 1; } });
    assert.equal(held, 1, '누르는 순간 포커스가 무대에서 옮겨 가지 않는다');
    props.onClick();
    assert.deepEqual(done.splice(0), ['수첩']);
    props.onPointerEnter();
    if (!over) props.onPointerLeave();
    one.leave();
    assert.deepEqual(done, after, over ? '올라 있는 채로 사라졌다' : '이미 떠났으면 다시 알리지 않는다');
    assert.equal(one.held.current, node, '부르는 쪽이 ref 로 단추를 받아 옮긴다');
  }
});

// ─── 모양 ───

const sheet = postcss.parse(readFileSync('src/features/office/cat/ui/office-cat.css', 'utf8'));
const inMedia = (node: any): boolean => !!node.parent && ((node.parent.type === 'atrule' && node.parent.name === 'media') || inMedia(node.parent));

test('모양: 밝은 화면의 규칙은 [data-color-mode="light"] 로 시작하고, 색은 토큰이다(예외는 고양이 뒤의 벽 · 바닥과 하트, 종이인 일기장)', () => {
  const light: string[] = [], painted = new Set<string>();
  sheet.walkRules((rule) => { if (rule.selector.includes('data-color-mode')) light.push(...rule.selectors); });
  assert.ok(light.some((one) => one.includes('.office-cat-gifts')) && light.some((one) => one.includes('.office-cat-tag')));
  for (const selector of light) assert.ok(selector.startsWith('[data-color-mode="light"] '), selector);
  sheet.walkDecls(({ prop, value }) => {
    for (const hex of value.match(/#[0-9a-f]{3,8}\b/gi) ?? []) painted.add(hex);
    assert.doesNotMatch(value.replace(/rgb\(var\(--color-[a-z-]+\)(?: \/ [\d.]+)?\)/g, ''), /rgba?\(|hsla?\(|\b(?:white|black)\b/, `${prop}: ${value}`);
  });
  const paper = ['#0000', '#2b2130', '#3b3446', '#5a48d8', '#7b7385', '#c4485a', '#c9d7ea', '#e9a3a0', '#e9e2cf', '#f8f4e7'];
  assert.deepEqual([...painted].sort(), ['#7c2338', '#b99f74', '#cbb58e', '#ff6b81', '#ffb3bf', ...paper].sort());
  sheet.walkDecls(({ value, parent }) => { if (paper.some((one) => value.includes(one))) assert.match((parent as postcss.Rule).selector, /^\.office-cat-(?:sheet|stamp)/, '일기장 밖에서는 토큰이다'); });
});

test('모양: 빛나는 테두리 · 기울임체 · 뒤 흐림 · 계속 도는 장식이 없고, 움직이는 것은 transform 과 opacity 뿐이며 동작 줄이기에서 멈춘다', () => {
  const moving = new Set<string>(), stopped = new Set<string>();
  sheet.walkDecls((decl) => {
    const { prop, value } = decl, rule = decl.parent as postcss.Rule, says = `${rule.selector} { ${prop}:${value} }`;
    assert.doesNotMatch(prop, /^(?:font-style|text-shadow|filter|backdrop-filter|border-image.*)$/, says);
    if (prop === 'box-shadow') assert.match(value, /^0 0 0 \d+px /, `${says} — 번지는 그림자가 아니라 바탕색 테다`);
    if (/^border|^outline/.test(prop)) assert.doesNotMatch(value, /gradient/, says);
    if (prop !== 'transition' && prop !== 'animation') return;
    if (inMedia(rule)) { if (value === 'none') rule.selectors.forEach((one) => stopped.add(one)); return; }
    rule.selectors.forEach((one) => moving.add(one));
    if (prop === 'transition') for (const part of value.split(/,\s*(?![^(]*\))/)) assert.match(part, /^(?:transform|opacity) var\(--motion-(?:fast|base|slow)\) var\(--ease-/, says);
    // 한 번씩만 움직이고 멈춘다: 펼치기 · 낚싯대 끝의 까딱임 · 일기장 넘기기 · 글자 하나 · 발도장.
    else { assert.match(value, /^office-cat-(?:open|dangle|turn|ink|stamp) /, says); assert.doesNotMatch(value, /infinite|alternate/, says); }
  });
  sheet.walkAtRules('keyframes', (frames) => frames.walkDecls(({ prop }) => assert.match(prop, /^(?:transform|opacity)$/)));
  assert.deepEqual([...stopped].sort(), [...moving].sort());
});

test('이름표의 자리: 부르는 쪽이 transform 으로 옮기므로 CSS 는 translate 로만 가운데 아래를 맞추고, 움직임을 걸지 않는다', () => {
  const given: Record<string, string> = {};
  sheet.walkRules(/office-cat-tag/, (rule) => { if (/office-cat-tag$/.test(rule.selector)) rule.walkDecls(({ prop, value }) => { given[prop] = value; }); });
  assert.deepEqual([given.position, given.left, given.top, given.translate, given['pointer-events']], ['absolute', '0', '0', '-50% -100%', 'auto']);
  assert.deepEqual(['transform', 'transition', 'animation'].filter((prop) => prop in given), []);
});
