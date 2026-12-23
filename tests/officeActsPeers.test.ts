/**
 * 동료의 액팅(domain/officeActsPeers.ts)과, 그것을 실시간으로 알리는 쪽(domain/officeMotion.ts · render/BaeMotion.ts):
 * 지금 입은 벌만 · 두 번째 열 때는 본문이 오지 않음 · 옷을 갈아입을 때의 차례 · 깨진 문서는 그 사람만 · 옛 앱이 있으면 옛 묶음을 함께.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CLIP } from '../src/features/office/domain/officeActs.ts';
import { officeArtMark, writeOfficeActsDoc } from '../src/features/office/domain/officeActsDoc.ts';
import { OfficeActsPeers } from '../src/features/office/domain/officeActsPeers.ts';
import type { OfficeActsPeersApi } from '../src/features/office/domain/officeActsPeers.ts';
import { OFFICE_IDLE } from '../src/features/office/domain/officeActsTurn.ts';
import { OfficeAnimationStore, officeAnimation } from '../src/features/office/domain/officeAnimation.ts';
import { decodeOfficeEyes } from '../src/features/office/domain/eyeStore.ts';
import { OfficeMotionSender, packOfficeMotion, unpackOfficeMotion } from '../src/features/office/domain/officeMotion.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeArtFromPalette, officePalette } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeArt } from '../src/features/office/domain/officeSprite.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';
import { BaePeerMotion } from '../src/features/office/render/BaeMotion.ts';
import { writeOfficeActsLook } from '../src/shared/officeActs.ts';
import type { OfficeActsHave, OfficeActsPage, OfficeActsRow } from '../src/shared/officeActs.ts';
import { parseOfficeMotionFrame } from '../src/shared/officeLive.ts';
import type { OfficeMotionFrame } from '../src/shared/officeLive.ts';

const art = (shirt: string) => officeArtFromPalette(officePalette('#2f2a35', shirt, '#3a3d52', '#f1c9a5'));
const red = art('#d63031'), green = art('#00b894'), blue = art('#0984e3');
const breath = (ms = 5) => new Promise((done) => setTimeout(done, ms));
const AT = '2026-12-24T00:00:00.000Z';

function store(...clips: number[]) {
  const made = new OfficeAnimationStore();
  for (const index of clips) {
    const px = officeWiden(red.D), out = createOfficePixels(64, 64);
    out.data.set(px.data);
    fillOfficeRect(out, '#f1c9a5', 46, 6, 6, 20);
    made.setPixels(index, 'D', 0, out);
    made.setEnabled(index, true);
  }
  return made;
}
const doc = (base: OfficeArt, ...clips: number[]) => writeOfficeActsDoc({ at: AT, name: '', marks: [officeArtMark(base)], base, slots: store(...clips).getState().slots, heads: {}, parts: {}, rests: {}, others: {}, rest: {} });
const look = (outfit: string, worn: OfficeArt) => writeOfficeActsLook({ v: 1, at: AT, outfit, mark: officeArtMark(worn), hat: true, hood: false });

/** 가짜 계정: 사람마다 조각과 번호. 입은 것(look 이 가리키는 벌)만 고르는 것은 서버 글의 몫이라 여기서는 준 것을 그대로 낸다. */
function world() {
  const rows: Record<string, Record<string, OfficeActsRow>> = {}, asked: Record<string, OfficeActsHave>[] = [], kept: Record<string, OfficeActsPage> = {}, how = { why: '', clock: 0 };
  const api: OfficeActsPeersApi = {
    seen: async (ids) => Object.fromEntries(ids.filter((id) => kept[id]).map((id) => [id, kept[id]])),
    read: async ({ others }) => {
      asked.push(structuredClone(others));
      await breath(1);
      if (how.why) return { ok: false, why: how.why as 'offline', message: '' };
      const value: Record<string, OfficeActsPage> = {};
      for (const [id, have] of Object.entries(others)) if (rows[id]) {
        const now = Object.fromEntries(Object.entries(rows[id]).map(([piece, { version }]) => [piece, version]));
        value[id] = { now, changed: Object.fromEntries(Object.entries(rows[id]).filter(([piece, { version }]) => have[piece] !== version)) };
      }
      return { ok: true, value: { mine: null, others: value } };
    },
  };
  const row = (id: string, piece: string, version: number, text: string | null) => { (rows[id] ??= {})[piece] = { version, text, at: AT }; };
  const timers: { work: () => void; ms: number }[] = [];
  const peers = new OfficeActsPeers({ now: () => how.clock, later: (work, ms) => { const timer = { work, ms }; timers.push(timer); return timer; }, cancel: (timer) => { const at = timers.indexOf(timer as never); if (at >= 0) timers.splice(at, 1); } });
  const run = async () => { for (let i = 0; i < 8; i++) { await breath(); for (const timer of timers.splice(0)) timer.work(); } await breath(); };
  /** 푸는 것까지 기다린 그 사람의 동작. */
  const of = async (id: string, avatar: OfficeArt) => { peers.of(id, avatar); await breath(20); return peers.of(id, avatar); };
  return { rows, asked, kept, how, api, row, timers, peers, run, of };
}

