/** 앉은 동작의 재생 — 설계 docs/superpowers/specs/2026-12-23-office-acting-design.md 7-2 · 7-6 · 5-1. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { OFFICE_CLIP } from '../src/features/office/domain/officeActs.ts';
import type { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FACINGS } from '../src/features/office/domain/officeSprite.ts';
import type { OfficePerson } from '../src/features/office/render/OfficeScene.ts';

const inside = (run: OfficeStageRun) => run.stage as unknown as { me: OfficePerson; seatId: string | null; motion: { due: number }; seats(): { id: string; open?: boolean }[]; sit(seat: unknown): void; standUp(): void; wake(): void };
/** 이만큼의 장을 넘긴다(쉬는 무대도 깨운다 — 시험의 시계는 장이 넘어갈 때만 간다). */
const go = (run: OfficeStageRun, frames: number) => { for (let i = 0; i < frames; i++) { inside(run).wake(); run.frames(1); } };
/** 칸마다 한 색의 그림(빨강이 번호). 넓게 그리면 몸 밖에도 점이 있다. */
const shade = (mark: number, wide = false) => { const pixels = createOfficePixels(wide ? 64 : 32, wide ? 64 : 48); for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([mark, 0, 0, 255], i); return pixels; };
function draw(store: OfficeAnimationStore, clip: number, marks: number[], length: number, wide = false) {
  for (const dir of OFFICE_FACINGS) marks.forEach((mark, at) => store.setPixels(clip, dir, at, shade(mark, wide)));
  store.setLength(clip, length);
}
const drawSit = (store: OfficeAnimationStore) => {
  draw(store, OFFICE_CLIP.SIT_START, [11, 12], 2);
  draw(store, OFFICE_CLIP.SIT, [21, 22, 23], 3);
  draw(store, OFFICE_CLIP.SIT_END, [31, 32], 2);
  store.setEnabled(OFFICE_CLIP.SIT, true);
};
/** 지금 걸친 그림의 번호(걷는 그림이면 0). 한 칸(5장)씩 넘기며 이어서 본 것. */
const worn = (run: OfficeStageRun) => inside(run).me.acting?.pixels.data[0] ?? 0;
const watch = (run: OfficeStageRun, frames: number) => { const seen: number[] = []; for (let i = 0; i < frames; i++) { go(run, 1); const now = worn(run); if (now !== seen.at(-1)) seen.push(now); } return seen; };
const sit = (run: OfficeStageRun) => { const stage = inside(run); stage.sit(stage.seats()[0]); };

test('앉으면 시작 한 번 → 반복, 일어서면 끝 한 번. 앉은 것은 누른 그 장부터이고 시작 토막을 기다리지 않는다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  drawSit(run.animation);
  go(run, 2);
  assert.equal(worn(run), 0, '서 있을 때는 그리지 않은 서 있기 그대로');
  sit(run);
  go(run, 1);
  assert.deepEqual([worn(run), inside(run).seatId !== null], [11, true]);
  assert.deepEqual(watch(run, 60).slice(0, 6), [11, 12, 21, 22, 23, 21]);
  inside(run).standUp();
  go(run, 1);
  assert.equal(worn(run), 31);
  assert.deepEqual(watch(run, 40), [31, 32, 0]);
});

test('일어서며 바로 걸으면 끝은 잘린다. 앉자마자 일어서도 토막이 겹치거나 남지 않는다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  drawSit(run.animation);
  go(run, 2);
  sit(run); go(run, 1);
  assert.equal(worn(run), 11);
  inside(run).standUp(); go(run, 1);
  assert.equal(worn(run), 31);
  run.key('keydown', { code: 'KeyS' });
  go(run, 2);
  assert.equal(worn(run), 0, '걷는 그림으로 바로 바뀐다');
  assert.ok(run.dev.stats().me.moving);
  run.key('keyup', { code: 'KeyS' });
  go(run, 20);
  assert.equal(worn(run), 0, '멈춰도 잘린 토막이 되살아나지 않는다');
});

test('방구로 들썩여도 앉아 있기는 이어지고, 꾸미기를 마치면 다시 앉는 동작 없이 이어서 한다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  drawSit(run.animation);
  sit(run); go(run, 30);
  run.dev.fart();
  assert.ok(watch(run, 20).every((mark) => mark >= 21 && mark <= 23));
  run.deco.setOn(true);
  go(run, 3);
  assert.equal(worn(run), 0);
  run.deco.setOn(false);
  assert.ok(watch(run, 20).slice(1).every((mark) => mark >= 21 && mark <= 23));
});

