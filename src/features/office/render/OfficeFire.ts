/**
 * 방구 점화(v1.173.0, 밤 사무실 실험실의 modes/fire/fireMode.ts 에서 옮겨 옴) — 라이터 불꽃이 짙은 방구 가스에 닿으면 불이 가스를 따라 번진다.
 * 무대(OfficeStage)가 하나를 쥐고 한 장마다 step 을 부른다.
 *  - 라이터: L 을 누르면 OFFICE_LIGHTER_SECONDS 초 동안 손 앞에 작은 불꽃이 켜진다(단추는 없다). 남이 켜면({ k:'r' }) 그 사람 앞에도 보인다.
 *    담배(C)와는 따로다 — 담배를 물어도 라이터는 켜지지 않는다.
 *  - 불을 붙일지는 라이터를 켠 사람의 PC 만 정한다(그 PC 의 가스로). 붙으면 step 이 그 자리(lit)를 돌려주고, 무대가 { k:'x', x, z } 로 알린다.
 *    받은 PC 는 자기 가스의 그 자리 둘레에 붙인다(hear). 구름의 모양은 PC 마다 조금 다르므로(officeGas.ts 머리말) 번지는 넓이도 조금 다를 수 있다.
 *    시험용 인물의 라이터는 이 PC 가 정하고 알리지 않는다(그 사람은 이 화면에만 있다).
 *  - 불(domain/officeFire.ts): 가스 칸에서 칸으로 번지며 그 가스를 태워 없앤다. 벽은 넘지 않고 문으로는 지나간다. 담배 연기는 타지 않는다.
 *  - 불길 위에 선 사람은 step 의 hit 으로 돌려준다 — 무대가 render/BaePlay.ts 의 scorch 로 튀어 올렸다 엎어지게 한다. 누가 튀었는지는 PC 마다 정한다.
 *  - 불 꺼진 실내에서 조명 효과가 켜져 있으면 lights() 의 주황 불빛(불길 · 라이터)이 가구를 비춘다(render/light/OfficeLighting.ts 의 fires).
 *    그 밖(불이 켜진 사무실 · 테라스 · 조명 효과를 끈 어두운 사무실)에서는 glowLights() 의 불빛이 바닥 · 벽 · 가구 · 사람을 비춘다(officeFireGlow.ts, v1.173.1).
 *  - 움직임 '최소'면 불꽃이 일렁이지 않는다.
 * 서버에 적는 것은 없다. 불이 없으면 그리지도 계산하지도 않는다(active).
 */
import type { Object3D } from 'three';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeGas } from '../domain/officeGas.ts';
import { OFFICE_FIRE_IGNITE, OFFICE_FIRE_PER_TILE, OFFICE_FIRE_SPREAD_MIN, OfficeFireFront } from '../domain/officeFire.ts';
import { OfficeFireLayer } from './officeFireLayer.ts';
import { OFFICE_FIRE_GLOW_MAX } from './officeFireGlow.ts';
import type { OfficeFireGlow } from './officeFireGlow.ts';

/** 라이터가 켜져 있는 시간(초). */
export const OFFICE_LIGHTER_SECONDS = 1.6;
/** 불붙은 지 이 초 안인 칸 위에 선 사람이 튀어 오른다. */
const HIT_SECONDS = 0.3;
const MAX_BITS = 1200;

/** 불빛 하나(render/light/OfficeLighting.ts 의 OfficeLightFire 와 같은 모양). */
export interface OfficeFireLight { x: number; y: number; z: number; color: number; power: number; reach: number; decay: number }
/** 사람 하나의 자리(라이터 · 튀어 오르기를 정할 때). */
export interface OfficeFireSpot { x: number; z: number; dir: OfficeFacing }
export interface OfficeFireStepResult {
  /** 이 PC 가 정한 라이터로 방금 불이 붙었다(알릴 자리). 시험용 인물의 것이면 null. */
  lit: { x: number; z: number } | null;
  /** 방금 불길 위에 있던 사람들(계정 id). */
  hit: string[];
  /** 내가 붙인 불이 방금 꺼졌다: 탄 넓이(칸). */
  done: number | null;
}

