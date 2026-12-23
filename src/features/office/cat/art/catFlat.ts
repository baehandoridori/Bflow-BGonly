/**
 * 까만 도트 고양이의 칠하기와 얼굴 — 살의 앞면(catKit.ts)을 손으로 찍은 도트 그림처럼 바꾼다. 방향은 여덟, 색은 바탕과 그늘 두 단,
 * 테두리는 한 색이다. three · DOM · 시계 · 난수가 없다.
 *
 * 한솔이 눈 높이 · 미간 · 코 · 옆얼굴까지 여러 번 보고 확정한 시안(docs/superpowers/mockups/2026-12-23-office-cat/flat.js)을 그대로 옮긴 것이다.
 * 다시 그리지 않는다: 숫자도, 점을 훑는 차례도 그림의 일부다(tests/officeCatArt.test.ts 가 시안과 점 하나까지 견준다).
 */
import type { CatPicture } from './catArt.ts';
import { CAT_LIMBS, CAT_SIZE, V, buildCat, carveCat, clamp, lerp, viewOf } from './catKit.ts';
import type { CatModel, CatPart, CatPose, CatPrim, CatRelief, CatVec, CatView } from './catKit.ts';

const { w: W, h: H, ox: OX, oy: OY } = CAT_SIZE;
const { PI, abs, cos, floor, hypot, max, min, round, sin } = Math;

type Rgb = readonly [number, number, number];
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** 털과 귀 안쪽의 색: [겹친 곳의 선, 그늘, 바탕]. */
const FUR = [rgb(0x191720), rgb(0x24212d), rgb(0x353140)], EAR = [rgb(0x6f4d58), rgb(0x8a636d), rgb(0xa67e87)];
/** 바깥 테두리와, 머리 · 꼬리 뒤에 지는 선. 어두운 바닥에서 고양이가 안 읽히면 테두리의 밝기만 손본다(설계 6.8). */
const OUTLINE = rgb(0x0d0b11), SEAM = rgb(0x2b2836);
const IRIS = rgb(0xe6b42f), PUPIL = rgb(0x0d0b11), LID = rgb(0x686179), NOSE = rgb(0x775c67), LIP = rgb(0x0d0b11);
const GLINT: Rgb = [255, 255, 255], DIZZY_WHITE: Rgb = [255, 250, 240], THROAT: Rgb = [122, 42, 48], TONGUE: Rgb = [240, 130, 138];

/** 여덟 방향의 그림 각도: 옆모습은 살짝 앞을 보게 둔다. */
const YAWS = [0, 0.7, 1.36, 2.42, PI, -2.42, -1.36, -0.7];
/** 옆으로 걸을 때도 얼굴은 보는 사람 쪽으로 조금 돌린다(도트 게임의 옛 약속). 뒤쪽 셋은 그 0.4배다. */
const FACING = [0, -0.16, -0.76, -0.5 * 0.4, 0, 0.5 * 0.4, 0.76, 0.16];
/** 카메라가 내려다보는 각. */
const PITCH = 0.3;

/** 눈: 두 눈 사이와 높이(머리 공 위의 각도), 폭과 높이(점). */
const EYE = { apart: 0.44, up: 0.19, w: 6, h: 7 } as const;
/** 빙글빙글 도는 눈. */
const DIZZY = ['.####.', '#....#', '#.##.#', '#.#..#', '#.####', '.#....', '..###.'];

/** 겹친 곳에 선을 그을 때 한 덩어리로 치는 부위. */
const LEG = 3, HEAD = 4, TAIL = 5;
const GROUP: Record<CatPart, number> = { body: 0, thigh: 1, ear: 2, leg: LEG, paw: LEG, head: HEAD, cheek: HEAD, chin: HEAD, muzzle: HEAD, tail: TAIL };
/** 살이 이보다 아래를 보면 그늘이다(방향의 위쪽 성분). */
const shadeBelow = (part: CatPart): number => (part === 'head' || part === 'cheek' ? -0.62 : part === 'tail' ? -0.45 : -0.32);

const step = (v: number, by: number): number => round(v / by) * by;

