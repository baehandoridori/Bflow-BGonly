import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, NearestFilter, Vector3,
} from 'three';
import type { BoxGeometry, Color } from 'three';
import type { TerraceTone } from './terraceSky.js';
import { officeColor } from './officeColor.ts';

type Point = [number, number, number];

/** 칼리오페 +X벽과 미술학원 -X벽 사이의 닫힌 마당. 교차로 지면보다 조금 위에 콘크리트 바닥을 놓는다.
 * 철망과 구조물은 공용 상자 한 묶음, 바닥·돌담·실외기 정면은 그림 한 장을 나눠서 그린다. */
export function createSideLot(unit: BoxGeometry, cx: number, farZ: number, ground: number) {
  const group = new Group();
  group.name = 'seogyo-side-lot';
  group.position.set(cx + 10.65, ground + .036, farZ);
  const silver = '#b8b8b4', iron = '#77797f', dark = '#373a42', chalk = '#dad7ce';
  const leaf = ['#29483a', '#37634c', '#517b4b', '#7a9850'];
  const fall = ['#57403c', '#874b36', '#ae6431', '#d49a48'];
  const colors: string[] = [], matrices: Matrix4[] = [], size = new Vector3();
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, angle = 0) {
    matrices.push(new Matrix4().makeRotationZ(angle).scale(size.set(w, h, d)).setPosition(x, y, z));
    colors.push(color);
  }
  function wire(x: number, y: number, x1: number, y1: number, z: number, gauge: number, color: string) {
    box((x + x1) / 2, (y + y1) / 2, z, Math.hypot(x1 - x, y1 - y), gauge, gauge, color, Math.atan2(y1 - y, x1 - x));
  }

  // 시선과 햇빛이 같은 구멍을 통과하도록 가는 철선을 양쪽 문틀 안에서 자른다.
  const gateZ = .095;
  for (const x of [.039, 1.361]) {
    box(x, .49, gateZ, .061, .98, .061, iron);
    box(x, .985, gateZ, .07, .028, .071, silver);
    for (const y of [.18, .68]) box(x, y, gateZ, .075, .066, .074, silver);
  }
  for (const lo of [.074, .717]) {
    const w = .609, h = .72, base = .078;
    for (const x of [lo, lo + w]) box(x, base + h / 2, gateZ, .024, h, .027, silver);
    for (const y of [base, base + h / 2, base + h]) box(lo + w / 2, y, gateZ, w, .023, .026, silver);
    for (let k = 1; k < 11; k++) {
      const d = k * (w + h) / 11;
      const a = Math.max(0, d - h), b = Math.min(w, d);
      wire(lo + a, base + d - a, lo + b, base + d - b, gateZ, .008, '#919595');
      wire(lo + w - a, base + d - a, lo + w - b, base + d - b, gateZ, .008, '#929398');
    }
    wire(lo, base + (lo < .5 ? 0 : h), lo + w, base + (lo < .5 ? h : 0), .079, .016, iron);
  }
  box(.588, .625, .07, .179, .19, .017, '#d8caca');
  box(.587, .649, .059, .134, .016, .008, '#9b8284');
  wire(.617, .468, .689, .377, .048, .023, dark);
  wire(.689, .377, .78, .444, .048, .023, dark);
  box(.694, .36, .039, .068, .071, .039, '#937454');

  // 야구장 쪽 좁은 차양과 연회색 담. 공터 안쪽을 가로지르지 않게 벽에 붙인다.
  box(.089, .258, 2.77, .16, .52, 4.96, iron);
  box(.094, .534, 2.77, .187, .047, 5, dark);
  box(.112, 1.407, 2.37, .224, .101, 4.21, '#588d80');
  box(.309, 1.351, 2.37, .185, .099, 4.21, '#40776b', -.34);
  for (let k = 0; k < 6; k++) {
    const z = .336 + k * .81;
    box(.13, .958, z, .054, .81, .053, '#6eac9a');
    box(.205, 1.296, z, .374, .024, .035, silver);
    if (k % 2) {
      box(.12, .59, z - .24, .064, .07, .064, dark);
      box(.12, .665, z - .24, .094, .09, .094, '#ffe3a7');
    }
  }
  box(.7, .248, 6.174, 1.397, .5, .14, iron);
  box(.7, .52, 6.174, 1.398, .06, .18, '#8c8d87');
  // 실외기 두 열과 받침대, 학원 벽에 기대어 둔 파이프.
  for (const x of [.718, 1.31]) box(x, .539, 5.858, .035, 1.078, .26, iron);
  for (const y of [.076, .57]) box(1.014, y, 5.827, .63, .053, .344, dark);
  for (let j = 0; j < 6; j++) box(1.32, .32, 5.09 + .068 * j, .027, .646, .04, j % 2 ? silver : dark, -.13);
  // 뒷담의 수풀. 같은 잎이 날씨가 바뀔 때마다 같은 자리에서 단풍과 눈을 받는다.
  for (let i = 0; i < 6; i++) {
    const z = 6.53 + .49 * (i % 2), x = .36 + Math.floor(i / 2) * .34;
    const h = 1.02 + (i * 7 % 5) * .19;
    box(x, h / 2, z, .092, h, .097, '#5b534d');
    for (let j = 0; j < 9; j++) {
      const a = (i + j * 5) % 7 / 7 - .43;
      const top = Math.floor(j / 3);
      box(x + a * .34, h - .51 + top * .322 + a * .26, z + j % 3 * .168 - .18,
        .4 - top * .047, .475, .366, leaf[top + (j + i) % 2]);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 160; canvas.height = 84;
  const c = canvas.getContext('2d')!;
  const map = new CanvasTexture(canvas);
  map.minFilter = map.magFilter = NearestFilter; map.generateMipmaps = false;
  const positions: number[] = [], indices: number[] = [], uv: number[] = [];
  function quad(origin: Point, u: Point, v: Point, x: number, y: number, w: number, h: number) {
    const n = positions.length / 3;
    for (const [s, t] of [[0,0],[1,0],[1,1],[0,1]]) {
      for (let i = 0; i < 3; i++) positions.push(origin[i] + s * u[i] + t * v[i]);
      uv.push((x + s * w) / canvas.width, 1 - (y + (1 - t) * h) / canvas.height);
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  quad([.002, 0, 0], [0, 0, 6.25], [1.396, 0, 0], 0, 0, 160, 36);
  quad([.174, .01, 5.25], [0, 0, -4.96], [0, .5, 0], 0, 37, 120, 15);
  quad([1.398, .003, 6.098], [-1.395, 0, 0], [0, .488, 0], 121, 37, 39, 15);
  for (const x of [.866, 1.161]) for (const y of [.326, .82]) {
    box(x, y, 5.834, .278, .441, .256, chalk);
    quad([x + .138, y - .218, 5.699], [-.276, 0, 0], [0, .436, 0], 0, 54, 18, 29);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const panels = new Mesh(geometry, new MeshBasicMaterial({ map }));
  const parts = new InstancedMesh(unit, new MeshBasicMaterial(), matrices.length);
  matrices.forEach((m, i) => parts.setMatrixAt(i, m));
  matrices.length = 0;
  group.add(parts, panels);

  function paint(tone: TerraceTone) {
    const tint = (hex: string) => tone.tint(hex, .68);
    const palette = new Map<string, Color>();
    colors.forEach((color, i) => {
      let rgb = palette.get(color);
      if (!rgb) {
        const level = leaf.indexOf(color);
        const pigment = tone.snow && level >= 2 ? '#d3dddf' : tone.fall === 2 && level >= 0 ? fall[level] : color;
        rgb = officeColor(color === '#ffe3a7' && tone.n > .3 ? color : tint(pigment));
        palette.set(color, rgb);
      }
      parts.setColorAt(i, rgb);
    });
    parts.instanceColor!.needsUpdate = true;
    function rect(x: number, y: number, w: number, h: number, col: string) {
      c.fillStyle = col; c.fillRect(x, y, w, h);
    }
    const rim = tint(chalk), shade = tint(dark), joint = tint('#575760');
    rect(0, 0, 160, 84, rim);
    // 거칠게 닳은 바닥과 문턱. 빗물은 이음매에만 남긴다.
    const floor = tone.snow ? ['#dae2ed', '#bdcbd7', '#ebf2ff']
      : tone.wet ? ['#60616b', '#51525a', '#757985'] : ['#988f83', '#827b73', '#aba497'];
    const [paving, chip, grain] = floor.map(tint);
    rect(0, 0, 160, 36, paving);
    for (let i = 0; i < 268; i++) {
      const x = (i * 59) % 157, y = (i * 73 + Math.floor(i / 11) * 19) % 36;
      rect(x, y, 1 + i % 3, 1, i % 4 ? chip : grain);
    }
    for (const x of [3, 59, 111]) {
      rect(x, 0, 1, 36, chip);
      rect(x + 1, 0, 1, 36, grain);
      if (tone.wet) rect(x - 2, 9 + x % 8, 3, 10, joint);
    }
    rect(135, 13, 8, 9, joint);
    for (let j = 0; j < 3; j++) rect(136 + j * 2, 14, 1, 7, shade);
    // 낮은 돌담의 어긋난 줄눈과 칼리오페 담장의 바랜 청색 낙서.
    rect(0, 37, 160, 15, joint);
    const stones = ['#818085', '#757577', '#93918c', '#72737b'].map(tint);
    for (let j = 0; j < 3; j++) {
      for (let x = j % 2 ? 0 : -4; x < 160; x += 10) {
        const offset = (x + j * 5 + 8) % 4;
        rect(Math.max(0, x), 37 + j * 5, Math.min(9, 160 - x) + Math.min(x, 0), 4, stones[offset]);
      }
    }
    const spray = tint('#547584');
    for (let x = 48; x < 117; x++) {
      const y = 44 + Math.round(3 * Math.sin(x * .37) + Math.cos(x * .83));
      rect(x, y, 1, 3, spray); rect(x, y + 3, 1, 1, shade);
      if (x % 9 < 4) rect(x, y - 2, 1, 1, rim);
    }
    // 네 대가 공유하는 이단 팬 커버. 이중 환기구와 옆판의 점검 표식.
    rect(0, 54, 18, 29, rim);
    rect(13, 55, 1, 27, tint(silver)); rect(14, 56, 3, 2, tint('#b95159'));
    for (const cy of [61, 75]) {
      for (let y = -5; y <= 5; y++) {
        const radius = Math.round(Math.sqrt(30 - y * y));
        rect(7 - radius, cy + y, 2 * radius + 1, 1, y % 2 ? joint : shade);
      }
      rect(6, cy - 1, 3, 3, tint(iron));
    }
    map.needsUpdate = true;
  }

  return {
    group,
    paint,
    dispose() {
      group.clear();
      parts.dispose(); parts.material.dispose();
      geometry.dispose(); panels.material.dispose(); map.dispose();
    },
  };
}
