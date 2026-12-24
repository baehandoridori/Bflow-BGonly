// 일회용 시안 — 로우폴리 아기 고양이. 면이 몇 개 안 되는 몸에, 직접 그린 '사진 같은' 털 그림을 입힌다. 1 = 한 점(한 칸의 64분의 1).
const { PI, sin, cos, abs, max, min, floor, hypot, atan2, round } = Math, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], css = (c, a = 1) => `rgba(${round(c[0])},${round(c[1])},${round(c[2])},${a})`;

export const KIT_COATS = {
  tux: { name: '턱시도', back: [30, 26, 28], deep: [12, 10, 12], warm: [74, 52, 40], pale: [246, 240, 234], iris: [[44, 50, 70], [20, 22, 34]], nose: [236, 150, 146], patch: [112, 84, 68] },
  tabby: { name: '고등어', back: [142, 122, 102], deep: [58, 48, 42], warm: [186, 158, 128], pale: [240, 230, 216], iris: [[166, 178, 84], [84, 96, 40]], nose: [206, 124, 112], patch: [214, 198, 176] },
  cheese: { name: '치즈', back: [214, 142, 76], deep: [152, 84, 38], warm: [238, 182, 120], pale: [252, 240, 224], iris: [[150, 172, 88], [76, 94, 42]], nose: [234, 140, 132], patch: [250, 226, 196] },
};

