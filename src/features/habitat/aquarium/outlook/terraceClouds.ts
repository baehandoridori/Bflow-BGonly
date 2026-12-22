/**
 * 360° 도트 구름 원화. 한 칸 16비트에 서로 다른 속도의 세 층을 넣는다.
 * 상층과 비구름은 색 3비트 + 농도 2비트, 중층은 수분량 5비트. 드문 빛의 조각(1), 헤진 끝(2), 짙은 밑면(3),
 * 몸통(4), 햇빛(5), 하늘색 그늘(6), 유백색 윗면(7). 팔레트는 시간과 날씨를 따른다.
 */
export const HIGH_ROWS = 152;
export const CLOUD_ROWS_ABOVE = 44;
export const RAIN_ROWS_ABOVE = 64;
// 위로 더 넓게 보일 때는 비구름의 상공 48줄을 옆으로 비껴 잇는다.
export const RAIN_REPEAT = 48;
export const RAIN_SHIFT = 701;

export function terraceClouds(width: number, height: number): Uint8Array {
  const map = new Uint8Array(width * height * 2);
  let seed = 64217;
  const dice = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const { floor, round, max, min, abs } = Math;
  function strip(layer: number, x: number, y: number, w: number, shade: number, tone: number) {
    const row = y + (layer === 0 ? HIGH_ROWS : layer === 1 ? CLOUD_ROWS_ABOVE : RAIN_ROWS_ABOVE);
    if (row < 0 || row >= height || w <= 0) return;
    const shift = 5 * layer, ink = ((shade << 3) | tone) << shift;
    for (let i = 0; i < w; i++) {
      const k = (row * width + (x + i + width) % width) * 2;
      const v = ((map[k] | map[k + 1] << 8) & ~(31 << shift)) | ink;
      map[k] = v & 255;
      map[k + 1] = v >> 8;
    }
  }

  // 밑그림을 한 번 그릴 때만 사용한다. 큰 굴곡 위에 몇 칸씩 깨지는 작은 단을 얹는다.
  const grain = Float32Array.from({ length: 256 * 256 }, () => 2 * dice() - 1);
  function noise(x: number, y: number, period = 256) {
    const ix = floor(x), iy = floor(y), dx = x - ix, dy = y - iy;
    const u = dx * dx * (3 - 2 * dx), v = dy * dy * (3 - 2 * dy);
    const a = (iy & 255) * 256, b = ((iy + 1) & 255) * 256, l = ix & (period - 1), r = (ix + 1) & (period - 1);
    return (grain[a + l] * (1 - u) + grain[a + r] * u) * (1 - v) + (grain[b + l] * (1 - u) + grain[b + r] * u) * v;
  }

  // 새털구름. 긴 붓결이 바람을 따라 휘고, 짧은 잔털이 비스듬히 갈라진다.
  function feather(x: number, y: number, w: number, lift: number, depth: number) {
    for (let j = 0; j < depth; j++) {
      const root = .08 + dice() * .55, length = (.18 + dice() * .46) * (1 - root * .6);
      const offset = dice() * depth * .56, tilt = 2 + dice() * 12;
      const rank = floor(dice() * 4), curl = dice() * 13;
      for (let k = 0; k < w * length; k += 2) {
        const t = k / (w * length), u = root + k / w;
        if (dice() < .018 + .24 * t ** 3) continue;
        const sweep = lift * u * u + tilt * (lift < 12 ? t * .42 : t * t) + curl * (lift < 12 ? .36 : .58) * (1 - t) ** 3;
        const cy = y + round(offset - sweep + 1.1 * noise(k / 27, j));
        strip(0, x + round(w * u), cy, 3, max(0, rank - floor(t * 2)), 1);
        if (t < .62 && rank > 0) strip(0, x + round(w * u) - 1, cy + 1, 3, rank - 1, 1);
      }
    }
  }
  for (const [x,y,w,h,d] of [
    [-52,-93,183,30,24], [222,-65,112,12,14], [321,-53,247,37,34], [698,-73,252,-8,28],
    [1114,-41,136,27,13], [1325,-105,263,13,27], [1670,-51,192,32,21],
    [1881,-87,98,16,18], [2070,-61,254,-21,29], [2304,-92,159,26,22],
  ]) feather(x,y,w,h,d);

  // 물결을 따라 간격과 굵기가 바뀌는 양떼구름. 중간중간 햇빛이 통하는 길을 남긴다.
  function flock(left: number, y: number, w: number, rows: number, incline: number) {
    for (let j = 0; j < rows; j++) {
      for (let x = 0; x < w;) {
        const u = x / w, size = 1 - j / (rows + 1);
        const rx = round((3 + dice() * 13) * size), ry = round((1 + dice() * 4) * size);
        const cy = y + round((u - .5) * incline + j * (10 - j * .7) + noise(x / 31, j * .5) * 8);
        const rank = floor(dice() * 4);
        if (dice() > .17 + abs(u - .5) * .68) {
          for (let dy = -ry; dy <= ry; dy++) {
            const cut = abs(dy) / (ry + 1);
            const l = round(rx * (1 - cut * cut) * (.78 + .41 * dice()));
            const rag = round(noise(x / 8, dy / 2) * 3);
            strip(0, left + x - l + dy + rag, cy + dy, 2 * l + 1 - rag, rank, dy < 0 ? 7 : dy === 0 ? 4 : 6);
          }
        }
        x += rx + 2 + round(dice() * 8);
      }
    }
  }
  flock(82,-97,153,4,15);
  flock(560,-107,151,5,-14);
  flock(962,-81,200,4,31);
  flock(1508,-91,101,3,-24);
  flock(1907,-124,218,6,17);
  flock(2321,-59,165,3,-17);

  // 중층은 완성된 색 대신 수증기가 모이기 쉬운 정도(0~31)를 저장한다.
  // 단면의 높이와 밑면은 따로 정한다. 틈을 사이에 둔 단면들은 상승류에 따라 붙거나 떨어진다.
  function front(left: number, base: number, w: number, ridge: number[], lift = 0, bias = 0) {
    for (let i = -22; i <= w + 22; i++) {
      const x = left + i;
      const p = min(ridge.length - 1.001, max(0, i / w * (ridge.length - 1)));
      const j = floor(p), u = p - j;
      const h = ridge[j] + (ridge[j + 1] - ridge[j]) * u * u * (3 - 2 * u);
      const bottom = base - lift * i / w + 1.85 * noise(x / 43, base) + .81 * noise(x / 10, base);
      const top = bottom - h;
      for (let y = max(-CLOUD_ROWS_ABOVE, floor(top - 26)); y <= bottom + 10; y++) {
        const row = y + CLOUD_ROWS_ABOVE;
        if (row >= height) break;
        const k = (row * width + (x + width) % width) * 2;
        const ridgeEdge = (y - top) * .72;
        const floorEdge = (bottom - y) * 2.86;
        const cut = min(i, w - i) * .83;
        const relief = noise(x / 19, y / 13) * 3.6 + noise(x / 6, y / 4) * 1.6;
        // 저장 영역 위·아래 끝에는 흐름이 강해져도 직선으로 잘리지 않게 여백을 둔다.
        const taper = max(0, 7 - min(row, height - 1 - row));
        const moisture = round(min(31, 18 + min(ridgeEdge, floorEdge, cut, 9) + relief + bias - taper * 2));
        if (moisture > ((map[k] | map[k + 1] << 8) >> 5 & 31)) {
          map[k] = (map[k] & 31) | (moisture << 5);
          map[k + 1] = (map[k + 1] & 252) | (moisture >> 3);
        }
      }
    }
  }

  // 같은 높이에서 잘린 밑면, 바람에 밀린 구름 꼭대기, 가장자리의 풀린 꼬리.
  front(-58, 60, 212, [4,17,9,33,49,54,38,20,24,13,2]);
  front(-68, 23, 154, [2,14,24,15,28,37,30,12,4], 13);
  front(124, 21, 118, [2,5,12,8,4,1], -3, -2);
  front(217, 67, 177, [1,9,25,18,6,14,9,3,13,1], 4);
  front(322, -8, 92, [2,7,5,2], 5, -1);
  front(431, 54, 253, [1,8,23,22,45,64,69,77,75,64,21,23,13,13,4], -5);
  front(511, 36, 126, [3,21,16,31,26,5,1], 5);
  front(610, 16, 64, [0,5,10,4,1], 6, -3);
  front(390, 44, 70, [1,8,15,3], 0, -1);
  front(579, 63, 157, [2,12,17,6,26,17,3,10,1], 0, -1);
  front(713, 34, 82, [0,4,12,8,0], 2, -1);
  front(853, 10, 160, [0,6,17,12,6,3,0], 9, -2);
  front(921, 63, 308, [2,13,22,28,21,19,6,20,13,17,29,44,31,34,13,3], 7);
  front(1098, 46, 149, [4,15,48,62,59,40,34,9,1], 0);
  front(1244, 46, 97, [0,4,7,2], 4);
  front(1352, 41, 103, [1,13,28,23,14,4,1], 3);
  // 모루처럼 옆으로 뻗은 꼭대기와 그 아래 음영 사이에 하늘을 남긴다.
  front(1489, 59, 227, [1,10,16,8,19,32,28,53,58,48,37,12,2]);
  front(1464, 6, 222, [0,8,16,16,21,31,25,23,26,16,0], 5);
  front(1586, 26, 79, [7,29,37,22,5], 4);
  front(1486, 20, 89, [1,5,9,2], 3, -2);
  front(1681, 68, 180, [2,12,6,9,2,12,1], 7, -1);
  front(1780, 25, 113, [1,6,15,9,2], 5, -2);
  front(1876, 48, 207, [1,16,38,42,26,33,18,7,18,14,3], 2);
  front(2013, 64, 108, [2,12,24,11,5,1]);
  front(2141, -5, 119, [0,7,12,9,4,1], -2, -1);
  front(2229, 56, 197, [1,9,12,37,54,70,63,34,41,15,5,0], -3);
  front(2410, 62, 114, [4,12,7,8,1], 5, -1);
  front(2178, 52, 99, [1,12,8,22,19,6], 6, -1);

  // 비구름의 천장. 가로로 긴 그늘 사이로 빛받은 작은 주름이 비친다.
  // 가로 256칸마다 반복되는 표의 주기를 맞춰 한 바퀴 돌아도 이음새가 생기지 않는다.
  function rainField(x: number, y: number) {
    const u = x * 256 / width;
    const wave = noise(u / 16, y / 21, 16) * 8 + noise(u / 4, y / 8, 64) * 4;
    const v = y + wave;
    const eddy = noise(u, v / 2) * .3 + noise(u * 2, v) * .16;
    const billows = noise(u / 8, v / 8, 32) + noise(u / 2, v / 3, 128) * .58 + eddy;
    return { ceiling: v + billows * 10, light: .39 * billows + .03 * wave + v * .006 };
  }
  for (let x = 0; x < width; x++) {
    for (let y = -RAIN_ROWS_ABOVE; y < 61; y++) {
      const { ceiling, light: current } = rainField(x, y);
      if (ceiling > 50) continue;
      const t = max(0, 1 - (y + RAIN_ROWS_ABOVE) / 14);
      const light = t ? current * (1 - t) + rainField(x + RAIN_SHIFT, y + RAIN_REPEAT).light * t : current;
      const tone = light < -.24 ? 3 : light < .02 ? 6 : light < .34 ? 4 : light < .54 ? 7 : 5;
      strip(2, x, y, 1, ceiling < 15 ? 3 : 1, ceiling > 46 || y >= 58 ? 2 : tone);
    }
  }
  return map;
}

