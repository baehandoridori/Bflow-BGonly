/**
 * 이전 방식(블록 쌓기) 3D 가구 — 코덱스의 중간 시험판에서 만든 것. 그 편집기는 v1.170.0 에 없앴고(한솔 결정 1), 이미 만든 가구가
 * 계속 보이도록 읽기 · 그리기 · 저장에 쓰는 것만 남았다. 고치려면 새 3D 가구(부품)로 옮긴다(officeBlocksToParts — 원본은 그대로 둔다).
 *
 * 한 칸은 가로·세로·높이 각 8블록. 사무실 세운 그림의 바닥은 크기와 무관하게 깊이 한 칸이다.
 * 기존 세 면 자료만으로 저장한다. 앞·뒤는 정투영이고 옆은 양쪽에 투명 여백을 둔다.
 * 옆면의 여백 RGB에만 격자를 기록한다(알파는 0). 원본은 canvas/PNG를 거치지 않는 RGBA이다.
 * 세 면이 정확히 재현될 때만 입체로 읽어 구버전에서 덧그린 그림과 일반 그림을 건드리지 않는다.
 */
import { createOfficePixels, fillOfficeRect, officeHexToRgb, type OfficePixels } from './officePixels.ts';
import { MAX_PARTS, validOfficeParts, type FurniturePart, type OfficeParts } from './officeParts.ts';

export const BLOCKS_PER_TILE = 8;
export interface OfficeBlocks {
  width: number;
  height: number;
  cells: Uint8Array; // 0 = 빈 칸, 1..16 = 색 번호. x는 오른쪽, y는 위쪽, z는 사용자 쪽.
  palette: string[];
}
export type BlockPoint = [number, number, number];
/** 견본 모양 — 이제는 시험이 이전 방식 가구를 만들어 보는 데만 쓴다. */
export type BlockSample = 'chair' | 'table' | 'shelf' | 'single';
type Projection = { pixels: OfficePixels; side?: OfficePixels | null; back?: OfficePixels | null };

const palette = [
  '#382c36',
  '#704540',
  '#ac704d',
  '#e2a96e',
  '#f8db9d',
  '#fff2dc',
  '#e07661',
  '#f3a5b1',
  '#37545e',
  '#398c83',
  '#87d7ac',
  '#d2df80',
  '#4169a0',
  '#79b8ec',
  '#aa95d6',
  '#e7effa',
];
const validSize = (n: number) => n === 8 || n === 16;
export function validOfficeBlocks(model: OfficeBlocks) {
  return (
    validSize(model.width) &&
    validSize(model.height) &&
    model.cells instanceof Uint8Array &&
    model.cells.length === model.width * model.height * 8 &&
    model.cells.some(Boolean) &&
    model.cells.every((index) => index <= palette.length) &&
    Array.isArray(model.palette) &&
    model.palette.length === palette.length &&
    model.palette.every((color) => /^#[a-f0-9]{6}$/.test(color))
  );
}

export function blockIndex(m: OfficeBlocks, [x, y, z]: BlockPoint): number {
  return x >= 0 && x < m.width && y >= 0 && y < m.height && z >= 0 && z < 8 ? (y * 8 + z) * m.width + x : -1;
}

export function blockSample(width: number, height: number, kind: BlockSample): OfficeBlocks {
  if (!validSize(width) || !validSize(height)) throw Error('블록 가구의 크기가 맞지 않아요.');
  const cells = new Uint8Array(width * height * 8);
  const m = { width, height, cells, palette: palette.slice() };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, ink: number) => {
    for (let j = y; j < y + h; j++)
      for (let k = z; k < z + d; k++) for (let i = x; i < x + w; i++) cells[blockIndex(m, [i, j, k])] = ink;
  };
  if (kind === 'single') box(width / 2 - 1, 0, 3, 1, 1, 1, 4);
  else if (kind === 'shelf') {
    box(1, 0, 1, width - 2, height - 1, 1, 2);
    for (const x of [0, width - 1]) box(x, 0, 1, 1, height, 5, 3);
    for (let y = 0; y < height; y += 4) {
      box(0, y, 1, width, 1, 5, 4);
      for (let x = 1; x < width - 2; x++) {
        const h = 1 + ((x + y) % 2);
        box(x, y + 1, 2, 1, h, 3, [10, 11, 7, 5, 14, 15][(x + y) % 6]);
      }
    }
    box(0, height - 1, 1, width, 1, 5, 4);
  } else {
    for (const x of [1, width - 2]) for (const z of [1, 6]) box(x, 0, z, 1, 3, 1, 2);
    if (kind === 'chair') {
      box(0, 3, 1, width, 1, 6, 3);
      box(1, 4, 1, width - 2, 1, 6, 10);
      for (const x of [0, width - 1]) box(x, 4, 1, 1, height - 4, 1, 3);
      box(1, 5, 1, width - 2, height - 6, 1, 11);
      box(0, height - 1, 1, width, 1, 1, 4);
    } else {
      box(0, 3, 0, width, 1, 8, 3);
      box(0, 4, 0, width, 1, 8, 4);
      box(1, 5, 2, 3, 1, 3, 13);
      box(1, 6, 2, 3, 1, 2, 6);
      box(width - 3, 5, 3, 2, 2, 2, 7);
      box(width - 3, 7, 3, 2, 1, 2, 2);
    }
  }
  return m;
}

