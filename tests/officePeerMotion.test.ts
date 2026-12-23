import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { OfficeLiveRoom, officeKoreanDay, OFFICE_MOTION_BYTES, parseOfficeMotionFrame } from '../src/shared/officeLive.ts';
import type { OfficeLiveEvent, OfficeMotionFrame } from '../src/shared/officeLive.ts';
import { decodeOfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import { OfficeAnimationStore, officeAnimation } from '../src/features/office/domain/officeAnimation.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { OfficeMotionSender, officeGaze, packOfficeMotion, unpackOfficeMotion } from '../src/features/office/domain/officeMotion.ts';
import type { OfficePerson } from '../src/features/office/render/OfficeScene.ts';
import { officePersonTexture } from '../src/features/office/render/officeTexture.ts';

function custom() {
  const eyes = decodeOfficeEyes(null);
  eyes.enabled = true;
  eyes.poses.D[0] = { x: 3, y: 4, w: 3, h: 1, pupil: { 1: '#00ffee' }, fill: '#123456', rangeX: 1, rangeY: 0 };
  const editor = new OfficeAnimationStore();
  for (const i of [0, 1, 2]) {
    const pixels = officeDefaultArt().D;
    pixels.data.set([99, 40, i, 255], 0);
    editor.setPixels(i, 'D', 0, pixels);
    editor.setEnabled(i, i !== 2);
  }
  editor.blank(1, 'D', 35);
  editor.setLength(1, 30);
  editor.dispose();
  return { eyes, slots: editor.getState().slots };
}

const delay = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
async function until(test: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (test()) return;
    await delay(10);
  }
  assert.fail('동작 적용 대기 시간 초과');
}

test('눈과 실제 재생하는 키만 압축한다. 사용하지 않는 동작과 범위 밖 그림은 제외한다', async () => {
  const { eyes, slots } = custom();
  const p = await packOfficeMotion(eyes, slots);
  assert.ok(p && p.length <= OFFICE_MOTION_BYTES);
  const decoded = await unpackOfficeMotion(p);
  assert.deepEqual(decoded.eyes, eyes);
  const clips = decoded.animation.getState().slots;
  assert.deepEqual(clips[1].tracks.D[0], slots[1].tracks.D[0]);
  assert.equal(clips[1].tracks.D[35], undefined);
  assert.deepEqual(clips[2].tracks.D, {});
  const disabled = new OfficeAnimationStore();
  assert.equal(await packOfficeMotion(decodeOfficeEyes(null), disabled.getState().slots), '');
  for (let i = 0; i < 5; i++) {
    if (i) disabled.sample(i, officeDefaultArt());
    disabled.setEnabled(i, true);
  }
  const all = await packOfficeMotion(eyes, disabled.getState().slots);
  assert.deepEqual((await unpackOfficeMotion(all)).animation.getState().slots, disabled.getState().slots);
  disabled.dispose();
});

test('세션별 방송은 크기와 범위를 제한하고 구버전, 사칭, 압축 폭탄을 무시한다', async () => {
  const basic = { v: 1, k: 'm', g: 9, a: 4 } as const;
  for (const invalid of [{ v: 0 }, { k: 'x' }, { a: 5 }, { g: 0.5 }, { g: 25 }, { p: '....' }, { p: 'AAAA'.repeat(8193) }]) {
    assert.equal(parseOfficeMotionFrame({ ...basic, ...invalid }), null);
  }
  assert.deepEqual(parseOfficeMotionFrame({ ...basic, u: 'fake', x: 320, y: 800 }), basic);
  await assert.rejects(unpackOfficeMotion(deflateSync(Buffer.alloc(1_600_000)).toString('base64')));
  await assert.rejects(unpackOfficeMotion('AAAA'));
  const events: OfficeLiveEvent[] = [], out: unknown[] = [];
  const usage = { day: officeKoreanDay(Date.now()), sent: 0, billed: 0, received: 0, requests: 0 };
  const room = new OfficeLiveRoom({ me: 'me', usage, event: ev => events.push(ev), out: frame => out.push(frame) });
  room.setPeople(['me', 'a']);
  room.enter('session0');
  const hello = room.hello();
  room.presence({ session0: [hello] });
  room.deed(basic);
  assert.equal(out.length, 0);
  room.presence({ session0: [hello], session1: [{ ...hello, u: 'a' }], session2: [hello] });
  room.deed(basic);
  assert.deepEqual(out, [{ ...basic, s: 'session0' }]);
  for (const s of ['unknown0', 'session2']) room.message({ ...basic, s });
  const frames = () => events.filter(ev => ev.t === 'motion');
  assert.equal(frames().length, 0);
  const { eyes, slots } = custom();
  const p = await packOfficeMotion(eyes, slots);
  room.message({ ...basic, s: 'session1', p });
  room.message({ ...basic, s: 'session1', g: 12 });
  room.tell();
  assert.deepEqual(frames().at(-1), { t: 'motion', s: 'session1', frame: { v: 1, k: 'm', g: 12, p } });
  usage.billed = 49_000;
  room.deed({ v: 1, k: 'm', g: 3 });
  assert.equal(out.length, 1);
  room.dispose();
});

