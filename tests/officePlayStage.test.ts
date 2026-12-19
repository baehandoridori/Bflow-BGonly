// 사무실 장난: 진짜 무대 셋을 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 서로의 소식을 주고받게 한다 — 한 사람의 키와 누르기가 다른 두
// 사람의 화면에서 같은 모습이 되는지를 본다. 계산은 domain/officePlay.ts · officeThrow.ts 의 시험이, 그림은 앱 엔진의 여러 창 확인이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveEvent, OfficeLiveMove } from '../src/shared/officeLive.ts';
import { officeNoPlayFromPrefs, saveOfficeNoPlay } from '../src/features/office/officePlayPrefs.ts';
import type { OfficeActMenuState, OfficeMember, OfficeStageOptions } from '../src/features/office/render/OfficeStage.ts';

const member = (id: string, name: string): OfficeMember => ({ id, name, desk: null, avatar: null });
const TEAM = [member('u1', '배한솔'), member('u2', '장삐쭈'), member('u3', '허혜원')];
interface End { u: string; run: OfficeStageRun; moves: OfficeLiveMove[]; walked: OfficeLiveMove[]; deeds: OfficeLiveDeed[]; told: OfficeLiveDeed[]; notes: string[]; prompts: string[]; menu: OfficeActMenuState | null; plays: boolean }
type Where = Record<string, [x: number, z: number, dir: 'D' | 'U' | 'L' | 'R']>;

/** Stages of these people side by side: what one tells reaches the others in the next frame, read again the way the line reads it. */
async function team(where: Where, more: Partial<OfficeStageOptions> = {}, old: readonly string[] = []) {
  const ends: End[] = [];
  for (const u of Object.keys(where)) {
    const end = { u, moves: [], walked: [], deeds: [], told: [], notes: [], prompts: [], menu: null, plays: true } as unknown as End;
    end.run = await runOfficeStage({
      myId: u, members: TEAM, nameOf: (id) => TEAM.find((one) => one.id === id)?.name, onMove: (move) => { end.moves.push(move); end.walked.push(move); }, onDeed: (deed) => { end.deeds.push(deed); end.told.push(deed); },
      onNotice: (text) => end.notes.push(text), onPrompt: (text) => end.prompts.push(text), onActMenu: (menu) => { end.menu = menu; }, ...more,
    }, DEFAULT_OFFICE_LAYOUT);
    end.run.dev.place(...where[u]); end.run.frames(2);
    ends.push(end);
  }
  const introduce = () => { for (const end of ends) end.run.stage.applyLive({ t: 'here', people: ends.filter((one) => one !== end).map((one) => ({ s: one.u.padEnd(8, '0'), u: one.u, at: one.run.stage.liveSpot(), ...(one.plays && !old.includes(one.u) ? { j: 1 as const } : {}) })) }); };
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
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
  introduce(); pass(5);
  const press = (end: End, code: string) => { const sent = end.run.key('keydown', { code }); end.run.key('keyup', { code }); return sent; };
  return { ends, pass, press, introduce };
}
const play = (end: End) => end.run.dev.stats().play;
const me = (end: End) => end.run.dev.stats().me;
const other = (end: End, u: string) => end.run.dev.stats().people.find(({ id }) => id === u)!;
const near = (a: { x: number; z: number }, b: { x: number; z: number }, by = 0.1) => Math.hypot(a.x - b.x, a.z - b.z) <= by;

