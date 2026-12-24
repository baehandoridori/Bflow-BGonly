// 시안 — 작은 무대. 진짜 사무실 화면을 배경으로 고양이 · 사람 · 물건을 앞뒤 차례대로 그린다. 자리는 사무실의 칸(x 동 · z 남 · y 위).
import { COATS, clamp, lerp } from './kit.js';
import { drawFlat } from './flat.js';
import { MORE } from './more.js';
import { makeKitten, poseKitten } from './kitten.js';

const { PI, sin, cos, abs, max, min, round, floor, hypot, atan2, sqrt } = Math, TAU = PI * 2;
/** 아기 고양이를 그리는 3D 도구. 없어도 나머지는 먼저 보인다. */
let THREE = null;
export const three3d = import('https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.module.min.js').then((m) => { THREE = m; return true; }, () => false);
export const FONT = '"Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
/** 바탕 그림마다 카메라가 다르다: 사무실 · 난간 너머 골목을 보는 쪽 · 하늘을 보는 쪽. 진짜 사무실에서 떠낸 그림과 같은 순간에 잰 값이다. */
const ROOM = [[29.0813, -8.36856, -7.02205, 151.35], [0, -23.8363, 17.9619, 124.884], [0, -0.0217931, -0.0182866, 1]];
const STREET = [[27.5557, -7.92955, -6.65368, 163.554], [0, -24.2791, 15.5988, 148.804], [0, -0.0206499, -0.0173273, 1]], SKY = [[28.0416, -8.06937, -6.77101, 159.667], [0, -22.9841, 17.3197, 85.3021], [0, -0.021014, -0.0176328, 1]];
const VIEWS = { 'terr-day': STREET, 'terr-night': STREET, 'terr-dusk': SKY, 'room-dark': ROOM };
let P = ROOM;
const dot4 = (r, x, y, z) => r[0] * x + r[1] * y + r[2] * z + r[3];
export const at2 = (x, y, z) => { const w = dot4(P[2], x, y, z); return [dot4(P[0], x, y, z) / w, dot4(P[1], x, y, z) / w]; };
/** 화면의 자리와 깊이(작을수록 앞). */
export const at3 = (x, y, z) => { const w = dot4(P[2], x, y, z); return [dot4(P[0], x, y, z) / w, dot4(P[1], x, y, z) / w, w]; };
/** 늘 화면을 보고 선 판의 깊이(화면의 높이 v 마다). 발밑보다 아래는 그 높이의 바닥이다. 앱의 고양이와 같은 규칙. */
const standing = ({ z, y = 0, lead = 0, lying = false }) => {
  const [, b, c] = P, more = lead * 0.0183 + 0.0012, flat = (v) => { const q = (v * (c[1] * y + 1) - b[1] * y - b[3]) / (b[2] - v * c[2]); return c[1] * y + c[2] * q + 1; };
  return (v) => { if (lying) return flat(v) - more; const h = (v * (c[2] * z + 1) - b[2] * z - b[3]) / (b[1] - v * c[1]), w = c[1] * h + c[2] * z + 1; return (h >= y ? w : min(w, flat(v))) - more; };
};
export const onFloor = (u, v, y = 0) => { const [a, b, c] = P, a1 = a[0] - u * c[0], a2 = a[2] - u * c[2], b1 = b[0] - v * c[0], b2 = b[2] - v * c[2], k = c[1] * y + c[3], e = u * k - a[1] * y - a[3], f = v * k - b[1] * y - b[3], det = a1 * b2 - a2 * b1; return { x: (e * b2 - a2 * f) / det, z: (a1 * f - e * b1) / det }; };
export const dotsAt = (z, y = 0) => abs(at2(8.5, y, z)[0] - at2(7.5, y, z)[0]) / 32;

