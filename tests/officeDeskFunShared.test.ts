// 낙서 · 쪽지 · 책상 위 물건 · 휴가(v1.162.0)의 공용 약속: 통로 소식의 'o', 낙서의 글, 맞추기의 새 칸 셋, 겹친 낙서 얹기, F 의 차례, 화면의 자리표.

import test from 'node:test';
import assert from 'node:assert/strict';
import { officeDoodleBlank, officeDoodleEmpty, officeDoodleMerge } from '../src/features/office/domain/officeDoodle.ts';
import { OFFICE_SCREEN_FACE_Z, officeDoodleScreen, officeScreenSpots } from '../src/features/office/domain/officeFurniture.ts';
import { officeFAction, officeFPrompt } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';
import { OFFICE_FURNITURE_BUILDERS } from '../src/features/office/render/officeFurnitureMesh.ts';
import { OFFICE_DOODLE_CHARS, OFFICE_DOODLE_H, OFFICE_DOODLE_W, isOfficeDoodle, officeDeskFinePack, officeDeskFineUnpack, officeDoodlePack, officeDoodleUnpack } from '../src/shared/officeArt.ts';
import { OFFICE_DEED, officeThingKeyOf, parseOfficeDeed } from '../src/shared/officeDeed.ts';
import { OFFICE_STICKY, officeStickyClean, readOfficeDoodles, readOfficeLoose, readOfficeStickies, readOfficeSync } from '../src/shared/officeTogether.ts';
import { officeDeskFinePack as releasedPack } from './fixtures/office/released/officeArt.v1161.ts';
import { parseOfficeDeed as releasedDeed } from './fixtures/office/released/officeDeed.v1161.ts';
import { readOfficeSync as releasedSync } from './fixtures/office/released/officeTogether.v1161.ts';

const A = 'a2a5b1c0-0000-4000-8000-000000000001', B = 'b2a5b1c0-0000-4000-8000-000000000002', AT = '2026-12-16T01:00:00+00:00';
const OF = [A, 'mug', 5, -2] as const;

test("통로의 'o' 넷: 아는 칸만 읽고, 하나라도 어긋나면 버린다 · v1.161.0 앱은 모르는 소식으로 버린다", () => {
  const deeds = [
    { v: 1, k: 'o', of: OF, a: 'up', t: 0 },
    { v: 1, k: 'o', of: OF, a: 'put', x: 4.5, z: 6.25 },
    { v: 1, k: 'o', of: OF, a: 'toss', x: 4.5, z: 6.25, i: [1, 0], near: [], e: [8.5, 6.25] },
    { v: 1, k: 'o', of: OF, a: 'home' },
  ];
  for (const deed of deeds) {
    assert.deepEqual(parseOfficeDeed({ ...deed, extra: 1 }), deed, deed.a);
    assert.equal(releasedDeed(deed), null, `${deed.a}: 배포된 앱`);
    for (const key of [null, 'mug', [A, 'mug', 5], [A, 'mug', 5, 0.5], ['', 'mug', 5, 0], [A, 'Mug!', 5, 0], [A, 'mug', 65, 0], [A, 'mug', 5, 0, 1]]) assert.equal(parseOfficeDeed({ ...deed, of: key }), null, `${deed.a} ${JSON.stringify(key)}`);
  }
  const [up, put, toss] = deeds;
  for (const wrong of [{ ...up, t: -1 }, { ...up, t: 0.5 }, { ...up, t: OFFICE_DEED.thingHold + 1 }, { ...up, t: undefined }, { ...put, x: '4' }, { ...put, z: NaN }, { ...toss, i: [0, 0] }, { ...toss, near: null },
    { ...toss, e: [8.5] }, { ...toss, e: undefined }, { ...up, a: 'drop' }, { ...up, v: 2 }]) assert.equal(parseOfficeDeed(wrong), null, JSON.stringify(wrong));
  assert.deepEqual(officeThingKeyOf([...OF]), [...OF]);
});

