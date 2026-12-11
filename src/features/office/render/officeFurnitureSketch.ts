/**
 * 가구의 견본 그림 — 꾸미기 패널의 가구 고르기에 보이는 작은 도트 그림.
 * 장면과 같은 그리는 법(officeFurnitureMesh.ts 의 OFFICE_FURNITURE_BUILDERS)에 '받아 적는 붓'을 넘겨 상자들을 받고, 남쪽 위에서
 * 내려다본 모습(윗면과 앞면)으로 옮긴다. 가구를 더하거나 모양을 고치면 견본도 따라 바뀐다 — 따로 그려 둘 것이 없다.
 * 여기서는 메시도 DOM 도 만들지 않는다 — 점을 채운 그림(OfficePixels)만 돌려준다.
 */
import type { OfficeProp } from '../../../shared/officeLayout.ts';
import { officeFurniture, officeFurnitureInk, officePropOption, officePropTint } from '../domain/officeFurniture.ts';
import { createOfficePixels, officeHexToRgb, outlineOfficePixels } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_FURNITURE_BUILDERS } from './officeFurnitureMesh.ts';
import type { OfficeFace, OfficeFurniturePen } from './officeFurnitureMesh.ts';

/** 견본 한 장에 담을 가구. x · z 는 그 가구의 가운데가 놓일 자리(칸). 돌리지 않은 모습만 그린다. */
export interface OfficeSketchPart { kind: string; x?: number; z?: number; tint?: string; look?: OfficeProp['look'] }

/** 견본의 크기(점). 화면에서는 두 배로 보인다. */
export const OFFICE_SKETCH_W = 30;
export const OFFICE_SKETCH_H = 26;

// 내려다보는 기울기: 깊이(남북)는 0.7배, 높이는 0.72배로 보인다 — 무대의 기본 시점과 비슷한 비율이다.
const KZ = 0.7, KY = 0.72;
/** 작은 가구(스툴 · 재떨이)를 견본에 꽉 차게 키우지 않는다: 한 칸이 이 점 수를 넘지 않는다. */
const MAX_CELL = 20;

/** 화면에 보이는 면 하나: 윗면(top), 앞면(front), 세워 둔 그림(sprite). */
interface Quad {
  type: 'top' | 'front' | 'sprite';
  x0: number; x1: number;
  /** 윗면: 높이 y 와 뒤 · 앞의 z. 앞면 · 세운 그림: 그 면의 z 와 아래 · 위의 y. */
  y0: number; y1: number; z0: number; z1: number;
  face: OfficeFace;
}

interface Origin { x: number; z: number }

function record(quads: Quad[]): OfficeFurniturePen<Origin> {
  return {
    box(at, w, h, d, x, y, z, top, front, _side, faces) {
      const x0 = at.x + x - w / 2, x1 = at.x + x + w / 2, zb = at.z + z - d / 2, zf = at.z + z + d / 2;
      quads.push({ type: 'top', x0, x1, y0: y + h, y1: y + h, z0: zb, z1: zf, face: faces?.[2] ?? top });
      quads.push({ type: 'front', x0, x1, y0: y, y1: y + h, z0: zf, z1: zf, face: faces?.[4] ?? front });
    },
    flat(at, w, d, y, face) {
      quads.push({ type: 'top', x0: at.x - w / 2, x1: at.x + w / 2, y0: y, y1: y, z0: at.z - d / 2, z1: at.z + d / 2, face });
    },
    upright(at, key, paint, w, h) {
      quads.push({ type: 'sprite', x0: at.x - w / 2, x1: at.x + w / 2, y0: 0, y1: h, z0: at.z, z1: at.z, face: { key, paint } });
    },
  };
}

const cache = new Map<string, OfficePixels | null>();

/**
 * 가구(들)의 견본 그림. 모르는 종류나 그리는 법이 없는 것(직접 그린 그림)은 건너뛴다 — 그릴 것이 하나도 없으면 null.
 * 같은 것을 다시 물으면 같은 그림을 돌려준다(패널이 다시 그려질 때마다 새로 칠하지 않는다).
 */
export function officeFurnitureSketch(parts: readonly OfficeSketchPart[], w = OFFICE_SKETCH_W, h = OFFICE_SKETCH_H): OfficePixels | null {
  const name = `${w}x${h}|${parts.map((part) => `${part.kind}@${part.x ?? 0},${part.z ?? 0}:${part.tint ?? ''}:${part.look ? JSON.stringify(part.look) : ''}`).join('+')}`;
  const held = cache.get(name);
  if (held !== undefined) return held;
  const made = paint(parts, w, h);
  cache.set(name, made);
  return made;
}

