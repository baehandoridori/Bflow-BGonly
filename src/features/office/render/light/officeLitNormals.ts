/**
 * 사무실 불을 끈 실내(v1.172.0, 밤 사무실 실험실에서 옮겨 옴) — 도트 그림에서 '면이 어느 쪽을 보는지'(노멀 맵)를 저절로 뽑는다. 세워 둔 그림(사람 · 화분 · 고양이)에 빛이 옆에서 오면
 * 가장자리부터 둥글게 밝아지고 어두워지도록, 그림의 테두리에서 안쪽으로 갈수록 솟은 '방석' 모양으로 본다. 어두운 외곽선은 살짝
 * 파인 것으로 쳐서 옷 주름 · 머리카락 결이 빛을 받는다.
 *
 * 그림이 바뀌면(걷는 그림 · 도트 편집기) 텍스처의 version 이 오른다 — 그때만 다시 뽑는다.
 */
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from 'three';
import type { Texture } from 'three';

const REACH = 3;

/** RGBA 바이트(아래 줄부터)에서 노멀 맵 바이트를 만든다. 투명한 점은 정면(0,0,1)이다. */
export function officeLitNormalBytes(data: ArrayLike<number>, w: number, h: number): Uint8Array {
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  // 투명한 점까지의 거리(맨해튼, REACH 에서 멈춤) — 두 번 훑는 거리 변환.
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = solid[i] ? REACH : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!solid[i]) continue;
    const left = x > 0 ? dist[i - 1] : 0, down = y > 0 ? dist[i - w] : 0;
    dist[i] = Math.min(dist[i], left + 1, down + 1);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (!solid[i]) continue;
    const right = x < w - 1 ? dist[i + 1] : 0, up = y < h - 1 ? dist[i + w] : 0;
    dist[i] = Math.min(dist[i], right + 1, up + 1);
  }
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!solid[i]) { height[i] = 0; continue; }
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const luma = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    // 방석 모양(테두리 0 → 안쪽 1) + 밝기로 조금 솟고 파인다(외곽선 · 그림자 색은 파인 곳).
    const pillow = Math.sqrt(Math.min(dist[i], REACH) / REACH);
    height[i] = pillow * 0.85 + (luma - 0.45) * 0.35;
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : height[y * w + x]);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let nx = 0, ny = 0, nz = 1;
    if (solid[i]) {
      nx = (at(x - 1, y) - at(x + 1, y)) * 1.6;
      ny = (at(x, y - 1) - at(x, y + 1)) * 1.6;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
    }
    out[i * 4] = Math.round((nx * 0.5 + 0.5) * 255);
    out[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    out[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    out[i * 4 + 3] = data[i * 4 + 3];
  }
  return out;
}

interface Entry { normal: DataTexture; version: number }

/** 텍스처마다 노멀 맵 하나. 원본이 바뀌면 같은 노멀 텍스처에 다시 담는다. */
export class OfficeLitNormals {
  private readonly entries = new WeakMap<Texture, Entry>();
  private readonly made = new Set<DataTexture>();

  /** 도트 그림(DataTexture)이면 노멀 맵, 아니면 null. */
  normalOf(map: Texture | null | undefined): DataTexture | null {
    if (!map || !(map as DataTexture).isDataTexture) return null;
    const image = map.image as { data?: ArrayLike<number> | null; width?: number; height?: number } | undefined;
    if (!image?.data || !image.width || !image.height) return null;
    const known = this.entries.get(map);
    if (known && known.version === map.version) return known.normal;
    const bytes = officeLitNormalBytes(image.data, image.width, image.height);
    if (known && (known.normal.image as { width: number }).width === image.width && (known.normal.image as { height: number }).height === image.height) {
      (known.normal.image as { data: Uint8Array }).data.set(bytes);
      known.normal.needsUpdate = true;
      known.version = map.version;
      return known.normal;
    }
    const normal = new DataTexture(bytes, image.width, image.height, RGBAFormat, UnsignedByteType);
    normal.magFilter = NearestFilter; normal.minFilter = NearestFilter; normal.generateMipmaps = false;
    normal.wrapS = map.wrapS; normal.wrapT = map.wrapT;
    normal.needsUpdate = true;
    this.entries.set(map, { normal, version: map.version });
    this.made.add(normal);
    return normal;
  }

  dispose(): void {
    for (const texture of this.made) texture.dispose();
    this.made.clear();
  }
}
