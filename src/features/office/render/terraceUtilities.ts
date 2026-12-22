import {
  BoxGeometry, BufferGeometry, DataTexture, Float32BufferAttribute, InstancedMesh, LineBasicMaterial,
  LineSegments, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, Vector3,
} from 'three';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';

/** 정면 그림의 왼쪽은 -Z 방향을 보는 건물에서는 세계 좌표의 오른쪽이다. */
export function storeLightX(x0: number, x1: number, count: number, index: number, far: boolean): number {
  const distance = (index + .5) * (x1 - x0) / count;
  return far ? x1 - distance : x0 + distance;
}

type Part = [number, number, number, number, number, number, string, number?, number?];
type Endpoint = [number, number, number];
type Wire = (a: Endpoint, b: Endpoint, sag: number, steps?: number) => void;

/** 와우산로29가길. 가까이서만 글자를 읽고, 멀어지면 가는 획이 번쩍이지 않게 밉맵으로 줄인다. */
function roadName() {
  const letters = [
    '.##..#./#..#.#./#..#.#./.##..##/.....#./..#..#./..#..#./#####.#./.....#.',
    '..###../.#...#./.#...#./..###../......./#######/...#.../...#.../...#...',
    '.#...#./.#...#./#.#..##/#..#.#./.....#./......./.#...../.#...../.######',
    '.#####./.....#./.#####./.#...../.#####./......./...#.../...#.../#######',
    '.###./#...#/....#/...#./..#../.#.../#..../#..../#####',
    '.###./#...#/#...#/.####/....#/....#/...#./..#../.#...',
    '.....#./####.#./...#.#./...#.#./..#..##/..#..#./.#...#./#....#./.....#.',
    '####..#/...#..#/..#...#/.#....#/.######/......#/.######/.#...../.######',
  ];
  const w = 74, h = 16;
  const bytes = new Uint8Array(w * h * 8);
  const blue = [29, 67, 146, 255];
  for (let i = 0; i < bytes.length; i += 4) bytes.set(blue, i);
  const arrow = '......./....#../.....#./......#/#######/......#/.....#./....#../.......';
  const left = arrow.split('/').map(row => [...row].reverse().join('')).join('/');
  // 한 판에 양면을 넣어 뒤에서 봐도 글자를 바로 읽고, 화살표만 같은 길을 가리킨다.
  const face = new BufferGeometry(), vertices: number[] = [], normals: number[] = [], uv: number[] = [];
  for (let side = 0; side < 2; side++) {
    const glyphs = side ? [left, ...letters] : [...letters, arrow];
    let x = 3;
    for (const letter of glyphs) {
      const rows = letter.split('/');
      rows.forEach((row, y) => {
        const start = (((side + 1) * h - y - 4) * w + x) * 4;
        for (let i = 0; i < row.length; i++) if (row[i] === '#') bytes.fill(255, start + i * 4, start + i * 4 + 3);
      });
      x += rows[0].length + 1;
    }
    const sign = side ? -1 : 1;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      vertices.push((u - .5) * 1.42 * sign, (v - .5) * .31, sign * .043);
      normals.push(0, 0, sign);
      uv.push(u, (v + side) * .5);
    }
  }
  face.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  face.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  face.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  face.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const map = new DataTexture(bytes, w, h * 2);
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return new Mesh(face, new MeshBasicMaterial({ map }));
}

