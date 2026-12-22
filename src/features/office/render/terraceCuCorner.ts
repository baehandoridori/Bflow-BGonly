import { InstancedMesh, Matrix4, MeshBasicMaterial, type BoxGeometry } from 'three';
import { officeColor } from './officeColor.ts';
import { signDots } from './terraceLettering.ts';
import type { TerraceTone } from './terraceSky.js';
import type { TerraceGlazing } from './terraceGlazing.ts';

// +Z 23길 면의 오른쪽 끝과 +X 29가길 면의 왼쪽 끝이 같은 모서리다.
// 두 벽에 걸친 돌판·창틀·간판의 높이와 돌출 소품의 좌표를 공유한다.
export const cuFlankSheet = [184, 148] as const;
const [W, H] = cuFlankSheet;
type Mix = (a: string, b: string, t: number) => string;

export function paintCuFlank(c: CanvasRenderingContext2D, tone: TerraceTone, mix: Mix) {
  paintCorner(c, tone, mix, true);
  if (tone.wet) {
    c.globalAlpha = .14;
    c.fillStyle = '#1c2733';
    c.fillRect(0, 0, W, H);
    c.globalAlpha = 1;
  }
}

export function paintCorner(c: CanvasRenderingContext2D, tone: TerraceTone, mix: Mix, side: boolean, glass?: TerraceGlazing) {
  const tint = (hex: string) => tone.tint(hex, .66);
  const ink = tint('#272a34'), shade = tint('#545461'), sill = tint('#999997'), trim = tint('#dfded3');
  const box = (x: number, y: number, w: number, h: number, hex: string) => {
    c.fillStyle = hex;
    c.fillRect(x, y, w, h);
  };
  const word = (name: string, center: number, y: number, hex: string, sx = 1) => {
    const glyph = signDots(name)!;
    const x = Math.round(center - glyph.w * sx / 2);
    for (let j = 0; j < glyph.pts.length; j += 2)
      box(x + glyph.pts[j] * sx, y + glyph.pts[j + 1], sx, 1, hex);
  };
  // 붉은 벽돌 상부. 밝은 줄눈은 부위마다 하나씩 엇갈리며 긴 창 대신 작은 외창만 낸다.
  const joint = tint('#90564e'), chalk = tint('#bf8067');
  box(0, 0, W, H, tint('#ac6653'));
  for (let y = 3; y < 77; y += 4) {
    box(0, y, W, 1, joint);
    for (let x = y % 8; x < W; x += 10) {
      box(x, y - 3, 1, 3, joint);
      if ((x + y) % 7 === 0) box(x - 2, y - 1, 2, 1, chalk);
    }
  }
  box(0, 0, W, 2, sill);
  box(0, 2, W, 1, shade);
  // 모서리 배수관, 고정 쇠띠와 벽이 꺾일 때 짧게 지는 그림자.
  const drain = side ? 10 : 177;
  box(drain - 1, 2, 4, 74, tint('#784944'));
  box(drain, 2, 2, 74, tint('#ad9884'));
  for (const y of [9, 28, 53]) box(drain - 1, y, 4, 1, shade);
  if (side) {
    box(0, 1, 3, 74, tint('#754b49'));
    for (let y = 12; y < 63; y += 20) box(51, y, 2, 2, tint('#744640'));
  }
  const blue = tint('#46687b'), gleam = tint('#8aabab');
  for (const x of side ? [87, 112, 159] : [11, 41, 109, 138]) {
    for (let j = 0; j < 3; j++) {
      const y = 8 + j * 24;
      const light = (j + x) % 4 === 0 && tone.m < 1370;
      box(x, y, 13, 14, ink);
      box(x + 1, y + 2, 11, 11, light ? mix(blue, '#ffd596', tone.n * .84) : blue);
      box(x + 2, y + 2, 2, 10, gleam);
      box(x + 3, y + 2, 3, 1, mix(gleam, tone.sky[1], .45));
      if ((j + x) % 3 !== 0) box(x + 8, y + 2, 4, 2 + x % 7, mix(sill, gleam, .23));
      box(x + 1, y + 12, 1, 1, trim);
      box(x + 7, y + 2, 1, 11, shade);
      box(x - 1, y + 14, 15, 1, sill);
      glass?.pane(x + 1, y + 2, 6, 11);
      glass?.pane(x + 8, y + 2, 4, 11);
    }
  }
  if (!side) {
    box(62, 0, 29, 80, tint('#874c44'));
    for (let y = 0; y < 70; y += 25) {
      box(63, y + 4, 26, 17, ink);
      box(64, y + 6, 24, 13, blue);
      for (let x = 69; x <= 84; x += 7) box(x, y + 5, 1, 15, sill);
      box(62, y + 21, 29, 2, trim);
    }
  }
  // 2층 베이지 석재 띠와 창호. 29가길 윗간판은 로드뷰의 크림색·노란색·회색 순서다.
  const stone = tint('#cdc7bc');
  box(0, 77, W, 71, stone);
  box(0, 76, W, 2, trim);
  box(0, 78, W, 2, shade);
  for (let x = 5; x < W; x += 21) box(x, 80, 1, 32, sill);
  for (let y = 84; y < 112; y += 7) box(0, y, W, 1, sill);
  if (side) {
    box(5, 68, 114, 13, shade);
    for (const [i, sign] of ['#e7c17c', '#ecc946', '#71645b'].entries()) {
      const x = 6 + i * 38;
      box(x, 69, 36, 11, tint(sign));
      if (i === 0) word('CAFE', x + 18, 71, tint('#80584a'));
      else if (i === 2) word('3F', x + 9, 71, trim);
      else {
        box(x + 5, 71, 6, 6, tint('#e88158'));
        for (let k = 0; k < 6; k++) box(x + 13 + k * 3, 72, 2, 5 - k % 2, shade);
      }
    }
  }
  const panes = mix(tint('#71979a'), '#ffd99c', tone.n * .71);
  for (let k = 0; k < 11; k++) {
    const x = 4 + k * 16;
    box(x, 86, 16, 18, ink);
    box(x + 1, 87, 14, 15, (k + 1) % 4 ? panes : blue);
    box(x + 2, 88, 2, 12, gleam);
    box(x + 1, 95, 14, 1, shade);
    box(x + 10, 96, 1, 6, ink);
    box(x, 104, 16, 1, trim);
    glass?.pane(x + 1, 87, 14, 8);
  }
  if (side) {
    box(34, 91, 64, 16, shade);
    box(35, 92, 62, 14, tint('#e2bb87'));
    word('DODO HOUSE', 66, 95, tint('#75513c'));
    box(47, 103, 39, 1, tint('#bc8d63'));
    box(111, 96, 25, 11, trim);
    word('DODO', 123, 98, shade);
  }
  const purple = mix(tint('#783ead'), '#a663ed', tone.n * .85);
  const lime = mix('#a5d83d', '#caff70', tone.n);
  const first = side ? 0 : 68, end = side ? 99 : W;
  box(0, 111, W, 37, ink);
  box(first, 111, end - first, 12, purple);
  const center = side ? 51 : 127;
  box(center - 48, 113, 33, 8, lime);
  box(center + 15, 113, 30, 8, lime);
  box(center + 14, 115, 32, 4, lime);
  box(center - 49, 115, 35, 4, lime);
  // Nice to는 가로 3점 글자로 따로 그려, 두 글자가 축소 과정에서 서로 붙지 않게 한다.
  const nice = [
    '#..#.###..##.###..###..#.',
    '##.#..#..#...#.....#..#.#',
    '#.##..#..#...###...#..#.#',
    '#..#..#..#...#.....#..#.#',
    '#..#.###..##.###...#...#.',
  ];
  for (const [j, row] of nice.entries()) {
    for (let k = 0; k < row.length; k++) if (row[k] === '#') box(center - 44 + k, 115 + j, 1, 1, ink);
  }
  word('CU', center, 114, '#fffaf0', 2);
  word('CU', center, 113, '#fffaf0', 2);
  box(first, 123, end - first, 2, shade);
  // 편의점은 야간에도 가게 안쪽이 밝다. 창 뒤 선반과 음료병 줄이 도로까지 보인다.
  const inside = mix(tint('#638082'), '#fff2c9', tone.n * .92);
  const stock = ['#c87a58', '#a9b998', '#e9ca82', '#c4d7d6'].map(tint);
  for (let k = 0; k < 6; k++) {
    const x = first + 2 + k * 16;
    box(x, 126, 15, 18, inside);
    box(x + 1, 127, 13, 1, '#efe9cd');
    if (k === 4) {
      box(x + 7, 127, 1, 17, shade);
      box(x + 5, 133, 1, 5, trim);
      box(x + 9, 133, 1, 5, trim);
    } else {
      for (let j = 0; j < 3; j++) {
        for (let t = 0; t < 4; t++) {
          const rise = (t + 2 * j + k) % 3 === 0 ? 1 : 0;
          box(x + 2 + 3 * t, 132 + 4 * j - rise, 2, 2 + rise, stock[(k * j + t) % 4]);
        }
        box(x + 1, 134 + j * 4, 13, 1, shade);
      }
    }
    if (k === 0 || k === 3 || k === 5) {
      box(x + 1, 128, 6, 9, trim);
      box(x + 2, 129, 4, 3, stock[(k + 2) % 4]);
      box(x + 2, 134, 3, 1, shade);
    }
    glass?.pane(x + 8, 128, 7, 3);
  }
  if (!side) {
    box(166, 126, 16, 18, inside);
    box(168, 128, 12, 6, tint('#bcc195'));
    box(171, 130, 7, 1, ink);
    for (let k = 0; k < 3; k++) {
      box(3 + k * 21, 117, 19, 26, blue);
      box(6 + k * 21, 120, 3, 19, shade);
    }
  } else {
    box(100, 113, 57, 10, tint('#b49779'));
    word('MONOBLOC', 128, 114, '#fff0d5');
    for (let k = 0; k < 4; k++) {
      box(101 + k * 14, 125, 12, 19, mix(blue, '#efb06a', .58 * tone.n));
      box(103 + k * 14, 126, 2, 15, gleam);
    }
    box(157, 85, 27, 59, tint('#47474e'));
    box(161, 88, 19, 24, blue);
  }
  box(0, 144, W, 2, sill);
}

