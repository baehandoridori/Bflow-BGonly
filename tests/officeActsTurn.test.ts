/** 지금 하는 일 → 도는 동작의 차례 — 설계 docs/superpowers/specs/2026-12-23-office-acting-design.md 8-2 · 5-1 · 7-6. 한 장은 16ms 로 흘린다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CLIP, OFFICE_CLIPS } from '../src/features/office/domain/officeActs.ts';
import type { OfficeOnce } from '../src/features/office/domain/officeActs.ts';
import { OFFICE_HABIT, OFFICE_IDLE, OfficeActsTurn } from '../src/features/office/domain/officeActsTurn.ts';
import type { OfficeDoing } from '../src/features/office/domain/officeActsTurn.ts';
import { OfficeAnimationStore, officeHandDrawn, officeRestyled } from '../src/features/office/domain/officeAnimation.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeArtFromPalette, officeDefaultArt, officePalette } from '../src/features/office/domain/officeSprite.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';

const C = OFFICE_CLIP, art = officeDefaultArt();
/** 이 칸 줄들을 그려서 켜 둔 동작(길이는 칸 줄마다). */
function drawn(clips: Record<number, number>): OfficeAnimationStore {
  const store = new OfficeAnimationStore();
  for (const [key, length] of Object.entries(clips)) {
    const clip = Number(key);
    for (const dir of OFFICE_FACINGS) for (let at = 0; at < length; at++) store.setPixels(clip, dir, at, art[at % 2 ? 'U' : 'D']);
    store.setLength(clip, length);
    store.setEnabled(clip, true);
  }
  return store;
}
class Body {
  now = 10_000; reduce = false; dir: OfficeFacing = 'D'; readonly turn = new OfficeActsTurn();
  private readonly acts: OfficeAnimationStore;
  constructor(acts: OfficeAnimationStore) { this.acts = acts; }
  /** 한 장: [도는 칸 줄, 칸]. 아무것도 돌지 않으면 null. */
  see(doing: Partial<OfficeDoing> = {}, ms = 16): [number, number] | null {
    this.now += ms;
    const run = this.turn.step({ ...OFFICE_IDLE, ...doing }, this.dir, this.acts, this.now, this.reduce);
    return run && [run.clip, this.turn.frame(run, this.now, this.reduce)];
  }
  /** 이만큼(ms) 흘리며 차례로 돈 칸 줄들. */
  watch(ms: number, doing: Partial<OfficeDoing> = {}): (number | null)[] {
    const seen: (number | null)[] = [];
    for (let t = 0; t < ms; t += 16) { const clip = this.see(doing)?.[0] ?? null; if (clip !== seen.at(-1)) seen.push(clip); }
    return seen;
  }
  did(once: OfficeOnce, wait = false) { this.turn.want(once, this.now, wait); }
  get due() { return this.turn.due(this.turn.step({ ...OFFICE_IDLE }, this.dir, this.acts, this.now, this.reduce), this.now, this.reduce, this.acts); }
}
const everything = () => drawn(Object.fromEntries(OFFICE_CLIPS.map((_, index) => [index, 3])));

test('차례: 모두 그렸으면 위의 것이 이긴다', () => {
  const body = new Body(everything()), all: OfficeDoing = { scene: null, jump: true, moving: true, running: true, seated: false, smoking: true };
  assert.equal(body.see({ ...all, scene: 'keep' }), null);
  for (const [scene, clip] of [['carried', C.CARRIED], ['flung', C.FLUNG], ['carry', C.CARRY], ['treadmill', C.TREADMILL], ['bench', C.BENCH]] as const) {
    assert.deepEqual(body.see({ ...all, scene }), [clip, 0], scene);
  }
  assert.deepEqual(body.see({ ...all, scene: 'hand' }), [C.JUMP, 0]);
  assert.deepEqual(body.see({ moving: true, running: true, smoking: true, scene: 'hand' }), [C.RUN, 0], '걷는 동안은 걷기 · 달리기');
  assert.deepEqual(body.see({ moving: true, smoking: true }), [C.WALK, 0]);
  assert.deepEqual(body.see({ scene: 'hand', smoking: true }), [C.HAND, 0]);
  assert.equal(body.see({ smoking: true })![0], C.SMOKE);
  assert.equal(body.see({ smoking: true, seated: true })![0], C.SIT_START, '앉아서 피우면 앉아 있기가 이긴다');
});