test('앉은 채 Ctrl+1~4: 앉아서 하는 동작이 누른 장의 첫 칸부터 돌고 앉아 있기로 돌아온다. 안 그렸으면 그 까닭을 알린다', async (t) => {
  const said: string[] = [];
  const run = await runOfficeStage({ myId: 'me', terracePreview: true, onNotice: (text) => { said.push(text); } });
  t.after(() => run.stage.dispose());
  drawSit(run.animation);
  draw(run.animation, 1, [51], 12); run.animation.setEnabled(1, true);
  draw(run.animation, OFFICE_CLIP.SEAT + 1, [41, 42], 2, true);
  sit(run); go(run, 40);
  assert.equal(run.stage.playMotion(1), '내 캐릭터 → 동작 애니메이션에서 앉아서 1 사용을 켜세요.');
  run.animation.setEnabled(OFFICE_CLIP.SEAT + 1, true);
  const press = (n: number) => run.key('keydown', { code: 'Digit' + n, ctrlKey: true, stopImmediatePropagation() {} });
  press(1); go(run, 1);
  assert.equal(worn(run), 41, '서서 하는 동작 1(51)이 아니다');
  assert.equal(inside(run).me.acting!.pixels.w, 64);
  assert.ok(inside(run).seatId, '앉은 채다');
  assert.deepEqual(watch(run, 14).slice(0, 3), [41, 42, 21]);
  press(2); go(run, 1);
  assert.equal(said.at(-1), '앉아서 하는 동작 2를 아직 그리지 않았어요.');
});

test('움직임을 줄였으면 앉아 있기는 첫 칸에 멈추고 앉고 일어서는 토막은 하지 않는다. 숨쉬기와 누른 동작은 그대로 돈다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true, reduceMotion: true });
  t.after(() => run.stage.dispose());
  drawSit(run.animation);
  draw(run.animation, OFFICE_CLIP.SEAT + 1, [41, 42], 2); run.animation.setEnabled(OFFICE_CLIP.SEAT + 1, true);
  go(run, 2);
  sit(run);
  assert.deepEqual(watch(run, 40), [21]);
  assert.equal(inside(run).motion.due, 0, '깨울 까닭도 없다');
  assert.equal(run.stage.playMotion(1), null);
  assert.deepEqual(watch(run, 20), [41, 42, 21]);
  inside(run).standUp();
  assert.deepEqual(watch(run, 10), [0]);
});

test('사무실을 연 때부터 앉아 있던 동료 · 그림이 그대로인 칸: 시작 토막 없이 반복부터, 바뀔 때만 깨운다', async (t) => {
  const run = await runOfficeStage({ myId: 'me', terracePreview: true });
  t.after(() => run.stage.dispose());
  draw(run.animation, OFFICE_CLIP.SIT, [21], 24);
  for (const dir of OFFICE_FACINGS) run.animation.setPixels(OFFICE_CLIP.SIT, dir, 12, shade(22));
  run.animation.setEnabled(OFFICE_CLIP.SIT, true);
  sit(run); go(run, 1);
  const due = inside(run).motion.due;
  go(run, 20);
  assert.equal(inside(run).motion.due, due, '같은 그림인 열두 칸 동안에는 다시 깨우지 않는다');
  const beat = due * 12 / 1000;
  assert.ok(Math.abs(beat - Math.round(beat)) < 0.02, `${beat}: 모두가 같은 초당 12칸 시계의 눈금`);
});

test('동작을 그린 사람과 안 그린 사람: 같은 키에 자리 · 앉은 자리 · 가스 · 보낸 소식이 장마다 같다', async (t) => {
  const run = async (drawn: boolean) => {
    const told: string[] = [];
    const one = await runOfficeStage({ myId: 'me', terracePreview: true, onMove: (move) => { told.push('m' + JSON.stringify(move)); }, onDeed: (deed) => { told.push('d' + JSON.stringify(deed)); } });
    t.after(() => one.stage.dispose());
    if (drawn) { drawSit(one.animation); for (const clip of [0, 1]) { draw(one.animation, clip, [61, 62, 63], 6, true); one.animation.setEnabled(clip, true); } }
    const log: string[] = [];
    const pass = (frames: number) => { for (let i = 0; i < frames; i++) { go(one, 1); const { me } = one.dev.stats(); log.push(JSON.stringify([me, inside(one).seatId, inside(one).me.mesh.position.toArray(), told.length])); } };
    const tap = (code: string, frames = 1) => { one.key('keydown', { code }); pass(frames); one.key('keyup', { code }); };
    pass(3);
    tap('KeyD', 12); tap('KeyG'); pass(6); tap('KeyW', 20);
    sit(one); pass(4); tap('KeyG'); pass(10);
    inside(one).standUp(); tap('KeyS', 15); pass(10);
    return { log, told };
  };
  const plain = await run(false), acting = await run(true);
  assert.deepEqual(acting.told.map((one) => one.replace(/"[0-9a-f]{8,}"/g, '')), plain.told.map((one) => one.replace(/"[0-9a-f]{8,}"/g, '')));
  assert.deepEqual(acting.log, plain.log);
});