test('F beside somebody opens the menu, 4 lifts them, they go where I walk, F throws: the three screens end alike and rest', async () => {
  const { ends, pass, press } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'], u3: [8.5, 8.5, 'D'] }), [a, b, c] = ends;
  assert.equal(a.prompts.at(-1), 'F 장삐쭈 님과 인사 · 손잡기 · 들기');
  press(a, 'KeyF'); pass(2);
  assert.deepEqual([a.menu?.u, a.menu?.name, a.menu?.acts, a.menu?.at], ['u2', '장삐쭈', ['hi', 'five', 'hand', 'lift'], 0]);
  // the number keys are the menu's now: no board opens
  press(a, 'Digit4'); pass(10);
  assert.deepEqual([a.menu, play(a).state, play(b).state, play(b).who], [null, 'carry', 'carried', 'u1']);
  assert.deepEqual([b.notes.at(-1), b.prompts.at(-1), a.prompts.at(-1)], ['배한솔 님이 들었어요. Esc 로 내려와요', 'F · Esc 내려오기', 'F 던지기 · 바닥을 누르면 그쪽으로 · Esc 내려놓기']);
  a.run.key('keydown', { code: 'KeyD' }); pass(50); a.run.key('keyup', { code: 'KeyD' }); pass(30);
  for (const end of ends) {
    const held = end === b ? me(b) : other(end, 'u2'), by = end === a ? me(a) : other(end, 'u1');
    assert.ok(near(held, by) && by.x > 5, `${end.u}: ${held.x} over ${by.x}`);
  }
  assert.ok(other(c, 'u2').lift > 1 && other(c, 'u2').roll > 1 && play(b).pose!.lift > 1);
  // held: the number keys open nothing (F would get me down — the next test)
  press(b, 'Digit1'); pass(1);
  assert.equal(b.run.dev.stats().play.state, 'carried');
  press(a, 'KeyF'); pass(8);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'tumble']);
  assert.equal(a.told.at(-1)?.k, 't');
  pass(420);
  for (const end of ends) {
    assert.equal(end.run.asks(), false, `${end.u} rests`);
    assert.equal(play(end).state, 'none');
    const at = (u: string) => (end.u === u ? me(end) : other(end, u));
    for (const [u, own] of [['u1', a], ['u2', b], ['u3', c]] as const) assert.ok(near(at(u), me(own)), `${end.u} sees ${u} at ${at(u).x} ${at(u).z}, not ${me(own).x} ${me(own).z}`);
    assert.deepEqual(end.run.dev.stats().people.map(({ lift, roll }) => [lift, roll]), [[0, 0], [0, 0]]);
  }
  assert.ok(me(b).x > me(a).x + 1, 'thrown the way I faced');
});