/** 켜진 라이터 하나. at 은 마지막 장에서 불꽃이 있던 자리(불빛용 — 아직 그리지 않았으면 null). */
interface Lighter { u: string; left: number; decide: boolean; tell: boolean; at: { x: number; y: number; z: number } | null }
interface Bit { kind: 'spark' | 'smoke'; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; seed: number }

const FACE: Readonly<Record<OfficeFacing, readonly [number, number]>> = { D: [0, 1], U: [0, -1], L: [-1, 0], R: [1, 0] };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 불빛의 색(조명 쪽이 officeColor 로 바꾼다): 막 붙은 불 · 타는 불 · 불씨. */
const FIRE_FLASH = 0xffa24a, FIRE_BURN = 0xff7a30, FIRE_EMBER = 0xff7a2a, FIRE_LIGHTER = 0xffb35a;
/** 라이터 불빛을 몇 개까지 비추나(가까운 차례가 아니라 켠 차례). */
const LIGHTER_LIGHTS = 2;

export class OfficeFire {
  private readonly soft = new OfficeFireLayer(6000, 'soft', 2);
  private readonly flame = new OfficeFireLayer(5000, 'flame', 3);
  private front: OfficeFireFront | null = null;
  private lighters: Lighter[] = [];
  private readonly bits: Bit[] = [];
  /** 지금 번지는 불(하나로 센다 — 따로 붙은 불도 함께 탄 넓이로). mine 은 내 라이터로 붙었는지. */
  private readonly blast = { on: false, cells: 0, cx: 0, cz: 0, glow: 0, mine: false };
  private readonly glows: { x: number; z: number }[] = [];
  private glowPick = 0;
  private last = 0;
  /** 이 화면에서 지금까지 탄 가스 칸(시험 · 개발 손잡이용). */
  private burntCells = 0;
  private disposed = false;

  constructor(world: Object3D) {
    world.add(this.soft.mesh, this.flame.mesh);
  }

  /** 가스 계산이 새로 생겼다(방을 다시 지을 때마다). 타던 불은 버린다. */
  setGas(gas: OfficeGas | null): void {
    this.front = gas ? new OfficeFireFront(gas.fireCells()) : null;
    this.blast.on = false; this.blast.glow = 0;
  }

  /**
   * u 가 라이터를 켰다(L). decide 면 이 PC 가 불을 붙일지 정하고, tell 이면 붙었을 때 step 이 그 자리를 돌려준다(알린다).
   * 나는 decide · tell, 시험용 인물은 decide 만, 남은 둘 다 아니다(그 사람의 PC 가 정해 알린다).
   */
  lighter(u: string, decide: boolean, tell: boolean): void {
    if (this.disposed) return;
    const one = this.lighters.find((l) => l.u === u);
    if (one) { one.left = OFFICE_LIGHTER_SECONDS; one.decide = decide; one.tell = tell; return; }
    this.lighters.push({ u, left: OFFICE_LIGHTER_SECONDS, decide, tell, at: null });
  }

  /** u 의 라이터가 지금 켜져 있다. */
  lit(u: string): boolean {
    return this.lighters.some((one) => one.u === u);
  }

  /** 남의 PC 가 그 자리에서 불을 붙였다: 내 가스의 그 둘레에서 가장 짙은 칸에 붙인다. 붙일 가스가 없으면 불똥만 튄다. */
  hear(x: number, z: number, now: number): void {
    const front = this.front;
    if (this.disposed || !front) return;
    const near = front.densest(x, z);
    if (near.k >= 0 && near.value >= OFFICE_FIRE_SPREAD_MIN && front.ignite(near.k, now)) {
      this.start(front.centerX(near.k), front.centerZ(near.k), false);
      this.blast.cells += 1;
      this.burntCells += 1;
      return;
    }
    for (let i = 0; i < 6; i++) this.spark(x, z, 0.6, Math.random());
  }