// 원점은 CU의 +X/+Z 모서리 지면. +X면에서 입체 선반과 계단을 29가길 쪽으로 내민다.
export function cuFittings(unit: BoxGeometry, width: number, height: number, depth: number) {
  const transforms: Matrix4[] = [], colors: string[] = [];
  const dz = depth / W, dy = height / H;
  // x·y는 그림판 점, z는 벽 바깥으로 나오는 거리(칸).
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
    transforms.push(new Matrix4().makeScale(d, h * dy, w * dz).setPosition(z, (H - y - h / 2) * dy, -(x + w / 2) * dz));
    colors.push(color);
  };
  const trim = '#e2e1d5', ink = '#323443', metal = '#979b9d';
  // 얇은 금속 처마와 외부 냉장고의 흰 덮개.
  part(0, 123, .095, 99, 1.15, .2, trim);
  part(0, 124, .174, 99, 1, .036, '#696271');
  part(100, 123, .066, 57, 1.1, .14, '#766445');
  transforms.push(new Matrix4().makeScale(width * (W - 68) / W, dy * 1.15, .21)
    .setPosition(-width * (W - 68) / W / 2, (H - 123.575) * dy, .10));
  colors.push(trim);
  for (const x of [10, 34]) {
    part(x, 137, .161, 21, 10, .30, '#555962');
    part(x, 136.1, .14, 21, 1.7, .277, trim);
    part(x, 137.2, .291, 21, .9, .044, metal);
    part(x + 2, 139, .315, 17, 5.6, .016, '#86868a');
    part(x + 4, 140, .327, 12, 1.1, .014, '#d8ceaa');
    part(x + 10, 136.5, .276, 1, 1.1, .025, ink);
    for (const foot of [1, 18]) part(x + foot, 147, .193, 1.5, 1, .16, ink);
  }
  // 둥근 베이가 내민 폭은 가장자리보다 가운데가 크다. 세 층의 흰 띠가 유리창 하단과 이어진다.
  for (let j = 0; j < 3; j++) {
    const y = 2 + j * 25;
    for (const [k, out] of [.085, .19, .253, .19, .085].entries()) {
      const x = 123 + k * 6.5;
      part(x, y, out * .5, 6.5, 25, out + .02, '#914c40');
      part(x, y + 1, out + .017, 6.5, 14, .042, k === 1 || k === 2 ? '#5e8899' : '#466577');
      part(x, y + 1, out + .041, .55, 14, .013, metal);
      part(x, y + 15, out * .5, 6.5, 1.8, out + .112, trim);
    }
  }
  // 29가길 뒤쪽으로 올라가는 계단과 바깥 손잡이.
  for (let i = 0; i < 14; i++) {
    const y = 146 - i * 2, x = 156 + i * 2;
    part(x, y, .181, 2, 2, .366, ink);
    part(x, y, .182, 2, .48, .372, metal);
    if (i % 2 === 0) part(x + .2, y - 8, .352, .46, 8.4, .027, metal);
  }
  const rail = new Matrix4().makeRotationX(Math.atan2(dy, dz));
  const length = 28 * Math.hypot(dy, dz);
  rail.multiply(new Matrix4().makeScale(.038, .032, length));
  transforms.push(rail.setPosition(.35, 24 * dy, -170 * dz));
  colors.push(trim);
  // 사진에서 상단에 보이는 흰색 옥상 안전 난간과 얇은 파라펫 안쪽의 그늘.
  for (const x of [12, 51, 90]) {
    part(x, -5, 0, 38, .58, .031, trim);
    for (let k = 0; k <= 4; k++) part(x + k * 9, -5, 0, .52, 5.1, .031, metal);
  }
  const mesh = new InstancedMesh(unit, new MeshBasicMaterial(), transforms.length);
  mesh.name = 'cu-29ga-entrance';
  mesh.material.defines = { TL_SHOPFRONT: 1 };
  transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
  return {
    mesh,
    paint(tone: TerraceTone) {
      const cache = new Map<string, ReturnType<typeof officeColor>>();
      colors.forEach((hex, i) => {
        if (!cache.has(hex)) cache.set(hex, officeColor(tone.tint(hex, .63)));
        mesh.setColorAt(i, cache.get(hex)!);
      });
      mesh.instanceColor!.needsUpdate = true;
    },
    dispose() { mesh.material.dispose(); mesh.dispose(); },
  };
}