test('그리지 않은 행동은 건너뛰고, 들려 있기 · 날아가기 · 벤치프레스는 지금 그림 그대로다', () => {
  const body = new Body(drawn({ [C.STAND]: 3, [C.WALK]: 6, [C.HABIT]: 3, [C.SMOKE]: 3, 1: 3 }));
  assert.equal(body.see()![0], C.STAND);
  for (const scene of ['keep', 'carried', 'flung', 'bench'] as const) assert.deepEqual(body.watch(400, { scene, smoking: true }), [null], scene);
  assert.equal(body.see({ scene: 'carry' })![0], C.STAND, '든 사람이 들기를 안 그렸으면 서 있기');
  assert.equal(body.see({ scene: 'carry', moving: true })![0], C.WALK);
  assert.equal(body.see({ scene: 'hand' })![0], C.STAND);
  assert.equal(body.see({ jump: true })![0], C.STAND);
  // 러닝머신 → 달리기 → 걷기.
  assert.equal(body.see({ scene: 'treadmill', moving: true })![0], C.WALK);
  assert.equal(new Body(drawn({ [C.STAND]: 3 })).see({ scene: 'treadmill', moving: true }), null, '아무것도 없으면 지금의 걷는 그림');
  assert.equal(new Body(drawn({ [C.STAND]: 3 })).see({ moving: true }), null, '걷기를 안 그렸으면 서 있기가 아니라 지금의 걷는 그림');
});

test('달리기를 걷기로 대신하면 1.6배로 빨라지고, 걷다가 달려도 보던 칸에서 이어진다', () => {
  const body = new Body(drawn({ [C.WALK]: 8 }));
  body.see({ moving: true });
  let last = 0;
  for (let i = 0; i < 20; i++) last = body.see({ moving: true })![1];
  assert.equal(last, 3, '320ms = 3칸');
  const [, on] = body.see({ moving: true, running: true })!;
  assert.ok(on === 3 || on === 4, String(on));
  const from = body.now, seen = new Set<number>();
  while (body.now - from < 1000) seen.add(body.see({ moving: true, running: true })![1]);
  assert.equal(seen.size, 8);
  // 1초에 19.2칸: 걷기 그대로면 12칸이다.
  const fast = new Body(drawn({ [C.WALK]: 48 }));
  fast.see({ moving: true, running: true });
  let cell = 0;
  while (fast.now < 11_016) cell = fast.see({ moving: true, running: true })![1];
  assert.equal(cell, 19);
});

test('한 번 하는 것: 일이 일어난 그 장에 첫 칸, 새것이 앞의 것을 바꾸고, 다 하면 다음 차례로', () => {
  const body = new Body(everything());
  body.see();
  for (const [once, clip] of [['fart', C.FART], ['hi', C.HI], ['five', C.FIVE], ['throw', C.THROW], ['lighter', C.LIGHTER], [2, 2]] as const) {
    body.did(once);
    assert.deepEqual(body.see(), [clip, 0], String(once));
    body.see();
  }
  assert.deepEqual(body.watch(600), [2, C.STAND]);
  body.did(1);
  assert.deepEqual(body.see({ seated: true }), [C.SEAT + 1, 0], '앉은 그 장에 누른 동작이 앉을 때의 동작을 이긴다');
});

test('걷기에 밀린 것은 그 자리에서 버린다. 서서 하는 일은 걸음이 멈출 때까지 잠깐 기다린다', () => {
  const body = new Body(everything());
  body.see({ moving: true });
  body.did('fart');
  assert.deepEqual(body.watch(100, { moving: true }), [C.WALK]);
  assert.deepEqual(body.watch(500), [C.STAND], '멈춘 뒤에 뒤늦은 방구 동작이 나오지 않는다');
  body.did('hi', true);
  assert.deepEqual(body.watch(300, { moving: true }), [C.WALK]);
  assert.deepEqual(body.see(), [C.HI, 0], '동료의 걸음이 늦게 멈춰도 인사는 보인다');
  body.see({ moving: true });
  assert.deepEqual(body.watch(500), [C.STAND], '걸어서 끊긴 인사는 이어지지 않는다');
  body.did(1, true);
  body.watch(1200, { moving: true });
  assert.deepEqual(body.watch(300), [C.STAND], '1초가 지나면 버린다');
  // 그리지 않은 걷기도 걷기다: 지금의 걷는 그림이 이긴다.
  const plain = new Body(drawn({ [C.FART]: 6 }));
  plain.see({ moving: true });
  plain.did('fart');
  assert.deepEqual(plain.watch(300, { moving: true }), [null]);
  assert.deepEqual(plain.watch(300), [null]);
});