  /** 불이나 라이터 · 불똥 · 연기가 있어 다시 그려야 한다. */
  get active(): boolean {
    return this.lighters.length > 0 || this.bits.length > 0 || this.blast.on || this.blast.glow > 0 || (this.front?.active.length ?? 0) > 0;
  }

  /**
   * 한 장. now 는 초(performance.now() / 1000). spotOf 는 사람의 지금 자리(없으면 null), people 은 튀어 오를 수 있는 사람들(앉지 않고 장난을 받는),
   * shows 는 그 자리가 지금 보이는 공간인지, dark 는 실내 불이 꺼졌는지(불꽃이 스크린으로 빛나고 연기가 어둡다 — 켜져 있으면 불꽃을 덮어 그려 밝은 바닥에서도
   * 주황이 남게 한다).
   */
  step(now: number, spotOf: (u: string) => OfficeFireSpot | null, people: readonly { u: string; x: number; z: number }[],
    shows: (x: number, z: number) => boolean, dark: boolean, reduce: boolean): OfficeFireStepResult {
    const result: OfficeFireStepResult = { lit: null, hit: [], done: null };
    const dt = this.last > 0 ? Math.min(0.1, Math.max(0, now - this.last)) : 0;
    this.last = now;
    const front = this.front;
    // 라이터: 켜져 있는 동안 불꽃 둘레의 가스가 짙으면 불이 붙는다(정하는 PC 에서만).
    for (let i = this.lighters.length - 1; i >= 0; i--) {
      const one = this.lighters[i], at = this.lighterAt(one.u, spotOf);
      one.left -= dt;
      if (one.left <= 0 || !at) { this.lighters.splice(i, 1); continue; }
      one.at = shows(at.x, at.z) ? at : null;
      if (!one.decide || !front) continue;
      const near = front.densest(at.x, at.z);
      if (near.k >= 0 && near.value >= OFFICE_FIRE_IGNITE && front.ignite(near.k, now)) {
        const x = front.centerX(near.k), z = front.centerZ(near.k);
        this.start(x, z, one.tell);
        this.blast.cells += 1;
        this.burntCells += 1;
        if (one.tell) result.lit = { x, z };
        one.decide = false;
      }
    }
    // 불: 한 걸음 번지고, 새로 붙은 칸에서 불똥과 (다 탄 뒤 피어오를) 연기가 나온다.
    const fresh = front ? front.burn(now) : [];
    this.blast.cells += fresh.length;
    this.burntCells += fresh.length;
    if (front) for (const k of fresh) {
      const x = front.centerX(k), z = front.centerZ(k), fuel = Math.min(1.2, front.fuel[k]);
      if (Math.random() < 0.15) this.spark(x, z, fuel, Math.random());
      if (Math.random() < 0.14) {
        this.addBit({ kind: 'smoke', x: x + (Math.random() - 0.5) * 0.3, y: 0.7, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.2, vy: 0.35 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.2, age: -front.burnTime(k) * (0.7 + Math.random() * 0.4), life: 1.8 + Math.random() * 1.4, size: 0.5 + fuel * 0.3, seed: Math.random() });
      }
    }
    if (fresh.length) this.blast.glow = 1;
    // 불길 위의 사람: 불붙은 지 얼마 안 된 칸에 서 있으면 튀어 오른다.
    if (front && (fresh.length || front.active.length)) for (const one of people) {
      const k = front.index(one.x, one.z);
      if (k >= 0 && front.state[k] && now - front.ignitedAt[k] < HIT_SECONDS) result.hit.push(one.u);
    }
    // 불빛: 타는 칸들의 가운데를 따라가는 큰 불빛 하나와 타는 칸 두 곳의 작은 불빛.
    const active = front ? front.active : [];
    if (front && active.length) {
      let sx = 0, sz = 0;
      for (const k of active) { sx += front.centerX(k); sz += front.centerZ(k); }
      const follow = 1 - Math.exp(-10 * dt);
      this.blast.cx = lerp(this.blast.cx, sx / active.length, follow);
      this.blast.cz = lerp(this.blast.cz, sz / active.length, follow);
      this.glowPick -= dt;
      if (this.glowPick <= 0) {
        this.glowPick = 0.09;
        this.glows.length = 0;
        for (let i = 0; i < 2; i++) { const k = active[Math.floor(Math.random() * active.length)]; this.glows.push({ x: front.centerX(k), z: front.centerZ(k) }); }
      }
    } else this.glows.length = 0;
    if (this.blast.on && !active.length) {
      this.blast.on = false;
      if (this.blast.mine) result.done = Math.round(this.blast.cells / OFFICE_FIRE_PER_TILE * 10) / 10;
    }
    this.blast.glow = active.length ? Math.max(this.blast.glow * 0.98, 0.6) : Math.max(0, this.blast.glow - dt * 2.2);
    this.flame.setGlow(dark);
    this.draw(dt, now, spotOf, shows, dark, reduce);
    return result;
  }