/** 털을 가닥가닥 그려 사진 같은 얼굴 · 몸 · 등 그림을 만든다(한 장 512). shut 이면 눈을 감은 얼굴이고, 눈 말고는 뜬 얼굴과 한 점도 다르지 않다. */
export function paintFur(coat, make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, shut = false) {
  const c = make(512, 512), g = c.getContext('2d'), rnd = seeded(7), S = 256;
  const jitter = (col, k) => { const d = (rnd() - 0.5) * k; return [clamp(col[0] + d, 0, 255), clamp(col[1] + d, 0, 255), clamp(col[2] + d * 0.92, 0, 255)]; };
  const strand = (x, y, a, l, col, w, al) => { g.strokeStyle = css(col, al); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + cos(a) * l * 0.5 + (rnd() - 0.5) * 2, y + sin(a) * l * 0.5 + (rnd() - 0.5) * 2, x + cos(a + (rnd() - 0.5) * 0.3) * l, y + sin(a + (rnd() - 0.5) * 0.3) * l); g.stroke(); };
  const soft = (x, y, rx, ry, col, al, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, css(col, al)); q.addColorStop(0.55, css(col, al * 0.72)); q.addColorStop(1, css(col, 0)); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore(); };
  const tux = coat.name === '턱시도';

  // ─── 얼굴(왼쪽 위): 코가 (128, 168), 눈이 (±44, 128) ───
  const NX = 128, NY = 172, EX = 43, EYE = 130;
  const faceColor = (x, y) => {
    const dx = abs(x - NX), up = NY - y;
    if (tux) { const round2 = 58 * Math.sqrt(max(0, 1 - ((y - 190) / 46) ** 2)), blaze = max(up > 0 && up < 118 ? 8 + max(0, 92 - up) * 0.2 + max(0, 34 - up) * 0.5 : 0, round2); if (dx < blaze) return mix(coat.pale, [226, 196, 184], clamp(dx / blaze, 0, 1) ** 2 * 0.7); const near = clamp(1 - (dx - blaze) / 26, 0, 1); return mix(coat.back, coat.warm, near * 0.62); }
    // 줄무늬: 이마의 M, 눈꼬리에서 뺨으로 두 줄.
    let k = 0; if (up > 58) k = max(k, 0.9 * clamp(1 - abs(((dx + (up - 58) * 0.12) % 22) - 11) / 6, 0, 1)); if (dx > 58) k = max(k, 0.85 * clamp(1 - abs((((up + 40 + (dx - 58) * 0.35) % 26) + 26) % 26 - 13) / 5, 0, 1));
    const muzzle = clamp(1 - hypot(dx / 46, (y - 196) / 36), 0, 1), ring = clamp(1 - abs(hypot((dx - EX) / 1.05, y - EYE) - 31) / 8, 0, 1);
    return mix(mix(mix(coat.back, coat.warm, clamp(1 - dx / 90, 0, 1) * 0.7), coat.deep, k * 0.78), coat.pale, max(clamp(muzzle * 2.4, 0, 1), ring * 0.55));
  };
  g.save(); g.beginPath(); g.rect(0, 0, S, S); g.clip();
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { g.fillStyle = css(faceColor(x + 2, y + 2)); g.fillRect(x, y, 5, 5); }
  // 귀 안쪽
  for (const s of [1, -1]) { soft(NX + s * 88, 36, 20, 30, [226, 158, 150], 0.9, s * 0.5); soft(NX + s * 84, 48, 10, 18, [160, 96, 92], 0.5, s * 0.5); }
  for (let i = 0; i < 11500; i++) { const x = rnd() * S, y = rnd() * S, a = atan2(y - NY + (y < NY ? -14 : 8), (x - NX) * (y < NY ? 0.72 : 1.05)) , col = jitter(faceColor(x, y), tux ? 40 : 52); strand(x, y, a, 5 + rnd() * 11, col, 0.6 + rnd() * 1.1, 0.34 + rnd() * 0.4); }
  for (const s of [1, -1]) for (let i = 0; i < 34; i++) strand(NX + s * (66 + rnd() * 24), 66 + rnd() * 8, -PI / 2 + s * (0.3 + rnd() * 0.5), 20 + rnd() * 20, jitter(coat.pale, 20), 0.9, 0.55);
  /** 감은 눈: 눈두덩의 털은 그대로 보이고, 아래로 휜 줄 하나만 남는다. */
  const lidded = (x, y, s) => {
    const line = (w, col, a, dy = 0) => { g.strokeStyle = css(col, a); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s * 21, y + 3 + dy); g.quadraticCurveTo(x + s * 1, y + 21 + dy, x + s * 23, y + 1 + dy); g.stroke(); };
    soft(x, y - 2, 27, 19, mix(coat.warm, coat.pale, 0.16), 0.42); soft(x, y + 14, 24, 9, [10, 6, 6], 0.7);
    line(8, [10, 6, 6], 0.95); line(4.4, mix(coat.warm, coat.pale, 0.62), 1, 1.4);
  };
  // 눈
  for (const s of [1, -1]) {
    const x = NX + s * EX, y = EYE, R = 24;
    if (shut) { for (let i = 0; i < 140; i++) rnd(); lidded(x, y, s); continue; }
    soft(x, y + 2, R * 1.5, R * 1.4, [16, 10, 10], 0.75); g.save(); g.beginPath(); g.ellipse(x, y, R, R * 0.98, s * 0.12, 0, TAU); g.clip();
    const q = g.createRadialGradient(x, y + 6, 4, x, y, R); q.addColorStop(0, css(mix(coat.iris[0], [255, 255, 255], 0.15))); q.addColorStop(0.7, css(coat.iris[0])); q.addColorStop(1, css(coat.iris[1])); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
    for (let i = 0; i < 70; i++) { const a = rnd() * TAU; g.strokeStyle = css(rnd() < 0.5 ? mix(coat.iris[0], [255, 255, 255], 0.3) : coat.iris[1], 0.35); g.lineWidth = 0.8; g.beginPath(); g.moveTo(x + cos(a) * 12, y + sin(a) * 12); g.lineTo(x + cos(a) * R, y + sin(a) * R); g.stroke(); }
    soft(x, y, R * 0.82, R * 0.86, [6, 5, 8], 1); g.fillStyle = css([6, 5, 8]); g.beginPath(); g.ellipse(x, y, R * 0.62, R * 0.68, 0, 0, TAU); g.fill();
    // 눈에 비친 창
    soft(x, y + R * 0.62, R * 0.62, R * 0.26, [150, 176, 214], 0.5); soft(x - 8, y - 9, 8, 7, [255, 255, 255], 1); g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.ellipse(x - 8, y - 9, 4.6, 5.2, 0.3, 0, TAU); g.fill(); g.beginPath(); g.arc(x + 8, y + 9, 2, 0, TAU); g.fill();
    const lid = g.createLinearGradient(0, y - R, 0, y - R * 0.2); lid.addColorStop(0, 'rgba(8,4,4,.85)'); lid.addColorStop(1, 'rgba(8,4,4,0)'); g.fillStyle = lid; g.fillRect(x - R, y - R, R * 2, R); g.restore();
    g.strokeStyle = 'rgba(14,8,8,.9)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, R, R * 0.98, s * 0.12, 0, TAU); g.stroke(); soft(x - s * 23, y + 13, 6, 5, [226, 156, 148], 0.75);
  }
  // 코 · 입
  soft(NX, NY + 2, 20, 15, mix(coat.nose, coat.pale, 0.35), 0.9); g.fillStyle = css(coat.nose); g.beginPath(); g.moveTo(NX - 12, NY - 6); g.quadraticCurveTo(NX, NY - 11, NX + 12, NY - 6); g.quadraticCurveTo(NX + 7, NY + 6, NX, NY + 9); g.quadraticCurveTo(NX - 7, NY + 6, NX - 12, NY - 6); g.fill();
  soft(NX, NY - 5, 8, 3, [255, 226, 220], 0.75); soft(NX - 6, NY + 1, 3.4, 2.4, [120, 56, 56], 0.8); soft(NX + 6, NY + 1, 3.4, 2.4, [120, 56, 56], 0.8);
  g.strokeStyle = 'rgba(110,62,60,.75)'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(NX, NY + 9); g.lineTo(NX, NY + 17); g.moveTo(NX, NY + 17); g.quadraticCurveTo(NX - 9, NY + 27, NX - 20, NY + 20); g.moveTo(NX, NY + 17); g.quadraticCurveTo(NX + 9, NY + 27, NX + 20, NY + 20); g.stroke();
  for (const s of [1, -1]) { for (let i = 0; i < 9; i++) soft(NX + s * (16 + (i % 3) * 7), NY + 6 + floor(i / 3) * 5, 1.5, 1.5, [70, 46, 44], 0.55); for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(NX + s * 18, NY + 6 + i * 2.4); g.quadraticCurveTo(NX + s * 60, NY - 4 + i * 6, NX + s * 104, NY - 14 + i * 14); g.stroke(); } }
  g.restore();

  // ─── 몸 앞(오른쪽 위) · 등(왼쪽 아래) · 발(오른쪽 아래) ───
  const plain = (x0, y0, w, h, color, n, dir = PI / 2) => { g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { g.fillStyle = css(color(x, y)); g.fillRect(x0 + x, y0 + y, 5, 5); } for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h; strand(x0 + x, y0 + y, dir + (rnd() - 0.5) * 0.7, 7 + rnd() * 13, jitter(color(x, y), 44), 0.7 + rnd() * 1.2, 0.3 + rnd() * 0.4); } g.restore(); };
  const stripes = (x, y) => (tux ? coat.back : mix(coat.back, coat.deep, 0.75 * clamp(1 - abs(((y + sin(x * 0.03) * 7) % 38) - 19) / 8, 0, 1)));
  plain(S, 0, S, S, (x, y) => { const d = hypot((x - 128) / (tux ? 40 : 58), (y - (tux ? 160 : 110)) / (tux ? 58 : 120)); return mix(stripes(x, y), coat.patch, clamp((1.08 - d) * 3, 0, 1) * (tux ? 0.85 : 1)); }, 6500);
  plain(0, S, S, S, (x, y) => stripes(x, y), 6500);
  plain(S, S, 128, 128, () => coat.pale, 1300);
  plain(S + 128, S, 128, 128, (x, y) => mix(stripes(x, y), coat.back, 0.5), 1300);
  return c;
}