/** 2026년 8월 거리뷰의 칼리오페 출입구와 맞은편 주차장. 원근을 압축한 골목 안에서만 선을 잇는다. */
function seogyoJunction(parts: Part[], lamps: Part[], wire: Wire, cx: number, ground: number, farZ: number) {
  const p = (x: number, h: number, z: number): Endpoint => [cx + x, ground + h, farZ + z];
  const box = (x: number, h: number, z: number, w: number, height: number, d: number, color: string, pitch?: number, yaw?: number) =>
    parts.push([...p(x, h, z), w, height, d, color, pitch, yaw]);
  const iron = '#505461', dark = '#303240', pale = '#c3c2b6', blue = '#234e9c';
  const x = -7.72, z = -1.58, tx = -13.16, tz = 6.73;
  // 모퉁이의 가는 기둥에는 변압기 대신 단자함, 여분의 통신선, 전단지와 돌출형 도로명판이 있다.
  const band = '#94979d', cable = '#24273a', porcelain = '#586478';
  box(x, 1.93, z, .135, 3.86, .135, iron);
  box(x, 3.85, z, .17, .06, .17, pale);
  box(x, .11, z, .17, .22, .17, dark);
  box(x, .73, z - .07, .23, .88, .05, '#e7c357');
  for (let i = 0; i < 4; i++) box(x, .47 + i * .16, z - .1, .12, .075, .015, dark);
  box(x, 1.41, z - .09, .47, .53, .035, '#e5cbc1');
  box(x, 1.51, z - .115, .37, .07, .02, '#a16472');
  box(x, 1.3, z - .115, .26, .05, .02, pale);
  for (const [dx, y, height] of [[.13, 1.94, .43], [-.13, 2.36, .31], [.13, 2.81, .29]]) {
    box(x + dx, y, z, .22, height, .19, '#d3cbbb');
    box(x + dx, y, z - .1, .18, height - .06, .03, '#e2decf');
    box(x + dx, y + .04, z - .12, .11, .05, .02, porcelain);
    wire(p(x + dx, y - height / 2, z), p(x, y - height / 2, z), .12, 6);
  }
  for (const side of [-1, 1]) box(x + side * .2, 2.47, z - .13, .24, .23, .06, pale, -.36, side * .59);
  box(x, 2.47, z - .07, .48, .06, .1, iron);
  for (const h of [1.67, 2.61, 3.21, 3.6, 3.76]) box(x, h, z, .2, .055, .22, band);
  // 상단 케이블 고리와 묶음띠. 원의 시작과 끝을 고정구에 연결한다.
  const coil = (px: number, h: number, pz: number, radius: number) => {
    for (let turn = 0; turn < 2; turn++) {
      const point = (a: number) => p(px + Math.sin(a) * (radius - turn * .027),
        h + (Math.cos(a) - 1) * radius * 1.14, pz - turn * .015);
      for (let i = 0; i < 18; i++) wire(point(i * Math.PI / 9), point((i + 1) * Math.PI / 9), 0, 1);
    }
    box(px, h, pz, .09, .065, .08, cable);
  };
  coil(x + .045, 3.76, z - .105, .18);
  for (const dx of [-.055, 0, .055]) wire(p(x + dx, 1.67, z - .08), p(x + dx, 3.61, z - .08), 0, 1);
  const yaw = .34;
  const arm = (r: number, h: number): Endpoint => [x - r * Math.sin(yaw), h, z - r * Math.cos(yaw)];
  box(...arm(.87, 3.27), .09, .085, 1.82, iron, 0, yaw);
  box(...arm(.91, 3.05), .071, .35, 1.46, blue, 0, yaw);
  for (const r of [.34, 1.49]) box(...arm(r, 3.23), .1, .13, .06, band, 0, yaw);
  for (const h of [2.89, 3.21]) box(...arm(.91, h), .081, .022, 1.45, pale, 0, yaw);
  for (let i = 0; i < 3; i++) box(...arm(1.65 + i * .045, 3.05), .07, .27 - i * .085, .05, blue, 0, yaw);
  const label = roadName();
  label.position.set(...p(...arm(.91, 3.05)));
  label.rotation.y = Math.PI / 2 + yaw;
  box(...arm(.63, 3.4), .12, .24, .09, iron, 0, yaw);
  box(...arm(.65, 3.51), .32, .14, .4, dark, 0, yaw);
  lamps.push([...p(...arm(.65, 3.42)), .27, .055, .35, '#fff2be', 0, yaw]);

  // 주차장 쪽 전신주의 두 단 가로대, 세 줄의 애자와 두 변압기. 고압선은 뒤편 경계로 보낸다.
  const sx = -8.06, sz = 7.82, endX = -8.1, endZ = 13.4;
  const mast = (px: number, pz: number, h: number, dir: number) => {
    box(px, h / 2, pz, .17, h, .17, '#908f91');
    box(px, h - .04, pz, .21, .08, .21, band);
    box(px + dir * .4, h - .53, pz, 1.65, .085, .1, iron);
    box(px + dir * .3, h - 1.02, pz, 1.17, .07, .1, iron);
    wire(p(px, h - .97, pz), p(px + dir * .78, h - .53, pz), 0, 1);
    for (const level of [.61, 3.52, 3.96, h - 1.04]) box(px, level, pz, .2, .065, .2, dark);
    const taps: Endpoint[] = [];
    for (const dx of [.3, .66, 1.02]) {
      const tap = px + dir * dx;
      box(tap, h - .72, pz, .052, .39, .052, cable);
      for (const dy of [.61, .72, .83]) box(tap, h - dy, pz, .113, .058, .12, porcelain);
      taps.push(p(tap, h - .89, pz));
    }
    return taps;
  };
  const supply = mast(tx, tz, 6.77, 1), terminal = mast(endX, endZ, 6.33, -1);
  box(tx + .17, 4.69, tz, 1.06, .095, .46, dark);
  for (const dx of [-.18, .36]) {
    box(tx + dx, 5, tz, .38, .54, .41, '#a3a39c');
    box(tx + dx, 5.27, tz, .438, .08, .46, pale);
    box(tx + dx, 5.37, tz, .092, .18, .09, dark);
    for (const rib of [-.105, 0, .105]) box(tx + dx + rib, 5, tz - .212, .042, .4, .05, '#797e83');
    wire(p(tx + dx, 4.74, tz), p(tx, 4.4, tz - .08), .24, 7);
  }
  // 반대편 가로대는 좌우가 바뀐다. 가까운 애자를 따라 차례로 이어 세 선이 교차하지 않게 한다.
  for (let i = 0; i < 3; i++) {
    wire(supply[i], terminal[2 - i], .38 + i * .03);
    wire(supply[i], p(tx + (i === 0 ? -.18 : .36), 5.43, tz), .15 + .11 * i, 8);
  }
  // 일방통행 표지, 통신선 분기함과 케이블 고리.
  box(tx, 1.43, tz - .12, .55, .45, .065, pale);
  box(tx, 1.43, tz - .16, .5, .4, .036, blue);
  box(tx, 1.395, tz - .185, .074, .21, .015, '#f9f8ec');
  for (let i = 0; i < 3; i++) box(tx, 1.49 + .039 * i, tz - .185, .237 - i * .079, .045, .015, '#f9f8ec');
  box(tx + .16, 3.27, tz, .24, .35, .22, iron);
  coil(tx + .08, 3.97, tz - .115, .23);
  for (const px of [tx - .06, tx + .04]) {
    wire(p(px, 3.52, tz - .09), p(px, 3.96, tz - .09), 0, 1);
    wire(p(px, 3.96, tz - .09), p(tx, 4.68, tz - .15), .14, 5);
  }
  // 통신선 네 가닥은 삼거리에서 갈라지고, 다른 두 가닥은 칼리오페 옆면을 따라간다.
  for (let i = 0; i < 4; i++) {
    const a = p(x - .055, 3.55 + .07 * i, z), b = p(tx + .06, 3.56 + .145 * i, tz);
    wire(a, b, [.46, .36, .3, .25][i]);
    if (i < 2) wire(b, p(endX, 3.55 + .25 * i, endZ), .32 + i * .03);
  }
  box(sx, 2.49, sz, .15, 4.98, .15, '#84848a');
  box(sx, 3.29, sz, .26, .42, .28, pale);
  box(sx, .46, sz, .2, .81, .2, dark);
  for (const h of [.28, .57]) box(sx, h, sz, .21, .104, .21, '#eda941');
  for (const h of [3.89, 4.19]) {
    box(sx, h, sz, .23, .075, .23, dark);
    wire(p(x, h - .46, z), p(sx, h, sz), .4);
    wire(p(sx, h, sz), p(endX, h, endZ), .24, 10);
  }

  // 복권 판매점과 식당 앞의 접이식 입간판, 편의점 옆 포개 둔 운반 상자.
  const board = (bx: number, bz: number, color: string) => {
    box(bx, .28, bz + .075, .38, .56, .04, dark, -.28);
    box(bx, .28, bz - .075, .38, .56, .04, color, .28);
    for (const dy of [-.1, .02, .14]) box(bx, .28 + dy, bz - .105 + dy * .29, .25, .035, .022, '#f5e5c9', .28);
  };
  board(.27, -1.57, '#d14340');
  board(-5.93, -.87, '#884636');
  board(-8.13, -.52, '#40404d');
  for (const [i, height] of [3, 4, 2].entries()) {
    const bx = -14.12 - i * .45;
    const col = ['#40765d', '#4b9c81', '#494368'][i];
    for (let j = 0; j < height; j++) {
      box(bx, .09 + j * .14, .22, .4, .14, .33, col);
      box(bx, .145 + j * .14, .22, .43, .04, .36, dark);
    }
  }
  return label;
}

