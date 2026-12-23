// 사무실 점검(play-a 갈래): Space 점프 · 패널이 쓴 Esc · 들릴 때의 의자 · 기구 위의 Esc · 꾸미는 중의 사이렌 · 사진 모드의 시점 · Ctrl+1~4 ·
// 안내 글. 진짜 무대를 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 키와 누르기가 무엇을 하는지 본다. F 의 차례 자체는
// tests/officeInteract.test.ts, 키의 주인은 tests/officeInput.test.ts 가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThingKey } from '../src/shared/officeDeed.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { officeThingId } from '../src/features/office/domain/officeThings.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const member = (id: string, name: string, desk: OfficeMember['desk'] = null): OfficeMember => ({ id, name, desk, avatar: null });
/** 한 번 눌렀다 뗀다. 눌렀을 때 기본 동작이 막혔는지(무대가 그 키를 썼는지)를 돌려준다. */
const tap = (run: OfficeStageRun, code: string, more: Record<string, unknown> = {}) => { const sent = run.key('keydown', { code, ...more }); run.key('keyup', { code }); return sent.defaultPrevented; };
interface Lab { airborne(id: string): boolean; readonly alarm: boolean; readonly occupied: boolean; use(walker: unknown, id: string): boolean }
const labOf = (run: OfficeStageRun) => (run.stage as unknown as { lab: Lab }).lab;
const withProps = (...more: OfficeProp[]): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, props: [...DEFAULT_OFFICE_LAYOUT.props, ...more] });
const SIREN: OfficeProp = { id: 'siren-1', kind: 'siren', x: 6, z: 9, rot: 0 };
const TREADMILL: OfficeProp = { id: 'run-1', kind: 'treadmill', x: 9, z: 8, rot: 0 };

test('Space: the stage jumps — also over a button left from a mouse press — but a button picked with the keyboard keeps its Space (with no chat as well)', async (t) => {
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  const lab = labOf(run), landed = () => { run.frames(90); assert.equal(lab.airborne('u1'), false); };
  // (as the engine answers: a button pressed with the mouse is not 'visible' when the focus comes, and is from the next key on)
  const button = (visible: boolean) => { const one = { tagName: 'BUTTON', visible, closest: (selector: string) => (selector.split(',').includes('button') ? {} : null), matches: () => one.visible }; return one; };
  assert.equal(tap(run, 'Space'), true, 'on the stage: a jump, and the page does not scroll');
  assert.equal(lab.airborne('u1'), true);
  landed();
  const pressed = button(false);
  run.focus(pressed); pressed.visible = true;
  assert.equal(tap(run, 'Space'), true, 'a button pressed with the mouse: still the jump (and the button is not pressed again)');
  assert.equal(lab.airborne('u1'), true);
  landed();
  run.focus(null); run.focus(pressed);
  assert.equal(tap(run, 'Space'), false, 'the same button reached with Tab: its own Space');
  assert.equal(lab.airborne('u1'), false);
  run.focus(button(true));
  assert.equal(tap(run, 'Space'), false, 'a button picked with the keyboard');
  assert.equal(lab.airborne('u1'), false);
  run.focus(null);
  assert.equal(tap(run, 'Space'), true);
  assert.equal(lab.airborne('u1'), true);
});

/** 동료 working 이 주인인 의자 하나(가운데 3.5, 4.5)와 그 곁의 나. working 은 앱만 켜 두었다(무대에 사람으로 없다). */
async function chairBeside(more: { onDeed?: (deed: OfficeLiveDeed) => void } = {}) {
  const deeds: OfficeLiveDeed[] = [], prompts: string[] = [];
  const layout: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [{ id: 'p-1', kind: 'chair', x: 3, z: 4, rot: 0, seat: { owner: 'working' } }] };
  const run = await runOfficeStage({
    myId: 'me', members: [member('me', 'me'), member('working', 'working')], plays: true, nameOf: (u) => u, terracePreview: true,
    onDeed: (deed) => { deeds.push(deed); more.onDeed?.(deed); }, onPrompt: (text) => { prompts.push(text); },
  }, layout);
  run.dev.place(4.5, 4.5, 'R');
  run.stage.applyLive({ t: 'online', ids: ['working'] });
  run.frames(6);
  return { run, deeds, prompt: () => prompts.at(-1) ?? '' };
}

