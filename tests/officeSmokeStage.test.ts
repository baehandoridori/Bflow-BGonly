// 담배: 진짜 무대를 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 무는 키와 문, 서로 알리는 것, 새로 온 사람, 들리면 꺼지는 것을 본다.
// 박자와 연기의 계산은 tests/officeSmoke.test.ts 가, 그림은 앱 엔진의 화면 밖 창이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';
import type { OfficeMember, OfficeStageOptions } from '../src/features/office/render/OfficeStage.ts';

const member = (id: string, name: string): OfficeMember => ({ id, name, desk: null, avatar: null });
const TEAM = [member('u1', '배한솔'), member('u2', '장삐쭈'), member('u3', '허혜원')];
interface Side { run: OfficeStageRun; said: OfficeLiveDeed[]; on: boolean[] }
async function side(u: string, at: [number, number, 'D' | 'U' | 'L' | 'R'], more: Partial<OfficeStageOptions> = {}): Promise<Side> {
  const said: OfficeLiveDeed[] = [], on: boolean[] = [];
  const run = await runOfficeStage({ myId: u, members: TEAM, onDeed: (deed) => said.push(deed), onSmoke: (now) => on.push(now), ...more }, DEFAULT_OFFICE_LAYOUT);
  run.dev.place(...at); run.frames(2);
  return { run, said, on };
}
const here = (...people: Array<[s: string, u: string, x: number, z: number]>): OfficeLiveEvent => ({ t: 'here', people: people.map(([s, u, x, z]) => ({ s: s.padEnd(8, '0'), u, at: { v: 1, x, z, k: 's', d: 'R' }, j: 1 })) });
const smoke = (t: number): OfficeLiveDeed => ({ v: 1, k: 'k', t });
const tell = (one: Side, ...events: OfficeLiveEvent[]) => { for (const event of events) one.run.stage.applyLive(event); one.run.frames(1); };
const press = (one: Side, code: string, more = {}) => one.run.key('keydown', { code, ...more });
const stats = (one: Side) => one.run.dev.stats();
const bubbles = (one: Side) => one.run.texts('office-person-say').filter(({ shown }) => shown).map(({ text }) => text);

test('C lights it and C puts it out, told once each way; walking goes on; a key held, with Ctrl, typed or pressed while decorating is none of it', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  for (const more of [{ ctrlKey: true }, { metaKey: true }]) assert.equal(press(me, 'KeyC', more).defaultPrevented, false);
  assert.deepEqual([me.said, me.run.asks()], [[], false]);
  assert.equal(press(me, 'KeyC').defaultPrevented, true);
  press(me, 'KeyC', { repeat: true });
  me.run.frames(30);
  assert.deepEqual([me.said, me.on, stats(me).smoke.mine], [[smoke(40)], [true], true]);
  // lighting up does not take the hands or the feet
  const from = stats(me).me.x;
  press(me, 'KeyD'); me.run.frames(30); me.run.key('keyup', { code: 'KeyD' });
  assert.ok(stats(me).me.x > from + 1);
  assert.equal(me.run.dev.fart(), true);
  me.run.frames(60);
  press(me, 'KeyC');
  assert.deepEqual([me.said.filter(({ k }) => k === 'k'), me.on], [[smoke(40), smoke(0)], [true, false]]);
  me.run.frames(120);
  assert.equal(stats(me).smoke.mine, false);
  // not while decorating (what is lit burns on), not while a board is open
  me.said.length = 0;
  me.run.deco.setOn(true); press(me, 'KeyC'); assert.equal(me.run.dev.smoke(), false);
  assert.deepEqual(me.said, []);
});

test('left alone it goes out by itself after forty seconds, and nobody is told: the others know the time; then the stage may rest', async () => {
  const me = await side('u1', [5, 8.5, 'R']), head = () => me.run.texts('office-bubble').some(({ text, shown }) => shown && text === '후우~');
  press(me, 'KeyC');
  me.run.frames(60); assert.equal(head(), false, 'it is being drawn on');
  me.run.frames(20); assert.equal(head(), true);
  let seen = 0;
  for (let i = 80; i < 60 * 39.8; i++) { me.run.frames(1); if (i > 60 * 4 && head()) seen += 1; assert.equal(me.run.asks(), true); }
  assert.deepEqual([seen, stats(me).smoke.mine, stats(me).smoke.air], [0, true, true], 'the word comes once');
  me.run.frames(60);
  assert.deepEqual([stats(me).smoke.mine, me.said, me.on], [false, [smoke(40)], [true, false]]);
  // the default office, shut: eleven puffs make the air stuffy — the smoky kind
  assert.equal(stats(me).gas.level, 1);
});

