// 일회용 시안 — 같은 뼈대를 "손으로 찍은 도트 그림"처럼 그린다. 방향은 여덟, 색은 바탕과 그늘 두 단, 테두리는 한 색, 움직임은 1초에 열 장.
import { V, clamp, lerp, rasterCat, buildCat, viewOf, COATS } from './kit.js';

const { PI, abs, round, max, min, sin, cos, hypot, sign } = Math, TAU = PI * 2;
/** 여덟 방향의 그림 각도: 옆모습은 살짝 앞을 보게 둔다. */
export const YAWS = [0, 0.7, 1.36, 2.42, PI, -2.42, -1.36, -0.7];
export const dirOf = (yaw) => ((round(yaw / (PI / 4)) % 8) + 8) % 8;
/** 옆으로 걸을 때도 얼굴은 보는 사람 쪽으로 조금 돌린다(도트 게임의 옛 약속). */
const FACE = [0, -0.16, -0.76, -0.5, 0, 0.5, 0.76, 0.16];
export const FLAT_PITCH = 0.3;

/** 머리 · 몸을 화면의 한 점 단위로 옮긴다 → 머리는 늘 같은 그림이 통째로 움직인다. */
export function snapPose(pose, view, scale = 1) {
  const stick = (p) => { const q = V.mul(view.dir(p), scale), d = [round(q[0]) - q[0], round(q[1]) - q[1], 0]; return V.add(p, V.mul(view.back(d), 1 / scale)); };
  const move = (from, to) => V.sub(to, from), head = stick(pose.head), hip = stick(pose.hip), chest = stick(pose.chest), dh = move(pose.hip, hip), dc = move(pose.chest, chest);
  const leg = (l, d) => ({ ...l, root: V.add(l.root, d), foot: stick(l.foot) });
  return { ...pose, head, hip, chest, belly: stick(pose.belly), tail: pose.tail.map((p, i) => V.add(p, V.mul(dh, 1 - i / pose.tail.length))), thighs: pose.thighs.map((t) => ({ ...t, c: V.add(t.c, dh) })), fl: leg(pose.fl, dc), fr: leg(pose.fr, dc), bl: leg(pose.bl, dh), br: leg(pose.br, dh) };
}
const step = (v, by) => round(v / by) * by;

