// 사무실 점검(play 갈래)의 다시 보기에서 고친 것: 사진 모드의 F(gap-01) · 장외로 날아간 사람(play-02) · 남의 책상과 동료의 의자를 가르는 보는 쪽(key-03).
// 진짜 무대를 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 키가 무엇을 하는지 본다. F 의 차례 자체는 tests/officeInteract.test.ts, 일하는
// 동료의 곁에서 바닥을 눌러 선 자리의 F(play-01)는 tests/officePlayStage.test.ts 가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import { officeFOpensWindow } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFAction } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';

const member = (id: string, name: string): OfficeMember => ({ id, name, desk: null, avatar: null });
const TEAM = [member('u1', '배한솔'), member('u2', '장삐쭈'), member('u3', '허혜원')];
const nameOf = (id: string) => TEAM.find((one) => one.id === id)?.name;
/** 한 번 눌렀다 뗀다. */
const tap = (run: OfficeStageRun, code: string) => { run.key('keydown', { code }); run.key('keyup', { code }); };
const prompt = (run: OfficeStageRun) => run.dev.stats().prompt;

test('gap-01: which F opens a window — the board, my desk screen (standing too), a desk of someone else, a board game table; nothing else', () => {
  const opens: OfficeFAction[] = [{ type: 'board', id: 'whiteboard-1' }, { type: 'desk' }, { type: 'desk', standing: true }, { type: 'spot', id: 'u2' }, { type: 'club', id: 't-1' }];
  const not: OfficeFAction[] = [
    { type: 'sit' }, { type: 'rest' }, { type: 'stand' }, { type: 'release' }, { type: 'throw' }, { type: 'toss' }, { type: 'home' }, { type: 'push' }, { type: 'gymOff' },
    { type: 'person', id: 'u2' }, { type: 'thing', id: 'mug' }, { type: 'vent', id: 'window-1' }, { type: 'way', id: 'terrace-1' }, { type: 'walk', id: 'door-1' },
    { type: 'chair', id: 'u2' }, { type: 'gym', id: 'run-1' }, { type: 'siren', id: 'siren-1' }, { type: 'close' },
  ];
  for (const action of opens) assert.equal(officeFOpensWindow(action), true, action.type);
  for (const action of not) assert.equal(officeFOpensWindow(action), false, action.type);
  assert.equal(officeFOpensWindow(null), false);
});

test('gap-01: photo mode skips only an F that opens a window — beside my seat F sits, seated at my own seat F (my desk screen) opens nothing, in front of the board F opens nothing', async (t) => {
  let boards = 0, desks = 0;
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true, onOpenBoard: () => { boards += 1; }, onOpenDesk: () => { desks += 1; } });
  t.after(() => run.stage.dispose());
  run.deco.replace({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-17' }); run.frames(2);
  run.stage.photoMode(true);
  // beside my seat (p-17 — its middle is 9, 6.5): F sits, the photo panel up or not
  run.dev.place(9, 7.5, 'U'); run.frames(4);
  assert.equal(prompt(run), 'F 내 자리에 앉기');
  tap(run, 'KeyF'); run.frames(4);
  assert.equal(run.dev.stats().seated, true, 'sat down in photo mode');
  // seated at my own seat F is my desk screen — a window: skipped, and I stay seated
  assert.match(prompt(run), /^F 내 자리 화면 열기/);
  tap(run, 'KeyF'); run.frames(4);
  assert.deepEqual([desks, run.dev.stats().open, run.dev.stats().seated], [0, null, true]);
  // a move key gets me up as ever
  run.key('keydown', { code: 'KeyS' }); run.frames(10); run.key('keyup', { code: 'KeyS' }); run.frames(30);
  assert.equal(run.dev.stats().seated, false);
  // in front of the whiteboard: F and 1 open nothing
  run.dev.place(7.5, 1.2, 'U'); run.frames(4);
  assert.match(prompt(run), /^F .+ 보기$/);
  tap(run, 'KeyF'); tap(run, 'Digit1'); run.frames(4);
  assert.equal(boards, 0);
  // out of photo mode: as before
  run.stage.photoMode(false);
  tap(run, 'KeyF'); run.frames(4);
  assert.equal(boards, 1);
});