test('somebody else lights up: they puff where they stand, say it once, and stop when told, when they leave, and when the line is gone', async () => {
  const me = await side('u1', [4, 8.5, 'R']), deed = (t: number): OfficeLiveEvent => ({ t: 'deed', u: 'u2', deed: smoke(t) });
  tell(me, deed(40));
  assert.deepEqual(stats(me).smoke.others, [], 'not somebody I do not see');
  tell(me, here(['b', 'u2', 9, 8.5]), deed(40));
  assert.deepEqual(stats(me).smoke.others, ['u2']);
  me.run.frames(75);
  assert.deepEqual(bubbles(me), ['후우~']);
  me.run.frames(30);
  const gas = (me.run.stage as unknown as { gas: { densityAt(x: number, z: number): number } }).gas;
  assert.ok(gas.densityAt(9.6, 8.5) > gas.densityAt(8.4, 8.5) * 3 && gas.densityAt(4.6, 8.5) === 0, 'ahead of them, not of me');
  // told again: the end moves, the word does not come again
  tell(me, deed(30)); me.run.frames(60 * 4);
  assert.deepEqual([bubbles(me), stats(me).smoke.others], [[], ['u2']]);
  tell(me, deed(0));
  assert.deepEqual(stats(me).smoke.others, []);
  for (const gone of [here(), { t: 'status', on: false, pace: 'normal' } as const]) {
    tell(me, here(['b', 'u2', 9, 8.5]), deed(40));
    assert.deepEqual(stats(me).smoke.others, ['u2']);
    tell(me, gone);
    assert.deepEqual(stats(me).smoke.others, []);
  }
  assert.deepEqual(me.said, [], 'what I hear I do not pass on');
  // somebody told half way: no word over their head, and it ends on time
  tell(me, here(['b', 'u2', 9, 8.5]), deed(12)); me.run.frames(60 * 11);
  assert.deepEqual([bubbles(me), stats(me).smoke.others], [[], ['u2']]);
  me.run.frames(90);
  assert.deepEqual(stats(me).smoke.others, []);
});

test('whoever comes in while I smoke is told how long it still burns — once, by me, and not when somebody leaves', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  tell(me, { t: 'status', on: true, pace: 'normal' }, here(['b', 'u2', 9, 8.5]));
  press(me, 'KeyC'); me.run.frames(60 * 15);
  me.said.length = 0;
  tell(me, here(['b', 'u2', 9, 8.5], ['c', 'u3', 3, 8.5]));
  assert.deepEqual(me.said.splice(0), [smoke(25)]);
  tell(me, here(['b', 'u2', 9, 8.5], ['c', 'u3', 3, 8.5]), here(['c', 'u3', 3, 8.5]));
  assert.deepEqual(me.said, []);
  press(me, 'KeyC'); me.said.length = 0;
  tell(me, here(['c', 'u3', 3, 8.5], ['d', 'u2', 9, 8.5]));
  assert.deepEqual(me.said, []);
});

test('picked up, it goes out — mine and is told, theirs on my screen; hidden or gone from the office too', async () => {
  const me = await side('u1', [5, 8.5, 'L']), lift: OfficeLiveDeed = { v: 1, k: 'a', a: 'lift', to: 'u1' };
  tell(me, here(['b', 'u2', 4, 8.5]), { t: 'deed', u: 'u2', deed: smoke(40) });
  press(me, 'KeyC'); me.run.frames(60);
  tell(me, { t: 'deed', u: 'u2', deed: lift }); me.run.frames(5);
  assert.deepEqual([stats(me).play.state, stats(me).smoke, me.on, me.said.filter(({ k }) => k === 'k')], ['carried', { mine: false, others: ['u2'], air: false }, [true, false], [smoke(40), smoke(0)]]);
  press(me, 'KeyC'); me.run.frames(5);
  assert.equal(stats(me).smoke.mine, false, 'no hands free');
  // somebody carried past me
  const third = await side('u3', [8, 8.5, 'L']);
  tell(third, here(['b', 'u2', 4, 8.5], ['a', 'u1', 5, 8.5]), { t: 'deed', u: 'u1', deed: smoke(40) }, { t: 'deed', u: 'u2', deed: lift }, { t: 'deed', u: 'u1', deed: { v: 1, k: 'y', a: 'lift', to: 'u2', ok: 1 } });
  third.run.frames(40);
  assert.deepEqual(stats(third).smoke.others, []);
  // the window goes away, the office goes away
  const hidden = await side('u1', [5, 8.5, 'L']);
  press(hidden, 'KeyC'); hidden.run.frames(10); await hidden.run.hide(true);
  assert.deepEqual([hidden.said, hidden.on], [[smoke(40), smoke(0)], [true, false]]);
  const left = await side('u1', [5, 8.5, 'L']);
  press(left, 'KeyC'); left.run.frames(10); left.run.stage.dispose();
  assert.deepEqual([left.said, left.on], [[smoke(40), smoke(0)], [true, false]]);
});

