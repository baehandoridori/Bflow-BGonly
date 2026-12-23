// 까만 도트 고양이의 그리개(src/features/office/cat/art/). 한솔이 확정한 시안의 소스(docs/superpowers/mockups/2026-12-23-office-cat/)를 그대로 불러,
// 같은 자세 · 방향 · 시각의 그림이 점 하나까지 같은지 견준다. 여기가 깨지면 고칠 것은 앱의 그림이다(시안은 고치지 않는다).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { drawFlat } from '../docs/superpowers/mockups/2026-12-23-office-cat/flat.js';
import { COATS } from '../docs/superpowers/mockups/2026-12-23-office-cat/kit.js';
import { MORE } from '../docs/superpowers/mockups/2026-12-23-office-cat/more.js';
import { CAT_CHASE_VIEW, CAT_SIZE, catMoveFps, drawCat, shineCat } from '../src/features/office/cat/art/catArt.ts';
import type { CatDir, CatMove, CatPoseMod, CatPoseOptions } from '../src/features/office/cat/art/catArt.ts';
import { CAT_CLUTTER, catClutter, catEmote, catExtra, catGift } from '../src/features/office/cat/art/catBits.ts';
import type { CatBit, CatEmote } from '../src/features/office/cat/art/catBits.ts';
import { OFFICE_CAT_GIFTS } from '../src/shared/officeCat.ts';

const MOVES = Object.keys(MORE) as CatMove[], DIRS: CatDir[] = [0, 1, 2, 3, 4, 5, 6, 7];
type Case = [move: CatMove, t: number, opts?: CatPoseOptions, mod?: CatPoseMod | null];

/** 시안이 그린 한 장. mod 는 시안 stage.js 의 catSprite 와 같은 법으로 합친다. */
function mockCat([move, t, opts = {}, mod]: Case, dir: CatDir, view?: { yaw: number; pitch: number }) {
  const pose = MORE[move](t, opts), face = mod?.face as { eyes?: object } | undefined;
  const worn = mod ? { ...pose, ...mod, face: face ? { ...pose.face, ...face, eyes: { ...pose.face.eyes, ...face.eyes } } : pose.face } : pose;
  return drawFlat(worn, dir, COATS.black, view && { free: view.yaw, pitch: view.pitch });
}

/** 서로 다른 칸의 수. 큰 배열을 deepEqual 로 견주면 어긋났을 때 글이 걷잡을 수 없이 길어지므로 세기만 한다. */
function differ(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let count = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) count++;
  return count;
}

function assertSame(one: Case, dir: CatDir, view?: { yaw: number; pitch: number }): void {
  const [move, t, opts, mod] = one, want = mockCat(one, dir, view), got = drawCat(move, t, dir, opts, mod, view);
  assert.deepEqual({ w: got.w, h: got.h, ox: CAT_SIZE.ox, oy: CAT_SIZE.oy }, { w: want.w, h: want.h, ox: want.ox, oy: want.oy });
  const off = {
    data: differ(got.data, want.data), glow: differ(got.glow, [...new Set<number>(want.g.glow)]),
    own: differ(got.own, want.g.own), nx: differ(got.nx, want.g.nx), ny: differ(got.ny, want.g.ny), nz: differ(got.nz, want.g.nz),
  };
  assert.deepEqual(off, { data: 0, glow: 0, own: 0, nx: 0, ny: 0, nz: 0 }, `시안과 다른 칸의 수: ${JSON.stringify(one)} 방향 ${dir}`);
}

test('자세 스물다섯을 여덟 방향 · 네 시각에서 그리면 시안과 점 하나까지 같다', () => {
  assert.equal(MOVES.length, 25);
  for (const move of MOVES) for (const dir of DIRS) for (const t of [0, 0.9, 1.6, 2.2]) assertSame([move, t], dir);
});

