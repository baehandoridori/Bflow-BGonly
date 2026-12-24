/**
 * 고양이의 가구 둘 — 밧줄 캣타워와 도넛 방석을 그리는 법. 상자와 도트 그림으로만 짓고, 숫자는 한솔이 확정한 시안(docs/superpowers/mockups/
 * 2026-12-24-office-kitten/tower.js)의 것이다. 다시 그리지 않는다.
 *
 * 고양이가 올라앉는 자리의 숫자는 catLand.ts 의 PERCH.catbed · TOWER 다: 여기의 모양을 바꾸면 그쪽도 맞춘다. 캣타워에 매달린 공은 흔들리므로 여기서
 * 그리지 않고 고양이의 층이 그린다(render/kittenExtras.ts).
 */
import { createOfficePixels, officeHexToRgb, officeShade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { OfficeFace, OfficeFurnitureBuilder, OfficeFurniturePen } from '../../render/officeFurnitureMesh.ts';

/** 붓을 받아 상자 하나를 놓는다. 앞면과 옆면을 주지 않으면 윗면의 색을 어둡게 한다. */
type Box = (w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front?: OfficeFace, side?: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>) => void;
const boxOf = <G>(kit: OfficeFurniturePen<G>, g: G): Box => (w, h, d, x, y, z, top, front, side, faces) => {
  const flat = typeof top === 'string' ? top : '#000000', f = front ?? officeShade(flat, -0.2);
  kit.box(g, w, h, d, x, y, z, top, f, side ?? (front ?? officeShade(flat, -0.32)), faces);
};
/** 둥근 것: 겹친 상자 셋으로 모서리를 두 번 깎는다. */
const round3 = (box: Box, w: number, h: number, d: number, cut: number, x: number, y: number, z: number, top: string, front: string, side: string): void => {
  for (const [a, b] of [[w, d - cut * 2], [w - cut * 0.9, d - cut * 0.9], [w - cut * 2, d]]) box(a, h, b, x, y, z, top, front, side);
};

/** 점마다 색을 정하는 그림(왼쪽 위부터, 한 칸에 32점). */
function dots(w: number, h: number, at: (i: number, j: number) => string): OfficePixels {
  const px = createOfficePixels(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px.data.set([...officeHexToRgb(at(i, j)), 255], (j * w + i) * 4);
  return px;
}
/** 늘 같은 값이 나오는 얼룩(난수가 아니다, 0~1). */
const speck = (i: number, j: number, n: number): number => { const h = ((i * 374761393 + j * 668265263 + n * 1274126177) >>> 0) ^ ((i * 1103515245 + j * 12345) >>> 0); return ((h ^ (h >>> 13)) >>> 0) % 1000 / 1000; };

const RED = '#c4584a', DARK = '#3d2c2b', ROPE = ['#e2c794', '#d6b680', '#c9a467', '#a67f4a'] as const;

/** 밧줄 감은 기둥의 한 면: 비스듬히 감긴 줄. 한쪽 끝은 그늘. */
const rope = (w: number, h: number, shade = 0): OfficeFace => ({
  key: `cat:rope:${w}:${h}:${shade}`,
  paint: () => dots(w, h, (i, j) => { const c = ((j * 2 + i) % 7 + 7) % 7; return officeShade(c < 4 ? ((i < 2 && !shade) || c === 0 ? ROPE[0] : ROPE[1]) : ROPE[c === 4 ? 2 : 3], shade - (i > w - 3 ? 0.12 : 0)); }),
});
/** 보송한 천: 군데군데 밝고 어두운 점. */
const fleece = (c: string, w: number, d: number, n: number, k = 0): OfficeFace => ({
  key: `cat:fleece:${c}:${w}:${d}:${n}:${k}`,
  paint: () => dots(Math.max(2, Math.floor(w * 32)), Math.max(2, Math.floor(d * 32)), (i, j) => { const a = speck(i, j, n); return officeShade(c, k + (a > 0.86 ? 0.14 : a < 0.1 ? -0.07 : 0)); }),
});
/** 집의 속: 어둡고, 바닥에 붉은 방석이 보인다. */
const INSIDE: OfficeFace = { key: 'cat:den', paint: () => dots(24, 20, (_i, j) => (j > 16 ? officeShade(RED, j === 17 ? 0.05 : -0.2) : officeShade(DARK, j < 5 ? -0.25 : j < 11 ? 0 : 0.1))) };

/** 앞이 둥글게 뚫린 집: 앞벽을 구멍의 둘레로 나누어 세우고, 속은 한 뼘 뒤에 어둡게 그린다. */
function den(box: Box, x: number, z: number, { w, h, d, y, hole, tall, sill, wall, front, side }: { w: number; h: number; d: number; y: number; hole: number; tall: number; sill: number; wall: string; front: string; side: string }): void {
  const f = z + d / 2 - 0.03, jamb = (w - hole) / 2, up = h - sill - tall, one = (bw: number, bh: number, bx: number, by: number) => box(bw, bh, 0.06, bx, by, f, wall, front, side), c = 0.075;
  box(w - 0.04, h - 0.03, d - 0.08, x, y, z - 0.02, wall, INSIDE, side);
  box(0.05, h, d - 0.04, x - w / 2 + 0.025, y, z - 0.02, wall, front, side);
  box(0.05, h, d - 0.04, x + w / 2 - 0.025, y, z - 0.02, wall, front, side);
  box(w, h, 0.05, x, y, z - d / 2 + 0.025, wall, front, side);
  one(jamb, h, x - hole / 2 - jamb / 2, y); one(jamb, h, x + hole / 2 + jamb / 2, y); one(hole, sill, x, y); one(hole, up, x, y + sill + tall);
  // 구멍의 네 귀를 깎아 둥글게.
  for (const s of [-1, 1]) {
    one(c, c * 2.2, x + s * (hole / 2 - c / 2), y + sill + tall - c * 2.2);
    one(c, c * 1.1, x + s * (hole / 2 - c * 1.5), y + sill + tall - c * 1.1);
    box(c, c * 1.6, 0.06, x + s * (hole / 2 - c / 2), y + sill, f, front, front, side);
  }
}

/** 둥근 고리: 깊이 쪽으로 얇게 썬 상자들. ix · iz 가 구멍의 반지름이고, 없으면 둥근 판이다. */
function hoop(box: Box, { rx, rz, ix = 0, iz = 0, y, h, top, front, side }: { rx: number; rz: number; ix?: number; iz?: number; y: number; h: number; top: (w: number, d: number, x: number, z: number) => OfficeFace; front: string; side: string }): void {
  const n = 14, d = rz * 2 / n;
  for (let i = 0; i < n; i++) {
    const c = -rz + d * (i + 0.5), a = rx * Math.sqrt(1 - (c / rz) ** 2), b = iz > Math.abs(c) ? ix * Math.sqrt(1 - (c / iz) ** 2) : 0, lay = (w: number, at: number) => box(w, h, d, at, y, c, top(w, d, at, c), front, side);
    if (b > 0.03) { lay(a - b, (a + b) / 2); lay(a - b, -(a + b) / 2); } else lay(a * 2, 0);
  }
}

export const CAT_FURNITURE_BUILDERS: Readonly<Record<'cattower' | 'catbed', OfficeFurnitureBuilder>> = {
  /** 밧줄 캣타워: 밧줄 감은 기둥 위의 높은 자리, 동그란 구멍이 난 집과 그 위의 방석. */
  cattower(kit, g, c) {
    const box = boxOf(kit, g), f = officeShade(c, -0.2), s = officeShade(c, -0.34), hi = officeShade(c, 0.22), line = officeShade(c, -0.42), low = officeShade(c, -0.5);
    box(1.88, 0.05, 0.94, 0, 0, 0, line, line, low);
    box(1.84, 0.06, 0.9, 0, 0.05, 0, fleece(c, 1.84, 0.9, 3), f, s);
    // 집과 그 위의 방석.
    den(box, 0.42, 0.02, { w: 0.96, h: 0.82, d: 0.76, y: 0.11, hole: 0.56, tall: 0.6, sill: 0.1, wall: c, front: f, side: s });
    box(1.06, 0.05, 0.86, 0.42, 0.93, 0.02, line, line, low);
    box(1.04, 0.07, 0.84, 0.42, 0.98, 0.02, fleece(c, 1.04, 0.84, 5, 0.06), f, s);
    round3(box, 0.84, 0.06, 0.64, 0.08, 0.42, 1.05, 0.02, officeShade(RED, 0.02), officeShade(RED, -0.18), officeShade(RED, -0.3));
    round3(box, 0.72, 0.02, 0.52, 0.07, 0.42, 1.11, 0.02, officeShade(RED, 0.14), RED, RED);
    for (const x of [-0.16, 0.16]) for (const z of [-0.1, 0.12]) box(0.05, 0.012, 0.05, 0.42 + x, 1.13, 0.02 + z, officeShade(RED, -0.24));
    // 높은 기둥과 꼭대기.
    const post = { w: 0.21, h: 1.98 }, wide = Math.floor(post.w * 32), tall = Math.floor(post.h * 32);
    box(post.w, post.h, post.w, -0.5, 0.11, -0.08, ROPE[2], rope(wide, tall), rope(wide, tall, -0.22), { 5: rope(wide, tall, -0.3) });
    box(0.36, 0.05, 0.36, -0.5, 0.11, -0.08, line, line, s);
    round3(box, 0.98, 0.05, 0.82, 0.14, -0.48, 2.05, -0.04, line, line, low);
    round3(box, 0.96, 0.08, 0.8, 0.14, -0.48, 2.1, -0.04, hi, f, s);
    box(0.66, 0.16, 0.09, -0.48, 2.16, -0.39, fleece(c, 0.66, 0.09, 7, 0.16), f, s);
    box(0.09, 0.16, 0.5, -0.91, 2.16, -0.04, fleece(c, 0.09, 0.5, 8, 0.16), f, s);
    box(0.09, 0.16, 0.5, -0.05, 2.16, -0.04, fleece(c, 0.09, 0.5, 9, 0.16), f, s);
    box(0.66, 0.13, 0.09, -0.48, 2.16, 0.31, fleece(c, 0.66, 0.09, 11, 0.16), f, s);
    for (const [x, z] of [[-0.84, -0.33], [-0.12, -0.33], [-0.84, 0.25], [-0.12, 0.25]]) box(0.12, 0.145, 0.12, x, 2.16, z, officeShade(c, 0.18), f, s);
    box(0.74, 0.03, 0.6, -0.48, 2.18, -0.04, officeShade(RED, 0.04), officeShade(RED, -0.2), officeShade(RED, -0.3));
  },
  /** 도넛 방석: 납작한 바닥 위에 도톰한 고리 세 겹. 위로 갈수록 좁고 밝다. */
  catbed(kit, g, c) {
    const box = boxOf(kit, g), flat = (k: number) => (): OfficeFace => officeShade(c, k);
    // 고리의 천은 썬 상자들을 가로질러 이어진다: 상자가 놓인 자리에서부터 얼룩을 센다.
    const fur = (n: number, k: number) => (w: number, d: number, x: number, z: number): OfficeFace => {
      const i0 = Math.round((x - w / 2) * 32), j0 = Math.round((z - d / 2) * 32), wide = Math.max(1, Math.round(w * 32)), deep = Math.max(1, Math.round(d * 32));
      return { key: `cat:fur:${c}:${n}:${k}:${i0}:${j0}:${wide}`, paint: () => dots(wide, deep, (i, j) => { const a = speck(i0 + i, j0 + j, n); return officeShade(c, k + (a > 0.86 ? 0.13 : a < 0.12 ? -0.08 : 0)); }) };
    };
    hoop(box, { rx: 0.53, rz: 0.49, y: 0, h: 0.1, top: flat(-0.2), front: officeShade(c, -0.34), side: officeShade(c, -0.42) });
    hoop(box, { rx: 0.52, rz: 0.48, ix: 0.27, iz: 0.23, y: 0.08, h: 0.08, top: fur(1, -0.1), front: officeShade(c, -0.22), side: officeShade(c, -0.34) });
    hoop(box, { rx: 0.49, rz: 0.44, ix: 0.3, iz: 0.26, y: 0.16, h: 0.05, top: fur(3, 0.02), front: officeShade(c, -0.12), side: officeShade(c, -0.26) });
    hoop(box, { rx: 0.44, rz: 0.39, ix: 0.34, iz: 0.3, y: 0.21, h: 0.03, top: fur(5, 0.17), front: officeShade(c, 0.02), side: officeShade(c, -0.12) });
  },
};