/** 면을 하나씩 모아 도형을 만든다(면마다 점을 따로 둬 각이 살아 있다). */
function mesh(THREE, faces) {
  const pos = [], uv = []; for (const f of faces) for (let i = 1; i + 1 < f.length; i++) for (const p of [f[0], f[i], f[i + 1]]) { pos.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const inFace = ([x, y, z]) => [x, y, z, 0.25 + x / 33 * 0.5, 0.75 + (y - 3.2) / 33 * 0.5], inBody = ([x, y, z]) => [x, y, z, 0.75 + x / 24 * 0.5, 0.52 + y / 19 * 0.46], inBack = ([x, y, z]) => [x, y, z, 0.25 + (x + z * 0.6) / 40 * 0.5, 0.25 + (y % 30) / 34 * 0.42 - 0.05], inPaw = ([x, y, z]) => [x, y, z, 0.56 + (x % 4) / 60, 0.44 + z / 90], inArm = ([x, y, z]) => [x, y, z, 0.86 + z / 80, 0.36 + y / 160];

function headFaces() {
  const half = (list) => list.map(([x, y]) => [x, y]), ring = (list, z, zs = []) => { const r = half(list), out = []; r.forEach(([x, y], i) => out.push([x, y, z + (zs[i] ?? 0)])); for (let i = r.length - 2; i > 0; i--) out.push([-r[i][0], r[i][1], z + (zs[i] ?? 0)]); return out; };
  const R1 = ring([[0, 3.6], [4.4, 3.8], [7, 1.6], [6.6, -2.4], [4, -5.8], [0, -6.8]], 10.6, [-0.6, -0.8, -1.2, -0.6, 0.2, 0.4]);
  const R2 = ring([[0, 9.2], [6, 9.4], [11.4, 5], [12, -1.6], [7.8, -8], [0, -9.8]], 6.6, [-0.4, -0.6, -1, -0.6, 0, 0]);
  const R3 = ring([[0, 12], [6.4, 12], [13.6, 6.4], [14.4, -1.4], [9, -8.6], [0, -10.6]], -0.6);
  const R4 = ring([[0, 9.6], [5.4, 9.2], [9.6, 4.6], [10, -1.4], [6.4, -6.8], [0, -8]], -8.4);
  const faces = [], n = R1.length, tip = [0, -1.9, 12.2], back = [0, 1, -11.4];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; faces.push([tip, R1[j], R1[i]].map(inFace), [R1[i], R1[j], R2[j], R2[i]].map(inFace), [R2[i], R2[j], R3[j], R3[i]].map(inFace), [R3[i], R3[j], R4[j], R4[i]].map(inBack), [R4[i], R4[j], back].map(inBack));
  }
  return faces;
}
function earFaces(s) {
  const a = [1.6 * s, 12.4, 1.4], b = [14 * s, 3.6, 1.4], c = [8.4 * s, 9.6, -5.2], t = [16.4 * s, 15.6, -0.6]; const flip = (f) => (s > 0 ? f : f.slice().reverse());
  return [flip([a, b, t]).map(inFace), flip([b, c, t]).map(inBack), flip([c, a, t]).map(inBack)];
}
function tube(rings, uv, caps = [true, true]) { const faces = [], n = rings[0].length; for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]].map((p) => uv(p))); } if (caps[0]) faces.push(rings[0].slice().reverse().map((p) => uv(p))); if (caps[1]) faces.push(rings[rings.length - 1].map((p) => uv(p))); return faces; }
const loop = (n, rx, rz, y, turn = 0, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => { const a = -i / n * TAU + turn; return [cx + sin(a) * rx, y, cz + cos(a) * rz]; });

