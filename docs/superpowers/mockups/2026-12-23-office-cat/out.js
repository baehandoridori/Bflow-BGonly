// 이번에 고친 장면 — 수족관 앞, 테라스, 그리고 큰 우당탕탕을 참고 있을 때. 바탕은 진짜 사무실에서 떠낸 그림이다.
import { BITS, clamp, lerp } from './stage.js';

const { sin, cos, abs, PI, floor, min, max, round, hypot } = Math;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), on = (t, a, b) => t >= a && t < b, soft = (k) => k * k * (3 - 2 * k), hop = (k) => 4 * k * (1 - k);
/** [때, 값] 사이를 부드럽게 잇는다. */
const keys = (t, ...list) => { let i = 0; while (i + 2 < list.length && t >= list[i + 1][0]) i++; const [a, u] = list[i], [b, v] = list[i + 1]; return lerp(u, v, soft(seg(t, a, b))); };

const zzz = (s, x, y, z, t, from = 0) => { for (let i = 0; i < 2; i++) { const u = t - from - i * 0.9; if (u > 0) s.emote('z', x, y, z, (u % 1.8) / 1.8, 0.2); } };
/** 난간에 앉는 파랑새. 떨구고 간 깃털이 고양이의 선물이 된다. */
const BLUE = { o: '#1d2b45', b: '#6fb1ec', d: '#3f7fc0', w: '#f6efe0', k: '#10141f', y: '#f0a63c' };
Object.assign(BITS, {
  bird: { c: BLUE, d: ['.......ooooo....', '......obbbbbo...', '.....obbbbbbbo..', '.....obbbwkwbo..', '.....obwwkkwyyo.', '....oobwwwwwyo..', '..oobbbwwwwwo...', '.obbdbbwwwwwwo..', 'obbdddbbwwwwwo..', 'obdddddbwwwwwo..', '.odddddwwwwwo...', '..oodddwwwwo....', '....ooooooo.....', '......o..o......'] },
  birdUp: { c: BLUE, d: ['......oo..........', '.....oddo.........', '.....odddo........', '......odddo.ooo...', '......oddddobbbo..', '.oo...oodddbbkbyo.', 'obboooobdddbwwwyo.', 'obbbbbbbbddwwwwo..', '.ooobbbbwwwwwwo...', '....oobwwwwwoo....', '......ooooooo.....'] },
  birdDown: { c: BLUE, d: ['............ooo...', '.oo........obbbo..', 'obboo..oooobbkbyo.', 'obbbboobbbbbwwwyo.', '.oobbbbbbbbwwwwo..', '...obbddddbwwwo...', '....oodddddwwo....', '......odddddo.....', '.......odddo......', '........oddo......', '.........oo.......'] },
});
// ─── 수족관 앞 ───────────────────────────────────────────────────────────────────────────────────────────
/** 물빛: 불 꺼진 방에서는 수조를 보는 쪽(뒤 · 위)만 밝다. */
const WATER = { tint: [0.24, 0.29, 0.44], rim: { dir: [0.1, 0.62, -0.62], color: [58, 176, 200], power: 1, from: 0.02, gain: 4.4 }, lamp: { ambient: 0.46, tone: '#8ea8dc', sun: 0, rim: 2.6, color: '#5fd6ee' } };
/** 물고기를 눈으로 좇다가, 참지 못하고 유리를 친다. 그러고는 누가 봤는지 돌아본다. */
function tank(dark) {
  return {
    T: 11, still: 8.2, room: dark ? 'room-dark' : 2, glow: dark, light: dark ? WATER : null, cam: { x: 7.1, z: 4.5, y: 0.95, w: 104 }, close: 0.88,
    play(s, t) {
      const HIT = 6.55, dart = t > HIT, fx = dart ? keys(t, [HIT, 7.12], [HIT + 0.28, 7.78], [HIT + 1.6, 7.7], [11, 6.45]) : keys(t, [0, 6.45], [2.1, 7.62], [4.1, 6.6], [5, 7.12], [HIT, 7.12]);
      const right = dart ? t < HIT + 1.2 : t < 2.1 || on(t, 4.1, 5), still = on(t, 5, HIT), gx = 7.05 - sin(t * PI / 5.5 + 1) * 0.62;
      s.thing('fish2', gx, 1.62 + sin(t * 1.7 + 1) * 0.05, 4.02, { turn: cos(t * PI / 5.5 + 1) < 0 }); s.thing('fish', fx, 1.42 + sin(t * 2.2) * (still ? 0.015 : 0.05), 4.03, { turn: right });
      if (dart && t < HIT + 1.1) s.over(() => { const k = (t - HIT) / 1.1; s.g.fillStyle = 'rgba(214,248,255,.9)'; for (let i = 0; i < 4; i++) { const [a, b] = s.put(7.14 + i * 0.08, 1.4 + k * (0.24 + i * 0.05), 4.04); if (k < 0.55 + i * 0.12) s.g.fillRect(a, b, (1 + i % 2) * s.D, (1 + i % 2) * s.D); } });
      const caught = on(t, 7.35, 9.3), tilt = 0.3 * (soft(seg(t, 5.05, 5.25)) - soft(seg(t, 5.55, 5.7)));
      const hy = caught ? -1.5 : clamp((7.0 - fx) * 0.95, -0.66, 0.66);
      const up = seg(t, HIT - 0.26, HIT + 0.3);
      if (on(t, 5.72, HIT - 0.26)) s.cat({ x: 6.62, z: 4.78, d: 4, m: 'wiggle', t });
      else if (up > 0 && up < 1) s.cat({ x: 6.7, z: 4.62, y: hop(up) * 0.98, hop: true, d: 3, m: 'swat', t: 0.8 + up * 0.3 });
      else s.cat({ x: t < 5.72 ? 6.46 : 6.62, z: 4.78, d: 3, m: 'gaze', t, o: { up: caught ? 0 : 0.2, side: hy, eyes: caught ? { open: 1, pupil: 1.06 } : { open: 1, pupil: 0.98 } }, mod: { hr: tilt, ...(caught ? { earL: { flat: 0.5, turn: 0.3 }, earR: { flat: 0.5, turn: 0.3 } } : {}) } });
      const jump = seg(t, HIT + 0.05, HIT + 0.4);
      s.tot({ x: 7.74, z: 4.9, y: jump < 1 ? hop(jump) * 0.16 : 0, hop: true, m: jump > 0 && jump < 1 ? 'jump' : 'idle', t: 0.3 + sin(t) * 0.1, h: caught ? lerp(2.5, 0.35, soft(seg(t, 7.7, 8)) - soft(seg(t, 9.3, 9.6))) : 2.75 - (fx - 7) * 0.5, o: { k: jump }, tilt: -tilt * 1.2 });
      s.emote('dots', 6.46, 1.5, 4.78, (t - 7.7) / 1.4);
    },
  };
}
export const AQUA = { day: tank(false), dark: tank(true) };

