/** 행동마다 그린 동작이 진짜 무대에서 나오는가 — 설계 docs/superpowers/specs/2026-12-23-office-acting-design.md 8절 · 5-1. */
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { OFFICE_CLIP, OFFICE_CLIPS } from '../src/features/office/domain/officeActs.ts';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FACINGS } from '../src/features/office/domain/officeSprite.ts';
import type { OfficePerson } from '../src/features/office/render/OfficeScene.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeFacing, OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeDeedAsk, OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';

const C = OFFICE_CLIP, ALL = [...OFFICE_CLIPS.keys()];
interface Inside {
  me: OfficePerson; seatId: string | null; wake(): void; standUp(): void; sit(seat: unknown): void; seats(): { id: string }[];
  play: { ask(a: OfficeDeedAsk, to: string): boolean; throwTo(x: number, z: number): boolean; letGo(): boolean };
  lab: { use(walker: unknown, id: string): boolean; stop(): void; now: number; collapse(force: boolean): void }; walker: unknown;
  people: { acts: unknown; stood: Map<string, { person: OfficePerson }> };
  iceSelf: unknown;
}
const inside = (run: OfficeStageRun) => run.stage as unknown as Inside;
/** 행동마다 한 색(빨강 = 100 + 번호). 어느 칸이든 같은 그림이라 무엇이 도는지만 본다. */
const shade = (mark: number) => { const pixels = createOfficePixels(32, 48); for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([mark, 0, 0, 255], i); return pixels; };
function draw(store: OfficeAnimationStore, clips: readonly number[] = ALL, length = 6) {
  for (const clip of clips) {
    // 처음의 서 있기에는 숨쉬기가 들어 있다 — 모든 칸을 덮는다.
    for (const dir of OFFICE_FACINGS) for (let at = 0; at < length; at++) store.setPixels(clip, dir, at, shade(100 + clip));
    store.setLength(clip, length);
    store.setEnabled(clip, true);
  }
}
/** 지금 걸친 동작의 번호(걷고 서 있는 그림 그대로면 null). */
const clipOf = (person: OfficePerson | undefined) => { const mark = person?.acting?.pixels.data[0]; return mark ? mark - 100 : null; };
const worn = (run: OfficeStageRun) => clipOf(inside(run).me);
const go = (run: OfficeStageRun, frames: number) => { for (let i = 0; i < frames; i++) { inside(run).wake(); run.frames(1); } };
const watch = (run: OfficeStageRun, frames: number) => { const seen: (number | null)[] = []; for (let i = 0; i < frames; i++) { go(run, 1); if (worn(run) !== seen.at(-1)) seen.push(worn(run)); } return seen; };
const tap = (run: OfficeStageRun, code: string, more: object = {}) => { run.key('keydown', { code, ...more }); run.key('keyup', { code }); };
const TREADMILL: OfficeProp = { id: 'run-1', kind: 'treadmill', x: 9, z: 8, rot: 0 }, BENCH: OfficeProp = { id: 'press-1', kind: 'benchpress', x: 5, z: 8, rot: 0 };
const GYM: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [...DEFAULT_OFFICE_LAYOUT.props, TREADMILL, BENCH] };

test('나: 걷기 · 달리기 · 점프 · 방구 · 라이터가 그 일을 한 그 장부터 나오고, 끝나면 서 있기로 돌아온다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  draw(run.animation);
  go(run, 2);
  assert.equal(worn(run), C.STAND);
  run.key('keydown', { code: 'KeyD' }); go(run, 1);
  assert.equal(worn(run), C.WALK);
  run.key('keydown', { code: 'ShiftLeft', shiftKey: true }); go(run, 1);
  assert.equal(worn(run), C.RUN);
  run.dev.fart(); go(run, 3);
  assert.equal(worn(run), C.RUN, '달리며 뀐 방구는 달리기에 밀린다');
  run.key('keyup', { code: 'ShiftLeft' }); run.key('keyup', { code: 'KeyD' });
  assert.deepEqual(watch(run, 20).filter((clip) => clip !== C.RUN && clip !== C.WALK), [C.STAND], '멈춘 뒤에 뒤늦게 나오지 않는다');
  tap(run, 'Space'); go(run, 1);
  assert.equal(worn(run), C.JUMP);
  assert.deepEqual(watch(run, 90), [C.JUMP, C.STAND]);
  run.dev.fart(); go(run, 1);
  assert.equal(worn(run), C.FART);
  assert.deepEqual(watch(run, 60), [C.FART, C.STAND]);
});