test('동료를 처음 그릴 때 풀고, 이 PC 에 남긴 것이 있으면 번호만 묻는다', async () => {
  const w = world();
  w.row('ann', 'look', 3, look('o-1', red));
  w.row('ann', 'o-1', 5, doc(red, OFFICE_CLIP.SIT));
  w.peers.attach(w.api);
  w.peers.people(['ann', 'bob']);
  await w.run();
  assert.deepEqual(w.asked, [{ ann: {}, bob: {} }]);
  assert.equal(w.peers.of('ann', red), null, '푸는 동안에는 지금 모습이다 — 기다리지 않는다');
  assert.equal((await w.of('ann', red))?.drawn(OFFICE_CLIP.SIT), true);
  assert.equal(await w.of('bob', red), null);
  // 두 번째 열기: 남겨 둔 것으로 먼저 보이고, 같은 번호면 본문이 오지 않는다.
  w.kept.ann = { now: { look: 3, 'o-1': 5 }, changed: structuredClone(w.rows.ann) };
  w.peers.attach(w.api);
  await breath(3);
  assert.ok(await w.of('ann', red), '서버의 답을 기다리지 않는다');
  await w.run();
  assert.deepEqual(w.asked.at(-1), { ann: { look: 3, 'o-1': 5 }, bob: {} });
  w.peers.attach(null);
  assert.equal(w.peers.of('ann', red), null);
});

test('새 번호를 들으면 그 사람 것만 모아 다시 읽고, 가진 번호면 읽지 않는다', async () => {
  const w = world();
  for (const id of ['ann', 'bob']) { w.row(id, 'look', 1, look('o-1', red)); w.row(id, 'o-1', 1, doc(red, 1)); }
  w.peers.attach(w.api);
  w.peers.people(['ann', 'bob']);
  await w.run();
  await w.of('ann', red);
  w.peers.heard('ann', { look: 1, 'o-1': 1 });
  w.peers.heard('stranger', { look: 9 });
  assert.equal(w.timers.length, 0);
  w.row('ann', 'o-1', 2, doc(red, 1, 2));
  w.peers.heard('ann', { look: 1, 'o-1': 2 });
  w.peers.heard('ann', { look: 1, 'o-1': 2 });
  assert.equal(w.timers.length, 1, '모아서 한 번');
  await w.run();
  assert.deepEqual(w.asked.slice(1), [{ ann: { look: 1, 'o-1': 1 } }]);
  assert.equal(w.peers.of('ann', red)?.drawn(2), false, '같은 옷을 고친 것은 푸는 동안 앞의 것 그대로');
  assert.equal((await w.of('ann', red))?.drawn(2), true);
});

test('옷을 갈아입으면 그 옷의 그림이 온 때부터 새 벌을 쓴다. 그림이 끝내 오지 않으면 10초 뒤에 쓴다', async () => {
  const w = world();
  w.row('ann', 'look', 1, look('o-1', red));
  w.row('ann', 'o-1', 1, doc(red, 1));
  w.peers.attach(w.api);
  w.peers.people(['ann']);
  await w.run();
  const was = await w.of('ann', red);
  assert.ok(was);
  w.rows.ann = {};
  w.row('ann', 'look', 2, look('o-2', green));
  w.row('ann', 'o-2', 1, doc(green, 2));
  w.peers.heard('ann', { look: 2, 'o-2': 1 });
  await w.run();
  assert.equal(await w.of('ann', red), was, '아직 옛 그림이면 옛 벌');
  const now = await w.of('ann', green);
  assert.deepEqual([now?.drawn(1), now?.drawn(2)], [false, true]);
  // 그림이 오지 않는 때
  w.rows.ann = {};
  w.row('ann', 'look', 3, look('o-3', blue));
  w.row('ann', 'o-3', 1, doc(blue, 3));
  w.peers.heard('ann', { look: 3, 'o-3': 1 });
  await w.run();
  assert.equal(await w.of('ann', green), now);
  w.how.clock += 10_001;
  assert.equal((await w.of('ann', green))?.drawn(3), true);
});