/** 지금 고른 털색과 이름. 바꾸면 모든 장면이 바뀐다. */
export const look = { coat: 'cheese', kit: 'tux', name: '도트', baby: '폴리' };
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
let room = null, room2 = null, people = null, chairs = null, desks = null;
/** 테라스와 불 꺼진 방은 처음 보일 때 받는다. */
const backs = new Map();
function backdrop(name) { if (!backs.has(name)) { backs.set(name, null); load(`${name}.webp`).then((i) => backs.set(name, i)); } return backs.get(name); }
/** 빛을 곱한 사람 그림. */
const washed = new Map();
function washSheet(color) { if (!color) return people; const key = color.join(); if (!washed.has(key)) washed.set(key, wash(people, people.width, people.height, color)); return washed.get(key); }
function wash(src, w, h, color, into) { const c = into ?? document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const q = c.getContext('2d'); q.globalCompositeOperation = 'copy'; q.drawImage(src, 0, 0, w, h); q.globalCompositeOperation = 'multiply'; q.fillStyle = `rgb(${color.map((v) => Math.round(v * 255)).join()})`; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-in'; q.drawImage(src, 0, 0, w, h); q.globalCompositeOperation = 'source-over'; return c; }
export const ready = Promise.all([load('room.png'), load('people.png'), load('room2.png'), load('chairs.png')]).then(([a, b, c, d]) => { room = a; people = b; room2 = c; chairs = d; if (a) desks = cutDesks(a); return !!a && !!b; });
/** 책상만 오려 둔다(책상 너머에 앉은 것의 아래쪽을 가린다). */
function cutDesks(img) { const c = document.createElement('canvas'); c.width = 768; c.height = 472; const q = c.getContext('2d'); q.beginPath(); for (const x of [2, 4, 8]) { const pts = [[x, 4], [x + 2, 4], [x + 2, 6.02], [x, 6.02]].map(([u, v]) => at2(u, 0.77, v)); pts.forEach(([u, v], i) => (i ? q.lineTo(round(u), round(v)) : q.moveTo(round(u), round(v)))); q.closePath(); } q.clip(); q.drawImage(img, 0, 0); return c; }
// ─── 그림 저장 ────────────────────────────────────────────────────────────────────────────────────
const kept = new Map(), room4 = Math.max(globalThis.innerWidth || 0, 0) > 900 ? 1500 : 620;
function catSprite({ m = 'sit', d = 0, t = 0, o = {}, mod = null, coat = look.coat, k = 1, free = false, pitch, tint = null, rim = null }) {
  const fast = ['run', 'leap', 'chase', 'wiggle', 'dig', 'eat', 'puff', 'skid'].includes(m) ? 14 : 10, tick = floor(t * fast + 1e-6), key = [m, d, tick, coat, k.toFixed(2), JSON.stringify(o), mod ? JSON.stringify(mod) : '', free, pitch, tint, rim ? JSON.stringify(rim) : ''].join('|'), had = kept.get(key);
  if (had) { kept.delete(key); kept.set(key, had); return had; }
  let p = MORE[m](tick / fast, o); if (mod) p = { ...p, ...mod, face: mod.face ? { ...p.face, ...mod.face, eyes: { ...p.face.eyes, ...(mod.face.eyes ?? {}) } } : p.face };
  const px = drawFlat(p, d, COATS[coat], { scale: k, ...(free === false ? {} : { free }), ...(pitch === undefined ? {} : { pitch }) }), c = document.createElement('canvas'); if (tint || rim) shine(px, tint, rim); c.width = px.w; c.height = px.h; c.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
  const made = { c, ox: px.ox, oy: px.oy, w: px.w, h: px.h, glow: [...new Set(px.g.glow ?? [])] }; kept.set(key, made); if (kept.size > room4) kept.delete(kept.keys().next().value); return made;
}
/** 둘레의 빛을 입힌다: 전체는 곱하고, 빛이 오는 쪽을 보는 점은 세 단으로 밝힌다. 점마다 살의 방향을 알고 있어서 귀 끝과 등줄기에만 든다. */
function shine(px, tint, rim) {
  const { data, g } = px, { own, nx, ny, nz } = g, [r, q, b] = tint ?? [1, 1, 1], n = data.length / 4, L = rim ? rim.dir.map((v) => v / hypot(...rim.dir)) : null;
  for (let at = 0; at < n; at++) {
    if (!data[at * 4 + 3]) continue; data[at * 4] *= r; data[at * 4 + 1] *= q; data[at * 4 + 2] *= b;
    if (!L || own[at] < 0) continue; const len = hypot(nx[at], ny[at], nz[at]) || 1, f = (nx[at] * L[0] + ny[at] * L[1] + nz[at] * L[2]) / len, lit = f < (rim.from ?? 0.12) ? 0 : min(3, 1 + floor((f - (rim.from ?? 0.12)) * (rim.gain ?? 5))) / 3 * (rim.power ?? 1);
    if (lit) for (let k = 0; k < 3; k++) data[at * 4 + k] += rim.color[k] * lit;
  }
}
let kit = null, kitPad = null;
function kitten(o, dot) {
  if (!THREE) return null;
  if (!kit) { const three = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), ambient = new THREE.AmbientLight(0xffffff, 2.1), sun = new THREE.DirectionalLight(0xfff4e4, 1.7), one = makeKitten(THREE, look.kit), rim = new THREE.DirectionalLight(0xcdd8ff, 5.5); sun.position.set(-0.5, 1, 0.7); rim.position.set(0.7, 1, -0.9); scene.add(ambient, sun, rim, one.root); kit = { three, scene, one, ambient, sun, rim, coat: look.kit, lens: new THREE.PerspectiveCamera(26, 1, 1, 1000) }; }
  if (kit.coat !== look.kit) { kit.coat = look.kit; kit.one.setCoat(look.kit); } kit.one.setEyes(!!o.shut);
  const { three, scene, one, lens } = kit, BOX = 96, FOOT = 74, far = 230, pitch = 0.36, res = max(32, round(BOX * dot)), lift = (FOOT - BOX / 2) / cos(pitch);
  if (three.domElement.width !== res) three.setSize(res, res, false);
  lens.fov = 2 * Math.atan(BOX / 2 / far) * 180 / PI; lens.updateProjectionMatrix(); lens.position.set(0, lift + sin(pitch) * far, cos(pitch) * far); lens.lookAt(0, lift, 0);
  poseKitten(one, o.m ?? 'idle', o.t ?? 0, { yaw: o.look ?? 0, hold: o.hold ?? 99, ...(o.o ?? {}) }); if (o.tilt !== undefined) { one.head.rotation.z = o.tilt; } if (o.nod !== undefined) one.head.rotation.x = o.nod; one.root.rotation.order = 'YXZ'; one.root.rotation.y = o.h ?? 0;
  // 어두운 곳에서는 바탕빛을 낮추고, 빛이 오는 쪽의 빛만 색을 넣어 남긴다.
  const lamp = o.lamp ?? {}; kit.ambient.intensity = 2.1 * (lamp.ambient ?? 1); kit.ambient.color.set(lamp.tone ?? 0xffffff); kit.sun.intensity = 1.7 * (lamp.sun ?? 1); kit.rim.intensity = 5.5 * (lamp.rim ?? 1); kit.rim.color.set(lamp.color ?? 0xcdd8ff); three.render(scene, lens);
  return { c: three.domElement, res, FOOT, BOX };
}

