import {
  BufferGeometry, DataTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, NearestFilter, ShapeUtils, Vector2,
} from 'three';
import { canopies, streetSheets } from './terraceSeogyo.ts';
import type { TerraceTone } from './terraceSky.js';

// 원점은 칼리오페 정면 하단 중앙. 정면 그림과 같은 가로 눈금을 쓰고 거리 쪽으로 -Z만큼 내민다.
const [width, facadeH] = streetSheets.calliope;
const scaleX = 18 / width, scaleY = 7.2 / facadeH;
const clothRows = 14;
const [shade, flap, piping, hem, steel, hinge, cap] = [14, 15, 16, 17, 18, 19, 20];
const rows = cap + 1;
// 차양마다 다른 경사와 앞단 길이. 밝은 메뉴창, 짙은 갈색, 남색, 긴 분홍, 모퉁이 주황 순.
const profiles = [
  { drop: .105, skirt: .074, panel: 13, top: '#e4b576' },
  { drop: .117, skirt: .091, panel: 23, top: '#514a49' },
  { drop: .152, skirt: .098, panel: 24, top: '#343c4e' },
  { drop: .143, skirt: .104, panel: 21, top: '#ce8693' },
  { drop: .179, skirt: .087, panel: 11, top: '#f67b2e' },
];

// 벽에서의 거리, 벽체 고정점에 대한 높이, 다음 모서리까지 입힐 천·금속의 색상 행.
type Section = [number, number, number, number?];

function awningGeometry() {
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  canopies.forEach(([x, span, lift, reach], i) => {
    const { drop, skirt } = profiles[i];
    const left = 9 - x * scaleX, right = 9 - (x + span) * scaleX;
    const vertex = (px: number, [depth, height]: Section, row: number, u: number) => {
      pos.push(px, lift * scaleY + height, -depth);
      uv.push(u / width, (row + .5) / rows);
    };
    // 단면을 따라 독립된 평면을 만든다. 모서리의 법선이 섞이지 않아 얇은 밑단도 그늘로 구분된다.
    const extrude = (a: number, b: number, section: Section[], endColor: number) => {
      section.forEach((v, k) => {
        const next = section[(k + 1) % section.length], n = pos.length / 3;
        const start = v[2], end = v[3] ?? start;
        vertex(a, v, start, x + .25);
        vertex(a, next, end, x + .25);
        vertex(b, next, end, x + span - .25);
        vertex(b, v, start, x + span - .25);
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
      });
      const contour = section.map(([d, h]) => new Vector2(d, h));
      const faces = ShapeUtils.triangulateShape(contour, []);
      const n = pos.length / 3, m = n + section.length;
      for (const px of [a, b]) for (const v of section) vertex(px, v, endColor, x + .5);
      for (const [j, k, l] of faces) indices.push(n + j, n + k, n + l, m + j, m + l, m + k);
    };
    // 펼친 천의 짧은 곡면, 앞쪽 말대, 아래로 드리운 천과 안쪽 접힘을 하나의 닫힌 단면으로 만든다.
    const lip = -drop, bottom = lip - skirt;
    extrude(left, right, [
      [0, 0, 0, 2], [reach * .15, lip * .19, 2, 9], [reach * .68, lip * .71, 9, 13],
      [reach - .026, lip, piping], [reach, lip - .016, hem], [reach, lip - .034, flap],
      [reach - .008, lip - .04, flap], [reach - .005, bottom + .014, hem], [reach - .011, bottom, shade],
      [reach - .034, bottom, shade], [reach - .038, lip - .047, shade], [0, -.032, hinge],
    ], i === 4 ? flap : hem);

    // 1층 유리와 출입구 앞에는 기둥을 두지 않고, 벽체에서 차양 아랫면으로 짧은 금속 팔을 뻗는다.
    const inset = Math.min(.11, (left - right) * .08);
    const mounts = [left - inset, right + inset];
    if (i === 3) mounts.push(left - (left - right) * .53);
    for (const center of mounts) {
      extrude(center + .037, center - .037, [
        [0, -.028, steel], [.045, -.028, hinge], [.045, -.225, hinge], [0, -.225, hinge],
      ], steel);
      const d = reach - .056, h = -.032 - (drop + .015) * d / (reach - .038);
      extrude(center + .022, center - .022, [
        [.039, -.194, steel], [d, h + .004, hinge], [d, h - .027, hinge], [.039, -.222, hinge],
      ], steel);
    }
    // 두꺼운 원단을 감는 양 끝의 금속 마개.
    if (i === 2 || i === 3) {
      const roller: Section[] = Array.from({ length: 8 }, (_, k) => {
        const t = k * Math.PI / 4;
        return [reach - .041 + Math.sin(t) * .04, lip - .039 + Math.cos(t) * .04, k < 2 ? cap : steel];
      });
      for (const a of [left - .003, right + .058]) extrude(a, a - .055, roller, cap);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 천의 이음매와 세로로 바랜 자국은 한 번만 정한다. 날씨가 바뀌어도 같은 자리에 남는다. */
function fabric() {
  const cells = new Uint8Array(width * rows);
  canopies.forEach(([x, span], i) => {
    for (let col = 0; col < span; col++) {
      const seed = ((col + 9) * 73 + col * col * 19 + i * 43) % 137;
      for (let y = 0; y < clothRows; y++) {
        const seam = col % profiles[i].panel;
        const streak = seed < (i === 3 ? 32 : 12) && y < 4 + seed % 9;
        cells[x + col + y * width] = y === 0 ? 0 : y === 13 ? 5
          : seam === 0 || col === span - 1 ? 1 : seam === 1 ? 4
          : streak || y === 1 ? 2 : seed > 119 ? 4 : 3;
      }
    }
  });
  return cells;
}

export function storefrontAwnings() {
  const data = new Uint8Array(width * rows * 4), cells = fabric();
  const map = new DataTexture(data, width, rows);
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  const mesh = new Mesh(awningGeometry(), new MeshBasicMaterial({ map }));
  function paint(tone?: TerraceTone) {
    const color = (hex: string, ambient = .65) => parseInt((tone ? tone.tint(hex, ambient) : hex).slice(1), 16);
    const put = (k: number, rgb: number) => {
      data[k * 4] = rgb >> 16; data[k * 4 + 1] = rgb >> 8; data[k * 4 + 2] = rgb; data[k * 4 + 3] = 255;
    };
    canopies.forEach(([x, span, , , base], i) => {
      const top = color(profiles[i].top);
      const ramp = [.63, .8, .91, 1, 1.055, 1.13].map(v => {
        const gain = v * (tone?.wet ? .88 : 1);
        const c = (shift: number) => Math.min(255, Math.round(((top >> shift) & 255) * gain));
        return (c(16) << 16) | (c(8) << 8) | c(0);
      });
      const snow = color('#dbe3ed'), glint = color('#b4bfcb', .45);
      const trim = [color('#302938'), color(base, .48), tone?.wet ? glint : ramp[5],
        ramp[0], color('#979398'), color('#403d47'), glint];
      for (let u = x; u < x + span; u++) {
        for (let y = 0; y < clothRows; y++) {
          const k = y * width + u;
          put(k, tone?.snow && y < 2 + u % 3 ? snow : tone?.wet && y === 13 && u % 7 === 0 ? glint : ramp[cells[k]]);
        }
        trim.forEach((rgb, j) => put((clothRows + j) * width + u, rgb));
      }
    });
    map.needsUpdate = true;
  }
  paint();
  return { mesh, paint, dispose() { mesh.geometry.dispose(); map.dispose(); mesh.material.dispose(); } };
}
