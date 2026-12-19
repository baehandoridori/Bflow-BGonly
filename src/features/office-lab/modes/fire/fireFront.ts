/**
 * 방구 점화의 불 — 사무실 방구 가스(domain/officeGas.ts 의 OfficeGas) 위에서 번지는 불.
 *  - 가스 칸(사무실 한 칸의 1/4 × 1/4)마다 '타는 중'을 적는다. 불붙은 칸은 그 칸의 가스를 태워 없애고(타는 동안 흘러든 가스도),
 *    잠깐 뒤 이웃 칸의 가스에 옮겨붙는다. 진할수록 빨리 번지고 오래 탄다.
 *  - 이웃은 가스 계산의 이웃 번호표를 그대로 쓴다 — 벽은 넘지 않고 문으로는 지나간다(사무실 가스와 같은 규칙).
 *
 * 사무실 가스에는 가스를 덜어 내는 공개 함수가 없어서, 실험실에서만 그 계산의 칸 배열을 직접 고친다(사무실 코드는 고치지 않는다).
 * 칸 배열의 모양이 바뀌어 읽을 수 없으면 gasInside 가 null 을 주고, 불은 붙지 않는다(방구는 그대로).
 */
import { OFFICE_GAS_CELLS } from '../../../office/domain/officeGas.ts';

/** OfficeGas 안의 칸 배열(이름이 바뀌면 읽지 않는다). a: 가스의 양, r · g · b: 색마다의 양. 이웃 번호표는 막히면 자기 번호. */
export interface FireGasInside {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly a: Float32Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly nW: Int32Array;
  readonly nE: Int32Array;
  readonly nN: Int32Array;
  readonly nS: Int32Array;
  /** 가스 칸마다의 방 번호(바닥이 아니면 음수). */
  readonly room: Int16Array;
}

export function gasInside(gas: object): FireGasInside | null {
  const g = gas as Partial<Record<keyof FireGasInside, unknown>>;
  const floats = [g.a, g.r, g.g, g.b].every((value) => value instanceof Float32Array);
  const links = [g.nW, g.nE, g.nN, g.nS].every((value) => value instanceof Int32Array);
  const sizes = [g.nx, g.nz, g.x0, g.z0].every((value) => typeof value === 'number' && Number.isFinite(value));
  if (!floats || !links || !sizes || !(g.room instanceof Int16Array)) return null;
  const inside = gas as FireGasInside;
  return inside.a.length === inside.nx * inside.nz ? inside : null;
}

/** 사무실 한 칸에 든 가스 칸의 수(불의 넓이를 칸으로 적을 때). */
export const FIRE_PER_TILE = OFFICE_GAS_CELLS * OFFICE_GAS_CELLS;
/** 라이터 불꽃이 불을 붙이는 진하기(가스 칸 하나의 양). 구름이 눈에 보이는 진하기(약 0.026)보다 조금 짙다. */
export const FIRE_IGNITE = 0.04;
/** 이웃으로 옮겨붙는 진하기 — 보이는 구름의 가장자리까지 탄다. */
const SPREAD_MIN = 0.022;
/** 옮겨붙는 데 걸리는 시간(초). 가스 칸이 1/4칸이라 한 칸을 건너는 데 이것의 네 배쯤. */
const SPREAD_DELAY = 0.026;
/** 한 칸이 타는 시간(초). */
const BURN_TIME = 0.42;
/** 가스의 양을 불의 세기(0~2)로 바꾸는 배율. 방구 한 번의 짙은 곳이 1 쯤 된다. */
const FUEL_SCALE = 3;

export class FireFront {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  /** 0 = 타지 않음, 1 = 타는 중. */
  readonly state: Uint8Array;
  readonly ignitedAt: Float32Array;
  /** 불붙을 때 그 칸에 있던 가스(불의 세기, 0~2). */
  readonly fuel: Float32Array;
  /** 칸마다 정해진 흔들림 값(0~1). */
  readonly seed: Float32Array;
  private readonly spread: Uint8Array;
  /** 지금 타는 가스 칸들. */
  active: number[] = [];