test('깨진 문서 · 더 새 앱의 문서는 그 사람만 지금 모습이고, 고쳐지면 다시 보인다', async () => {
  const w = world();
  w.row('ann', 'look', 1, look('o-1', red)); w.row('ann', 'o-1', 1, '{"v":1,"clips":"깨짐"}');
  w.row('bob', 'look', 1, look('o-1', red)); w.row('bob', 'o-1', 1, doc(red, 1));
  w.row('cat', 'look', 1, look('o-9', red));
  w.peers.attach(w.api);
  w.peers.people(['ann', 'bob', 'cat']);
  await w.run();
  assert.deepEqual([await w.of('ann', red), !!(await w.of('bob', red)), await w.of('cat', red)], [null, true, null]);
  w.row('ann', 'o-1', 2, doc(red, 1));
  w.peers.heard('ann', { look: 1, 'o-1': 2 });
  await w.run();
  assert.ok(await w.of('ann', red));
});

test('끊기면 1분 뒤에 다시 묻고(되풀이되면 배로, 10분까지), 서버 글이 없으면 그만 묻는다. 명단에서 빠진 사람의 것은 치운다', async () => {
  const w = world();
  w.row('ann', 'look', 1, look('o-1', red)); w.row('ann', 'o-1', 1, doc(red, 1));
  w.how.why = 'offline';
  w.peers.attach(w.api);
  w.peers.people(['ann']);
  await breath();
  w.timers.splice(0)[0].work();
  await breath();
  assert.equal(w.timers[0]?.ms, 60_000);
  for (const minutes of [2, 4, 8, 10, 10]) {
    w.timers.splice(0)[0].work();
    await breath();
    assert.equal(w.timers[0]?.ms, minutes * 60_000);
  }
  w.how.why = '';
  await w.run();
  assert.ok(await w.of('ann', red));
  w.peers.people([]);
  assert.equal(w.peers.of('ann', red), null);
  w.how.why = 'not-ready';
  w.peers.people(['ann']);
  await breath();
  w.timers.splice(0)[0].work();
  await breath();
  assert.equal(w.timers.length, 0);
});

// ─── 알리는 쪽 ───

async function sending(run: (sender: OfficeMotionSender, sent: OfficeMotionFrame[]) => Promise<void>) {
  const sent: OfficeMotionFrame[] = [], sender = new OfficeMotionSender((frame) => { sent.push(frame); });
  try {
    officeAnimation.assign(new Map(store(1, OFFICE_CLIP.SIT).getState().slots.entries()));
    await run(sender, sent);
  } finally { sender.dispose(); officeAnimation.assign(new Map(new OfficeAnimationStore().getState().slots.entries())); }
}
const until = async (ready: () => boolean) => { for (let i = 0; i < 400 && !ready(); i++) await breath(10); assert.ok(ready()); };

test('계정에 올라간 동작은 번호만 알린다: 새로 온 사람에게 한 번, 번호가 바뀌면 다시. 동작 번호는 바로', async () => sending(async (sender, sent) => {
  sender.numbered({ look: 1, 'o-1': 4 });
  sender.audience(1, true);
  sender.play(2);
  await until(() => sent.length > 0);
  assert.deepEqual([sent[0].p, sent[0].n, sent[0].a], ['', { look: 1, 'o-1': 4 }, 2], '그림은 싣지 않는다');
  sender.play(1);
  assert.deepEqual([sent[1].a, sent[1].p, sent[1].n], [1, undefined, undefined]);
  sender.numbered({ look: 1, 'o-1': 4 });
  sender.numbered({ look: 1, 'o-1': 5 });
  await until(() => sent.length > 2);
  assert.deepEqual([sent[2].n, sent[2].p], [{ look: 1, 'o-1': 5 }, undefined]);
  // 그리는 동안의 번호는 모았다가 닫을 때 한 번. 갈아입은 것(look)은 바로.
  sender.hold(true);
  sender.numbered({ look: 1, 'o-1': 6 });
  sender.numbered({ look: 1, 'o-1': 7 });
  await breath(800);
  assert.equal(sent.length, 3);
  sender.numbered({ look: 2, 'o-2': 1 });
  await until(() => sent.length > 3);
  assert.deepEqual(sent[3].n, { look: 2, 'o-2': 1 });
  sender.numbered({ look: 2, 'o-2': 2 });
  sender.hold(false);
  await until(() => sent.length > 4);
  assert.deepEqual(sent[4].n, { look: 2, 'o-2': 2 });
}));

