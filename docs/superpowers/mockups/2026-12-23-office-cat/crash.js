// 우당탕탕 — 볼 때마다 다르게 벌어지는 사고와, 날마다 다른 하루. 같은 번호면 언제 봐도 같은 사고다(모든 PC 가 같은 것을 본다).
import { BITS, clamp, lerp } from './stage.js';
import { WAIT } from './out.js';

const { floor, min, max, round, sin, cos, abs, imul, PI } = Math;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), on = (t, a, b) => t >= a && t < b, hop = (k) => 4 * k * (1 - k), soft = (k) => k * k * (3 - 2 * k);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
/** 씨앗 하나로 정해지는 난수. */
export const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = imul(a ^ (a >>> 15), 1 | a); t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (r, list) => list[floor(r() * list.length)];
const mix = (r, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const book = (a, b, o) => ({ c: { o, a, b, w: '#f4efe2', k: '#cfc6b0' }, d: ['ooooooooooo.', 'obbbbbbbbbbo', 'oaaaaaaaaaao', 'oaaaaaaaaaao', 'owwwwwwwwwwo', 'okwkwkwkwkwo', 'ooooooooooo.'] });
Object.assign(BITS, {
  bookR: book('#c65a4b', '#e58a78', '#4a1f1c'), bookB: book('#4d74c4', '#86a5e4', '#1d2c4e'), bookG: book('#3f9a86', '#7cc7b5', '#173c35'),
  paper: { c: { o: '#80839a', a: '#f7f7f3', k: '#b4b7c6' }, d: ['oooooooooo.', 'oaaaaaaaaoo', 'oakkkkkaaao', 'oaaaaaaaaao', 'oakkkkkkkao', 'oaaaaaaaaao', 'oakkkkaaaao', 'oaaaaaaaaao', 'ooooooooooo'] },
  cup: { c: { o: '#5b3a2a', a: '#f4efe6', b: '#d8cfbf', r: '#c96f4a' }, d: ['oooooooo', 'obbbbbbo', 'oaaaaabo', '.orrrro.', '.orrrro.', '.oaaabo.', '.oaaabo.', '..oooo..'] },
  pen: { c: { o: '#20304f', a: '#5b83d6', b: '#a9c1f2', s: '#e8e8ee' }, d: ['..........oo', '........ooao', '......ooabo.', '....ooabao..', '..ooabao....', 'osabaoo.....', 'osooo.......', 'oo..........'] },
});
const turned = new Map();
/** 물건을 90도씩 돌린 그림. */
function spun(name, n) { if (!n) return name; const key = `${name}@${n}`; if (!turned.has(key)) { let d = BITS[name].d.map((row) => [...row]); for (let i = 0; i < n; i++) d = d[0].map((_, x) => d.map((row) => row[x]).reverse()); BITS[key] = { c: BITS[name].c, d: d.map((row) => row.join('')) }; turned.set(key, 1); } return key; }

/** 한 물건이 떨어지는 길. a 에서 떠나 b 에 멈춘다. 종이는 나풀거리고 나머지는 두 번 튄다. 바닥에 닿는 때의 목록을 돌려준다. */
const LONG = { paper: 1.9, receipt: 1.7, feather: 2.1, leaf: 1.8 };
function tumble(s, it, u) {
  const { name, a, b } = it, long = LONG[name] ?? it.long;
  if (u <= 0) { s.thing(name, a.x, a.y, a.z, { k: 2, dz: it.dz ?? 0.35 }); return; }
  const k = min(1, u / long); let x, z, y, spin;
  if (LONG[name]) { x = lerp(a.x, b.x, k) + sin(k * 11 + it.r * 6) * 0.17 * (1 - k); z = lerp(a.z, b.z, soft(k)); y = a.y * (1 - k) ** 0.9; spin = k < 1 ? floor(k * 5 + it.r * 4) % 2 : 0; }
  else {
    const run = 1 - (1 - k) ** 1.7, K1 = 0.44, K2 = 0.72, K3 = 0.86; x = lerp(a.x, b.x, run); z = lerp(a.z, b.z, run);
    if (k < K1) { const q = k / K1; y = a.y * (1 - q * q) + it.up * hop(q); } else if (k < K2) y = hop((k - K1) / (K2 - K1)) * 0.2; else y = k < K3 ? hop((k - K2) / (K3 - K2)) * 0.06 : 0;
    spin = k < K3 ? floor(u * 11 + it.r * 4) % 4 : it.rest;
    if (on(k, K1, K1 + 0.16)) burst(s, x, 0.02, z + 0.05, (k - K1) / 0.16);
  }
  s.thing(spun(name, spin), x, y, z, { k: 2, shadow: y < 0.1, dz: y > 0.3 ? 0.4 : 0 });
}
/** 부딪힌 자리에 튀는 점 몇 개. */
function burst(s, x, y, z, k, n = 5, color = '#ffe9c4') { s.over(() => { const [px, py] = s.put(x, y, z), D = s.D, far = (4 + 7 * k) * D; s.g.fillStyle = color; s.g.globalAlpha = 1 - k * 0.8; for (let i = 0; i < n; i++) { const w = PI * (0.08 + 0.84 * i / (n - 1)), ex = round(cos(w) * far / D) * D, ey = -round(sin(w) * far * 0.8 / D) * D; s.g.fillRect(px + ex, py + ey, 2 * D, D); } s.g.globalAlpha = 1; }); }

const SMALL = ['mug', 'pen', 'eraser', 'clip', 'cup', 'receipt', 'button', 'paper'], BOOKS = ['bookR', 'bookB', 'bookG'];
const Y = 0.77;
/** 사람이 걸어 들어오는 앞부분의 길이(초). */
const PRE = 1.7;
/** 의자에 가리지 않게 바닥에 놓일 자리를 고른다. */
const rest = (r, x, who) => { if (who && Math.abs(x - who) < 0.72) x = who + (x < who ? -0.8 : 0.8); const chair = [2.5, 4.5, 8.5].some((c) => x > c - 0.35 && x < c + 1.35); return { x, z: chair ? 7.45 + r() * 0.5 : 6.45 + r() * 1.2 }; };
const thing = (r, name, a, b) => ({ name, a, b, r: r(), up: 0.12 + r() * 0.26, long: 0.85 + r() * 0.4, rest: name.startsWith('book') ? pick(r, [0, 0, 1]) : pick(r, [0, 1, 3]) });

/** 책상을 가로질러 뛴다. */
function dash(seed, n) {
  const r = dice(seed), names = [...mix(r, SMALL), ...mix(r, SMALL)], left = n - 2 - floor(r() * 2), ME = 7.05, end = pick(r, ['groom', 'puff', 'stare']), items = [];
  for (let i = 0; i < n; i++) { const first = i < left, x = first ? 2.75 + (i + r() * 0.6) * 3.1 / left : 8.75 + (i - left + r() * 0.5) * 1.05 / (n - left), a = { x, y: Y, z: 5.86 - r() * 0.24 }, to = rest(r, first ? min(8.1, x + 0.5 + r() * 1.7) : min(12, x + 0.9 + r() * 1.6), ME); items.push(thing(r, names[i], a, to)); }
  const T1 = 0.85, T2 = 1.15, T3 = 2.02, T4 = 2.38, T5 = 2.68, T6 = 3.1, T7 = 3.46, T8 = 4.25, T9 = 5.15;
  const when = (x) => (x < 6 ? T2 + (x - 2.35) / 3.45 * (T3 - T2) : T4 + (x - 8.3) / 1.1 * (T5 - T4)) - 0.04;
  const tail = { groom: '아무 일도 없었다는 듯 세수합니다.', puff: '제 소리에 놀라 도망갑니다.', stare: '사람을 빤히 봅니다.' }[end];
  return {
    T: 8.6, words: `누가 지나가자 책상을 가로질러 뛰며 ${n}개를 쓸어 떨어뜨리고, ${tail}`,
    cam: (t, k = 1) => { const q = soft(seg(t, T1, T6 + 0.3)); return { x: lerp(lerp(2.6, 9.6, q), lerp(5.4, 7.2, q), clamp((k - 1) / 0.7, 0, 1)), z: 6.3, y: 0.55, w: 150 }; },
    before(s, t, k) { s.person({ x: lerp(11.6, ME, k), z: 7.9, d: 'L', p: 3, walk: true, t }); items.forEach((it) => tumble(s, it, 0)); s.cat({ x: 1.35, z: 6.4, d: 2, m: 'gaze', t, o: { up: 0.12, eyes: { open: 1, pupil: 0.84 + 0.22 * k } } }); s.emote('bang', 1.35, 1.35, 6.4, (t - PRE + 0.8) / 0.9); },
    play(s, t) {
      s.person({ x: ME, z: 7.9, d: t < 0.3 ? 'L' : t < 1.6 ? 'U' : 'R', p: 3 });
      items.forEach((it) => tumble(s, it, t - when(it.a.x)));
      const cat = (o) => s.cat({ ...o, dz: o.dz ?? 0.5 });
      if (t < T1) cat({ x: 1.35, z: 6.4, d: 2, m: 'wiggle', t, dz: 0 });
      else if (t < T2) { const j = seg(t, T1, T2); cat({ x: lerp(1.35, 2.35, j), z: lerp(6.4, 5.72, j), y: Y * j + hop(j) * 0.36, ground: 0, d: 2, m: 'leap', o: { k: j } }); }
      else if (t < T3) { const k = seg(t, T2, T3); cat({ x: lerp(2.35, 5.8, k), z: 5.72, y: Y, shadow: false, d: 2, m: 'run', t: (t - T2) * 1.25 }); }
      else if (t < T4) { const j = seg(t, T3, T4); cat({ x: lerp(5.8, 8.3, j), z: 5.72, y: Y + hop(j) * 0.4, shadow: false, d: 2, m: 'leap', o: { k: j } }); }
      else if (t < T5) { const k = seg(t, T4, T5); cat({ x: lerp(8.3, 9.4, k), z: 5.72, y: Y, shadow: false, d: 2, m: 'run', t: (t - T2) * 1.25 }); }
      else if (t < T6) { const k = 1 - (1 - seg(t, T5, T6)) ** 2; cat({ x: lerp(9.4, 9.98, k), z: 5.74, y: Y, shadow: false, d: 2, m: 'skid', t }); if (t < T6 - 0.1) burst(s, lerp(9.4, 9.98, k) + 0.3, Y, 5.8, k, 3); }
      else if (t < T7) { const k = seg(t, T6, T7); cat({ x: lerp(9.98, 10.75, k), z: lerp(5.74, 6.35, k), y: Y * (1 - k * k) + hop(k) * 0.12, ground: 0, d: 2, m: 'belly', t, o: { awake: 1, eyes: { open: 1, pupil: 1.06 } } }); }
      else if (t < T8) { cat({ x: 10.75, z: 6.35, d: 2, m: 'belly', t, o: { awake: 1, eyes: { style: 'dizzy', open: 1 } }, dz: 0 }); if (t < T7 + 0.3) burst(s, 10.75, 0.05, 6.4, (t - T7) / 0.3, 9); }
      else if (t < T9) { const k = seg(t, T8, T9), far = end === 'puff' ? 0.9 : 0.35; cat({ x: 10.75 + far * soft(k), z: 6.35 + 0.35 * soft(k), y: hop(min(1, k * 2.4)) * 0.32, ground: 0, d: 6, m: 'puff', t, dz: 0 }); s.emote('bang', 10.42 + far * soft(k), 1.12, 6.5, k * 0.9); }
      else if (end === 'puff') { const k = seg(t, T9, T9 + 1.5); cat({ x: 11.65 + 5 * k, z: 6.7 + 1.1 * soft(k), d: 2, m: 'run', t: (t - T9) * 1.3, dz: 0 }); }
      else cat({ x: 11.1, z: 6.7, d: end === 'stare' ? 6 : 1, m: end === 'stare' ? 'gaze' : 'groom', t: t - T9, o: end === 'stare' ? { up: 0.2 } : {}, dz: 0 });
      s.emote('dots', ME, 2.12, 7.9, (t - T8 - 0.7) / 2.2);
    },
  };
}
/** 책장 위에서 책을 민다. 점점 빨라진다. */
function shelf(seed, n) {
  const r = dice(seed), items = [], beats = []; let at = 0.9, gap = 0.62;
  for (let i = 0; i < n; i++) { beats.push(at); at += gap; gap *= 0.62 + r() * 0.2; items.push({ ...thing(r, BOOKS[(i + floor(seed)) % 3], { x: 1.86 + (i % 2) * 0.05, y: 2.2 + (n - 1 - i) * 0.165, z: 0.74 }, { x: 2.45 + r() * 1.7, z: 1.45 + r() * 0.95 }), long: 1.15 + r() * 0.3, up: 0.16 + r() * 0.2 }); }
  const last = beats[n - 1], end = pick(r, ['groom', 'belly']);
  return {
    T: 7.6, words: `누가 다가오자 책장 위에서 책 ${n}권을 밀어 떨어뜨리고, ${end === 'groom' ? '내려다보고 나서 세수합니다.' : '그 자리에서 잠듭니다.'}`,
    cam: (t, k = 1) => ({ x: lerp(2.9, 3.9, clamp((k - 1) / 0.7, 0, 1)), z: 1.7, y: 1.72, w: 146 }),
    before(s, t, k) { s.person({ x: lerp(9.6, 5.7, k), z: 2.5, d: 'L', p: 2, walk: true, t }); for (const it of items) s.thing(it.name, it.a.x, it.a.y, it.a.z, { k: 2, dz: 1 }); s.cat({ x: 1.12, z: 0.66, y: 2.2, shadow: false, d: 2, m: 'gaze', t, o: { up: -0.16, eyes: { open: 1, pupil: 0.84 + 0.22 * k } }, dz: 1 }); },
    play(s, t) {
      s.person({ x: 5.7, z: 2.5, d: 'L', p: 2 }); s.emote('dots', 5.7, 2.1, 2.5, (t - last - 0.5) / 1.8);
      let reach = 0, lift = 0; for (const b of beats) { const u = t - b; if (u > -0.2 && u < 0.2) { lift = max(lift, soft(seg(u, -0.2, -0.08)) * (1 - soft(seg(u, -0.05, 0.1)))); reach = max(reach, 1.3 * soft(seg(u, -0.07, 0)) * (1 - soft(seg(u, 0.06, 0.2)))); } }
      items.forEach((it, i) => { const u = t - beats[i]; if (u <= 0) { s.thing(it.name, it.a.x, it.a.y, it.a.z, { k: 2, dz: 1 }); } else tumble(s, { ...it, dz: 1 }, u); });
      if (t < last + 0.5) s.cat({ x: 1.12, z: 0.66, y: 2.2, shadow: false, d: 2, m: 'tap', t, o: { reach, lift }, dz: 1 });
      else if (t < last + 2.1) s.cat({ x: 1.42, z: 0.68, y: 2.2, shadow: false, d: 2, m: 'peek', t, dz: 1 });
      else s.cat({ x: 1.3, z: 0.64, y: 2.2, shadow: false, d: 1, m: end, t: t - last - 2.1, dz: 1 });
      if (end === 'belly' && t > last + 2.8) for (let i = 0; i < 2; i++) s.emote('z', 1.75, 2.72, 0.62, ((t - last - 2.8 - i * 0.9) % 1.8) / 1.8, 0.2);
    },
  };
}
/** 눈을 마주치고 하나씩. */
function stare(seed, n) {
  const r = dice(seed), names = mix(r, SMALL.filter((x) => x !== 'button')), items = [], beats = [];
  for (let i = 0; i < n; i++) { beats.push(1.5 + i * 1.45 + r() * 0.3); items.push(thing(r, names[i], { x: 9.56 + (i % 2) * 0.22, y: Y, z: 5.4 + i * 0.16 }, { x: 10.35 + r() * 0.85, z: 6 + r() * 1.7 })); }
  return {
    T: 1.5 + n * 1.45 + 2.4, words: `누가 오기를 기다렸다가, 빤히 보면서 하나씩 ${n}개를 밀어 떨어뜨립니다.`,
    cam: (t, k = 1) => ({ x: lerp(9.9, 9.4, clamp((k - 1) / 0.7, 0, 1)), z: 6.3, y: 0.62, w: 128 }),
    before(s, t, k) { s.person({ x: lerp(14.4, 11.9, k), z: 7.7, d: 'L', p: 1, walk: true, t }); items.forEach((it) => tumble(s, it, 0)); s.cat({ x: 8.98, z: 5.62, y: Y, shadow: false, d: 2, m: 'gaze', t, o: { up: 0.1 }, dz: 0.4 }); },
    play(s, t) {
      let reach = 0, lift = 0, st = 1; for (const b of beats) { const u = t - b; if (u > -0.3 && u < 0.5) st = 0; if (u > -0.3 && u < 0.26) { lift = soft(seg(u, -0.3, -0.12)) * (1 - soft(seg(u, -0.06, 0.12))); reach = 1.5 * soft(seg(u, -0.08, 0)) * (1 - soft(seg(u, 0.08, 0.26))); } }
      s.person({ x: 11.9, z: 7.7, d: 'L', p: 1 }); items.forEach((it, i) => tumble(s, it, t - beats[i]));
      s.cat({ x: 8.98, z: 5.62, y: Y, shadow: false, d: 2, m: 'tap', t, o: { reach, lift, stare: st }, dz: 0.4 });
      s.emote('dots', 11.9, 2.12, 7.7, (t - beats[1] - 0.4) / 1.3); s.emote('bang', 11.9, 2.12, 7.7, (t - beats[n - 1] - 0.5) / 1.2);
    },
  };
}

// ─── 날마다 다른 하루 ────────────────────────────────────────────────────────────────────────────
/** 그날의 기분: 이름, 얼마나 자주, 우당탕탕이 몇 번에서 몇 번. */
const TEMPER = [['얌전한 날', 0.4, 0, 1], ['보통 날', 1, 2, 3], ['사고 치는 날', 1.6, 3, 5], ['정신없는 날', 2.4, 6, 8]], ODDS = [0.2, 0.62, 0.88, 1];
/** 보통 날 한 시간에 몇 번. */
const RATE = (h) => (h < 7 ? 0.3 : h < 10 ? 4 : h < 12 ? 9 : h < 13 ? 3 : h < 15 ? 1.4 : h < 17 ? 9 : h < 20 ? 5 : 1.2);
/** 조절판의 다섯 단계가 곱하는 수. */
const MUCH = [0, 0.5, 1, 1.7, 2.6], LEVEL = ['안 함', '가끔', '보통', '자주', '아주 자주'];
/** 누가 돌아다니던 때의 예(출근 · 점심 · 오후 · 퇴근 무렵). 진짜 사무실에서는 그때그때 움직이는 사람을 본다. */
export function movesOf(n) {
  const r = dice(n * 977 + 5), list = [];
  for (const [at, odds, long] of [[10.1, 1, 0.45], [11.3, 0.5, 0.22], [12.3, 1, 0.8], [14.2, 0.55, 0.22], [15.4, 0.9, 0.4], [16.8, 0.55, 0.26], [18.1, 1, 0.55], [19.2, 0.5, 0.3]]) { const from = at + (r() - 0.35) * 0.7, to = from + long * (0.6 + r() * 0.9); if (r() < odds) list.push([max(10, from), min(20, to)]); }
  return list.sort((a, b) => a[0] - b[0]).reduce((out, m) => { const p = out[out.length - 1]; if (p && m[0] < p[1] + 0.05) p[1] = max(p[1], m[1]); else out.push([...m]); return out; }, []);
}
/** 그 시각에 수족관 앞이나 테라스에 가 있을 확률. 낮잠 시간에는 안 가고, 아침과 해 질 무렵에는 테라스에 더 간다. */
const NEARBY = (h) => (h >= 13 && h < 15 ? [0.03, 0.02] : [0.21, h < 11 ? 0.17 : h >= 17 && h < 18 ? 0.34 : 0.09]);
export function placesOf(n, tune) {
  const out = []; for (let k = 60; k < 120; k++) { const u = dice(n * 5113 + k * 67 + 3)(), [a, b] = NEARBY(k / 6), tank = a * MUCH[tune.tank], deck = b * MUCH[tune.deck], sum = max(1, (tank + deck) / 0.8), at = u < tank / sum ? 'tank' : u < (tank + deck) / sum ? 'deck' : ''; if (!at) continue; const p = out[out.length - 1]; if (p && p.at === at && abs(p.to - k / 6) < 1e-6) p.to = (k + 1) / 6; else out.push({ at, from: k / 6, to: (k + 1) / 6 }); }
  return out;
}
/** 툭툭은 10분 한 칸마다 따로 뽑으므로, 언제 들어와도 앞을 되짚지 않고 지금을 안다. 우당탕탕은 칠 마음이 든 뒤 누가 돌아다닐 때까지 참는다. */
export function dayOf(n, tune = { tap: 2, big: 2 }) {
  const r = dice(n * 7349 + 11), u = r(), [name, much, lo, hi] = TEMPER[ODDS.findIndex((o) => u < o)], list = [], moves = movesOf(n);
  for (let k = 0; k < 144; k++) { const q = dice(n * 7349 + k * 101 + 57), lam = RATE(k / 6) / 6 * much * MUCH[tune.tap]; let c = 0, p = Math.exp(-lam), sum = p; const v = q(); while (v > sum && c < 9) { c++; p *= lam / c; sum += p; } for (; c > 0; c--) { const w = q(); list.push({ t: (k + q()) / 6, n: w < 0.58 ? 1 : w < 0.82 ? 2 : w < 0.95 ? 3 : 4 }); } }
  const want = []; for (let i = 0; i < 24; i++) want.push({ at: 10 + r() * 9.4, w: r(), n: r(), seed: floor(r() * 1e6), wait: r() });
  const many = round((lo + floor(u * 977 % 1 * (hi - lo + 1))) * MUCH[tune.big]); let last = 0;
  for (const g of want.slice(0, many).sort((a, b) => a.at - b.at)) {
    const from = max(g.at, last + 0.42), m = moves.find((x) => x[1] > from + 0.05); if (!m) continue; const t = min(m[1] - 0.01, max(m[0], from) + 0.012 + g.wait * 0.07); last = t;
    const kind = g.w < 0.5 ? 'dash' : g.w < 0.78 ? 'shelf' : 'stare'; list.push({ t, n: kind === 'dash' ? 6 + floor(g.n * 5) : kind === 'shelf' ? 4 + floor(g.n * 2) : 3 + floor(g.n * 2), big: kind, seed: g.seed });
  }
  return { name, moves, list: list.sort((a, b) => a.t - b.t) };
}
const PLAY = { dash, shelf, stare };
const clock = (t) => `${floor(t)}시 ${String(floor(t % 1 * 60)).padStart(2, '0')}분`;

/** 사람이 걸어 들어오는 앞부분을 붙인다. */
const withWalk = (made) => ({ T: made.T + PRE, still: PRE + 2.3, words: made.words, cam: (t, k) => (typeof made.cam === 'function' ? made.cam(max(0, t - PRE), k) : made.cam), play: (s, t) => (t < PRE ? made.before(s, t, t / PRE) : made.play(s, t - PRE)) });
const HOLD = [null, [WAIT.mill, '러닝머신만 켜면', '사람으로 세지 않습니다. 곁에서 구경하다가 하품하고 잡니다.'], [WAIT.none, '아무도 없으면', '참고 잡니다. 누가 걸어 들어오면 눈부터 뜹니다.']];

export function buildCrash(live, widen, tune, onTune) {
  const $ = (id) => document.getElementById(id), c = $('crash'), v = { id: 'crash', c, last: -1e9, born: 0, seen: false, scene: null }, A = 10, B = 20, NAME = ['월요일', '화요일', '수요일', '목요일', '금요일'], at = (t) => `${(t - A) / (B - A) * 100}%`;
  let week = 0, plays = [], now = -1, mode = 0;
  const cases = [...$('cases').children];
  const press = (m) => { mode = m; v.born = 0; v.last = -1e9; cases.forEach((b, i) => { b.setAttribute('aria-pressed', String(i === m)); b.firstChild.style.transform = 'scaleX(0)'; }); for (const p of plays) p.mark.setAttribute('aria-pressed', String(!m && p === plays[now])); };
  const show = (i) => {
    if (!plays.length) { now = -1; v.scene = widen(HOLD[2][0], c); press(0); $('crashword').textContent = '이 주에는 우당탕탕이 없습니다.'; return; }
    now = (i + plays.length) % plays.length; const e = plays[now], made = withWalk(PLAY[e.big](e.seed, e.n)); v.scene = widen(made, c); press(0); $('crashword').replaceChildren(el('b', '', `${NAME[e.day]} ${clock(e.t)}`), ` ${made.words}`);
  };
  const hold = (m) => { v.scene = widen(HOLD[m][0], c); press(m); $('crashword').replaceChildren(el('b', '', HOLD[m][1]), ` ${HOLD[m][2]}`); };
  const draw = (keep) => {
    const was = keep && plays[now] ? `${plays[now].day}/${plays[now].seed}` : ''; plays = []; let tanks = 0, decks = 0;
    $('week').replaceChildren(...NAME.map((d, day) => {
      const id = week * 5 + day + 6, { name, list, moves } = dayOf(id, tune), li = el('li'), line = el('div', 'line'), where = el('div', 'where'), seen = list.filter((e) => e.t >= A && e.t < B), total = el('em', '', `${seen.reduce((q, e) => q + e.n, 0)}개`);
      for (const [a, b] of moves) { const m = el('u'); m.style.left = at(a); m.style.width = `${(b - a) / (B - A) * 100}%`; line.append(m); }
      for (const p of placesOf(id, tune)) { const m = el('i', p.at); m.style.left = at(p.from); m.style.width = `calc(${(p.to - p.from) / (B - A) * 100}% - 2px)`; where.append(m); if (p.at === 'tank') tanks++; else decks++; }
      for (const e of seen) {
        const m = el(e.big ? 'button' : 'i'); m.style.left = at(e.t); m.style.height = `${min(100, e.big ? 46 + e.n * 5.4 : 14 + e.n * 9)}%`; line.append(m);
        if (e.big) { m.type = 'button'; m.setAttribute('aria-label', `${d} ${clock(e.t)}, ${e.n}개`); const k = plays.push({ ...e, day, mark: m }) - 1; m.addEventListener('click', () => show(k)); }
      }
      // 띠를 훑으면 그 사고의 시각과 개수를 옆에 적는다.
      const all = total.textContent, over = (x) => { const w = line.getBoundingClientRect(), t = A + (x - w.left) / w.width * (B - A), near = seen.reduce((a, e) => (!a || abs(e.t - t) < abs(a.t - t) ? e : a), null); total.textContent = near && abs(near.t - t) < 0.25 ? `${clock(near.t)} ${near.n}개` : all; };
      line.addEventListener('pointermove', (e) => over(e.clientX)); line.addEventListener('pointerleave', () => { total.textContent = all; });
      li.append(el('b', '', d[0]), line, where, el('span', '', name), total); return li;
    }));
    const per = (k) => (k ? `하루 ${max(1, round(k / 5))}번쯤` : '안 감'); $('t-tank-now').textContent = per(tanks); $('t-deck-now').textContent = per(decks); $('t-big-now').textContent = plays.length ? `이 주 ${plays.length}번` : '없음';
    const taps = [...$('week').children].length ? NAME.reduce((q, _, day) => q + dayOf(week * 5 + day + 6, tune).list.filter((e) => !e.big && e.t >= A && e.t < B).length, 0) : 0; $('t-tap-now').textContent = taps ? `하루 ${round(taps / 5)}번쯤` : '없음';
    const same = plays.findIndex((p) => `${p.day}/${p.seed}` === was); if (same >= 0) { now = same; if (!mode) plays[same].mark.setAttribute('aria-pressed', 'true'); return; }
    if (keep && mode) { now = plays.length ? 0 : -1; return; } show(max(0, plays.reduce((a, p, i) => (p.big === 'dash' && (a < 0 || p.n > plays[a].n) ? i : a), -1)));
  };
  // 사고 하나 → 러닝머신 → 아무도 없음 → 다음 사고. 단추로 고르면 거기서부터 이어 간다.
  v.done = () => (mode === 0 ? hold(1) : mode === 1 ? hold(2) : show(now + 1)); v.tick = (k) => { cases[mode].firstChild.style.transform = `scaleX(${clamp(k, 0, 1)})`; };
  cases.forEach((b, m) => b.addEventListener('click', () => (m ? hold(m) : show(max(0, now)))));
  for (const key of ['tap', 'big', 'tank', 'deck']) { const box = $(`t-${key}`), say = () => { box.value = tune[key]; box.setAttribute('aria-valuetext', LEVEL[tune[key]]); box.style.setProperty('--at', tune[key] / 4); $(`t-${key}-word`).textContent = LEVEL[tune[key]]; }; say(); box.addEventListener('input', (e) => { e.stopPropagation(); tune[key] = +box.value; say(); draw(true); onTune(); }); }
  $('other').addEventListener('click', () => show(now + 1)); $('nextweek').addEventListener('click', () => { week++; draw(false); }); draw(false); live.push(v);
}
export { LEVEL };