test('an Esc a panel already used (the weather window closing — it says so with preventDefault) is left alone by the stage: the pulled chair stays pulled', async (t) => {
  const { run, deeds, prompt } = await chairBeside();
  t.after(() => run.stage.dispose());
  assert.equal(prompt(), 'F working 님 의자 끌기');
  tap(run, 'KeyF'); run.frames(8);
  assert.equal(deeds.at(-1)?.k === 'j' && deeds.at(-1)?.a, 'tow');
  assert.match(prompt(), /^F 의자 밀기/);
  // the weather window's Esc: used already — nothing more happens on the stage
  run.key('keydown', { code: 'Escape', defaultPrevented: true }); run.key('keyup', { code: 'Escape' }); run.frames(4);
  assert.equal(deeds.length, 1);
  assert.match(prompt(), /^F 의자 밀기/);
  // a plain Esc is the stage's as before: the chair goes back
  assert.equal(tap(run, 'Escape'), true);
  assert.deepEqual(deeds.at(-1), { v: 1, k: 'j', a: 'drop', to: 'working' });
  // only Esc: another key someone kept from its default is still the stage's (D walks)
  run.key('keydown', { code: 'KeyD', defaultPrevented: true }); run.frames(10);
  assert.equal(run.dev.stats().me.moving, true);
  run.key('keyup', { code: 'KeyD' }); run.frames(30);
  // the weather window: its Esc says it was used
  const weather = read('src/features/office/ui/OfficeWeatherPanel.tsx');
  assert.match(weather, /const escape = \(event: KeyboardEvent\) => \{\r?\n\s*if \(event\.key !== 'Escape' \|\| event\.defaultPrevented\) return;\r?\n(\s*\/\/[^\n]*\r?\n)*\s*event\.preventDefault\(\);\r?\n[^\n]*\r?\n\s*setOpen\(false\);/);
  // the stage: the first thing it does — for Esc only
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /private readonly onKeyDown = \(event: KeyboardEvent\): void => \{\r?\n(\s*\/\/[^\n]*\r?\n)*\s*if \(event\.code === 'Escape' && event\.defaultPrevented\) return;/);
  const at = stage.indexOf('private readonly onKeyDown'), keyDown = stage.slice(at, stage.indexOf('\n  };', at));
  assert.doesNotMatch(keyDown, /if \(event\.defaultPrevented\) return;/, 'not every key');
});

test('lifted while pulling a chair: the chair goes back at once, so Esc gets me down (it does not just drop the chair) and F is not a push', async (t) => {
  const TEAM = [member('u1', '배한솔'), member('u2', '장삐쭈'), member('u3', '허혜원')];
  const layout: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => (prop.id === 'p-14' ? { ...prop, seat: { owner: 'u3' } } : prop)) };
  interface End { u: string; run: OfficeStageRun; moves: OfficeLiveMove[]; deeds: OfficeLiveDeed[]; told: OfficeLiveDeed[]; prompts: string[] }
  const ends: End[] = [];
  for (const [u, at] of [['u1', [4, 6.5, 'L']], ['u2', [8, 8.5, 'L']]] as const) {
    const end = { u, moves: [], deeds: [], told: [], prompts: [] } as unknown as End;
    end.run = await runOfficeStage({
      myId: u, members: TEAM, plays: true, terracePreview: true, nameOf: (id) => TEAM.find((one) => one.id === id)?.name,
      onMove: (move) => { end.moves.push(move); }, onDeed: (deed) => { end.deeds.push(deed); end.told.push(deed); }, onPrompt: (text) => { end.prompts.push(text); },
    }, layout);
    end.run.dev.place(at[0], at[1], at[2]); end.run.frames(2);
    ends.push(end);
  }
  t.after(() => { for (const end of ends) end.run.stage.dispose(); });
  const [a, b] = ends;
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
  const introduce = () => { for (const end of ends) end.run.stage.applyLive({ t: 'here', people: ends.filter((one) => one !== end).map((one) => ({ s: one.u.padEnd(8, '0'), u: one.u, at: one.run.stage.liveSpot(), j: 1 as const })) }); };
  const pass = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      for (const end of ends) end.run.frames(1);
      for (const end of ends) {
        const moves = end.moves.splice(0).map((move) => parseOfficeMove(copy(move))!), deeds = end.deeds.splice(0).map((deed) => parseOfficeDeed(copy(deed))!);
        for (const other of ends) if (other !== end) {
          for (const deed of deeds) other.run.stage.applyLive({ t: 'deed', u: end.u, deed });
          for (const move of moves) other.run.stage.applyLive({ t: 'move', s: end.u.padEnd(8, '0'), move });
        }
      }
    }
  };
  for (const end of ends) end.run.stage.applyLive({ t: 'online', ids: ['u3'] });
  introduce(); pass(5);
  // 허혜원 has only the app open: their chair is pulled from beside it
  assert.equal(a.prompts.at(-1), 'F 허혜원 님 의자 끌기');
  tap(a.run, 'KeyF'); pass(10);
  assert.deepEqual(a.told.filter((deed) => deed.k === 'j').map((deed) => deed.k === 'j' && deed.a), ['tow']);
  // 장삐쭈 comes over and lifts me
  b.run.dev.place(5, 6.5, 'L'); b.run.frames(2); introduce(); pass(4);
  assert.equal(b.prompts.at(-1), 'F 배한솔 님과 인사 · 손잡기 · 들기');
  tap(b.run, 'KeyF'); pass(2);
  tap(b.run, 'Digit4'); pass(12);
  assert.equal(a.run.dev.stats().play.state, 'carried');
  // the chair went back the moment I was lifted, and what F and Esc do now is getting down
  assert.deepEqual(a.told.filter((deed) => deed.k === 'j').map((deed) => deed.k === 'j' && deed.a), ['tow', 'drop']);
  assert.equal(a.prompts.at(-1), 'F · Esc 내려오기');
  tap(a.run, 'Escape'); pass(6);
  assert.notEqual(a.run.dev.stats().play.state, 'carried');
  assert.deepEqual(a.told.filter((deed) => deed.k === 'j').map((deed) => deed.k === 'j' && deed.a), ['tow', 'drop'], 'no push, no second drop');
});

