/** 상공의 권운. 구름 그림 세 층이 쓰고 남은 한 비트에 가닥의 윤곽만 한 번 그린다.
 * 색과 농도, 바람에 풀리는 모양은 기존 구름과 같은 흐름표에서 얻는다. */
export function inkUpperCirrus(map: Uint8Array, width: number, height: number): void {
  let seed = 37687;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // 360도 원화에서 시작 열, 높이, 길이, 꼬리의 상승 폭, 가닥 수.
  // 같은 방향으로 쓸린 가닥 사이에 바람이 뜯어 낸 틈을 남긴다.
  for (const [x, y, length, rise, count] of [
    [-83, 93, 245, 39, 18], [121, 73, 87, 9, 7], [266, 32, 285, -22, 21],
    [421, 109, 171, 16, 11], [678, 61, 227, 31, 18], [823, 91, 153, 19, 8],
    [1035, 72, 279, -17, 24], [1265, 37, 109, 8, 7], [1389, 102, 297, 47, 21],
    [1487, 41, 142, 12, 9], [1785, 51, 212, -25, 14], [1966, 99, 110, 17, 8],
    [2122, 76, 361, 43, 24], [2256, 100, 142, 25, 10],
  ]) {
    for (let j = 0; j < count; j++) {
      const start = dice() * .56, span = (.22 + dice() * .66) * (1 - start);
      const offset = dice() * 13, curl = dice() * 12, fork = (dice() - .5) * 24;
      for (let i = 0; i < span * length; i += 2) {
        const t = i / (span * length), u = start + i / length;
        if (dice() < .025 + .38 * t ** 3) continue;
        const row = Math.round(y + offset - rise * u * u - curl * (1 - t) ** 3 + fork * t * t);
        if (row < 4 || row >= height - 4) continue;
        const col = x + Math.round(u * length);
        const run = t < .65 ? 4 : 2;
        for (let k = 0; k < run; k++) {
          const index = row * width + (col + k + width) % width;
          map[index * 2 + 1] |= 128;
        }
      }
    }
  }
}

/** 별똥별보다 천천히, 꼬리 없이. 한 번 횡단하는 동안 반사각이 맞는 순간만 밝다.
 * 시점에 붙지 않도록 360° 그림 위의 위치를 사용하고, 다음 궤도로 바뀌기 전에 사라진다. */
export function satellitePass(seconds: number, width: number) {
  const cycle = Math.floor(seconds / 137);
  const age = seconds - cycle * 137;
  const seed = (Math.imul(cycle, 2654435761) >>> 0) / 4294967296;
  const t = (age - 41 - seed * 19) / 37;
  if (Math.abs(t) >= 1) return null;
  const centre = width * (.625 + seed);
  const x = Math.round(centre + t * (cycle % 2 ? -450 : 450));
  const y = Math.round(-116 + 38 * seed + 32 * t * t);
  const light = Math.min(1, (1 - Math.abs(t)) * 6);
  const glint = Math.max(0, 1 - Math.abs(t) * 28) ** 2;
  return { x: (x + width) % width, y, light, glint };
}