  /** 시험 · 개발 손잡이: 지금 타는 가스 칸, 지금까지 탄 가스 칸, 켜져 있는 라이터. */
  stats(): { burning: number; burnt: number; lighters: number } {
    return { burning: this.front?.active.length ?? 0, burnt: this.burntCells, lighters: this.lighters.length };
  }

  /**
   * 지금의 불빛(조명 효과가 켜진 불 꺼진 실내에서만 쓰인다). 불길의 큰 불빛 하나, 라이터의 작은 불빛 둘까지, 불씨의 작은 불빛 둘까지 — 이 차례로
   * 조명의 점광원 자리를 먼저 쓴다(자리가 모자라면 뒤의 것이 빠진다).
   */
  lights(now: number, reduce: boolean): OfficeFireLight[] {
    const { blast } = this, list: OfficeFireLight[] = [];
    const flick = reduce ? 1 : 0.82 + 0.18 * Math.sin(now * 29) * Math.sin(now * 17 + 1.3);
    const lighters = this.lighters.filter((one) => one.at).slice(0, LIGHTER_LIGHTS);
    if (blast.glow <= 0) {
      for (const one of lighters) list.push(this.lighterLight(one, now, reduce));
      return list;
    }
    const burning = this.front?.active.length ?? 0;
    list.push({ x: blast.cx, y: 1.1, z: blast.cz, color: blast.glow > 0.7 ? FIRE_FLASH : FIRE_BURN, power: (5 + Math.min(960, burning) * 0.011) * blast.glow * flick, reach: 11, decay: 1.4 });
    for (const one of lighters) list.push(this.lighterLight(one, now, reduce));
    this.glows.forEach((glow, i) => list.push({ x: glow.x, y: 0.7, z: glow.z, color: FIRE_EMBER, power: 2.4 * flick * (0.85 + 0.15 * Math.sin(now * 13 + i * 2)), reach: 3.6, decay: 1.6 }));
    return list;
  }