test('라이터, 그리고 하던 한 번 도중의 새 한 번: 새것이 앞의 것을 바꾼다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  draw(run.animation);
  go(run, 2);
  assert.equal(run.stage.playMotion(2), null); go(run, 3);
  assert.equal(worn(run), 2);
  run.dev.lighter(); go(run, 1);
  assert.equal(worn(run), C.LIGHTER);
  assert.deepEqual(watch(run, 60), [C.LIGHTER, C.STAND]);
});

test('담배: 붙이기 → 피우기 → 끄기. 도는 동안 입에 물린 담배 그림만 감추고 연기는 그대로 난다. 그리지 않았으면 지금처럼 물고 있다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  const lit = () => run.dev.stats().smoke.mine, mesh = () => (inside(run).me as unknown as { cigarette: { material: { uniforms: { size: { value: { x: number } } } } } | null }).cigarette;
  const held = () => (mesh()?.material.uniforms.size.value.x ?? 0) > 0;
  run.dev.smoke(); go(run, 5);
  assert.deepEqual([worn(run), lit(), held()], [null, true, true], '아무것도 그리지 않은 사람은 지금 그대로');
  draw(run.animation, [C.SMOKE_START, C.SMOKE, C.SMOKE_END]);
  go(run, 1);
  assert.deepEqual([worn(run), held()], [C.SMOKE, false]);
  const kept = mesh();
  run.key('keydown', { code: 'KeyA' }); go(run, 3); run.key('keyup', { code: 'KeyA' }); go(run, 20);
  assert.ok(kept && mesh() === kept, '걷고 설 때마다 재질을 새로 만들지 않는다');
  run.dev.smoke();
  assert.deepEqual([lit(), watch(run, 60)], [false, [C.SMOKE_END, null]], '끈 것은 누른 그때다 — 끄는 토막을 기다리지 않는다');
  run.dev.smoke(); go(run, 1);
  assert.deepEqual([worn(run), lit()], [C.SMOKE_START, true]);
  assert.deepEqual(watch(run, 60), [C.SMOKE_START, C.SMOKE]);
  run.key('keydown', { code: 'KeyD' }); go(run, 2);
  assert.deepEqual([worn(run), held(), lit()], [null, true, true], '걷는 동안은 걷는 그림이고 담배를 문다');
  run.key('keyup', { code: 'KeyD' });
});

test('러닝머신 · 벤치프레스와, 그대로 두는 장면(쓰러짐 · 꾸미기)', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true }, GYM);
  t.after(() => run.stage.dispose());
  draw(run.animation, [C.STAND, C.WALK, C.TREADMILL]);
  go(run, 2);
  const { lab, walker } = inside(run);
  run.dev.place(9.5, 10.5, 'U'); go(run, 1);
  assert.ok(lab.use(walker, TREADMILL.id)); go(run, 2);
  assert.equal(worn(run), C.TREADMILL);
  run.animation.setEnabled(C.TREADMILL, false); go(run, 1);
  assert.equal(worn(run), C.WALK, '러닝머신을 그리지 않았으면 걷기로 대신한다');
  lab.stop(); go(run, 2);
  run.dev.place(5.5, 10.5, 'U'); go(run, 1);
  assert.ok(lab.use(walker, BENCH.id)); go(run, 2);
  assert.equal(worn(run), null, '벤치프레스를 그리지 않았으면 서 있기로 대신하지 않는다');
  draw(run.animation, [C.BENCH]); go(run, 1);
  assert.equal(worn(run), C.BENCH);
  lab.stop(); go(run, 2);
  assert.equal(worn(run), C.STAND);
  lab.collapse(true); go(run, 3);
  assert.equal(worn(run), null, '쓰러진 동안은 지금 그대로');
  assert.deepEqual(watch(run, 200), [null, C.STAND]);
  run.deco.setOn(true); go(run, 2);
  assert.equal(worn(run), null);
});

test('앉아서 뀐 방구: 앉아 있기를 그렸으면 앉은 모습이 이어지고, 안 그렸으면 방구 동작이 나온다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  draw(run.animation, [C.FART, C.SIT]);
  go(run, 1);
  inside(run).sit(inside(run).seats()[0]); go(run, 2);
  assert.equal(worn(run), C.SIT);
  run.dev.fart();
  assert.deepEqual(watch(run, 30), [C.SIT]);
  run.animation.setEnabled(C.SIT, false);
  go(run, 90);
  assert.ok(run.dev.fart()); go(run, 1);
  assert.equal(worn(run), C.FART);
});

// ─── 두 PC ───