test('on a machine with a thing in my hand: the first Esc gets me off the machine and only that, the next one puts the thing down', async (t) => {
  const MUG: OfficeThingKey = ['u2', 'mug', -8, 4];
  const members = [member('u1', '배한솔'), member('u2', '장삐쭈', { items: [{ kind: 'mug', x: -8, z: 4 }] })];
  const layout: OfficeLayout = { ...withProps(TREADMILL), props: withProps(TREADMILL).props.map((prop) => (prop.id === 'p-14' ? { ...prop, seat: { owner: 'u2' } } : prop)) };
  const run = await runOfficeStage({
    myId: 'u1', members, terracePreview: true, plays: true, nameOf: (id) => members.find((one) => one.id === id)?.name, onDeed: () => {},
    desk: new OfficeDeskStore({ initial: { items: [] } }), deco: new OfficeDecoStore({ initial: { layout, mySeat: null }, canEdit: true, me: 'u1' }),
  }, layout);
  t.after(() => run.stage.dispose());
  run.stage.setLoose([], true);
  run.dev.place(7, 8.5, 'R'); run.frames(2);
  const holding = () => (run.stage as unknown as { holdingThing(): boolean }).holdingThing();
  run.dev.grabThing(officeThingId(MUG)); run.frames(240);
  assert.equal(holding(), true);
  // onto the treadmill with the mug (a click on it does the same — F does not, the mug is F's first)
  run.dev.place(8.5, 9, 'R'); run.frames(2);
  const lab = labOf(run), walker = (run.stage as unknown as { walker: unknown }).walker;
  assert.equal(lab.use(walker, TREADMILL.id), true);
  run.frames(4);
  assert.equal(lab.occupied, true);
  assert.equal(tap(run, 'Escape'), true);
  run.frames(2);
  assert.deepEqual([lab.occupied, holding()], [false, true], 'off the machine, the mug still in my hand');
  tap(run, 'Escape'); run.frames(2);
  assert.equal(holding(), false, 'the next Esc puts it down');
});

