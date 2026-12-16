/** 사무실과 편집기가 공유하는 조립 가구. 가로·세로·깊이 100이 한 칸이고 바닥 가운데가 원점이다. */
import { BoxGeometry, BufferGeometry, CylinderGeometry, Euler, Float32BufferAttribute, MathUtils, Quaternion, Vector3 } from 'three';
import { officeScreenPixels } from '../domain/officeFurnitureArt.ts';
import { validOfficeParts, type FurniturePart, type OfficeParts } from '../domain/officeParts.ts';
import { createOfficePixels, fillOfficeRect, officeShade } from '../domain/officePixels.ts';
import { officeColor } from './officeColor.ts';

// 원본은 CPU에서 읽기만 한다. 원기둥은 면별로 명암을 나눠 도트 배경에 맞춘다.
const box = new BoxGeometry().toNonIndexed();
const cylinder = new CylinderGeometry(0.5, 0.5, 1, 16).toNonIndexed();
cylinder.computeVertexNormals();
const screen = officeScreenPixels();

/** 도 단위의 부품 회전. 편집판의 축·손잡이와 배치 메시가 같은 XYZ 순서를 사용한다. */
export function partRotation(part: FurniturePart): Quaternion {
  const { rx = 0, ry = 0, rz = 0 } = part;
  return new Quaternion().setFromEuler(new Euler(
    MathUtils.degToRad(rx), MathUtils.degToRad(ry), MathUtils.degToRad(rz), 'XYZ',
  ));
}

function keyboard(base: string) {
  const keys = createOfficePixels(29, 10);
  const key = officeShade(base, -0.22);
  fillOfficeRect(keys, base, 0, 0, keys.w, keys.h);
  for (const y of [1, 3, 5, 7]) {
    for (let x = 1; x < 28; x += 3) {
      if (y === 7 && x >= 7 && x < 22) continue;
      fillOfficeRect(keys, y === 5 && x === 25 ? '#8f83f0' : key, x, y, 2, 1);
    }
  }
  fillOfficeRect(keys, key, 7, 7, 14, 1);
  return keys;
}

/** 배치는 부품 전체를 하나의 형상으로 공유한다. 편집기에서 집을 때만 같은 좌표로 한 부품을 꺼낸다. */
export function partsGeometry(model: OfficeParts, only?: number): BufferGeometry {
  if (!validOfficeParts(model) || (only !== undefined && (!Number.isInteger(only) || !model.parts[only]))) {
    throw Error('가구 부품의 모양과 크기를 확인하세요.');
  }
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const point = new Vector3(), direction = new Vector3();
  for (const [index, part] of model.parts.entries()) {
    if (only !== undefined && only !== index) continue;
    const w = part.w / 100, h = part.h / 100, d = part.d / 100;
    const x = (part.x - model.width / 2) / 100, y = part.y / 100, z = (part.z - 50) / 100;
    const rotation = part.rx || part.ry || part.rz ? partRotation(part) : null;
    const center = new Vector3(x + w / 2, y + h / 2, z + d / 2);
    // 모서리와 표면 무늬 모두 치수를 적용한 후 같은 부품 중심 주위로 회전한다.
    function vertex(px: number, py: number, pz: number) {
      point.set(px, py, pz);
      if (rotation) point.sub(center).applyQuaternion(rotation).add(center);
      positions.push(point.x, point.y, point.z);
      normals.push(direction.x, direction.y, direction.z);
    }
    const shape = part.shape === 'box' ? box : cylinder;
    const { position, normal } = shape.attributes;
    const base = officeColor(part.color);
    const finish = shape === box ? part.finish : undefined;
    for (let i = 0; i < position.count; i += 3) {
      const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      // 모니터 앞면과 키보드 윗면은 아래에서 같은 자리에 무늬를 그린다. 겹치는 면을 남기지 않는다.
      if ((finish === 'screen' && nz === 1) || (finish === 'keys' && ny === 1)) continue;
      const length = Math.hypot(nx / w, ny / h, nz / d);
      direction.set(nx / w / length, ny / h / length, nz / d / length);
      if (rotation) direction.applyQuaternion(rotation);
      // 수평면과 수직면 사이를 기울기에 맞춰 보간해 돌릴 때 밝기가 튀지 않게 한다.
      const side = 0.71 + 0.12 * Math.max(direction.z, 0);
      const light = MathUtils.lerp(side, direction.y > 0 ? 1 : 0.6, Math.abs(direction.y));
      for (let v = i; v < i + 3; v++) {
        indices.push(positions.length / 3);
        vertex(x + (position.getX(v) + 0.5) * w, y + (position.getY(v) + 0.5) * h, z + (position.getZ(v) + 0.5) * d);
        colors.push(base.r * light, base.g * light, base.b * light);
      }
    }
    if (!finish) continue;

    // 같은 색의 가로줄을 사각형 하나로 묶는다. 화면마다 다른 텍스처·재질을 추가할 필요가 없다.
    const top = finish === 'keys';
    direction.set(0, top ? 1 : 0, top ? 0 : 1);
    if (rotation) direction.applyQuaternion(rotation);
    const art = top ? keyboard(part.color) : screen;
    const rgb = art.data;
    for (let row = 0; row < art.h; row++) {
      for (let col = 0; col < art.w;) {
        const p = (row * art.w + col) * 4;
        let end = col + 1;
        for (let q = p + 4; end < art.w; end++, q += 4) {
          if (rgb[p] !== rgb[q] || rgb[p + 1] !== rgb[q + 1] || rgb[p + 2] !== rgb[q + 2]) break;
        }
        const first = positions.length / 3;
        for (const corner of [0, 1, 3, 2]) {
          const u = (corner & 1 ? end : col) / art.w;
          const v = (corner & 2 ? row : row + 1) / art.h;
          vertex(x + w * u, top ? y + h : y + h * (1 - v), top ? z + d * v : z + d);
          colors.push(rgb[p] / 255, rgb[p + 1] / 255, rgb[p + 2] / 255);
        }
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
        col = end;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