const BASE = 'base', MARK = 'mark', WHITE = 'white', PINK = 'pink', DARK = 'dark';
/** 무늬: 몇 개 안 되는 굵은 줄만 또박또박. */
function markOf(coat, o, model, p, n) {
  const tag = o.part, tabby = coat.pattern === 'tabby', calico = coat.pattern === 'calico';
  if (tag === 'ear') { const e = o.ear, d = V.sub(p, e.c), v = V.dot(d, e.m[1]) / e.h, s = V.dot(d, e.m[2]) / e.w, u = V.dot(n, e.m[0]); if (u > 0.2 && v > 0.1 && abs(s) < 0.62 * (1 - v) && v < 0.7) return PINK; return calico ? (o.side > 0 ? MARK : DARK) : BASE; }
  if (tag === 'head' || tag === 'cheek' || tag === 'chin') {
    const { c, m, r } = model.head, d = V.sub(p, c), f = V.dot(d, m[0]) / r[0], u = V.dot(d, m[1]) / r[1], s = V.dot(d, m[2]) / r[2], a = abs(s);
    if (coat.bib && f > 0.1 && (a / 0.5) ** 2 + ((u + 0.42) / 0.36) ** 2 < 1) return WHITE;
    if (coat.bib && tag === 'chin') return WHITE;
    if (coat.blaze && f > 0.05 && a < 0.075 + max(0, 0.62 - u) * 0.26) return WHITE;
    if (tabby) { if (u > 0.5 && a < 0.085) return MARK; if (u > 0.56 && a > 0.26 && a < 0.42) return MARK; if (a > 0.82 && f < 0.5 && ((u > -0.02 && u < 0.14) || (u > -0.4 && u < -0.24))) return MARK; }
    if (calico) { if (s > 0.16 && u > 0) return MARK; if (s < -0.2 && u > 0.06) return DARK; }
    return BASE;
  }
  if (tag === 'muzzle') return coat.bib ? WHITE : BASE;
  if (tag === 'tail') { const ab = V.sub(o.b, o.a), t = o.t0 + (o.t1 - o.t0) * clamp(V.dot(V.sub(p, o.a), ab) / (V.dot(ab, ab) || 1), 0, 1); if (tabby) return t > 0.86 || (t > 0.24 && t < 0.36) || (t > 0.54 && t < 0.66) ? MARK : BASE; if (calico) return t > 0.7 ? DARK : t > 0.36 && t < 0.56 ? MARK : BASE; return coat.blaze && t > 0.86 ? WHITE : BASE; }
  if (tag === 'paw') return coat.socks ? WHITE : BASE;
  if (tag === 'leg') { const ab = V.sub(o.b, o.a), t = clamp(V.dot(V.sub(p, o.a), ab) / (V.dot(ab, ab) || 1), 0, 1); if (coat.socks && t > 0.72) return WHITE; if (tabby && t > 0.34 && t < 0.5) return MARK; return calico && o.hind && o.side > 0 ? MARK : BASE; }
  if (tag === 'thigh') { if (tabby) { const d = V.sub(p, o.c), k = V.dot(d, V.norm([0.5, 0.86, 0])); return (k > 1.2 && k < 3) ? MARK : BASE; } return calico && o.side > 0 ? MARK : BASE; }
  const { spine } = model; let best = 1e9, t = 0, near = spine[0], dir = [1, 0, 0];
  for (let i = 0; i + 1 < spine.length; i++) { const a = spine[i], ab = V.sub(spine[i + 1], a), h = clamp(V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1), i === 0 ? -0.6 : 0, i + 2 === spine.length ? 1.6 : 1), q = V.add(a, V.mul(ab, h)), d = V.len(V.sub(p, q)); if (d < best) { best = d; t = (i + h) / (spine.length - 1); near = q; dir = V.norm(ab); } }
  const up = V.norm(V.sub(model.up, V.mul(dir, V.dot(model.up, dir)))), side = V.cross(dir, up), off = V.norm(V.sub(p, near)), belly = Math.acos(clamp(V.dot(off, up), -1, 1)) / PI, lr = V.dot(off, side);
  if (coat.bib && !(t <= 0 && V.dot(V.norm(V.sub(p, spine[0])), dir) < -0.35) && (belly > 0.72 || (t > 0.78 && belly > 0.52))) return WHITE;
  if (tabby && belly < 0.44) for (const at of [0.06, 0.32, 0.58, 0.84]) if (abs(t - at) < 0.055 * (1.25 - belly)) return MARK;
  if (calico) { if (t < 0.4 && belly < 0.62 && lr > -0.35) return MARK; if (t > 0.52 && t < 0.86 && belly < 0.5 && lr < 0.45) return DARK; }
  return BASE;
}

