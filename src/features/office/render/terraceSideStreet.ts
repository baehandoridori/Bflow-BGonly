import { DataTexture, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, Vector3 } from 'three';
import type { BoxGeometry, Color } from 'three';
import { officeColor } from './officeColor.ts';
import { lane29, streetStart } from './terraceJunction.ts';
import type { TerraceTone } from './terraceSky.js';

// 와우산로23길과 만나는 입구는 terraceJunction이 그리고, 그 경계부터 사무실 뒤까지 이어진다.
// 길 안을 볼 때 왼쪽 편의점 뒤 점포들은 차로를 따라 물러나고, 오른쪽 사무실 외벽은 직선이다.
const west = -3.68, east = 3.4;
const swatches = [
  '#5f616c', '#595c68', '#66646b', '#ebbd68', '#dbd6c6', '#444554', '#77717a',
  '#a19da1', '#bdb8b4', '#b2acaa', '#938f94', '#817e87', '#4c4d54', '#88878b',
];
const yellow = 3, chalk = 4;
const oneWay = [
  ['.##...#', '#..#..#', '#..#..#', '.##...#', '......#', '.######', '......#', '.######', '.#.....', '.######'],
  ['#..#.#.', '####.#.', '#..#.##', '####.#.', '.....#.', '..###..', '.#...#.', '.#...#.', '..###..', '.......'],
  ['.#####.', '.#.....', '.#####.', '.#.....', '.#####.', '...#...', '#######', '..###..', '.#...#.', '..###..'],
  ['.#..#.#', '###.#.#', '....###', '.#..#.#', '#.#.#.#', '.#.....', '..###..', '.#...#.', '.#...#.', '..###..'],
];

/** 한 번만 계산한 팔레트 인덱스. 두 변의 폭이 달라져도 차선은 중앙의 진행 축을 따라간다. */
function pavement(width: number, height: number, length: number, left: number) {
  const cells = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    const away = (j + .5) * length / height;
    const z = streetStart - away, center = lane29(z, 0);
    for (let i = 0; i < width; i++) {
      const x = left + (i + .5) * (east - left) / width;
      const side = x - center, a = Math.abs(side);
      const hash = (((i + 7) * 1619) ^ ((j + 33) * 277) ^ (i * j * 7)) >>> 0;
      const noise = hash % 97;
      let color = noise < 9 ? 1 : noise > 84 ? 2 : 0;
      if (a >= 2.02) {
        // 분할 보도블록, 경계석과 하수구.
        const row = Math.floor((a - 2.02) * 16);
        color = row < 3 ? j % 17 === 0 ? 6 : 8
          : row % 5 === 3 || (j + Math.floor(row / 5) * 6) % 12 === 0 ? 10 : noise > 69 ? 7 : 9;
        if (row < 5 && (j + (x > 0 ? 19 : 0)) % 85 < 9) color = j % 2 ? 5 : 11;
        if (side < west + .24 || x > east - .18) color = 11;
      } else if (a > 1.77 && a < 1.91 && ((Math.floor(z * 12) % 37) + 37) % 37 < 25) {
        color = yellow;
      } else {
        const ring = Math.hypot(side + .68, (away + 5.4) % 10.6 - 5.3);
        if (ring < .32) color = ring > .26 || ring < .18 && (i + j) % 3 ? 12 : 13;
        const offset = (away - 3.3) % 13.5;
        if ((offset >= 0 && offset < 1.28 && a < .084) ||
          (offset >= 1.28 && offset < 2.13 && a < (2.13 - offset) * .47)) color = chalk;
        // 글자는 23길에서 접근하는 방향으로 읽힌다. 화살촉도 같은 방향(-Z)을 향한다.
        if (away > .72 && away < 2.13) {
          const u = Math.floor(side * 12 + 15.5), v = Math.floor((2.13 - away) * 7.1);
          if (u >= 0 && u < 31 && oneWay[u >> 3][v]?.[u % 8] === '#') color = chalk;
        }
      }
      cells[j * width + i] = color;
    }
  }
  return cells;
}