/** 블록 한 개의 길이(부품의 단위 — 한 칸 = 100). 12.5 라 부품으로 옮길 때 끝을 반올림한다. */
const PART_UNIT = 100 / BLOCKS_PER_TILE;

/**
 * 이전 방식 가구를 새 3D 가구의 부품 목록으로 옮긴다. 같은 색으로 이어진 블록은 상자 하나로 묶는다(가로 → 깊이 → 높이 차례로 넓힌다).
 * 상자의 끝은 블록 경계를 반올림한 자리라 이웃 상자와 틈도 겹침도 없다. 묶은 상자가 부품 한도(MAX_PARTS)를 넘거나 부품으로 받을 수
 * 없는 모양이면 null — 그런 가구는 옮기지 않는다(고치려면 지우고 새로 만든다). 받은 것은 바꾸지 않는다.
 */
export function officeBlocksToParts(model: OfficeBlocks): OfficeParts | null {
  if (!validOfficeBlocks(model)) return null;
  const { width, height, cells } = model, taken = new Uint8Array(cells.length);
  const free = (x: number, y: number, z: number, ink: number) => {
    const at = blockIndex(model, [x, y, z]);
    return at >= 0 && cells[at] === ink && !taken[at];
  };
  const edge = (n: number) => Math.round(n * PART_UNIT);
  const parts: FurniturePart[] = [];
  for (let y = 0; y < height; y++)
    for (let z = 0; z < 8; z++)
      for (let x = 0; x < width; x++) {
        const ink = cells[blockIndex(model, [x, y, z])];
        if (!ink || taken[blockIndex(model, [x, y, z])]) continue;
        let x1 = x + 1;
        while (free(x1, y, z, ink)) x1++;
        const row = (j: number, k: number) => { for (let i = x; i < x1; i++) if (!free(i, j, k, ink)) return false; return true; };
        let z1 = z + 1;
        while (z1 < 8 && row(y, z1)) z1++;
        const layer = (j: number) => { for (let k = z; k < z1; k++) if (!row(j, k)) return false; return true; };
        let y1 = y + 1;
        while (y1 < height && layer(y1)) y1++;
        for (let j = y; j < y1; j++) for (let k = z; k < z1; k++) for (let i = x; i < x1; i++) taken[blockIndex(model, [i, j, k])] = 1;
        if (parts.length >= MAX_PARTS) return null;
        parts.push({
          shape: 'box', x: edge(x), y: edge(y), z: edge(z), w: edge(x1) - edge(x), h: edge(y1) - edge(y), d: edge(z1) - edge(z),
          color: model.palette[ink - 1],
        });
      }
  const out: OfficeParts = { width: width * PART_UNIT, height: height * PART_UNIT, parts };
  return validOfficeParts(out) ? out : null;
}