export const EMOTE = {
  heart: { c: { a: '#ff6b81', b: '#ffb3bf', o: '#7c2338' }, d: ['.oo.oo.', 'obaoaao', 'oaaaaao', 'oaaaaao', '.oaaao.', '..oao..', '...o...'] },
  z: { c: { a: '#dfe6ff', o: '#3b4468' }, d: ['oooooo', 'oaaaao', 'oooaoo', '.oaoo.', 'oaaaao', 'oooooo'] },
  bang: { c: { a: '#ffd166', o: '#5d3a12' }, d: ['oooo', 'oaao', 'oaao', 'oaao', 'oooo', 'oaao', 'oooo'] },
  dots: { c: { a: '#f4f4f8', o: '#4a4d61' }, d: ['ooooooooo', 'oaaoaaoaa', 'oaaoaaoaa', 'ooooooooo'] },
  ask: { c: { a: '#f4f4f8', o: '#4a4d61' }, d: ['.oooo.', 'oaaaao', 'oaooao', 'ooooao', '..oaao', '..oooo', '..oaao', '..oooo'] },
};
/** 작은 물건: 고양이와 같은 크기의 점. */
export const BITS = {
  button: { c: { o: '#1e3340', a: '#59b6c8', b: '#a7dde6', h: '#1e3340' }, d: ['.oooo.', 'oabbao', 'obhhbo', 'oahhao', 'oaaaao', '.oooo.'] },
  cap: { c: { o: '#5d2020', a: '#d9544f', b: '#f3a09a' }, d: ['..oooo..', '.obbaao.', 'obbaaaao', 'oaaaaaao', 'oaoaaoao', '.oooooo.'] },
  feather: { c: { o: '#23456b', a: '#6fb1ec', b: '#cfe8ff', s: '#8a6b4c' }, d: ['......ooo.', '....ooabbo', '..ooaabbao', '.oaabbaao.', 'oaabbaao..', 'oabbaaoo..', 'obbooo....', 's.........'] },
  leaf: { c: { o: '#5a2c12', a: '#e08a3a', b: '#f4bd72' }, d: ['....oo..', '..ooabo.', '.oaabao.', 'oaababo.', 'oababao.', '.obaao..', 'o.ooo...'] },
  ball: { c: { o: '#7b7468', a: '#f3eee4', b: '#cfc7b8' }, d: ['..oooo..', '.oaabao.', 'oabaaabo', 'oaababao', 'obaaabao', '.oabaao.', '..oooo..'] },
  note: { c: { o: '#8a6a1c', a: '#ffe27a', b: '#e2b93f', k: '#8a6a1c' }, d: ['ooooooooooo', 'oaaaaaaaaao', 'oakkkkkkaao', 'oaaaaaaaaao', 'oakkkkaaaao', 'oaaaaaaaaao', 'oaaaaaaabbo', 'ooooooooooo'] },
  tin: { c: { o: '#4a2a2a', a: '#e2725b', b: '#f3a58f', w: '#fff6ea', g: '#c9ced6', h: '#eef1f5' }, d: ['.oooooooooooo.', 'oghhhhhhhhhhgo', 'ogggggggggggo.', 'oabwwwwwwwwaao', 'oabwoowwoowaao', 'oabwwwoowwwaao', 'oaaaaaaaaaaaao', '.oooooooooooo.'] },
  fish: { c: { o: '#7a3210', a: '#ff9a3d', b: '#ffd08a', k: '#2b1410', w: '#fff' }, d: ['...ooooo....', '..oabbbaoo.o', '.owkaabaaoao', 'oaakaabaaaao', '.oaaabbaaoao', '..ooaaaoo..o', '....ooo.....'] },
  fish2: { c: { o: '#1d3a63', a: '#5aa9f2', b: '#bfe3ff', k: '#14233c', w: '#fff' }, d: ['..oooo...', '.oabbao.o', 'owkaabaoo', 'oakaabaao', '.oaabao.o', '..oooo...'] },
};
/** 사람 그림 한 장(얼굴을 오려 쓴다). */
export const sheet = () => people;
export const bitSize = (name) => ({ w: BITS[name].d[0].length, h: BITS[name].d.length });

