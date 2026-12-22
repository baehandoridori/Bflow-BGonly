import { DataTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry } from 'three';
import type { TerraceTone } from './terraceSky.js';
import { sideJunction } from './terraceSite.ts';
import { campus } from './terraceHongmun.ts';

/**
 * 서교동. 칼리오페 입구 중앙을 기준으로 테라스에서 볼 때 왼쪽이 +x, 건물 뒤가 +z.
 * OSM 172023118, 172023122, 218976037, 299767124 (© OpenStreetMap contributors).
 * 주요 굴곡과 길이 만나는 순서를 유지하되 간판 폭·고저차를 도트 축척에 맞게 압축했다.
 * 아래 식은 차와 노면이 함께 쓴다. 전면의 붉은 길은 CU 앞을 지나 오른쪽으로 내려간다.
 */
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => t * t * (3 - 2 * t);
export function lane23(x: number) {
  // 가로로 이어지는 23길은 사무실 우측 모퉁이에서 북서쪽으로 꺾인다.
  const t = -x - 17.5;
  return -3.84 + (t <= 0 ? 0 : t < 5 ? .033 * t * t : .33 * (t - 2.5));
}
export const wausan = (z: number) => 24.25 + .042 * Math.max(streetStart, z) + .67 * ease(clamp((streetStart - z) / 12));
export const hongik = (x: number) => 22 + (25 - x) * .314;
export const lane29 = (z: number, branchX = sideJunction) => branchX + (z + 10) * .03;
export function roadGrade(x: number, z: number) {
  const hill = -1.94 * ease(clamp((-x - 25) / 12)) * ease(clamp((x + 54) / 8));
  return hill * ease(clamp((z + 10) / 7)) * ease(clamp((23 - z) / 9));
}
// 경사와 평지가 만나는 꺾임점까지 포함한다. 네 모서리만 재면 건물 중앙에 틈이 생긴다.
export function foundation(x0: number, x1: number, z0: number, z1: number) {
  let low = 0, high = -Infinity;
  for (const x of [x0, x1, -46, -37, -25]) for (const z of [z0, z1, -3, 14]) {
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const y = roadGrade(x, z);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return { high, low };
}
export const streetStart = -10;
// 차는 와우산로의 T자 교차로에서 홍익로로 돈다. 두 모퉁이는 접선이 이어지는 원호.
export const routeLength = 150;
export function streetRoute(s: number, offset: number) {
  let x: number, z: number;
  const turn = Math.PI * 1.5;
  if (s <= 75) {
    x = s - 54; z = lane23(x) + offset;
  } else if (s < 75 + turn) {
    const a = (s - 75) / 3;
    x = 21 + (3 - offset) * Math.sin(a); z = -.84 - (3 - offset) * Math.cos(a);
  } else if (s < 95 + turn) {
    const t = (s - 75 - turn) / 20;
    x = 24 + ease(t) - offset; z = -.84 + t * 20;
  } else if (s < 95 + 2 * turn) {
    const a = (s - 95 - turn) / 3;
    x = 22 + (3 - offset) * Math.cos(a); z = 19.16 + (3 - offset) * Math.sin(a);
  } else {
    const k = s - 95 - turn * 2;
    x = 22 - k;
    z = 22.16 + (.782 + .314 * k) * ease(clamp(k / 5)) - offset;
  }
  return { x, z, y: roadGrade(x, z) };
}

const W = 108, D = 36 - streetStart, px = 12;
const width = W * px, height = D * px;
// 본판 바깥으로 나가는 도로만 12조각으로 나누어 텍스처 끝 16줄에 붙인다.
const tail = { left: 21, right: 28, start: -26, pieces: 12 };
const tailWidth = (tail.right - tail.left) * px;
const tailRows = (streetStart - tail.start) * px / tail.pieces;
const atlasHeight = height + tailRows;
const colors = [
  '#817e87', '#938f94', '#a19da1', '#b2acaa', '#bdb8b4', '#77717a', '#605c67', '#444554',
  '#9f5f5f', '#a86461', '#ad6965', '#b3756b', '#865359', '#633e4b', '#caab7d', '#ebbd68',
  '#535761', '#595c68', '#5f616c', '#66646b', '#767379', '#bfb9aa', '#dbd6c6', '#eee9d8',
  '#555b58', '#838975', '#b69e84', '#565964', '#626671', '#ac8a86', '#927578', '#393946',
  '#ac8173', '#bf8e78', '#d39979', '#d7a04d', '#716769',
];
const red = 9, gray = 17, yellow = 15, white = 22, curb = 4;
const mod = (v: number, n: number) => ((v % n) + n) % n;
const cos = Math.cos(campus.yaw), sin = Math.sin(campus.yaw);
// 교문 앞 네 개 차로가 만나는 면. 정문 자체의 횡단보도는 건물과 함께 그린다.
function gateCorner(x: number, z: number, h: number, dx: number, dz: number) {
  const along = (x - campus.x) * cos - (z - campus.z) * sin;
  const across = (x - campus.x) * sin + (z - campus.z) * cos;
  const a = Math.abs(across), u = Math.floor(along * px), v = Math.floor(across * px);
  const asphalt = h < 8 ? 16 : h > 93 ? 18 : gray;
  // 대각선 횡단보도에는 가운데 한 줄을 띄운다. 진입로의 폭과 방향에 맞춘다.
  if (along >= -27.47 && along < -24.74 && a < 4.87) {
    if (along < -25.02 && Math.abs(along + 26.23) > .105 && mod(v + 3, 7) < 4)
      return h < 8 ? 21 : white;
    return asphalt;
  }
  if (along >= -24.74 && a < 4.87) return asphalt;
  if ((across > 4.87 && along >= -27.47) || (across < -4.87 && dx > 2.65)) {
    if (a < 5.08 || across < 0 && dx < 2.82) return curb;
    if (a < 5.39 && along > -27.4 && along < -24.85) return 33;
    if (along > -27.47 && along < -24.78 && a < 5.66) return 35;
    if (a < 12 && along < -17.84) {
      if (a > 5.66 && a < 10.4 && mod(Math.floor((a - 5.67) * 12), 17) < 3) return 34;
      return mod(v, 5) === 0 || mod(u + 5 * Math.floor(v / 5), 10) === 0 ? 36 : h > 85 ? 33 : 32;
    }
    return 2;
  }
  const outer = 2.36 + 5.95 * ease(clamp((x - 21.4) / 4.1));
  if (dz > outer) return dz < outer + .19 ? curb : 2;
  if (dz > outer - .18 && x < 25.4) return yellow;
  if (dx < -2.65 && dz < -2.36) return 2;
  const radius = Math.hypot(x - 23.57, z - 22.15);
  if (radius < .39) return radius > .3 ? 20 : mod(u + v, 3) ? 7 : 5;
  return asphalt;
}
function paving(x: number, z: number, h: number, branchX: number) {
  const u = Math.floor(x * px), v = Math.floor(z * px);
  const dx = x - wausan(z), dz = z - hongik(x), side = x - lane29(z, branchX), lane = z - lane23(x);
  const d = Math.abs(dx), r = Math.abs(dz);
  const junction = x < 25 && x > 20.5 && Math.abs(lane) < 2.6;
  if (junction && x > 20.75 && x < 21.85 && Math.abs(lane) < 2.15 && mod(v, 6) < 3) return white;
  if (x >= 21.8 && x < 36 && z >= 19.16 && z < 34) return gateCorner(x,z,h,dx,dz);
  if (x >= 27.5 && x < 34 && z >= 11.45 && z < 19.16 && dx > 2.65)
    return gateCorner(x,z,h,dx,dz);
  // 진행 방향에 맞춰 그린 흰 화살표. 정지선과 보행자 통로를 비운다.
  if (z > 11.6 && z < 14.25 && dx < -.34 && dx > -2.38) {
    const lateral = Math.abs(dx + (dx > -1.32 ? .73 : 1.9));
    if (z > 13.14 ? lateral < (14.25 - z) * .38 : lateral < .094) return white;
  }
  if (z < streetStart && d >= 2.65) {
    if (d < 2.83) return curb;
    return mod(v, 7) === 0 || mod(u + 6 * Math.floor(v / 7), 12) === 0 ? 1 : 3;
  }
  // 큰길 두 개는 하나의 교차로에서 만난다. 모서리 보도도 같은 경계에서 깎는다.
  if ((x < 22 || z < 19.16) && ((d < 3.27 && dz < 2.94) || (r < 2.94 && dx < 3.27))) {
    if ((d < 2.65 && dz < .4) || (r < 2.36 && dx < .4)) {
      if (d < 2.65 && (dz < -2.36 || dx > 0)) {
        if (Math.abs(z - 16.85) < .87 || Math.abs(z + 7.3) < .83 || Math.abs(z - .15) < .78)
          return mod(u, 7) < 4 ? white : gray;
        if (Math.abs(z - 15.32) < .09 || Math.abs(z + 8.6) < .1) return white;
        if (Math.abs(d - .16) < .068 && dz < -2.75) return yellow;
        if (Math.abs(d - 1.32) < .076 && mod(v, 38) < 19 && dz < -2.8 && !junction) return 21;
        if (d > 2.4 && (!junction || dx > 0)) return d > 2.5 ? 7 : yellow;
      } else if (r < 2.36 && dx < -2.68) {
        if (Math.abs(dx + 4.4) < .88) return mod(v, 7) < 4 ? white : gray;
        if (Math.abs(r - .16) < .07) return yellow;
        if (Math.abs(r - 1.27) < .07 && mod(u, 38) < 18) return 21;
        if (r > 2.14) return r > 2.26 ? 7 : yellow;
      }
      return gray + (h < 8 ? -1 : h > 91 ? 1 : 0);
    }
    if (!junction) return d < 2.83 && dz < 0 || r < 2.56 && dx < 0 ? curb : 2;
  }
  // 회색 골목에서 나온 차선은 붉은 도로의 경계까지만 이어진다. 모퉁이는 좁게 벌린다.
  if (z >= streetStart && lane < -2.13 && x < -16) {
    const margin = Math.abs(side) - 2.02 - .72 * ease(clamp((lane + 3.8) / 1.67));
    if (margin < 0) {
      if (Math.abs(side) > 1.77 && Math.abs(side) < 1.91 && lane < -3.35 && mod(v, 37) < 25) return yellow;
      if ((Math.abs(side) < .105 && z > -7 && z < -5.82) || (z >= -7.73 && z < -6.95 && Math.abs(side) < (z + 7.73) * .6)) return white;
      return h < 10 ? 16 : h > 87 ? 19 : 18;
    }
    if (margin < .16) return curb;
    if (margin < 1.26) return mod(v, 5) === 0 || mod(u, 9) === 0 ? 0 : 3;
  }
  if (x < 24 && Math.abs(lane) < 2.28) {
    if (x > -27.5 && x < -26.1 && Math.abs(lane) < 1.85) return mod(u + Math.round(lane * px), 12) < 6 ? 15 : 23;
    if (x < -23.6 && x > -24.96 && Math.abs(Math.hypot(x + 24.28, lane) - .62) < .087) return white;
    if (x > 20.26 && x < 20.43) return white;
    if (Math.abs(lane) > 2.13) return mod(u, 53) < 10 ? 7 : 12;
    if (Math.abs(lane) > 1.93 && Math.abs(lane) < 2.06 && mod(u, 54) < 37 && x < 20) return h > 12 ? yellow : 14;
    return h < 12 ? red - 1 : h > 94 ? 11 : Math.abs(lane) < 1.6 && Math.abs(lane) > .65 ? red : 10;
  }
  if (z > lane23(x) + 2.27 && z < 1.36 && x < -8.9 && x > -12.43) {
    if (Math.abs(z - .55) < .18 || Math.abs(z - lane23(x) - 2.46) < .1) return mod(u, 2) ? 7 : 5;
    if (Math.abs(x + 10.68) > 1.45) return curb;
    return mod(u, 9) === 0 ? 0 : 2;
  }
  if (Math.abs(lane) < 3.8 && x < 22) {
    const dy = Math.floor((Math.abs(lane) - 2.28) * px);
    if (dy < 3) return mod(u, 17) === 0 ? 5 : dy === 0 ? 6 : curb;
    if (dy < 6 && mod(u, 58) < 8) return mod(u, 2) ? 7 : 1;
    return dy % 5 === 3 || mod(u + Math.floor(dy / 5) * 6, 12) === 0 ? 1 : h > 94 ? 2 : 3;
  }
  // 포장재 구분. 뒷마당의 주차면과 진입로, 줄눈과 건물 아래 닿는 그늘.
  if (x < -7.35 && x > -13.6 && z > 1.35 && z < 16.4) {
    if (z < 4.29 && x < -11.46) {
      if (z > 2.9 && z < 3.22) return mod(u, 4) < 2 ? 7 : 14;
      return mod(v, 5) ? 1 : 5;
    }
    if (z < 3.6 && x > -8.45) return mod(v, 4) === 0 ? 5 : 0;
    if (x < -11.1 && z > 4.3 && (mod(v, 18) < 1 || x < -13.35)) return 22;
    if (x > -8.18 && z < 6.7) return 5;
    if (z < 6 && Math.abs(x + 10.24) < .34 && Math.abs(z - 2.48) < .33) return mod(v, 2) ? 7 : 5;
    if (z > 4.2 && z < 4.4 && x > -10.3) return 5;
    return h < 7 ? 16 : z < 7 && x < -10.9 ? 27 : 19;
  }
  if (z > 7 && z < 16.6 && x > -6.9 && x < 20) {
    // 뒤채의 비상문 앞으로 통로를 비우고 길 건너 동의 벽에 주차면을 붙인다.
    if (z > 13.3 && z < 15.9 && x > -5.7 && x < 5.7 && (mod(u, 17) === 0 || Math.abs(z - 15.8) < .06)) return 21;
    if (z > 12.8 && z < 13 && x < 5.7) return mod(u,4) === 0 ? 5 : 7;
    if (x < 6.2) return h < 12 ? 16 : h > 91 ? 18 : 17;
    return h < 15 ? 27 : 28;
  }
  if (z < 1 && z > -.27 && x > -7.4 && x < 20.5) return 6;
  if (z > 1 && x < -13 && Math.abs(lane) < 4.7) return 5;
  const block = mod(v, 8);
  if (x < -23 || x > 28) return block === 0 || mod(u + (v >> 3) * 7, 14) === 0 ? 5 : (h > 87 ? 1 : 0);
  return block === 0 || mod(u, 10) === 0 ? 0 : (h > 85 ? 2 : 1);
}

// 좌표별 포장/선은 한 번만 계산한다. 날씨가 바뀌면 색상표를 갱신한다.
let layout: { branchX: number; cells: Uint8Array } | undefined;
export function junctionPalette(branchX = sideJunction) {
  if (layout?.branchX === branchX) return layout.cells;
  const cells = new Uint8Array(width * atlasHeight);
  for (let j = 0; j < tailRows * tail.pieces; j++) {
    const col = Math.floor(j / tailRows) * tailWidth, z = tail.start + (j + .5) / px;
    for (let i = 0; i < tailWidth; i++) {
      const x = tail.left + (i + .5) / px;
      cells[(tailRows - 1 - j % tailRows) * width + col + i] = paving(x, z, ((i * 277 + j * 1619) ^ (j * i * 7)) % 100, branchX);
    }
  }
  for (let i = 0; i < width; i++) {
    const x = (i + .5) / px - W / 2;
    for (let j = 0; j < height; j++) {
      const z = (j + .5) / px + streetStart;
      const h = ((i * 277 + j * 1619) ^ (j * i * 7)) >>> 0;
      cells[(atlasHeight - j - 1) * width + i] = paving(x, z, h % 100, branchX);
    }
  }
  // 내리막 어린이보호구역의 속도 표시. 진행 방향에서 읽히게 돌려 찍는다.
  for (const [index, row] of ['1110111','0010101','1110101','0010101','1110111'].entries()) {
    for (let k = 0; k < row.length; k++) if (row[k] === '1') {
      const x = -24.28 + (.18 - .09 * index), z = lane23(-24.28) + (k - 3) * .09;
      cells[(atlasHeight - 1 - Math.round((z - streetStart) * px)) * width + Math.round((x + W / 2) * px)] = white;
    }
  }
  // 맨홀의 이중 금속 테두리와 살.
  for (const x of [-40, -28, -17, -9, 3, 16]) {
    const at = (atlasHeight - 1 - Math.round((lane23(x) - streetStart + .42) * px)) * width + Math.round((x + W/2) * px);
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const radius = dx * dx + dz * dz;
      if (radius <= 16) cells[at + dx + dz * width] = radius > 10 ? 7 : (dx + dz) % 2 ? 5 : 6;
    }
  }
  layout = { branchX, cells };
  return cells;
}