test('자세에 넘긴 것과 덧씌운 것도 시안과 같게 듣는다', () => {
  const cases: Case[] = [
    ['tap', 0.4, { lift: 1 }], ['tap', 0.4, { reach: 1, lift: 0.4 }], ['tap', 0.4, { reach: 0.5, stare: 1 }],
    ['leap', 0, { k: 0 }], ['leap', 0, { k: 0.5 }], ['leap', 0, { k: 1 }],
    ['gaze', 0.7, { up: 0.5, side: 0.6 }], ['gaze', 0.7, { up: -0.3, side: -0.9 }],
    ['belly', 1.1, { awake: true }], ['belly', 1.1, { k: 1 }], ['loaf', 1.4, { awake: 1 }], ['chase', 0, { c: 1.3, bite: 1 }], ['walk', 0.3, { speed: 0.8, reach: 4 }], ['run', 0.3, { speed: 1.6 }],
    // 깜빡이는 때, 자다가 귀를 터는 때.
    ['sit', 0.1], ['curl', 3],
    ['sit', 1, { eyes: { open: 0 } }], ['walk', 1, { eyes: { open: 0.4 } }], ['stand', 1, { eyes: { style: 'dizzy' } }], ['sit', 1, { eyes: { style: 'happy' }, mouth: 'tongue' }],
    ['sit', 1, { eyes: { shut: 1 } }], ['sit', 1, { eyes: { look: [0.6, 0], pupil: 0.95 }, mouth: 'yawn' }],
    ['sit', 1, {}, { hy: 0.5, hp: 0.2, hr: -0.3 }], ['loaf', 1, {}, { earR: { flat: 0.7, turn: 0 } }], ['stand', 1, {}, { face: { eyes: { open: 0 } } }],
    ['belly', 1, {}, { hy: -0.4, face: { mouth: 'tongue', eyes: { style: 'dizzy' } } }],
  ];
  for (const one of cases) for (const dir of DIRS) assertSame(one, dir);
});

test('꼬리잡기는 시안의 그 장면이 보는 각도로도 그릴 수 있다', () => {
  // 시안(plan.js 의 '3시')은 free: true, pitch: 0.7 로 그린다. true 는 셈에서 1라디안이다.
  assert.equal(differ(mockCat(['chase', 0.5], 0, { yaw: true as unknown as number, pitch: 0.7 }).data, drawCat('chase', 0.5, 0, {}, null, CAT_CHASE_VIEW).data), 0);
  for (const t of [0, 0.4, 1.1]) assertSame(['chase', t], 1, CAT_CHASE_VIEW);
});

test('빛나는 눈의 점은 얼굴이 보이는 다섯 방향에만 있고, 감거나 어지러우면 없다', () => {
  const glow = (move: CatMove, dir: CatDir, eyes: object) => drawCat(move, 1, dir, { eyes }).glow;
  for (const move of ['stand', 'walk', 'run', 'sit', 'tap', 'peek', 'dangle', 'skid'] as const) {
    for (const dir of [0, 1, 2, 6, 7] as const) assert.ok(glow(move, dir, { open: 1 }).length > 8, `${move} 방향 ${dir}`);
    for (const dir of [3, 4, 5] as const) assert.deepEqual(glow(move, dir, { open: 1 }), [], `${move} 방향 ${dir}`);
  }
  for (const eyes of [{ open: 0 }, { style: 'dizzy' }, { style: 'happy' }]) assert.deepEqual(glow('stand', 0, eyes), []);
  const dots = glow('sit', 0, { open: 1 });
  assert.equal(new Set(dots).size, dots.length, '같은 점을 두 번 적지 않는다');
});

