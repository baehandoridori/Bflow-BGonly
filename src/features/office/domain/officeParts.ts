/**
 * 3D 가구는 독립적인 부품 목록으로 보관한다. 한 칸 = 100, 앞에서 볼 때 왼쪽·바닥·뒤가 원점.
 * 세운 그림이 차지하는 깊이는 언제나 한 칸이다. 크기·위치는 같은 단위의 정수로만 저장한다.
 */
import { partScreenColor, projectRotatedPart } from './officePartsProject.ts';
import { createOfficePixels, officeHexToRgb, type OfficePixels } from './officePixels.ts';

export type PartShape = 'box' | 'cylinder' | 'oval';
export type PartSample = 'desk' | 'chair' | 'table' | 'single';
export interface FurniturePart {
  shape: PartShape;
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  /** 부품 중심에서 Three.js의 XYZ 순서로 도는 정수 각도(도). 생략한 축은 0도. */
  rx?: number; ry?: number; rz?: number;
  color: string;
  label?: string;
  finish?: 'screen' | 'keys';
}
export interface OfficeParts {
  width: number;
  height: number;
  parts: FurniturePart[];
}
export const MAX_PARTS = 32;

// 파일에 번호로 기록한다. 기존 항목의 순서는 고정하고 새 이름은 뒤에 추가한다.
const shapes: PartShape[] = ['box', 'cylinder', 'oval'];
const finishes = [undefined, 'screen', 'keys'] as const;
const labels: (string | undefined)[] = [
  undefined, '상판', '왼쪽 다리판', '오른쪽 다리판', '모니터 받침', '모니터 기둥', '모니터 화면', '키보드', '마우스',
  '테두리', '기둥', '받침대', '방석', '등받이', '등 쿠션', '좌판', '팔걸이', '팔걸이 기둥', '바퀴', '바퀴 연결대',
];
const rotationKeys = ['rx', 'ry', 'rz'] as const;
const validAngle = (n?: number) => n === undefined || (Number.isInteger(n) && Math.abs(n) <= 180);

function normalizeAngle(n?: number): number {
  if (n === undefined || !Number.isFinite(n)) return 0;
  const v = Math.round(n) % 360;
  return v < -180 ? v + 360 : v > 180 ? v - 360 : v;
}

const validSize = (size: number) => size === 100 || size === 200;
const validSpan = (at: number, size: number, limit: number) =>
  Number.isInteger(at) && Number.isInteger(size) && at >= 0 && size > 0 && at + size <= limit;

export function validOfficeParts(m: OfficeParts): boolean {
  if (!m || !validSize(m.width) || !validSize(m.height) || !Array.isArray(m.parts) ||
      !m.parts.length || m.parts.length > MAX_PARTS) return false;
  for (const p of m.parts) {
    if (!p || !shapes.includes(p.shape) || !labels.includes(p.label) || !finishes.includes(p.finish) ||
        (p.shape !== 'box' && p.finish !== undefined) || (p.shape === 'cylinder' && p.w !== p.d) ||
        !rotationKeys.every(key => validAngle(p[key])) ||
        typeof p.color !== 'string' || !/^#[0-9a-f]{6}$/.test(p.color) ||
        !validSpan(p.x, p.w, m.width) || !validSpan(p.y, p.h, m.height) || !validSpan(p.z, p.d, 100)) return false;
  }
  return true;
}