export function junctionSurface(branchX = sideJunction) {
  const grid = new PlaneGeometry(W, D, W, D);
  grid.rotateX(-Math.PI / 2);
  grid.translate(0, .012, streetStart + D / 2);
  const pos = grid.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, .012 + roadGrade(pos.getX(i), pos.getZ(i)));
  // 기존 골목 지면은 그대로 두고 와우산로 한 줄만 연장한다. 같은 재질과 인덱스 버퍼를 쓴다.
  const uv = grid.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, (tailRows + height * uv.getY(i)) / atlasHeight);
  const points = Array.from(pos.array), coords = Array.from(uv.array), indices = Array.from(grid.getIndex()!.array);
  for (let k = 0; k < tail.pieces; k++) {
    const start = points.length / 3, z = tail.start + k * tailRows / px, u = k * tailWidth / width;
    points.push(tail.left,.012,z, tail.right,.012,z, tail.left,.012,z+tailRows/px, tail.right,.012,z+tailRows/px);
    coords.push(u,tailRows/atlasHeight, u+tailWidth/width,tailRows/atlasHeight, u,0, u+tailWidth/width,0);
    indices.push(start, start+2, start+1, start+1, start+2, start+3);
  }
  // 원경 바닥은 지평선에서 사라진다. 뒤편 세 동의 기단(z=47.7)까지
  // 기존 아틀라스의 보도 부분(x=-6..6, z=11..23)만 이어 깔아 노면과 하늘 사이의 틈을 막는다.
  const end = streetStart + D, u0 = .5 - 6 / W, u1 = .5 + 6 / W;
  const v0 = (tailRows + (end - 11) * px) / atlasHeight, v1 = (tailRows + (end - 23) * px) / atlasHeight;
  for (let x = -W / 2; x < W / 2; x += 12) {
    const k = points.length / 3;
    points.push(x,.012,end, x+12,.012,end, x,.012,end+12, x+12,.012,end+12);
    coords.push(u0,v0, u1,v0, u0,v1, u1,v1);
    indices.push(k,k+2,k+1, k+1,k+2,k+3);
  }
  grid.setAttribute('position', new Float32BufferAttribute(points,3));
  grid.setAttribute('uv', new Float32BufferAttribute(coords,2));
  grid.deleteAttribute('normal');
  grid.setIndex(indices);
  grid.computeVertexNormals();
  const cells = junctionPalette(branchX);
  const bytes = new Uint8Array(cells.length * 4);
  const map = new DataTexture(bytes, width, atlasHeight);
  map.minFilter = map.magFilter = NearestFilter;
  const mat = new MeshBasicMaterial({ map });
  mat.defines = { ...mat.defines, TL_RAIN_RECEIVER: 1 };
  const mesh = new Mesh(grid, mat);
  const rgba = new Uint32Array(bytes.buffer);
  return { mesh, paint(tone: TerraceTone) {
    const swatches = colors.map((hex, i) => {
      const snow = tone.snow && (i < 6 || i === 11 || i === 19 || i === 27);
      const col = parseInt(tone.tint(snow ? '#d3dae1' : hex, .7).slice(1), 16);
      const factor = tone.wet && !snow ? .83 : 1;
      return (col >> 16) * factor & 255 | (((col >> 8) & 255) * factor << 8) | ((col & 255) * factor << 16) | 0xff000000;
    });
    for (let i = 0; i < cells.length; i++) rgba[i] = swatches[cells[i]];
    map.needsUpdate = true;
  }, dispose() { map.dispose(); mat.dispose(); grid.dispose(); } };
}
