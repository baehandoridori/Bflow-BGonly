// 시안 — 정대준주니어가 오는 날. 문 앞에 상자가 놓이고, 누르면 열린다. 손잡이 구멍으로 앞발이 먼저 나온다.
import { clamp, lerp } from './stage.js';
import { mover, goCat, dust, seg, on, soft, hop } from './scenes.js';
const { sin, cos, floor, max, min, round, PI } = Math;

const K = { front: '#c99a5e', lit: '#dcb277', low: '#b3854c', side: '#a97b45', in: '#5f4224', deep: '#3b2817', flap: '#ddb47a', back: '#c79c62', line: '#4d331a', tape: '#efe0bb', tape2: '#d9c597', paper: '#f6f2e8', ink: '#5a5563', red: '#c4584a' };
const X = 3.42, Z = 1.56, W = 1.12, L = 0.78, H = 0.64;
/** 발도장. */
const PAW = ['.x.x.', 'x.x.x', '.xxx.', 'xxxxx', '.xxx.'];
const print = (g, x, y, u, color) => { g.fillStyle = color; PAW.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'x') g.fillRect(x + i * u, y + j * u, u, u); })); };

/** 상자. open 0 닫힘 → 1 활짝, paw 는 구멍으로 나온 앞발의 길이, wag 는 그 흔들림. */
export function parcel(s, { x = X, z = Z, open = 0, up = 0, paw = 0, wag = 0, lead = 0.02 } = {}) {
  const a = x - W / 2, b = x + W / 2, n = z - L / 2, f = z + L / 2, D = s.D, g = s.g, q = (px, py, pz) => s.put(px, py + up, pz), th = lerp(0, 2.45, open), c = cos(th), v = sin(th) * 0.8, half = W / 2;
  if (!up) s.add(z - 1, () => s.shade(x, z + 0.06, 32, 20, PI / 2)); else s.add(z - 1, () => s.shade(x, z + 0.06, 32, 20, PI / 2, 0, up));
  if (open > 0) s.add(n, () => {
    s.poly([q(a, H, n), q(b, H, n), q(b + 0.06, H + 0.2 * min(1, open * 1.6), n - 0.22), q(a - 0.06, H + 0.2 * min(1, open * 1.6), n - 0.22)], K.back);
    s.poly([q(a, H, n), q(b, H, n), q(b, 0, n), q(a, 0, n)], K.in); s.poly([q(a, H * 0.62, n), q(b, H * 0.62, n), q(b, 0, n), q(a, 0, n)], K.deep);
  });
  s.add(f + lead, () => {
    if (open <= 0) { s.poly([q(a, H, n), q(b, H, n), q(b, H, f), q(a, H, f)], K.flap); s.poly([q(x - 0.09, H, n), q(x + 0.09, H, n), q(x + 0.09, H, f), q(x - 0.09, H, f)], K.tape); s.bar(q(x, H, n), q(x, H, f), 1, K.tape2); s.bar(q(a, H, n), q(b, H, n), 1, K.line); }
    s.poly([q(b, H, n), q(b, H, f), q(b, 0, f), q(b, 0, n)], K.side); s.poly([q(a, H, f), q(b, H, f), q(b, 0, f), q(a, 0, f)], K.front);
    const [fx, fy] = q(a, H, f), [gx, gy] = q(b, 0, f), w = gx - fx, h = gy - fy, dot = (i, j, iw, ih, color) => { g.fillStyle = color; g.fillRect(fx + i * D, fy + j * D, iw * D, ih * D); }, cols = round(w / D), rows = round(h / D);
    dot(0, 0, cols, 1, K.lit); dot(0, rows - 3, cols, 3, K.low);
    // 송장
    const lx = round(cols * 0.6), ly = 4, lw = 24, lh = 15; dot(lx, ly, lw, lh, K.paper); dot(lx + 2, ly + 2, 9, 1, K.ink); dot(lx + 2, ly + 4, 14, 1, '#a8a3ac'); dot(lx + 2, ly + 6, 11, 1, '#a8a3ac'); [0, 2, 3, 5, 7, 8, 10, 12, 13, 15].forEach((i) => dot(lx + 2 + i, ly + 9, 1, 4, K.ink)); print(g, fx + (lx + 18) * D, fy + (ly + 1) * D, D, K.red);
    // 테이프: 열리면 뜯긴 자국만 남는다.
    const mid = round(cols / 2); if (open <= 0) { dot(mid - 3, 0, 6, 8, K.tape); dot(mid - 3, 8, 2, 1, K.tape); dot(mid + 1, 8, 2, 1, K.tape); } else { dot(mid - 3, 2, 6, 6, K.tape); dot(mid - 3, 1, 2, 1, K.tape); dot(mid + 2, 0, 1, 2, K.tape); }
    // 손잡이 구멍과 앞발
    const hx = round(cols * 0.22), hy = 8; dot(hx - 7, hy, 14, 4, K.deep); dot(hx - 6, hy - 1, 12, 6, K.deep); dot(hx - 6, hy + 5, 12, 1, K.lit);
    if (paw > 0) { const long = round(paw * 12), px = hx - 3 + round(wag * 3); for (let j = 0; j < long; j++) { const end = long - 1 - j, wide = end === 0 ? 4 : 6, off = end === 0 ? 1 : 0, sleeve = end > 6; dot(px + off - 1 + round(wag * j * 0.12), hy + 1 + j, wide + 2, 1, '#1d1a24'); dot(px + off + round(wag * j * 0.12), hy + 1 + j, wide, 1, sleeve ? '#2c2834' : end < 2 ? '#dcd7cf' : '#f7f4ee'); } if (long > 3) { const e = hy + long, o = round(wag * (long - 1) * 0.12); dot(px + 1 + o, e - 1, 1, 2, '#8d8791'); dot(px + 4 + o, e - 1, 1, 2, '#8d8791'); dot(px + o, e + 1, 6, 1, '#1d1a24'); } }
    // 날개
    if (open > 0) for (const m of [-1, 1]) { const hinge = m < 0 ? a : b, ex = hinge - m * c * half, ey = H + v * half; s.poly([q(hinge, H, n), q(hinge, H, f), q(ex, ey, f), q(ex, ey, n)], th < PI / 2 ? K.flap : m < 0 ? '#cfa367' : K.flap); s.bar(q(ex, ey, n), q(ex, ey, f), 1, K.line); s.bar(q(hinge, H, f), q(ex, ey, f), 1, K.line); }
    g.fillStyle = K.line; g.fillRect(fx, gy, w, D); g.fillRect(fx - D, fy, D, h); g.fillRect(gx, fy, D, h); s.bar(q(b, 0, f), q(b, 0, n), 1, K.line); s.bar(q(b, H, n), q(b, 0, n), 1, K.line); if (open <= 0) { g.fillRect(fx, fy - D, w, D); s.bar(q(b, H, n), q(b, H, f), 1, K.line); s.bar(q(a, H, n), q(a, H, f), 1, K.line); }
  });
}
/** 튀어 오르는 테이프와 종이 부스러기. */
function burst(s, u) { if (u <= 0 || u > 1.5) return; s.over(() => { for (let i = 0; i < 16; i++) { const r = (i * 0.618) % 1, side = (i / 15 - 0.5) * 2, k = u * (0.8 + r * 0.4), x = X + side * (0.5 + r) * k * 2, y = H + (2.7 + r * 2.1) * k - 3.8 * k * k, [px, py] = s.put(x, max(0.03, y), Z + 0.3 + r * 0.5), flat = floor((u * 9 + i) % 3); s.g.globalAlpha = u > 1.1 ? (1.5 - u) / 0.4 : 1; s.g.fillStyle = [K.tape, K.flap, K.paper, K.tape2][i % 4]; s.g.fillRect(px, py, (flat === 1 ? 2 : 4) * s.D, (flat === 1 ? 4 : 2) * s.D); s.g.globalAlpha = 1; } }); }

