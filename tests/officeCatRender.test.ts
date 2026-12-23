// 고양이를 화면에 놓는 셈 — 방향 · 장 · 담아 두기 · 몸짓 · 테라스의 빛 · 작은 그림. 그림이 어떻게 보이는지는 앱과 같은 엔진에서 따로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficeFineView } from '../src/features/office/render/officeDeskFine.ts';
import { TERRACE_FIGURE, TERRACE_LAMP_Y } from '../src/features/office/render/terraceLight.ts';
import { CAT_SIZE, drawCat } from '../src/features/office/cat/art/catArt.ts';
import { CAT_WALK } from '../src/features/office/cat/catPlan.ts';
import type { CatStep } from '../src/features/office/cat/catPlan.ts';
import type { CatShown } from '../src/features/office/cat/catFollow.ts';
import { CatSprite, catShade, catTurned } from '../src/features/office/cat/render/CatSprite.ts';
import type { CatView } from '../src/features/office/cat/render/CatSprite.ts';
import { catBirdBits, catEmotes, catGiftBit } from '../src/features/office/cat/render/catExtras.ts';
import { CAT_KEPT, CatFrames, catFrameOf, catScreenDir } from '../src/features/office/cat/render/catFrames.ts';
import { CAT_PLAIN, catRoomLook, catTerraceLook, catWallLine } from '../src/features/office/cat/render/catLight.ts';
import type { CatRgb, CatSky } from '../src/features/office/cat/render/catLight.ts';
import { catBetween, catPose } from '../src/features/office/cat/render/catManner.ts';
import type { CatSense } from '../src/features/office/cat/render/catManner.ts';

const step = (more: Partial<CatStep> = {}): CatStep => ({ t0: 0, t1: 5000, move: 'gaze', x: 3, z: 4, y: 0, dir: 0, ...more });
const shown = (more: Partial<CatShown> = {}, line: Partial<CatStep> = {}): CatShown => ({ x: 3, z: 4, y: 0, ground: 0, dir: 0, move: 'gaze', t: 1, alpha: 1, step: step({ move: more.move ?? 'gaze', ...line }), ...more });
const SENSE: CatSense = { yaw: 0, fish: null, twitch: null, held: null, reduce: false };
const same = (a: readonly number[], b: readonly number[], why: string): void => a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-9, `${why}: ${a} / ${b}`));

test('시점을 돌리면 고양이가 보는 쪽도 화면에서 따라 돈다', () => {
  for (const dir of [0, 1, 2, 3, 4, 5, 6, 7] as const) assert.equal(catScreenDir(dir, 0), dir);
  // 한 번 돌린 화면에서는 세계의 동쪽이 앞(아래)이고, 남쪽은 화면의 서쪽이다.
  assert.equal(catScreenDir(2, 1), 0); assert.equal(catScreenDir(0, 1), 6);
  assert.equal(catScreenDir(0, 2), 4); assert.equal(catScreenDir(2, 3), 4);
  assert.equal(catScreenDir(3, -1), 5, '반대로 돌리는 중');
  assert.equal(catPose(shown({ dir: 2 }), { ...SENSE, yaw: 1 }).frame.dir, 0);
});

test('뒤에서 보면 보이지 않는 자세를 보이는 쪽으로 고친다', () => {
  assert.equal(catFrameOf('belly', 1, 2).opts.k, undefined);
  assert.equal(catFrameOf('belly', 1, 6).opts.k, 1, '뒤쪽 셋은 거꾸로 눕힌다');
  assert.equal(catFrameOf('belly', 1, 4).dir, 3);
  assert.deepEqual([4, 5, 6, 7].map((dir) => catFrameOf('spot', 1, dir as 4).dir), [3, 3, 2, 1]);
  // 배와 얼굴이 정말 보이나: 눈의 점이 있다(웃는 눈이라 뜬 눈으로 바꿔 센다).
  for (const dir of [0, 2, 4, 5, 6, 7] as const) { const at = catFrameOf('belly', 1, dir, { awake: 1 }); assert.ok(drawCat('belly', at.t, at.dir, at.opts).glow.length > 0, `belly ${dir}`); }
  for (const dir of [0, 3, 4, 5, 6, 7] as const) { const at = catFrameOf('spot', 1, dir); assert.ok(drawCat('spot', at.t, at.dir, at.opts).glow.length > 0, `spot ${dir}`); }
  // 꼬리잡기는 고리가 보이는 각도 하나로 그린다: 방향이 달라도 같은 장이다.
  assert.equal(catFrameOf('chase', 0.3, 2).key, catFrameOf('chase', 0.3, 6).key);
  const frames = new CatFrames(), chase = catFrameOf('chase', 0.3, 2);
  assert.notDeepEqual(frames.take(chase).rows, frames.take({ ...chase, move: 'sit', key: 'sit' }).rows);
});