test('낙서의 글: 128 × 72 가 13,308자로 오가고, 빈 점은 빈 점으로 남고, 색이 256가지면 받지 않는다 · 소품의 글은 그대로다', () => {
  // 옛 판(v1.163.0 부터 앱 안의 낙서는 또렷한 판이고, 이 글은 옛 앱이 읽을 것이다 — tests/officeDoodleFine.test.ts).
  const px = { w: OFFICE_DOODLE_W, h: OFFICE_DOODLE_H, data: new Uint8ClampedArray(OFFICE_DOODLE_W * OFFICE_DOODLE_H * 4) };
  for (let i = 0; i < 200; i++) px.data.set([i, 255 - i, 7, 255], (i * 41) * 4);
  const text = officeDoodlePack(px)!;
  assert.deepEqual([OFFICE_DOODLE_W, OFFICE_DOODLE_H, text.length, isOfficeDoodle(text)], [128, 72, OFFICE_DOODLE_CHARS, true]);
  assert.deepEqual(officeDoodleUnpack(text), px);
  assert.deepEqual([officeDoodleEmpty(px), officeDoodleEmpty(officeDoodleBlank())], [false, true]);
  for (let i = 0; i < 256; i++) px.data.set([i, 1, 2, 255], i * 4);
  assert.equal(officeDoodlePack(px), null);
  assert.equal(officeDoodlePack({ w: 128, h: 128, data: new Uint8ClampedArray(128 * 128 * 4) }), null);
  for (const wrong of [null, '', text.slice(1), `${text}A`, `${text.slice(0, -1)}!`]) assert.deepEqual([isOfficeDoodle(wrong), officeDoodleUnpack(wrong)], [false, null]);
  for (const size of [64, 128]) {
    const data = Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => ((i & 3) === 3 ? (i % 5 ? 255 : 0) : (i >> 2) % 50));
    assert.equal(officeDeskFinePack({ w: size, h: size, data }), releasedPack({ w: size, h: size, data }));
    assert.equal(officeDeskFineUnpack(releasedPack({ w: size, h: size, data }))?.w, size);
  }
});

test('맞추기의 새 칸 셋: 없으면 null, 읽을 수 없는 줄만 빠지고, 목록에 없는 본문은 버린다 · v1.161.0 앱은 그 칸들을 모른 채 나머지를 그대로 읽는다', () => {
  for (const read of [readOfficeDoodles, readOfficeStickies, readOfficeLoose]) for (const none of [undefined, null, 'x', { now: {} }, 3]) assert.equal(read(none), null);
  const drawn = { by: B, at: AT, data: 'AAAA' }, gone = { by: B, at: AT, data: null };
  assert.deepEqual(readOfficeDoodles({ now: { [A]: 3, [B]: 2, c: '1' }, changed: { [A]: drawn, [B]: gone, c: drawn, d: { by: 1 } } }), { now: { [A]: 3, [B]: 2 }, changed: { [A]: drawn, [B]: gone } });
  const paper = { id: 's1', by: B, text: '점심 먹자', color: 'yellow', at: AT };
  assert.deepEqual(
    readOfficeStickies({ now: { [A]: 'mark' }, changed: { [A]: [paper, { ...paper, text: ' ' }, { ...paper, id: 's2', text: ' 둘\n줄 ', extra: 1 }], [B]: [paper] } }),
    { now: { [A]: 'mark' }, changed: { [A]: [paper, { ...paper, id: 's2', text: '둘 줄' }] } },
  );
  assert.deepEqual(readOfficeLoose([[A, 'mug', 5, -2, 4.5, 6.25], [A, 'mug', 5], null, [A, 'mug', '5', 0, 1, 1]]), [[A, 'mug', 5, -2, 4.5, 6.25]]);
  assert.equal([...officeStickyClean('가'.repeat(200))].length, OFFICE_STICKY.text);
  const old = { access: { allowed: true, owner: false, live: true, canSave: true, version: 1, savedAt: AT, people: [A], room: '' }, scene: { version: 1, format: 1, savedAt: AT, mine: false }, arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} }, chat: null, titles: null };
  const full = { ...old, doodles: { now: { [A]: 3 }, changed: { [A]: drawn } }, stickies: { now: {}, changed: {} }, loose: [] };
  const { doodles, stickies, loose, ...rest } = readOfficeSync(full)!;
  assert.deepEqual([doodles, stickies, loose], [full.doodles, full.stickies, full.loose]);
  assert.deepEqual(releasedSync(full), rest);
  // 새 칸이 어긋났다고 배치를 못 보게 하지 않는다.
  const bent = readOfficeSync({ ...full, doodles: 'x', stickies: [], loose: {} })!;
  assert.deepEqual([bent.doodles, bent.stickies, bent.loose, bent.scene.version], [null, null, null, 1]);
});