// 흐름 표는 32KB 한 장만 만들고 하늘과 테라스 일조량 계산에서 같이 읽는다.
// 128칸의 모든 변을 이어 붙일 수 있게, 정수 주기의 서로 다른 결 두 개를 담는다.
export const FLOW_SIZE = 128;
export const FLOW_PERIOD = 1024;
export function terraceAir(): Uint8Array {
  const size = FLOW_SIZE;
  let seed = 88361;
  const samples = Float32Array.from({ length: size * size }, () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1);
  const data = new Uint8Array(size * size * 2);
  function field(x: number, y: number, count: number, offset: number) {
    const ix = Math.floor(x), iy = Math.floor(y), dx = x - ix, dy = y - iy;
    const fx = dx * dx * (3 - 2 * dx), fy = dy * dy * (3 - 2 * dy);
    const a = (iy % count) * size + offset, b = ((iy + 1) % count) * size + offset;
    const l = ix % count, r = (ix + 1) % count;
    return (samples[a + l] * (1 - fx) + samples[a + r] * fx) * (1 - fy)
      + (samples[b + l] * (1 - fx) + samples[b + r] * fx) * fy;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let ch = 0; ch < 2; ch++) {
      const v = field(x / 16, y / 16, 8, ch * 8) * .60 + field(x / 8, y / 8, 16, 24 + ch * 16) * .31
        + field(x / 4, y / 4, 32, 64 + ch * 32) * .19 + field(x / 2, y / 2, 64, 8192 + ch * 64) * .10;
      data[(y * size + x) * 2 + ch] = Math.min(255, Math.max(0, Math.round(127.5 + v * 151)));
    }
  }
  return data;
}