test('play-02: a coworker thrown out over the railing is out of reach until they are back — F reaches past them to the next one, with nobody else the F line is empty and F does nothing, a press on them is not on them', async (t) => {
  const deeds: OfficeLiveDeed[] = [];
  let menu: unknown = null;
  const run = await runOfficeStage({
    myId: 'u1', members: TEAM, nameOf, plays: true, terracePreview: true, onDeed: (deed) => { deeds.push(deed); }, onActMenu: (shown) => { menu = shown; },
  });
  t.after(() => run.stage.dispose());
  run.dev.place(4, 8.5, 'R');
  // 장삐쭈 one cell off, 허혜원 1.2 cells off — both within hand reach (1.25), 장삐쭈 the nearer
  run.stage.applyLive({ t: 'here', people: [
    { s: 'u2000000', u: 'u2', j: 1, at: { v: 1, x: 5, z: 8.5, k: 's', d: 'L' } },
    { s: 'u3000000', u: 'u3', j: 1, at: { v: 1, x: 4, z: 9.7, k: 's', d: 'U' } },
  ] });
  run.frames(6);
  assert.equal(prompt(run), 'F 장삐쭈 님과 인사 · 손잡기 · 들기');
  const inside = run.stage as unknown as {
    lab: { launch(to: string, x: number, z: number, ix: number, iz: number, power: number): boolean; inFlight(id: string): boolean };
    people: { shownAt(id: string): { x: number; z: number; y: number; up: number } | null };
    personAimed(event: { clientX: number; clientY: number }): string | null;
  };
  const onThem = () => { const at = inside.people.shownAt('u2')!, to = run.dev.toClient(at.x, at.z, at.y + at.up / 2)!; return inside.personAimed({ clientX: to.x, clientY: to.y }); };
  assert.equal(onThem(), 'u2', 'standing there: a press on them is on them');
  // somebody else threw 장삐쭈 out (the play still has them where they stood — they lie on the street until they are back)
  assert.ok(inside.lab.launch('u2', 5, 8.5, 0, 1, 1));
  run.frames(300);
  assert.equal(inside.lab.inFlight('u2'), true);
  assert.equal(prompt(run), 'F 허혜원 님과 인사 · 손잡기 · 들기', 'the next one in reach');
  assert.equal(onThem(), null, 'drawn on the street: a press there is not a press on them');
  // 허혜원 walks off: nobody in reach — the line is empty and F does nothing
  run.stage.applyLive({ t: 'move', s: 'u3000000', move: { v: 1, x: 12, z: 8.5, k: 's', d: 'D' } });
  run.frames(60);
  assert.equal(prompt(run), '');
  tap(run, 'KeyF'); run.frames(4);
  assert.deepEqual([deeds, menu, run.dev.stats().play.state], [[], null, 'none']);
});

/** p-14 의자(가운데 3, 6.5)는 내 자리, p-15 의자(가운데 5, 6.5)는 장삐쭈의 자리 — 그 앞의 책상은 p-9(4~6, 5~6)다. */
const OFFICE: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => ({ 'p-14': { ...prop, seat: { owner: 'u1' } }, 'p-15': { ...prop, seat: { owner: 'u2' } } })[prop.id] ?? prop) };

async function besideTheirDesk(t: { after(done: () => void): void }) {
  const deeds: OfficeLiveDeed[] = [], spots: string[] = [];
  const deco = new OfficeDecoStore({ initial: { layout: OFFICE, mySeat: 'p-14' }, canEdit: true }), desk = new OfficeDeskStore({ initial: { items: [] } });
  const run = await runOfficeStage({
    deco, desk, myId: 'u1', members: TEAM.slice(0, 2), nameOf, plays: true, terracePreview: true,
    onDeed: (deed) => { deeds.push(deed); }, onOpenSpot: (person) => { spots.push(person); run.stage.setOpen('spot'); },
  }, OFFICE);
  t.after(() => run.stage.dispose());
  run.stage.setSpots(new Map());
  return { run, deeds, spots };
}

test('key-03: beside a working coworker\'s desk and chair at once, the way I face decides — towards the desk F looks at the desk, turned away F pulls the chair', async (t) => {
  const { run, deeds, spots } = await besideTheirDesk(t);
  // 장삐쭈 has only the app open: drawn working at their seat
  run.stage.applyLive({ t: 'online', ids: ['u2'] });
  run.frames(6);
  // east of their chair (1.2 cells from the seat), half a cell from the desk's corner: both reach
  const at = (dir: 'U' | 'D' | 'L' | 'R') => { run.dev.place(6.2, 6.5, dir); run.frames(3); return prompt(run); };
  assert.equal(at('U'), 'F 장삐쭈 님 책상 보기', 'facing the desk');
  assert.equal(at('D'), 'F 장삐쭈 님 의자 끌기', 'back to the desk');
  assert.equal(at('R'), 'F 장삐쭈 님 의자 끌기');
  assert.equal(at('L'), 'F 장삐쭈 님 의자 끌기', 'facing them, not the desk');
  // what F does is what the line says
  at('U'); tap(run, 'KeyF'); run.frames(3);
  assert.deepEqual([spots, deeds.filter((deed) => deed.k === 'j')], [['u2'], []]);
  run.stage.setOpen(null); run.frames(2);
  at('D'); tap(run, 'KeyF'); run.frames(3);
  assert.deepEqual(deeds.flatMap((deed) => (deed.k === 'j' ? [[deed.a, deed.to]] : [])), [['tow', 'u2']]);
  assert.deepEqual(spots, ['u2']);
});

test('key-03 · play-01: the same when they sit there in the office within hand reach (1.2 cells) — they count as their chair, so the way I face still decides', async (t) => {
  const { run, deeds, spots } = await besideTheirDesk(t);
  run.stage.applyLive({ t: 'here', people: [{ s: 'u2000000', u: 'u2', j: 1, at: { v: 1, x: 5, z: 6.5, k: 'c', p: 'p-15', d: 'U' } }] });
  run.frames(6);
  const at = (dir: 'U' | 'D') => { run.dev.place(6.2, 6.5, dir); run.frames(3); return prompt(run); };
  assert.deepEqual([at('U'), at('D')], ['F 장삐쭈 님 책상 보기', 'F 장삐쭈 님 의자 끌기']);
  tap(run, 'KeyF'); run.frames(3);
  assert.deepEqual(deeds.flatMap((deed) => (deed.k === 'j' ? [deed.a] : deed.k === 'a' ? [deed.a] : [])), ['tow'], 'no greeting');
  assert.deepEqual(spots, []);
});