test('점프: 뛴 그 장부터. 그린 것이 짧으면 뜬 채로 다음 차례, 길면 내려설 때 잘린다', () => {
  const short = new Body(drawn({ [C.STAND]: 3, [C.JUMP]: 2 }));
  short.see();
  assert.deepEqual(short.see({ jump: true }), [C.JUMP, 0]);
  assert.deepEqual(short.watch(500, { jump: true }), [C.JUMP, C.STAND]);
  short.see();
  assert.deepEqual(short.see({ jump: true }), [C.JUMP, 0], '다시 뛰면 처음부터');
  const long = new Body(drawn({ [C.STAND]: 3, [C.JUMP]: 20, [C.WALK]: 4 }));
  long.see({ jump: true });
  assert.deepEqual(long.watch(560, { jump: true, moving: true }), [C.JUMP]);
  assert.equal(long.see({ moving: true })![0], C.WALK);
  assert.equal(long.see()![0], C.STAND);
});

test('담배: 서서 붙이면 시작 → 반복, 끄면 끝. 걸으며 붙였거나 인사로 끊겼으면 바로 반복이다', () => {
  const body = new Body(everything());
  body.see();
  assert.deepEqual(body.see({ smoking: true }), [C.SMOKE_START, 0]);
  assert.deepEqual(body.watch(500, { smoking: true }), [C.SMOKE_START, C.SMOKE]);
  body.did('hi');
  assert.deepEqual(body.watch(500, { smoking: true }), [C.HI, C.SMOKE]);
  assert.deepEqual(body.see(), [C.SMOKE_END, 0]);
  assert.deepEqual(body.watch(500), [C.SMOKE_END, C.STAND]);
  body.see({ moving: true });
  body.see({ moving: true, smoking: true });
  assert.equal(body.see({ smoking: true })![0], C.SMOKE);
  body.see({ moving: true, smoking: true });
  body.see({ moving: true });
  assert.equal(body.see()![0], C.STAND, '걷다가 다 피웠으면 끄는 동작은 없다');
  // 손잡고 붙이면 손잡기가 이긴다: 붙이는 동작도 끼어들지 않는다.
  body.see({ scene: 'hand' });
  assert.deepEqual(body.watch(300, { scene: 'hand', smoking: true }), [C.HAND]);
});

test('버릇: 가만히 있은 지 20~60초에 한 번, 무엇에든 밀리고, 움직이면 처음부터 다시 센다', () => {
  const body = new Body(drawn({ [C.STAND]: 3, [C.HABIT]: 6, [C.SIT]: 3, [C.SEAT_HABIT]: 6, [C.FART]: 3 }));
  const wait = (doing: Partial<OfficeDoing>, habit: number) => { const from = body.now; while (body.see(doing)![0] !== habit) assert.ok(body.now - from < OFFICE_HABIT.to + 50, '60초 안에 나온다'); return body.now - from; };
  body.see();
  assert.ok(wait({}, C.HABIT) >= OFFICE_HABIT.from - 50);
  body.did('fart');
  assert.deepEqual(body.watch(300), [C.FART, C.STAND], '버릇 가운데 뀌면 방구');
  body.see({ moving: true });
  assert.ok(wait({}, C.HABIT) >= OFFICE_HABIT.from - 50);
  body.see({ seated: true });
  assert.ok(wait({ seated: true }, C.SEAT_HABIT) >= OFFICE_HABIT.from - 50);
  // 서 있기를 그리지 않았어도 버릇은 나온다(그리고 그때를 위해 무대를 깨운다).
  const only = new Body(drawn({ [C.HABIT]: 6 }));
  only.see();
  const { due } = only;
  assert.ok(due >= only.now + OFFICE_HABIT.from - 50 && due <= only.now + OFFICE_HABIT.to);
  only.see({}, due - only.now + 1);
  assert.equal(only.see()![0], C.HABIT);
  // 움직임을 줄였으면 하지 않는다.
  const still = new Body(drawn({ [C.HABIT]: 6 }));
  still.reduce = true;
  assert.deepEqual(still.watch(61_000), [null]);
  assert.equal(still.due, 0);
});