test('the button beside the fart one, the names and the grey on the screen', () => {
  const read = (name: string) => fs.readFileSync(new URL(`../src/features/office/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const view = read('OfficeView.tsx'), hud = read('ui/OfficeAirHud.tsx'), css = read('office.css');
  assert.ok(view.includes(`<button type="button" className="office-quick-btn office-smoke" aria-pressed={smoking} onClick={(event) => { pressed(event); stageRef.current?.smoke(); }}><kbd>C</kbd>담배</button>`));
  assert.ok(view.includes('onSmoke: setSmoking,'));
  assert.ok(hud.includes('(air.smoky ? OFFICE_SMOKE_AIR_NAMES : OFFICE_AIR_NAMES)[air.level]'));
  assert.match(css, /\.office-haze--smoke \{ background:[^}]*--color-text-secondary[^}]*\}/);
  assert.match(css, /\.office-smoke\[aria-pressed="true"\] \{ border-color:rgb\(var\(--color-accent\)\);/);
});

test('방구 점화(v1.173.0): L 로 켠 라이터가 내 짙은 방구 곁이면 불이 붙고 그 자리를 한 번 알린다. 받은 PC 는 자기 가스의 그 자리에 붙이고 다시 알리지 않는다', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  for (let i = 0; i < 3; i++) { assert.equal(me.run.dev.fart(), true); me.run.frames(54); }
  assert.equal(press(me, 'KeyL').defaultPrevented, true);
  press(me, 'KeyL', { repeat: true }); press(me, 'KeyL');
  assert.equal(me.run.dev.lighter(), false, '켜져 있는 동안 다시 켜지 않는다');
  me.run.frames(90);
  assert.deepEqual(me.said.filter(({ k }) => k === 'r'), [{ v: 1, k: 'r' }], '켠 것을 한 번');
  const lit = me.said.filter((deed): deed is Extract<OfficeLiveDeed, { k: 'x' }> => deed.k === 'x');
  assert.equal(lit.length, 1, '붙은 자리를 한 번');
  assert.ok(Math.hypot(lit[0].x - 5, lit[0].z - 8.5) < 2, JSON.stringify(lit[0]));
  assert.ok(stats(me).fire.burnt > 0);
  me.run.frames(240);
  assert.deepEqual([stats(me).fire.burning, stats(me).fire.lighters], [0, 0], '타고 나면 꺼진다');
  assert.equal(me.run.dev.lighter(), true, '꺼진 뒤에는 다시 켠다');
  // the other PC: the farts come in, then the lighter, then the spot
  const other = await side('u2', [9, 8.5, 'L']);
  tell(other, here(['a', 'u1', 5, 8.5]));
  for (const deed of me.said.filter(({ k }) => k === 'f')) { tell(other, { t: 'deed', u: 'u1', deed }); other.run.frames(54); }
  tell(other, { t: 'deed', u: 'u1', deed: { v: 1, k: 'r' } });
  other.run.frames(2);
  assert.equal(stats(other).fire.lighters, 1, '그 사람 앞에 라이터가 보인다');
  assert.ok(bubbles(other).includes('찰칵'));
  tell(other, { t: 'deed', u: 'u1', deed: lit[0] });
  other.run.frames(30);
  assert.ok(stats(other).fire.burnt > 0, '받은 자리에 붙었다');
  assert.deepEqual(other.said.filter(({ k }) => k === 'x' || k === 'r'), [], '남의 불 · 라이터는 다시 알리지 않는다');
  // a lighter with no gas around lights nothing; not while decorating
  const clean = await side('u3', [5, 8.5, 'R']);
  press(clean, 'KeyL'); clean.run.frames(120);
  assert.deepEqual([clean.said.filter(({ k }) => k === 'x'), stats(clean).fire.burnt, clean.said.filter(({ k }) => k === 'r').length], [[], 0, 1]);
  clean.said.length = 0;
  clean.run.deco.setOn(true); press(clean, 'KeyL'); assert.equal(clean.run.dev.lighter(), false);
  assert.deepEqual(clean.said, []);
});

test('담배는 라이터와 따로다: 짙은 방구 곁에서 담배를 물어도(내 것 · 남의 것) 라이터가 켜지지 않고 불도 붙지 않는다', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  for (let i = 0; i < 3; i++) { assert.equal(me.run.dev.fart(), true); me.run.frames(54); }
  press(me, 'KeyC'); me.run.frames(90);
  assert.deepEqual([stats(me).smoke.mine, stats(me).fire.lighters, stats(me).fire.burnt, me.said.filter(({ k }) => k === 'r' || k === 'x')], [true, 0, 0, []]);
  const other = await side('u2', [9, 8.5, 'L']);
  tell(other, here(['a', 'u1', 5, 8.5]));
  for (const deed of me.said.filter(({ k }) => k === 'f')) { tell(other, { t: 'deed', u: 'u1', deed }); other.run.frames(54); }
  tell(other, { t: 'deed', u: 'u1', deed: smoke(40) });
  other.run.frames(30);
  assert.deepEqual([stats(other).smoke.others, stats(other).fire.lighters, stats(other).fire.burnt], [['u1'], 0, 0]);
});

test('L 은 라이터다(v1.173.0): 불이 꺼진 실내에서 눌러도 손전등과 상관없고, 꾸미는 중이 아니면 라이터를 켠다', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  // 이 화면 밖 무대는 조명 효과(그림자)를 그리지 못하므로 어둡게만 보는 PC 로 본다 — 키는 같다.
  me.run.stage.setLightFx(false); me.run.stage.setIndoorLights(false); me.run.frames(5);
  me.said.length = 0;
  assert.equal(press(me, 'KeyL').defaultPrevented, true);
  me.run.frames(30);
  assert.deepEqual([me.said.filter(({ k }) => k === 'r').length, me.said.filter(({ k }) => k === 'h'), stats(me).fire.lighters], [1, [], 1]);
});

test('손전등은 꺼 두었다(v1.173.2 — 한솔 "구현만 하고 꺼 둬. 아무도 못 쓰게"): 불이 꺼져도 켜지지 않고 켜는 길도 없으며, 옛 앱에게는 꺼짐을 알린다', async () => {
  const me = await side('u1', [5, 8.5, 'R']);
  me.run.stage.setLightFx(false); me.run.stage.setIndoorLights(false); me.run.frames(5);
  assert.deepEqual([me.run.stage.lightsState().dark, me.run.stage.lightsState().hand], [true, false], '불이 꺼져도 손전등은 켜지지 않는다');
  // 옛 앱(v1.172.0~v1.173.1)은 듣지 못한 사람의 손전등을 켜진 것으로 그리므로, 불이 꺼질 때 꺼짐을 한 번 알린다.
  assert.deepEqual(me.said.filter(({ k }) => k === 'h').map((deed) => deed.k === 'h' && deed.o), [0]);
  me.said.length = 0;
  me.run.stage.toggleHand(); me.run.frames(30);
  assert.deepEqual([me.run.stage.lightsState().hand, me.said], [false, []], '켜는 길(toggleHand)도 아무것도 하지 않는다');
  // 걸어 다녀도 쪽을 알리지 않는다(켜진 손전등만 알린다).
  press(me, 'KeyS'); me.run.frames(30); me.run.key('keyup', { code: 'KeyS' }); me.run.frames(30);
  assert.deepEqual(me.said.filter(({ k }) => k === 'h'), []);
  // 새로 온 사람에게도 꺼짐을 알린다.
  tell(me, here(['b', 'u2', 3, 8.5])); me.run.frames(5);
  assert.deepEqual(me.said.filter(({ k }) => k === 'h').map((deed) => deed.k === 'h' && deed.o), [0]);
  // 남이 켰다고 알려 와도 그리지 않는다(이 화면 밖 무대는 빛을 그리지 못하므로 고르는 줄을 본다).
  const src = fs.readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(src, /private lightHands\([^)]*\): OfficeLightHand\[\] \{\s*const hands: OfficeLightHand\[\] = \[\], walker = this\.walker;\s*if \(!OFFICE_HAND_ON\) return hands;/);
});