export type CloudFlow = { air: Uint8Array; phase: number; wet: number };

// 온난한 상승류, 옆으로 깎이는 경계, 위로 피는 잔결. 가로 반복 횟수와 시간 주기는 정수여야 한다.
// [파노라마당 반복 수, 수직 길이, 가로·세로 흐름, 채널, 영향력]
const currents = [
  [7, 212, 5, 8, 0, 21],
  [16, 104, -8, 6, 1, 13],
  [39, 48, 9, 10, 0, 6],
  [87, 25, -9, 15, 1, 3],
] as const;

// GPU의 RepeatWrapping + LinearFilter와 동일한 네 칸을 섞는다. 해의 원반만 CPU에서 계산한다.
function airAt(air: Uint8Array, u: number, v: number, channel: number) {
  const n = FLOW_SIZE, x = u * n - .5, y = v * n - .5;
  const ix = Math.floor(x), iy = Math.floor(y), dx = x - ix, dy = y - iy;
  const a = (iy & (n - 1)) * n * 2 + channel, b = ((iy + 1) & (n - 1)) * n * 2 + channel;
  const l = (ix & (n - 1)) * 2, r = ((ix + 1) & (n - 1)) * 2;
  return ((air[a + l] * (1 - dx) + air[a + r] * dx) * (1 - dy)
    + (air[b + l] * (1 - dx) + air[b + r] * dx) * dy) / 255;
}