/** 머리 · 몸통 · 발을 화면의 점에 딱 맞춰 옮긴다 → 머리는 늘 같은 그림이 통째로 움직인다. */
function snapPose(pose: CatPose, view: CatView): CatPose {
  const stick = (p: CatVec): CatVec => { const q = view.dir(p); return V.add(p, view.back([round(q[0]) - q[0], round(q[1]) - q[1], 0])); };
  const hip = stick(pose.hip), chest = stick(pose.chest), dh = V.sub(hip, pose.hip), dc = V.sub(chest, pose.chest);
  const out = {
    ...pose, head: stick(pose.head), hip, belly: stick(pose.belly), chest,
    thighs: pose.thighs.map(({ c, r }) => ({ c: V.add(c, dh), r })), tail: pose.tail.map((p, i) => V.add(p, V.mul(dh, 1 - i / pose.tail.length))),
  };
  for (const limb of CAT_LIMBS) out[limb] = { ...pose[limb], root: V.add(pose[limb].root, limb[0] === 'f' ? dc : dh), foot: stick(pose[limb].foot) };
  return out;
}

/** 외곽의 톱니를 다듬는다: 위아래 · 양옆 가운데 세 곳 이상 막힌 빈 점은 메우고, 하나 이하로 닿은 점은 지운다(귀 끝은 남긴다). 고치면서 지나간다. */
function trimEdge({ depth, own, nx, ny, nz, left, right, top, bottom }: CatRelief, prims: readonly CatPrim[]): void {
  const x0 = max(1, left), x1 = min(W - 2, right), y0 = max(1, top), y1 = min(H - 2, bottom);
  for (let pass = 0; pass < 2; pass++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const at = y * W + x, near = (own[at - 1] >= 0 ? 1 : 0) + (own[at + 1] >= 0 ? 1 : 0) + (own[at - W] >= 0 ? 1 : 0) + (own[at + W] >= 0 ? 1 : 0);
    if (own[at] >= 0) { if (near <= 1 && prims[own[at]].part !== 'ear') own[at] = -1; continue; }
    if (near < 3) continue;
    const from = own[at - 1] >= 0 ? at - 1 : at + 1;
    own[at] = own[from]; depth[at] = depth[from]; nx[at] = nx[from]; ny[at] = ny[from]; nz[at] = nz[from];
  }
}

/** 작은 얼룩을 없앤다: 이웃 여덟 가운데 같은 것이 둘 이하면 많은 쪽을 따른다. map 은 0 과 1 뿐이고, 살이 없는 점(solid 0)은 늘 0 이다. */
function clearSpecks(map: Uint8Array, solid: Uint8Array, { left, right, top, bottom }: CatRelief): void {
  const x0 = max(1, left), x1 = min(W - 2, right), y0 = max(1, top), y1 = min(H - 2, bottom);
  const around = (of: Uint8Array, at: number): number => of[at - W - 1] + of[at - W] + of[at - W + 1] + of[at - 1] + of[at + 1] + of[at + W - 1] + of[at + W] + of[at + W + 1];
  for (let pass = 0; pass < 2; pass++) {
    const was = map.slice();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const at = y * W + x;
      if (!solid[at]) continue;
      const all = around(solid, at), ones = around(was, at), same = was[at] ? ones : all - ones;
      if (same <= 2 && all - same > same) map[at] = was[at] ? 0 : 1;
    }
  }
}