  /**
   * 둘레를 비추는 빛(불이 켜진 사무실 · 테라스 · 조명 효과를 끈 어두운 사무실 — officeFireGlow.ts). 번지는 불길 하나(타는 칸이 많을수록 넓게),
   * 라이터 둘까지, 불씨 하나 — 이 차례로 넷까지. 불이 꺼지면 불길의 빛은 lights() 처럼 잦아든다(blast.glow).
   */
  glowLights(now: number, reduce: boolean): OfficeFireGlow[] {
    const { blast } = this, list: OfficeFireGlow[] = [];
    const flick = reduce ? 1 : 0.86 + 0.14 * Math.sin(now * 29) * Math.sin(now * 17 + 1.3);
    const burning = this.front?.active.length ?? 0;
    if (blast.glow > 0) {
      list.push({ x: blast.cx, y: 0.8, z: blast.cz, color: blast.glow > 0.7 ? FIRE_FLASH : FIRE_BURN, strength: (0.75 + Math.min(0.45, burning * 0.004)) * blast.glow * flick, reach: Math.min(7, 2.6 + Math.sqrt(burning) * 0.18) });
    }
    for (const one of this.lighters.filter((l) => l.at).slice(0, LIGHTER_LIGHTS)) {
      const at = one.at!, lit = OFFICE_LIGHTER_SECONDS - one.left;
      const wave = reduce ? 1 : 0.8 + 0.2 * Math.sin(now * 31 + at.x) * Math.sin(now * 19 + at.z);
      const swell = Math.min(1, lit / 0.08) * Math.min(1, one.left / 0.15);
      list.push({ x: at.x, y: at.y + 0.1, z: at.z, color: FIRE_LIGHTER, strength: 0.8 * wave * swell, reach: 2.3 });
    }
    const ember = this.glows[0];
    if (ember && blast.glow > 0) list.push({ x: ember.x, y: 0.5, z: ember.z, color: FIRE_EMBER, strength: 0.5 * flick, reach: 2.4 });
    return list.slice(0, OFFICE_FIRE_GLOW_MAX);
  }

  dispose(): void {
    this.disposed = true;
    this.soft.dispose();
    this.flame.dispose();
    this.lighters = [];
    this.bits.length = 0;
    this.front = null;
  }

  private start(x: number, z: number, mine: boolean): void {
    if (!this.blast.on) { this.blast.on = true; this.blast.cells = 0; this.blast.cx = x; this.blast.cz = z; this.blast.mine = mine; }
    else if (mine) this.blast.mine = true;
    this.blast.glow = 1;
  }

  private addBit(bit: Bit): void {
    if (this.bits.length < MAX_BITS) this.bits.push(bit);
  }

  private spark(x: number, z: number, fuel: number, seed: number): void {
    const a = Math.random() * Math.PI * 2, s = 0.4 + Math.random() * 1.1;
    this.addBit({ kind: 'spark', x, y: 0.3, z, vx: Math.cos(a) * s, vy: 1.6 + Math.random() * 2.2 * (0.5 + fuel), vz: Math.sin(a) * s, age: 0, life: 0.45 + Math.random() * 0.45, size: 0.1 + Math.random() * 0.07, seed });
  }

  /** 라이터 하나의 작은 불빛(켜질 때 잠깐 밝다가 가라앉는다). */
  private lighterLight(one: Lighter, now: number, reduce: boolean): OfficeFireLight {
    const at = one.at!, lit = OFFICE_LIGHTER_SECONDS - one.left;
    const flick = reduce ? 1 : 0.78 + 0.22 * Math.sin(now * 31 + at.x) * Math.sin(now * 19 + at.z);
    const swell = Math.min(1, lit / 0.08) * Math.min(1, one.left / 0.15);
    return { x: at.x, y: at.y + 0.1, z: at.z, color: FIRE_LIGHTER, power: 1.6 * flick * swell, reach: 3.2, decay: 1.7 };
  }

  private lighterAt(u: string, spotOf: (u: string) => OfficeFireSpot | null): { x: number; y: number; z: number } | null {
    const at = spotOf(u);
    if (!at) return null;
    const [fx, fz] = FACE[at.dir];
    return { x: at.x + fx * 0.42, y: 0.95, z: at.z + fz * 0.42 };
  }

