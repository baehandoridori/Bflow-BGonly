import { BufferGeometry, Float32BufferAttribute, MeshBasicMaterial } from 'three';
import { BLOCKS_PER_TILE, blockIndex, validOfficeBlocks, type BlockPoint, type OfficeBlocks } from '../domain/officeBlocks.ts';
import { officeColor } from './officeColor.ts';

export function blockMaterial() {
  return new MeshBasicMaterial({ vertexColors: true });
}

/** 한 작품마다 외부로 드러나는 면만 형상 하나로 모아 모든 배치가 공유한다.
 * 가장 큰 16 × 16 × 8에서 블록마다 여섯 면이 전부 드러나도 정점은 49,152개 이하다. */
export function blockGeometry(model: OfficeBlocks) {
  const { width, height, cells } = model,
    step = 1 / BLOCKS_PER_TILE;
  if (!validOfficeBlocks(model)) throw Error('가구 크기나 색을 확인하세요.');
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const palette = model.palette.map(officeColor);
  for (let y = 0; y < height; y++)
    for (let z = 0; z < 8; z++)
      for (let x = 0; x < width; x++) {
        const ink = cells[blockIndex(model, [x, y, z])];
        if (!ink) continue;
        const c = palette[ink - 1];
        for (const axis of [0, 1, 2])
          for (const sign of [-1, 1]) {
            const neighbour: BlockPoint = [x, y, z];
            neighbour[axis] += sign;
            if (cells[blockIndex(model, neighbour)]) continue;
            const u = (axis + 1) % 3,
              v = (axis + 2) % 3;
            const shade = axis === 1 ? (sign === 1 ? 1.1 : 0.58) : axis === 0 ? 0.79 : 0.94;
            const off = positions.length / 3;
            for (const corner of [0, 1, 3, 2]) {
              const point = [x - width / 2, y, z - 4];
              if (sign > 0) point[axis]++;
              point[u] += corner & 1;
              point[v] += corner >> 1;
              positions.push(point[0] * step, point[1] * step, point[2] * step);
              colors.push(c.r * shade, c.g * shade, c.b * shade);
            }
            if (sign > 0) indices.push(off, off + 1, off + 2, off, off + 2, off + 3);
            else indices.push(off, off + 2, off + 1, off, off + 3, off + 2);
          }
      }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
