import { BufferGeometry, DataTexture, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, NearestFilter } from 'three';
import type { BoxGeometry } from 'three';
import { signDots } from './terraceLettering.ts';
import type { TerraceTone } from './terraceSky.js';

// 와우산로23길에서 바라본 상가. 화면 왼쪽이 -Z, 오른쪽(정문 방향)이 +Z.
// 폭 20.4칸, 한 칸에 20점. 그림의 마지막 한 줄은 옆벽과 옥상 설비의 단색 견본이다.
const width = 408, height = 101, scale = 20;
const bays = [
  // 시작점, 끝점, 높이, 정면 X, 뒤벽 X
  [0, 62, 94, 29.46, 34.93], [62, 156, 96, 29.34, 35.4],
  [156, 260, 100, 29.48, 35.28], [260, 300, 98, 29.36, 34.93],
  [300, 408, 92, 29.42, 35.22],
] as const;

// 7×9 도트 간판용 가로 한 줄씩. 기존 사무실 글자와 같은 획 너비다.
const extra: Record<string, number[]> = {
  라: [122, 10, 10, 123, 66, 66, 122, 2, 2],
  신: [18, 18, 42, 70, 2, 0, 32, 32, 63],
  반: [74, 74, 123, 74, 122, 2, 32, 32, 63],
  부: [34, 62, 34, 62, 0, 127, 8, 8, 8],
  동: [62, 32, 62, 8, 127, 0, 28, 34, 28],
  산: [18, 18, 43, 70, 2, 0, 32, 32, 63],
  뉴: [32, 32, 32, 62, 0, 127, 20, 20, 20],
  율: [28, 34, 28, 127, 20, 62, 2, 62, 32, 62],
  촌: [8, 62, 20, 34, 8, 127, 0, 32, 62],
  학: [18, 123, 50, 74, 50, 2, 62, 2, 2],
  원: [50, 74, 50, 122, 18, 14, 34, 32, 63],
  N: [68, 100, 84, 84, 76, 68, 68],
};