/** 배전 설비와 등갓 · 전구 · 배선을 세 묶음으로 그린다. 서교동의 양면 도로명판만 별도 한 묶음이다. */
export function terraceUtilities(unit: BoxGeometry, cx: number, farZ: number, ground: number, street = false) {
  const parts: Part[] = [], lamps: Part[] = [], segments: number[] = [];
  const z = farZ - .7;
  const masts = [-34, -14, 6.55, 23.65, 40].map(dx => cx + dx);
  const iron = '#505464', pale = '#989892', shade = '#353746';
  const wire = (a: Endpoint, b: Endpoint, sag: number, steps = 16) => {
    let last = a;
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const node: Endpoint = [a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      segments.push(...last, ...node);
      last = node;
    }
  };
  // 애자와 늘어지는 선의 끝점을 공유한다. 앞쪽은 배전선 두 가닥, 아래는 통신선.
  const spans = [[7.4, -.52, 1.04], [7.4, .42, 1.29], [6.43, -.26, .80]] as const;
  const label = street ? seogyoJunction(parts, lamps, wire, cx, ground, farZ) : undefined;
  if (!street) masts.forEach((x, i) => {
    const side = i % 2 ? -1 : 1;
    const put = (dx: number, h: number, dz: number, w: number, height: number, d: number, col: string) =>
      parts.push([x + dx, ground + h, z + dz, w, height, d, col]);
    put(0, 3.88, 0, .22, 7.76, .22, '#6a6970');
    put(0, 7.22, -.06, .16, .12, 1.25, iron);
    put(0, 6.25, -.06, .16, .11, .78, iron);
    for (const [h, dz, sag] of spans) {
      put(0, h - .06, dz, .12, .15, .12, pale);
      put(0, h, dz, .18, .08, .18, shade);
      if (i > 0) wire([masts[i - 1], ground + h, z + dz], [x, ground + h, z + dz], sag + (i % 2) * .12);
    }
    // 벽 쪽으로 묻히지 않도록 보도 쪽으로 뻗은 가로등과 사선 지지대.
    put(.17, 4.6, 0, .45, .10, .13, iron);
    put(.34, 4.6, -.35, .12, .10, .81, iron);
    put(.34, 4.55, -.75, .48, .12, .43, shade);
    wire([x, ground + 5.02, z], [x + .34, ground + 4.61, z - .64], 0, 1);
    lamps.push([x + .34, ground + 4.45, z - .75, .38, .1, .31, '#fff2be']);
    // 전봇대 하나 건너 변압기, 통신 단자함과 아래로 감아 둔 여분의 케이블.
    if (i % 2) {
      put(.37, 6.02, 0, .48, .72, .48, '#838686');
      put(.37, 6.39, 0, .56, .08, .55, pale);
      put(.32, 5.65, 0, .69, .12, .52, shade);
      wire([x, ground + 7.4, z - .52], [x + .37, ground + 6.39, z], .19, 5);
    }
    put(side * .24, 5.68, -.08, .28, .44, .30, iron);
    put(side * .24, 5.82, -.25, .22, .08, .06, pale);
    wire([x + side * .12, ground + 5.47, z - .1], [x + side * .44, ground + 5.57, z - .1], .43, 7);
    put(0, .68, 0, .28, 1.04, .28, shade);
    for (const y of [.55, .88]) put(0, y, 0, .29, .15, .29, '#cc9a4d');
    put(0, 1.94, -.13, .22, .31, .06, '#e3dfce');
    put(0, 2.05, -.17, .22, .09, .04, '#475c80');
  });
  const batch = (rows: Part[]) => {
    const mesh = new InstancedMesh(unit, new MeshBasicMaterial(), rows.length);
    const matrix = new Matrix4(), scale = new Vector3();
    const rotation = new Matrix4();
    rows.forEach(([x, y, z0, w, h, d, , pitch, yaw], i) => {
      if (pitch) matrix.makeRotationX(pitch).scale(scale.set(w, h, d));
      else matrix.makeScale(w, h, d);
      if (yaw) matrix.premultiply(rotation.makeRotationY(yaw));
      mesh.setMatrixAt(i, matrix.setPosition(x, y, z0));
    });
    return mesh;
  };
  const hardware = batch(parts), bulbs = batch(lamps);
  if (label) hardware.add(label);
  const lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: officeColor('#2c2e36'), vertexColors: street }));
  lines.geometry.setAttribute('position', new Float32BufferAttribute(segments, 3));
  if (street) {
    // 위쪽 배전선은 푸른 하늘빛, 등갓 가까이의 피복과 고리는 따뜻한 반사광. 시간대별 색은 재질로만 바꾼다.
    const tints = new Float32Array(segments.length);
    const [lx, ly, lz] = lamps[0];
    for (let i = 0; i < segments.length; i += 3) {
      const h = segments[i + 1] - ground;
      const sky = Math.max(0, Math.min(1, h - 4.15));
      const lamp = Math.max(0, 1 - Math.hypot(segments[i] - lx, segments[i + 1] - ly, segments[i + 2] - lz));
      tints[i] = 1 + .37 * sky + 1.3 * lamp;
      tints[i + 1] = 1 + .45 * sky + .82 * lamp;
      tints[i + 2] = 1 + .56 * sky + .33 * lamp;
    }
    lines.geometry.setAttribute('color', new Float32BufferAttribute(tints, 3));
  }
  // InstancedMesh의 셰이더가 처음 그릴 때부터 색 속성을 읽도록 미리 채운다.
  parts.forEach((part, i) => hardware.setColorAt(i, officeColor(part[6])));
  return {
    hardware, bulbs, lines,
    spots: lamps.map(([x, y, z0]) => ({kind: 'lamp' as const, x, y: y - .13, z: z0, hue: '#ffd9a0'})),
    paint(tone: TerraceTone) {
      parts.forEach((part, i) => hardware.setColorAt(i, officeColor(tone.tint(part[6], .66))));
      hardware.instanceColor!.needsUpdate = true;
      lines.material.color.copy(officeColor(tone.tint(street ? '#262936' : '#313341', .48)));
      label?.material.color.copy(officeColor(tone.tint('#ffffff', .29)));
    },
    dispose() {
      hardware.dispose(); bulbs.dispose(); hardware.material.dispose();
      if (label) {
        label.removeFromParent();
        label.geometry.dispose(); label.material.map?.dispose(); label.material.dispose();
      }
      // 전구 재질은 다른 옥상 조명과 함께 TerraceTown이 관리한다. 상자도 공유한다.
      lines.geometry.dispose(); lines.material.dispose();
    },
  };
}