/** 두 단 칠하기: 바탕과 그늘. 그늘은 살의 아랫면과 머리 바로 밑, 먼 쪽 다리에만 둔다. */
export function paintFlat(g, coat, { eyes = 'round' } = {}) {
  const { w, h, depth, own, nx, ny, nz, prims, view, model, scale, ox, oy } = g, n = w * h, out = new Uint8ClampedArray(n * 4), mat = new Array(n).fill(null), dim = new Uint8Array(n);
  // 외곽의 톱니 하나짜리를 다듬는다.
  for (let pass = 0; pass < 2; pass++) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const at = j * w + i, near = [at - 1, at + 1, at - w, at + w].filter((k) => own[k] >= 0); if (own[at] < 0 && near.length >= 3) { const k = near[0]; own[at] = own[k]; depth[at] = depth[k]; nx[at] = nx[k]; ny[at] = ny[k]; nz[at] = nz[k]; } else if (own[at] >= 0 && near.length <= 1 && prims[own[at]].part !== 'ear') own[at] = -1; }
  const farSide = view.dir([0, 0, 1])[2] < -0.55 ? 1 : view.dir([0, 0, -1])[2] < -0.55 ? -1 : 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i; if (own[at] < 0) continue;
    const l0 = hypot(nx[at], ny[at], nz[at]) || 1, N = [nx[at] / l0, ny[at] / l0, nz[at] / l0], o = prims[own[at]], p = V.mul(view.back([i + 0.5 - ox, oy - j - 0.5, depth[at]]), 1 / scale);
    mat[at] = markOf(coat, o, model, p, view.back(N));
    let shade = N[1] < (o.part === 'head' || o.part === 'cheek' ? -0.62 : o.part === 'tail' ? -0.45 : -0.32);
    for (const k of [2, 3]) { const sj = j - round(k * scale); if (sj >= 0 && own[sj * w + i] >= 0 && depth[sj * w + i] - depth[at] > 4.5 * scale) shade = true; }
    if (farSide && o.side === farSide && (o.part === 'leg' || o.part === 'paw')) shade = true;
    dim[at] = shade ? 1 : 0;
  }
  // 작은 얼룩을 없앤다: 이웃 여덟 가운데 같은 것이 둘 이하면 많은 쪽을 따른다.
  for (let pass = 0; pass < 2; pass++) for (const map of [dim, mat]) { const copy = map.slice(); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const at = j * w + i; if (own[at] < 0) continue; const seen = new Map(); let same = 0; for (const k of [at - 1, at + 1, at - w, at + w, at - w - 1, at - w + 1, at + w - 1, at + w + 1]) if (own[k] >= 0) { seen.set(copy[k], (seen.get(copy[k]) ?? 0) + 1); if (copy[k] === copy[at]) same++; } if (same <= 2 && seen.size) { let top = copy[at], best = same; for (const [q, c] of seen) if (c > best) { best = c; top = q; } map[at] = top; } } }
  const put = (at, c, a = 255) => { out[at * 4] = c[0]; out[at * 4 + 1] = c[1]; out[at * 4 + 2] = c[2]; out[at * 4 + 3] = a; };
  for (let at = 0; at < n; at++) if (own[at] >= 0) put(at, coat[mat[at]][dim[at] ? 1 : 2]);
  // 겹친 몸 사이의 선: 뒤에 있는 쪽에 한 점.
  const group = (k) => { const t = prims[own[k]].part; return t === 'cheek' || t === 'chin' || t === 'muzzle' ? 'head' : t === 'paw' ? 'leg' : t === 'thigh' ? 'thigh' : t; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i; if (own[at] < 0) continue; const mine = group(at); let line = 0;
    for (const k of [i > 0 ? at - 1 : -1, i < w - 1 ? at + 1 : -1, j > 0 ? at - w : -1, j < h - 1 ? at + w : -1]) { if (k < 0 || own[k] < 0) continue; const gap = depth[k] - depth[at], other = group(k); if (gap > 5 * scale && (other !== mine || other === 'leg' || other === 'tail')) line = max(line, other === 'head' || other === 'tail' ? 2 : 1); else if (mine === 'leg' && other === 'leg' && prims[own[k]].limb !== prims[own[at]].limb && (gap > 0 || (gap === 0 && k < at))) line = max(line, 1); }
    if (line === 2) put(at, mat[at] === WHITE ? coat.white[0] : coat.line2 ?? coat.lit); else if (line === 1) put(at, mat[at] === WHITE ? coat.white[0] : coat[mat[at]][0]);
  }
  faceFlat(g, coat, out, mat, eyes);
  const solid = new Uint8Array(n); for (let at = 0; at < n; at++) solid[at] = own[at] >= 0 ? 1 : 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const at = j * w + i; if (solid[at]) continue; if ((i > 0 && solid[at - 1]) || (i < w - 1 && solid[at + 1]) || (j > 0 && solid[at - w]) || (j < h - 1 && solid[at + w])) put(at, coat.line); }
  return { w, h, data: out, ox, oy, g };
}

