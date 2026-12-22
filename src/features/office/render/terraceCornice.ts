import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, NearestFilter } from 'three';
import { calliopeEast, calliopeWest } from './terraceSite.ts';
import type { TerraceTone } from './terraceSky.js';

// 칼리오페의 맨 위 두 층. +X에서 -X를 향해 정면을 따라가다 삼거리 쪽 모서리만 사선으로 접는다.
// 아래 상자 윗면이 바닥이므로 겹치는 밑판은 만들지 않는다.
const half = (calliopeEast-calliopeWest)/2;
const height = 2.64, topX = half - 1.05, topZ = 2.3, cut = 1.2;
type Point = readonly [number, number];
const ring = (x: number, z: number, bevel: number): Point[] =>
  [[x, -z], [-x + bevel, -z], [-x, -z + bevel], [-x, z], [x, z]];
const base = ring(half, 3.35, 1.62), top = ring(topX, topZ, cut);

// 다섯 벽과 지붕을 한 장에 넣는다. 각 창 사이에서 사다리꼴을 분할해 대각선 양쪽의 창틀 기울기를 맞춘다.
const width = 440, rows = 148, panel = 18, wallH = 48;
const walls = [
  { x: 1, y: 1, bays: 16 }, { x: 291, y: 1, bays: 3 }, { x: 347, y: 1, bays: 4 },
  { x: 1, y: 51, bays: 18 }, { x: 327, y: 51, bays: 6 },
];
const roof = { x: 1, y: 101, w: 159, h: 46 };