test('carried, my move keys do not get me out — not a fresh one, not running, not a press on the floor: I go where I am carried on every screen, and Esc or F gets me down', async () => {
  const opened: string[] = [];
  const { ends, pass, press } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'], u3: [8.5, 8.5, 'D'] }, { onOpenBoard: (board) => opened.push(board.id), onOpenDesk: () => opened.push('desk') }), [a, b, c] = ends;
  b.run.key('keydown', { code: 'KeyS' }); pass(1);
  press(a, 'KeyF'); press(a, 'Digit4'); pass(10);
  assert.equal(play(b).state, 'carried');
  b.run.key('keydown', { code: 'KeyS', repeat: true }); pass(2);
  assert.equal(play(b).state, 'carried', 'the key I was holding when they took me');
  b.run.key('keyup', { code: 'KeyS' });
  const together = (why: string) => {
    assert.deepEqual([play(a).state, play(b).state, play(c).state], ['carry', 'carried', 'none'], why);
    for (const end of ends) {
      const held = end === b ? me(b) : other(end, 'u2'), by = end === a ? me(a) : other(end, 'u1');
      assert.ok(near(held, by), `${why} — ${end.u}: ${held.x} ${held.z} over ${by.x} ${by.z}`);
    }
  };
  // every way at once, running too, while the one who holds me walks off
  for (const code of ['KeyD', 'KeyW', 'KeyA', 'ArrowDown', 'ShiftLeft']) b.run.key('keydown', { code });
  a.run.key('keydown', { code: 'KeyD' }); pass(40); a.run.key('keyup', { code: 'KeyD' }); pass(20);
  together('kicking while carried');
  assert.ok(me(a).x > 5, 'they walked off with me');
  assert.equal(b.told.filter((deed) => deed.k === 'l').length, 0, 'nothing told for kicking');
  // a press on the floor and the number keys do nothing either (no board opens)
  b.run.press({ x: 200, y: 600, button: 0 }); pass(5);
  for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4']) press(b, code);
  for (const code of ['Digit1', 'Digit4']) press(a, code);
  pass(5);
  together('a floor press and the number keys');
  assert.deepEqual(opened, []);
  assert.equal(b.prompts.at(-1), 'F · Esc 내려오기');
  // Esc gets me down, on every screen, and I walk on with the key I still hold
  for (const code of ['KeyW', 'KeyA', 'ArrowDown', 'ShiftLeft']) b.run.key('keyup', { code });
  const down = me(b).x;
  assert.equal(press(b, 'Escape').defaultPrevented, true); pass(8);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  assert.equal(b.told.at(-1)?.k, 'l');
  pass(30);
  assert.ok(me(b).x > down + 0.3, `walked on: ${down} → ${me(b).x}`);
  b.run.key('keyup', { code: 'KeyD' }); pass(120);
  for (const end of [a, c]) assert.ok(near(other(end, 'u2'), me(b)), `${end.u}: ${other(end, 'u2').x}, not ${me(b).x}`);
  // …and F gets me down the same way
  b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(20);
  press(a, 'KeyF'); pass(2); press(a, 'Digit4'); pass(10);
  assert.equal(play(b).state, 'carried');
  press(b, 'KeyF'); pass(8);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  pass(60);
  // put down with Esc without a step: the spot is told even though I never moved myself
  press(a, 'KeyF'); pass(2);
  if (!a.menu) { b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(5); press(a, 'KeyF'); pass(2); }
  press(a, 'Digit4'); pass(12);
  assert.equal(play(a).state, 'carry');
  assert.equal(press(a, 'Escape').defaultPrevented, true); pass(60);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  for (const end of [a, c]) assert.ok(near(other(end, 'u2'), me(b), 0.05));
});