test('같은 장이면 같은 열쇠이고, 걷는 한 바퀴는 여덟 장이다', () => {
  const keys = new Set<string>(), long = 1 / 1.25;
  for (let i = 0; i < 400; i++) keys.add(catFrameOf('walk', i * 0.0137, 2, { reach: CAT_WALK.reach }).key);
  assert.equal(keys.size, 8);
  assert.equal(catFrameOf('walk', 0.33, 2).key, catFrameOf('walk', 0.33 + long * 7, 2).key);
  // 걸을 때마다 눈을 깜빡이지 않는다.
  for (let i = 0; i < 8; i++) { const at = catFrameOf('walk', i * 0.1 + 0.01, 0, { reach: 10 }); assert.ok(drawCat('walk', at.t, 0, at.opts).glow.length > 0, `걸음 ${i} 에 눈을 뜨고 있다`); }
  assert.equal(new Set(Array.from({ length: 200 }, (_, i) => catFrameOf('run', i * 0.021, 1).key)).size, 8);
  assert.equal(catFrameOf('sit', 1.01, 0, {}, null, 6).key, catFrameOf('sit', 1.15, 0, {}, null, 6).key);
  assert.ok(Math.abs(catFrameOf('sit', 1.01, 0, {}, null, 6).next - (7 / 6 - 1.01)) < 1e-9, '다음 장까지 남은 시간');
  // 까망의 그림을 바꾸지 않는 눈동자 크기는 열쇠에 없다.
  assert.equal(catFrameOf('gaze', 1, 0, { eyes: { open: 1, pupil: 1.02 } }).key, catFrameOf('gaze', 1, 0, { eyes: { open: 1, pupil: 1.06 } }).key);
  assert.notEqual(catFrameOf('gaze', 1, 0, { up: 0.1 }).key, catFrameOf('gaze', 1, 0, { up: 0.3 }).key);
});

test('담아 둔 그림은 이백 장까지이고, 오래 쓰지 않은 것부터 버린다', () => {
  const frames = new CatFrames(), first = catFrameOf('sit', 0, 0), kept = frames.take(first);
  assert.equal(frames.take(first), kept, '같은 장은 다시 그리지 않는다');
  for (let i = 0; i < CAT_KEPT; i++) { frames.take({ ...first, key: `n${i}` }); if (i % 50 === 0) assert.equal(frames.take(first), kept); }
  assert.equal(frames.size, CAT_KEPT);
  assert.equal(frames.take(first), kept, '쓰던 것은 남아 있다');
  const drawn = frames.drawn;
  frames.take({ ...first, key: 'n0' });
  assert.equal(frames.drawn, drawn + 1, '가장 오래된 것은 버려졌다');
  // 텍스처는 아래 줄부터다.
  const { data } = drawCat('sit', 0, 0), line = CAT_SIZE.w * 4, y = 60;
  assert.deepEqual([...kept.rows.subarray((CAT_SIZE.h - 1 - y) * line, (CAT_SIZE.h - y) * line)], [...data.subarray(y * line, (y + 1) * line)]);
});

test('눈빛은 갈아 끼우고 물빛은 더한다', () => {
  const frames = new CatFrames(), frame = catFrameOf('sit', 1, 0), { glow: eyes } = drawCat('sit', frame.t, 0), look = catRoomLook(0.2, { x: 0, z: -1 });
  assert.equal(frames.take(frame).glow, null);
  const lit = frames.take(frame, true, look.rim).glow as Uint8Array, spot = (at: number) => { const x = at % CAT_SIZE.w, y = CAT_SIZE.h - 1 - Math.floor(at / CAT_SIZE.w), i = (y * CAT_SIZE.w + x) * 4; return [...lit.subarray(i, i + 4)]; };
  assert.deepEqual(spot(eyes[0]), [0xc8, 0xff, 0x9a, 255]);
  let water = 0;
  for (let i = 0; i < lit.length; i += 4) if (lit[i + 3] === 0 && lit[i + 2] > 0) water++;
  assert.ok(water > 100, `물빛이 든 점 ${water}`);
  assert.equal(frames.take(catFrameOf('curl', 1, 0), true).glow, null, '감은 눈은 반짝이지 않는다');
});