export function createCampusShops(unit: BoxGeometry, cx: number, farZ: number, ground: number) {
  const group = new Group();
  group.position.set(cx, ground, farZ);
  const pixels = new Uint8Array(width * height);
  const inks: { day: string; night?: string }[] = [];
  const ink = (day: string, night?: string) => inks.push({ day, night }) - 1;
  const dark = ink('#292938'), joint = ink('#4a4650'), stone = ink('#bbb5ac'), pale = ink('#dbd6c8');
  const wall = ink('#968e89'), cool = ink('#899099'), steel = ink('#afb5b8'), lid = ink('#aaa69e');
  const frame = ink('#363640'), glass = ink('#486070'), sky = ink('#718b96'), shine = ink('#98aaaf');
  const inside = ink('#46505a', '#c78254'), light = ink('#85939a', '#facc85'), bulb = ink('#e2dcbb', '#ffe8ae');
  const white = ink('#efeae0', '#ffecc7'), blue = ink('#2c5788', '#335fa5'), red = ink('#ac483e', '#d6543c');
  const pink = ink('#d57d94', '#e680a5'), cyan = ink('#48a8d9', '#4fafd2'), mustard = ink('#b28d53');
  const yellow = ink('#f0c351', '#edaf3c'), wine = ink('#673f42'), brown = ink('#493b3c');
  const cornice = ink('#e6dfd0'), teal = ink('#578d85'), roof = ink('#777d80');
  // y값은 인도에서부터 위로 잰다. 간판 글꼴만 위쪽 줄부터 한 줄씩 내려온다.
  const rect = (x: number, y: number, w: number, h: number, color: number) => {
    for (let j = y; j < y + h; j++) pixels.fill(color, j * width + x, j * width + x + w);
  };
  const text = (label: string, x: number, y: number, color: number) => {
    for (const ch of label) {
      const glyph = signDots(ch);
      if (glyph) {
        for (let i = 0; i < glyph.pts.length; i += 2) rect(x + glyph.pts[i], y - glyph.pts[i + 1], 1, 1, color);
        x += glyph.w + 1;
      } else {
        extra[ch].forEach((row, i) => {
          for (let j = 0; j < 7; j++) if (row & (64 >> j)) rect(x + j, y - i, 1, 1, color);
        });
        x += ch === 'N' ? 6 : 8;
      }
    }
  };
  const windows = (x: number, y: number, n: number, w: number, h: number) => {
    rect(x, y, n * w + 1, h, dark);
    for (let i = 0; i < n; i++) {
      const u = x + i * w + 1, lit = (x + i * 3 + y) % 7 < 3;
      rect(u, y + 1, w - 1, h - 3, lit ? inside : glass);
      rect(u, y + 6, w - 1, h - 10, lit ? light : sky);
      rect(u + 1, y + 6, 1, h - 10, lit ? bulb : shine);
      rect(u, y + 3, w - 1, 1, joint);
      if (lit) rect(u + 1, y + h - 4, w - 3, 1, bulb);
    }
  };
  const door = (x: number, w: number) => {
    rect(x, 0, w, 20, dark);
    rect(x + 2, 1, w - 4, 17, glass);
    rect(x + 3, 2, 1, 15, sky);
    rect(x + w - 4, 7, 1, 4, pale);
    rect(x, 0, w, 1, stone);
  };
  bays.forEach(([a, b, h], i) => {
    rect(a, 0, b - a, h, [cool, pale, stone, frame, pale][i]);
    rect(a, h - 2, b - a, 2, cornice);
    rect(a, 0, 2, h - 2, joint);
  });
  // 왼쪽 회색 벽과 겨자색 창 위 가림막. 부동산 창에 붙은 매물 전단과 닫힌 셔터.
  rect(4, 42, 55, 47, joint);
  for (let x = 9; x < 60; x += 13) rect(x, 43, 1, 45, frame);
  rect(5, 22, 54, 13, stone); text('미술학원', 12, 32, dark);
  windows(4, 1, 4, 10, 20); door(46, 13);
  rect(64, 76, 90, 13, mustard);
  for (let x = 65; x < 150; x += 23) {
    windows(x, 33, 3, 7, 19); windows(x, 56, 3, 7, 18);
    rect(x, 74, 21, 3, wine);
  }
  rect(64, 21, 49, 12, blue); text('부동산뉴스', 69, 31, white);
  windows(64, 1, 4, 9, 20); door(101, 12);
  for (let x = 66; x < 97; x += 6) for (let y = 3; y < 16; y += 5) {
    rect(x, y, 5, 4, pale); rect(x, y + 2, 4, 1, (x + y) % 3 ? blue : red);
  }
  rect(114, 20, 40, 13, brown); rect(119, 24, 5, 5, red); rect(128, 26, 21, 2, white);
  rect(116, 0, 36, 20, cool);
  for (let y = 1; y < 20; y += 3) rect(116, y, 36, 1, steel);
  // 유리 블록으로 감싼 중앙 상가와 별도의 좁은 출입구.
  rect(159, 2, 98, 94, frame);
  windows(161, 2, 7, 11, 22); windows(161, 26, 7, 11, 23);
  for (const x of [158, 237]) {
    rect(x, 0, 5, 50, cool);
    for (let y = 2; y < 49; y += 3) rect(x, y, 5, 1, steel);
  }
  rect(161, 52, 76, 41, dark);
  for (let x = 163; x < 236; x += 13) rect(x, 52, 1, 41, joint);
  rect(173, 78, 55, 2, pink); text('미술학원', 184, 75, pink);
  rect(177, 63, 42, 2, white); rect(192, 59, 26, 1, steel);
  for (const y of [26, 51, 75]) windows(242, y, 2, 7, 20);
  door(243, 13);
  // 세로형 ARAN 광고판. 하단 흰 바탕과 상단 산호색 그림, 옆 가게의 노란 차양과 파란 간판.
  rect(262, 32, 36, 53, pale); rect(262, 58, 36, 27, red);
  text('ARAN', 269, 48, dark);
  for (let i = 0; i < 8; i++) {
    rect(271 + i, 65 + i * 2, 15, 2, i % 2 ? teal : pale);
    rect(267 + i, 63 + i, 4, 1, pink);
  }
  rect(262, 87, 36, 9, pink); rect(282, 87, 16, 9, blue);
  rect(262, 21, 36, 10, white); text('율촌', 273, 30, wine);
  rect(263, 0, 7, 19, red); door(276, 19);
  rect(302, 76, 104, 14, dark); text('미술학원', 337, 87, white);
  windows(303, 59, 8, 12, 15); windows(303, 33, 8, 12, 15);
  text('학원', 351, 57, frame);
  rect(302, 19, 65, 13, wall); text('MEGA COFFEE', 303, 29, white);
  rect(302, 0, 65, 19, yellow); windows(304, 5, 3, 11, 14); door(340, 16);
  rect(368, 0, 40, 32, cyan); text('라신반', 376, 30, white);
  windows(369, 1, 3, 8, 19); door(394, 11);
  for (let i = 0; i < 4; i++) rect(369 + i, 3 + i * 3, 19, 2, i % 2 ? pale : mustard);

  // 상가 정면만 그림을 펼치고 나머지는 색 견본 한 점을 사용한다.
  // 단위 상자의 정점과 삼각형을 한 버퍼로 합치므로 옥상 설비까지 한 번에 그린다.
  inks.forEach((_, i) => { pixels[width * (height - 1) + i] = i; });
  const position: number[] = [], uv: number[] = [], triangles: number[] = [];
  const src = unit.attributes.position, normal = unit.attributes.normal, tex = unit.attributes.uv;
  const idx = unit.getIndex()!;
  const box = (x0: number, x1: number, y: number, h: number, a: number, b: number, color: number, top = color, facade = false) => {
    const offset = position.length / 3;
    for (let i = 0; i < src.count; i++) {
      const u = src.getZ(i) + .5, v = src.getY(i) + .5;
      position.push(x0 + (x1 - x0) * (src.getX(i) + .5), .012 + (y + v * h) / scale, (a + (b - a) * u) / scale - 10);
      if (facade && normal.getX(i) < 0) uv.push((a + tex.getX(i) * (b - a)) / width, h * tex.getY(i) / height);
      else uv.push(((normal.getY(i) > 0 ? top : color) + .5) / width, (height - .5) / height);
    }
    for (let i = 0; i < idx.count; i++) triangles.push(offset + idx.getX(i));
  };
  bays.forEach(([a, b, h, front, back], i) => {
    box(front, back, 0, h, a, b, [joint, wall, cool, frame, wall][i], roof, true);
    box(front - .07, front + .13, h - 1, 2, a, b, i === 4 ? frame : stone, cornice);
    box(back - .08, back, h, 1.4, a, b, cool, lid);
    box(front - .08, front, 0, h, a, a + 1.6, joint, steel);
    // 옥상 환기구의 격자와 배관.
    if (i === 3) return;
    const z = a + (i % 2 ? 12 : 23), x = back - 1.8;
    box(x, x + .66, h, 8, z, z + 14, steel, lid);
    box(x - .02, x, h + 1, 6, z + 2, z + 12, joint);
    for (const j of [2, 4, 6]) box(x - .04, x, h + j, .65, z + 2, z + 12, cool);
    box(x + .25, x + .34, h, 1.3, z + 14, b - 4, cool, steel);
  });
  for (let x = 65; x < 150; x += 23) box(29.12, 29.34, 74, 2, x, x + 21, wine, brown);
  for (const z of [85, 90, 95]) {
    box(30.31, 30.58, 96, 8, z, z + 2, cool, steel);
    box(30.27, 30.62, 103, 1, z - .5, z + 2.5, joint);
  }
  // 카페 차양, 외부 진열대와 두 입간판의 폭은 보도 경계선 안에서만 사용한다.
  box(29, 29.42, 18, 1.7, 302, 367, yellow, mustard);
  box(29.12, 29.42, 0, 6, 370, 390, steel, pale);
  for (const z of [26, 110]) {
    box(29.04, 29.18, 0, 11, z, z + 5, wine, steel);
    for (const y of [4, 6, 8]) box(29.02, 29.04, y, 1, z + 1, z + 4, pale);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const bytes = new Uint8Array(width * height * 4);
  const map = new DataTexture(bytes, width, height);
  map.minFilter = map.magFilter = NearestFilter;
  map.generateMipmaps = false;
  const material = new MeshBasicMaterial({ map });
  group.add(new Mesh(geometry, material));

  function paint(tone?: TerraceTone) {
    // 영업시간은 연출용이며 저녁 조명은 30분에 걸쳐 서서히 꺼진다.
    const lit = tone ? tone.n * Math.max(0, Math.min(1, (tone.m - 450) / 30, (1370 - tone.m) / 30)) : 0;
    const palette = inks.map(({ day, night }, i) => {
      const base = tone?.snow && (i === roof || i === lid || i === cornice) ? '#d6e2ed' : day;
      const ambient = parseInt((tone ? tone.tint(base, .68) : base).slice(1), 16);
      if (!night || !lit) return ambient;
      const lamp = parseInt(night.slice(1), 16);
      const mix = (s: number) => Math.round(((ambient >> s) & 255) * (1 - lit) + ((lamp >> s) & 255) * lit);
      return (mix(16) << 16) | (mix(8) << 8) | mix(0);
    });
    for (let i = 0; i < pixels.length; i++) {
      const color = palette[pixels[i]];
      bytes[i * 4] = color >> 16; bytes[i * 4 + 1] = color >> 8;
      bytes[i * 4 + 2] = color; bytes[i * 4 + 3] = 255;
    }
    map.needsUpdate = true;
  }
  paint();
  return { group, paint, dispose() { map.dispose(); geometry.dispose(); material.dispose(); } };
}