/** 열리는 순간부터 u 초의 모습. 아직이면 u < 0. */
export function dayOne(s, t, u, love = -9) {
  const beat = t % 4.6, stir = u < 0 ? (on(beat, 0.3, 0.75) || on(beat, 1, 1.3) ? 1 : 0) : u < 0.6 ? 1.6 : 0, x = X + stir * round(sin(t * 38)) * 0.014, up = u >= 0 && u < 0.6 ? hop((u / 0.2) % 1) * 0.05 : 0, open = u < 0.6 ? 0 : min(1, seg(u, 0.6, 0.86) * 1.12 - soft(seg(u, 0.86, 1.05)) * 0.12);
  const reach = u < 0 ? soft(seg(beat, 1.7, 2.1)) * (1 - soft(seg(beat, 4, 4.3))) : 0;
  s.person({ x: X + 1.5, z: Z + 0.3, d: 'L', p: 0 }); parcel(s, { x, up, open, paw: reach, wag: sin(t * 7) });
  burst(s, u - 0.62); dust(s, X, 0.1, Z + 0.4, u, 0.62, '#e3d2b0', 8);

  // 정대준: 지켜보다가 털을 세우고, 끝에는 빈 상자를 차지한다.
  const S0 = [X - 1.36, Z + 0.62], lid = () => [0, 0, s.W, s.put(X, H, Z + L / 2)[1]];
  if (u < 0.62) s.cat({ x: S0[0], z: S0[1], d: 2, m: 'gaze', t, o: { up: reach > 0.4 ? -0.1 : 0.05, eyes: { open: 1, pupil: reach > 0.4 ? 1.06 : 0.9 } } });
  else if (u < 1.9) { const k = seg(u, 0.62, 0.95); s.cat({ x: S0[0] - k * 0.2, z: S0[1], y: hop(k) * 0.34, ground: 0, d: 2, m: 'puff', t: u }); }
  else if (u < 7.4) s.cat({ x: S0[0] - 0.2, z: S0[1], d: 2, m: 'gaze', t, o: { up: u > 4.4 ? -0.12 : 0.05, side: u > 4.4 ? 0.3 : 0, eyes: { open: 1, pupil: 1 } } });
  else if (u < 8.7) goCat(s, t, mover(u, [[7.4, S0[0] - 0.2, S0[1]], [8.1, X - 0.98, Z + 0.52]]), { m: 'wiggle', d: 2 });
  else if (u < 9.15) { const k = seg(u, 8.7, 9.15); s.cat({ x: lerp(X - 0.98, X, k), z: lerp(Z + 0.52, Z - 0.04, k), y: hop(k) * 0.8 - k * 0.16, ground: 0, shadow: false, d: 2, m: 'leap', o: { k }, dz: k > 0.6 ? 0 : 0.7, clip: k > 0.6 ? lid : undefined }); }
  else s.cat({ x: X, z: Z - 0.04, y: u < 11.4 ? -0.16 : 0.1, ground: 0, shadow: false, d: 0, m: u < 11.4 ? 'sit' : 'loaf', t: u < 11.4 ? u : u - 11.4, o: u < 11.4 ? { eyes: { style: u > 9.8 ? 'happy' : 'open', open: 1 } } : {}, clip: lid });
  s.emote('bang', S0[0] - 0.2, 1.2, S0[1], (u - 0.7) / 1);

  // 정대준주니어: 귀부터 올라와 두리번거리고, 뛰어나오다 넘어진다.
  const TO = { x: X + 0.3, z: Z + 1.08 };
  if (u > 1 && u < 4.1) { const rise = soft(seg(u, 1.1, 1.7)) * 0.7 + soft(seg(u, 3, 3.3)) * 0.2, h = u < 1.9 ? 0 : u < 2.45 ? -0.85 * soft(seg(u, 1.9, 2.05)) : u < 3.05 ? lerp(-0.85, 0.85, soft(seg(u, 2.45, 2.65))) : 0.85 * (1 - soft(seg(u, 3.05, 3.2))); s.tot({ x: X, z: Z, y: -0.86 + rise, shadow: false, m: 'idle', t: 0.2, h, tilt: u > 3.4 ? 0.4 * soft(seg(u, 3.4, 3.55)) : 0, clip: lid }); }
  else if (u >= 4.1 && u < 4.65) { const k = seg(u, 4.1, 4.65); s.tot({ x: lerp(X, TO.x, k), z: lerp(Z, TO.z, k), y: lerp(0.04, 0, k) + hop(k) * 0.72, ground: 0, shadow: k > 0.5, m: 'jump', o: { k }, dz: 0.7 }); }
  else if (u >= 4.65 && u < 6.5) s.tot({ ...TO, m: 'flop', t: u - 4.65, o: { hold: 1.3 } });
  else if (u >= 6.5) { const back = on(u, 9.4, 11.4), sing = u > 13 ? (u - 13) % 7 : 0; if (t - love < 1.6) s.tot({ ...TO, m: 'pet', t: t - love }); else if (u > 13 && sing < 1.2) s.tot({ ...TO, m: 'spin', t, h: sing * 10.5 }); else if (u > 13 && sing < 3) s.tot({ ...TO, m: 'flop', t: sing - 1.2, o: { hold: 1.2 } }); else s.tot({ ...TO, m: 'idle', t: u, h: back ? -2.3 * soft(seg(u, 9.4, 9.7)) * (1 - soft(seg(u, 11, 11.3))) : 0 }); }
  dust(s, TO.x, 0, TO.z, u, 4.86, '#d8c3a0', 7); s.say(TO.x + 0.5, 0.86, TO.z, on(u, 6.8, 8.2) ? '삐약.' : ''); s.emote('dots', TO.x, 1, TO.z, (u - 9.9) / 1.3); for (let i = 0; i < 2; i++) s.emote('heart', TO.x, 0.95, TO.z, (t - love - i * 0.4) / 1.3, i ? 0.5 : -0.1); s.emote('heart', X + 1.5, 1.75, Z + 0.3, (u - 7.1) / 1.4);
}

/** 눌러서 여는 상자 한 칸. met 은 아기 고양이가 나온 뒤 한 번 부른다. */
export function makeGift(canvas, { met } = {}) {
  let at = null, now = 0, told = false, love = -9;
  return {
    scene: { T: 60, cam: () => { const w = canvas.clientWidth || 700; return { x: X + 0.06, z: Z + 0.3, y: 0.74, w: clamp(w / 4.5, 126, 178) }; }, play(s, t) { now = t; const u = at === null ? -1 : t - at; if (u > 5.2 && !told) { told = true; met?.(); } dayOne(s, t, u, love); } },
    get opened() { return at !== null; },
    tap() { if (at === null) { at = now; told = false; } else if (now - at > 6.6) love = now; },
    again() { at = null; told = false; love = -9; },
  };
}