const signature = [66, 70, 51, 68, 1]; // BF3D, 형식 1
const colorAt = signature.length + 4;
const cellAt = colorAt + palette.length * 3;
function check(bytes: Uint8Array) {
  let hash = 2166136261;
  for (let i = colorAt; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  return hash >>> 0;
}

// 옆면의 양쪽 테두리에 한 줄씩 쓴다. 가장 작은 판에도 8열 × 32행 × 3바이트가 있다.
function marginByte(w: number, byte: number) {
  const columns = w / 4,
    column = Math.floor(byte / 3) % columns;
  const x = column < columns / 2 ? column : w - columns + column;
  return (Math.floor(byte / (columns * 3)) * w + x) * 4 + (byte % 3);
}

export function blockProjections(m: OfficeBlocks) {
  const { width, height, cells } = m;
  if (!validOfficeBlocks(m)) throw Error('잘못된 블록 그림입니다.');
  const w = width * 4,
    h = height * 4,
    front = createOfficePixels(w, h),
    back = createOfficePixels(w, h),
    side = createOfficePixels(w, h);
  const step = width === 8 ? 3 : 4;
  for (let y = 0; y < height; y++)
    for (let z = 0; z < 8; z++)
      for (let x = 0; x < width; x++) {
        const i = blockIndex(m, [x, y, z]),
          ink = m.palette[cells[i] - 1],
          row = (height - 1 - y) * 4;
        if (ink) {
          fillOfficeRect(front, ink, x * 4, row, 4, 4);
          fillOfficeRect(side, ink, w / 2 + (3 - z) * step, row, step, 4);
        }
        const other = m.palette[cells[i + (7 - 2 * z) * width] - 1];
        if (other) fillOfficeRect(back, other, (width - 1 - x) * 4, row, 4, 4);
      }
  // 재열기용 원본은 옆면의 투명 여백에만 두고 이미 있던 사용자의 그림을 바꾸지 않는다.
  const code = new Uint8Array(cellAt + cells.length);
  code.set(signature);
  m.palette.forEach((color, i) => code.set(officeHexToRgb(color), colorAt + i * 3));
  code.set(cells, cellAt);
  new DataView(code.buffer).setUint32(signature.length, check(code));
  code.forEach((value, i) => (side.data[marginByte(w, i)] = value));
  return { pixels: front, side, back };
}

export function readOfficeBlocks({ pixels, side, back }: Projection): OfficeBlocks | null {
  const { w, h } = pixels,
    width = w / 4,
    height = h / 4;
  if (
    !side ||
    !back ||
    !validSize(width) ||
    !validSize(height) ||
    ![pixels, side, back].every(
      (p) => p.w === w && p.h === h && p.data instanceof Uint8ClampedArray && p.data.length === w * h * 4,
    ) ||
    !signature.every((value, i) => side.data[marginByte(w, i)] === value)
  )
    return null;
  const bytes = Uint8Array.from({ length: cellAt + width * height * 8 }, (_, i) => side.data[marginByte(w, i)]);
  if (new DataView(bytes.buffer).getUint32(signature.length) !== check(bytes)) return null;
  const cells = bytes.subarray(cellAt);
  if (!cells.some(Boolean) || cells.some((i) => i > palette.length)) return null;
  const colors = palette.map(
    (_, i) => '#' + [0, 1, 2].map((c) => bytes[colorAt + i * 3 + c].toString(16).padStart(2, '0')).join(''),
  );
  const model = { width, height, cells, palette: colors };
  const projected = blockProjections(model);
  const same = (a: OfficePixels, b: OfficePixels) => a.data.every((n, i) => n === b.data[i]);
  return same(pixels, projected.pixels) && same(side, projected.side) && same(back, projected.back) ? model : null;
}
