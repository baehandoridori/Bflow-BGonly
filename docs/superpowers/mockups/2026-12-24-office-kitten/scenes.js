// 시안 — 고르는 화면의 장면들. 하나가 몇 초짜리 되풀이다. 진짜 기능이 아니라 '이런 모습'을 보여 주는 그림.
import { clamp, lerp, FONT, look } from './stage.js';
const { sin, cos, abs, PI, floor, hypot, atan2, max, min, round } = Math;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), on = (t, a, b) => t >= a && t < b, soft = (k) => k * k * (3 - 2 * k), hop = (k) => 4 * k * (1 - k);
const dir8 = (yaw) => ((round(yaw / (PI / 4)) % 8) + 8) % 8, dir4 = (yaw) => (abs(sin(yaw)) > 0.72 ? (sin(yaw) > 0 ? 'R' : 'L') : cos(yaw) > 0 ? 'D' : 'U');

/** 길: [시각, x, z] 를 이어 걷는다. 멈춘 동안에는 보던 쪽을 본다. */
function mover(t, pts) {
  let yaw = 0, dist = 0;
  const out = (x, z, go) => ({ x, z, go, yaw, d: dir8(yaw), D: dir4(yaw), dist });
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[1] - a[1], dz = b[2] - a[2], l = hypot(dx, dz);
    if (l > 0.02) yaw = atan2(dx, dz);
    if (t < a[0]) return out(a[1], a[2], false);
    if (t < b[0]) { const k = (t - a[0]) / (b[0] - a[0]); dist += l * k; return out(lerp(a[1], b[1], k), lerp(a[2], b[2], k), l > 0.02); }
    dist += l;
  }
  const e = pts[pts.length - 1];
  return out(e[1], e[2], false);
}
const step = (m, run) => (run ? { m: 'run', t: m.dist * 0.6 } : { m: 'walk', t: m.dist * 2.7 });
/** 걸을 때는 걷고, 멈추면 rest 자세. */
const goCat = (s, t, m, rest = { m: 'sit' }, { run = false, ...more } = {}) => s.cat({ x: m.x, z: m.z, d: m.d, ...(m.go ? step(m, run) : { t, ...rest }), ...more });
const goTot = (s, t, m, rest = { m: 'idle' }, more = {}) => s.tot({ x: m.x, z: m.z, ...(m.go ? { m: 'walk', t: m.dist * 1.5, h: clamp(sin(m.yaw), -0.9, 0.9) } : { t, ...rest }), ...more });
const goMan = (s, t, m, more = {}) => s.person({ x: m.x, z: m.z, d: m.D, walk: m.go, t: m.dist * 0.62, ...more });
const beats = (s, x, y, z, t, from, n = 3, kind = 'heart', gap = 0.42) => { for (let i = 0; i < n; i++) s.emote(kind, x, y, z, (t - from - i * gap) / 1.3, [0, 0.5, -0.45][i % 3]); };
const snooze = (s, x, y, z, t, from = 0, to = 99) => { for (let i = 0; i < 2; i++) { const u = t - from - i * 0.9; if (u > 0 && t < to) s.emote('z', x, y, z, (u % 1.8) / 1.8, 0.2); } };
/** 고양이 입에 문 것의 자리. */
const mouthOf = (m, y = 0.44, reach = 0.46) => [m.x + sin(m.yaw) * reach, y, m.z + cos(m.yaw) * reach * 0.5 + 0.03];

const KRAFT = { front: '#c99a5e', side: '#a97b45', in: '#6d4c2a', flap: '#ddb47a', line: '#4d331a' };
/** 골판지 상자. 뒤 안쪽 벽 → 안에 든 것 → 앞면 차례로 그려진다. */
function crate(s, x, z, { w = 0.86, d = 0.62, h = 0.5, y = 0, open = 1, tape = false } = {}) {
  const a = x - w / 2, b = x + w / 2, n = z - d / 2, f = z + d / 2, q = (X, Y, Z) => s.put(X, y + Y, Z), far = x < 8 ? b : a, near = x < 8 ? a : b;
  if (open) s.add(n, () => {
    s.poly([q(a, h, n), q(b, h, n), q(b, 0, n), q(a, 0, n)], KRAFT.in);
    s.poly([q(a, h, n), q(b, h, n), q(b + 0.1, h + 0.16, n - 0.18), q(a - 0.1, h + 0.16, n - 0.18)], KRAFT.flap);
  });
  s.add(f + 0.02, () => {
    if (!open) s.poly([q(a, h, n), q(b, h, n), q(b, h, f), q(a, h, f)], KRAFT.flap);
    s.poly([q(far, h, n), q(far, h, f), q(far, 0, f), q(far, 0, n)], KRAFT.side);
    s.poly([q(a, h, f), q(b, h, f), q(b, 0, f), q(a, 0, f)], KRAFT.front);
    if (open) {
      const o = far === b ? 1 : -1;
      s.poly([q(far, h, n), q(far, h, f), q(far + o * 0.2, h - 0.04, f - 0.06), q(far + o * 0.2, h - 0.04, n + 0.06)], KRAFT.flap);
      s.poly([q(near, h, n), q(near, h, f), q(near - o * 0.22, h + 0.02, f - 0.06), q(near - o * 0.22, h + 0.02, n + 0.06)], KRAFT.flap);
    }
    if (tape) s.poly([q(x - 0.06, h, f), q(x + 0.06, h, f), q(x + 0.06, h * 0.55, f), q(x - 0.06, h * 0.55, f)], '#e9d9b8');
    const [ax, ay] = q(a, h, f), [bx] = q(b, h, f), [, cy] = q(a, 0, f);
    s.g.fillStyle = KRAFT.line;
    s.g.fillRect(ax, ay - s.D, bx - ax, s.D); s.g.fillRect(ax, cy, bx - ax, s.D); s.g.fillRect(ax - s.D, ay, s.D, cy - ay); s.g.fillRect(bx, ay, s.D, cy - ay);
  });
}
const slab = (s, x, z, { w, d, h, y = 0, top, front, side, dz = 0 }) => s.add(z + d / 2 + dz, () => {
  const a = x - w / 2, b = x + w / 2, n = z - d / 2, f = z + d / 2, far = x < 8 ? b : a, q = s.put;
  s.poly([q(a, y + h, n), q(b, y + h, n), q(b, y + h, f), q(a, y + h, f)], top);
  s.poly([q(far, y + h, n), q(far, y + h, f), q(far, y, f), q(far, y, n)], side);
  s.poly([q(a, y + h, f), q(b, y + h, f), q(b, y, f), q(a, y, f)], front);
});
const disc = (s, px, py, r, color, a = 1, k = 2) => {
  const g = s.g, u = s.D * k; g.globalAlpha = a; g.fillStyle = color;
  for (let j = -r; j <= r; j++) { const half = round(Math.sqrt(max(0, r * r + r * 0.6 - j * j))); g.fillRect(px - half * u, py + j * u, half * 2 * u, u); }
  g.globalAlpha = 1;
};
const gas = (s, x, z, t, k) => { for (let i = 0; i < 7; i++) { const u = ((t * 0.42 + i / 7) % 1), px = x + sin(i * 2.4 + t * 0.8) * (0.16 + u * 0.4), py = 0.12 + u * 0.95; s.add(z + 0.1 + (i % 2) * 0.02, () => { const [a, b] = s.put(px, py, z); disc(s, a, b, round(3 + u * 5), i % 2 ? '#c3d65c' : '#9db83f', k * 0.95 * (1 - u) * min(1, u * 6)); }); } };
const dust = (s, x, y, z, t, from, color = '#d8c3a0', n = 6) => { const u = (t - from) / 0.6; if (u <= 0 || u >= 1) return; s.add(z + 0.3, () => { for (let i = 0; i < n; i++) { const a = i / n * PI * 2 + 0.4, [px, py] = s.put(x + cos(a) * u * 0.42, y + 0.05 + sin(u * PI) * 0.14 * (1 + (i % 2)), z + sin(a) * u * 0.2); disc(s, px, py, 1 + (i % 2), color, 1 - u, 2); } }); };
const wash = (s, color, mode = 'source-over') => s.over(() => { s.g.save(); s.g.globalCompositeOperation = mode; s.g.fillStyle = color; s.g.fillRect(0, 0, s.W, s.H); s.g.restore(); });
/** 앉은 사람: 다리는 자리에 가려진다. */
const seated = (s, x, z, o = {}) => s.person({ x, z, d: 'D', shadow: false, dy: 8, cut: 41, ...o });
/** 이름을 부르는 말: 받침이 있으면 '아', 없으면 '야'. */
const hey = (name) => { const c = name.charCodeAt(name.length - 1) - 0xac00; return name + (c >= 0 && c < 11172 && c % 28 ? '아' : '야'); };
const FLOOR = { x: 7.6, z: 8.55, y: 0.62 };
export { mover, goCat, goTot, goMan, beats, snooze, mouthOf, crate, slab, disc, dust, seg, on, soft, hop, dir8, dir4, step };