/** 크기를 먼저 맞추고 위치를 안쪽으로 옮긴다. 둥근 기둥은 가로가 지름이다. */
export function fitPart(model: OfficeParts, part: FurniturePart): FurniturePart {
  const clamp = (n: number, lo: number, hi: number) => Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo;
  const round = part.shape === 'cylinder';
  const w = clamp(part.w, 1, round ? 100 : model.width);
  const h = clamp(part.h, 1, model.height);
  const d = round ? w : clamp(part.d, 1, 100);
  const rx = normalizeAngle(part.rx), ry = normalizeAngle(part.ry), rz = normalizeAngle(part.rz);
  return {
    shape: part.shape, w, h, d, color: part.color.toLowerCase(),
    x: clamp(part.x, 0, model.width - w),
    y: clamp(part.y, 0, model.height - h),
    z: clamp(part.z, 0, 100 - d),
    ...(rx ? { rx } : {}), ...(ry ? { ry } : {}), ...(rz ? { rz } : {}),
    ...(part.label && labels.includes(part.label) ? { label: part.label } : {}),
    ...(part.shape === 'box' && part.finish ? { finish: part.finish } : {}),
  };
}

/** 부품 색 고르는 창을 끄는 중인 색과 그 부품의 번호(그동안은 3D 화면만 바꾸고 저장하지 않는다). 없으면 null. */
export type PartColorLive = { index: number; hex: string } | null;
/**
 * 부품 색 고르기에 오는 소식. pick 은 견본 · 최근 색을 누른 것, live 는 색 고르는 창에서 끄는 중, done 은 창이 닫힌 것(그때 색 칸이
 * 보여 주던 값을 들고 온다), select 는 다른 부품을 고른 것(3D 판 · 목록), end 는 끄던 색을 거기서 끝내라는 것(부품을 더하거나 지우거나
 * 통째로 바꾸기 전, 되돌리기 전).
 */
export type PartColorEvent = { type: 'pick' | 'live' | 'done'; hex: string } | { type: 'select'; index: number } | { type: 'end' };
export interface PartColorStep {
  /** 저장할 모습. 바뀐 것이 없으면 받은 model 그대로다 — 한 소식에 저장은 많아야 한 번이다. */
  model: OfficeParts;
  live: PartColorLive;
  /** 최근에 쓴 색의 맨 앞에 차례대로 둘 색. */
  remember: string[];
}

/**
 * 부품 색 고르기의 차례 — 꾸미기의 색 고르기와 같은 규칙이다(domain/officeDecoStore.ts 의 pickTint · closeLive).
 * '닫혔다'(done)는 믿고 끝내지 않는다(앱의 엔진에서 잰 것 — ui/OfficeDecoBits.tsx 의 ColorPick): 창을 연 채 3D 판에서 다른 부품을 누르면
 * 그 누름이 먼저 닿아 그 부품이 골라지고, '닫혔다'는 10ms 쯤 뒤에 그 부품의 색을 들고 온다. 그래서
 *  - 끄던 부품이 고른 것에서 벗어나면(select, 또는 벗어난 뒤에 온 소식) 끄던 색을 그 부품에 저장하고 최근에 쓴 색에 남긴 뒤 끝낸다.
 *  - 끄던 것 없이 온 '닫혔다'는 고른 부품의 색과 같으면 아무 일도 없다(저장도, 최근에 쓴 색도 — 아무도 고르지 않은 색이다).
 *  - 견본을 누르면 끄던 색은 버리고(최근에 쓴 색에도 남기지 않는다) 견본의 색으로 저장한다.
 *  - 창에서 Esc 를 누르면 처음 색이 live 로 한 번 더 온다: 끄기를 그만둔다(저장하지 않는다).
 * #rrggbb 가 아닌 색은 받지 않는다(아무 일도 없다).
 */