export function makeKitten(THREE, id = 'tux') {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), mats = [];
  const wrap = (image) => { const texture = new THREE.CanvasTexture(image); texture.colorSpace = THREE.SRGBColorSpace; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter; texture.anisotropy = 4; return texture; };
  let coat = id, texture = wrap(paintFur(KIT_COATS[id])), asleep = null;
  const mat = new THREE.MeshLambertMaterial({ map: texture, flatShading: true, side: THREE.DoubleSide }); mats.push(mat);
  const add = (parent, faces, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(mesh(THREE, faces), mat), g = new THREE.Group(); g.position.set(x, y, z); g.add(m); parent.add(g); return g; };
  // 몸: 아래가 넓은 육각 자루.
  const rings = [loop(7, 7.4, 6.6, 0.8), loop(7, 9.4, 8.2, 4.4), loop(7, 7.8, 6.8, 11), loop(7, 5, 4.8, 16.6)], frontOr = (p) => (p[2] > -1.4 ? inBody(p) : inBack(p));
  const bodyMesh = tube(rings, (p) => p).map((f) => { const z = f.reduce((q, p) => q + p[2], 0) / f.length; return f.map((p) => (z > 0.6 ? inBody(p) : inBack(p))); }); void frontOr; add(body, bodyMesh);
  const limb = (n, list, uv) => tube(list.map(([rx, rz, y, cx, cz]) => loop(n, rx, rz, y, 0.4, cx ?? 0, cz ?? 0)), uv);
  const arm = [1, -1].map((s) => add(body, limb(4, [[1.9, 2.4, -10.4, s * 1.2, 1.4], [2.3, 2.6, -5, s * 1.4, 0.6], [2, 2.4, 0.6, 0, 0]], inArm), s * 6.4, 13.6, 0.8));
  const foot = [1, -1].map((s) => add(body, tube([loop(5, 2.9, 4.4, 0, 0.3), loop(5, 2.6, 3.9, 2.4, 0.3, 0, -0.3), loop(5, 1.7, 2.2, 3.8, 0.3, 0, -0.9)], inPaw), s * 4.8, 0, 6.4));
  const tail = []; { let parent = body, y = 3.4, z = -7.2; for (let i = 0; i < 4; i++) { const seg = add(parent, limb(4, [[1.7 - i * 0.22, 1.7 - i * 0.22, 0], [1.5 - i * 0.22, 1.5 - i * 0.22, 5.6]], i === 3 ? inPaw : inArm), 0, y, z); parent = seg; y = 5.4; z = 0; tail.push(seg); } tail[0].rotation.x = -1.9; }
  head.position.set(0, 23.4, 0.8); add(head, headFaces()); const ears = [1, -1].map((s) => add(head, earFaces(s))); body.add(head); root.add(body);
  return {
    root, body, head, arm, foot, tail, ears, mat,
    setCoat(next) { coat = next; texture.image = paintFur(KIT_COATS[next]); texture.needsUpdate = true; asleep?.dispose(); asleep = null; mat.map = texture; },
    /** 눈을 감기고 뜨게 한다. 감은 얼굴은 처음 감을 때 한 번 그린다. */
    setEyes(shut) { if (shut) asleep ??= wrap(paintFur(KIT_COATS[coat], undefined, true)); mat.map = shut ? asleep : texture; },
  };
}