/** 얼굴도 정해진 그림을 붙인다: 까만 눈 · 흰 반짝임 · 아래쪽의 눈빛 · 작은 코와 입. */
function faceFlat(g, coat, out, mat, style0) {
  const { w, h, view, model, scale, ox, oy, depth, own } = g, { head, face } = model; if (!face) return;
  const m = head.m.map((v) => view.dir(v)), c = V.mul(view.dir(head.c), scale), r = V.mul(head.r, scale), black = coat.pattern === 'solid' && !coat.blaze;
  const put = (x, y, color, a = 1) => { x = round(x); y = round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; if (color === coat.iris[1] || color === coat.iris[2]) (g.glow ??= []).push(y * w + x); const at = (y * w + x) * 4; if (own[y * w + x] < 0) return; for (let k = 0; k < 3; k++) out[at + k] = lerp(out[at + k], color[k], a); };
  const tilted = abs(m[1][0]) > abs(m[1][1]) * 1.25 && abs(m[1][0]) > 0.45;
  const on = (a, b, lift = 0) => { const d = [cos(a) * cos(b), sin(b), sin(a) * cos(b)], q = [d[0] * (r[0] + lift), d[1] * (r[1] + lift), d[2] * (r[2] + lift)], p = V.add(c, V.add(V.add(V.mul(m[0], q[0]), V.mul(m[1], q[1])), V.mul(m[2], q[2]))), nn = V.norm(V.add(V.add(V.mul(m[0], d[0] / r[0]), V.mul(m[1], d[1] / r[1])), V.mul(m[2], d[2] / r[2]))); return { x: ox + p[0], y: oy - p[1], z: p[2], see: nn[2], face: nn[2] / (hypot(nn[tilted ? 1 : 0], nn[2]) || 1) }; };
  const hidden = (at, slack = 6) => { const x = Math.floor(at.x), y = Math.floor(at.y); return x < 0 || y < 0 || x >= w || y >= h || depth[y * w + x] > at.z + slack * scale; };
  const { open = 1, pupil = 0.74, look = [0, 0], style = 'open', shut } = face.eyes, spread = face.spread ?? 0.44, low = face.low ?? 0.19, turn = m[0][0];
  const tilt = tilted, ey = tilt ? [m[1][0] > 0 ? -1 : 1, 0] : [0, m[1][1] < -0.25 ? -1 : 1], ex = tilt ? [0, 1] : [1, 0];
  const nose = on(0, -0.07, 2 * scale), mid = on(0, low), big = style0 === 'round';
  let eyes = [1, -1].map((side) => ({ side, at: on(side * spread, low) })).filter((e) => e.at.see > 0.16 && !hidden(e.at));
  const EW = big ? 6 : 5, EH = 7, slimOf = (e) => (eyes.length === 1 ? 0.8 : clamp(max(0, e.at.face) ** 0.6, 0.6, 1)), u = (e) => (tilt ? e.at.y : e.at.x), v = (e) => (tilt ? e.at.x : e.at.y);
  if (eyes.length === 2) { const y = round((v(eyes[0]) + v(eyes[1])) / 2), x = (u(eyes[0]) + u(eyes[1])) / 2, half = max((EW + 3) / 2, abs(u(eyes[0]) - u(eyes[1])) / 2), first = u(eyes[0]) < u(eyes[1]) ? 0 : 1; const cx = round(x * 2) / 2; for (let k = 0; k < 2; k++) { const e = eyes[k], s = k === first ? -1 : 1; e.u = cx + s * round(half * 2) / 2; e.v = y; e.out = s; } }
  else for (const e of eyes) { e.u = u(e); e.v = v(e); e.out = u(e) > (tilt ? mid.y : mid.x) ? 1 : -1; }
  if (!tilt) for (const e of eyes) { const y = round(e.v), W = round(EW * slimOf(e) * scale); for (let k = 0; k < 4; k++) { const edge = round(e.u + e.out * (W / 2 + 0.5)), in2 = (x) => x >= 0 && x < w && own[y * w + x] >= 0; if (in2(edge) && in2(edge + e.out)) break; for (const q of eyes) q.u -= e.out; } }
  const ink = black ? coat.base[4] : coat.pupil;
  for (const e of eyes) {
    const slim = slimOf(e), ew = max(3, round(EW * slim * scale)), eh = max(3, round(EH * scale)), u0 = round(e.u - ew / 2), v0 = round(e.v - eh / 2), dot = (i, j, color, a) => { const U = u0 + i, W = v0 + (ey[0] < 0 || ey[1] < 0 ? eh - 1 - j : j); put(tilt ? W : U, tilt ? U : W, color, a); };
    if (style === 'happy' || style === 'sleep' || open < 0.3 || shut === e.side) { const up = style === 'happy', y = round(eh * 0.55); for (let i = 0; i < ew; i++) { const edge = i === 0 || i === ew - 1; dot(i, y + (up ? (edge ? 0 : -1) : (edge ? -1 : 0)), ink); } if (up && ew > 4) { /* 웃는 눈 */ } continue; }
    if (style === 'dizzy') { const D = ['.####.', '#....#', '#.##.#', '#.#..#', '#.####', '.#....', '..###.']; D.forEach((row, j) => [...row].forEach((ch, i) => { if (i < ew) dot(e.side > 0 ? i : ew - 1 - i, j, ch === '#' ? coat.pupil : [255, 250, 240]); })); continue; }
    const cut = open < 0.75 ? round((1 - open) * eh * 0.7) : 0, wide = pupil > 0.95;
    for (let j = cut; j < eh; j++) for (let i = 0; i < ew; i++) {
      const corner = (i === 0 || i === ew - 1) && (j === cut || j === eh - 1); if (corner) continue;
      dot(i, j, black ? (abs(i - (ew - 1) / 2) < 1.2 && j < eh - 1 ? coat.pupil : coat.iris[1]) : coat.pupil);
    }
    if (!black && !wide) { for (let i = 1; i < ew - 1; i++) dot(i, eh - 2, coat.iris[1]); if (ew > 4) for (let i = 2; i < ew - 2; i++) dot(i, eh - 3, coat.iris[0]); }
    const hx = 1 + (look[0] > 0.45 ? 1 : 0), hy = cut + 1; dot(hx, hy, [255, 255, 255]); dot(hx + 1, hy, [255, 255, 255]); dot(hx, hy + 1, [255, 255, 255]); if (ew > 4) dot(hx + 1, hy + 1, [255, 255, 255]); if (ew > 4 && !cut) dot(ew - 2, eh - 3, [255, 255, 255]);
  }
  if (nose.see > 0.04 && !hidden(nose, 7)) {
    const cx = eyes.length === 2 && !tilt ? (eyes[0].u + eyes[1].u) / 2 + (nose.x - mid.x) * 1.7 : nose.x, nx0 = round(cx - 0.5), ny0 = round(nose.y - 0.5), dot = (i, j, color, a) => put(nx0 + ex[0] * i + ey[0] * j, ny0 + ex[1] * i + ey[1] * j, color, a), k = coat.mouth, one = abs(turn) > 0.7 && !tilt, R = !one || turn < 0, L = !one || turn > 0;
    dot(0, 0, coat.nose); if (L) dot(-1, 0, coat.nose); if (R) dot(1, 0, coat.nose); dot(0, 1, coat.nose);
    const mouth = face.mouth ?? 'w';
    if (mouth === 'w') { if (R) { dot(1, 2, k); dot(2, 2, k); dot(3, 1, k, 0.7); } if (L) { dot(-1, 2, k); dot(-2, 2, k); dot(-3, 1, k, 0.7); } }
    else { const n0 = mouth === 'yawn' ? 6 : 3; for (let j = 0; j < n0; j++) for (let i = -2; i <= 2; i++) { if ((j === 0 || j === n0 - 1) && abs(i) === 2) continue; if (n0 === 3 && abs(i) === 2) continue; dot(i, 2 + j, j >= n0 / 2 && abs(i) < 2 ? [240, 130, 138] : [122, 42, 48]); } }
  }
  if (face.blush && coat.pattern !== 'solid') for (const e of eyes) { const at = on(e.side * 0.9, -0.36); if (at.see < 0.25 || hidden(at)) continue; const x = round(at.x), y = round(at.y); for (const [i, j] of [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) put(x + i, y + j, [246, 128, 128], 0.36); }
}

/** 자세 하나를 여덟 방향 가운데 하나로. */
export function drawFlat(pose, dir, coat, { scale = 1, pitch = FLAT_PITCH, size, free = false, eyes } = {}) {
  const yaw = free === false ? YAWS[dir] : free, view = viewOf(yaw, pitch), lying = (pose.up?.[1] ?? 1) < 0.2, away = [3, 4, 5].includes(dir);
  let p = pose; if (!lying && free === false) p = { ...p, hy: step((p.hy ?? 0) + (pose.keepHead ? 0 : FACE[dir] * (away ? 0.4 : 1)), 0.1), hp: step(p.hp ?? 0, 0.1), hr: step(p.hr ?? 0, 0.1) };
  return paintFlat(rasterCat(buildCat(snapPose(p, view, scale)), { yaw, pitch, scale }, size), coat, { eyes });
}
export { COATS };
