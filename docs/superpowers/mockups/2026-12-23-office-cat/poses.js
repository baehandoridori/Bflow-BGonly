// 일회용 시안 — 고양이의 자세와 움직임. 시간 t(초)를 받아 자세를 돌려준다. 난수는 쓰지 않는다.
// 모든 자세의 뼈대가 같다(다리 넷 · 허벅지 둘 · 꼬리 열한 점) → 어떤 자세에서 어떤 자세로든 섞을 수 있다(mixPose).
import { V, clamp, lerp } from './kit.js';

const TAU = Math.PI * 2, { sin, cos, abs, max, PI } = Math;
export const ease = (t) => t * t * (3 - 2 * t);
export const bump = (t, at, wide) => { const u = (t - at) / wide; return abs(u) < 1 ? 0.5 + 0.5 * cos(u * PI) : 0; };
const SIDES = [1, -1], KEYS = ['fl', 'fr', 'bl', 'br'], sideOf = (key) => (key[1] === 'l' ? 1 : -1);

export function tailChain(base, dir, length, curl, n = 10) {
  const out = [base]; let p = base, d = V.norm(dir);
  const step = length / n;
  for (let i = 0; i < n; i++) {
    const [pitch, yaw] = curl(i / (n - 1), i);
    const side = V.norm(V.cross(d, abs(d[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0])), upv = V.cross(side, d);
    d = V.norm(V.add(V.mul(d, cos(pitch)), V.mul(upv, sin(pitch))));
    const s2 = V.norm(V.cross(d, abs(d[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0]));
    d = V.norm(V.add(V.mul(d, cos(yaw)), V.mul(s2, sin(yaw))));
    p = V.add(p, V.mul(d, step));
    out.push(p);
  }
  return out;
}
/** 바닥 아래로 내려간 꼬리는 바닥에 눕힌다. */
const onFloor = (tail, floor = 2.4) => tail.map((p) => (p[1] < floor ? [p[0], floor, p[2]] : p));

export const blink = (t, period = 3.7, at = 0) => { const u = ((t + at) % period + period) % period; return u < 0.06 ? 0.45 : u < 0.15 ? 0 : u < 0.21 ? 0.5 : u > 1.9 && u < 1.96 ? 0.5 : u >= 1.96 && u < 2.03 ? 0 : 1; };
const faceOf = (t, o, more = {}) => ({ eyes: { open: blink(t), pupil: 0.74, look: [0, 0], style: 'open', ...more, ...(o.eyes ?? {}) }, blush: o.blush ?? 1, mouth: o.mouth ?? 'w' });
const EAR = { flat: 0, turn: 0 };

function legs(make) { const out = {}; for (const key of KEYS) out[key] = { ra: key[0] === 'f' ? 3.4 : 4.2, rb: 2.5, toe: [1.4, 1.9, 0], paw: [3.6, 2.4, 3], ...make(key, sideOf(key), key[0] === 'f') }; return out; }

// ─── 서기 · 걷기 · 뛰기 ───────────────────────────────────────────────────────────────────────────

export function stand(t, o = {}) {
  const breath = sin(t * 2) * 0.25, tip = sin(t * 1.5);
  return {
    hip: [-10, 18, 0], belly: [0, 17.4 + breath * 0.4, 0], chest: [9.6, 18.6 + breath, 0], head: [17.6, 30.6 + breath, 0], r: { hip: 7.6, belly: 7.7, chest: 7.2, neck: 6 }, hy: 0, hp: 0, hr: 0, face: faceOf(t, o), earL: EAR, earR: EAR, up: [0, 1, 0],
    ...legs((key, side, front) => ({ root: front ? [9, 15.4, side * 3.7] : [-10, 15.4, side * 4], foot: [front ? 9.8 : -10.6, 0, side * (front ? 3.2 : 3.7)] })),
    thighs: SIDES.map((side) => ({ c: [-10, 15, side * 4.2], r: [5.8, 6.4, 3.7], side })),
    tail: tailChain([-15.6, 21.4, 0], [-0.5, 0.9, 0], 31, (k) => [0.1 - k * 0.55 + tip * 0.02, sin(t * 1.3 - k * 2.4) * 0.09]),
  };
}

export function walk(t, o = {}) {
  const c = (t * (o.speed ?? 1.25)) % 1, reach = o.reach ?? 5.6;
  const foot = (phase, x0, lift) => { const u = (((c + phase) % 1) + 1) % 1, stance = 0.62; if (u < stance) return [x0 + lerp(reach, -reach, u / stance), 0]; const k = (u - stance) / (1 - stance); return [x0 + lerp(-reach, reach, ease(k)), sin(k * PI) * lift]; };
  const bob = sin(c * TAU * 2 + 0.6) * 0.75, sway = sin(c * TAU) * 0.9, L = { bl: foot(0, -10.4, 4.4), fl: foot(0.25, 9.6, 4.8), br: foot(0.5, -10.4, 4.4), fr: foot(0.75, 9.6, 4.8) };
  return {
    hip: [-10, 18 + bob, sway], belly: [0, 17.4 + bob * 0.6, 0], chest: [9.6, 18.6 - bob * 0.7, -sway * 0.6], head: [17.6, 30.6 + sin(c * TAU * 2 + 1.7) * 0.45, -sway * 0.3], r: { hip: 7.6, belly: 7.7, chest: 7.2, neck: 6 }, hy: 0, hp: 0, hr: sin(c * TAU) * 0.03, face: faceOf(t, o), earL: EAR, earR: EAR, up: [0, 1, 0],
    ...legs((key, side, front) => ({ root: front ? [9, 15.4 - bob * 0.5, side * 3.7] : [-10, 15.4 + bob, side * 4], foot: [L[key][0], L[key][1], side * (front ? 3.1 : 3.6)] })),
    thighs: SIDES.map((side) => ({ c: [-10, 15 + bob, side * 4.2], r: [5.8, 6.4, 3.7], side })),
    tail: tailChain([-15.6, 21.4 + bob, sway], [-0.6, 0.85, 0], 31, (k) => [0.12 - k * 0.5 + sin(c * TAU * 2 - k * 3) * 0.05, sin(c * TAU - k * 2.6) * 0.16]),
  };
}

export function run(t, o = {}) {
  const c = (t * (o.speed ?? 2.6)) % 1, gather = cos(c * TAU), air = max(0, sin(c * TAU - 0.5)) * 4.4;
  const foot = (phase, x0, reach, lift) => { const u = (((c + phase) % 1) + 1) % 1; return [x0 + cos(u * TAU) * reach, max(0, -sin(u * TAU)) * lift]; };
  const hip = [-11.5 + gather * 2.6, 16.6 + air + gather * 1.3, 0], chest = [11.4 - gather * 2.4, 16.4 + air - gather * 0.7, 0], L = { fl: foot(0.02, 12 - gather, 10, 5), fr: foot(0.1, 12 - gather, 10, 5), bl: foot(0.5, -10, 10.5, 5), br: foot(0.58, -10, 10.5, 5) };
  return {
    hip, belly: [0, 16.2 + air + gather * 2, 0], chest, head: [20 - gather * 1.6, 27 + air, 0], r: { hip: 7.6, belly: 7.2, chest: 7, neck: 6 }, hy: 0, hp: 0.04, hr: 0, face: faceOf(t, o, { open: 1, pupil: 0.95 }), earL: { flat: 0.34, turn: 0 }, earR: { flat: 0.34, turn: 0 }, up: [0, 1, 0],
    ...legs((key, side, front) => ({ root: front ? [chest[0] - 0.4, 13.6 + air, side * 3.7] : [hip[0], 14 + air, side * 4], foot: [L[key][0], L[key][1] + air * 0.75, side * 3.2], ra: front ? 3.3 : 4.6 })),
    thighs: SIDES.map((side) => ({ c: [hip[0], 14 + air, side * 4.2], r: [6.2, 6.2, 3.7], side })),
    tail: tailChain([hip[0] - 5.4, 19 + air, 0], [-1, 0.28 + gather * 0.16, 0], 31, (k) => [0.05 + sin(c * TAU - k * 2.4) * 0.1, sin(c * TAU * 0.5 - k * 3) * 0.07]),
  };
}

// ─── 앉기 · 세수 · 툭 ──────────────────────────────────────────────────────────────────────────────

export function sit(t, o = {}) {
  const breath = sin(t * 2.1) * 0.35, tip = sin(t * 1.7) * 0.5 + sin(t * 0.63) * 0.5, flick = bump(t % 4.6, 2.2, 0.14);
  return {
    hip: [-6.4, 8.4, 0], belly: [-2.6, 13.4 + breath * 0.4, 0], chest: [2.2, 19.4 + breath, 0], head: [5.4, 32.6 + breath * 0.8, 0], r: { hip: 9.2, belly: 8.8, chest: 6.6, neck: 6 }, hy: 0, hp: -0.04, hr: 0, face: faceOf(t, o), earL: { turn: flick * 0.9, flat: flick * 0.14 }, earR: EAR, up: [0, 1, 0],
    ...legs((key, side, front) => (front ? { root: [4.4, 16, side * 3.1], foot: [6.8, 0, side * 2.9], ra: 3.5, rb: 2.7, toe: [1.2, 1.9, 0] } : { root: [-1, 3, side * 7.6], foot: [4.6, 0, side * 7.6], ra: 2.6, rb: 2.4, toe: [0.6, 1.9, 0], paw: [4.2, 2.3, 2.9] })),
    thighs: SIDES.map((side) => ({ c: [-2.8, 6.4, side * 6.6], r: [7.6, 6.4, 4.6], side })),
    tail: onFloor(tailChain([-11.6, 4.4, -3], [-0.7, -0.1, -0.7], 36, (k) => [k > 0.72 ? 0.12 + tip * 0.2 : 0, 0.34 - k * 0.12 + (k > 0.6 ? tip * 0.08 : 0)])),
  };
}

const over = (pose, more) => { const out = { ...pose, ...more }; for (const key of KEYS) if (more[key]) out[key] = { ...pose[key], ...more[key] }; return out; };

/** 세수: 앞발을 핥고 → 볼과 귀를 문지른다. */
export function groom(t, o = {}) {
  const c = (t % 2.6) / 2.6, lick = c < 0.52, k = 0.5 - 0.5 * cos((lick ? c / 0.52 : (c - 0.52) / 0.48) * TAU * 2), base = sit(t, { ...o, eyes: { style: 'sleep' }, mouth: lick && k > 0.45 ? 'tongue' : 'w' });
  return lick
    ? over(base, { hy: 0.16, hp: -0.3 - k * 0.1, hr: 0.1, fl: { root: [5, 17.4, 4.4], foot: [14.6, 21 + k * 1.4, 4.8], ra: 3.4, rb: 2.8, toe: [0.8, 1.9, 0], paw: [3, 3.4, 3] } })
    : over(base, { hy: 0.1, hp: -0.26 + k * 0.08, hr: 0.34 - k * 0.12, earL: { flat: 0.25 + k * 0.5, turn: 0 }, fl: { root: [5, 17.6, 5.4], foot: [13.6 - k * 2.6, 27 + k * 9, 10.4 + k * 0.6], ra: 3.4, rb: 2.8, toe: [0.4, 1.6, -0.6], paw: [3, 3.4, 3] } });
}

/** 앞발로 툭. 때리기 전에 한 번 든다. */
export function swat(t, o = {}) {
  const c = (t % 1.7) / 1.7, up = ease(clamp((c - 0.12) / 0.2, 0, 1)) * (1 - ease(clamp((c - 0.46) / 0.07, 0, 1))), hit = ease(clamp((c - 0.46) / 0.07, 0, 1)) * (1 - ease(clamp((c - 0.62) / 0.2, 0, 1))), base = sit(t, { ...o, eyes: { open: 1, pupil: 0.94, look: [-0.2, 0.3] } });
  return over(base, { hp: -0.14, hr: -0.08 * up, hy: -0.12, head: [5.4 + hit * 2.4, 32.6 - hit, 0], earL: { flat: 0, turn: -0.2 }, earR: { flat: 0, turn: -0.2 }, fr: { root: [5.4, 17, -3.8], foot: [6.8 + up * 7 + hit * 12.6, up * 18 + hit * 9.4, -3.4 - up], ra: 3.5, rb: 2.8, toe: [1.8, 1.2, 0] } });
}

/** 꼬리 발견: 앉은 채 뒤를 돌아본다. 꼬리 끝이 살랑. */
export function spot(t, o = {}) {
  const base = sit(t, { ...o, eyes: { open: 1, pupil: 1.02, look: [0, -0.2] } }), k = ease(clamp(t / 0.3, 0, 1)), wag = sin(t * 9);
  return { ...over(base, { hy: -k * 1.2, hp: -0.12, hr: -k * 0.12, head: [5.4 - k * 1.6, 32.2, -k * 1.4], earL: { flat: 0, turn: -0.2 }, earR: { flat: 0, turn: -0.2 } }), keepHead: true, tail: onFloor(tailChain([-11.6, 4.4, -3], [-0.7, -0.1, -0.7], 34, (q) => [q > 0.5 ? 0.42 + wag * 0.12 : 0.02, 0.2 - q * 0.1 + (q > 0.6 ? wag * 0.14 : 0)])) };
}

/** 꼬리잡기: 몸이 고리처럼 휘고, 머리가 꼬리 끝을 쫓아 돈다. c 는 발 구르는 박자. */
export function chase(t, o = {}) {
  const c = o.c ?? t * 3.2, bob = abs(sin(c * PI)) * 1.6, ring = (a, r, y) => [cos(a) * r, y, sin(a) * r], bite = o.bite ?? 0, R = 13;
  const hip = ring(-1.72, R, 13.4 + bob * 0.7), chest = ring(-0.3, R, 12.8 + bob), head = ring(0.62 + bite * 0.1, R + 2.6, 15.4 + bob * 1.2 - bite * 2), wag = sin(c * TAU * 0.5) * 0.09;
  const foot = (side, front) => { const phase = c * TAU * 0.5 + (front ? 0 : PI) + (side > 0 ? 0 : 0.9); return ring((front ? -0.12 : -1.66) + sin(phase) * 0.28, R - side * 5, max(0, cos(phase)) * 4); };
  return {
    hip, belly: ring(-1.0, R + 1, 13 + bob * 0.8), chest, head, r: { hip: 7.2, belly: 6.8, chest: 6.6, neck: 5.4 }, hy: 2.5 + bite * 0.2, hp: -0.1 - bite * 0.1, hr: -0.16, headR: [11.4, 11, 13.4], keepHead: true,
    face: faceOf(t, o, { open: 1, pupil: 1.06, look: [0.4, 0] }), earL: { flat: 0.3, turn: 0 }, earR: { flat: 0.3, turn: 0 }, up: [0, 1, 0],
    ...legs((key, side, front) => ({ root: ring(front ? -0.22 : -1.7, R - side * 3.6, 9), foot: foot(side, front), ra: front ? 3.2 : 3.8, rb: 2.5, toe: [0, 1.8, 1], paw: [3, 2.4, 3.4] })),
    thighs: SIDES.map((side) => ({ c: ring(-1.72, R - side * 3.4, 11.4 + bob * 0.6), r: [4.8, 5.6, 5], side })),
    tail: Array.from({ length: 11 }, (_, i) => { const k = i / 10, a = -2.2 - k * (2.36 - bite * 0.1) + wag * k; return ring(a, R + 1.4 + sin(k * PI) * 3 + k * 2.4, 13.4 + bob * (1 - k) + sin(k * PI) * 3 - k * 3 + sin(c * TAU * 0.5 - k * 3) * 1.4 * k); }),
  };
}

/** 어질어질: 주저앉아 머리가 빙글. */
export function dizzy(t, o = {}) {
  const a = t * 5.4, fade = 1 - ease(clamp((t - 1.1) / 0.7, 0, 1)), base = sit(t, { ...o, eyes: { style: fade > 0.15 ? 'dizzy' : 'open', open: 1 } });
  return over(base, { head: [5.4 + sin(a) * 1.6 * fade, 32 + cos(a * 2) * 0.4, cos(a) * 2.6 * fade], hr: cos(a) * 0.3 * fade, hp: sin(a) * 0.12 * fade, chest: [2.2 + sin(a) * 0.8 * fade, 19.2, cos(a) * 1.2 * fade], earL: { flat: 0.3 * fade, turn: 0 }, earR: { flat: 0.3 * fade, turn: 0 } });
}

/** 앉아서 앞의 물건을 앞발로: reach 뻗기 · lift 들기 · stare 이쪽을 빤히. */
export function tap(t, { reach = 0, lift = 0, stare = 0, ...o } = {}) {
  const base = sit(t, { ...o, eyes: { open: 1, pupil: stare ? 0.74 : 0.98, look: stare ? [0, 0] : [0.2, -0.5] } });
  return { ...over(base, { hp: stare ? -0.02 : -0.24 - reach * 0.06, hy: stare ? 0 : 0.02, head: [5.4 + reach * 3 + (stare ? 0 : 1), 32.6 - reach * 2.2 - (stare ? 0 : 1), 0], chest: [2.2 + reach * 1.8, 19.4 - reach * 0.8, 0], earL: { flat: 0, turn: stare ? 0 : -0.2 }, earR: { flat: 0, turn: stare ? 0 : -0.2 }, fr: { root: [5.4 + reach * 1.6, 17 - reach, -3.6], foot: [6.8 + lift * 5 + reach * 12.4, lift * 9 + reach * 2.6, -3 + reach * 1.4], ra: 3.5, rb: 2.8, toe: [1.8, 1.4, 0] } }), stare };
}

/** 가장자리에서 아래를 내려다본다. */
export function peek(t, o = {}) {
  const w = sin(t * 2.4);
  return {
    hip: [-9.4, 14.6, 0], belly: [0, 12.4, 0], chest: [8.8, 9.4, 0], head: [17.6 + w * 0.3, 13.6, 0], r: { hip: 8, belly: 7.8, chest: 7.4, neck: 6 }, hy: 0, hp: -0.42, hr: w * 0.06, face: faceOf(t, o, { open: 1, pupil: 1.02, look: [0, -0.6] }), earL: { flat: 0, turn: -0.3 }, earR: { flat: 0, turn: -0.3 }, up: [0, 1, 0],
    ...legs((key, side, front) => (front ? { root: [9, 7.4, side * 4.4], foot: [14, 0, side * 4.4], ra: 3.5, rb: 2.7 } : { root: [-9, 9, side * 5], foot: [-6.4, 0, side * 5.2], ra: 4, rb: 2.6 })),
    thighs: SIDES.map((side) => ({ c: [-8.8, 10.4, side * 5], r: [6.4, 6.2, 4], side })),
    tail: tailChain([-15, 16, 0], [-0.6, 0.8, 0], 31, (q) => [0.02 - q * 0.3 + w * 0.05, sin(t * 3 - q * 2.4) * 0.14]),
  };
}

/** 하품. */
export function yawn(t, o = {}) {
  const c = (t % 2.4) / 2.4, k = ease(clamp(sin(c * PI) * 1.5, 0, 1)), base = sit(t, { ...o, eyes: { style: k > 0.3 ? 'sleep' : 'open', open: 1 }, mouth: k > 0.45 ? 'yawn' : 'w' });
  return over(base, { hp: k * 0.26, head: [5.4 - k * 1.2, 32.6 + k * 1.2, 0], earL: { flat: k * 0.5, turn: 0 }, earR: { flat: k * 0.5, turn: 0 } });
}

// ─── 눕기 ─────────────────────────────────────────────────────────────────────────────────────────

/** 식빵. 앞발을 가슴 밑에 접어 넣고 꾸벅. */
export function loaf(t, o = {}) {
  const breath = sin(t * 1.7) * 0.4, nod = o.awake ? 0 : ease(clamp(sin(t * 0.55) * 1.4, 0, 1));
  return {
    hip: [-7.4, 9.4 + breath * 0.5, 0], belly: [0, 9.8 + breath, 0], chest: [6.6, 10 + breath * 0.7, 0], head: [10.6, 21.4 + breath * 0.7 - nod * 2.6, 0], r: { hip: 9.8, belly: 10.4, chest: 9.2, neck: 7 }, hy: 0, hp: -0.04 - nod * 0.3, hr: 0, face: faceOf(t, o, o.awake ? {} : { open: 0.6 - nod * 0.6, style: nod > 0.72 ? 'sleep' : 'open' }), earL: { flat: nod * 0.16, turn: 0 }, earR: { flat: nod * 0.16, turn: 0 }, up: [0, 1, 0],
    ...legs((key, side, front) => (front ? { root: [8, 6.4, side * 4.4], foot: [12.2, 0, side * 3.6], ra: 4.4, rb: 3, toe: [0, 2.6, 0], paw: [3, 2.7, 3.4] } : { root: [-4, 3.4, side * 7.6], foot: [1.8, 0, side * 8.4], ra: 3, rb: 2.4, toe: [0.6, 1.8, 0], paw: [3.8, 2.1, 2.6] })),
    thighs: SIDES.map((side) => ({ c: [-6.4, 7.2, side * 6.4], r: [8.2, 7, 4.6], side })),
    tail: onFloor(tailChain([-15.4, 4.2, -3], [-0.5, 0, -0.9], 36, (k) => [0, (k < 0.45 ? 0.36 : 0.08) + sin(t * 1.1) * 0.012]), 2.6),
  };
}

/** 동그랗게 말고 자기. 몸이 고리를 이루고 꼬리가 코를 덮는다. */
export function curl(t, o = {}) {
  const breath = sin(t * 1.35) * 0.55, ring = (a, r, y) => [cos(a) * r, y, sin(a) * r], twitch = bump(t % 5.2, 3, 0.12);
  return {
    hip: ring(-1.95, 7.6, 8.6 + breath * 0.5), belly: ring(3.02, 8, 9.2 + breath), chest: ring(1.75, 7.4, 8.8 + breath * 0.8), head: [8.4, 11.2 + breath * 0.5, 5.6], r: { hip: 9.2, belly: 9.2, chest: 8.4, neck: 7 }, hy: -0.62, hp: -0.16, hr: -0.3, headR: [11.6, 10.6, 13.6], face: faceOf(t, o, { style: 'sleep' }), earL: { flat: 0.1, turn: 0 }, earR: { flat: 0.1 + twitch * 0.6, turn: twitch * 0.4 }, up: [0, 1, 0],
    ...legs((key, side, front) => (front ? { root: ring(1.1, 9.6, 5), foot: ring(side > 0 ? 0.62 : 0.3, 15, 0), ra: 3.6, rb: 2.8, toe: [0, 2.3, 0], paw: [3.4, 2.5, 3.2] } : { root: ring(-1.2, 10, 4), foot: ring(side > 0 ? -0.5 : -0.62, side > 0 ? 9 : 12.4, 0), ra: 3, rb: 2.6, toe: [0, 2.2, 0], paw: [3.5, 2.4, 3.3] })),
    thighs: [{ c: ring(-1.9, 7.4, 7.4), r: [7.4, 7, 7.4], side: 1 }, { c: ring(-1.25, 8.8, 7), r: [7.2, 6.6, 6.6], side: -1 }],
    tail: Array.from({ length: 11 }, (_, i) => { const k = i / 10, a = -2.25 + k * 2.5; return ring(a, 13 + sin(k * PI) * 2.6, 4.2 + (1 - k) * 1.6 + sin(t * 1.35) * 0.15 * k); }), tailR: [3.3, 2.9],
  };
}

/** 배 까고 누워 앞발 꼼지락. */
export function belly(t, o = {}) {
  // 옆으로 벌러덩: 배와 얼굴이 보는 사람 쪽(k)을 향하고, 머리는 바닥에 붙인 채 이쪽을 본다.
  const k = o.k ?? -1, w = sin(t * 2.6) * 0.5 + sin(t * 1.1) * 0.5, breath = sin(t * 1.9) * 0.4, b = V.norm([0, 0.66, 0.75 * k]), side = V.cross([1, 0, 0], b), spot = (x, y, z, along, across) => [x, y + b[1] * along + side[1] * across, z + b[2] * along + side[2] * across], paddle = sin(t * 3.1), knead = sin(t * 3.1 + 1.6);
  return {
    hip: [-10.6, 8.8, 0], belly: [-0.8, 8.9 + breath * 0.5, 0], chest: [8, 8.6 + breath * 0.3, 0], head: [19.4, 11.6 + w * 0.5, k * 2.4], r: { hip: 8.8, belly: 9 + breath * 0.4, chest: 7.8, neck: 6.2 },
    hy: k * 1.36, hp: 0.34 + w * 0.05, hr: -k * (1.22 + w * 0.1), headR: [11.6, 11.2, 13.8], face: faceOf(t, o, { style: 'happy', ...(o.awake ? { style: 'open' } : {}) }), earL: { flat: 0.12, turn: 0.1 }, earR: { flat: 0.12, turn: 0.1 }, up: V.mul(b, -1),
    ...legs((key, s, front) => (front
      ? { root: spot(7.6, 8.6, 0, 3, s * 3.6), foot: spot(6.4 + (s > 0 ? paddle : knead) * 1.5, 8.4, 0, 12.4 + (s > 0 ? knead : paddle) * 1.2, s * 4.4), ra: 3.5, rb: 2.8, toe: V.mul(b, 1.5), paw: [3.2, 3.2, 3.2] }
      : { root: spot(-11, 8.8, 0, 2, s * 4.8), foot: spot(-14.5 + (s > 0 ? 3.4 : 0) + knead * 0.5, 8, 0, 13.2 + (s > 0 ? 0 : paddle) * 0.8, s * 5.6), ra: 4.5, rb: 2.8, toe: V.mul(b, 1.6), paw: [3.3, 3.3, 3.3] })),
    thighs: SIDES.map((s) => ({ c: spot(-11, 8.8, 0, 3, s * 5), r: [6.4, 6.4, 5.4], side: s })),
    tail: onFloor(tailChain([-18, 6, -k * 1.5], [-1, -0.25, -k * 0.1], 31, (q) => [0.02, -k * (0.12 + q * 0.16) + sin(t * 2.1 - q * 2.6) * 0.16])),
  };
}

/** 쭈욱 기지개. */
export function stretch(t, o = {}) {
  const c = (t % 3.2) / 3.2, k = ease(clamp(sin(c * PI) * 1.35, 0, 1)), shake = k > 0.95 ? sin(t * 38) * 0.22 : 0, base = stand(t, { ...o, eyes: { style: k > 0.55 ? 'happy' : 'open', open: 1 }, mouth: k > 0.78 ? 'yawn' : 'w' }), chest = [9.6 + k * 4.8, 18.6 - k * 10.2, 0], hip = [-10 - k * 1.5, 18 + k * 1.6, shake];
  return over(base, {
    hip, belly: [k * 2, 17.4 - k * 4, 0], chest, head: [17.6 + k * 6.6, 30.6 - k * 14, 0], hp: k * 0.22, earL: { flat: k * 0.75, turn: 0 }, earR: { flat: k * 0.75, turn: 0 },
    fl: { root: [chest[0], chest[1] - 2.4, 3.7], foot: [9.8 + k * 17, 0, 3.2 + k * 1.4] }, fr: { root: [chest[0], chest[1] - 2.4, -3.7], foot: [9.8 + k * 17, 0, -3.2 - k * 1.4] }, bl: { root: [hip[0], 15.4 + k, 4] }, br: { root: [hip[0], 15.4 + k, -4] },
    thighs: SIDES.map((side) => ({ c: [hip[0], 15 + k * 1.4, side * 4.2], r: [5.8, 6.4, 3.7], side })),
    tail: tailChain([hip[0] - 5.6, 21.4 + k * 1.6, 0], [-0.5 + k * 0.2, 0.9, 0], 31, (q) => [-0.02 - q * 0.3 + shake * 0.1, sin(t * 2 - q * 2) * 0.07]),
  });
}

/** 사냥 준비: 납작 엎드려 엉덩이를 씰룩, 동공이 커진다. */
export function wiggle(t, o = {}) {
  const w = sin(t * 15) * 2;
  return {
    hip: [-10.4, 14 + abs(cos(t * 15)) * 0.7, w], belly: [0, 10.6, w * 0.4], chest: [9.4, 8.6, 0], head: [16.8, 16 + sin(t * 3) * 0.3, 0], r: { hip: 8, belly: 7.8, chest: 7.4, neck: 6 }, hy: 0, hp: 0.05, hr: sin(t * 7.5) * 0.03, face: faceOf(t, o, { open: 1, pupil: 1.06 }), earL: { flat: 0.2, turn: -0.2 }, earR: { flat: 0.2, turn: -0.2 }, up: [0, 1, 0],
    ...legs((key, side, front) => (front ? { root: [9.6, 7, side * 4.6], foot: [15.6, 0, side * 5], ra: 3.5, rb: 2.7 } : { root: [-9.6, 9, side * 5 + w], foot: [-7, max(0, sin(t * 15 + (side > 0 ? 0 : PI))) * 1.2, side * 5.4], ra: 4, rb: 2.6 })),
    thighs: SIDES.map((side) => ({ c: [-10, 9.8, side * 5.2 + w], r: [6.8, 6.6, 4.2], side })),
    tail: tailChain([-16.8, 17, w], [-1, 0.12, 0], 30, (q) => [q > 0.6 ? 0.14 : 0.02, sin(t * 7 - q * 2.4) * (0.05 + q * 0.16)]),
  };
}

/** 뛰어오르기: 몸을 길게 뻗는다. k 0 도움닫기 → 1 착지. */
export function leap(t, o = {}) {
  const k = o.k ?? (t % 0.8) / 0.8, s = sin(k * PI), tilt = cos(k * PI) * 0.55, base = stand(t, { ...o, eyes: { open: 1, pupil: 0.98 } }), at = (x, y, z = 0) => [x * cos(tilt) - y * sin(tilt), 17 + x * sin(tilt) + y * cos(tilt), z];
  return over(base, {
    hip: at(-11.5 - s * 1.5, 0), belly: at(0, 0.5), chest: at(11 + s * 1.5, 0.5), head: V.add(at(20 + s, 9), [0, 1.5, 0]), hp: tilt * 0.6, earL: { flat: 0.4, turn: 0 }, earR: { flat: 0.4, turn: 0 },
    fl: { root: at(10, -3, 3.7), foot: at(17 + s * 6, -12 + s * 5, 3.2) }, fr: { root: at(10, -3, -3.7), foot: at(16 + s * 6, -13 + s * 5, -3.2) }, bl: { root: at(-11, -3, 4), foot: at(-15 - s * 8, -13 + s * 4, 3.6) }, br: { root: at(-11, -3, -4), foot: at(-14 - s * 8, -14 + s * 4, -3.6) },
    thighs: SIDES.map((side) => ({ c: at(-11.5, -2.6, side * 4.2), r: [6, 6, 3.7], side })), tail: tailChain(at(-17.6, 3), [-cos(tilt), 0.2 - sin(tilt), 0], 30, (q) => [0.05 + q * 0.05, sin(t * 6 - q * 3) * 0.05]),
  });
}

/** 들려서 축 늘어진 액체 고양이. */
export function dangle(t, o = {}) {
  const long = 1 + sin(t * 1.2) * 0.02, at = (d, side = 0, f = 0) => [f + sin(t * 2.4) * d * 0.02, 50 - d * long, side + sin(t * 2.4 - d * 0.05) * (d / 40) * 1.6];
  return {
    hip: at(34), belly: at(23), chest: at(13), head: [4, 51, 0], r: { hip: 8.6, belly: 7.8, chest: 7, neck: 5.8 }, up: [-1, 0, 0], hy: sin(t * 0.9) * 0.16, hp: -0.02, hr: sin(t * 1.2) * 0.05, face: faceOf(t, o, { pupil: 0.86 }), earL: { flat: 0.16, turn: 0 }, earR: { flat: 0.16, turn: 0 },
    ...legs((key, side, front) => { const root = front ? at(12, side * 4.8, 3) : at(34, side * 4.6, 1); return front ? { root, foot: V.add(root, [8.2, -1.4 + sin(t * 2.4 + side) * 0.6, side * 3.8]), ra: 3.4, rb: 2.7, toe: [1.4, 1.4, 0], paw: [3.2, 2.7, 3.1] } : { root, foot: V.add(root, [4.2, -13.6 + sin(t * 2.4 + side * 0.7) * 0.8, side * 0.9]), ra: 4.6, rb: 2.7, toe: [1.8, 0.6, 0], paw: [4, 2.6, 3] }; }),
    thighs: SIDES.map((side) => ({ c: at(36, side * 4.8, 1.4), r: [5.4, 7.2, 4], side })),
    tail: tailChain(at(40, 0, -4), [-0.3, -1, 0], 28, (q) => [0.05 + q * 0.16, sin(t * 2.4 - q * 2.2) * 0.12]),
  };
}

export const MOVES = { stand, walk, run, sit, groom, swat, yawn, loaf, curl, belly, stretch, wiggle, leap, dangle, spot, chase, dizzy, tap, peek };

// ─── 섞기 ─────────────────────────────────────────────────────────────────────────────────────────

const mixAny = (a, b, t) => {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t);
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => mixAny(v, b[i] ?? v, t));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const out = {}; for (const key of Object.keys(a)) out[key] = key in b ? mixAny(a[key], b[key], t) : a[key]; for (const key of Object.keys(b)) if (!(key in a)) out[key] = b[key]; return out; }
  return t < 0.5 ? a : b;
};
const FULL = { headR: [12, 11.4, 14.2], tailR: [2.7, 2.3] };
export const mixPose = (a, b, t) => (t <= 0 ? a : t >= 1 ? b : mixAny({ ...FULL, ...a }, { ...FULL, ...b }, t));