export function partColorStep(model: OfficeParts, selected: number, live: PartColorLive, event: PartColorEvent): PartColorStep {
  if ('hex' in event && !/^#[0-9a-f]{6}$/.test(event.hex)) return { model, live, remember: [] };
  let next = model, now = live;
  const remember: string[] = [];
  const paint = (index: number, hex: string) => {
    const part = next.parts[index];
    if (!part || part.color === hex) return;
    const painted = fitPart(next, { ...part, color: hex });
    next = { ...next, parts: next.parts.map((item, i) => (i === index ? painted : item)) };
  };
  if (now && (event.type === 'end' || now.index !== (event.type === 'select' ? event.index : selected))) {
    paint(now.index, now.hex);
    remember.push(now.hex);
    now = null;
  }
  const own = next.parts[selected]?.color;
  if (event.type === 'pick') {
    now = null;
    paint(selected, event.hex);
  } else if (event.type === 'live') {
    now = event.hex === own ? null : { index: selected, hex: event.hex };
  } else if (event.type === 'done') {
    const mine = now !== null;
    now = null;
    if (mine || event.hex !== own) {
      paint(selected, event.hex);
      remember.push(event.hex);
    }
  }
  return { model: next, live: now, remember };
}

export function partSample(width: number, height: number, kind: PartSample): OfficeParts {
  if (!validSize(width) || !validSize(height)) throw Error('가구의 크기가 맞지 않아요.');
  const model: OfficeParts = { width, height, parts: [] };
  const cx = width / 2;
  const add = (label: string, shape: PartShape, x: number, y: number, z: number, w: number, h: number, d: number,
               color: string, finish?: FurniturePart['finish']) => {
    model.parts.push(fitPart(model, { label, shape, x, y, z, w, h, d, color, finish }));
  };

  if (kind === 'desk') {
    // 기본 책상과 같은 두 다리판·상판·모니터 치수. 높이 한 칸에서는 화면과 다리를 함께 줄인다.
    const small = height === 100;
    const leg = small ? 47 : 70;
    const top = small ? 52 : 77;
    const neck = top + (small ? 3 : 4);
    const screen = small ? 63 : 95;
    const span = small ? 58 : 86;
    add('상판', 'box', 4, leg, 3, width - 8, top - leg, 94, '#d8b98f');
    add('왼쪽 다리판', 'box', 6, 0, 7, 7, leg, 86, '#bb986f');
    add('오른쪽 다리판', 'box', width - 13, 0, 7, 7, leg, 86, '#bb986f');
    add('모니터 받침', 'box', cx - 13, top, 11, 26, neck - top, 18, '#3a3d52');
    add('모니터 기둥', 'box', cx - 3, neck, 18, 6, screen - neck, 5, '#2b2d3a');
    add('모니터 화면', 'box', cx - span / 2, screen, 18, span, small ? 35 : 52, 5, '#3a3d52', 'screen');
    add('키보드', 'box', cx - 25, top, 56, 50, 3, 16, '#e4ded2', 'keys');
    add('마우스', 'oval', cx + 36, top, 59, 8, 3, 12, '#e4ded2');
  } else if (kind === 'table') {
    const d = width === 100 ? 68 : 86;
    add('상판', 'oval', 4, 69, 50 - d / 2, width - 8, 7, d, '#e9c28f');
    add('테두리', 'oval', 7, 66, 53 - d / 2, width - 14, 3, d - 6, '#a06944');
    add('기둥', 'cylinder', cx - 6, 6, 44, 12, 60, 12, '#365058');
    add('받침대', 'cylinder', cx - 25, 0, 25, 50, 6, 50, '#2b3946');
  } else if (kind === 'chair') {
    add('방석', 'box', cx - 26, 41, 28, 52, 9, 48, '#67b4ab');
    add('좌판', 'box', cx - 25, 36, 28, 50, 5, 46, '#3a3d52');
    add('등받이', 'box', cx - 25, 39, 21, 50, 59, 8, '#2f6a70');
    add('등 쿠션', 'box', cx - 22, 56, 29, 44, 38, 5, '#509f9f');
    add('기둥', 'cylinder', cx - 5, 11, 45, 10, 25, 10, '#676e83');
    add('바퀴 연결대', 'box', cx - 30, 7, 46, 60, 5, 8, '#3a3d52');
    add('바퀴 연결대', 'box', cx - 4, 7, 20, 8, 5, 60, '#3a3d52');
    for (const sign of [-1, 1]) {
      add('팔걸이 기둥', 'box', cx + sign * 27 - 2, 40, 47, 4, 20, 7, '#44485b');
      add('팔걸이', 'box', cx + sign * 27 - 4, 60, 35, 8, 5, 32, '#32354a');
      add('바퀴', 'cylinder', cx - 5 + sign * 26, 0, 45, 10, 7, 10, '#282836');
      add('바퀴', 'cylinder', cx - 5, 0, 45 + sign * 26, 10, 7, 10, '#282836');
    }
  } else if (kind === 'single') {
    model.parts.push({ shape: 'box', x: cx - 32, y: 0, z: 26, w: 64, h: 32, d: 48, color: '#d8b98f' });
  } else {
    throw Error('알 수 없는 가구예요.');
  }
  return model;
}

/**
 * 앞·뒤·옆 그림은 목록과 이전 버전에서 그대로 보인다. 각 열의 가장 가까운 표면을 칠한다.
 * 한 점보다 얇은 판도 적어도 한 점을 남겨 저장 단계에서 빈 면으로 사라지지 않게 한다.
 * 이 도안은 형식 2의 일부이므로 실제 사무실의 조명이나 화면 디자인에 의존하지 않는다.
 */
function project(model: OfficeParts, view: 'front' | 'side' | 'back'): OfficePixels {
  const w = model.width * 32 / 100, h = model.height * 32 / 100;
  const art = createOfficePixels(w, h);
  const depth = new Float64Array(w * h).fill(-Infinity);
  const side = view === 'side';
  const width = side ? Math.min(32, w * 3 / 4) : w;
  const span = (at: number, size: number, units: number, pixels: number) => {
    const lo = Math.min(pixels - 1, Math.round(at * pixels / units));
    return [lo, Math.max(lo + 1, Math.round((at + size) * pixels / units))];
  };
  for (const p of model.parts) {
    if (p.rx || p.ry || p.rz) {
      projectRotatedPart(p, view, art, depth);
      continue;
    }
    const [left, right] = side ? span(p.z, p.d, 100, width) : span(p.x, p.w, model.width, width);
    const [bottom, top] = span(p.y, p.h, model.height, h);
    const face = side ? p.x + p.w : view === 'back' ? 100 - p.z : p.z + p.d;
    const radius = (side ? p.w : p.d) / 2;
    const rgb = officeHexToRgb(p.color);
    for (let col = left; col < right; col++) {
      const x = (w - width) / 2 + (view === 'front' ? col : width - 1 - col);
      const u = (col - left + 0.5) / (right - left);
      const normal = p.shape === 'box' ? 1 : Math.sqrt(1 - (2 * u - 1) ** 2);
      const surface = face - radius * (1 - normal);
      const light = (side ? 0.71 : 0.86) * (0.65 + normal * 0.35);
      for (let row = bottom; row < top; row++) {
        const i = (h - 1 - row) * w + x;
        if (surface < depth[i]) continue;
        depth[i] = surface;
        const offset = 4 * i;
        if (view === 'front' && p.finish === 'screen' && col > left && col < right - 1 && row > bottom && row < top - 1) {
          const v = (top - row - 0.5) / (top - bottom);
          art.data.set(partScreenColor(u, v, top - row), offset);
        } else {
          art.data[offset] = rgb[0] * light;
          art.data[offset + 1] = rgb[1] * light;
          art.data[offset + 2] = rgb[2] * light;
        }
        art.data[offset + 3] = 255;
      }
    }
  }
  return art;
}

// BF3D. 회전이 없는 가구는 형식 2 그대로다. 형식 3은 부품마다 XYZ 각도를 각 2바이트씩 추가한다.
// 가장 작은 옆면의 투명 여백 RGB 768바이트 중 최대 588바이트만 사용한다. 이전 앱은 세 면의 그림을 읽는다.
const signature = [66, 70, 51, 68];
const header = 12, checksumOffset = 5, noAngle = 32767;
function checksum(bytes: Uint8Array) {
  let hash = 2166136261;
  for (let i = 9; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  return hash >>> 0;
}

function marginByte(w: number, i: number) {
  const cols = w / 4, column = Math.floor(i / 3) % cols;
  const x = column < cols / 2 ? column : w - cols + column;
  return (Math.floor(i / (cols * 3)) * w + x) * 4 + i % 3;
}

export function partProjections(model: OfficeParts) {
  if (!validOfficeParts(model)) throw Error('가구 부품의 모양이나 위치를 확인해 주세요.');
  const side = project(model, 'side');
  const rotated = model.parts.some(p => p.rx || p.ry || p.rz);
  const stride = rotated ? 18 : 12;
  const bytes = new Uint8Array(header + stride * model.parts.length);
  const view = new DataView(bytes.buffer);
  bytes.set([...signature, rotated ? 3 : 2]);
  bytes.set([model.width, model.height, model.parts.length], 9);
  model.parts.forEach((p, i) => {
    bytes.set([shapes.indexOf(p.shape), p.x, p.y, p.z, p.w, p.h, p.d, ...officeHexToRgb(p.color),
      labels.indexOf(p.label), finishes.indexOf(p.finish)], header + stride * i);
    if (rotated) rotationKeys.forEach((key, j) => view.setInt16(header + stride * i + 12 + j * 2, p[key] ?? noAngle));
  });
  view.setUint32(checksumOffset, checksum(bytes));
  bytes.forEach((value, i) => (side.data[marginByte(side.w, i)] = value));
  return { pixels: project(model, 'front'), side, back: project(model, 'back') };
}

type Projection = { pixels: OfficePixels; side?: OfficePixels | null; back?: OfficePixels | null };

/** 그림을 덧칠했거나 세 면 중 하나라도 사라졌다면 일반 그림으로 둔다. */
export function readOfficeParts({ pixels, side, back }: Projection): OfficeParts | null {
  if (!pixels || !side || !back) return null;
  const { w, h } = pixels;
  const width = w * 100 / 32, height = h * 100 / 32;
  if (!validSize(width) || !validSize(height) ||
      ![pixels, side, back].every(p => p.w === w && p.h === h && p.data instanceof Uint8ClampedArray && p.data.length === w * h * 4))
    return null;

  const byte = (i: number) => side.data[marginByte(w, i)];
  if (!signature.every((value, i) => byte(i) === value) || byte(9) !== width || byte(10) !== height) return null;
  const version = byte(4), count = byte(11);
  if ((version !== 2 && version !== 3) || !count || count > MAX_PARTS) return null;
  const stride = version === 3 ? 18 : 12;
  const bytes = Uint8Array.from({ length: header + stride * count }, (_, i) => byte(i));
  const view = new DataView(bytes.buffer);
  if (view.getUint32(checksumOffset) !== checksum(bytes)) return null;
  const model: OfficeParts = { width, height, parts: [] };
  for (let pos = header; pos < bytes.length; pos += stride) {
    const [shape, x, y, z, w, h, d, r, g, b, name, surface] = bytes.subarray(pos, pos + stride);
    if (name >= labels.length || surface >= finishes.length) return null;
    const color = '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
    const p: FurniturePart = { shape: shapes[shape], x, y, z, w, h, d, color };
    if (version === 3) rotationKeys.forEach((key, j) => {
      const angle = view.getInt16(pos + 12 + j * 2);
      if (angle !== noAngle) p[key] = angle;
    });
    if (name) p.label = labels[name];
    if (surface) p.finish = finishes[surface];
    model.parts.push(p);
  }
  if (!validOfficeParts(model)) return null;
  const expected = partProjections(model);
  const same = (a: OfficePixels, b: OfficePixels) => a.data.every((n, i) => n === b.data[i]);
  return same(pixels, expected.pixels) && same(side, expected.side) && same(back, expected.back) ? model : null;
}