export function cloudDensity(guide: number, x: number, y: number, width: number, flow: CloudFlow): number {
  if (!guide) return 0;
  let amount = guide + 4 * flow.wet;
  for (const [repeat, height, vx, vy, ch, weight] of currents) {
    amount += weight * (airAt(flow.air, x * repeat / width + vx * flow.phase, y / height + vy * flow.phase, ch) - .5);
  }
  return amount;
}

export function middleOpacity(density: number): number {
  return Math.max(0, Math.min(1, (density - 14) / 4)) * .985;
}

export const TERRACE_CLOUD_GLSL = `
 uniform sampler2D airMap;
 uniform vec2 growth;
 float moisture(vec2 p){
  int bits=(cloudBits(p.x,p.y+${CLOUD_ROWS_ABOVE}.)>>5)&31;
  if(bits==0)return 0.;
  float a=float(bits)+4.*growth.y;
  ${currents.map(([n,h,x,y,ch,w]) =>
    `a+=${w}.*(texture2D(airMap,p*vec2(${n}./W,1./${h}.)+growth.x*vec2(${x}.,${y}.)).${ch?'g':'r'}-.5);`).join('\n  ')}
  return a;
 }
 float middleOpacity(float d){return clamp((d-14.)/4.,0.,1.)*.985;}
 vec2 growingCloud(vec2 p){
  float d=moisture(p);
  if(d<=14.)return vec2(0.);
  // 위로 비친 빛을 두 거리에서 재서 포개지는 면·받치는 그늘·얇은 가장자리를 고른다.
  float side=clamp(3.*sin((sun.x-p.x+floor(drifts.y))*6.2831853/W),-1.,1.);
  float nearD=moisture(p+vec2(side*2.,-4.));
  float farD=moisture(p+vec2(side*6.,-13.));
  float light=.53+(d-nearD)*.042+(17.-farD)*.021+(.47-clamp((p.y+12.)/80.,0.,1.))*.55;
  float tone=light>.92?5.:light>.64?7.:light>.37?4.:light>.14?6.:3.;
  return vec2(tone,middleOpacity(d));
 }
`;

/** 해의 원반 안에 21개 점을 둔다. 몸통과 옅은 가장자리의 빛 투과율을 구분한다. */
export function terraceDiscCover(map: Uint8Array, width: number, x: number, y: number, drift: number[], bob: number, overcast: number, flow: CloudFlow, alpha = 1): number {
  let total = 0;
  const height = map.length / (width * 2);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    if (i * i + j * j > 5) continue;
    let direct = 1;
    for (let layer = 1; layer <= (overcast ? 2 : 1); layer++) {
      let cx = x + i * 6 + Math.floor(drift[layer]);
      const row = y + j * 6;
      let cy = row + CLOUD_ROWS_ABOVE;
      let rainAlpha = overcast;
      if (layer === 2) {
        const u = cx * 11 / width + flow.phase * 6, v = (row - bob) / 132 - flow.phase * 7;
        const displaced = row - bob + Math.round((airAt(flow.air, u, v, 0) - .5) * 14);
        cy = Math.floor(displaced < 0 ? displaced * 2 / 5 : displaced) + RAIN_ROWS_ABOVE;
        if (cy < 0) {
          const above = Math.ceil(-cy / RAIN_REPEAT);
          cx += RAIN_SHIFT * above;
          cy += RAIN_REPEAT * above;
        }
        if (displaced > 20) rainAlpha *= Math.min(1, Math.max(.54, 1 + (airAt(flow.air, u, v, 1) - .5) * 1.2));
      }
      if (cy < 0 || cy >= height) continue;
      const k = (cy * width + ((cx % width) + width) % width) * 2;
      const bits = ((map[k] | map[k + 1] << 8) >> (layer * 5)) & 31;
      if (layer === 1) {
        direct *= 1 - middleOpacity(cloudDensity(bits, cx, row, width, flow)) * alpha;
      } else if (bits & 7) {
        direct *= 1 - (.49 + (bits >> 3) * .15) * rainAlpha * ((bits & 7) === 2 ? .49 : 1);
      }
    }
    total += 1 - direct;
  }
  return total / 21;
}