test('the menu: arrows and Enter, Esc, F again, walking off and a partner who leaves close it; a press on the person opens it, a floor press throws that way', async () => {
  const { ends, pass, press, introduce } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'] }), [a, b] = ends;
  const open = () => { press(a, 'KeyF'); pass(1); assert.ok(a.menu); };
  for (const code of ['Escape', 'KeyF']) { open(); press(a, code); pass(1); assert.equal(a.menu, null, code); }
  open(); a.run.key('keydown', { code: 'KeyA' }); pass(1); assert.equal(a.menu, null); a.run.key('keyup', { code: 'KeyA' }); pass(30);
  open(); press(a, 'ArrowUp'); assert.equal(a.menu?.at, 3, 'round the top'); press(a, 'ArrowDown'); press(a, 'ArrowDown'); press(a, 'ArrowDown'); press(a, 'Enter'); pass(10);
  assert.deepEqual([play(a).state, play(b).state, b.notes.at(-1)], ['hand', 'led', '배한솔 님이 손을 잡았어요. Esc 로 놓아요']);
  assert.deepEqual([a.prompts.at(-1), b.prompts.at(-1)], ['F · Esc 손 놓기', 'F · Esc 손 놓기']);
  // led, my move keys and a press on the floor do not let go: I walk along with the hand that leads me
  b.run.key('keydown', { code: 'KeyS' }); b.run.press({ x: 200, y: 600, button: 0 }); pass(20);
  assert.deepEqual([play(a).state, play(b).state], ['hand', 'led']);
  const from = me(b).x;
  a.run.key('keydown', { code: 'KeyD' }); pass(60); a.run.key('keyup', { code: 'KeyD' }); pass(30);
  assert.deepEqual([play(a).state, play(b).state], ['hand', 'led']);
  assert.ok(me(b).x > from + 1, `led along: ${from} → ${me(b).x}`);
  assert.ok(near(other(a, 'u2'), me(b)) && near(other(b, 'u1'), me(a)), 'both screens alike');
  // Esc lets go from my side, F from theirs
  assert.equal(press(b, 'Escape').defaultPrevented, true); pass(10);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  b.run.key('keyup', { code: 'KeyS' }); b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(30);
  open(); press(a, 'Digit3'); pass(10);
  assert.deepEqual([play(a).state, play(b).state], ['hand', 'led']);
  press(a, 'KeyF'); pass(30);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  // a press on the person: beside me it is the menu (pressed again, it closes), far off I walk up to them
  const aim = () => { const at = (a.run.stage as unknown as { project(x: number, y: number, z: number, up: number): { x: number; y: number } }).project(other(a, 'u2').x, 0, other(a, 'u2').z, 0.7); a.run.press({ x: at.x, y: at.y, button: 0 }); };
  b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(20);
  aim(); pass(1); assert.equal(a.menu?.u, 'u2'); aim(); pass(1); assert.equal(a.menu, null);
  b.run.dev.place(me(a).x + 4, me(a).z, 'L'); pass(20);
  aim(); pass(120); assert.ok(a.menu === null && near(me(a), me(b), 1.25) && !near(me(a), me(b), 0.4), 'beside them');
  // somebody who goes takes the menu along
  open(); a.run.stage.applyLive({ t: 'here', people: [] }); pass(1); assert.equal(a.menu, null);
  introduce(); pass(5);
  // decorating, a panel, sitting: what I hold is let go first
  open(); press(a, 'Digit4'); pass(10); assert.equal(play(a).state, 'carry');
  a.run.stage.setOpen('board'); pass(5); assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  a.run.stage.setOpen(null); pass(30);
  for (const how of ['decorating', 'the window is covered'] as const) {
    b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(20);
    open(); press(a, 'Digit4'); pass(10); assert.equal(play(a).state, 'carry', how);
    if (how === 'decorating') { a.run.deco.setOn(true); pass(5); } else { await a.run.hide(true); pass(5); }
    assert.deepEqual([play(a).state, play(b).state, a.told.at(-1)?.k], ['none', 'none', 'l'], how);
    if (how === 'decorating') a.run.deco.setOn(false); else await a.run.hide(false);
    pass(30);
  }
  // a press on the floor throws there — in the world, whichever way the view is turned
  b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(20);
  a.run.stage.setViewTurn(1); pass(120);
  open(); press(a, 'Digit4'); pass(20); assert.equal(play(a).state, 'carry');
  a.run.press({ x: 640, y: 120, button: 0 }); pass(2);
  const thrown = a.told.at(-1)!;
  assert.ok(thrown.k === 't' && thrown.i[0] !== 0, 'up on the screen');
  assert.ok(Math.abs(thrown.i[0]) > Math.abs(thrown.i[1]), `turned a quarter, up the screen runs along x: ${thrown.k === 't' ? thrown.i.join(' ') : ''}`);
  const stood = { ...me(a) };
  pass(60); assert.ok(near(me(a), stood, 0.01), 'and the press is not a walk');
});

test('somebody on the old version, or who takes no jokes, or sits: only a greeting, done at once; alone there is nobody to ask', async () => {
  const opened: string[] = [];
  const { ends, pass, press } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'] }, { onOpenBoard: (board) => opened.push(board.id) }, ['u2']), [a, b] = ends;
  // v1.170.0 (decision 7): the line also says why only a greeting is left. Without the play flag (j) an old version (v1.159.0) reads the same as no jokes.
  assert.equal(a.prompts.at(-1), 'F 장삐쭈 님에게 인사 · 장난은 받지 않아요');
  press(a, 'KeyF'); pass(3);
  assert.deepEqual([a.menu, a.told.at(-1), b.notes.at(-1)], [null, { v: 1, k: 'a', a: 'hi', to: 'u2' }, '배한솔 님이 인사했어요']);
  // no menu came up: a number key pressed right after it, meant for the menu, opens no board — a moment later it does
  press(a, 'Digit1'); pass(1);
  assert.deepEqual(opened, []);
  a.run.key('keydown', { code: 'KeyA' }); pass(80); a.run.key('keyup', { code: 'KeyA' }); pass(5);
  press(a, 'Digit1'); pass(1);
  assert.deepEqual(opened, ['whiteboard-1']);
  const alone = await runOfficeStage({ myId: 'u1', members: TEAM }, DEFAULT_OFFICE_LAYOUT);
  alone.frames(5);
  assert.deepEqual([alone.dev.stats().play.state, alone.dev.stats().play.menu, alone.asks()], ['none', null, false]);
});

