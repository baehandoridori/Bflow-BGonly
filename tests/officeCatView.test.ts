/**
 * What the cat leans on outside the stage (cat/catHome.ts): the server's clock and memory, when it is asked and when it is told, what this computer
 * remembers by itself, and that the cat lives on when nothing answers. And the hook that puts it all on the screen (cat/useOfficeCat.tsx).
 */
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CatHome } from '../src/features/office/cat/catHome.ts';
import type { CatHomeBridge } from '../src/features/office/cat/catHome.ts';
import type { OfficeCatState } from '../src/features/office/cat/render/OfficeCat.ts';
import { OFFICE_CAT_NAME, OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import type { OfficeCatDiary, OfficeCatDone, OfficeCatMail, OfficeCatRead, OfficeCatTune } from '../src/shared/officeCat.ts';
import type { OfficeAnswer } from '../src/shared/officeTogether.ts';

const NOON = Date.UTC(2026, 11, 23, 3);
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const no = { ok: false, why: 'offline', message: '' } as const;

/** A home with a server that may be down, on a clock the test moves. `kitten`: the server and the program know of the third turn (the kitten, the post, the diary). */
function home(t: TestContext, { shelf = new Map<string, string>(), ahead = 0, bridge = true, kitten = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOON + ahead });
  let perf = 1_000;
  t.mock.method(performance, 'now', () => perf);
  const server = {
    down: false, late: 0, asked: [] as string[], done: [] as OfficeCatDone[], tune: [1, 2, 3, 4] as OfficeCatTune, used: 2, now: () => NOON + perf - 1_000,
    met: null as number | null, mail: [] as OfficeCatMail[], no: '', diary: { now: NOON, since: '2026-12-20', days: [['2026-12-21', 'dig', 2, 'a', null]] } as OfficeCatDiary,
  };
  /** Half of `late` is the way there, half the way back. */
  const answer = <T>(what: string, value: () => T): Promise<OfficeAnswer<T>> => {
    server.asked.push(what);
    perf += server.late / 2;
    const said: OfficeAnswer<T> = server.down ? no : { ok: true, value: value() };
    perf += server.late / 2;
    return Promise.resolve(said);
  };
  const me = () => ({ points: 30, warm: 4, today: [1, 0, 0, 0], gifts: [0, 0, 0, 0, 0, 0, 0, 0], ...(kitten ? { met: server.met } : {}) });
  const to: CatHomeBridge = {
    read: () => answer('read', (): OfficeCatRead => ({ now: server.now(), me: me(), best: 9, top: [{ id: 'b', warm: 9 }, { id: 'a', warm: 4 }], used: server.used, usedAt: NOON - 60_000, spilled: 11, tune: server.tune, ...(kitten ? { mail: server.mail.slice() } : {}) })),
    add: (done) => answer('add', () => { server.done.push(done); if (done.met) server.met ??= server.now(); return me(); }),
    mess: (rows) => answer('mess', () => ({ ok: rows.length > 0, n: rows.length })),
    tune: (tune) => answer('tune', () => { server.tune = tune; return { ok: true as const, tune }; }),
    ...(kitten ? {
      mail: (to, text, color) => {
        if (server.no) { server.asked.push('mail'); return Promise.resolve({ ok: false, why: 'refused', message: server.no } as const); }
        return answer('mail', () => {
          server.mail = server.mail.filter((one) => one.text === undefined);
          if (to === null || text === null || color === null) return { mail: null };
          const mail = { to, text, color, due: server.now() + 600_000, at: server.now() };
          server.mail.push(mail);
          return { mail };
        });
      },
      post: (to) => answer('post', () => { const had = server.mail.length; server.mail = server.mail.filter((one) => one.to !== to); return { n: had - server.mail.length }; }),
      diary: () => answer('diary', () => server.diary),
    } satisfies Partial<CatHomeBridge> : {}),
  };
  const cat = new CatHome('a', bridge ? to : null, { getItem: (key) => shelf.get(key) ?? null, setItem: (key, value) => { shelf.set(key, value); } });
  const given: OfficeCatState[] = [], tuned: OfficeCatTune[] = [], stage = { setCat: (state: OfficeCatState) => { given.push(state); }, tuneCat: (tune: OfficeCatTune) => { tuned.push(tune); } };
  /** Time goes by for the timers, the clock on the wall and the browser's own at once. */
  const pass = async (ms: number) => { perf += ms; t.mock.timers.tick(ms); await settle(); };
  return { cat, server, stage, given, tuned, shelf, pass };
}

