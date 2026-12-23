/**
 * 방귀 유체의 CPU 계산 — 그래픽카드로 계산할 수 없는 PC 에서 대신한다. 화면 시안에서 쓴 풀이 그대로이고 한 칸에 8점이라
 * 그래픽카드 쪽(gasGpu.ts, 한 칸 16점)보다 성글다. 흐름을 미는 식은 두 곳이 같다 — 한쪽을 고치면 다른 쪽도 고친다.
 */
import { CRAZY_CELLS, CRAZY_H, CRAZY_W, GAS } from '../rules/types.ts';
import type { CrazyMatch } from '../rules/types.ts';
import { CEL, CEL_LOOK, CHUNK, FIRST_BAND, GAS_LOOK, GAS_TABLE, POOP_TONES, RAINBOW, gasTable } from './gasHues.ts';
import { crazyGasField, readGasField } from './gasShapes.ts';
import type { CrazyGas } from './gasShapes.ts';

/** 한 칸의 점 수. */
const N = 8;
const W = CRAZY_W * N + 2, SIZE = W * (CRAZY_H * N + 2);
const at = (x: number, y: number) => x + y * W;
const layer = () => new Float32Array(SIZE);
/** q 와 그 오른쪽 · 아래 네 점 가운데 가장 짙은 점. */
function densest(a: Float32Array, q: number): number {
  let best = a[q + 1] > a[q] ? q + 1 : q;
  if (a[q + W] > a[best]) best = q + W;
  return a[q + W + 1] > a[best] ? q + W + 1 : best;
}