/** 얼굴: 정해진 눈 · 코 · 입을 머리의 방향에 맞춰 붙인다. 눈의 점 번호(어두운 방에서 빛나는 점)를 돌려준다. */
function paintFace(data: Uint8ClampedArray, { depth, own }: CatRelief, { head, face }: CatModel, view: CatView): number[] {
  const { eyes: { open, look, style, shut }, mouth } = face, glow: number[] = [];
  const m0 = view.dir(head.m[0]), m1 = view.dir(head.m[1]), m2 = view.dir(head.m[2]), c = view.dir(head.c), r = head.r;
  /** 머리가 옆으로 누웠나. 누우면 눈 · 입을 90도 돌려 찍는다(점이 또렷하다). down 은 화면에서 얼굴의 아래쪽. */
  const tilt = abs(m1[0]) > abs(m1[1]) * 1.25 && abs(m1[0]) > 0.45, down = tilt ? (m1[0] > 0 ? -1 : 1) : m1[1] < -0.25 ? -1 : 1;

  /** 점 하나. u 는 두 눈을 잇는 쪽, v 는 얼굴의 위아래 쪽이다. */
  const put = (u: number, v: number, color: Rgb, a = 1): void => {
    const x = tilt ? v : u, y = tilt ? u : v, at = y * W + x;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    if (color === IRIS) glow.push(at);
    if (own[at] < 0) return;
    for (let k = 0; k < 3; k++) data[at * 4 + k] = lerp(data[at * 4 + k], color[k], a);
  };
  /** 머리 공의 겉 한 점(옆으로 a · 위로 b 라디안, lift 만큼 띄워): 화면의 자리와 깊이, 보는 사람을 향한 정도(see), 눈의 폭을 정하는 정도(face). */
  const on = (a: number, b: number, lift = 0) => {
    const d: CatVec = [cos(a) * cos(b), sin(b), sin(a) * cos(b)];
    const p = V.add(c, V.add(V.add(V.mul(m0, d[0] * (r[0] + lift)), V.mul(m1, d[1] * (r[1] + lift))), V.mul(m2, d[2] * (r[2] + lift))));
    const n = V.norm(V.add(V.add(V.mul(m0, d[0] / r[0]), V.mul(m1, d[1] / r[1])), V.mul(m2, d[2] / r[2])));
    return { x: OX + p[0], y: OY - p[1], z: p[2], see: n[2], face: n[2] / (hypot(n[tilt ? 1 : 0], n[2]) || 1) };
  };
  /** 다른 살(앞발 · 꼬리 …)에 가렸나. */
  const hidden = (at: { x: number; y: number; z: number }, slack: number): boolean => {
    const x = floor(at.x), y = floor(at.y);
    return x < 0 || y < 0 || x >= W || y >= H || depth[y * W + x] > at.z + slack;
  };

  const middle = on(0, EYE.up);
  const seen = ([1, -1] as const).map((side) => ({ side, at: on(side * EYE.apart, EYE.up) })).filter(({ at }) => at.see > 0.16 && !hidden(at, 6));
  /** out 은 얼굴의 바깥쪽. 하나만 보이면(옆얼굴) 폭은 늘 0.8배다. */
  const eyes = seen.map(({ side, at }) => ({
    side, u: tilt ? at.y : at.x, v: tilt ? at.x : at.y, out: (tilt ? at.y > middle.y : at.x > middle.x) ? 1 : -1,
    wide: round(EYE.w * (seen.length === 1 ? 0.8 : clamp(max(0, at.face) ** 0.6, 0.6, 1))),
  }));
  if (eyes.length === 2) {
    // 두 눈은 같은 높이에, 가운데 금에서 같은 거리에 둔다. 미간은 세 점보다 좁아지지 않는다.
    const [a, b] = eyes, v = round((a.v + b.v) / 2), mid = round((a.u + b.u) / 2 * 2) / 2, half = round(max((EYE.w + 3) / 2, abs(a.u - b.u) / 2) * 2) / 2;
    a.out = a.u < b.u ? -1 : 1; b.out = -a.out;
    for (const e of eyes) { e.u = mid + e.out * half; e.v = v; }
  }
  if (!tilt) for (const e of eyes) {
    // 눈 바깥에 얼굴이 두 점은 남게, 윤곽에 닿으면 두 눈을 함께 한 점씩 안으로 옮긴다.
    const y = round(e.v), inside = (x: number): boolean => x >= 0 && x < W && own[y * W + x] >= 0;
    for (let k = 0; k < 4; k++) {
      const edge = round(e.u + e.out * (e.wide / 2 + 0.5));
      if (inside(edge) && inside(edge + e.out)) break;
      for (const q of eyes) q.u -= e.out;
    }
  }

  for (const { side, u, v, wide } of eyes) {
    const u0 = round(u - wide / 2), v0 = round(v - EYE.h / 2), last = wide - 1;
    const dot = (i: number, j: number, color: Rgb): void => put(u0 + i, v0 + (down < 0 ? EYE.h - 1 - j : j), color);
    if (style === 'happy' || style === 'sleep' || open < 0.3 || shut === side) {
      // 감은 눈: 웃으면 가운데가 솟고, 자면 양 끝이 솟는다.
      for (let i = 0; i < wide; i++) dot(i, (i === 0 || i === last) === (style === 'happy') ? 4 : 3, LID);
      continue;
    }
    if (style === 'dizzy') {
      DIZZY.forEach((row, j) => { for (let i = 0; i < wide; i++) dot(side > 0 ? i : last - i, j, row[i] === '#' ? PUPIL : DIZZY_WHITE); });
      continue;
    }
    const cut = open < 0.75 ? round((1 - open) * EYE.h * 0.7) : 0;
    for (let j = cut; j < EYE.h; j++) for (let i = 0; i < wide; i++) {
      if ((i === 0 || i === last) && (j === cut || j === EYE.h - 1)) continue;
      dot(i, j, abs(i - last / 2) < 1.2 && j < EYE.h - 1 ? PUPIL : IRIS);
    }
    const x = 1 + (look[0] > 0.45 ? 1 : 0), y = cut + 1;
    dot(x, y, GLINT); dot(x + 1, y, GLINT); dot(x, y + 1, GLINT);
    if (wide > 4) dot(x + 1, y + 1, GLINT);
    if (wide > 4 && !cut) dot(wide - 2, EYE.h - 3, GLINT);
  }

  const nose = on(0, -0.07, 2);
  if (nose.see > 0.04 && !hidden(nose, 7)) {
    const x = round((eyes.length === 2 && !tilt ? (eyes[0].u + eyes[1].u) / 2 + (nose.x - middle.x) * 1.7 : nose.x) - 0.5), y = round(nose.y - 0.5);
    const dot = (i: number, j: number, color: Rgb, a?: number): void => put((tilt ? y : x) + i, (tilt ? x : y) + down * j, color, a);
    // 옆얼굴에서는 코와 입의 뺨 쪽 절반만 그린다.
    const turn = m0[0], profile = abs(turn) > 0.7 && !tilt, sides = [1, -1].filter((s) => !profile || turn * s < 0);
    dot(0, 0, NOSE); dot(0, 1, NOSE);
    for (const s of sides) dot(s, 0, NOSE);
    if (mouth === 'w') for (const s of sides) { dot(s, 2, LIP); dot(2 * s, 2, LIP); dot(3 * s, 1, LIP, 0.7); }
    else {
      const rows = mouth === 'yawn' ? 6 : 3;
      for (let j = 0; j < rows; j++) for (let i = -2; i <= 2; i++) {
        if (abs(i) === 2 && (rows === 3 || j === 0 || j === rows - 1)) continue;
        dot(i, 2 + j, j >= rows / 2 && abs(i) < 2 ? TONGUE : THROAT);
      }
    }
  }
  return glow;
}