test('몸짓은 화면에만 덧씌운다', () => {
  const calm = catPose(shown(), SENSE), rub = catPose(shown({ t: 0.5 }, { way: 'rub', opts: { up: 0.24 } }), SENSE);
  assert.equal(calm.frame.mod, null); assert.equal(Math.abs(calm.dx), 0);
  assert.deepEqual((rub.frame.opts.eyes as { style: string }).style, 'happy');
  assert.ok(rub.frame.mod && 'hr' in rub.frame.mod);
  // 겁내는 동안에만 뒤로 물러나고, 줄이 끝나기 전에 제자리로 온다.
  const shy = (t: number) => catPose(shown({ move: 'loaf', t, dir: 2 }, { way: 'shy', t1: 1900 }), SENSE);
  assert.ok(shy(1).dx < -0.3); assert.equal(Math.abs(shy(1).dz), 0); assert.ok(Math.abs(shy(1.89).dx) < 0.01);
  // 품에 있으면 안은 사람이 화면에서 보는 쪽을 따라간다.
  const held = (side: 0 | 2 | 4 | 6) => catPose(shown({ move: 'dangle' }), { ...SENSE, held: side });
  assert.deepEqual([0, 2, 4, 6].map((side) => held(side as 0).frame.dir), [1, 1, 4, 7]);
  assert.ok(held(2).u > 0 && held(6).u < 0 && held(0).v > 0 && held(0).lead > 0);
  // 물고기를 좇는다: 왼쪽에 있으면 왼쪽으로, 목이 돌아가는 만큼만.
  const fish = catPose(shown({}, { watch: 'tank', opts: { up: 0.2 } }), { ...SENSE, fish: { side: 1.4, up: 0, close: true } });
  assert.ok(Math.abs(Number(fish.frame.opts.side) - 0.65) < 0.051); assert.equal(fish.frame.mod?.hr, 0.3);
  assert.ok(catPose(shown(), { ...SENSE, twitch: 0.4 }).frame.mod?.earR, '귀 까딱');
  assert.equal(catPose(shown(), { ...SENSE, twitch: 2 }).frame.mod, null);
});

test('누울 때와 일어날 때는 웅크리고, 걷다가 앉을 때는 멈춰 선다', () => {
  assert.deepEqual([catBetween('gaze', 'belly'), catBetween('belly', 'gaze'), catBetween('sit', 'curl'), catBetween('walk', 'curl'), catBetween('curl', 'stretch')], ['loaf', 'loaf', 'loaf', 'loaf', 'loaf']);
  assert.deepEqual([catBetween('walk', 'gaze'), catBetween('run', 'sit'), catBetween('walk', 'loaf')], ['stand', 'stand', 'stand']);
  assert.deepEqual([catBetween(null, 'belly'), catBetween('belly', 'curl'), catBetween('loaf', 'curl'), catBetween('gaze', 'walk'), catBetween('gaze', 'gaze'), catBetween('leap', 'gaze')], [null, null, null, null, null, null]);
});

test('자면 1초에 두 장, 앉아 있으면 여섯 장, 둘러보면 열한 장이고, 움직임 최소면 자세가 바뀔 때만 바뀐다', () => {
  const count = (make: (t: number) => CatShown, reduce = false) => new Set(Array.from({ length: 300 }, (_, i) => catPose(make(4 + i / 100), { ...SENSE, reduce }).frame.t)).size;
  assert.ok(count((t) => shown({ move: 'curl', t })) <= 7);
  assert.ok(Math.abs(count((t) => shown({ move: 'sit', t })) - 18) <= 1);
  assert.ok(Math.abs(count((t) => shown({ t }, { look: 5 })) - 33) <= 1);
  for (const move of ['sit', 'walk', 'curl', 'groom'] as const) assert.equal(count((t) => shown({ move, t }), true), 1, move);
  assert.equal(catPose(shown(), { ...SENSE, reduce: true }).frame.next, Infinity);
});