test('실제 무대의 다른 사람 텍스처에 숨쉬기 키와 눈을 그린다. 시선, 단축 동작과 끄기까지 반영한다', async () => {
  const run = await runOfficeStage({ myId: 'me', members: ['me', 'peer'].map(id => ({ id, name: id, desk: null, avatar: null })) });
  const { stage, frames } = run;
  try {
    const s = 'session1';
    stage.applyLive({ t: 'here', people: [{ s, u: 'peer', at: { v: 1, k: 's', x: 5, z: 8, d: 'D' } }] });
    frames(5);
    const actor = (stage as unknown as { people: { stood: Map<string, { person: OfficePerson }> } }).people.stood.get('peer')!.person;
    const shown = () => officePersonTexture(actor).image.data!;
    const base = shown().slice();
    const color = (x: number, y: number) => {
      const start = ((47 - y) * 32 + x) * 4, pixels = shown();
      return Array.from(pixels.slice(start, start + 4));
    };
    const emit = (frame: OfficeMotionFrame) => { stage.applyLive({ t: 'motion', s, frame }); frames(2); };
    const { eyes, slots } = custom();
    const p = await packOfficeMotion(eyes, slots);
    emit({ v: 1, k: 'm', p, g: officeGaze(-1, 0) });
    await until(() => { frames(1); return color(0, 0)[0] === 99; });
    assert.deepEqual(color(3, 4), [0, 255, 238, 255]);
    emit({ v: 1, k: 'm', g: officeGaze(1, 0), a: 1 });
    assert.deepEqual(color(3, 4), [18, 52, 86, 255]);
    assert.deepEqual(color(5, 4), [0, 255, 238, 255]);
    assert.deepEqual(color(0, 0), [99, 40, 1, 255]);
    emit({ v: 1, k: 'm', g: 12, p: '' });
    assert.equal(actor.acting, null, '벗으면 걷는 그림 그대로다');
    assert.deepEqual(shown(), base);
  } finally { stage.dispose(); }
});

test('키로 뛰거나 바닥을 찍어 걷는 동안 예약된 시선까지 멈추고 서면 마지막 방향만 공유한다', async t => {
  const sent: OfficeMotionFrame[] = [];
  const { stage, frames, glass, dev, key, press, release } = await runOfficeStage({
    myId: 'me', terracePreview: true, onMotion: frame => sent.push(frame),
    members: ['me', 'peer'].map(id => ({ id, name: id, desk: null, avatar: null })),
  });
  const point = (x: number) => {
    glass.fire('pointermove', { pointerType: 'mouse', clientX: x, clientY: 360 });
    frames(2);
  };
  try {
    const { eyes } = custom();
    eyes.poses.R = eyes.poses.D;
    glass.fire('storage', { key: 'bflow:office-eyes:1', newValue: JSON.stringify(eyes) });
    stage.applyLive({ t: 'here', people: [{ s: 'session1', u: 'peer', at: { v: 1, k: 's', x: 4, z: 8, d: 'D' } }] });
    point(0);
    await delay(710);
    await until(() => !!sent[0]?.p);
    assert.equal(sent[0].g, officeGaze(-1, 0));
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    point(1280); // 서 있을 때 이미 전송을 예약한 뒤, 제한 시간이 끝나기 전에 달린다.
    key('keydown', { code: 'ShiftLeft', shiftKey: true });
    key('keydown', { code: 'KeyD', shiftKey: true });
    frames(8);
    assert.ok(dev.stats().me.moving);
    const { me } = stage as unknown as { me: OfficePerson };
    const eyeAt = (x: number) => {
      const pixels = officePersonTexture(me).image.data!;
      const start = ((47 - 4) * 32 + x) * 4;
      return Array.from(pixels.slice(start, start + 4));
    };
    point(0);
    assert.deepEqual(eyeAt(3), [0, 255, 238, 255]);
    point(1280);
    assert.deepEqual(eyeAt(5), [0, 255, 238, 255]);
    t.mock.timers.tick(3000);
    assert.equal(sent.length, 1, '달리는 동안 시선 전송 없음');
    key('keyup', { code: 'KeyD' });
    key('keyup', { code: 'ShiftLeft' });
    frames(4);
    t.mock.timers.tick(1);
    assert.deepEqual(sent.slice(1), [{ v: 1, k: 'm', g: officeGaze(1, 0) }]);

    const target = dev.toClient(6.5, 8.5)!;
    press({ ...target, button: 0, buttons: 1 });
    release({ ...target, button: 0 });
    point(0);
    assert.ok(dev.stats().me.moving);
    t.mock.timers.tick(3000);
    assert.equal(sent.length, 2, '클릭 이동 중 시선 전송 없음');
    point(1280);
    frames(150);
    assert.equal(dev.stats().me.moving, false);
    t.mock.timers.tick(3000);
    assert.equal(sent.length, 2, '멈출 때 원래 방향이면 추가 전송 없음');
  } finally { stage.dispose(); }
});

test('연속 입장과 마우스 변화는 모아서 보내고 단축 동작은 번호로 보낸다. 혼자일 때는 보내지 않는다', async () => {
  const sent: OfficeMotionFrame[] = [];
  const sender = new OfficeMotionSender(frame => sent.push(frame));
  try {
    officeAnimation.setEnabled(0, true);
    sender.audience(1, true);
    sender.audience(2, true);
    sender.look(-1, 0);
    await delay(730);
    await until(() => sent.length === 1);
    assert.ok(sent[0].p);
    for (let i = 0; i < 200; i++) sender.look(i / 200, 0);
    assert.equal(sent.length, 1);
    sender.play(2);
    assert.deepEqual(sent[1], { v: 1, k: 'm', g: 14, a: 2 });
    sender.look(-1, 0);
    sender.pauseGaze();
    sender.play(1);
    assert.deepEqual(sent[2], { v: 1, k: 'm', g: 14, a: 1 }, '단축 동작에도 이동 직전의 미전송 방향이 섞이지 않는다');
    sender.audience(0, false);
    sender.play(1);
    assert.equal(sent.length, 3);
  } finally {
    sender.dispose();
    officeAnimation.setEnabled(0, false);
    officeAnimation.dispose();
  }
});