// ─── 한 장 ─────────────────────────────────────────────────────────────────────────────────────────
let nightPad = null, veilPad = null;
function nightGlow(xs) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 236; const q = c.getContext('2d'), im = q.createImageData(384, 236), B = [[1, 9, 3, 11], [13, 5, 15, 7], [4, 12, 2, 10], [16, 8, 14, 6]];
  for (let v = 0; v < 236; v++) for (let u = 0; u < 384; u++) { const f = onFloor(u * 2, v * 2); let k = 0; for (const x of xs) { const dx = f.x - x, dz = f.z - 5.16; if (dz < -0.4) continue; const d = hypot(dx, dz * 0.85); k = max(k, max(0, 1 - d / 3.8) * max(0.16, dz / (d + 0.4))); } const e = onFloor(u * 2, v * 2, 0.77); if (e.z > 5.14 && e.z < 6 && e.x > 2 && e.x < 6) { k = 0; for (const x of xs) k = max(k, 1.05 - hypot((e.x - x) * 0.8, e.z - 5.16) / 1.4); } const q0 = max(0, floor(k * 6 + (B[v & 3][u & 3] - 8.5) / 26)) / 6, i = (v * 384 + u) * 4; im.data[i] = 62 + 74 * q0; im.data[i + 1] = 70 + 150 * q0; im.data[i + 2] = 116 + 136 * q0; im.data[i + 3] = 255; }
  q.putImageData(im, 0, 0); for (const x of xs) { const a = at2(x - 0.41, 1.32, 5.18), b = at2(x + 0.41, 0.96, 5.18); q.fillStyle = '#fff'; q.fillRect(round(a[0] / 2), round(a[1] / 2), round((b[0] - a[0]) / 2), round((b[1] - a[1]) / 2)); } return c;
}