export const SCENES = {
  // ─── 기억하는 고양이 ───
  greet: {
    T: 7.4, cam: (t) => ({ x: 3.55, z: 1.35 + soft(seg(t, 4.9, 7.2)) * 1.1, y: 0.8 }),
    play(s, t) {
      const man = mover(t, [[2, 3.2, 0.12], [3.1, 3.2, 0.72], [4.9, 3.2, 0.72], [7.4, 3.3, 2.9]]), m = mover(t, [[1.25, 4.5, 1.75], [2.05, 3.75, 1.55], [3.2, 3.75, 1.55], [3.9, 2.7, 1.25], [4.8, 3.75, 1.5], [7.4, 3.95, 3.3]]);
      if (t > 2) goMan(s, t, man, { p: 0, alpha: seg(t, 2, 2.35) });
      if (t < 1.25) s.cat({ x: 4.5, z: 1.75, d: 7, m: 'loaf', t: t + 2.2, o: t > 0.85 ? { awake: 1, eyes: { open: 1, pupil: 1 } } : {} });
      else goCat(s, t, m, { m: 'gaze', o: { up: 0.3 } }, { run: t < 2.05, ...(on(t, 2.05, 3.2) ? { d: 5 } : {}) });
      s.emote('bang', 4.5, 0.8, 1.75, (t - 0.8) / 0.8); beats(s, m.x, 0.95, m.z, t, 3, 4);
    },
  },
  gift: {
    T: 7.6, cam: { x: 7.8, z: 8.6, y: 0.55, w: 100 },
    play(s, t, n) {
      const item = ['cap', 'button', 'feather', 'leaf'][n % 4], m = mover(t, [[0, 5.2, 8.7], [2.7, 7.15, 8.7]]), down = t > 3.05, push = on(t, 5, 5.5) ? soft(seg(t, 5, 5.25)) - soft(seg(t, 5.3, 5.5)) : 0;
      s.person({ x: 8.7, z: 8.6, d: 'L', p: 2 });
      goCat(s, t, m, down ? (push || on(t, 4.9, 5.6) ? { m: 'tap', o: { reach: push } } : { m: 'gaze', o: { up: 0.3 } }) : { m: 'stand', mod: { hp: -0.3 } }, m.go || !down ? {} : { d: 2 });
      if (!down) { const [x, y, z] = mouthOf(m, 0.36, 0.42); s.thing(item, x, y, z, { dz: 0.2 }); }
      else s.thing(item, 7.78 + soft(seg(t, 5.12, 5.3)) * 0.2, 0, 8.76, { shadow: true });
      s.emote('ask', 8.7, 1.75, 8.6, (t - 3.5) / 1.3); beats(s, 8.7, 1.75, 8.6, t, 5.6, 2);
    },
  },
  lap: {
    T: 9, cam: { x: 13.4, z: 7, y: 0.62 },
    play(s, t) {
      const m = mover(t, [[0, 11.4, 7.9], [1.5, 12.85, 7.7]]), j = seg(t, 2.3, 2.85), up = t > 2.85;
      seated(s, 13.5, 6.86, { p: 4 });
      if (t < 2.3) goCat(s, t, m, { m: 'wiggle' }, m.go ? {} : { d: 3 });
      else if (!up) s.cat({ x: lerp(12.85, 13.5, j), z: lerp(7.7, 7.05, j), y: lerp(0, 0.4, j) + hop(j) * 0.35, ground: 0, d: 3, m: 'leap', o: { k: j }, dz: 0.4 });
      else s.cat({ x: 13.5, z: 7.05, y: 0.4, d: t < 3.2 ? 3 : t < 3.5 ? 6 : 1, m: t < 3.6 ? 'stand' : 'curl', t, shadow: false, dz: 0.4 });
      snooze(s, 13.7, 0.8, 7.05, t, 4.3); s.say(13.5, 2.02, 6.86, on(t, 4.8, 8.6) ? '회의 가야 하는데…' : '');
    },
  },
  wait: {
    T: 11, cam: { x: 3, z: 3.75, y: 0.75 },
    play(s, t) {
      const day = t < 2.3 ? 0 : t < 4.6 ? 1 : 2, u = day === 0 ? t : day === 1 ? t - 2.3 : t - 4.6, m = mover(t, [[6.4, 0.6, 3.1], [7.9, 1.95, 3.35]]), back = t > 6.9, on1 = { x: 3.02, z: 3.55, y: 0.46, shadow: false };
      if (back) s.cat({ ...on1, d: t < 8.7 ? 7 : 0, m: t < 8.7 ? 'gaze' : 'groom', t: t < 8.7 ? t : t - 8.7, o: t < 8.7 ? { up: 0.3 } : {} });
      else if (day === 0) s.cat({ ...on1, d: 0, m: 'gaze', t, o: { up: 0.1, side: sin(t * 1.4) * 0.5 } });
      else if (day === 1) s.cat({ ...on1, d: 1, m: 'loaf', t: t + 1.2, o: { awake: 1 } });
      else s.cat({ ...on1, d: 7, m: u < 1 ? 'gaze' : 'curl', t, o: u < 1 ? { up: 0.1 } : {} });
      s.desk();
      if (t > 6.4) goMan(s, t, m, { p: 0 });
      if (t < 6.4) { const e = seg(u, 1.1, 2.2); wash(s, `rgba(255,${round(178 - e * 60)},${round(120 - e * 20)},${0.06 + e * 0.24})`, 'multiply'); }
      s.tag(t < 6.4 ? ['월요일', '화요일', '수요일'][day] : '목요일'); beats(s, 3.02, 1.45, 3.55, t, 7.2, 2); s.emote('dots', 1.95, 1.72, 3.35, (t - 9) / 1.6);
    },
  },
  call: {
    T: 8, cam: { x: 7.55, z: 8.55, y: 0.72, w: 118 },
    play(s, t) {
      const m = mover(t, [[4.3, 7.4, 8.8], [5.4, 8, 8.8]]);
      s.person({ x: 6.35, z: 8.5, d: 'R', p: 2 }); s.person({ x: 8.75, z: 8.5, d: 'L', p: 0 });
      if (t < 4.3) s.cat({ x: 7.4, z: 8.8, d: t > 3.7 ? 1 : 0, m: 'sit', t, mod: on(t, 1.1, 2.6) ? { earR: { flat: 0.1, turn: round(abs(sin(t * 7)) * 9) / 10 } } : t > 3.7 ? { hp: 0.16 } : {} });
      else goCat(s, t, m, { m: 'gaze', o: { up: 0.34 } }, m.go ? {} : { d: 1 });
      s.say(6.35, 1.86, 8.5, on(t, 0.6, 2.4) ? hey(look.name) : ''); s.say(8.75, 1.86, 8.5, on(t, 3.1, 4.7) ? hey(look.name) : '');
      s.emote('dots', 6.35, 1.78, 8.5, (t - 2.5) / 1.3); beats(s, 8.05, 0.98, 8.8, t, 5.6, 3);
    },
  },
  book: {
    T: 6, cam: { x: 7.4, z: 6.2, y: 0.7 },
    play(s, t) {
      s.over(() => {
        const { g, W, H } = s, u = W / 108, box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(round(x * u), round(y * u), round(w * u), round(h * u)); };
        const words = (str, x, y, size, color, w = 500, align = 'left') => { g.font = `${w} ${round(size * u)}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(str, round(x * u), round(y * u)); g.textAlign = 'left'; };
        g.fillStyle = 'rgba(10,11,16,.62)'; g.fillRect(0, 0, W, H);
        const top = (H / u - 66) / 2;
        box(6, top - 1, 96, 68, '#2d3041'); box(5, top, 98, 66, '#2d3041'); box(6, top, 96, 66, '#1a1d27'); box(10, top + 5, 34, 40, '#cbb58e'); box(10, top + 38, 34, 7, '#b99f74');
        const px = s.sprite({ m: t < 3 ? 'sit' : 'yawn', d: 1, t: t < 3 ? t : t - 3 + 0.4, k: 1 }), z = max(1, round(u * 0.62));
        g.drawImage(px.c, round(27 * u) - px.ox * z, round((top + 42) * u) - px.oy * z, px.w * z, px.h * z);
        words(look.name, 27, top + 52.5, 6.4, '#e8e8ee', 700, 'center'); words(t < 3 ? '기분 좋음' : '졸림', 27, top + 60, 4.7, '#a2a4b8', 500, 'center');
        words('요즘 제일 좋아하는 사람', 50, top + 9, 4.6, '#a2a4b8');
        [0, 4, 2].forEach((p, i) => { const X = 50 + i * 16.4; box(X, top + 14, 14, 14, i ? '#232737' : '#6c5ce7'); s.face(p, round((X + 1) * u), round((top + 15) * u), round(12 * u)); words(`${i + 1}`, X + 7, top + 32, 4.4, i ? '#a2a4b8' : '#e8e8ee', 700, 'center'); });
        words('나와는', 50, top + 41, 4.6, '#a2a4b8');
        const full = min(4, 1 + floor(t * 2.2));
        for (let i = 0; i < 5; i++) s.icon('heart', round((53.5 + i * 9.2) * u), round((top + 50.5) * u), max(1, round(u * 0.95)), i < full ? 1 : 0.22);
        words('책상에서 자는 사이', 50, top + 57.5, 5, '#e8e8ee', 700);
      });
    },
  },
  night: {
    T: 8.4, night: (t) => (t < 4.8 ? 1 : 0), cam: { x: 5.2, z: 5.75, y: 0.72, w: 104 },
    play(s, t) {
      const up = t > 3.4, shut = on(t, 5.7, 5.85) || on(t, 6.7, 6.8) || on(t, 6.95, 7.05);
      if (t < 4.8) seated(s, 4.98, 6.5, { p: 0, d: 'U', dy: 6 });
      s.chair(6.9);
      s.cat({ x: 5.75, z: 5.55, y: 0.77, shadow: false, d: up ? 0 : 7, m: up ? 'sit' : 'loaf', t, o: { awake: 1, eyes: { open: shut ? 0 : 1, pupil: 0.9 } } });
      s.tag(t < 4.8 ? '새벽 1시 24분' : '불을 끄면');
    },
  },

  // ─── 엉뚱한 버릇 ───
  typing: {
    T: 8, cam: { x: 9.2, z: 6, y: 0.9, w: 112 },
    play(s, t) {
      const j = seg(t, 0.9, 1.4), text = 'ㅁㄴㅇㄹㅎㅎㅎㅎㅎㅎ'.slice(0, floor(max(0, t - 2.2) * 4.2));
      s.person({ x: 10.5, z: 6.4, d: 'L', p: 3 });
      if (t < 0.9) s.cat({ x: 7.7, z: 6.4, d: 3, m: 'wiggle', t });
      else if (j < 1) s.cat({ x: lerp(7.7, 8.95, j), z: lerp(6.4, 5.62, j), y: lerp(0, 0.77, j) + hop(j) * 0.4, ground: 0, d: 2, m: 'leap', o: { k: j }, dz: 0.5 });
      else s.cat({ x: 8.95, z: 5.62, y: 0.77, shadow: false, d: 2, m: t < 1.9 ? 'stand' : 'belly', t, o: t < 1.9 ? {} : { awake: 1 }, dz: 0.4 });
      if (text) s.say(8.9, 1.95, 5.1, `${look.name}  ${text}`, { fill: '#e8f6ff' });
      s.emote('dots', 10.5, 1.7, 6.4, (t - 4.8) / 2);
    },
  },
  seat: {
    T: 9.8, cam: { x: 5.15, z: 3.75, y: 0.75 },
    play(s, t) {
      const out = mover(t, [[1, 5, 3.05], [1.3, 5.6, 2.95], [2.4, 7.9, 2.9], [4.4, 7.9, 2.9], [5.7, 6.15, 3.25]]), j = seg(t, 2.6, 3.05), at = { x: 5, z: 3.55, y: 0.46, shadow: false };
      if (t < 1) s.person({ x: 5, z: 3.5, d: 'D', p: 1, shadow: false, dy: 2 }); else s.person({ x: out.x, z: out.z, d: out.go ? out.D : t > 8.2 ? 'D' : 'L', walk: out.go, t: out.dist * 0.62, p: 1 });
      if (t > 1.5 && t < 2.6) goCat(s, t, mover(t, [[1.5, 3, 2.9], [2.3, 4.15, 3.05]]), { m: 'wiggle' });
      else if (on(t, 2.6, 3.05)) s.cat({ x: lerp(4.15, 5, j), z: lerp(3.05, 3.55, j), y: lerp(0, 0.46, j) + hop(j) * 0.4, ground: 0, d: 2, m: 'leap', o: { k: j }, dz: 0.2 });
      else if (t >= 3.05) s.cat({ ...at, d: t < 5.9 ? 0 : t < 7.5 ? 1 : 0, m: t < 7.5 ? 'gaze' : 'yawn', t: t < 7.5 ? t : t - 7.5, o: t < 7.5 ? { up: t > 5.9 ? 0.3 : 0.02 } : {} });
      s.desk(); s.emote('dots', 6.15, 1.72, 3.25, (t - 6.1) / 1.8);
    },
  },
  box: {
    T: 9, cam: { x: 7.8, z: 8.6, y: 0.4, w: 104 },
    play(s, t) {
      const j = seg(t, 1.15, 1.65), stepN = seg(t, 4.6, 7.4) * 6, jump = on(t, 4.6, 7.4) ? abs(sin(stepN * PI)) * 0.1 : 0, x = 7.5 + (floor(stepN) + soft(stepN % 1)) / 6 * 1.15;
      const pop = t < 2.6 ? 0 : t < 4.4 ? soft(seg(t, 2.6, 2.9)) : t < 7.7 ? 0.22 : soft(seg(t, 7.7, 8)) * 0.8 + 0.2, sq = on(t, 1.65, 1.95) ? sin(seg(t, 1.65, 1.95) * PI) * 0.07 : 0;
      crate(s, x, 8.7, { y: jump, h: 0.46 - sq });
      if (t < 1.15) goCat(s, t, mover(t, [[0, 5.4, 8.75], [0.85, 6.55, 8.75]]), { m: 'wiggle' }, { run: true });
      else if (j < 1) s.cat({ x: lerp(6.55, 7.5, j), z: 8.72, y: hop(j) * 0.75, ground: 0, d: 2, m: 'leap', o: { k: j }, dz: j > 0.6 ? 0 : 0.4 });
      else s.cat({ x, z: 8.7, y: jump - 0.36 + pop * 0.34, shadow: false, d: on(t, 3.3, 3.9) ? 7 : on(t, 3.9, 4.4) ? 1 : 0, m: 'sit', t, o: { eyes: { open: 1, pupil: 1 } }, clip: () => [0, 0, s.W, s.put(x, jump + 0.4 - sq, 9)[1]] });
      dust(s, 7.5, 0, 8.9, t, 1.68); s.emote('ask', x, 1, 8.7, (t - 8) / 0.95);
    },
  },
  dig: {
    T: 8.6, cam: FLOOR,
    play(s, t) {
      const m = mover(t, [[1.4, 5.3, 8.85], [2.8, 7.05, 8.85], [6.6, 7.05, 8.85], [8.6, 5, 8.9]]), k = seg(t, 0.5, 1.1) * (1 - seg(t, 5.4, 6.6));
      s.person({ x: 8.15, z: 8.5, d: 'D', p: 1 });
      if (k > 0) gas(s, 8.02, 8.62, t, k);
      if (t > 1.4) goCat(s, t, m, t < 4.1 ? { m: 'stink', t: t - 2.8 } : { m: 'dig', t }, m.go ? {} : { d: 2 });
      if (on(t, 4.1, 6.5)) for (let i = 0; i < 3; i++) dust(s, 7.7, 0, 8.85, ((t * 1.6 + i / 3) % 1) * 0.6, 0, i % 2 ? '#b9a27c' : '#d8c3a0', 4);
      s.emote('dots', 8.15, 1.75, 8.5, (t - 4.9) / 1.8);
    },
  },
  stare: {
    T: 10, cam: FLOOR,
    play(s, t) {
      const man = mover(t, [[1.6, 10, 8.5], [2.8, 8.55, 8.5], [7.4, 8.55, 8.5], [8.3, 10.4, 8.5]]), face = t < 5.4 ? 0 : t < 7.6 ? 1 : 2, big = { eyes: { open: 1, pupil: 1.02 } };
      s.cat({ x: 7, z: 8.75, d: face === 0 ? 1 : face === 1 ? 2 : 0, m: 'gaze', t, o: { up: face === 0 ? 0.5 : face === 1 ? 0.24 : -0.02, ...big } });
      if (t > 1.6) s.person({ x: man.x, z: man.z, d: man.go ? man.D : t < 3.3 ? 'L' : t < 5.7 ? 'U' : 'L', walk: man.go, t: man.dist * (t > 7 ? 0.9 : 0.62), p: 3 });
      s.emote('dots', 8.55, 1.75, 8.5, (t - 3.5) / 1.6); s.emote('bang', 8.55, 1.75, 8.5, (t - 6.1) / 1.2);
    },
  },
  aqua: {
    T: 8, room: 2, cam: { x: 7.05, z: 4.3, y: 0.85, w: 96 },
    play(s, t) {
      const fx = 7 + sin(t * PI / 4) * 0.55, right = cos(t * PI / 4) > 0, hit = on(t % 4, 1.7, 2.1), gx = 7 - sin(t * PI / 4 + 1) * 0.55;
      s.thing('fish', fx, 1.5 + sin(t * 2.2) * 0.05, 4.02, { turn: right }); s.thing('fish2', gx, 1.34 + sin(t * 1.7 + 1) * 0.04, 4.02, { turn: cos(t * PI / 4 + 1) < 0 });
      s.cat({ x: 6.62, z: 4.72, d: hit ? 4 : sin(t * PI / 4) > 0.35 ? 3 : sin(t * PI / 4) < -0.5 ? 5 : 4, m: hit ? 'swat' : 'sit', t: hit ? 0.95 : t });
      s.tot({ x: 7.62, z: 4.76, m: 'idle', t: t + 1.6, h: 2.15 + sin(t * PI / 4) * 0.35 });
    },
  },
  mill: {
    T: 9.6, room: 2, cam: { x: 11.2, z: 8.75, y: 0.5, w: 120 },
    play(s, t) {
      const Y = 0.2, back = seg(t, 5, 6.1), x = lerp(12.05, 10.95, soft(back)), fall = seg(t, 6.1, 6.6);
      if (t < 1.3) {
        const m = mover(t, [[0, 9.6, 8.95], [1, 10.75, 8.7]]);
        if (m.go) goCat(s, t, m);
        else { const j = seg(t, 1, 1.3); s.cat({ x: lerp(10.75, 12.05, j), z: lerp(8.7, 8.55, j), y: Y * j + hop(j) * 0.25, ground: 0, d: 2, m: 'leap', o: { k: j }, dz: 0.4 }); }
      } else if (t < 6.1) {
        const v = t < 2.6 ? 0 : seg(t, 2.6, 5);
        s.cat({ x, z: 8.55, y: Y, ground: Y, d: 2, m: v > 0.25 ? 'run' : 'walk', t: v > 0.25 ? t * (0.8 + v * 1.3) : t * 1.5, dz: 0.4, o: v > 0.7 ? { eyes: { open: 1, pupil: 1.06 } } : {} });
        if (v > 0.6) s.add(9.2, () => { for (let i = 0; i < 3; i++) { const [a, b] = s.put(x - 0.7 - ((t * 5 + i * 0.4) % 1) * 0.5, 0.35 + i * 0.12, 8.6); s.g.fillStyle = 'rgba(255,255,255,.6)'; s.g.fillRect(a, b, 9 * s.D, s.D); } });
      } else if (fall < 1) s.cat({ x: lerp(10.95, 10.1, fall), z: 8.75, y: hop(fall) * 0.4 + Y * (1 - fall), ground: 0, d: 2, m: 'belly', t, o: { awake: 1 } });
      else s.cat({ x: 10.1, z: 8.75, d: 1, m: t < 7.9 ? 'dizzy' : 'groom', t: t < 7.9 ? t - 6.6 : t - 7.9 });
      dust(s, 10.1, 0, 8.8, t, 6.62);
    },
  },
  sun: {
    T: 12, cam: { x: 7.7, z: 8.65, y: 0.3, w: 122 },
    play(s, t) {
      const sx = 6.55 + t * 0.2, lay = [[0, 6.6], [4.4, 7.5], [8.6, 8.35]];
      let i = 0; for (let k = 0; k < 3; k++) if (t >= lay[k][0]) i = k;
      const from = i ? lay[i - 1][1] : lay[0][1], to = lay[i][1], u = t - lay[i][0], m = mover(u, [[0.9, from, 8.75], [2, to, 8.75]]);
      s.add(0, () => {
        s.g.globalCompositeOperation = 'soft-light'; s.g.globalAlpha = 0.9;
        for (const o of [0, 0.62]) s.poly([s.put(sx - 0.56 + o, 0, 7.7), s.put(sx - 0.02 + o, 0, 7.7), s.put(sx + 0.2 + o, 0, 9.5), s.put(sx - 0.34 + o, 0, 9.5)], '#ffe9a8', 2 * s.D);
        s.g.globalAlpha = 1; s.g.globalCompositeOperation = 'source-over';
      });
      if (!i || u > 2) s.cat({ x: to, z: 8.75, d: 2, m: 'belly', t, o: { awake: u > 3.4 ? 1 : 0 } });
      else if (u < 0.9) s.cat({ x: from, z: 8.75, d: 2, m: 'stretch', t: 0.5 + u * 1.6 });
      else goCat(s, t, m);
      if (!i || u > 2.2) snooze(s, to + 0.35, 0.5, 8.75, t, lay[i][0] + 2.2, lay[i][0] + 3.6);
    },
  },
  puff: {
    T: 8, room: 2, cam: { x: 4.75, z: 7.2, y: 0.55 },
    play(s, t) {
      const wail = on(t, 1.2, 4.2), n = seg(t, 1.7, 4.2) * 3, x = n >= 3 ? 5.75 : 4.85 + (floor(n) + soft(min(1, (n % 1) * 1.6))) * 0.3, y = on(t, 1.2, 1.7) ? hop(seg(t, 1.2, 1.7)) * 0.7 : n < 3 && n > 0 ? hop(min(1, (n % 1) * 1.6)) * 0.2 : 0;
      if (t < 1.2) s.cat({ x: 4.85, z: 7.6, d: 1, m: 'loaf', t: t + 2 });
      else if (t < 4.7) s.cat({ x, z: 7.6, y, ground: 0, d: 6, m: 'puff', t });
      else s.cat({ x: 5.75, z: 7.6, d: 1, m: 'groom', t: t - 4.7 });
      if (wail) { s.add(6.9, () => { const [a, b] = s.put(3.5, 0.98, 6.6); disc(s, a, b, 9 + round(sin(t * 12) * 3), '#ff5a4a', 0.3 + 0.2 * sin(t * 12)); }); wash(s, `rgba(255,40,30,${0.12 + 0.12 * sin(t * 12)})`); }
      s.emote('bang', x, 1.15, 7.6, (t - 1.25) / 0.9);
    },
  },

  // ─── 아기 고양이 ───
  ride: {
    T: 8, cam: { x: 7.6, z: 8.4, y: 1.1, w: 132 },
    play(s, t) {
      const m = mover(t, [[0, 6.5, 8.6], [2.6, 8.7, 8.6], [4, 8.7, 8.6], [6.6, 6.5, 8.6]]), bob = m.go ? abs(sin(m.dist * 0.62 * 7 * PI / 2)) * 2 : 0;
      s.person({ x: m.x, z: m.z, d: m.go ? m.D : 'D', walk: m.go, t: m.dist * 0.62, p: 0 });
      s.tot({ x: m.x, z: m.z, dz: 0.1, shadow: false, m: m.go ? 'idle' : 'pet', t: m.go ? t : t * 0.5, h: m.go ? sin(m.yaw) * 0.5 : 0, tilt: m.go ? sin(t * 6) * 0.14 : undefined, dy: round(-s.crown(m.z) - bob * 2) });
      if (!m.go && t > 2.6) beats(s, m.x, 3.6, m.z, t, t < 5 ? 2.8 : 6.7, 2);
    },
  },
  heli: {
    T: 9, cam: { x: 7.62, z: 8.4, y: 1.05, w: 126 },
    play(s, t) {
      const v = seg(t, 0.8, 4), turn = t < 0.8 ? 0 : t < 6 ? (t - 0.8) * 2 + (t - 0.8) ** 2 * 3.4 : 0, lift = t < 6.3 ? soft(seg(t, 3.2, 5)) * 1.5 + (on(t, 4.4, 6.3) ? sin(t * 5) * 0.05 : 0) : 1.5 * (1 - seg(t, 6.3, 6.75) ** 2), landed = t > 6.75;
      s.person({ x: 6.35, z: 8.35, d: 'R', p: 1 }); s.person({ x: 8.9, z: 8.35, d: 'L', p: 2 });
      s.tot({ x: 7.65, z: 8.75, y: lift, ground: 0, m: landed ? 'flop' : t > 0.8 && t < 6.3 ? 'spin' : 'idle', t: landed ? t - 6.75 : t, h: landed ? 0 : turn % (PI * 2) });
      if (v > 0.5 && t < 6.3) s.add(8.9, () => { for (let i = 0; i < 4; i++) { const a = t * 9 + i * PI / 2, [px, py] = s.put(7.65 + cos(a) * 0.62, 0.05, 8.75 + sin(a) * 0.42); disc(s, px, py, 1, '#e9dcc4', 0.7); } });
      [[7.35, 0.9, 0.3], [8.05, 0.72, 0.62], [7.7, 0.5, 0.05]].forEach(([x, y, p], i) => { if (t < 3.6 + i * 0.2) s.pointer(x, y + lift, 8.9, ((t * (1.4 + v) + p) % 1) < 0.35, ['#f0803c', '#2fae92', '#e85d9c'][i]); });
      dust(s, 7.65, 0, 8.8, t, 6.78);
    },
  },
  line: {
    T: 8.4, cam: (t) => ({ x: lerp(5.6, 9.7, seg(t, 0, 3) * 0.44 + seg(t, 4.8, 8.4) * 0.56) - 0.55, z: 8.5, y: 0.62, w: 128 }),
    play(s, t) {
      const a = 5.6, b = 9.7, at = (T) => lerp(a, b, seg(T, 0, 3) * 0.44 + seg(T, 4.8, 8.4) * 0.56), man = at(t), go = !on(t, 3, 4.8), cx = at(t - 0.12) - 0.95, bump = on(t, 3.1, 3.5) ? sin(seg(t, 3.1, 3.5) * PI) * 0.1 : 0;
      const near = on(t, 3, 4.8) ? 0.22 : t > 4.8 ? 0.22 * (1 - seg(t, 4.8, 5.6)) : 0.22 * seg(t, 2.2, 3), bx = min(at(t) - 1.75 + near, man - 1.4);
      s.person({ x: man, z: 8.55, d: go ? 'R' : 'L', walk: go, t: (man - a) * 0.72, p: 2 });
      s.cat({ x: cx + bump, z: 8.75, d: go ? 2 : on(t, 3.5, 4.5) ? 1 : 2, ...(go ? { m: 'walk', t: (cx - a) * 2.7 + 9 } : { m: 'stand', t }) });
      s.tot({ x: bx, z: 8.85, m: go ? 'walk' : 'idle', t: go ? t * 1.2 : t + 0.6, h: 0.75 });
      s.emote('dots', cx, 1, 8.75, (t - 3.6) / 1);
    },
  },
  meet: {
    T: 9, cam: { x: 3.7, z: 1.85, y: 0.72 },
    play(s, t) {
      const m = mover(t, [[0.3, 5.9, 2.5], [1.6, 4.55, 1.95]]), open = t > 2.6, rise = soft(seg(t, 2.9, 3.3)), shake = on(t, 0.6, 2.5) ? round(sin(t * 34)) * 0.014 * (t % 0.8 < 0.4 ? 1 : 0) : 0;
      crate(s, 3.35 + shake, 1.9, { open: open ? 1 : 0, tape: !open }); goMan(s, t, m, { p: 0 });
      if (open) s.tot({ x: 3.35, z: 1.9, y: -0.34 + rise * 0.3, shadow: false, m: 'idle', t: t < 4.6 ? 0.2 : t - 2.3, tilt: t < 4.6 ? 0 : undefined, h: on(t, 3.9, 6) ? 0.55 : 0, clip: () => [0, 0, s.W, s.put(3.35, 0.45, 2.21)[1]] });
      if (t > 5) goCat(s, t, mover(t, [[5, 1.5, 2.9], [6.4, 2.55, 2.35]]), { m: 'gaze', o: { up: 0.1 } }, t > 6.4 ? { d: 2 } : {});
      s.emote('ask', 4.55, 1.72, 1.95, (t - 1.5) / 1); s.emote('bang', 4.55, 1.72, 1.95, (t - 3.3) / 1.1); beats(s, 3.35, 1.25, 1.9, t, 6.8, 3);
    },
  },

  // ─── 같이 놀기 ───
  toy: {
    T: 6.4, cam: { x: 7.6, z: 8.5, y: 0.72, w: 116 },
    play(s, t) {
      const c = t % 3.2, swing = sin(t * PI * 2 / 3.2), fx = 7.25 + swing * 0.55, fy = 0.62 + abs(swing) * 0.16 + (on(c, 1.3, 2.1) ? 0.3 : 0), j = seg(c, 1.2, 1.95), leap = on(c, 1.2, 1.95), x = 6.6 + (leap ? soft(j) * 0.7 : c >= 1.95 ? 0.7 * (1 - seg(c, 2.4, 3.2)) : 0);
      s.person({ x: 8.9, z: 8.45, d: 'L', p: 3 });
      s.add(9.1, () => { const a = s.put(8.62, 0.72, 8.5), b = s.put(7.55 + swing * 0.12, 1.72, 8.5), e = s.put(fx, fy + 0.1, 8.75); s.bar(a, b, 2, '#8a5a34'); s.bar(b, e, 1, '#e8e3d8'); s.bit('feather', e[0], e[1] + 5 * s.D, s.D, swing > 0); });
      if (leap) s.cat({ x, z: 8.8, y: hop(j) * 0.62, ground: 0, d: 2, m: 'leap', o: { k: j } });
      else if (c >= 2.4) s.cat({ x, z: 8.8, d: 6, ...step({ dist: seg(c, 2.4, 3.2) * 0.7 }) });
      else s.cat({ x, z: 8.8, d: 2, m: c < 1.2 ? 'wiggle' : 'sit', t });
      s.tot({ x: 8.05, z: 9.25, m: c < 1.6 ? 'spin' : 'idle', t, h: c < 1.6 ? t * 7 : 0 });
    },
  },
  snack: {
    T: 9, cam: { x: 7.7, z: 8.7, y: 0.62, w: 108 },
    play(s, t) {
      const down = t > 1.5, a = mover(t, [[1, 4.6, 8.9], [1.95, 7.05, 8.95]]), b = mover(t, [[1.3, 10.6, 9.3], [3.2, 8.15, 9.15]]), full = t > 6.2;
      s.person({ x: 8.15, z: 8.35, d: 'D', p: 4 });
      if (down) s.thing('tin', 7.6, 0, 8.98, { shadow: true, dz: -0.02 }); else s.thing('tin', 8.15, 0.42, 8.45, { dz: 0.2 });
      s.say(8.15, 1.9, 8.35, on(t, 0.5, 1.6) ? '딸깍' : '');
      if (t > 1) goCat(s, t, a, full ? { m: t < 7.4 ? 'yawn' : 'belly', t: t < 7.4 ? t - 6.2 : t } : { m: 'eat', t }, { run: true, ...(a.go ? {} : { d: full ? 1 : 2 }) });
      if (t > 1.3) goTot(s, t, b, full ? { m: 'flop', t: t - 6.2 } : { m: 'idle', t: t * 0.2, nod: 0.42 + abs(sin(t * 8)) * 0.16, h: -0.8 });
      beats(s, 7.2, 0.95, 8.95, t, 3.2, 3, 'heart', 0.8);
    },
  },
  mail: {
    T: 17, cam: (t) => ({ x: t < 1.6 ? 5.9 : t < 4.2 ? lerp(5.9, 7, soft(seg(t, 1.6, 4.2))) : t < 6.4 ? 7 : t < 8 ? lerp(7, 8.2, soft(seg(t, 6.4, 8))) : lerp(8.2, 9.3, soft(seg(t, 12, 14))), z: 8.6, y: 0.62, w: 104 }),
    play(s, t) {
      const m = mover(t, [[1.5, 6.1, 8.75], [3.2, 7.1, 8.75], [5.9, 7.1, 8.75], [7.8, 8.3, 8.8], [12.2, 8.3, 8.8], [14, 9.3, 8.75]]), washing = on(t, 3.2, 5.9), nap = on(t, 7.8, 11.2), wake = on(t, 11.2, 12.2), done = t > 14.2, given = soft(seg(t, 0.7, 1.2));
      s.person({ x: 5.1, z: 8.5, d: 'R', p: 1 }); s.person({ x: 10.3, z: 8.5, d: 'L', p: 2 });
      if (t < 1.5) s.cat({ x: 6.1, z: 8.75, d: t < 1.25 ? 6 : 1, m: 'gaze', t, o: { up: 0.2 } });
      else if (nap) s.cat({ x: m.x, z: m.z, d: 1, m: 'curl', t });
      else if (wake) s.cat({ x: m.x, z: m.z, d: 2, m: 'stretch', t: (t - 11.2) * 2.6 });
      else goCat(s, t, m, washing ? { m: 'groom', t: t - 3.2 } : { m: 'gaze', o: { up: 0.24 } }, m.go ? {} : { d: done ? 2 : 1 });
      if (t < 1.25) s.thing('note', lerp(5.42, 5.8, given), lerp(0.62, 0.42, given), 8.82, { dz: 0.2 });
      else if (washing) s.thing('note', m.x + 0.5, 0.02, 8.95);
      else if (nap || wake) s.thing('note', m.x + 0.46, 0.02, 8.98);
      else if (done) { const k = soft(seg(t, 14.2, 14.7)); s.thing('note', lerp(9.74, 9.98, k), lerp(0.3, 0.72, k), 8.85, { dz: 0.2 }); }
      else { const [x, y, z] = mouthOf(m, 0.34, 0.45); s.thing('note', x, y, z, { dz: 0.2 }); }
      if (nap) snooze(s, m.x + 0.25, 0.6, m.z, t, 8, 11.1);
      if (t > 9.3 && t < 12.2) s.tag('두 시간 뒤');
      if (t >= 14) s.tag('오후 4시 30분');
      s.say(10.3, 1.84, 8.5, t > 14.9 ? '점심 뭐 먹을래?' : ''); beats(s, 9.3, 1, 8.75, t, 15.2, 2);
    },
  },
  photo: {
    T: 8, cam: { x: 7.6, z: 8.7, y: 0.72, w: 112 },
    play(s, t0) {
      const shot = 3.1, t = min(t0, shot), walkIn = mover(t, [[1.7, 7.1, 9.05], [2.75, 6.9, 10.1]]), near = soft(seg(t, 2.7, 3.05));
      [[6.45, 1], [7.55, 0], [8.65, 2]].forEach(([x, p]) => s.person({ x, z: 8.35, d: 'D', p }));
      s.tot({ x: 8.35, z: 9, m: 'idle', t: 0.3, h: t < 1.8 ? 0 : -2.4 * soft(seg(t, 1.8, 2.3)) });
      if (t < 1.7) s.cat({ x: 7.1, z: 9.05, d: 0, m: 'sit', t }); else if (walkIn.z < 9.98) s.cat({ x: walkIn.x, z: walkIn.z, d: 0, m: 'walk', t: walkIn.dist * 2.7 });
      if (near) s.over(() => { const p = s.sprite({ m: 'gaze', d: 1, t: 0, k: 1, o: { up: 0.02, eyes: { open: 1, pupil: 1.02 } } }), z = 4 * s.D; s.g.drawImage(p.c, round(s.W * 0.27) - p.ox * z, round(s.H * (1.36 + (1 - near) * 1.1)) - p.oy * z, p.w * z, p.h * z); });
      if (t0 < shot) s.say(7.55, 2, 8.35, ['3', '2', '1'][min(2, floor(t0 / 1.03))]);
      else s.over(() => {
        const { g, W, H, D } = s, e = 5 * D, f = seg(t0, shot, shot + 0.35);
        g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, W, e * 2); g.fillRect(0, 0, e * 2, H); g.fillRect(W - e * 2, 0, e * 2, H); g.fillRect(0, H - e * 6, W, e * 6);
        g.fillStyle = '#54504a'; g.font = `600 ${round(W * 0.044)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('12월 23일, 다 같이', W / 2, H - e * 3); g.textAlign = 'left';
        g.globalAlpha = 1 - f; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      });
    },
  },
  cling: {
    T: 9, cam: { x: 7.6, z: 8.5, y: 0.8, w: 116 },
    play(s, t) {
      const stuck = on(t, 1.7, 6), x = 7.6 + (stuck ? sin((t - 1.7) * 2.6) * 0.5 : 0), k = 1.08, off = seg(t, 6, 6.5);
      s.person({ x, z: 8.5, d: stuck ? 'D' : t < 1.7 ? 'R' : 'D', walk: stuck, t: t * 0.9, p: 0, dx: on(t, 1.1, 1.5) ? -6 : on(t, 1.5, 1.7) ? 6 : 0 });
      if (t < 1.5) s.cat({ x: 7.95 + (t > 1.1 ? -0.14 : 0), z: 8.55, d: 1, m: 'dangle', t, shadow: false, dy: round(6 * k * 2) - 44, dz: 0.2 });
      else if (t < 6) s.cat({ x: x + 0.02, z: 8.55, d: 4, m: 'dangle', t, shadow: false, dy: round(-13 * k * 2) + (on(t, 1.5, 1.75) ? 6 : 0), dz: 0.2, mod: { hy: 0 } });
      else if (off < 1) s.cat({ x: lerp(7.6, 6.9, off), z: 8.8, y: (1 - off) * 0.6 + hop(off) * 0.2, ground: 0, d: 7, m: 'leap', o: { k: off } });
      else goCat(s, t, mover(t, [[6.7, 6.9, 8.8], [9, 5.2, 9]]), { m: 'stand' }, t < 6.7 ? { d: 7 } : {});
      s.emote('bang', x, 1.9, 8.5, (t - 1.7) / 1); s.emote('dots', x, 1.9, 8.5, (t - 3.4) / 1.8); dust(s, 6.9, 0, 8.85, t, 6.5);
    },
  },
  tower: {
    T: 9.4, cam: { x: 7.65, z: 8.5, y: 0.85, w: 128 },
    play(s, t) {
      const rope = (x, z, y, h, dz) => s.add(z + dz, () => { const [a, b] = s.put(x, y + h, z), [, c] = s.put(x, y, z), w = 4 * s.D; for (let v = b, i = 0; v < c; v += 2 * s.D, i++) { const l = min(2 * s.D, c - v); s.g.fillStyle = i % 2 ? '#d9bd8e' : '#bf9d6a'; s.g.fillRect(a - w, v, w * 2, l); s.g.fillStyle = 'rgba(70,40,20,.28)'; s.g.fillRect(a + w - 2 * s.D, v, 2 * s.D, l); } });
      const felt = { top: '#e4d8c4', front: '#a8977d', side: '#93836b' }, plate = (x, z, y, w, d, dz) => { slab(s, x, z, { w, d, h: 0.09, y, ...felt, dz }); s.add(z + d / 2 + dz + 0.001, () => { const q = (X, Z) => s.put(X, y + 0.09, Z), i = 0.07; s.poly([q(x - w / 2 + i, z - d / 2 + i), q(x + w / 2 - i, z - d / 2 + i), q(x + w / 2 - i, z + d / 2 - i), q(x - w / 2 + i, z + d / 2 - i)], '#d3c4ab'); }); };
      plate(8.45, 8.3, 0, 1.25, 0.66, -0.9); rope(8.8, 8.24, 0.09, 0.62, -0.36); plate(8.78, 8.3, 0.7, 0.62, 0.5, -0.3); rope(8.12, 8.24, 0.09, 1.3, -0.25); plate(8.12, 8.3, 1.36, 0.66, 0.5, -0.2);
      s.add(8.66, () => { s.shade(6.75, 8.95, 34, 24, PI / 2); const [a, b] = s.put(6.75, 0.03, 8.95); for (let j = -10; j <= 11; j++) { const half = round(Math.sqrt(max(0, 1 - (j / 11.4) ** 2)) * 32), in1 = round(Math.sqrt(max(0, 1 - ((j + 1) / 7.4) ** 2)) * 23); s.g.fillStyle = j > 7 ? '#8f4135' : '#c9604c'; s.g.fillRect(a - half * s.D, b + j * s.D, half * 2 * s.D, s.D); if (in1) { s.g.fillStyle = '#e58a6f'; s.g.fillRect(a - in1 * s.D, b + j * s.D, in1 * 2 * s.D, s.D); } } });
      const pts = [[7.3, 0, 8.9], [8.78, 0.79, 8.36], [8.12, 1.45, 8.36]], a = t < 1.4 ? 0 : t < 3 ? 1 : 2, starts = [0, 1.4, 3], j = a ? seg(t, starts[a], starts[a] + 0.5) : 1, p = pts[a], q = pts[max(0, a - 1)];
      if (j < 1) s.cat({ x: lerp(q[0], p[0], j), z: lerp(q[2], p[2], j), y: lerp(q[1], p[1], j) + hop(j) * 0.3, ground: 0, shadow: false, d: a === 1 ? 2 : 6, m: 'leap', o: { k: j }, dz: 0.6 });
      else s.cat({ x: p[0], z: p[2], y: p[1], shadow: a === 0, d: a === 0 ? 2 : a === 1 ? 7 : t > 6.4 ? 0 : 1, m: a < 2 ? 'wiggle' : t < 4.4 ? 'sit' : 'loaf', t: t < 4.4 ? t : t - 4.4 + 0.4, dz: 0.6 });
      s.tot({ x: 6.75, z: 9, y: 0.06, shadow: false, m: 'flop', t: max(0, t - 0.6), o: { hold: 7 } });
    },
  },
};