test('그리는 사이 남이 먼저 걸었다: 내가 칠한 점과 지운 점만 얹는다', () => {
  const dot = (...at: [number, number[]][]) => { const px = officeDoodleBlank(); for (const [i, rgb] of at) px.data.set([...rgb, 255], i * 4); return px; };
  const red = [200, 0, 0], blue = [0, 0, 200], green = [0, 200, 0];
  // base: 0 · 1 이 빨강. 나는 1 을 지우고 2 를 파랑으로, 남은 3 을 초록으로 · 0 을 초록으로.
  assert.deepEqual(officeDoodleMerge(dot([0, red], [1, red]), dot([0, red], [2, blue]), dot([0, green], [1, red], [3, green])), dot([0, green], [2, blue], [3, green]));
  assert.deepEqual(officeDoodleMerge(null, dot([2, blue]), dot([3, green])), dot([2, blue], [3, green]), '빈 화면에서 시작했다');
  assert.deepEqual(officeDoodleMerge(dot([0, red]), dot([0, red], [2, blue]), null), dot([2, blue]), '그사이 남이 지웠다: 내가 그린 것만 남는다');
});

test('F 의 차례: 든 물건은 곁이면 제자리에 · 아니면 던지고, 바닥의 물건은 앉기보다 먼저, 남의 책상은 맨 끝이다', () => {
  const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false };
  const f = (patch: Partial<OfficeFState>) => officeFAction({ ...idle, ...patch });
  const all: Partial<OfficeFState> = { board: 'whiteboard-1', person: B, thing: 'cup', nearMySeat: true, door: 'door-1', spot: B };
  assert.equal(f({ ...all, open: 'spot', holding: 'thing' }), null, '책상 하나의 창은 F 로 닫지 않는다');
  assert.deepEqual(f({ ...all, holding: 'thing' }), { type: 'toss' });
  assert.deepEqual(f({ ...all, holding: 'thing', homeBeside: true }), { type: 'home' });
  assert.deepEqual(f({ ...all, seated: true, seatIsMine: true }), { type: 'desk' });
  assert.deepEqual(f(all), { type: 'person', id: B });
  assert.deepEqual([f({ ...all, thingFirst: true }), f({ ...all, thing: null, thingFirst: true })], [{ type: 'thing', id: 'cup' }, { type: 'person', id: B }], '발밑의 물건이 사람보다 가까우면 물건이다');
  assert.deepEqual(f({ ...all, person: null }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(f({ ...all, person: null, board: null }), { type: 'thing', id: 'cup' });
  assert.deepEqual(f({ ...all, person: null, board: null, thing: null }), { type: 'sit' });
  assert.deepEqual(f({ door: 'door-1', spot: B }), { type: 'walk', id: 'door-1' });
  assert.deepEqual(f({ spot: B }), { type: 'spot', id: B });
  assert.equal(f({}), null);
  assert.deepEqual([officeFPrompt({ type: 'thing', id: 'cup' }, { thing: '내 머그컵' }), officeFPrompt({ type: 'spot', id: B }, { desk: '민수' }), officeFPrompt({ type: 'toss' }), officeFPrompt({ type: 'home' })],
    ['F 내 머그컵 집기', 'F 민수 님 책상 보기', 'F 던지기 · 바닥을 누르면 그쪽으로 · Esc 내려놓기', 'F 제자리에 두기 · 바닥을 누르면 던지기 · Esc 내려놓기']);
});

test('화면의 자리표는 책상을 지은 상자와 같다(모니터 0 · 1 · 2 · 3대) · 낙서는 첫째, 셋이면 가운데 화면에 건다', () => {
  for (const screens of [0, 1, 2, 3]) {
    const built: { x: number; y: number; w: number; h: number }[] = [];
    OFFICE_FURNITURE_BUILDERS.desk({
      box: (_g, w, h, d, x, y, z) => { if (y === 0.95) { built.push({ x, y, w, h }); assert.ok(Math.abs(z + d / 2 - OFFICE_SCREEN_FACE_Z) < 1e-9); } },
      flat: () => undefined, upright: () => undefined,
    }, null, '#d8b98f', 0, () => screens);
    assert.deepEqual(officeScreenSpots(screens), built, `${screens}대`);
  }
  assert.deepEqual([0, 1, 2, 3].map(officeDoodleScreen), [null, 0, 0, 1]);
});