  private draw(dt: number, now: number, spotOf: (u: string) => OfficeFireSpot | null, shows: (x: number, z: number) => boolean, dark: boolean, reduce: boolean): void {
    const { soft, flame } = this;
    // 덮어 그릴 때(밝은 사무실)는 불혀를 조금 더 짙게 — 겹쳐도 그 색을 넘지 않으므로 하얗게 타지 않는다.
    const shade = dark ? 0.6 : 1, thick = dark ? 1 : 1.5;
    soft.begin();
    flame.begin();
    // 알갱이(불똥 · 연기). 보이지 않는 공간(테라스 ↔ 실내)의 것은 그리지 않는다.
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const bit = this.bits[i];
      bit.age += dt;
      if (bit.age >= bit.life) { this.bits.splice(i, 1); continue; }
      if (bit.age < 0) continue;
      const u = bit.age / bit.life;
      if (bit.kind === 'spark') {
        bit.vy -= 5 * dt;
        bit.x += bit.vx * dt; bit.y = Math.max(0.05, bit.y + bit.vy * dt); bit.z += bit.vz * dt;
        if (shows(bit.x, bit.z)) flame.push(bit.x, bit.y, bit.z, bit.size * (1 - u * 0.5), 1, lerp(0.75, 0.35, u), lerp(0.35, 0.08, u), 1 - u, bit.seed);
      } else {
        bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.z += bit.vz * dt;
        bit.vx *= 0.99; bit.vz *= 0.99;
        const fade = Math.min(1, u * 5) * (1 - u), grey = lerp(0.2, 0.32, u) * shade;
        if (shows(bit.x, bit.z)) soft.push(bit.x, bit.y, bit.z, bit.size * (1 + u * 1.4), grey, grey * 0.97, grey * 0.95, 0.55 * fade, bit.seed);
      }
    }
    // 타는 칸: 가스 칸(1/4칸)마다 불혀 하나가 아래에서 위로 오르며 사라진다. 겹치면 밝아지므로 하나하나는 옅게, 초록 · 파랑 성분은 낮게 —
    // 여럿이 겹쳐도 하얗게 타지 않고 가운데는 노랑, 둘레는 주황 · 빨강으로 남는다(한솔 2026-12-19, 실험실).
    const front = this.front;
    if (front) for (const k of front.active) {
      const x = front.centerX(k), z = front.centerZ(k);
      if (!shows(x, z)) continue;
      const age = now - front.ignitedAt[k], T = front.burnTime(k), fuel = Math.min(1.2, front.fuel[k]);
      const e = age < 0.08 ? 1.25 : Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, age / T))));
      const s = front.seed[k];
      if (age < 0.14 && front.coarse(k)) flame.push(x + 0.125, 0.55, z + 0.125, 1.0 + fuel * 0.4, 1, 0.5, 0.15, 0.3 * (1 - age / 0.14), s);
      const phase = reduce ? 0.35 : (now * 2.3 + s) % 1;
      const y = 0.12 + phase * (0.55 + fuel * 1.1);
      const size = (0.42 + fuel * 0.4) * (1 - phase * 0.6) * e;
      flame.push(x + (((s * 7.1) % 1) - 0.5) * 0.2, y, z + (((s * 3.7) % 1) - 0.5) * 0.2, size, lerp(1, 0.85, phase), lerp(0.56, 0.18, phase), lerp(0.16, 0.03, phase), Math.min(0.9, 0.42 * thick) * (1 - phase) * Math.min(1, e), s);
    }
    // 라이터 불꽃.
    for (const one of this.lighters) {
      const at = this.lighterAt(one.u, spotOf);
      if (!at || !shows(at.x, at.z)) continue;
      const wob = reduce ? 0 : Math.sin(now * 31) * 0.02;
      flame.push(at.x + wob, at.y, at.z, 0.2, 1, 0.82, 0.42, 0.95, 0.3);
      flame.push(at.x - wob, at.y + 0.09, at.z, 0.14, 1, 0.55, 0.15, 0.8, 0.7);
    }
    soft.end();
    flame.end();
  }
}