test('decorating: a press on the red siren only picks it (like any other piece) and F does not ring it; walking, F rings it last of all', async (t) => {
  const prompts: string[] = [];
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true, onPrompt: (text) => { prompts.push(text); } }, withProps(SIREN));
  t.after(() => run.stage.dispose());
  const lab = labOf(run);
  run.dev.place(5.5, 9.5, 'R'); run.frames(4);
  run.deco.setOn(true); run.frames(4);
  // F beside it while decorating: nothing rings
  tap(run, 'KeyF'); run.frames(2);
  assert.equal(lab.alarm, false);
  // pressed and let go on it: picked, not rung
  const at = run.dev.toClient(6.5, 9.5, 0.6)!;
  assert.ok(at);
  run.press({ ...at, button: 0, buttons: 1 }); run.release({ ...at, button: 0, buttons: 0 }); run.frames(4);
  assert.equal(lab.alarm, false);
  assert.equal(run.dev.stats().picked, 1);
  run.deco.setOn(false); run.frames(4);
  // walking beside it with nothing else in reach: F rings it (the last thing F does), as the line says
  run.dev.place(5.5, 9.5, 'R'); run.frames(4);
  assert.equal(prompts.at(-1), 'F 빨간 사이렌 울리기');
  tap(run, 'KeyF'); run.frames(2);
  assert.equal(lab.alarm, true);
  // the source: the decorating press keeps nothing to ring on letting go, and the lab hears no press while decorating
  const stage = read('src/features/office/render/OfficeStage.ts'), play = read('src/features/office/render/BaePlay.ts');
  assert.doesNotMatch(stage, /sirenPress/);
  assert.match(play, /if\(edit\|\|s\.kind==='meetingtable'\|\|!this\.visible\(s\.x,s\.z\)\)return false;/);
});

test('photo mode: the view turned with Q · E, the wheel, a right drag or the middle button is not told as the everyday view, and an F that opens a window and the board keys are skipped', async (t) => {
  let opened = 0;
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true, onOpenBoard: () => { opened += 1; } });
  t.after(() => run.stage.dispose());
  const told = () => run.told.filter(([name]) => name === 'turn' || name === 'mouse' || name === 'reset').length, before = told();
  run.dev.place(7.5, 1.2, 'U'); run.frames(4);
  run.stage.photoMode(true);
  assert.equal(tap(run, 'KeyE'), true);
  run.frames(30);
  assert.equal(run.dev.stats().turn.turn, 1, 'the view turns');
  run.wheel(-100); run.frames(30);
  run.sweep({ x: 300, y: 300 }, { x: 420, y: 300 }); run.release({ x: 420, y: 300, button: 2, buttons: 0 }); run.frames(10);
  run.press({ x: 300, y: 300, button: 1, buttons: 4 }); run.release({ x: 300, y: 300, button: 1, buttons: 0 }); run.frames(10);
  assert.equal(told(), before, 'nothing told: nothing saved as the everyday view');
  // F in front of the whiteboard (it opens a window) and the number keys open nothing — an F that opens nothing is not skipped (tests/officeAuditPlayFix.test.ts)
  assert.equal(tap(run, 'KeyF'), true);
  assert.equal(tap(run, 'Digit1'), true);
  run.frames(4);
  assert.deepEqual([opened, run.dev.stats().open], [0, null]);
  // out of photo mode: as before
  run.stage.photoMode(false);
  tap(run, 'KeyQ'); run.frames(30);
  assert.equal(told(), before + 1);
  tap(run, 'Digit1'); run.frames(4);
  assert.equal(opened, 1);
  // the photo panel turns it on as it comes and off after putting the first view back; the panel itself takes no stage keys
  const photo = read('src/features/office/ui/BaePhoto.tsx');
  assert.match(photo, /stage\.photoSet\(initial\);\r?\n\s*stage\.photoMode\(false\);/);
  assert.match(photo, /closed\.current = false;\r?\n\s*stage\.photoMode\(true\);/);
  assert.doesNotMatch(photo, /data-office-keys/);
});