test('the stage gets what is known right away, and again once the server has answered; the clock is then the server’s', async (t) => {
  // this computer runs three minutes ahead
  const { cat, server, stage, given } = home(t, { ahead: 180_000 });
  assert.equal(cat.now(), NOON + 180_000);
  cat.attach(stage);
  assert.deepEqual(given, [{ tune: OFFICE_CAT_TUNE, used: 0, usedAt: null, spilled: 0 }]);
  await settle();
  assert.deepEqual(given[1], { tune: [1, 2, 3, 4], used: 2, usedAt: NOON - 60_000, spilled: 11 });
  assert.equal(cat.now(), server.now());
  assert.deepEqual([cat.bond().stage, cat.memory.state, cat.memory.top.map(({ id }) => id)], [3, 'ready', ['b', 'a']]);
});

test('an answer that took long says less about the clock: only what cannot be the way there and back is put right', async (t) => {
  const { cat, server, stage, pass } = home(t, { ahead: 300 });
  server.late = 900;
  cat.attach(stage); await settle();
  assert.equal(cat.now() - server.now(), 300, 'within half the time it took');
  server.late = 100;
  await pass(20_000);
  await cat.read();
  assert.ok(Math.abs(cat.now() - server.now()) <= 50);
});

test('it is asked when a stage stands or the channel is back, not twice for one arrival; the notebook always asks', async (t) => {
  const { cat, server, stage, pass } = home(t), reads = () => server.asked.filter((what) => what === 'read').length;
  cat.attach(stage); cat.catchUp(); await settle();
  assert.equal(reads(), 1);
  await pass(10_000); cat.catchUp();
  assert.equal(reads(), 1);
  await pass(10_000); cat.catchUp(); await settle();
  assert.equal(reads(), 2);
  void cat.read(); await settle();
  assert.equal(reads(), 3);
  // nothing asks by itself
  await pass(3_600_000);
  assert.equal(reads(), 3);
});

test('what I did is told once a minute, or at once when the office is left; unsaid things wait for a server that answers', async (t) => {
  const { cat, server, stage, pass } = home(t);
  cat.attach(stage); await settle();
  cat.earn('pet'); cat.earn('pet'); cat.earn('call');
  await pass(30_000);
  assert.deepEqual(server.done, []);
  cat.earn('pet');
  await pass(30_000);
  assert.deepEqual(server.done, [{ pet: 3, call: 1, lap: 0, got: [] }]);
  // nothing new, nothing told
  await pass(600_000); await cat.flush();
  assert.equal(server.done.length, 1);

  cat.earn('gift', 5); await cat.flush();
  assert.deepEqual(server.done[1], { pet: 0, call: 0, lap: 0, got: [5] });
  server.down = true;
  cat.earn('pet'); await cat.flush();
  assert.equal(server.done.length, 2);
  server.down = false;
  await cat.flush();
  assert.equal(server.done[2]?.pet, 1);
});

test('nobody answers: the cat lives by this computer’s clock, and only its memory is off', async (t) => {
  const { cat, server, stage, given } = home(t);
  server.down = true;
  cat.attach(stage); await settle();
  assert.equal(given.length, 1);
  assert.equal(cat.memory.state, 'off');
  assert.equal(cat.now(), NOON);
  assert.equal(await cat.mess([{ o: 'b', k: 'mug', x: 0, z: 4, ax: 1, az: 1 }], null, null), null);
  assert.equal(await cat.retune([0, 0, 0, 0]), false);
});

