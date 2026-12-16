/** BF3D 형식 3의 호환 그림. 캔버스나 그래픽 카드에 따라 저장 파일의 색이 달라지지 않게 계산한다. */
import type { FurniturePart } from './officeParts.ts';
import { officeHexToRgb, type OfficePixels } from './officePixels.ts';

type Vec = [number, number, number];
const radians = (angle = 0) => (angle % 360) * Math.PI / 180;
const fixed = (n: number) => Math.round(n * 1e10) / 1e10;

/** Three.js Euler XYZ 회전 행렬의 행은 세계 좌표의 세 방향을 부품 기준으로 본 벡터다. */
function localAxes(p: FurniturePart) {
  const x = radians(p.rx), y = radians(p.ry), z = radians(p.rz);
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const row = (i: number, j: number, k: number): Vec => [fixed(i), fixed(j), fixed(k)];
  return {
    x: row(c*e, -c*f, d),
    y: row(a*f + b*d*e, a*e - b*d*f, -b*c),
    z: row(b*f - a*d*e, b*e + a*d*f, a*c),
  };
}

export function partScreenColor(u: number, v: number, row: number) {
  return u > .68 && u < .91 && v > .58 && v < .82 ? [108, 92, 231]
    : u > .1 && u < .48 && v > .14 && v < .3 ? [232, 246, 251]
    : u > .1 && u < .56 && v > .4 && v < .74 && row % 2 ? [95, 179, 209]
    : [134, 207, 230];
}

/** 각 화소에서 부품을 관통하는 직선과 직육면체·타원기둥의 교점 중 관찰자 쪽을 칠한다. */
export function projectRotatedPart(p: FurniturePart, view: 'front' | 'side' | 'back', art: OfficePixels, depth: Float64Array) {
  const { w, h, data } = art, side = view === 'side', back = view === 'back';
  const width = side ? Math.min(32, w * 3 / 4) : w, unit = 100 / 32;
  const box = p.shape === 'box', rgb = officeHexToRgb(p.color);
  const axes = localAxes(p), across = side ? axes.z : axes.x, up = axes.y, near = side ? axes.x : axes.z;
  const radii: Vec = [p.w / 2, p.h / 2, p.d / 2];
  const cx = p.x + radii[0], cy = p.y + radii[1], cz = p.z + radii[2];
  const mid = side ? cx : back ? 100 - cz : cz;
  const span = (axis: Vec, center: number, pitch: number) => {
    const x = axis[0] * radii[0], z = axis[2] * radii[2];
    const extent = Math.abs(axis[1]) * radii[1] + (box ? Math.abs(x) + Math.abs(z) : Math.sqrt(x*x + z*z));
    const low = Math.floor((center - extent) / pitch), end = Math.ceil((center + extent) / pitch);
    return { low, end, offset: (i: number) => (i + .5) * pitch - center };
  };
  const columns = span(across, side ? cz : cx, side ? 100 / width : unit);
  const rows = span(up, cy, unit);
  const ray = near.map((value, i) => value * (back ? -1 : 1) / radii[i]);
  const origin: Vec = [0, 0, 0];
  const a = ray[0] ** 2 + ray[2] ** 2;
  let covered = false;

  function sample(col: number, row: number, u: number, v: number) {
    // 3개 축을 반지름으로 나누면 부품은 -1~1의 정육면체 또는 반지름 1인 원기둥이 된다.
    for (let i = 0; i < 3; i++) origin[i] = (across[i] * u + up[i] * v) / radii[i];
    let enter = -Infinity, exit = Infinity, face = -1;
    for (let i = box ? 0 : 1; i < (box ? 3 : 2); i++) {
      if (!ray[i]) {
        if (Math.abs(origin[i]) > 1) return;
        continue;
      }
      const start = -origin[i] / ray[i], delta = 1 / Math.abs(ray[i]);
      enter = Math.max(enter, start - delta);
      if (start + delta < exit) { exit = start + delta; face = i; }
    }
    if (!box) {
      const b = origin[0] * ray[0] + origin[2] * ray[2];
      const c = origin[0] ** 2 + origin[2] ** 2 - 1;
      if (!a) {
        if (c > 0) return;
      } else {
        const disc = b*b - a*c;
        if (disc < 0) return;
        const root = Math.sqrt(disc);
        enter = Math.max(enter, (-b - root) / a);
        const end = (-b + root) / a;
        if (end < exit) { exit = end; face = -1; }
      }
    }
    if (enter > exit) return;
    covered = true;
    const x = (w - width) / 2 + (view === 'front' ? col : width - 1 - col);
    const i = (h - 1 - row) * w + x;
    if (mid + exit < depth[i]) return;
    depth[i] = mid + exit;
    const localX = origin[0] + ray[0] * exit, localZ = origin[2] + ray[2] * exit;
    const normal = face >= 0 ? Math.abs(near[face])
      : (localX * ray[0] + localZ * ray[2]) / Math.sqrt((localX / radii[0]) ** 2 + (localZ / radii[2]) ** 2);
    let light = (side ? .71 : .86) * (.65 + normal * .35);
    if (p.finish === 'keys' && face === 1 && ray[1] > 0 &&
        Math.floor((localX + 1) * 5) % 2 && Math.floor((localZ + 1) * 4) % 2) light *= .78;
    const localY = origin[1] + ray[1] * exit;
    if (p.finish === 'screen' && face === 2 && ray[2] > 0 && Math.abs(localX) < .91 && Math.abs(localY) < .86) {
      const y = (1 - localY) / 2;
      data.set(partScreenColor((1 + localX) / 2, y, Math.ceil(y * p.h / unit)), 4 * i);
    } else {
      for (let k = 0; k < 3; k++) data[4 * i + k] = rgb[k] * light;
    }
    data[4 * i + 3] = 255;
  }

  // 옆 그림 양옆에는 부품 원본이 들어가므로 중심 24~32열 밖에는 칠하지 않는다.
  for (let row = Math.max(0, rows.low); row < Math.min(rows.end, h); row++) {
    for (let col = Math.max(0, columns.low); col < Math.min(columns.end, width); col++) {
      sample(col, row, columns.offset(col), rows.offset(row));
    }
  }
  // 한 화소보다 얇아서 모든 표본이 빗겨간 경우에도 한 점은 남긴다.
  if (!covered) sample(Math.floor(side ? cz * width / 100 : cx / unit), Math.floor(cy / unit), 0, 0);
}