export function createSideStreet(unit: BoxGeometry, cx: number, farZ: number, ground: number, branchX: number, endZ: number) {
  const group = new Group();
  group.name = 'wausan-29ga';
  group.position.set(cx + branchX, ground + .019, farZ + streetStart);
  const length = Math.max(1, streetStart - endZ);
  const left = west + lane29(streetStart - length, 0);
  const width = Math.ceil((east - left) * 16), height = Math.ceil(length * 16);
  const cells = pavement(width, height, length, left);
  const pixels = new Uint8Array(cells.length * 4);
  const map = new DataTexture(pixels, width, height);
  map.minFilter = map.magFilter = NearestFilter;
  const material = new MeshBasicMaterial({ map });
  material.defines = { TL_RAIN_RECEIVER: 1 };
  const plane = new PlaneGeometry(east - left, length);
  plane.rotateX(-Math.PI / 2);
  plane.translate((left + east) / 2, 0, -length / 2);
  // 입구 쪽 왼쪽 꼭짓점만 맞춘다. UV도 함께 잘라 맨홀과 화살표의 비율을 고정한다.
  plane.attributes.position.setX(2, west);
  plane.attributes.uv.setX(2, (west - left) / (east - left));
  group.add(new Mesh(plane, material));

  const matrices: Matrix4[] = [], colors: string[] = [];
  const scale = new Vector3();
  const box = (x: number, y: number, z: number, w: number, h: number, depth: number, shade: string, pitch = 0) => {
    matrices.push(new Matrix4().makeRotationX(pitch).scale(scale.set(w, h, depth)).setPosition(x, y, z));
    colors.push(shade);
  };
  const dark = '#333746', iron = '#676977', metal = '#b2b3ad', safety = '#efb548';
  // 전주와 처진 선은 모두 CU 쪽 보도를 따른다. 전선의 각 구간은 실제 끝점을 공유한다.
  const poleX = -3.16;
  let prev: number | undefined;
  for (const z of [-7, -20, -32]) {
    if (-z + 1 > length) break;
    box(poleX, 3.12, z, .163, 6.24, .163, '#83858c');
    box(poleX, .57, z, .202, 1.13, .204, safety);
    for (const y of [.22, .52, .82, 1.17, 3.26, 3.97]) box(poleX, y, z, .216, .093, .22, dark);
    for (const y of [5.24, 5.93]) box(poleX + .39, y, z, 1.46, .093, .103, iron);
    if (prev === undefined) {
      box(poleX + .21, 4.28, z, 1.06, .103, .53, dark);
      for (const x of [poleX - .09, poleX + .45]) {
        box(x, 4.61, z, .36, .58, .37, '#929994');
        box(x, 4.93, z, .411, .068, .415, metal);
        for (const y of [4.43, 4.5, 4.7]) box(x, y, z, .394, .03, .394, iron);
      }
      box(poleX, 1.91, z, .49, .54, .165, '#296099');
      box(poleX, 1.96, z + .091, .327, .079, .023, '#f0eee5');
      box(poleX, 1.83, z + .091, .086, .232, .023, '#f0eee5');
    }
    for (const dx of [-.17, .39, .94]) {
      const x = poleX + dx;
      box(x, 6.064, z, .048, .273, .047, dark);
      for (const y of [6, 6.09, 6.17]) box(x, y, z, .118, .049, .105, metal);
      if (prev === undefined) continue;
      const dz = (prev - z) / 6;
      for (let i = 0; i < 6; i++) {
        const a = 6.18 - .53 * Math.sin(i * Math.PI / 6);
        const b = 6.18 - .53 * Math.sin((i + 1) * Math.PI / 6);
        box(x, (a + b) / 2, prev - (i + .5) * dz, .022, .023, Math.hypot(b - a, dz), dark, Math.atan2(b - a, dz));
      }
    }
    prev = z;
  }
  // 사무실 외벽 아래 화단의 녹지와 화강석 턱.
  for (const z of [-4.5, -10.8, -21.4, -26.8, -35.5]) {
    if (-z + 1.44 > length) break;
    box(2.94, .105, z, .66, .21, 2.84, '#888685');
    box(2.94, .233, z, .71, .061, 2.94, '#c7c1b3');
    for (let i = 0; i < 5; i++) {
      const h = .32 + (i % 3) * .12;
      box(2.92, .257 + h / 2, z - 1.06 + .53 * i, .57, h, .53, i % 2 ? '#547461' : '#416356');
      box(2.99, .252 + h, z - 1.06 + .53 * i, .415, .116, .412, '#709061');
    }
  }
  const parts = new InstancedMesh(unit, new MeshBasicMaterial(), matrices.length);
  matrices.forEach((matrix, i) => parts.setMatrixAt(i, matrix));
  group.add(parts);
  const rgba = new Uint32Array(pixels.buffer);
  function paint(tone: TerraceTone) {
    const palette = swatches.map((hex, i) => {
      const snow = tone.snow && (i === 2 || i === 7 || i === 9);
      const col = parseInt(tone.tint(snow ? '#d3dae1' : hex, .7).slice(1), 16);
      const factor = tone.wet && !snow ? .83 : 1;
      return (col >> 16) * factor & 255 | (((col >> 8) & 255) * factor << 8) | ((col & 255) * factor << 16) | 0xff000000;
    });
    for (let i = 0; i < cells.length; i++) rgba[i] = palette[cells[i]];
    map.needsUpdate = true;
    const paintColors = new Map<string, Color>();
    colors.forEach((hex, i) => {
      let color = paintColors.get(hex);
      if (!color) {
        color = officeColor(tone.tint(tone.snow && hex === '#709061' ? '#d1d9da' : hex, .68));
        paintColors.set(hex, color);
      }
      parts.setColorAt(i, color);
    });
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
  }
  return { group, paint, dispose() {
    group.clear();
    parts.dispose(); parts.material.dispose();
    plane.dispose(); material.dispose(); map.dispose();
  } };
}