test('walking when somebody thrown hits me: nothing is told while I roll — the others would take it for where I got up — and one spot when I stand', async () => {
  const { ends, pass, press } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'], u3: [9.5, 8.5, 'L'] }), [a, b, c] = ends;
  press(a, 'KeyF'); press(a, 'Digit4'); pass(12);
  assert.equal(play(b).state, 'carried');
  c.run.key('keydown', { code: 'KeyA' }); pass(3);
  press(a, 'KeyF');
  for (let i = 0; i < 90 && play(c).state !== 'tumble'; i++) pass(1);
  assert.equal(play(c).state, 'tumble');
  const told = c.walked.length;
  assert.equal(c.walked.at(-1)?.k, 'g', 'still the walk I was on');
  for (let i = 0; i < 400 && play(c).state === 'tumble'; i++) { pass(1); if (play(c).state === 'tumble') assert.equal(c.walked.length, told); }
  c.run.key('keyup', { code: 'KeyA' }); pass(60);
  assert.ok(c.walked.length > told);
  for (const end of [a, b]) assert.ok(near(other(end, 'u3'), me(c)), end.u);
});

test('a throw while my window is covered is not played back when I return: they stand where they really are', async () => {
  const { ends, pass, press } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'], u3: [8.5, 10.5, 'D'] }), [a, b, c] = ends;
  await c.run.hide(true); pass(2);
  press(a, 'KeyF'); press(a, 'Digit4'); pass(12);
  assert.equal(play(a).state, 'carry');
  press(a, 'KeyF'); pass(260);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  await c.run.hide(false); pass(3);
  const seen = other(c, 'u2');
  assert.deepEqual([seen.lift, seen.roll], [0, 0]);
  pass(30);
  assert.ok(near(other(c, 'u2'), me(b)) && me(b).x > 5.5);
});

test('"no jokes" while I am carried sets me down at once, and is kept for each account by itself', async () => {
  const { ends, pass, press, introduce } = await team({ u1: [4, 8.5, 'R'], u2: [5, 8.5, 'L'] }), [a, b] = ends;
  press(a, 'KeyF'); press(a, 'Digit4'); pass(10);
  assert.equal(play(b).state, 'carried');
  b.run.stage.setPlays(false); pass(5);
  assert.deepEqual([play(a).state, play(b).state], ['none', 'none']);
  // and whom I carry myself
  b.run.stage.setPlays(true); introduce(); b.run.dev.place(me(a).x + 1, me(a).z, 'L'); pass(20);
  press(a, 'KeyF'); press(a, 'Digit4'); pass(10);
  assert.equal(play(a).state, 'carry');
  a.run.stage.setPlays(false);
  assert.deepEqual([play(a).state, a.told.at(-1)?.k], ['none', 'l']);
  let file: object | null = { whiteboardBgColor: '#fff', officeNoPlay: { u9: true } };
  const bridge = { load: async () => file as Record<string, unknown> | null, save: async (next: object) => { file = next; return true; } };
  assert.equal(await saveOfficeNoPlay(bridge, 'u1', true, true), true);
  assert.deepEqual(file, { whiteboardBgColor: '#fff', officeNoPlay: { u9: true, u1: true } });
  assert.deepEqual([officeNoPlayFromPrefs(file, 'u1'), officeNoPlayFromPrefs(file, 'u2'), officeNoPlayFromPrefs(null, 'u1'), officeNoPlayFromPrefs({ officeNoPlay: [true] }, '0')], [true, false, false, false]);
  await saveOfficeNoPlay(bridge, 'u1', false, true);
  assert.deepEqual(file, { whiteboardBgColor: '#fff', officeNoPlay: { u9: true } });
  file = null;
  assert.equal(await saveOfficeNoPlay(bridge, 'u1', true, true), false, 'a file that was there and did not read this once is left alone');
});