/** 몸짓. 일부러 뻣뻣하고 엉뚱하게: 태엽 인형처럼 뒤뚱, 갑자기 갸웃, 통째로 픽. */
export function poseKitten(k, mode, t, o = {}) {
  const { body, head, arm, foot, tail, root } = k; body.position.set(0, 0, 0); body.rotation.set(0, 0, 0); body.scale.set(1, 1, 1); head.rotation.set(o.pitch ?? 0, o.yaw ?? 0, 0); head.position.set(0, 23.4, 0.8); root.rotation.z = 0; root.rotation.x = 0; root.position.x = 0;
  arm.forEach((a, i) => { const s = i ? -1 : 1; a.rotation.set(-0.12, 0, s * 0.16); }); foot.forEach((f, i) => { f.position.set((i ? -1 : 1) * 4.8, 0, 6.4); f.rotation.set(0, (i ? -1 : 1) * 0.16, 0); });
  tail.forEach((s, i) => { s.rotation.set(i ? 0.34 : -1.75, 0, i ? sin(t * 2.4 - i * 0.7) * 0.34 : sin(t * 2.4) * 0.3); });
  const breath = sin(t * 2.3) * 0.016; body.scale.set(1 - breath * 0.5, 1 + breath, 1 - breath * 0.5);
  if (mode === 'idle') { const c = (t % 5.4) / 5.4, tilt = c > 0.42 && c < 0.78 ? ease(clamp((c - 0.42) / 0.035, 0, 1)) * (1 - ease(clamp((c - 0.74) / 0.04, 0, 1))) : 0; head.rotation.z = tilt * 0.46 * (floor(t / 5.4) % 2 ? -1 : 1); head.position.x = -tilt * 1.6 * (floor(t / 5.4) % 2 ? -1 : 1); }
  if (mode === 'walk') { const c = t * 3.4 * TAU / 2, s = sin(c); body.rotation.z = s * 0.2; body.position.y = abs(cos(c)) * 2.2; head.rotation.z = -s * 0.26; head.rotation.y += s * 0.08; arm[0].rotation.z = 0.3 + abs(s) * 0.5; arm[1].rotation.z = -0.3 - abs(s) * 0.5; foot[0].position.y = max(0, s) * 3; foot[1].position.y = max(0, -s) * 3; foot[0].position.z = 6.4 + cos(c) * 3; foot[1].position.z = 6.4 - cos(c) * 3; }
  if (mode === 'spin') { body.position.y = 1 + abs(sin(t * 16)) * 1.2; arm[0].rotation.z = 1.25; arm[1].rotation.z = -1.25; head.rotation.z = sin(t * 9) * 0.1; tail.forEach((s, i) => { if (i) s.rotation.set(0.05, 0, 0.3); }); }
  if (mode === 'flop') { const f = clamp(t / 0.26, 0, 1), down = f * f, b = t > 0.26 && t < 0.62 ? sin((t - 0.26) / 0.36 * PI) * 0.14 : 0, up = ease(clamp((t - (o.hold ?? 2.4)) / 0.3, 0, 1)); const a = (down - b) * (1 - up), w = o.side ?? 1; root.rotation.z = -a * w * (PI / 2 - 0.12); root.position.x = -a * w * 13; if (t > 1 && up === 0 && !o.sound) { foot[0].rotation.x = sin(t * 7) * 0.4 * (t % 1.6 < 0.7 ? 1 : 0); arm[0].rotation.z = 0.16 + (t % 1.6 < 0.7 ? abs(sin(t * 7)) * 0.4 : 0); } }
  if (mode === 'held') { arm[0].rotation.set(-1.3, 0, 0.5); arm[1].rotation.set(-1.3, 0, -0.5); foot.forEach((f, i) => { f.position.y = -3.4 + sin(t * 4 + i * 2) * 0.8; f.rotation.x = 0.9; f.position.z = 4.6; }); body.scale.y = 1.12; head.rotation.x = -0.05; body.rotation.z = sin(t * 2.2) * 0.08; tail[0].rotation.x = -2.6; }
  if (mode === 'pet') { const s = sin(t * 8); head.rotation.z = s * 0.16; head.rotation.x = -0.18; body.scale.y = 0.95; arm[0].rotation.z = 0.4; arm[1].rotation.z = -0.4; }
  if (mode === 'jump') { const c = clamp(o.k ?? 0, 0, 1); body.scale.set(1 - sin(c * PI) * 0.08, 1 + sin(c * PI) * 0.16, 1 - sin(c * PI) * 0.08); arm[0].rotation.z = 1.6; arm[1].rotation.z = -1.6; }
}