const TEAM: OfficeMember[] = [['u1', '배한솔'], ['u2', '장삐쭈']].map(([id, name]) => ({ id, name, desk: null, avatar: null }));
interface End { u: string; run: OfficeStageRun; moves: OfficeLiveMove[]; deeds: OfficeLiveDeed[]; told: string[] }
/** 사무실을 같이 보는 두 PC. drawn 이면 둘 다 모든 행동을 그렸고, 서로의 것을 계정에서 받아 둔 채다. */
async function pair(t: TestContext, drawn: readonly number[] | null, spots: [number, number, OfficeFacing][]) {
  const ends: End[] = [];
  for (const [n, u] of ['u1', 'u2'].entries()) {
    const end = { u, moves: [], deeds: [], told: [] } as unknown as End;
    end.run = await runOfficeStage({
      myId: u, members: TEAM, plays: true, terracePreview: true, nameOf: (id) => TEAM.find((one) => one.id === id)?.name,
      onMove: (move) => { end.moves.push(move); end.told.push('m' + JSON.stringify(move)); }, onDeed: (deed) => { end.deeds.push(deed); end.told.push('d' + JSON.stringify(deed)); },
    });
    if (drawn) {
      draw(end.run.animation, drawn);
      const acts = new OfficeAnimationStore();
      draw(acts, drawn);
      inside(end.run).people.acts = { of: () => acts, heard() {}, subscribe: () => () => undefined };
    }
    end.run.dev.place(...spots[n]); go(end.run, 2);
    ends.push(end);
  }
  t.after(() => { for (const end of ends) end.run.stage.dispose(); });
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown, key = (u: string) => u.padEnd(8, '0');
  for (const end of ends) end.run.stage.applyLive({ t: 'here', people: ends.filter((one) => one !== end).map((one) => ({ s: key(one.u), u: one.u, at: one.run.stage.liveSpot(), j: 1 as const, m: 1 as const })) });
  const log: string[] = [];
  const pass = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      for (const end of ends) go(end.run, 1);
      for (const end of ends) {
        const moves = end.moves.splice(0).map((move) => parseOfficeMove(copy(move))!), deeds = end.deeds.splice(0).map((deed) => parseOfficeDeed(copy(deed))!);
        for (const other of ends) if (other !== end) {
          for (const deed of deeds) other.run.stage.applyLive({ t: 'deed', u: end.u, deed });
          for (const move of moves) other.run.stage.applyLive({ t: 'move', s: key(end.u), move });
        }
      }
      for (const end of ends) {
        const { me, play } = end.run.dev.stats(), other = [...inside(end.run).people.stood.values()].map(({ person }) => person);
        const at = ({ mesh }: OfficePerson) => [...mesh.position.toArray(), mesh.visible, (mesh.material as unknown as { uniforms: { rot: { value: number } } }).uniforms.rot.value];
        log.push(JSON.stringify([end.u, me, play.state, at(inside(end.run).me), other.map(at), end.told.length]));
      }
    }
  };
  /** 배한솔 · 장삐쭈의 동작을 각자의 화면에서, 그리고 건너편 화면에서. */
  const see = () => {
    const [a, b] = ends.map((end) => end.run), peer = (run: OfficeStageRun) => clipOf([...inside(run).people.stood.values()][0]?.person);
    return { u1: [worn(a), peer(b)], u2: [worn(b), peer(a)] };
  };
  const wait = (want: () => boolean, frames = 60) => { for (let i = 0; i < frames && !want(); i++) pass(1); assert.ok(want(), JSON.stringify(see())); };
  pass(6);
  return { a: ends[0], b: ends[1], ends, pass, see, wait, log };
}