test('an app from before the cat has no way to the server: the same', async (t) => {
  const { cat, stage, given } = home(t, { bridge: false });
  cat.attach(stage); await settle();
  assert.deepEqual([given.length, cat.memory.state, await cat.mess([], 1, 2)], [1, 'off', null]);
  await cat.flush();
});

test('how often: told to all only after the server took it, and a new stage gets the new one', async (t) => {
  const { cat, server, stage, given, tuned } = home(t);
  cat.attach(stage); await settle();
  assert.equal(await cat.retune([4, 0, 1, 2]), true);
  assert.deepEqual(tuned, [[4, 0, 1, 2]]);
  server.down = true;
  assert.equal(await cat.retune([0, 0, 0, 0]), false);
  assert.equal(tuned.length, 1);
  cat.attach(null); cat.attach(stage);
  assert.deepEqual(given.at(-1)?.tune, [4, 0, 1, 2]);
});

test('a small memory of this computer: per account, and for this visit even where nothing can be kept', (t) => {
  const { cat, shelf } = home(t);
  assert.equal(cat.recall('greet'), null);
  cat.keep('greet', '7');
  assert.deepEqual([cat.recall('greet'), [...shelf]], ['7', [['bflow.officeCat.a.greet', '7']]]);
  const full = new CatHome('a', null, { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); } });
  assert.equal(full.recall('greet'), null);
  full.keep('greet', '8');
  assert.equal(full.recall('greet'), '8');
});

test('its voice is heard until this computer turns it off, and stays off after the office is opened again', (t) => {
  const { cat, shelf } = home(t), open = () => new CatHome('a', null, { getItem: (key) => shelf.get(key) ?? null, setItem: (key, value) => { shelf.set(key, value); } });
  assert.equal(cat.loud, true);
  cat.setLoud(false);
  assert.deepEqual([cat.loud, open().loud, shelf.get('bflow.officeCat.a.sound')], [false, false, '0']);
  cat.setLoud(true);
  assert.equal(open().loud, true);
});

test('the name and the words over their heads are told as they come, move and go: one name for both, a word for each', (t) => {
  const { cat } = home(t), seen: unknown[] = [];
  cat.onMark = () => { seen.push([cat.label && [cat.label.who, cat.label.at.x], ...cat.words.map((one) => one?.text ?? null)]); };
  cat.tag({ x: 4, y: 5 }, 0); cat.say('까까깍', { x: 6, y: 7 }, 0); cat.say('삐약.', { x: 8, y: 7 }, 1); cat.tag({ x: 9, y: 5 }, 1); cat.tag(null, 1); cat.say(null, null, 0); cat.say(null, null, 1);
  assert.deepEqual(seen, [[[0, 4], null, null], [[0, 4], '까까깍', null], [[0, 4], '까까깍', '삐약.'], [[1, 9], '까까깍', '삐약.'], [null, '까까깍', '삐약.'], [null, null, '삐약.'], [null, null, null]]);
});

test('the kitten’s box stands only where the server says that it was never opened; once opened it is met here also without the server', async (t) => {
  const shelf = new Map<string, string>(), { cat, server, stage, pass } = home(t, { shelf, kitten: true }), seen = () => [cat.met(), cat.parcel()];
  assert.deepEqual(seen(), [false, false], 'nothing is known yet');
  server.down = true; cat.attach(stage); await settle();
  assert.deepEqual(seen(), [false, false], 'no answer: whether it was opened is not known, so there is no box');
  server.down = false; void cat.read(); await settle();
  assert.deepEqual(seen(), [false, true]);
  cat.meet();
  assert.deepEqual(seen(), [true, false]);
  await pass(60_000);
  assert.deepEqual(server.done, [{ pet: 0, call: 0, lap: 0, got: [], met: true }], 'told once');
  assert.ok(server.met);
  assert.equal(shelf.get('bflow.officeCat.a.met'), '1');

  const later = new CatHome('a', null, { getItem: (key) => shelf.get(key) ?? null, setItem: (key, value) => { shelf.set(key, value); } });
  assert.deepEqual([later.met(), later.parcel()], [true, false], 'the server is away: the kitten is there all the same');
});