test('옛 앱이 함께 있으면 옛 묶음(앞의 다섯 줄 · 몸의 자리)도 함께 싣고, 나가면 번호만 알린다. 계정에 올라가 있지 않아도 묶음이다', async () => sending(async (sender, sent) => {
  sender.numbered({ look: 1, 'o-1': 4 });
  sender.audience(2, true, true);
  await until(() => sent.length > 0);
  assert.deepEqual(sent[0].n, { look: 1, 'o-1': 4 });
  const shared = await unpackOfficeMotion(sent[0].p!);
  assert.deepEqual([shared.animation?.drawn(1), shared.animation?.drawn(OFFICE_CLIP.SIT)], [true, false]);
  sender.audience(1, false, false);
  await until(() => sent.length > 1);
  assert.equal(sent[1].p, '');
  sender.numbered(null);
  await until(() => sent.length > 2);
  assert.ok(sent[2].p, '계정에 두지 못하는 동안은 예전 길');
}));

test('계정과 맞추는 중이면 번호를 알 때까지 잠깐 기다린다(큰 묶음을 헛되이 보내지 않는다). 끝내 모르면 묶음을 보낸다', async () => sending(async (sender, sent) => {
  sender.numbered(undefined);
  sender.audience(1, true);
  await breath(1500);
  assert.equal(sent.length, 0);
  sender.numbered({ look: 1, 'o-1': 1 });
  await until(() => sent.length > 0);
  assert.deepEqual([sent[0].n, sent[0].p], [{ look: 1, 'o-1': 1 }, undefined]);
  sender.dispose();
  sender.numbered(undefined);
  sender.audience(1, true);
  await until(() => sent.length > 1);
  assert.ok(sent[1].p, '4초가 지나도 모르면 예전 길');
}));

test('새 소식을 옛 앱의 검사로 읽어도 버려지지 않고(모르는 칸만 빠진다), 이상한 번호는 그 칸만 버린다', () => {
  const frame = { v: 1, k: 'm', g: 12, a: 2, n: { look: 3, 'o-1': 7 } } as const;
  assert.deepEqual(parseOfficeMotionFrame(frame), frame);
  for (const n of [{ look: -1 }, { 'no way': 1 }, { look: 1.5 }, [], 'x']) {
    const read = parseOfficeMotionFrame({ ...frame, n });
    assert.deepEqual([read?.g, read?.a, read?.n], [12, 2, undefined], JSON.stringify(n));
  }
});

test('눈만 실은 묶음은 눈만 준다', async () => {
  const eyes = decodeOfficeEyes(null);
  assert.equal(await packOfficeMotion(eyes, null), '');
  eyes.enabled = true;
  eyes.poses.D[0] = { x: 3, y: 4, w: 3, h: 1, pupil: { 1: '#00ffee' }, fill: '#123456', rangeX: 1, rangeY: 0 };
  const shared = await unpackOfficeMotion(await packOfficeMotion(eyes, null));
  assert.deepEqual([shared.eyes.enabled, shared.animation], [true, null]);
});

test('동료의 재생: 계정에서 받은 것이 실시간 묶음보다 먼저이고, 앉은 동작도 나온다. 늦게 푼 문서도 그사이 누른 동작을 1초 안이면 재생한다', () => {
  const person = { mesh: { visible: true }, frame: 'D0' } as never, acts = store(1, OFFICE_CLIP.SIT);
  const peer = new BaePeerMotion(() => undefined);
  peer.receive({ v: 1, k: 'm', g: 12, a: 1 });
  assert.equal(peer.step(person, red, OFFICE_IDLE, true, false, null), null, '아직 아무것도 없다');
  assert.ok(peer.step(person, red, OFFICE_IDLE, true, false, acts));
  peer.receive({ v: 1, k: 'm', g: 12, p: '' });
  const sat = new BaePeerMotion(() => undefined);
  assert.ok(sat.step(person, red, { ...OFFICE_IDLE, seated: true }, true, false, acts), '앉아 있기');
  assert.equal(sat.step(person, red, { ...OFFICE_IDLE, seated: true }, true, false, null), null);
});