// ─── 테라스 ─────────────────────────────────────────────────────────────────────────────────────────────
const NIGHT = { tint: [0.62, 0.66, 0.92], rim: { dir: [0, 0.6, -0.7], color: [96, 78, 150], power: 0.9, from: 0.05, gain: 4 }, lamp: { ambient: 0.8, tone: '#a9b8ee', sun: 0.2, rim: 1.7, color: '#c0a6ff' } };
const DUSK = { tint: [1, 0.9, 0.8], rim: { dir: [0.1, 0.78, -0.5], color: [150, 84, 34], power: 1, from: 0.1, gain: 4 }, lamp: { ambient: 0.92, tone: '#ffe3c4', sun: 0.9, rim: 1.1, color: '#ffb877' } };
const seated = (s, x, z, o = {}) => s.person({ x, z, d: 'D', shadow: false, dy: 8, cut: 41, ...o });

/** 낮: 참새가 난간에 앉는다. */
const sparrow = {
  T: 11, still: 3.6, room: 'terr-day', close: 0.86, cam: { x: 8.05, z: 6.1, y: 1.28, w: 186 },
  play(s, t) {
    const IN = 1.4, SIT = 2.2, GO = 4.95, OUT = 6.3, flap = floor(t * 14) % 2 ? 'birdUp' : 'birdDown', k = seg(t, IN, SIT), q = seg(t, GO, OUT), TOP = 1.13;
    const bx = 9.15 + (on(t, 3.1, 99) ? 0.22 * soft(seg(t, 3.1, 3.25)) : 0) - 0.3 * soft(seg(t, 4.1, 4.25)), by = TOP + hop(seg(t, 3.1, 3.25)) * 0.1 * (t < 3.3 ? 1 : 0) + (on(t, 4.1, 4.25) ? hop(seg(t, 4.1, 4.25)) * 0.1 : 0);
    if (on(t, IN, SIT)) s.thing(flap, lerp(4.9, 9.15, k), lerp(3.1, TOP, soft(k)) + sin(k * 9) * 0.06, lerp(4.4, 6, k), { turn: false });
    else if (on(t, SIT, GO)) s.thing('bird', bx, by, 6, { turn: t > 4.1 });
    else if (on(t, GO, OUT)) s.thing(flap, lerp(9.07, 12.9, q), lerp(TOP, 3.9, q ** 0.8), lerp(6, 4, q));
    // 놓고 간 깃털이 팔랑팔랑 내려앉는다.
    if (t > GO + 0.1) { const f = seg(t, GO + 0.1, GO + 2.3); s.thing('feather', 9.0 + sin(f * 11) * 0.2 * (1 - f) + 0.12 * f, TOP * (1 - f) ** 0.9 + 0.3 * hop(min(1, f * 2)) * (1 - f), lerp(6.1, 7.15, f), { shadow: f >= 1 }); }
    const LEAP = 4.72, LAND = 5.05, wag = sin(t * 2.2) * 0.3;
    if (t < 1.6) s.cat({ x: 7.2, z: 6.85, d: 4, m: 'gaze', t, o: { up: 0.02, side: wag } });
    else if (t < 2.7) s.cat({ x: 7.2, z: 6.85, d: 3, m: 'gaze', t, o: { up: 0.24, side: lerp(0.5, -0.72, soft(seg(t, 1.6, 2.15))), eyes: { open: 1, pupil: 1.06 } } });
    else if (t < LEAP) s.cat({ x: 7.26, z: 6.9, d: 2, m: 'wiggle', t: t * 0.9 });
    else if (t < LAND) { const j = seg(t, LEAP, LAND); s.cat({ x: lerp(7.26, 8.5, j), z: lerp(6.9, 6.62, j), y: hop(j) * 0.5, hop: true, d: 2, m: 'leap', o: { k: j } }); }
    else if (t < 6.4) s.cat({ x: 8.5, z: 6.62, d: 3, m: 'gaze', t, o: { up: 0.42, side: -0.62, eyes: { open: 1, pupil: 1.04 } } });
    else if (t < 9) s.cat({ x: 8.5, z: 6.62, d: 1, m: 'groom', t: t - 6.4 });
    else s.cat({ x: 8.5, z: 6.72, d: 2, m: 'gaze', t, o: { up: -0.3, side: 0.1 } });
    s.say(7.2, 1.62, 6.9, on(t, 2.95, 4.5) ? '까까깍' : '');
    const j2 = seg(t, LEAP, LEAP + 0.4); s.tot({ x: 6.1, z: 7.2, y: hop(j2) * 0.14, hop: true, m: j2 > 0 && j2 < 1 ? 'jump' : 'idle', t: 0.4, h: keys(t, [0, 3.4], [1.5, 3.4], [2.3, 2.4], [6, 2.2], [6.8, 1.1], [11, 1.1]), o: { k: j2 } });
  },
};
/** 노을: 벤치에 나란히 앉는다. */
const bench = {
  T: 10, still: 5.2, room: 'terr-dusk', light: DUSK, cam: { x: 12.5, z: 6, y: 2.8, w: 236 },
  play(s, t) {
    const Y = 0.44, look = on(t, 3.2, 6.8); seated(s, 11.5, 6.72, { p: 1, d: on(t, 2.6, 6.2) ? 'R' : 'D', dy: 0 });
    s.cat({ x: 12.18, z: 6.74, y: Y, shadow: false, d: look ? 7 : 0, m: 'gaze', t, o: { up: look ? 0.34 : 0.04, side: look ? -0.12 : 0, eyes: on(t, 4.2, 6.6) || t % 4.6 < 0.24 ? { style: 'happy' } : { open: 1, pupil: 0.92 } }, mod: { hr: look ? 0.12 : 0 }, dz: 0.2 });
    const nap = soft(seg(t, 5.8, 6.6)); s.tot({ x: 12.78, z: 6.74, y: Y, shadow: false, m: 'idle', t: 0.3, h: -0.12, tilt: 0.42 * nap, dz: 0.3 });
    s.emote('heart', 11.62, 2.0, 6.72, (t - 4.5) / 1.4); s.emote('heart', 12.18, 1.95, 6.72, (t - 5.1) / 1.4, 0.3);
    for (let i = 0; i < 3; i++) { const u = (t * 0.115 + i * 0.36) % 1, x = 9.4 + u * 7.2; s.over(() => { const [px, py] = s.put(x, 2.7 - u * 2.1 + sin(u * 20 + i) * 0.12, 7.2), D = s.D, w = floor(t * 4 + i) % 2; s.g.fillStyle = i % 2 ? '#d9793a' : '#b9542f'; s.g.fillRect(px, py, (w ? 4 : 2) * D, 2 * D); s.g.fillStyle = '#f0b264'; s.g.fillRect(px, py, D, D); }); }
  },
};
const BAYER = [[1, 9, 3, 11], [13, 5, 15, 7], [4, 12, 2, 10], [16, 8, 14, 6]];
/** 밤: 간판 불빛과 지나가는 차를 눈으로 좇는다. */
const signs = {
  T: 11, still: 9, room: 'terr-night', light: NIGHT, glow: true, close: 0.86, cam: { x: 7.5, z: 6.1, y: 1.36, w: 190 },
  play(s, t) {
    const PASS = [[0.4, 3.4, 1], [4.6, 7.2, -1]]; let car = null;
    for (const [a, b, way] of PASS) if (on(t, a, b)) { const k = seg(t, a, b); car = { u: way > 0 ? lerp(236, 520, k) : lerp(520, 236, k), way }; }
    if (car) s.add(5.9, () => {
      // 차의 불빛이 길 위를 미끄러진다: 앞쪽이 길고 네 단으로 끊긴 점 무늬.
      const { g, S } = s; for (let v = 236; v <= 246; v++) for (let u = floor(car.u - 46); u < car.u + 46; u++) { const d = (u - car.u) * car.way, f = 1 - hypot(d > 0 ? d / 46 : d / 14, (v - 241) / 6.5); if (f <= 0 || f * 1.5 < BAYER[v & 3][u & 3] / 17) continue; const [a, b] = s.low(u, v); g.fillStyle = f > 0.62 ? 'rgba(255,238,196,.62)' : 'rgba(255,216,150,.34)'; g.fillRect(a, b, S, S); }
      for (const dv of [0, 4]) { const [a, b] = s.low(round(car.u), 239 + dv); g.fillStyle = '#fff6da'; g.fillRect(a, b, 2 * S, S); const [c] = s.low(round(car.u - car.way * 15), 239 + dv); g.fillStyle = '#e8505a'; g.fillRect(c, b, S, S); }
    });
    const back = on(t, 8, 10.2), side = back ? -1.5 : car ? clamp((378 - car.u) / 150, -0.8, 0.8) : keys(t, [3.4, -0.7], [4.4, -0.62], [7.2, 0.7], [8, 0]);
    s.cat({ x: 7.05, z: 6.8, d: 4, m: 'gaze', t, o: { up: 0.04, side, eyes: { open: 1, pupil: 1 } } });
    s.person({ x: 8.3, z: 6.86, d: 'U', p: 3 });
    s.tot({ x: 5.95, z: 7.0, m: 'idle', t: 0.3, h: PI + side * 0.42 * (back ? 0 : 1) });
  },
};
/** 비: 창가에 올라앉아 흘러내리는 빗방울을 잡는다. */
const drops = {
  T: 9.6, still: 1.2, room: 1, cam: { x: 15.05, z: 0.6, y: 1.42, w: 92 },
  play(s, t) {
    const pane = [[[593.75, 73.5], [608.25, 73.5], [602.25, 98.5], [589.25, 98.5]], [[609.5, 73.5], [621.5, 73.5], [616, 98.5], [604, 98.5]]];
    s.add(0.05, () => {
      const { g, S, D } = s; for (const p of pane) { g.save(); g.beginPath(); p.forEach(([u, v], i) => { const [a, b] = s.low(u, v); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); g.clip(); const [a, b] = s.low(588, 72); g.fillStyle = '#7f9db4'; g.fillRect(a, b, 36 * S, 28 * S); g.fillStyle = '#93afc3'; g.fillRect(a, b, 36 * S, 9 * S);
        // 바깥의 빗줄기와 유리에 맺힌 물방울.
        for (let i = 0; i < 12; i++) { const u = 588 + (i * 37 % 34), v = 70 + ((t * 46 + i * 13.7) % 34), [c, d] = s.low(u - (v - 70) * 0.1, v); g.fillStyle = 'rgba(226,240,250,.5)'; g.fillRect(c, d, D, 5 * D); }
        for (let i = 0; i < 9; i++) { const [c, d] = s.low(590 + (i * 29 % 31), 75 + (i * 17 % 22)); g.fillStyle = 'rgba(236,247,255,.75)'; g.fillRect(c, d, D, D); } g.restore(); }
    });
    // 굵은 빗방울이 하나씩 흘러내린다. 고개가 따라 내려가고, 셋째쯤에서 꾸벅거리다 잠든다.
    const EACH = 2.3, n = floor(t / EACH), u = t - n * EACH, k = seg(u, 0.15, 1.95), run = k * k * 0.7 + k * 0.3, x0 = [605, 613, 607][n % 3], asleep = t > EACH * 3;
    if (k > 0 && k < 1 && !asleep) s.add(0.06, () => { const { g, D } = s, [a, b] = s.low(x0 - run * 5, 75 + run * 21); g.fillStyle = 'rgba(234,246,255,.45)'; g.fillRect(a + D, b - 12 * D, D, 12 * D); g.fillStyle = '#f2faff'; g.fillRect(a, b, 3 * D, 4 * D); g.fillRect(a + D, b - 2 * D, D, 2 * D); g.fillStyle = '#5d7f99'; g.fillRect(a + 2 * D, b + 3 * D, D, D); });
    const nod = n === 2 ? 0.24 * soft(seg(u, 1.1, 1.5)) - 0.2 * soft(seg(u, 1.62, 1.72)) : 0;
    if (!asleep) s.cat({ x: 15.38, z: 0.62, y: 0.86, shadow: false, d: 4, m: 'gaze', t, o: { up: lerp(0.5, -0.14, run) - nod, side: (603 - x0 + run * 5) / 26, eyes: { open: 1, pupil: 1 } }, dz: 0.3 });
    else s.cat({ x: 15.38, z: 0.66, y: 0.86, shadow: false, d: 1, m: t < EACH * 3 + 0.9 ? 'loaf' : 'curl', t: t + 1, dz: 0.3 });
    if (asleep) zzz(s, 15.7, 1.5, 0.62, t, EACH * 3 + 0.6);
    s.over(() => { s.g.save(); s.g.globalCompositeOperation = 'multiply'; s.g.fillStyle = '#c3cde0'; s.g.fillRect(0, 0, s.W, s.H); s.g.restore(); });
  },
};
export const TERRACE = { day: sparrow, dusk: bench, night: signs, rain: drops };

// ─── 큰 우당탕탕을 참고 있을 때 ─────────────────────────────────────────────────────────────────────────────
export const WAIT = {
  /** 러닝머신만 돌아가고 있다: 구경하다가 하품하고 잔다. */
  mill: {
    T: 10, still: 4.8, room: 2, cam: { x: 10.9, z: 8.7, y: 0.95, w: 138 },
    play(s, t) {
      s.person({ x: 12.1, z: 8.6, y: 0.2, d: 'R', p: 2, walk: true, t, dy: floor(t * 7) % 2 ? -1 : 0, dz: 0.4, shadow: false });
      s.say(12.1, 2.3, 8.6, on(t, 0.4, 4) ? '(다른 창에서 일하는 중)' : '');
      const bob = sin(t * 11) * 0.07;
      if (t < 3.8) s.cat({ x: 10.15, z: 9.0, d: 2, m: 'gaze', t, o: { up: 0.24 + bob } }); else if (t < 6.1) s.cat({ x: 10.15, z: 9.0, d: 1, m: 'yawn', t: t - 3.8 });
      else if (t < 7.4) s.cat({ x: 10.15, z: 9.0, d: 1, m: 'loaf', t: t + 1, o: { awake: 1, eyes: { open: 1 - 0.8 * seg(t, 6.3, 7.3), pupil: 0.9 } } }); else s.cat({ x: 10.15, z: 9.0, d: 1, m: 'curl', t });
      s.tot({ x: 9.1, z: 9.1, m: 'idle', t: 0.3 + sin(t) * 0.1, h: 1.1, nod: t < 6 ? bob * 1.4 : 0, tilt: 0.4 * soft(seg(t, 6.4, 7.2)) });
      zzz(s, 10.5, 0.6, 9.0, t, 7.8);
    },
  },
  /** 아무도 없다: 잔다. 누가 걸어 들어오면 한쪽 눈부터 뜬다. */
  none: {
    T: 9.4, still: 6.8, cam: (t, k = 1) => ({ x: lerp(12.6, 11.4, clamp((k - 1) / 0.7, 0, 1)), z: 7.2, y: 0.8, w: 138 }),
    play(s, t) {
      const Y = 0.4, IN = 4.4, w = seg(t, IN, 9), x = lerp(7.4, 10.9, w), WAKE = 6.2;
      if (t > IN) s.person({ x, z: 8.7, d: 'R', p: 0, walk: w < 1, t });
      if (t < WAKE) s.cat({ x: 13.05, z: 7.05, y: Y, d: 1, m: 'curl', t, shadow: false, dz: 0.4 });
      else if (t < 7.1) s.cat({ x: 13.05, z: 7.05, y: Y, d: 1, m: 'loaf', t: t + 1, shadow: false, dz: 0.4, o: { awake: 1, eyes: { open: 0.35 + 0.65 * soft(seg(t, 6.5, 6.9)), pupil: 1.06 } }, mod: { hy: -0.5 } });
      else s.cat({ x: 13.05, z: 7.05, y: Y, d: 6, m: 'wiggle', t, shadow: false, dz: 0.4 });
      s.tot({ x: 14.2, z: 7.05, y: Y, shadow: false, m: 'idle', t: 0.3, h: t > 7.3 ? -0.8 : 0.1, tilt: t < 7.2 ? -0.44 : 0, dz: 0.35 });
      if (t < WAKE - 0.6) zzz(s, 13.4, 0.95, 7.05, t, 0.2); s.emote('bang', 13.1, 1.3, 7.05, (t - 7.0) / 1.1);
    },
  },
};

// ─── 화면에 놓기 ────────────────────────────────────────────────────────────────────────────────────────
const SPOTS = {
  tank: [['dark', '불 끈 밤', AQUA.dark, '불을 끄면 수조의 물빛이 등과 귀 끝에 듭니다. 돌아볼 때는 두 눈이 빛납니다.'], ['day', '낮', AQUA.day, '물고기를 따라 고개를 돌리다가, 참지 못하고 뛰어올라 유리를 칩니다. 그러고는 누가 봤는지 돌아봅니다.']],
  deck: [['day', '낮', TERRACE.day, '새가 난간에 앉으면 이를 딱딱거리며 노립니다. 놓치면 처음부터 관심 없던 척합니다. 새가 떨군 깃털은 누군가의 선물이 됩니다.'], ['dusk', '노을', TERRACE.dusk, '해가 질 무렵에는 벤치에 올라가 앉습니다. 옆에 앉으면 올려다봐 줍니다.'], ['night', '밤', TERRACE.night, '간판 불빛과 지나가는 차를 눈으로 좇습니다.'], ['rain', '비', TERRACE.rain, '비나 눈이 오면 나가지 않습니다. 창가에서 빗방울을 세다가 잠듭니다.']],
};
/** 휴대폰처럼 좁은 화면에서는 조금 다가가서 본다. */
const nearer = (scene, c) => (scene.close && c.clientWidth < 460 ? { ...scene, cam: { ...scene.cam, w: scene.cam.w * scene.close } } : scene);
/** 단추를 누르면 그 장면으로 바뀌고, 다 보면 다음 장면으로 넘어간다. 단추가 차오르는 만큼이 지난 시간이다. */
export function buildOut(live, widen) {
  for (const [id, list] of Object.entries(SPOTS)) {
    const c = document.getElementById(id), row = document.getElementById(`${id}s`), word = document.getElementById(`${id}word`), v = { id, c, last: -1e9, born: 0, seen: false, scene: null, now: 0 };
    const show = (i) => { v.now = i % list.length; v.scene = widen(nearer(list[v.now][2], c), c); v.born = 0; v.last = -1e9; word.textContent = list[v.now][3]; [...row.children].forEach((b, k) => { b.setAttribute('aria-pressed', String(k === v.now)); b.firstChild.style.transform = 'scaleX(0)'; }); };
    list.forEach(([key, name], i) => { const b = document.createElement('button'), fill = document.createElement('i'), say = document.createElement('span'); b.type = 'button'; b.id = `${id}-${key}`; say.textContent = name; b.append(fill, say); b.addEventListener('click', () => show(i)); row.append(b); });
    v.done = () => show(v.now + 1); v.tick = (k) => { row.children[v.now].firstChild.style.transform = `scaleX(${clamp(k, 0, 1)})`; }; show(0); live.push(v);
  }
}