test('one side knows of the kitten and the other does not: it is told', async (t) => {
  // met on this computer, but the office was closed before that was written down
  const mine = home(t, { shelf: new Map([['bflow.officeCat.a.met', '1']]), kitten: true });
  mine.cat.attach(mine.stage); await settle();
  assert.deepEqual([mine.cat.met(), mine.cat.parcel()], [true, false]);
  await mine.pass(60_000);
  assert.equal(mine.server.done[0]?.met, true);
  t.mock.timers.reset(); t.mock.restoreAll();
  // met on my other computer
  const other = home(t, { kitten: true });
  other.server.met = NOON - 9_000;
  other.cat.attach(other.stage); await settle();
  assert.deepEqual([other.cat.met(), other.cat.parcel(), other.shelf.get('bflow.officeCat.a.met')], [true, false, '1']);
  await other.pass(60_000);
  assert.deepEqual(other.server.done, [], 'nothing to tell');
});

test('a server from before the kitten: no box, no kitten, no post, no diary — and the cat as ever', async (t) => {
  const { cat, stage, given } = home(t);
  cat.attach(stage); await settle();
  assert.deepEqual([cat.met(), cat.parcel(), cat.letters, 'mail' in given[1]], [false, false, null, false]);
  assert.equal(await cat.diary(), null);
  assert.deepEqual(await cat.give('b', '안녕', 'pink'), { problem: '지금은 서버에 닿지 않아요. 잠시 뒤에 다시 해 주세요.' });
  assert.equal(await cat.post('b'), false);
});

test('a letter: refused, the server’s own words come back and nothing changes; taken, the cat has it at once; delivered or given back it is gone', async (t) => {
  const { cat, server, stage, given } = home(t, { kitten: true });
  assert.equal(cat.letters, null, 'not known before the server was read');
  server.mail = [{ to: 'c', color: 'green', due: NOON + 60_000 }];
  cat.attach(stage); await settle();
  assert.deepEqual([cat.letters?.map(({ to }) => to), given[1].mail?.length], [['c'], 1]);

  server.no = '이 책상에는 쪽지를 6장까지 붙일 수 있어요.';
  assert.deepEqual(await cat.give('b', '안녕', 'pink'), { problem: server.no });
  assert.equal(cat.letters?.length, 1);
  server.no = ''; server.down = true;
  assert.deepEqual(await cat.give('b', '안녕', 'pink'), { problem: '지금은 서버에 닿지 않아요. 잠시 뒤에 다시 해 주세요.' });
  server.down = false;
  const said = await cat.give('b', '안녕', 'pink');
  assert.ok('mail' in said && said.mail.to === 'b' && said.mail.text === '안녕');
  assert.deepEqual(cat.letters?.map(({ to, text }) => [to, text]), [['c', undefined], ['b', '안녕']]);

  server.down = true;
  assert.match(await cat.takeBack() ?? '', /서버에 닿지 않아요/);
  assert.equal(cat.letters?.length, 2, 'not given back, it is still there');
  server.down = false;
  assert.equal(await cat.takeBack(), null);
  assert.deepEqual(cat.letters?.map(({ to }) => to), ['c']);

  // someone else's computer put it on the desk
  cat.arrived('c');
  assert.deepEqual(cat.letters, []);
  await cat.give('b', '또 안녕', 'blue');
  cat.arrived('b');
  assert.equal(cat.letters?.length, 1, 'its time has not come: another letter for the same desk was meant');
});