test('둘이서: 인사 · 하이파이브 · 손잡기 · 들기 · 던지기가 두 사람 모두, 두 화면 모두에서 나온다', async (t) => {
  const { a, b, pass, see, wait } = await pair(t, ALL, [[4, 8.5, 'R'], [5, 8.5, 'L']]);
  assert.deepEqual(see(), { u1: [C.STAND, C.STAND], u2: [C.STAND, C.STAND] });
  const { play } = inside(a.run);
  assert.ok(play.ask('hi', 'u2')); pass(2);
  assert.deepEqual(see(), { u1: [C.HI, C.HI], u2: [C.STAND, C.STAND] }, '인사는 하는 사람만');
  pass(40);
  assert.ok(play.ask('five', 'u2')); pass(2);
  assert.deepEqual(see(), { u1: [C.FIVE, C.FIVE], u2: [C.FIVE, C.FIVE] }, '하이파이브는 받는 사람도');
  pass(40);
  assert.deepEqual(see(), { u1: [C.STAND, C.STAND], u2: [C.STAND, C.STAND] });
  assert.ok(play.ask('hand', 'u2')); pass(40);
  assert.deepEqual(see(), { u1: [C.HAND, C.HAND], u2: [C.HAND, C.HAND] });
  a.run.key('keydown', { code: 'KeyA' }); pass(20);
  assert.deepEqual(see(), { u1: [C.WALK, C.WALK], u2: [C.WALK, C.WALK] }, '걷는 동안은 걷기');
  a.run.key('keyup', { code: 'KeyA' }); pass(30);
  assert.ok(play.letGo()); pass(4);
  assert.deepEqual(see(), { u1: [C.STAND, C.STAND], u2: [C.STAND, C.STAND] });
  assert.ok(play.ask('lift', 'u2')); pass(12);
  assert.deepEqual(see(), { u1: [C.CARRY, C.CARRY], u2: [C.CARRIED, C.CARRIED] });
  a.run.key('keydown', { code: 'KeyD' }); pass(12);
  assert.deepEqual(see(), { u1: [C.CARRY, C.CARRY], u2: [C.CARRIED, C.CARRIED] }, '든 채 걸어도 들기');
  a.run.key('keyup', { code: 'KeyD' }); pass(30);
  assert.ok(play.throwTo(1, 0)); pass(2);
  assert.deepEqual(see(), { u1: [C.THROW, C.THROW], u2: [C.FLUNG, C.FLUNG] });
  wait(() => JSON.stringify(see()) === JSON.stringify({ u1: [C.STAND, C.STAND], u2: [C.STAND, C.STAND] }), 400);
  b.run.dev.fart(); pass(2);
  assert.deepEqual(see().u2, [C.FART, C.FART]);
  tap(b.run, 'Space'); pass(2);
  assert.deepEqual(see().u2, [C.JUMP, C.JUMP]);
  pass(60);
  b.run.dev.smoke(); pass(2);
  assert.deepEqual(see().u2, [C.SMOKE_START, C.SMOKE_START]);
  pass(40);
  assert.deepEqual(see().u2, [C.SMOKE, C.SMOKE]);
});

test('앞만 그린 걷기: 옆으로 걸을 때 선 채 미끄러지지 않고 원래의 걷는 그림이 나온다 — 내 화면도 동료의 화면도', async (t) => {
  const { a, b, pass, see } = await pair(t, [], [[4, 8.5, 'D'], [5, 10.5, 'L']]);
  const acts = inside(b.run).people.acts as { of(): OfficeAnimationStore };
  for (const store of [a.run.animation, acts.of()]) {
    for (let at = 0; at < 6; at++) store.setPixels(C.WALK, 'D', at, shade(100 + C.WALK));
    store.setLength(C.WALK, 6);
    store.setEnabled(C.WALK, true);
  }
  a.run.key('keydown', { code: 'KeyS' }); pass(20);
  assert.deepEqual(see().u1, [C.WALK, C.WALK]);
  a.run.key('keyup', { code: 'KeyS' }); pass(30);
  const frames = new Set<string>();
  a.run.key('keydown', { code: 'KeyD' }); pass(12);
  for (let i = 0; i < 40; i++) {
    pass(1); frames.add(inside(a.run).me.frame);
    assert.deepEqual([inside(a.run).me, [...inside(b.run).people.stood.values()][0].person].map((person) => person.acting), [null, null], '아무 동작도 걸치지 않았다');
  }
  assert.ok(frames.size > 1, '걷는 그림이 바뀐다');
  a.run.key('keyup', { code: 'KeyD' });
});

test('돌아서며 하는 인사: 상대를 보는 쪽만 그려도 그 첫 장부터 두 화면 모두에서 나온다', async (t) => {
  const { a, b, pass, see } = await pair(t, [], [[4, 8.5, 'U'], [5, 8.5, 'U']]);
  const acts = inside(b.run).people.acts as { of(): OfficeAnimationStore };
  for (const store of [a.run.animation, acts.of()]) {
    for (let at = 0; at < 8; at++) store.setPixels(C.HI, 'R', at, shade(100 + C.HI));
    store.setLength(C.HI, 8);
    store.setEnabled(C.HI, true);
  }
  assert.ok(inside(a.run).play.ask('hi', 'u2')); pass(2);
  assert.equal(inside(a.run).me.frame[0], 'R');
  assert.deepEqual(see().u1, [C.HI, C.HI]);
  pass(60);
  assert.deepEqual(see().u1, [null, null]);
});