function shape(): BufferGeometry {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  function vertex(x: number, y: number, z: number, s: number, t: number) {
    positions.push(x, y, z);
    uv.push(s / width, 1 - t / rows);
  }
  walls.forEach(({ x, y, bays }, i) => {
    const next = (i + 1) % walls.length;
    const a = base[i], b = base[next], c = top[i], d = top[next];
    for (let k = 0; k <= bays; k++) {
      const f = k / bays, u = x + k * panel;
      const n = positions.length / 3;
      vertex(a[0] + (b[0] - a[0]) * f, 0, a[1] + (b[1] - a[1]) * f, u, y + wallH);
      vertex(c[0] + (d[0] - c[0]) * f, height, c[1] + (d[1] - c[1]) * f, u, y);
      if (k) indices.push(n - 2, n, n - 1, n - 1, n, n + 1);
    }
  });
  const start = positions.length / 3;
  for (const [x, z] of top) vertex(x, height, z, roof.x + (x + topX) * roof.w/(topX*2), roof.y + (z + topZ) * 10);
  for (let i = 2; i < top.length; i++) indices.push(start, start + i - 1, start + i);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function noise(n: number): number {
  let a = Math.imul(n + 107, 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
}

function draw(c: CanvasRenderingContext2D, tone: TerraceTone): void {
  const tint = (color: string) => tone.tint(color, .68);
  const ivory = tint(tone.wet ? '#cacac6' : '#e4e1d6'), edge = tint('#a7a9ab');
  const bright = tint('#faf6e9'), seam = tint('#bfc0bd'), metal = tint('#6c7382'), ink = tint('#253149');
  const snow = tint('#eff5ff'), sky = tone.sky[1];
  function dot(x: number, y: number, w: number, h: number, color: string, opacity = 1) {
    c.fillStyle = color;
    c.globalAlpha = opacity;
    c.fillRect(x, y, w, h);
  }
  dot(0, 0, width, rows, ivory);
  // 거리에서 보이는 아이보리 패널, 파란 유리 안쪽의 그늘과 밝은 창턱. 유리는 아래층보다 좁고 높다.
  const hour = (tone.m + 1440) % 1440;
  const time = hour < 360 ? hour + 1440 : hour;
  walls.forEach(({ x, y, bays }, face) => {
    const length = bays * panel;
    const back = face === 3;
    dot(x, y, length, wallH, face < 2 ? ivory : tint(tone.wet ? '#b7b9bb' : '#d6d6d0'));
    dot(x, y + 23, length, 1, seam);
    dot(x, y + 24, length, 1, bright, .45);
    for (let j = 0; j < bays; j++) {
      const left = x + j * panel;
      dot(left, y, 1, wallH, seam);
      if (j % 3 === 0) dot(left + 1, y, 1, wallH, bright, .55);
      for (let level = 0; level < 2; level++) {
        const s = face * 64 + j * 2 + level;
        const u = left + 5, v = y + 5 + level * 23;
        if (back && j % 5 === 2) {
          dot(u, v + 4, 9, 6, edge);
          for (let k = 0; k < 3; k++) dot(u + 1, v + 5 + k * 2, 7, 1, metal);
          continue;
        }
        const key = noise(s);
        const glass = tint(key < .43 ? '#305575' : '#294463');
        dot(u - 1, v - 1, 11, 15, bright);
        dot(u - 1, v - 1, 10, 14, edge);
        dot(u, v, 9, 13, ink);
        dot(u + 1, v + 2, 7, 10, glass);
        dot(u + 1, v + 2, 2, 10, sky, .23);
        dot(u + 3, v + 2, 5, 2, ink, .48);
        dot(u, v + 13, 10, 1, tone.snow ? snow : seam);
        if (key < .37) {
          const power = tone.n * Math.min(1, Math.max(0, (1250 + noise(s + 401) * 290 - time) / 24));
          const light = key < .25 ? '#ffdaa0' : '#b4d0fc';
          dot(u + 1, v + 2, 7, 10, light, power * .87);
          dot(u + 2, v + 2, 5, 2, '#fff0c0', power * .69);
          dot(u, v + 13, 10, 1, light, power * .45);
        }
        if (key > .78) dot(u + 1, v + 2, 7, 4, metal, .8);
        if (tone.wet && key < .53) dot(u + 7, v + 14, 1, 3, metal, .24);
      }
    }
    dot(x, y, length, 2, tone.snow ? snow : bright);
    dot(x, y + 2, length, 1, edge);
    dot(x, y + wallH - 2, length, 1, seam);
    dot(x, y + wallH - 1, length, 1, metal);
  });

  // 옥상은 한 칸에 10점. 실외기와 옥탑 자리를 피해서 뒤쪽으로 배관을 돌린다.
  const { x, y, w, h } = roof;
  const floor = tone.snow ? '#c8d6e1' : tone.wet ? '#416b65' : '#668a79';
  dot(x, y, w, h, tint(floor));
  for (let k = 13; k < w; k += 18) dot(x + k, y, 1, h, ink, .12);
  for (let k = 9; k < h; k += 13) dot(x, y + k, w, 1, ink, .13);
  for (let i = 0; i < 60; i++) {
    const px = x + 3 + Math.floor(noise(i) * (w - 13)), py = y + 3 + Math.floor(noise(i + 72) * (h - 9));
    const length = 2 + i % 5;
    dot(px, py, length, 1 + i % 2, i % 3 ? ink : bright, .1);
    if (tone.wet && i % 5 === 0) dot(px + 1, py + 2, length, 1, sky, .36);
  }
  dot(x + 32, y + 38, 70, 3, ink, .62);
  dot(x + 32, y + 23, 3, 16, ink, .62);
  dot(x + 32, y + 38, 70, 1, seam); dot(x + 32, y + 23, 1, 16, seam);
  for (let j = 36; j < 102; j += 11) dot(x + j, y + 37, 1, 4, metal);
  dot(x + 8, y + 32, 12, 7, ink);
  for (let j = 9; j < 20; j += 2) dot(x + j, y + 32, 1, 7, metal);
  const cap = tone.snow ? snow : tint('#cac6bb');
  dot(x, y, w, 2, cap); dot(x, y + h - 2, w, 2, cap);
  dot(x, y, 2, h, cap); dot(x + w - 2, y, 2, h, cap);
  for (let j = 0; j < cut * 10; j++) dot(x + j, y + cut * 10 - j - 1, 1, 3, cap);
  c.globalAlpha = 1;
}

/** 한 번의 그리기로 지붕과 기울어진 다섯 면을 처리한다. 도트 소거와 조명은 건물의 나머지 면과 같이 연결한다. */
export function cornice() {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = rows;
  const c = canvas.getContext('2d')!;
  const map = new CanvasTexture(canvas);
  map.minFilter = map.magFilter = NearestFilter;
  map.generateMipmaps = false;
  const mesh = new Mesh(shape(), new MeshBasicMaterial({ map }));
  return {
    mesh,
    paint(tone: TerraceTone) {
      draw(c, tone);
      map.needsUpdate = true;
    },
    dispose() {
      map.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    },
  };
}