test('this computer delivers: the server is told once, and says whether it went', async (t) => {
  const { cat, server, stage } = home(t, { kitten: true });
  server.mail = [{ to: 'c', color: 'green', due: NOON }];
  cat.attach(stage); await settle();
  server.down = true;
  assert.equal(await cat.post('c'), false);
  assert.equal(cat.letters?.length, 1);
  server.down = false;
  assert.equal(await cat.post('c'), true);
  assert.deepEqual([cat.letters, server.mail], [[], []]);
});

test('the diary: what was done here and not told yet is told first; nothing of it costs a call before that', async (t) => {
  const { cat, server, stage } = home(t, { kitten: true });
  cat.attach(stage); await settle();
  cat.did('dig'); cat.did('dig'); cat.did('heli', 3); cat.did('heli', 2);
  assert.ok(!server.asked.includes('add'));
  const read = await cat.diary();
  assert.deepEqual(server.asked.slice(-2), ['add', 'diary']);
  assert.deepEqual(server.done[0].did, { dig: 2, heli: 3 });
  assert.deepEqual(read, server.diary);
  server.down = true;
  assert.equal(await cat.diary(), null);
});

// ─── the hook ───

const require = createRequire(import.meta.url);
const bundled = build({
  entryPoints: ['src/features/office/cat/useOfficeCat.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
  loader: { '.css': 'empty' }, alias: { '@': './src' }, define: { 'import.meta.env.DEV': 'false' }, logLevel: 'silent',
}).then((result) => result.outputFiles[0].text);
async function shown(options: Record<string, unknown> = {}) {
  const module = { exports: {} as Record<string, any> }, window = { electronAPI: {}, localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  // on the server React complains about useLayoutEffect; nothing is laid out here
  const react = { ...React, useLayoutEffect: () => undefined };
  new Function('require', 'module', 'exports', 'window', await bundled)((id: string) => (id === 'react' ? react : require(id)), module, module.exports, window);
  let hook: any = null;
  const Office = () => {
    hook = module.exports.useOfficeCat({ me: 'a', owner: false, shown: true, open: false, onOpen() {}, onClose() {}, mates: [], nameOf: () => '', artOf: () => null, say() {}, ...options });
    return React.createElement(React.Fragment, null, hook.marks, hook.panel);
  };
  const html = renderToStaticMarkup(React.createElement(Office));
  return { hook, html, words: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
}

test('closed there is only the layer for its name; open there is the notebook, also while no stage stands', async () => {
  const shut = await shown();
  assert.equal(shut.html, '<div class="office-cat-marks"></div>');
  const { words, html } = await shown({ open: true });
  assert.match(words, /고양이 수첩/);
  assert.ok(words.includes(OFFICE_CAT_NAME) && words.includes('어디 있는지 보이지 않아요'), words);
  assert.ok(!html.includes('type="range"') && !words.includes('얼마나 자주'), 'how often is only for the owner');
  assert.doesNotMatch(words, /주니어|일기/, 'nothing tells of the kitten before its box was opened');
});

test('the office takes from the hook what must not change while the account is the same, and hands it on', () => {
  const view = readFileSync('src/features/office/OfficeView.tsx', 'utf8').replace(/\r\n/g, '\n'), hook = readFileSync('src/features/office/cat/useOfficeCat.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(hook, /const \{ home, \.\.\.parts \} = useMemo\([\s\S]+?\}, \[me\]\);/);
  assert.match(view, /\.\.\.guestOptions, \.\.\.catOptions,/);
  assert.match(view, /attachCat\(stage\);\n    return \(\) => \{\n      attachCat\(null\);/);
  assert.match(view, /onJoined: cat\.joined/);
  // letters go to those who may come into the office, not to everyone with a desk
  assert.match(view, /useOfficeCat\(\{[^}]*mates: members,/);
  assert.match(hook, /people: mates\.filter\(/);
  // the picture of the cat is on the owner's stage and on everyone's: no other gate than the office's own
  assert.doesNotMatch(hook, /canAccess|featureFlag|@supabase/);
  assert.doesNotMatch(hook + readFileSync('src/features/office/cat/catHome.ts', 'utf8'), /setInterval\((?!again, GLANCE)/);
});