  constructor(private readonly gas: FireGasInside) {
    this.nx = gas.nx; this.nz = gas.nz; this.x0 = gas.x0; this.z0 = gas.z0;
    const n = this.nx * this.nz;
    this.state = new Uint8Array(n);
    this.ignitedAt = new Float32Array(n);
    this.fuel = new Float32Array(n);
    this.spread = new Uint8Array(n);
    this.seed = new Float32Array(n);
    for (let k = 0; k < n; k++) this.seed[k] = ((Math.sin(k * 12.9898) * 43758.5453) % 1 + 1) % 1;
  }

  /** 그 자리(칸, 소수)를 담은 가스 칸. 바닥이 아니면 -1. */
  index(x: number, z: number): number {
    const i = Math.floor((x - this.x0) * OFFICE_GAS_CELLS), j = Math.floor((z - this.z0) * OFFICE_GAS_CELLS);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    const k = i + j * this.nx;
    return this.gas.room[k] < 0 ? -1 : k;
  }

  centerX(k: number): number { return this.x0 + ((k % this.nx) + 0.5) / OFFICE_GAS_CELLS; }
  centerZ(k: number): number { return this.z0 + (Math.floor(k / this.nx) + 0.5) / OFFICE_GAS_CELLS; }
  /** 짝수 줄 · 짝수 칸(2×2 묶음마다 하나) — 큰 그림(번쩍임)은 이 칸에서만 그린다. */
  coarse(k: number): boolean { return (k % this.nx) % 2 === 0 && Math.floor(k / this.nx) % 2 === 0; }

  /** 그 자리 둘레(5×5 가스 칸 — 1칸 남짓)에서 가장 짙은, 아직 타지 않는 칸. */
  densest(x: number, z: number): { k: number; value: number } {
    const ci = Math.floor((x - this.x0) * OFFICE_GAS_CELLS), cj = Math.floor((z - this.z0) * OFFICE_GAS_CELLS);
    let best = -1, value = 0;
    for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) {
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
      const k = i + j * this.nx;
      if (this.gas.room[k] >= 0 && !this.state[k] && this.gas.a[k] > value) { value = this.gas.a[k]; best = k; }
    }
    return { k: best, value };
  }

  /** 그 칸의 가스를 태워 없앤다. */
  private consume(k: number): void {
    const g = this.gas;
    g.a[k] = 0; g.r[k] = 0; g.g[k] = 0; g.b[k] = 0;
  }

  ignite(k: number, now: number): boolean {
    if (k < 0 || this.state[k] || this.gas.room[k] < 0) return false;
    this.state[k] = 1;
    this.fuel[k] = Math.min(2, this.gas.a[k] * FUEL_SCALE + 0.05);
    this.consume(k);
    this.ignitedAt[k] = now;
    this.spread[k] = 0;
    this.active.push(k);
    return true;
  }

  /** 불을 한 걸음 번지게 한다. 새로 불붙은 칸들을 돌려준다. */
  burn(now: number): number[] {
    const g = this.gas, fresh: number[] = [], still: number[] = [];
    // 새로 불붙은 칸은 ignite 가 this.active 에 더한다 — 지금 훑는 목록과 섞이지 않게 떼어 둔다.
    const list = this.active;
    this.active = [];
    for (const k of list) {
      const age = now - this.ignitedAt[k], fuel = Math.min(1, this.fuel[k]);
      // 타는 칸으로 흘러든 가스는 바로 탄다.
      if (g.a[k] > 0) this.consume(k);
      if (!this.spread[k] && age >= SPREAD_DELAY * (0.7 + this.seed[k] * 0.6) / (0.55 + fuel)) {
        this.spread[k] = 1;
        for (const m of [g.nW[k], g.nE[k], g.nN[k], g.nS[k]]) {
          if (m !== k && !this.state[m] && g.a[m] >= SPREAD_MIN && this.ignite(m, now)) fresh.push(m);
        }
      }
      if (age < this.burnTime(k)) still.push(k);
      else this.state[k] = 0;
    }
    this.active = still.concat(this.active);
    return fresh;
  }

  burnTime(k: number): number {
    return BURN_TIME + Math.min(1.2, this.fuel[k]) * 0.45 + this.seed[k] * 0.12;
  }
}