/** 화면의 배율과 왼쪽 위 자리. */
export function frameOf(canvas, cam) { const W = canvas.width, H = canvas.height, S = max(2, 2 * round(W / (cam.w ?? 118) / 2)), [cu, cv] = at2(cam.x, cam.y ?? 0.35, cam.z); return { S, D: S / 2, ox: round(cu * S - W / 2), oy: round(cv * S - H / 2) }; }
/** 고양이 한 마리만(막대 위를 걷는 고양이 · 털 고르기). */
export function pose(canvas, o, D, { dx = 0, dy = 0, clear = true } = {}) { const g = canvas.getContext('2d'); g.imageSmoothingEnabled = false; if (clear) g.clearRect(0, 0, canvas.width, canvas.height); const s = catSprite({ k: 1, ...o }); g.drawImage(s.c, (canvas.width >> 1) + (dx - s.ox) * D, canvas.height + (dy - 2 - s.oy) * D, s.w * D, s.h * D); }
export function mark(g, name, x, y, u, a = 1) { const m = EMOTE[name]; g.globalAlpha = a; m.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = m.c[ch]; g.fillRect(x + i * u, y + j * u, u, u); })); g.globalAlpha = 1; }
/** 아기 고양이 한 마리만. 잠깐 다른 털을 입혀 찍고 되돌린다. */
export function baby(canvas, coat, D) { const was = look.kit; look.kit = coat; const made = kitten({ m: 'idle', t: 0.3, h: 0.22 }, D * 1.12); if (made) { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(made.c, (canvas.width - made.res) >> 1, canvas.height - round(made.res * made.FOOT / made.BOX) - 3 * D); } look.kit = was; return !!made; }