test('테라스의 빛은 셰이더의 식과 같다(밤 · 노을 · 흐림 · 볕, 벽등에서 1 · 3 · 5칸)', () => {
  // OfficeTerrace.ts 의 figure 갈래를 한 점에 대해 그대로 옮긴 것(점 섞기 bay 는 가운데 값).
  const shader = (albedo: CatRgb, p: { x: number; y: number; z: number }, wallZ: number, { n, dusk, over, sun, sunColor }: CatSky): number[] => {
    const f3 = TERRACE_FIGURE, clamp01 = (v: number) => Math.min(1, Math.max(0, v)), mod = (a: number, b: number) => a - b * Math.floor(a / b);
    let rgb = albedo.map((c, i) => c * (1 + (f3.night[i] - 1) * n) + f3.lift[i] * n);
    rgb = rgb.map((c, i) => c * (1 + (f3.over[i] - 1) * over * f3.overcast) * (1 + f3.dusk[i] * dusk));
    const power = clamp01(n * 1.4 + dusk * 0.52 + over * 0.23), lx = p.x - (mod(p.x + 2, 4) - 2);
    let f = 0;
    for (let k = -1; k <= 1; k++) { const g = clamp01((4.6 - Math.hypot(p.x - (lx + k * 4), p.y - TERRACE_LAMP_Y, p.z - (wallZ + 0.2))) / 2.6); f += g * g; }
    const L = [1, 0.64, 0.32].map((c) => c * Math.min(f, 1) * 0.4 * power), v = Math.max(...L), q = Math.floor(Math.sqrt(v) * 5 + 0.5) / 5, share = v < 1e-4 ? 0 : q * q / v;
    rgb = rgb.map((c, i) => c + albedo[i] * L[i] * share);
    return rgb.map((c, i) => c * (1 + (0.93 + 0.09 * sunColor[i] - 1) * sun));
  };
  const skies: CatSky[] = [
    { n: 1, dusk: 0, over: 0, sun: 0.4, sunColor: [0.6, 0.7, 1] }, { n: 0.18, dusk: 0.9, over: 0, sun: 0.7, sunColor: [1, 0.7, 0.4] },
    { n: 0, dusk: 0, over: 0.67, sun: 0.1, sunColor: [1, 1, 0.9] }, { n: 0, dusk: 0, over: 0, sun: 1, sunColor: [1, 0.96, 0.81] },
  ];
  for (const sky of skies) for (const far of [1, 3, 5]) for (const x of [4, 5.3, 6]) {
    const at = { x, y: 0.4, z: 10 + far }, albedo: CatRgb = [0.2, 0.22, 0.3], { mul, add } = catTerraceLook(at, 10, sky);
    same(albedo.map((c, i) => c * mul[i] + add[i]), shader(albedo, at, 10, sky), `far ${far} n ${sky.n}`);
  }
  const night = skies[0], near = catTerraceLook({ x: 4, y: 0.3, z: 11 }, 10, night), away = catTerraceLook({ x: 4, y: 0.3, z: 17 }, 10, night);
  assert.ok(near.mul[0] > away.mul[0], '벽등 밑이 더 밝다');
  assert.ok(near.eyes && near.glow > 0.9, '밤에는 눈이 반짝인다');
  const day = catTerraceLook({ x: 4, y: 0.3, z: 11 }, 10, skies[3]);
  assert.equal(day.glow, 0);
  for (const c of day.mul) assert.ok(c > 0.96 && c < 1.03, '볕에서는 고른 색 그대로');
});

test('불이 켜진 방에서는 아무것도 바꾸지 않고, 어두울수록 눈이 반짝인다', () => {
  assert.equal(catRoomLook(1, null), CAT_PLAIN); assert.equal(catRoomLook(1, { x: 0, z: -1 }), CAT_PLAIN);
  assert.ok(catRoomLook(0.7, null).glow < catRoomLook(0.5, null).glow);
  assert.equal(catRoomLook(0.2, null).glow, 1); assert.equal(catRoomLook(0.2, null).rim, null);
  const north = catRoomLook(0.2, { x: 0.1, z: -2 }).rim, east = catRoomLook(0.2, { x: 1.4, z: 0 }).rim;
  assert.ok(north && north.dir[2] < 0 && east && east.dir[0] > 0.6 && north.id !== east.id, '수조가 있는 쪽에서 든다');
  // 북쪽 벽은 같은 공간이 끝나는 줄이다.
  assert.equal(catWallLine((_, z) => (z > 6 && z < 12 ? 1 : 0), 3.4, 9.2), 6);
});