test('일부 방향만 그린 동작: 그리지 않은 쪽을 볼 때는 그리지 않은 것으로 친다. 길이 밖에 남은 그림도 세지 않는다', () => {
  const store = drawn({ [C.WALK]: 6, [C.STAND]: 3 });
  for (const dir of ['D', 'R'] as const) store.setPixels(C.RUN, dir, dir === 'D' ? 0 : 9, art.D);
  store.setLength(C.RUN, 6);
  store.setEnabled(C.RUN, true);
  const body = new Body(store), run = { moving: true, running: true };
  assert.equal(body.see(run)![0], C.RUN);
  body.dir = 'L';
  assert.equal(body.see(run)![0], C.WALK, '왼쪽 달리기는 비어 있다 — 걷기로');
  body.dir = 'R';
  assert.equal(body.see(run)![0], C.WALK, '길이 밖의 그림은 나오지 않으므로 없는 것이다');
  assert.deepEqual([store.drawn(C.RUN), store.drawn(C.RUN, 'D'), store.drawn(C.RUN, 'L')], [true, true, false]);
});

test('버릇: 창이 가려져 때를 놓쳤으면 돌아온 첫 장에 하지 않고 다시 정한다', () => {
  const body = new Body(drawn({ [C.STAND]: 3, [C.HABIT]: 6 }));
  body.see();
  assert.equal(body.see({}, 600_000)![0], C.STAND);
  const back = body.now;
  while (body.see()![0] !== C.HABIT) assert.ok(body.now - back < OFFICE_HABIT.to + 50);
  assert.ok(body.now - back >= OFFICE_HABIT.from - 50);
});

test('저절로 도는 반복은 모두의 눈금에서, 움직여 시작한 반복은 그 순간부터 센다. 그대로인 칸에서는 깨우지 않는다', () => {
  const store = new OfficeAnimationStore();
  for (const clip of [C.STAND, C.WALK]) {
    for (const dir of OFFICE_FACINGS) { store.setPixels(clip, dir, 0, art.D); store.setPixels(clip, dir, 6, art.U); }
    store.setLength(clip, 12);
    store.setEnabled(clip, true);
  }
  const turn = new OfficeActsTurn(), cell = 1000 / 12;
  let run = turn.step(OFFICE_IDLE, 'D', store, 10_010, false);
  assert.equal(run!.shared, true);
  const beat = turn.due(run, 10_010, false, store) / cell;
  assert.ok(Math.abs(beat - Math.round(beat)) < 1e-6, '눈금 위에서 깨운다');
  run = turn.step({ ...OFFICE_IDLE, moving: true }, 'D', store, 10_030, false);
  assert.ok(Math.abs(turn.due(run, 10_030, false, store) - (10_030 + 6 * cell)) < 1e-6);
});

test('걷기 예시: 지금 걷는 그림의 네 장면이고, 손으로 그린 것으로 세지 않으며, 옷을 갈아입으면 새 옷으로', () => {
  const store = new OfficeAnimationStore(), red = officeArtFromPalette(officePalette('#2f2a35', '#d63031', '#3a3d52', '#f1c9a5'));
  store.sample(C.WALK, red);
  const { length, tracks } = store.getState().slots[C.WALK];
  assert.equal(length, 6);
  for (const dir of OFFICE_FACINGS) assert.deepEqual(Object.values(tracks[dir]), ([0, 1, 0, 2] as const).map((leg) => officeWiden(deriveOfficeWalkFrame(red[dir], dir, leg))));
  assert.deepEqual(officeHandDrawn(store.getState().slots), []);
  const next = officeRestyled(store.getState().slots, art);
  assert.deepEqual(next[C.WALK].tracks.L[1], officeWiden(deriveOfficeWalkFrame(art.L, 'L', 1)));
});

test('담배의 세 토막은 함께 켜고 끈다', () => {
  const store = new OfficeAnimationStore();
  store.setEnabled(C.SMOKE_END, true);
  assert.deepEqual([C.SMOKE, C.SMOKE_START, C.SMOKE_END].map((clip) => store.getState().slots[clip].enabled), [true, true, true]);
  const slots = store.getState().slots.map((slot, index) => (index === C.SMOKE_START ? { ...slot, enabled: false } : slot));
  assert.equal(officeRestyled(slots, art)[C.SMOKE_START].enabled, true);
});