export function render(canvas, scene, t, n = 0) {
  P = VIEWS[scene.room] ?? ROOM; try { return paint(canvas, scene, t, n); } finally { P = ROOM; }
}
/** 한 장을 그린다. 바탕을 아직 못 받았으면 false 를 돌려준다. */
function paint(canvas, scene, t, n) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d'), cam = typeof scene.cam === 'function' ? scene.cam(t) : scene.cam, { S, D, ox, oy } = frameOf(canvas, cam), queue = [], over = [];
  g.imageSmoothingEnabled = false; g.globalAlpha = 1; g.fillStyle = '#0f1117'; g.fillRect(0, 0, W, H); const back = VIEWS[scene.room] ? backdrop(scene.room) : scene.room === 2 && room2 ? room2 : room; if (!back) return false;
  g.drawImage(back, -ox, -oy, 768 * S, 472 * S); const { tint = null, rim = null, lamp } = scene.light ?? {};
  const put = (x, y, z) => { const [u, v] = at2(x, y, z); return [round(u * S) - ox, round(v * S) - oy]; }, add = (z, draw) => queue.push({ z, draw }), glows = [];
  const solids = [];
  /** 가구에 가려지는 그림. draw 는 받은 그림판에 화면의 자리 그대로 그린다. inside 는 그 이름의 속에서만 보인다. */
  const veil = (o, x0, y0, w0, h0, draw) => {
    const near = solids.filter((a) => a.u * S - ox < x0 + w0 && (a.u + a.w) * S - ox > x0 && a.v * S - oy < y0 + h0 && (a.v + a.h) * S - oy > y0); if (!near.length || w0 < 1 || h0 < 1) { if (!o.inside) draw(g); return; }
    veilPad ??= document.createElement('canvas'); if (veilPad.width < w0 || veilPad.height < h0) { veilPad.width = max(veilPad.width, w0); veilPad.height = max(veilPad.height, h0); }
    const q = veilPad.getContext('2d'); q.imageSmoothingEnabled = false; q.clearRect(0, 0, w0, h0); q.save(); q.translate(-x0, -y0); draw(q); q.restore(); const mine = standing(o);
    for (const a of near) {
      const i0 = clamp(floor((x0 + ox) / S) - a.u, 0, a.w), i1 = clamp(Math.ceil((x0 + w0 + ox) / S) - a.u, 0, a.w), j0 = clamp(floor((y0 + oy) / S) - a.v, 0, a.h), j1 = clamp(Math.ceil((y0 + h0 + oy) / S) - a.v, 0, a.h);
      if (o.inside && !a.tags.includes(o.inside)) continue;
      for (let j = j0; j < j1; j++) { const w = mine(a.v + j + 0.5); let from = -1; for (let i = i0; i <= i1; i++) { const at = j * a.w + i, hid = i < i1 && (o.inside ? a.tags[at] !== o.inside : a.depth[at] < w); if (hid && from < 0) from = i; else if (!hid && from >= 0) { q.clearRect((a.u + from) * S - ox - x0, (a.v + j) * S - oy - y0, (i - from) * S, S); from = -1; } } }
      if (o.inside) { const l = (a.u + i0) * S - ox - x0, r = (a.u + i1) * S - ox - x0, u = (a.v + j0) * S - oy - y0, d = (a.v + j1) * S - oy - y0; q.clearRect(0, 0, w0, u); q.clearRect(0, d, w0, h0); q.clearRect(0, 0, l, h0); q.clearRect(r, 0, w0, h0); }
    }
    g.drawImage(veilPad, 0, 0, w0, h0, x0, y0, w0, h0);
  };
  const poly = (pts, color, step = D) => { g.fillStyle = color; let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = min(y0, p[1]); y1 = max(y1, p[1]); } y0 = floor(y0 / step) * step; for (let y = y0; y < y1; y += step) { const yy = y + step / 2, xs = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] <= yy) === (b[1] <= yy)) continue; xs.push(a[0] + (yy - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } xs.sort((p, q) => p - q); for (let i = 0; i + 1 < xs.length; i += 2) { const a = round(xs[i] / step) * step, b = round(xs[i + 1] / step) * step; if (b > a) g.fillRect(a, y, b - a, step); } } };
  const shade = (x, z, long, short, turn = 0, y = 0, up = 0) => { const k = dotsAt(z), [sx, sy] = put(x, y, z), f = clamp(1 - up * 0.42, 0.35, 1), side = abs(sin(turn)), sw = lerp(short, long, side) * k * f, sh = lerp(short * 0.8, short * 0.55, side) * k * f, tall = Math.ceil(sh) * D, wide = round(sw) * D; veil({ y, z, lying: true }, sx - wide, sy - tall - D, wide * 2, tall * 2 + D, (q) => { q.fillStyle = 'rgba(18,10,16,.28)'; for (let j = -Math.ceil(sh); j <= sh; j++) { const half = round(sqrt(max(0, 1 - (j / sh) ** 2)) * sw); if (half) q.fillRect(sx - half * D, sy + (j - 1) * D, half * 2 * D, D); } }); };
  const bit = (name, px, py, k = D, turn = false, q = g) => { const b = BITS[name], w = b.d[0].length, h = b.d.length; b.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; q.fillStyle = b.c[ch]; q.fillRect(px + ((turn ? w - 1 - i : i) - (w >> 1)) * k, py + (j - h) * k, k, k); })); };
  const api = {
    g, S, D, W, H, t, put, add, poly, shade, bit, over: (fn) => over.push(fn), css: W / (canvas.clientWidth || W),
    /** 가구 한 벌(solid.js 의 stamp). 뒤의 그림은 점마다 가려진다. */
    solid(a) { solids.push(a); add(-1e9, () => g.drawImage(a.c, a.u * S - ox, a.v * S - oy, a.w * S, a.h * S)); }, veil,
    /** 바탕 그림의 점이 화면의 어디인지. */
    low: (u, v) => [round(u * S) - ox, round(v * S) - oy],
    cat(o) { add(o.z + (o.dz ?? 0), () => { const k = round(dotsAt(o.z, o.y ?? 0) * 20) / 20, s = catSprite({ tint, rim, ...o, k }), [x, y] = put(o.x, o.y ?? 0, o.z); if (o.shadow !== false) shade(o.x, o.z, ['walk', 'run', 'stand', 'stretch', 'wiggle', 'leap', 'belly', 'peek', 'dig', 'puff', 'eat', 'stink'].includes(o.m) ? 20 : 15, 11, (o.d ?? 0) * PI / 4, o.ground ?? (o.hop ? 0 : o.y ?? 0), (o.y ?? 0) - (o.ground ?? (o.hop ? 0 : o.y ?? 0))); const flip = o.flip ? -1 : 1; if (o.clip) { g.save(); g.beginPath(); g.rect(...o.clip(x, y)); g.clip(); } const top = y - s.oy * D + (o.dy ?? 0) * D; if (flip < 0) veil(o, x + (s.ox - s.w) * D, top, s.w * D, s.h * D, (q) => { q.save(); q.translate(x, 0); q.scale(-1, 1); q.drawImage(s.c, -s.ox * D, top, s.w * D, s.h * D); q.restore(); }); else veil(o, x - s.ox * D, top, s.w * D, s.h * D, (q) => q.drawImage(s.c, x - s.ox * D, top, s.w * D, s.h * D)); if (o.clip) g.restore(); if (scene.night || scene.glow) for (const at of s.glow) glows.push([x + ((at % s.w) - s.ox) * D, y + (floor(at / s.w) - s.oy + (o.dy ?? 0)) * D]); o.after?.(x, y, k); }); },
    tot(o) { add(o.z + (o.dz ?? 0), () => { const k = dotsAt(o.z, o.y ?? 0) * 0.94 * (o.size ?? 1), [x, y] = put(o.x, o.y ?? 0, o.z); if (o.shadow !== false) shade(o.x, o.z, 12, 11, 0, o.ground ?? (o.hop ? 0 : o.y ?? 0), (o.y ?? 0) - (o.ground ?? (o.hop ? 0 : o.y ?? 0))); const made = kitten({ lamp, ...o }, k * D); if (!made) return; const { res, FOOT, BOX } = made, c = tint && !lamp ? (kitPad = wash(made.c, res, res, tint, kitPad ?? undefined)) : made.c; if (o.clip) { g.save(); g.beginPath(); g.rect(...o.clip(x, y)); g.clip(); } const left = x - round(res / 2) + (o.dx ?? 0) * D, top = y - round(res * FOOT / BOX) + (o.dy ?? 0) * D; veil(o, left, top, res, res, (q) => q.drawImage(c, left, top)); if (o.clip) g.restore(); }); },
    person(o) { add(o.z + (o.dz ?? 0), () => { if (!people) return; const k = max(1, round(S * dotsAt(o.z))), f = o.walk ? [0, 1, 0, 2][floor((o.t ?? t) * 7) % 4] : 0, col = { D: 0, U: 3, L: 6, R: 9 }[o.d ?? 'D'] + f, [x, y] = put(o.x, o.y ?? 0, o.z), h = o.cut ?? 48; if (o.shadow !== false) shade(o.x, o.z, 14, 13, 0); const left = x - 16 * k + (o.dx ?? 0) * D, top = y - 47 * k + (o.dy ?? 0) * D; g.globalAlpha = o.alpha ?? 1; veil(o, left, top, 32 * k, h * k, (q) => q.drawImage(washSheet(o.tint ?? tint), col * 32, (o.p ?? 0) * 48, 32, h, left, top, 32 * k, h * k)); g.globalAlpha = 1; }); },
    desk(z = 4) { add(z, () => { if (desks) g.drawImage(desks, -ox, -oy, 768 * S, 472 * S); }); },
    /** 선 사람의 정수리가 발에서 몇 점 위인지. */
    crown: (z) => 41 * max(1, round(S * dotsAt(z))) / D,
    chair(z = 7.4) { add(z, () => { if (chairs) g.drawImage(chairs, -ox, -oy, 768 * S, 472 * S); }); },
    thing(name, x, y, z, o = {}) { add(z + (o.dz ?? 0), () => { const [px, py] = put(x, y, z); if (o.shadow) shade(x, z, 7 * (o.k ?? 1), 6 * (o.k ?? 1), 0); const u = D * (o.k ?? 1), b = BITS[name].d, w = b[0].length; veil({ y, z, lead: 0.1, ...o }, px - (w >> 1) * u, py - b.length * u, w * u, b.length * u, (q) => bit(name, px, py, u, o.turn, q)); }); },
    emote(kind, x, y, z, k, dx = 0) { if (k <= 0 || k >= 1) return; over.push(() => { const m = EMOTE[kind], [px, py] = put(x, y, z), u = 2 * D, hx = px + round(dx * 24 + (kind === 'z' ? k * 9 : 0) + sin(k * 9 + dx * 9) * 1.4) * D, hy = py - round(k * 20) * D; g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : min(1, k * 10); m.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = m.c[ch]; g.fillRect(hx + (i - (row.length >> 1)) * u, hy + (j - m.d.length) * u, u, u); })); g.globalAlpha = 1; }); },
    say(x, y, z, text, o = {}) { if (!text) return; over.push(() => { const size = o.size ? round(o.size * api.css) : max(round(12.5 * api.css), round(W * 0.036)), [px, py] = put(x, y, z); g.font = `600 ${size}px ${FONT}`; g.textBaseline = 'middle'; const tw = Math.ceil(g.measureText(text).width), pad = round(size * 0.62), w = ceilTo(tw + pad * 2, D), h = ceilTo(size * 1.9, D), side = !!o.side, bx = side ? round(px - w - D * 4) : clamp(round(px - w / 2), D * 3, W - w - D * 3), by = side ? round(py - h / 2) : max(D * 3, py - h - D * 4); g.fillStyle = o.ink ?? '#2b2130'; g.fillRect(bx + D, by - D, w - 2 * D, h + 2 * D); g.fillRect(bx - D, by + D, w + 2 * D, h - 2 * D); g.fillRect(bx, by, w, h); g.fillStyle = o.fill ?? '#fffaf0'; g.fillRect(bx + D, by, w - 2 * D, h); g.fillRect(bx, by + D, w, h - 2 * D); const tx = clamp(px, bx + 4 * D, bx + w - 4 * D), ty = by + ceilTo(h / 2, D), tail = (a, b, c, d) => g.fillRect(...(side ? [bx + w + b, ty + a, d, c] : [tx + a, by + h + b, c, d])); g.fillStyle = o.ink ?? '#2b2130'; tail(-2 * D, 0, 4 * D, 2 * D); tail(-D, 2 * D, 2 * D, D); g.fillStyle = o.fill ?? '#fffaf0'; tail(-D, -D, 2 * D, 2 * D); g.fillStyle = o.ink ?? '#2b2130'; g.fillText(text, bx + round((w - tw) / 2), by + h / 2 + size * 0.04); }); },
    /** 그림 한 장(확대해 쓸 때). */
    sprite: (o) => catSprite(o),
    /** 캐릭터의 얼굴 조각. */
    face(p, x, y, size) { if (people) g.drawImage(people, 4, p * 48 + 1, 24, 24, x, y, size, size); },
    icon(name, cx, cy, u, a = 1) { const m = EMOTE[name], w = m.d[0].length, h = m.d.length; g.globalAlpha = a; m.d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = m.c[ch]; g.fillRect(cx + round((i - w / 2) * u), cy + round((j - h / 2) * u), u, u); })); g.globalAlpha = 1; },
    /** 점으로 긋는 줄. */
    bar(a, b, w, color) { const n = max(abs(b[0] - a[0]), abs(b[1] - a[1])) / D; g.fillStyle = color; for (let i = 0; i <= n; i++) g.fillRect(round((a[0] + (b[0] - a[0]) * i / n) / D) * D, round((a[1] + (b[1] - a[1]) * i / n) / D) * D, w * D, w * D); },
    /** 다른 사람이 누르는 손가락. */
    pointer(x, y, z, down, color) { over.push(() => { const [a, b0] = put(x, y, z), u = 2 * D, b = b0 + (down ? 0 : 3 * D), d = ['o.......', 'oo......', 'oao.....', 'oaao....', 'oaaao...', 'oaaaao..', 'oaaaaao.', 'oaaaoooo', 'oaoaao..', 'oo.oaao.', 'o...oao.', '.....o..']; if (down) { g.fillStyle = color; for (const [i, j] of [[-3, -1], [-1, -3], [2, -3], [-3, 2]]) g.fillRect(a + i * u, b + j * u, u, u); } d.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '.') return; g.fillStyle = ch === 'o' ? '#1b1424' : color; g.fillRect(a + i * u, b + j * u, u, u); })); }); },
    /** 왼쪽 위의 표지(요일 · 시각). */
    tag(text) { over.push(() => { const size = max(round(12 * api.css), round(W * 0.034)); g.font = `600 ${size}px ${FONT}`; g.textBaseline = 'middle'; const tw = Math.ceil(g.measureText(text).width), pad = round(size * 0.6), h = ceilTo(size * 1.8, D), x = 4 * D, y = 4 * D; g.fillStyle = 'rgba(15,17,23,.82)'; g.fillRect(x, y, ceilTo(tw + pad * 2, D), h); g.fillStyle = '#e8e8ee'; g.fillText(text, x + pad, y + h / 2 + size * 0.04); }); },
  };
  scene.play(api, t, n); queue.sort((a, b) => a.z - b.z).forEach((q) => q.draw());
  if (scene.night) { const lit = typeof scene.night === 'function' ? scene.night(t) : 1; nightPad ??= nightGlow([5]); g.save(); g.globalCompositeOperation = 'multiply'; if (lit) g.drawImage(nightPad, -ox, -oy, 768 * S, 472 * S); else { g.fillStyle = '#141830'; g.fillRect(0, 0, W, H); } g.restore(); }
  g.fillStyle = '#c8ff9a'; for (const [x, y] of glows) g.fillRect(x, y, D, D);
  over.forEach((fn) => fn()); return true;
}
const ceilTo = (v, s) => Math.ceil(v / s) * s;
export { clamp, lerp };