test('Ctrl+1~4 (the motions) follow the key owner: a field that uses keys itself gets them; on the stage they are the motions', async (t) => {
  const notes: string[] = [];
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true, onNotice: (text) => { notes.push(text); } });
  t.after(() => run.stage.dispose());
  const chord = () => run.key('keydown', { code: 'Digit1', ctrlKey: true, stopImmediatePropagation() {} }).defaultPrevented;
  run.focus({ tagName: 'DIV', closest: (selector: string) => (selector.includes('data-office-keys') ? {} : null) });
  assert.equal(chord(), false, 'a field that uses its keys');
  assert.equal(notes.length, 0);
  run.focus(null);
  assert.equal(chord(), true, 'the stage');
  // a modal dialog over the office (the 3D furniture editor, the records) is open: its keys, even when the focus fell to the page
  run.page.modal = true;
  assert.equal(chord(), false, 'a modal dialog is open');
  const walk = run.key('keydown', { code: 'KeyW', stopImmediatePropagation() {} }).defaultPrevented;
  run.key('keyup', { code: 'KeyW' });
  assert.equal(walk, false, 'nor do I walk behind it');
  run.page.modal = false;
  assert.equal(chord(), true, 'closed: the stage again');
});

test('Ctrl+1~4 while seated is a motion of its own: not drawn yet is said as such (char-06)', () => {
  const stage = read('src/features/office/render/OfficeStage.ts').replace(/\r\n/g, '\n');
  const start = stage.slice(stage.indexOf('playMotion(slot:number):string|null{'), stage.indexOf('private shotYaw'));
  assert.match(start, /if\(!seated\)return '내 캐릭터 → 동작 애니메이션에서 동작 '\+slot\+' 사용을 켜세요\.';/);
  assert.match(start, /'앉아서 하는 동작 '\+slot\+\(slot%2\?'을':'를'\)\+' 아직 그리지 않았어요\.'/);
  // the key owner is asked in one place, and a modal dialog counts as open
  assert.equal(stage.split('officeKeyOwner(').length - 1, 1);
  assert.match(stage, /return officeKeyOwner\(this\.open !== null \|\| officeModalOpen\(document\), document\.activeElement as HTMLElement \| null\);/);
});

test('the alarm\'s Esc is an intended exception: it comes before what is open and before photo mode; over a text entry the stage passes it on (the alarm picture hears that one)', async (t) => {
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  const lab = labOf(run) as Lab & { ring(send?: boolean): void };
  const esc = () => { const sent = run.key('keydown', { code: 'Escape', key: 'Escape', stopImmediatePropagation() {} }); run.key('keyup', { code: 'Escape' }); return sent.defaultPrevented; };
  run.stage.photoMode(true);
  run.stage.setOpen('mydesk');
  lab.ring(false); run.frames(2);
  assert.equal(lab.alarm, true);
  assert.equal(esc(), true);
  assert.deepEqual([lab.alarm, run.dev.stats().open], [false, 'mydesk'], 'the alarm stops; what is open stays for the next Esc');
  run.stage.setOpen(null);
  run.stage.photoMode(false);
  lab.ring(false); run.frames(2);
  run.focus({ tagName: 'INPUT', type: 'text', closest: () => null });
  assert.equal(esc(), false, 'the chat input has the focus: not the stage\'s');
  assert.equal(lab.alarm, true);
  run.focus(null);
  assert.equal(esc(), true);
  assert.equal(lab.alarm, false);
});

test('the line under the stage and the stage\'s own words tell the jump — at the very end of the line, after the chat hint too', () => {
  const view = read('src/features/office/OfficeView.tsx');
  const walk = /const WALK_HINT = '([^']+)';/.exec(view)?.[1] ?? '';
  // the walking words stay as they were (the first 50 letters: walk · run · turn — tests/officePolish.test.ts); the jump is not one of them
  assert.ok(walk.startsWith('WASD로 걷기 · Shift로 달리기') && walk.includes('Q · E') && !walk.includes('Space') && walk.length <= 50, walk);
  // last of the whole line, where a narrow window cuts first (it is cut from the end): with company on, after 'Enter로 채팅 · 겹친 사람은
  // Alt+클릭' — it never pushes that out
  assert.match(view, /const JUMP_HINT = ' · Space로 점프';/);
  assert.match(view, /: WALK_HINT \+ \(live\.on \? TALK_HINT : ''\) \+ JUMP_HINT\)\}<\/p>/);
  assert.equal(view.split('JUMP_HINT').length - 1, 2, 'said once, used once');
  assert.match(view, /aria-label=\{`사무실 화면\. [^`]*Shift를 누르고 있으면 달립니다\. Space를 누르면 점프합니다\. /);
});