function paint(parts: readonly OfficeSketchPart[], w: number, h: number): OfficePixels | null {
  const quads: Quad[] = [];
  for (const part of parts) {
    const build = officeFurniture(part.kind) ? OFFICE_FURNITURE_BUILDERS[part.kind] : undefined;
    if (!build) continue;
    build<Origin>(record(quads), { x: part.x ?? 0, z: part.z ?? 0 }, officeFurnitureInk(officePropTint(part)), 0, (key) => officePropOption(part, key));
  }
  if (quads.length === 0) return null;
  // 화면에서의 자리(칸): 가로는 x 그대로, 세로는 깊이와 높이를 기울기대로 줄여 더한다. 세워 둔 그림은 높이를 줄이지 않는다(늘 화면을 본다).
  const up = (quad: Quad, y: number) => (quad.type === 'sprite' ? y : y * KY);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const quad of quads) {
    minX = Math.min(minX, quad.x0); maxX = Math.max(maxX, quad.x1);
    minY = Math.min(minY, quad.z0 * KZ - up(quad, quad.y1)); maxY = Math.max(maxY, quad.z1 * KZ - up(quad, quad.y0));
  }
  // 테두리 한 점씩을 남기고 맞춘다.
  const cell = Math.min(MAX_CELL, (w - 2) / Math.max(0.01, maxX - minX), (h - 2) / Math.max(0.01, maxY - minY));
  const offX = (w - (maxX - minX) * cell) / 2, offY = (h - (maxY - minY) * cell) / 2;
  // 한 점보다 가는 것(파라솔의 기둥, 탁자의 다리, 얇은 상판)이 점 사이로 빠지지 않게 한 점 굵기로 넓힌다.
  const dot = 1 / cell;
  for (const quad of quads) {
    if (quad.x1 - quad.x0 < dot) { const mid = (quad.x0 + quad.x1) / 2; quad.x0 = mid - dot / 2; quad.x1 = mid + dot / 2; }
    if (quad.type === 'top' && (quad.z1 - quad.z0) * KZ < dot) { const mid = (quad.z0 + quad.z1) / 2; quad.z0 = mid - dot / KZ / 2; quad.z1 = mid + dot / KZ / 2; }
    if (quad.type === 'front' && (quad.y1 - quad.y0) * KY < dot) quad.y1 = quad.y0 + dot / KY;
  }
  const art = createOfficePixels(w, h), pictures = new Map<string, OfficePixels>();
  const sample = (face: OfficeFace, u: number, v: number): [number, number, number] | null => {
    if (typeof face === 'string') return officeHexToRgb(face);
    let picture = pictures.get(face.key);
    if (!picture) { picture = face.paint(); pictures.set(face.key, picture); }
    const tx = Math.min(picture.w - 1, Math.max(0, Math.floor(u * picture.w))), ty = Math.min(picture.h - 1, Math.max(0, Math.floor(v * picture.h)));
    const i = (ty * picture.w + tx) * 4;
    return picture.data[i + 3] < 128 ? null : [picture.data[i], picture.data[i + 1], picture.data[i + 2]];
  };
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const sx = (px + 0.5 - offX) / cell + minX, sy = (py + 0.5 - offY) / cell + minY;
    let best = -Infinity, colour: [number, number, number] | null = null;
    for (const quad of quads) {
      if (sx < quad.x0 || sx >= quad.x1) continue;
      const u = (sx - quad.x0) / (quad.x1 - quad.x0);
      let depth: number, v: number;
      if (quad.type === 'top') {
        const z = (sy + quad.y0 * KY) / KZ;
        if (z < quad.z0 || z >= quad.z1) continue;
        depth = z * KY + quad.y0 * KZ; v = (z - quad.z0) / (quad.z1 - quad.z0);
      } else {
        const y = quad.type === 'sprite' ? quad.z0 * KZ - sy : (quad.z0 * KZ - sy) / KY;
        if (y < quad.y0 || y >= quad.y1) continue;
        depth = quad.z0 * KY + y * KZ; v = (quad.y1 - y) / (quad.y1 - quad.y0);
      }
      if (depth <= best) continue;
      const hit = sample(quad.face, u, v);
      if (hit) { best = depth; colour = hit; }
    }
    if (colour) { const i = (py * w + px) * 4; art.data[i] = colour[0]; art.data[i + 1] = colour[1]; art.data[i + 2] = colour[2]; art.data[i + 3] = 255; }
  }
  outlineOfficePixels(art);
  return art;
}