test('물빛은 시안의 shine 과 같은 값으로 들고, 테두리와 다음 그림에는 묻지 않는다', () => {
  // 시안이 밖으로 내놓지 않은 함수라 글에서 잘라 온다.
  const source = /^function shine\([\s\S]*?\n\}/m.exec(readFileSync(new URL('../docs/superpowers/mockups/2026-12-23-office-cat/stage.js', import.meta.url), 'utf8'))?.[0];
  assert.ok(source, '시안에서 shine 을 찾지 못했다');
  const shine = new Function('hypot', 'min', 'floor', `${source}\nreturn shine;`)(Math.hypot, Math.min, Math.floor);
  const rims: Parameters<typeof shineCat>[1][] = [
    { dir: [0.1, 0.62, -0.62], color: [58, 176, 200], power: 1, from: 0.02, gain: 4.4 }, { dir: [-0.8, 0.3, 0.2], color: [240, 200, 120] }, { dir: [0, 1, 0], color: [90, 90, 255], power: 0.4 },
  ];
  for (const rim of rims) for (const dir of DIRS) {
    const want = mockCat(['gaze', 1, { up: 0.3 }], dir), got = drawCat('gaze', 1, dir, { up: 0.3 }), plain = got.data.slice();
    shine(want, null, rim);
    shineCat(got, rim);
    assert.equal(differ(got.data, want.data), 0, `방향 ${dir}`);
    assert.ok(differ(got.data, plain) > 100, '빛이 들었다');
    got.own.forEach((own, at) => { if (own < 0) assert.equal(differ(got.data.subarray(at * 4, at * 4 + 4), plain.subarray(at * 4, at * 4 + 4)), 0); });
    assert.equal(differ(drawCat('gaze', 1, dir, { up: 0.3 }).data, plain), 0);
  }
});

test('빠른 자세 여덟은 1초에 14장, 나머지는 11장이다', () => {
  assert.deepEqual(MOVES.filter((move) => catMoveFps(move) === 14).sort(), ['chase', 'dig', 'eat', 'leap', 'puff', 'run', 'skid', 'wiggle']);
  assert.ok(MOVES.every((move) => [11, 14].includes(catMoveFps(move))));
});

test('작은 그림은 시안의 색표 · 줄 글자 그대로이고, 빈 점은 투명하다', async (t) => {
  // 표가 시안의 화면 코드 안에 있다. 바탕 그림은 못 받은 셈으로 치고 표만 읽는다(3D 도구의 주소는 Node 가 가져오지 않으므로 인터넷도 쓰지 않는다).
  const page = globalThis as { Image?: unknown };
  page.Image = class { onerror = () => {}; set src(_: string) { this.onerror(); } };
  t.after(() => { delete page.Image; });
  const { BITS, EMOTE } = await import('../docs/superpowers/mockups/2026-12-23-office-cat/stage.js');
  const { GIFTS } = await import('../docs/superpowers/mockups/2026-12-23-office-cat/plan.js');
  await import('../docs/superpowers/mockups/2026-12-23-office-cat/crash.js');

  const assertBit = (name: string, { w, h, data }: CatBit, { c, d }: { c: Record<string, string>; d: string[] }): void => {
    assert.deepEqual([w, h, data.length], [Math.max(...d.map((row) => row.length)), d.length, w * h * 4], name);
    const dots = Array.from({ length: w * h }, (_, at) => (data[at * 4 + 3] ? `#${[0, 1, 2].map((k) => data[at * 4 + k].toString(16).padStart(2, '0')).join('')}` : ''));
    assert.deepEqual(dots, Array.from({ length: w * h }, (_, at) => c[d[Math.floor(at / w)][at % w]] ?? ''), name);
  };
  for (const name of ['heart', 'z', 'bang', 'dots', 'ask'] as CatEmote[]) assertBit(name, catEmote(name), EMOTE[name]);
  assert.deepEqual(OFFICE_CAT_GIFTS.map((gift) => gift.key), GIFTS.map(([key]: [string]) => key), '선물의 차례');
  OFFICE_CAT_GIFTS.forEach(({ key }, index) => assertBit(key, catGift(index), BITS[key]));
  assert.deepEqual(CAT_CLUTTER, ['paper', 'receipt', 'pen', 'clip', 'eraser', 'cup', 'button', 'bookR', 'bookB', 'bookG']);
  for (const name of CAT_CLUTTER) assertBit(name, catClutter(name), BITS[name]);
  for (const name of ['bird', 'birdUp', 'birdDown', 'mug']) assertBit(name, catExtra(name)!, BITS[name]);
  assert.equal(catExtra('new'), catExtra('bird'));

  // 없는 이름을 조용히 다른 그림으로 바꾸지 않는다.
  assert.equal(catExtra('tin'), null);
  assert.throws(() => catGift(8), RangeError);
  assert.throws(() => catClutter('tin'), RangeError);
});