test('달리며 던지면 던지기는 달리기에 밀려 사라진다 — 동료의 화면에서도 멈춘 뒤에 뒤늦게 나오지 않는다', async (t) => {
  const { a, pass, see } = await pair(t, [C.STAND, C.WALK, C.RUN, C.THROW], [[4, 8.5, 'R'], [5, 8.5, 'L']]);
  const { play } = inside(a.run), seen: (number | null)[][] = [];
  const look = (frames: number) => { for (let i = 0; i < frames; i++) { pass(1); seen.push(see().u1); } };
  assert.ok(play.ask('lift', 'u2')); pass(12);
  a.run.key('keydown', { code: 'KeyA' }); pass(15);
  assert.ok(play.throwTo(1, 0)); look(12);
  a.run.key('keyup', { code: 'KeyA' }); look(60);
  assert.deepEqual(seen.filter((two) => two.includes(C.THROW)), []);
  assert.deepEqual(see().u1, [C.STAND, C.STAND]);
});

test('얼음땡 동안에는 나도 동료처럼 그린 동작이 없고, 동작 단축키도 받지 않는다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  draw(run.animation);
  go(run, 2);
  assert.equal(worn(run), C.STAND);
  const { iceStart, iceStop } = run.stage as unknown as { iceStart(index: number, ids: string[]): unknown; iceStop(): void };
  assert.ok(iceStart.call(run.stage, 0, ['me', 'u2'])); go(run, 3);
  assert.equal(worn(run), null);
  assert.match(run.stage.playMotion(1) ?? '', /얼음땡/);
  run.key('keydown', { code: 'KeyD' }); go(run, 5);
  assert.equal(worn(run), null);
  run.key('keyup', { code: 'KeyD' });
  iceStop.call(run.stage); go(run, 30);
  assert.equal(worn(run), C.STAND);
});

test('들기를 그리지 않은 사람이 든 채 걸으면 걷기이고, 들린 사람은 그리지 않았으면 서 있기로 대신하지 않는다', async (t) => {
  const { a, pass, see } = await pair(t, [C.STAND, C.WALK], [[4, 8.5, 'R'], [5, 8.5, 'L']]);
  assert.ok(inside(a.run).play.ask('lift', 'u2')); pass(12);
  assert.deepEqual(see(), { u1: [C.STAND, C.STAND], u2: [null, null] });
  a.run.key('keydown', { code: 'KeyD' }); pass(12);
  assert.deepEqual(see(), { u1: [C.WALK, C.WALK], u2: [null, null] });
  a.run.key('keyup', { code: 'KeyD' });
});

test('그린 두 사람과 안 그린 두 사람: 같은 키에 자리 · 높이 · 각 · 놀이 · 보낸 소식이 장마다 같다. 안 그렸으면 걸친 동작이 한 장도 없다', async (t) => {
  t.mock.method(Math, 'random', () => 0.3);   // 불에 튀어 오르는 쪽 · 버릇이 나오는 때
  const act = async (drawn: readonly number[] | null) => {
    const { a, b, pass, see, log, ends } = await pair(t, drawn, [[4, 8.5, 'R'], [5, 8.5, 'L']]);
    const seen = new Set<number | null>(), step = (frames: number) => { for (let i = 0; i < frames; i++) { pass(1); for (const two of Object.values(see())) two.forEach((clip) => seen.add(clip)); } };
    const { play } = inside(a.run), hold = (end: End, code: string, frames: number) => { end.run.key('keydown', { code }); step(frames); end.run.key('keyup', { code }); };
    play.ask('hi', 'u2'); step(1);
    play.ask('five', 'u2'); step(30);
    play.ask('hand', 'u2'); step(10); hold(a, 'KeyA', 25); step(20); play.letGo(); step(10);
    tap(b.run, 'Space'); hold(b, 'KeyW', 10); b.run.dev.fart(); step(4); b.run.dev.lighter(); step(200); b.run.dev.smoke(); step(20); hold(b, 'KeyS', 10); step(10);
    play.ask('lift', 'u2'); step(12); hold(a, 'KeyD', 15); step(8); play.throwTo(1, 0); step(150);
    return { log, seen, told: ends.map(({ told }) => told.map((one) => one.replace(/"[0-9a-f]{8,}"/g, ''))) };
  };
  const plain = await act(null), acting = await act(ALL);
  assert.deepEqual([...plain.seen], [null]);
  assert.ok(acting.seen.has(C.FLUNG) && acting.seen.has(C.THROW) && acting.seen.has(C.HAND) && acting.seen.has(C.JUMP), [...acting.seen].join());
  assert.ok(plain.told[1].length > 5);
  assert.deepEqual(acting.told, plain.told);
  assert.deepEqual(acting.log, plain.log);
});