/** 보는 각도(라디안): 고양이가 향한 쪽(0 = 보는 사람)과 카메라가 내려다보는 각. */
export interface CatAngle { yaw: number; pitch: number }

/** 고양이 좌표의 한 점(앞 · 위 · 왼쪽)이 그림에서 발밑의 점에서 오른쪽 · 위로 몇 점인지. */
export const onPicture = (dir: number, point: CatVec): CatVec => viewOf(YAWS[dir], PITCH).dir(point);

/** 자세 하나를 여덟 방향 가운데 하나로 그린다. angle 을 주면 방향 대신 그 각도에서 자세 그대로 그린다. */
export function paintCat(pose: CatPose, dir: number, angle?: CatAngle): CatPicture {
  const view = angle ? viewOf(angle.yaw, angle.pitch) : viewOf(YAWS[dir], PITCH);
  // 누운 자세가 아니면 고개를 보는 사람 쪽으로 조금 돌리고 0.1라디안씩 끊는다(머리 그림이 덜 바뀐다).
  const head = angle || pose.up[1] < 0.2 ? pose : { ...pose, hy: step(pose.hy + (pose.keepHead ? 0 : FACING[dir]), 0.1), hp: step(pose.hp, 0.1), hr: step(pose.hr, 0.1) };
  const model = buildCat(snapPose(head, view)), { prims } = model, relief = carveCat(prims, view);
  trimEdge(relief, prims);

  const { depth, own, nx, ny, nz, left, right, top, bottom } = relief, n = W * H;
  const data = new Uint8ClampedArray(n * 4), solid = new Uint8Array(n), dim = new Uint8Array(n), pink = new Uint8Array(n);
  const group = prims.map((o) => GROUP[o.part]), below = prims.map((o) => shadeBelow(o.part));
  /** 옆모습에서 먼 쪽 다리(고양이의 왼쪽 1 · 오른쪽 -1)는 통째로 그늘이다. */
  const across = view.dir([0, 0, 1])[2], far = across < -0.55 ? 1 : across > 0.55 ? -1 : 0;

  // 바탕과 그늘, 귀 안쪽. 그늘은 살의 아랫면과, 바로 위(두세 점)에 훨씬 앞으로 나온 살이 있는 곳에 진다.
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const at = y * W + x;
    if (own[at] < 0) continue;
    const o = prims[own[at]], l = hypot(nx[at], ny[at], nz[at]) || 1, up = ny[at] / l;
    solid[at] = 1;
    let shade = up < below[own[at]] || (far !== 0 && o.side === far);
    for (let k = 2; k <= 3; k++) if (y >= k && own[at - k * W] >= 0 && depth[at - k * W] - depth[at] > 4.5) shade = true;
    if (shade) dim[at] = 1;
    if (!o.ear) continue;
    const { c, m, w, h } = o.ear, d = V.sub(view.back([x + 0.5 - OX, OY - y - 0.5, depth[at]]), c), v = V.dot(d, m[1]) / h, s = V.dot(d, m[2]) / w;
    if (V.dot(view.back([nx[at] / l, up, nz[at] / l]), m[0]) > 0.2 && v > 0.1 && abs(s) < 0.62 * (1 - v) && v < 0.7) pink[at] = 1;
  }
  clearSpecks(dim, solid, relief);
  clearSpecks(pink, solid, relief);

  /** 이웃한 점 k 가 앞에 있어서 이 점에 지는 선: 0 없음 · 1 제 색의 짙은 단 · 2 머리나 꼬리 뒤의 또렷한 선. 서로 다른 다리가 맞닿은 곳도 가른다. */
  const seam = (at: number, k: number): number => {
    if (own[k] < 0) return 0;
    const gap = depth[k] - depth[at], mine = group[own[at]], other = group[own[k]];
    if (gap > 5 && (other !== mine || other === LEG || other === TAIL)) return other === HEAD || other === TAIL ? 2 : 1;
    return mine === LEG && other === LEG && prims[own[k]].limb !== prims[own[at]].limb && (gap > 0 || (gap === 0 && k < at)) ? 1 : 0;
  };
  const fill = (at: number, color: Rgb): void => { data[at * 4] = color[0]; data[at * 4 + 1] = color[1]; data[at * 4 + 2] = color[2]; data[at * 4 + 3] = 255; };
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const at = y * W + x;
    if (!solid[at]) continue;
    const line = max(x > 0 ? seam(at, at - 1) : 0, x < W - 1 ? seam(at, at + 1) : 0, y > 0 ? seam(at, at - W) : 0, y < H - 1 ? seam(at, at + W) : 0);
    fill(at, line === 2 ? SEAM : (pink[at] ? EAR : FUR)[line ? 0 : dim[at] ? 1 : 2]);
  }
  const glow = paintFace(data, relief, model, view);
  for (let y = max(0, top - 1); y <= min(H - 1, bottom + 1); y++) for (let x = max(0, left - 1); x <= min(W - 1, right + 1); x++) {
    const at = y * W + x;
    if (!solid[at] && ((x > 0 && solid[at - 1]) || (x < W - 1 && solid[at + 1]) || (y > 0 && solid[at - W]) || (y < H - 1 && solid[at + W]))) fill(at, OUTLINE);
  }
  return { w: W, h: H, data, glow: [...new Set(glow)], nx, ny, nz, own };
}
