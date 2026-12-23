// 시안 — 고르는 화면에서만 쓰는 자세 몇 가지.
import { clamp } from './kit.js';
import { MOVES, tailChain, ease } from './poses.js';
const { sin, cos, abs, max, PI } = Math, SIDES = [1, -1];
const over = (pose, more) => { const out = { ...pose, ...more }; for (const key of ['fl', 'fr', 'bl', 'br']) if (more[key]) out[key] = { ...pose[key], ...more[key] }; return out; };

/** 펑: 등을 활처럼 굽히고 꼬리가 병솔이 된다. */
function puff(t, o = {}) {
  const base = MOVES.stand(t, { eyes: { open: 1, pupil: 1.06 }, ...o }), s = sin(t * 30) * 0.35, leg = (x, side, front) => ({ root: [x, 17, side * 3.4], foot: [x * 0.62 + (front ? 1 : -1), 0, side * 2.6], ra: 4, rb: 2.7 });
  return over(base, {
    hip: [-7.4, 21 + s, 0], belly: [0, 27 + s, 0], chest: [7.6, 21.6 + s, 0], head: [15.6, 27, 0], hp: -0.16, r: { hip: 9.4, belly: 9.6, chest: 9, neck: 7.4 }, earL: { flat: 0.85, turn: 0 }, earR: { flat: 0.85, turn: 0 },
    fl: leg(8, 1, true), fr: leg(8, -1, true), bl: leg(-8, 1), br: leg(-8, -1), thighs: SIDES.map((side) => ({ c: [-7.6, 16.6, side * 4.2], r: [6.4, 7, 4.2], side })),
    tail: tailChain([-13, 25, 0], [-0.5, 1, 0], 33, (k) => [0.03 + (k > 0.6 ? 0.08 : 0), sin(t * 24 - k * 2) * 0.03]), tailR: [5.4, 5.8],
  });
}
/** 앞발로 바닥을 긁어 덮는 시늉. */
function dig(t, o = {}) {
  const c = (t * 2.3) % 1, k = c < 0.55 ? c / 0.55 : 1 - (c - 0.55) / 0.45, base = MOVES.stand(t, { eyes: { open: 0.45, pupil: 0.74 }, mouth: 'w', ...o });
  return over(base, { chest: [9.6, 16.4 - k * 0.6, 0], head: [17.4 + k * 0.8, 24.4 - k, 0], hp: -0.3, earL: { flat: 0.7, turn: 0 }, earR: { flat: 0.7, turn: 0 }, fr: { root: [9, 13.4, -3.7], foot: [19 - k * 11, abs(sin(c * PI)) * (c < 0.55 ? 0.4 : 6), -3.4], ra: 3.4, rb: 2.6 }, fl: { root: [9, 13.4, 3.7] } });
}
/** 냄새를 맡고 굳은 얼굴: 입이 헤 벌어진다. */
function stink(t, o = {}) { const base = MOVES.stand(t, { eyes: { open: 0.5, pupil: 0.74 }, mouth: 'tongue', ...o }), k = ease(clamp(t / 0.3, 0, 1)); return over(base, { hp: 0.16 * k, head: [16.4, 31.4, 0], earL: { flat: 0.4 * k, turn: 0.4 * k }, earR: { flat: 0.4 * k, turn: 0.4 * k } }); }
/** 고개를 내려 밥을 먹는다. */
function eat(t, o = {}) { const base = MOVES.stand(t, { eyes: { style: 'happy' }, ...o }), k = abs(sin(t * 9)); return over(base, { chest: [9.4, 14.6, 0], head: [18.4, 16.6 - k * 1.4, 0], hp: -0.44, fl: { root: [9, 12, 3.7] }, fr: { root: [9, 12, -3.7] } }); }
/** 끼익: 앞발을 뻗고 엉덩이를 낮춰 버티지만 미끄러진다. */
function skid(t, o = {}) {
  const base = MOVES.stand(t, { eyes: { open: 1, pupil: 1.06 }, ...o }), w = sin(t * 34) * 0.4;
  return over(base, {
    hip: [-10.4, 11.4 + w * 0.4, 0], belly: [-1.4, 13.4, 0], chest: [7.4, 17 + w * 0.3, 0], head: [13.6, 28.6, 0], hp: 0.08, earL: { flat: 0.95, turn: 0 }, earR: { flat: 0.95, turn: 0 },
    fl: { root: [8.4, 14, 3.7], foot: [20.4 + w, 0, 4] }, fr: { root: [8.4, 14, -3.7], foot: [18.4 - w, 0, -4] }, bl: { root: [-9.6, 9, 4.4], foot: [-1.4 + w, 0, 5] }, br: { root: [-9.6, 9, -4.4], foot: [-3 - w, 0, -5] },
    thighs: SIDES.map((side) => ({ c: [-10, 9.6, side * 4.8], r: [6.8, 6.6, 4], side })), tail: tailChain([-16, 13.4, 0], [-0.7, 0.9, 0], 32, (k) => [0.02 - k * 0.05, sin(t * 22 - k * 3) * 0.05]),
  });
}
/** 앉아서 올려다보기. */
function gaze(t, { up = 0.34, side = 0, ...o } = {}) { const base = MOVES.sit(t, o); return { ...base, hp: up, hy: side, keepHead: true, head: [4.8, 32.4 + sin(t * 2.1) * 0.28, 0] }; }
export const MORE = { ...MOVES, puff, dig, stink, eat, gaze, skid };