test('with the lab on (v1.165.0~), F is still one order: beside a seated coworker F pulls their chair — from where a press on the floor stands me — a press on them greets, and my own seat comes before it', async (t) => {
  const { ends, pass, press } = await team({ u1: [6.2, 7.3, 'L'], u2: [3, 7.6, 'U'] }, { terracePreview: true }), [a, b] = ends;
  t.after(() => { for (const end of ends) end.run.stage.dispose(); });
  const pulls = () => a.told.flatMap((deed) => (deed.k === 'j' ? [deed.a] : [])), greets = () => a.told.filter((deed) => deed.k === 'a' && deed.a === 'hi' && deed.to === 'u2').length;
  // 장삐쭈 sits down at their own seat (p-14 — the middle of that chair is 3, 6.5)
  b.run.deco.replace({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-14' }); pass(2);
  press(b, 'KeyF'); pass(6);
  assert.equal(b.run.dev.stats().seated, true);
  // a press on the floor stands me in the middle of a cell — beside that seat they are all within hand reach (1.12 cells): F is the chair (as in
  // v1.168.0), never a greeting that hides it
  for (const [x, z] of [[2.5, 7.5], [3.5, 7.5]] as const) {
    a.run.dev.place(x, z, 'U'); pass(2);
    assert.equal(a.prompts.at(-1), 'F 장삐쭈 님 의자 끌기', `${x}, ${z}`);
  }
  a.run.dev.place(6.2, 7.3, 'L'); pass(2);
  const floor = a.run.dev.toClient(3.5, 7.5)!;
  a.run.press({ ...floor, button: 0, buttons: 1 }); a.run.release({ ...floor, button: 0 }); pass(150);
  assert.ok(near(me(a), { x: 3.5, z: 7.5 }, 0.05), `walked to ${me(a).x} ${me(a).z}`);
  assert.equal(a.prompts.at(-1), 'F 장삐쭈 님 의자 끌기');
  press(a, 'KeyF'); pass(3);
  assert.deepEqual([pulls(), greets()], [['tow'], 0]);
  assert.equal(a.prompts.at(-1), 'F 의자 밀기 · Esc 제자리로');
  press(a, 'Escape'); pass(10);
  assert.deepEqual(pulls(), ['tow', 'drop']);
  // the greeting is a press on them (a seated coworker has nothing else — no menu)
  const seat = other(a, 'u2'), them = a.run.dev.toClient(seat.x, seat.z, 0.3)!;
  a.run.press({ ...them, button: 0, buttons: 1 }); a.run.release({ ...them, button: 0 }); pass(3);
  assert.deepEqual([greets(), pulls(), a.menu], [1, ['tow', 'drop'], null], 'greeted at once, nothing pulled');
  // beside my own seat (p-15 — its middle is 5, 6.5) as well as theirs (1.2 cells — the coworker and their chair both within reach): I sit down,
  // the coworker's chair waits
  a.run.deco.replace({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-15' }); pass(2);
  a.run.dev.place(4.2, 6.5, 'L'); pass(2);
  assert.equal(a.prompts.at(-1), 'F 내 자리에 앉기');
  press(a, 'KeyF'); pass(3);
  assert.equal(a.run.dev.stats().seated, true);
  assert.deepEqual([pulls(), greets()], [['tow', 'drop'], 1]);
  assert.equal(b.run.dev.stats().seated, true, '장삐쭈 stays where they sat');
});