test('선물은 입에 물고 있다가 내려놓고, 새는 날아와 앉았다 날아간다', () => {
  const frame = catFrameOf('walk', 0, 2), cat = { x: 3, y: 0, z: 4 }, mouth = catGiftBit(step({ gift: { g: 3 } }), 100, cat, frame, 2);
  assert.equal(mouth?.art, 'gift.3'); assert.ok((mouth?.u ?? 0) > 20, '화면의 오른쪽을 보면 입도 오른쪽이다');
  assert.ok((catGiftBit(step({ gift: { g: 3 } }), 100, cat, catFrameOf('walk', 0, 4), 4)?.lead ?? 0) < 0, '뒷모습이면 머리에 가린다');
  const down = catGiftBit(step({ gift: { g: 3, at: { x: 3.4, z: 4 } } }), 100, cat, frame, 2);
  assert.deepEqual([down?.x, down?.y, down?.shade], [3.4, 0, true]);
  assert.equal(catGiftBit(step(), 0, cat, frame, 2), null);

  const bird = { t0: 10_000, x: 9, z: 2, y: 0.9, r: 4 }, at = (t: number) => catBirdBits(bird, 4, [1, 0], 10_000 + (t - 1.4) * 1000, 18_000);
  assert.equal(at(1).length, 0);
  assert.ok(at(1.5)[0].z < 1.5 && at(1.5)[0].y > 1.5, '난간 밖에서 날아온다');
  assert.equal(at(3)[0].art, 'extra.bird'); assert.ok(Math.abs(at(3)[0].x - 9) < 0.01);
  assert.ok(at(6)[0].z < 1, '밖으로 날아간다');
  const feather = at(8).find((bit) => bit.art === 'gift.1');
  assert.ok(feather && feather.y === 0 && feather.z > 2 && feather.shade, '깃털은 데크에 내려앉는다');
});

test('머리 위의 표시는 때가 되면 떠올랐다 사라지고, 자는 고양이에게는 잠이 뜬다', () => {
  const at = { x: 1, y: 0, z: 1 }, head = { u: 0, v: 30 }, line = step({ emotes: [['heart', 300], ['heart', 720]] });
  assert.equal(catEmotes(line, 200, at, head, false).length, 0);
  assert.equal(catEmotes(line, 900, at, head, false).length, 2);
  assert.ok((catEmotes(line, 1300, at, head, false)[0].v ?? 0) > (catEmotes(line, 500, at, head, false)[0].v ?? 0), '떠오른다');
  assert.equal(catEmotes(line, 2100, at, head, false).length, 0);
  assert.equal(catEmotes(line, 500, at, head, true)[0].v, catEmotes(line, 900, at, head, true)[0].v, '움직임 최소면 떠 있기만 한다');
  const nap = step({ move: 'curl', t1: 90_000 });
  assert.equal(catEmotes(nap, 3000, at, head, false)[0].art, 'emote.z');
  assert.equal(catEmotes(nap, 5500, at, head, false).length, 0, '잠은 쉬었다 뜬다');
});

test('앞 장과 같으면 다시 그리지 않고, 없어지면 한 번만 알린다', () => {
  const sprite = new CatSprite(createOfficeFineView()), posed = catPose(shown(), SENSE);
  const view = (x: number, bits: CatView['bits'] = []): CatView => ({ cat: { x, y: 0, z: 4, ground: 0, alpha: 1, posed, look: CAT_PLAIN }, bits, box: null, ray: null, flat: 1 });
  assert.equal(sprite.visible, false);
  assert.equal(sprite.show(view(3)), true); assert.equal(sprite.visible, true); assert.equal(sprite.glowing, false);
  assert.equal(sprite.show(view(3)), false, '같은 모습');
  assert.equal(sprite.show(view(3.01)), true, '자리가 달라졌다');
  assert.equal(sprite.show(view(3.01, [{ art: 'emote.heart', x: 3, y: 0, z: 4 }])), true);
  assert.equal(sprite.group.children.filter((child) => child.visible).length, 3, '몸 · 그림자 · 하트');
  assert.equal(sprite.show({ cat: null, bits: [], box: null, ray: null, flat: 1 }), true); assert.equal(sprite.visible, false);
  assert.equal(sprite.show(null), false);
  assert.equal(sprite.frames.drawn, 1);
  const dark = view(3);
  sprite.show({ ...dark, cat: { ...dark.cat!, look: catRoomLook(0.2, null) } });
  assert.equal(sprite.glowing, true, '어두우면 눈빛을 따로 얹는다');
  sprite.dispose();
});

test('그림자는 옆모습에서 길고, 떠 있으면 작다', () => {
  assert.ok(catShade('walk', 2, 0, 1).x > catShade('walk', 0, 0, 1).x);
  assert.ok(catShade('walk', 2, 0, 1).x > catShade('sit', 2, 0, 1).x);
  assert.ok(catShade('leap', 2, 1, 1).x < catShade('leap', 2, 0, 1).x);
  const px = { w: 3, h: 1, data: new Uint8ClampedArray([1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255]) }, turned = catTurned(px, 1, false);
  assert.deepEqual([turned.w, turned.h, turned.data[0], turned.data[8]], [1, 3, 1, 3], '시계 방향으로 한 번');
  assert.equal(catTurned(px, 0, true).data[0], 3); assert.equal(catTurned(px, 2, false).data[0], 3);
});