export class CpuGas implements CrazyGas {
  readonly kind = 'cpu';
  private readonly field = crazyGasField();
  /** 흐름(점/초) · 짙기 · 결(물감). 뒤에 0 이 붙은 것은 실어 나르기 전의 것. */
  private u = layer(); private v = layer(); private u0 = layer(); private v0 = layer();
  private a = layer(); private a0 = layer(); private s = layer(); private s0 = layer();
  /** 점마다의 색(gasHues.ts 의 색표에서 몇 번째). 흐름을 따라가되 섞이지 않는다. */
  private c = new Uint8Array(SIZE); private c0 = new Uint8Array(SIZE);
  private readonly p = layer(); private readonly div = layer(); private readonly curl = layer();
  /** 지금 맵의 폭과 높이(점). 표는 가장 큰 맵에 맞춰 두고 이만큼만 센다. */
  private nx = CRAZY_W * N; private nz = CRAZY_H * N;
  /** 막힌 점. 판의 테두리도 막힌 것으로 친다. */
  private readonly solid = new Uint8Array(SIZE).fill(1);
  /** 그 칸에 마지막으로 있던 방귀가 응가 가스인지(색). */
  private readonly poopy = new Uint8Array(CRAZY_CELLS);
  private time = 0;
  private sheet: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; image: ImageData; /** 도트마다 무엇이 찍혔는지: 0 빈 데, 1 · 2 셀화의 밝은 톤 · 어두운 톤, 3 다른 방귀. */ mark: Uint8Array } | null = null;

  step(dt: number, match: CrazyMatch, hues?: readonly number[]): void {
    readGasField(match, this.field, hues);
    this.nx = match.w * N; this.nz = match.h * N;
    this.time += dt;
    this.wall();
    this.push(dt);
    this.swirl(dt);
    this.project();
    this.carry(dt);
  }

  /** 그 칸의 평균 짙기. */
  density(cell: number): number {
    let sum = 0;
    const x0 = (cell % CRAZY_W) * N + 1, y0 = Math.floor(cell / CRAZY_W) * N + 1;
    for (let y = y0; y < y0 + N; y++) for (let x = x0; x < x0 + N; x++) sum += this.a[at(x, y)];
    return sum / (N * N);
  }

  /** 그 칸 가운데의 색(색표에서 몇 번째). */
  hue(cell: number): number { return this.c[at((cell % CRAZY_W) * N + 1 + N / 2, Math.floor(cell / CRAZY_W) * N + 1 + N / 2)]; }

  reset(): void {
    for (const f of [this.u, this.v, this.u0, this.v0, this.a, this.a0, this.s, this.s0, this.c, this.c0]) f.fill(0);
    this.poopy.fill(0);
  }

  dispose(): void { this.sheet = null; }

  private wall(): void {
    const { nx, nz, field: { state } } = this;
    for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) this.solid[at(x, y)] = state[(((y - 1) / N | 0) * CRAZY_W + ((x - 1) / N | 0)) * 4];
  }

  /** 위험한 칸마다 흐름을 밀고 방귀를 채운다. */
  private push(dt: number): void {
    const { state, flow, hue } = this.field, { u, v, a, s, c, solid, time } = this, frames = dt * 60;
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const kind = state[cell * 4 + 1];
      if (!kind) continue;
      const t = state[cell * 4 + 2], seed = state[cell * 4 + 3], f0 = flow[cell * 4], f1 = flow[cell * 4 + 1], f2 = flow[cell * 4 + 2], f3 = flow[cell * 4 + 3];
      this.poopy[cell] = kind === GAS.poop ? 1 : 0;
      const x0 = (cell % CRAZY_W) * N + 1, y0 = Math.floor(cell / CRAZY_W) * N + 1;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = at(x0 + i, y0 + j);
        if (solid[k]) continue;
        const qx = (i + 0.5) / N - 0.5, qz = (j + 0.5) / N - 0.5;
        // 흐름의 목표(칸/초)와 그리로 당기는 세기, 짙기와 채우는 세기, 물감과 물들이는 세기.
        let tu = 0, tv = 0, pull = 0, full = 0, fill = 0, dye = 0, stain = 0;
        if (kind === GAS.jet || kind === GAS.puff) {
          full = 1.05; fill = 0.3; pull = t < 0.42 ? 0.28 : 0.06;
          if (!f0 && !f1) {
            const r = Math.hypot(qx, qz) + 0.02, turn = 7 * Math.sin(t * 13 + seed);
            tu = (qx * 9 - qz * turn) / r; tv = (qz * 9 + qx * turn) / r;
            dye = Math.sin(Math.atan2(qz, qx) * 2 + r * 11 - t * 30 + seed) > 0 ? 1 : -1; stain = 0.4;
          } else {
            const al = f2 + qx * f0 + qz * f1, la = qz * f0 - qx * f1;
            if (al > t * Math.max(22, f3 / 0.16) || Math.abs(la) > 0.42) continue;
            const along = al > f3 - 0.15 ? 0.8 : 11 - 24 * Math.abs(la), side = Math.sin(al * 4.4 - t * 24 + seed) * 6.5;
            tu = f0 * along - f1 * side; tv = f1 * along + f0 * side;
            dye = Math.sin(t * 38 + seed + (la > 0 ? 1.9 : 0) - al * 5) > 0 ? 1 : -1; stain = al < 0.9 ? 0.5 : 0.06;
          }
        } else if (kind === GAS.poop) {
          // 번지는 동안에는 번지는 빠르기로 밀어내고, 다 번지면 제자리에서 돈다.
          const x = f0 + qx, z = f1 + qz, d = Math.hypot(x, z) + 0.1, spin = 2.5 * Math.exp(-d * 0.35) * Math.sin(t * 1.7 + d * 2.2), out = t < f2 + 0.2 ? Math.min(3.2, 2.6 / Math.max(0.1, f2)) : 0.12;
          tu = (-z * spin + x * out) / d; tv = (x * spin + z * out) / d; pull = 0.05;
          full = 0.8; fill = f3 < 0.5 ? 0.14 : 0.08;
          dye = Math.sin(Math.atan2(z, x) * 3 + d * 3.2 - t * 2.4 + Math.sin(x * 3.1 + t * 1.3) + Math.sin(z * 3.7 - t * 1.1)); stain = 0.035;
        } else if (kind === GAS.slam) {
          // 거대 명훈카와의 엉덩이 밑에서 한꺼번에 뿜어 나와 둘레를 휘감는다.
          const x = f0 + qx, z = f1 + qz, d = Math.hypot(x, z) + 0.1, out = 0.6 + 10 * Math.exp(-t * 5), spin = 5 * Math.sin(t * 9 + d * 2.3 + seed);
          tu = (x * out - z * spin) / d; tv = (z * out + x * spin) / d; pull = 0.2;
          full = 1; fill = 0.28; dye = Math.sin(Math.atan2(z, x) * 7 + d * 5 - t * 24 + seed) > 0 ? 1 : -1; stain = 0.22;
        } else {
          const x = (x0 + i - 0.5) / N, z = (y0 + j - 0.5) / N, wave = (Math.sin(x * 1.7 + time * 1.9) + Math.sin(z * 2.2 - time * 1.5)) * 1.3;
          tu = f0 * 3 - f1 * wave; tv = f1 * 3 + f0 * wave; pull = 0.05;
          full = 0.85; fill = t < 0.6 ? 0.18 : 0.05;
          dye = Math.sin(x * 1.8 + z * 1.4 + 2.2 * Math.sin(z * 1.7 - time * 1.1) + 1.7 * Math.sin(x * 1.5 + time * 0.9) - time * 2.2); stain = 0.03;
        }
        pull = 1 - (1 - pull) ** frames;
        u[k] += (tu * N - u[k]) * pull; v[k] += (tv * N - v[k]) * pull;
        // 무지개는 뿜는 곳과 새로 차는 곳에서만 물들고, 그 뒤로는 흐름에 실려 간다.
        if (hue[cell] !== RAINBOW) c[k] = hue[cell];
        else if (a[k] < 0.3 || stain > 0.2 || c[k] < FIRST_BAND) c[k] = gasTable(RAINBOW, (x0 + i) / N * 0.21 + (y0 + j) / N * 0.17 - time * 0.9);
        a[k] += (full - a[k]) * (1 - (1 - fill) ** frames); s[k] += (dye - s[k]) * (1 - (1 - stain) ** frames);
      }
    }
  }

  /** 퍼지며 사라지는 작은 소용돌이를 다시 돌린다. */
  private swirl(dt: number): void {
    const { u, v, curl, solid, nx, nz } = this;
    for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) { const k = at(x, y); curl[k] = solid[k] ? 0 : (v[k + 1] - v[k - 1] - u[k + W] + u[k - W]) * 0.5; }
    for (let y = 2; y < nz; y++) for (let x = 2; x < nx; x++) {
      const k = at(x, y);
      if (solid[k]) continue;
      const gx = (Math.abs(curl[k + 1]) - Math.abs(curl[k - 1])) * 0.5, gy = (Math.abs(curl[k + W]) - Math.abs(curl[k - W])) * 0.5, l = Math.hypot(gx, gy) + 1e-4;
      u[k] += (gy / l) * curl[k] * 9 * dt; v[k] -= (gx / l) * curl[k] * 9 * dt;
    }
  }

  /** 모이거나 흩어지는 만큼 눌러 고르게 한다 — 벽에 부딪힌 방귀가 옆으로 도는 것이 여기서 나온다. */
  private project(): void {
    const { u, v, p, div, solid, nx, nz } = this;
    for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) {
      const k = at(x, y);
      p[k] = 0;
      if (solid[k]) { u[k] = v[k] = div[k] = 0; continue; }
      div[k] = -0.5 * (u[k + 1] - u[k - 1] + v[k + W] - v[k - W]);
    }
    for (let round = 0; round < 18; round++) for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) {
      const k = at(x, y);
      if (solid[k]) continue;
      const c = p[k];
      p[k] = (div[k] + (solid[k - 1] ? c : p[k - 1]) + (solid[k + 1] ? c : p[k + 1]) + (solid[k - W] ? c : p[k - W]) + (solid[k + W] ? c : p[k + W])) * 0.25;
    }
    for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) {
      const k = at(x, y);
      if (solid[k]) continue;
      const c = p[k];
      u[k] -= 0.5 * ((solid[k + 1] ? c : p[k + 1]) - (solid[k - 1] ? c : p[k - 1]));
      v[k] -= 0.5 * ((solid[k + W] ? c : p[k + W]) - (solid[k - W] ? c : p[k - W]));
    }
  }

  /** 흐름을 따라 실어 나르고, 위험이 끝난 칸은 빨리 옅어지게 한다. */
  private carry(dt: number): void {
    [this.u0, this.u] = [this.u, this.u0]; [this.v0, this.v] = [this.v, this.v0]; [this.a0, this.a] = [this.a, this.a0]; [this.s0, this.s] = [this.s, this.s0]; [this.c0, this.c] = [this.c, this.c0];
    const { u, v, a, s, c, u0, v0, a0, s0, c0, solid, nx, nz } = this, { state } = this.field, drag = Math.exp(-1.5 * dt);
    const slow = Math.exp(-0.25 * dt), fast = Math.exp(-7 * dt), thin = Math.exp(-3 * dt);
    for (let y = 1; y <= nz; y++) for (let x = 1; x <= nx; x++) {
      const k = at(x, y);
      if (solid[k]) { u[k] = v[k] = a[k] = s[k] = 0; continue; }
      let px = Math.min(nx + 0.499, Math.max(0.5, x - u0[k] * dt)), py = Math.min(nz + 0.499, Math.max(0.5, y - v0[k] * dt));
      if (solid[at(Math.round(px), Math.round(py))]) { px = x; py = y; }
      const i = px | 0, j = py | 0, fx = px - i, fy = py - j, q = at(i, j);
      const m0 = (1 - fx) * (1 - fy), m1 = fx * (1 - fy), m2 = (1 - fx) * fy, m3 = fx * fy;
      u[k] = (u0[q] * m0 + u0[q + 1] * m1 + u0[q + W] * m2 + u0[q + W + 1] * m3) * drag;
      v[k] = (v0[q] * m0 + v0[q + 1] * m1 + v0[q + W] * m2 + v0[q + W + 1] * m3) * drag;
      const den = a0[q] * m0 + a0[q + 1] * m1 + a0[q + W] * m2 + a0[q + W + 1] * m3;
      const fade = state[(((y - 1) / N | 0) * CRAZY_W + ((x - 1) / N | 0)) * 4 + 1] ? slow : den > 0.35 ? fast : thin;
      // 색은 섞지 않고, 둘레 네 점 가운데 가장 짙은 점의 것을 가져온다.
      c[k] = c0[densest(a0, q)];
      a[k] = den * fade; s[k] = (s0[q] * m0 + s0[q + 1] * m1 + s0[q + W] * m2 + s0[q + W + 1] * m3) * fade;
    }
  }

  draw(g: CanvasRenderingContext2D, x: number, y: number, cellH: number): void {
    const w = (this.nx / N) * 32, h = (this.nz / N) * cellH;
    if (this.sheet?.canvas.width !== w || this.sheet.canvas.height !== h) {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const pen = canvas.getContext('2d');
      if (!pen) return;
      this.sheet = { canvas, g: pen, image: pen.createImageData(w, h), mark: new Uint8Array(w * h) };
    }
    const { canvas, g: pen, image, mark } = this.sheet!, d = image.data, { a, s, c, time } = this, { state, hue } = this.field;
    let lined = false;
    d.fill(0); mark.fill(0);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const gx = (px + 0.5) * N / 32 + 0.5, gy = (py + 0.5) * N / cellH + 0.5, i = gx | 0, j = gy | 0, k = at(i, j);
      const cx = px >> 5, cz = (py / cellH) | 0, cell = cz * CRAZY_W + cx, hot = state[cell * 4 + 1] > 0;
      if (state[cell * 4] || (!hot && a[k] + a[k + 1] + a[k + W] + a[k + W + 1] < 0.08)) continue;
      const fx = gx - i, fy = gy - j, m0 = (1 - fx) * (1 - fy), m1 = fx * (1 - fy), m2 = (1 - fx) * fy, m3 = fx * fy;
      let den = a[k] * m0 + a[k + 1] * m1 + a[k + W] * m2 + a[k + W + 1] * m3, dye = s[k] * m0 + s[k + 1] * m1 + s[k + W] * m2 + s[k + W + 1] * m3;
      const wx = px / 32, wz = py / cellH, color = den > 0.05 ? c[densest(a, k)] : gasTable(hue[cell], wx * 0.21 + wz * 0.17 - time * 0.9), { full, look } = GAS_LOOK[color], poopy = this.poopy[cell] > 0;
      // 깨진 화면: 네 점씩 뭉쳐 한 네모의 가운데를 읽는다.
      if (look === CHUNK && !poopy) {
        const bx = ((px & ~3) + 2) * N / 32 + 0.5, by = Math.min(h - 1, (py & ~3) + 2) * N / cellH + 0.5, p = bx | 0, q = by | 0, at0 = at(p, q), u = bx - p, v = by - q, n0 = (1 - u) * (1 - v), n1 = u * (1 - v), n2 = (1 - u) * v, n3 = u * v;
        den = a[at0] * n0 + a[at0 + 1] * n1 + a[at0 + W] * n2 + a[at0 + W + 1] * n3; dye = s[at0] * n0 + s[at0 + 1] * n1 + s[at0 + W] * n2 + s[at0 + W + 1] * n3;
      }
      let q = den * (1 + 0.12 * Math.sin(wx * 2.3 + time * 0.9) * Math.sin(wz * 2.9 - time * 0.7) + 0.08 * Math.sin((wx + wz) * 4.1 + time * 1.3));
      // 위험한 칸은 늘 꽉 차 보이고(가장자리 두세 점만 일렁인다), 위험이 끝난 방귀는 늘 옅다.
      if (hot) {
        const lx = px - cx * 32, ly = py - cz * cellH, free = (ox: number, oz: number) => cx + ox < 0 || cz + oz < 0 || cx + ox >= CRAZY_W || cz + oz >= CRAZY_H || !state[((cz + oz) * CRAZY_W + cx + ox) * 4 + 1];
        const edge = Math.min(free(-1, 0) ? lx : 99, free(1, 0) ? 31 - lx : 99, free(0, -1) ? ly : 99, free(0, 1) ? cellH - 1 - ly : 99);
        const age = state[cell * 4 + 1] === GAS.poop ? this.field.flow[cell * 4 + 3] : state[cell * 4 + 2];
        if (edge + 1.4 * Math.sin((px + py) * 0.5 + time * 9) > 1.6) q = Math.max(q, 0.6 * Math.min(1, age * 12));
      } else q = Math.min(q, 0.32);
      if (q < 0.16 || (q < 0.22 && look !== CHUNK && ((px + py) & 1))) continue;
      const m = dye / Math.max(0.12, den), step = m > 0.42 ? 0 : m > -0.12 ? 1 : m > -0.6 ? 2 : 3, tone = (poopy ? POOP_TONES : GAS_TABLE[color])[step], cel = look === CEL && !poopy, o = (py * w + px) * 4;
      d[o] = tone[0]; d[o + 1] = tone[1]; d[o + 2] = tone[2]; d[o + 3] = cel ? (q < 0.33 ? CEL_LOOK.thin : CEL_LOOK.thick) : q < 0.33 ? 92 : q < 0.56 ? 158 : poopy ? 214 : full;
      mark[o >> 2] = cel ? (step < 2 ? 1 : 2) : 3; lined ||= cel;
    }
    if (lined) this.outline(d, mark, w, h);
    pen.putImageData(image, 0, 0);
    g.drawImage(canvas, x, y);
  }

  /** 셀화의 선: 덩이의 가장자리는 진한 파랑, 그늘의 가장자리는 옅은 파랑 색연필. gasGpu.ts 의 dots 와 같은 셈이다. */
  private outline(d: Uint8ClampedArray, mark: Uint8Array, w: number, h: number): void {
    for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const me = mark[i];
      if (me === 0 || me === 3) continue;
      const left = x > 0 ? mark[i - 1] : me, right = x + 1 < w ? mark[i + 1] : me, up = y > 0 ? mark[i - w] : me, down = y + 1 < h ? mark[i + w] : me;
      const color = !left || !right || !up || !down ? CEL_LOOK.rim : ((right !== me && right !== 3) || (down !== me && down !== 3)) && (x + y) % 3 !== 0 ? CEL_LOOK.fold : null;
      if (color) { const o = i * 4; d[o] = color[0]; d[o + 1] = color[1]; d[o + 2] = color[2]; d[o + 3] = 255; }
    }
  }
}
