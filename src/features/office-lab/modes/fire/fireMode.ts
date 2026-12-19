/**
 * 방구 점화 — 방구로 가스를 모으고 라이터를 켜면 불이 가스를 따라 번진다.
 *  - 방구(G): 사무실의 방구 그대로다 — 같은 가스 계산(domain/officeGas.ts)과 같은 구름 그림(render/officeGasLayer.ts), 같은 양 · 색 ·
 *    퍼지는 빠르기 · 0.8초 간격 · '뿡~' · 짧게 들썩이기. 내 색은 이 PC 에 고른 방구 색이다(읽기만 한다). 시험용 동료 셋도 돌아다니며
 *    가끔 뀐다(판에서 끄고 켠다). 짙은 가스 속에서는 기침하고, 공기가 '숨 못 쉼'(100%)에 닿으면 그 방의 모두가 2초 쓰러진다(사무실과 같다).
 *  - 창문: 판의 단추로 모든 창문 · 테라스 문을 열고 닫는다(공기가 그쪽으로 빠진다 — 창문 그림은 이 화면에서 움직이지 않는다).
 *  - 라이터(L): 내 앞에 작은 불꽃이 1.6초 켜진다. 불꽃 둘레의 가스가 진하면 불이 붙는다.
 *  - 불: 가스가 이어진 만큼 칸에서 칸으로 번진다. 그때 주황 빛이 진짜 그림자를 만들고(가구 그림자가 일렁인다), 화면이 번쩍이고 흔들리며,
 *    불길 위에 있던 사람은 튀어 올라 빙글 돌다가 바닥에 엎어진다. 불이 지나간 자리에는 연기가 남는다.
 *  - 동작 줄이기를 켜 두었으면 번쩍임과 흔들림을 뺀다.
 * 실험실 화면 안에서만 일어나고 아무것도 저장하거나 보내지 않는다.
 */
import { LinearSRGBColorSpace, Vector3 } from 'three';
import type { Mesh, MeshLambertMaterial, PointLight } from 'three';
import {
  OFFICE_AIR_NAMES, OFFICE_COUGH_AT, OFFICE_FART_COOLDOWN, OFFICE_GAS_COLORS, OFFICE_GAS_DEFAULT_COLOR, OfficeGas, officeFart,
} from '../../../office/domain/officeGas.ts';
import { officeGasCellShown, officePortals, officeSpaceAt, officeSpaces } from '../../../office/domain/officeSpaces.ts';
import type { OfficeSpaces } from '../../../office/domain/officeSpaces.ts';
import { OfficeGasLayer } from '../../../office/render/officeGasLayer.ts';
import { OFFICE_HOP_SECONDS, OFFICE_QUIP_SECONDS, officeHopLift } from '../../../office/render/officePeople.ts';
import { loadOfficeArt } from '../../../office/officeArtFile.ts';
import type { OfficeWallItem } from '../../../../shared/officeLayout.ts';
import type { LabActor, LabApi, LabMode } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { clamp, facingVec, lerp } from '../labUtil.ts';
import { FIRE_IGNITE, FIRE_PER_TILE, FireFront, gasInside } from './fireFront.ts';
import { FireLayer } from './fireLayers.ts';

export interface FireHudState {
  /** 방금 불의 넓이(칸). */
  last: number;
  best: number;
  total: number;
  /** 내가 선 방의 공기(0~100 — 사무실과 같이 '숨 못 쉼'이 100). */
  air: number;
  /** 공기 단계의 이름(상쾌함 · 꿉꿉함 · 독함 · 숨 못 쉼). */
  airName: string;
  /** 창문 · 테라스 문이 열려 있는지(하나라도). */
  venting: boolean;
  /** 여닫을 창문 · 테라스 문의 수. */
  vents: number;
  pals: boolean;
  lighter: boolean;
  burning: boolean;
  /** 가스를 태우는 계산을 쓸 수 없다(사무실 가스의 모양이 바뀜) — 방구만 된다. */
  noFire: boolean;
}

interface Flight { vy: number; vx: number; vz: number; spin: number; roll: number; lift: number; phase: 'air' | 'down'; left: number }
interface Bit { kind: 'spark' | 'smoke' | 'puff'; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; seed: number }
interface Pal { actor: LabActor; wander: number; prank: number; color: string }
interface Lighter { actor: LabActor; left: number; light: PointLight | null }

const PAL_NAMES = ['감자', '두부', '호떡'];
/** 동료의 방구 색(사무실의 고를 수 있는 색 가운데 첫 색 — 기본 색 — 을 뺀 것). */
const PAL_COLORS = OFFICE_GAS_COLORS.slice(1);
/** 공기가 100% 에 닿아 쓰러져 있는 시간(초) — 사무실과 같다. */
const DOWN_SECONDS = 2;
const HOT_LINES = ['앗 뜨거!', '으악!', '내 머리!', '뜨뜨뜨', '살려줘~'];
const LIGHTER_LINES = ['불 좀 볼까?', '라이터 있는데', '찰칵'];
const LIGHTER_SECONDS = 1.6;
const GRAVITY = 16;
const MAX_BITS = 1200;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** 불의 넓이(칸)를 적는 법: 10칸 아래는 소수 한 자리, 그 위는 정수(판과 안내가 같은 수를 보이게). */
export const fireCells = (value: number): string => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

/** 실험실 무대가 사람마다 쥔 그림 재질(빛 재질로 바뀐 것). 그을음 색을 입힐 때만 쓴다 — 없으면 아무것도 하지 않는다. */
function bodyMaterial(actor: LabActor): MeshLambertMaterial | null {
  const mesh = (actor as unknown as { person?: { mesh?: Mesh } }).person?.mesh;
  const material = mesh?.material as MeshLambertMaterial | undefined;
  return material && (material as { isMeshLambertMaterial?: boolean }).isMeshLambertMaterial ? material : null;
}

const smooth = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function createFireMode(): LabMode {
  let api: LabApi;
  let ambience: LabAmbience;
  let gas: OfficeGas;
  let gasLayer: OfficeGasLayer;
  let front: FireFront | null = null;
  let ventItems: readonly OfficeWallItem[] = [];
  let spaces: OfficeSpaces;
  let maskView: number | null | undefined;
  const dots = { value: new Vector3(0, 0, 1) };
  let myColor = OFFICE_GAS_DEFAULT_COLOR;
  let alive = false;
  const lastFart = new Map<LabActor, number>();
  let coughT = 0;
  // 공기 100% 쓰러짐(사무실 BaePlay.checkGas 와 같은 규칙): 모두가 76% 아래로 내려간 적이 있어야 다시 쓰러진다.
  let resetAir = true;
  let downSince = -10;
  const resting = new Set<LabActor>();
  let soft: FireLayer;
  let flame: FireLayer;
  const bits: Bit[] = [];
  const flights = new Map<LabActor, Flight>();
  const hops = new Map<LabActor, number>();
  const soot = new Map<LabActor, number>();
  const lighters: Lighter[] = [];
  let pals: Pal[] = [];
  let blastLight: PointLight | null = null;
  const glowLights: PointLight[] = [];
  let glowPick = 0;
  const blast = { on: false, cells: 0, x: 0, z: 0, cx: 0, cz: 0, glow: 0 };
  let flash = 0;
  let clock = 0;
  const state: FireHudState = { last: 0, best: 0, total: 0, air: 0, airName: OFFICE_AIR_NAMES[0], venting: false, vents: 0, pals: true, lighter: false, burning: false, noFire: false };

  const publish = () => api.hud.set({ ...state });

  function addBit(bit: Bit): void {
    if (bits.length < MAX_BITS) bits.push(bit);
  }

  /** 사무실의 방구 한 번(OfficeStage.fart 와 같다): 0.8초 안에 다시 뀐 것은 넘기고, 등 뒤로 가스가 나오며 '뿡~' 하고 짧게 들썩인다. */
  function fart(actor: LabActor): boolean {
    if (flights.has(actor) || isDown(actor)) return false;
    const now = performance.now();
    if (now - (lastFart.get(actor) ?? -Infinity) < OFFICE_FART_COOLDOWN * 1000) return false;
    const pal = pals.find((one) => one.actor === actor);
    if (!gas.fart(officeFart(actor.walker, pal ? pal.color : myColor))) return false;
    lastFart.set(actor, now);
    if (!api.reduce) hops.set(actor, OFFICE_HOP_SECONDS);
    actor.say('뿡~', OFFICE_QUIP_SECONDS);
    return true;
  }

  function isDown(actor: LabActor): boolean {
    return resting.has(actor) && api.time - downSince < DOWN_SECONDS;
  }

  /** 사무실과 같은 '공기 100% 쓰러짐'(render/BaePlay.ts 의 checkGas · collapse). */
  function checkGas(): void {
    if (!gas.live) { resetAir = true; return; }
    let full = false, clear = true;
    for (const actor of api.actors()) {
      if (actor.hidden) continue;
      const air = gas.airAt(actor.walker.x, actor.walker.z);
      if (air.smoky || air.venting) continue;
      if (air.pct >= 100) full = true;
      if (air.pct > 76) clear = false;
    }
    if (clear) resetAir = true;
    if (!resetAir || !full) return;
    resetAir = false;
    downSince = api.time;
    resting.clear();
    for (const actor of api.actors()) {
      const air = gas.airAt(actor.walker.x, actor.walker.z);
      if (!actor.hidden && !flights.has(actor) && air.pct === 100 && !air.venting && !air.smoky) {
        resting.add(actor);
        const w = actor.walker;
        w.path = []; w.goal = null; w.moving = false;
      }
    }
    if (resting.has(api.me)) api.notice('공기가 숨 못 쉼까지 찼어요 — 방 안의 모두가 쓰러졌어요!');
  }

  /** 열려 있는 공간의 가스만 그린다(사무실과 같다 — 실내에서는 테라스의 가스가 보이지 않는다). */
  function syncMask(): void {
    const me = api.me.walker;
    let view: number | null = null;
    if (!api.world.showAll && spaces.count > 1) {
      const at = officeSpaceAt(api.grid, spaces, me.x, me.z);
      view = at >= 0 ? at : (maskView ?? null);
    }
    if (view === maskView) return;
    maskView = view;
    const shown = view;
    gasLayer.setMask(shown === null ? null : (cx, cz) => officeGasCellShown(api.grid, spaces, shown, cx, cz));
  }

  /** 가스 계산과 구름 그림을 (다시) 만든다 — 처음과 '가스 비우기'. 열어 둔 창문은 이어받지 않는다. */
  function makeGas(): void {
    if (gasLayer) { gasLayer.group.removeFromParent(); gasLayer.dispose(); }
    gas = new OfficeGas(api.grid, ventItems);
    gas.reduce = api.reduce;
    gasLayer = new OfficeGasLayer(gas, dots);
    // 스스로 보이는 구름이다 — 빛 재질로 바꾸지 않고 그림자도 지지 않는다.
    gasLayer.group.traverse((object) => { object.userData.labSkip = true; object.userData.labNoCast = true; });
    api.fx.add(gasLayer.group);
    maskView = undefined;
    const inside = gasInside(gas);
    front = inside ? new FireFront(inside) : null;
    state.noFire = !front;
    if (!front) console.warn('[office-lab] fire: office gas cells are not readable — farts only');
    resetAir = true;
  }

  function setVents(open: boolean): void {
    for (const vent of gas.vents()) gas.setVentOpen(vent.id, open);
  }

  /** 라이터를 켠다. seconds 를 주면 그만큼 켜 둔다(영상용 — 보통은 1.6초). */
  function lighter(actor: LabActor, seconds = LIGHTER_SECONDS): void {
    if (flights.has(actor)) return;
    let one = lighters.find((l) => l.actor === actor);
    if (!one) {
      one = { actor, left: 0, light: api.lights.point({ color: 0xffb060, intensity: 0, distance: 3.2, decay: 1.6 }) };
      lighters.push(one);
    }
    one.left = seconds;
    if (actor !== api.me) actor.say(pick(LIGHTER_LINES), 1.4);
  }

  function lighterAt(one: Lighter): { x: number; y: number; z: number } {
    const w = one.actor.walker, [fx, fz] = facingVec(w.dir);
    return { x: w.x + fx * 0.42, y: 0.95, z: w.z + fz * 0.42 };
  }

  function startBlast(x: number, z: number): void {
    if (!blast.on) {
      blast.on = true; blast.cells = 0; blast.x = x; blast.z = z; blast.cx = x; blast.cz = z;
      blastLight ??= api.lights.point({ shadow: true, color: 0xff8a3a, intensity: 0, distance: 11, decay: 1.4 });
      while (glowLights.length < 3) {
        const light = api.lights.point({ color: 0xff7a2a, intensity: 0, distance: 3.6, decay: 1.6 });
        if (!light) break;
        glowLights.push(light);
      }
    }
    blast.glow = 1;
  }

  /** 불의 넓이(칸): 탄 가스 칸 수를 사무실 칸으로. */
  const blastSize = (): number => Math.round(blast.cells / FIRE_PER_TILE * 10) / 10;

  function endBlast(): void {
    blast.on = false;
    const size = blastSize();
    state.last = size;
    state.best = Math.max(state.best, size);
    state.total += 1;
    if (size >= 12) api.notice(`와, ${fireCells(size)}칸이 한꺼번에 탔어요!`);
  }

  function launch(actor: LabActor, power: number): void {
    if (flights.has(actor)) return;
    resting.delete(actor);
    const w = actor.walker;
    let dx = w.x - blast.x, dz = w.z - blast.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= len; dz /= len; }
    const p = clamp(power, 0.2, 1.4);
    const push = 1.6 + p * 1.8;
    flights.set(actor, { vy: 4.6 + p * 3.8, vx: dx * push, vz: dz * push, spin: (Math.random() < 0.5 ? -1 : 1) * (7 + p * 7), roll: 0, lift: 0, phase: 'air', left: 0 });
    w.path = []; w.goal = null; w.moving = false;
    hops.delete(actor);
    soot.set(actor, 6);
    actor.say(pick(HOT_LINES), 1.6);
    if (actor === api.me) api.setControls(false);
  }

  function land(actor: LabActor): void {
    flights.delete(actor);
    actor.lift = 0; actor.roll = 0;
    if (actor === api.me && !isDown(actor)) api.setControls(true);
  }

  function wanderSpot(): { x: number; z: number } {
    const me = api.me.walker;
    for (let i = 0; i < 12; i++) {
      const spot = api.randomSpot();
      if (Math.hypot(spot.x - me.x, spot.z - me.z) < 6.5) return spot;
    }
    return api.randomSpot();
  }

  function setPals(on: boolean): void {
    state.pals = on;
  }

  // ─── 한 장 ─────────────────────────────────────────────────────────────────────────────

  function stepPals(dt: number): void {
    for (const pal of pals) {
      if (flights.has(pal.actor) || isDown(pal.actor)) continue;
      pal.wander -= dt;
      if (pal.wander <= 0) { pal.wander = 3 + Math.random() * 4; const spot = wanderSpot(); pal.actor.walkTo(spot.x, spot.z); }
      if (!state.pals) continue;
      pal.prank -= dt;
      if (pal.prank <= 0) {
        pal.prank = 5 + Math.random() * 7;
        // 가스가 꽤 모였으면 가끔 라이터를 켠다(연쇄 폭발의 씨앗).
        if (front && gas.total() > 24 && Math.random() < 0.16) lighter(pal.actor);
        else fart(pal.actor);
      }
    }
  }

  function stepLighters(dt: number, now: number): void {
    for (let i = lighters.length - 1; i >= 0; i--) {
      const one = lighters[i];
      one.left -= dt;
      if (one.left <= 0 || flights.has(one.actor)) {
        api.lights.release(one.light);
        lighters.splice(i, 1);
        continue;
      }
      const at = lighterAt(one);
      if (one.light) {
        one.light.position.set(at.x, at.y + 0.1, at.z);
        const flick = api.reduce ? 1 : 0.8 + 0.2 * Math.sin(now * 37 + i) * Math.sin(now * 23);
        one.light.intensity = 1.6 * flick * Math.min(1, one.left * 4);
      }
      if (!front) continue;
      const near = front.densest(at.x, at.z);
      if (near.k >= 0 && near.value >= FIRE_IGNITE && front.ignite(near.k, now)) {
        startBlast(front.centerX(near.k), front.centerZ(near.k));
        blast.cells += 1;
      }
    }
    state.lighter = lighters.some((l) => l.actor === api.me);
  }

  function stepBlast(dt: number, now: number): void {
    const fire = front;
    const fresh = fire ? fire.burn(now) : [];
    blast.cells += fresh.length;
    // 가스 칸이 1/4칸이라 불똥 · 연기는 칸마다 예전(1/2칸)의 1/4 만큼만 — 넓이당 같은 양이다.
    if (fire) for (const k of fresh) {
      const x = fire.centerX(k), z = fire.centerZ(k), fuel = Math.min(1.2, fire.fuel[k]);
      if (Math.random() < 0.15) {
        const a = Math.random() * Math.PI * 2, s = 0.4 + Math.random() * 1.1;
        addBit({ kind: 'spark', x, y: 0.3, z, vx: Math.cos(a) * s, vy: 1.6 + Math.random() * 2.2 * (0.5 + fuel), vz: Math.sin(a) * s, age: 0, life: 0.45 + Math.random() * 0.45, size: 0.1 + Math.random() * 0.07, seed: Math.random() });
      }
      // 불이 다 탄 때쯤 피어오르는 연기(나이를 음수로 두면 그때까지 숨는다).
      if (Math.random() < 0.14) {
        addBit({ kind: 'smoke', x: x + (Math.random() - 0.5) * 0.3, y: 0.7, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.2, vy: 0.35 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.2, age: -fire.burnTime(k) * (0.7 + Math.random() * 0.4), life: 1.8 + Math.random() * 1.4, size: 0.5 + fuel * 0.3, seed: Math.random() });
      }
    }
    if (fresh.length && !api.reduce) api.shake(Math.min(0.3, 0.04 + fresh.length * 0.003), 0.25);
    if (fresh.length) { blast.glow = 1; flash = Math.min(1, flash + fresh.length * 0.01); }

    // 불길 위의 사람은 튀어 오른다(불붙은 지 얼마 안 된 칸만).
    if (fire) for (const actor of api.actors()) {
      if (flights.has(actor) || actor.hidden) continue;
      const k = fire.index(actor.walker.x, actor.walker.z);
      if (k >= 0 && fire.state[k] && now - fire.ignitedAt[k] < 0.3) launch(actor, fire.fuel[k] + Math.min(0.6, blast.cells / 800));
    }

    // 빛: 타는 칸들의 가운데를 따라가는 그림자 빛 하나 + 타는 칸 몇 곳의 작은 불빛.
    const active = fire ? fire.active : [];
    if (fire && active.length) {
      let sx = 0, sz = 0;
      for (const k of active) { sx += fire.centerX(k); sz += fire.centerZ(k); }
      blast.cx = lerp(blast.cx, sx / active.length, 1 - Math.exp(-10 * dt));
      blast.cz = lerp(blast.cz, sz / active.length, 1 - Math.exp(-10 * dt));
    }
    if (blast.on && !active.length) endBlast();
    blast.glow = active.length ? Math.max(blast.glow * 0.98, 0.6) : Math.max(0, blast.glow - dt * 2.2);
    const flick = api.reduce ? 1 : 0.82 + 0.18 * Math.sin(now * 29) * Math.sin(now * 17 + 1.3);
    // 형광등이 켜져 있으면 방이 이미 밝다 — 불빛과 번쩍임을 줄여 화면이 하얗게 날아가지 않게.
    const dim = 1 - 0.65 * Math.min(1, api.world.lightsOn ? api.world.lightLevel : 0);
    if (blastLight) {
      blastLight.position.set(blast.cx, 1.1, blast.cz);
      blastLight.intensity = (5 + Math.min(960, active.length) * 0.011) * blast.glow * flick * dim;
      blastLight.color.setHex(blast.glow > 0.7 ? 0xffa24a : 0xff7a30, LinearSRGBColorSpace);
    }
    glowPick -= dt;
    glowLights.forEach((light, i) => {
      if (!active.length) { light.intensity = Math.max(0, light.intensity - dt * 12); return; }
      if (glowPick <= 0 && fire) {
        const k = active[Math.floor(Math.random() * active.length)];
        light.position.set(fire.centerX(k), 0.7, fire.centerZ(k));
      }
      light.intensity = 2.4 * flick * (0.85 + 0.15 * Math.sin(now * 13 + i * 2)) * dim;
    });
    if (glowPick <= 0) glowPick = 0.09;
    if (!blast.on && blast.glow <= 0) {
      api.lights.release(blastLight); blastLight = null;
      for (const light of glowLights) api.lights.release(light);
      glowLights.length = 0;
    }

    // 화면: 빛 번짐이 잠깐 세지고(번쩍) 천천히 돌아온다. 바탕 값은 공통 빛(형광등 · 시각)이 이 장에 정한 것이다.
    // 화면 전체의 노출은 올리지 않는다 — 올리면 밝은 곳이 모두 하얗게 탄다(한솔 2026-12-19).
    flash = Math.max(0, flash - dt * 1.6);
    const spike = (api.reduce ? Math.min(0.25, blast.glow * 0.25) : blast.glow * 0.4 + flash * 0.35) * dim;
    const baseBloom = api.post.bloom, baseThreshold = api.post.threshold;
    // 밤에는 바탕 번짐이 이미 세다 — 번쩍임을 더해도 1.25 를 넘기지 않는다.
    api.post.bloom = Math.max(baseBloom, Math.min(1.25, baseBloom + spike));
    api.post.threshold = Math.max(0.5, baseThreshold - (api.reduce ? 0 : flash * 0.1));
    api.post.exposure = 1;
  }

  function stepBodies(dt: number): void {
    for (const [actor, fly] of flights) {
      const w = actor.walker;
      if (fly.phase === 'air') {
        fly.lift += fly.vy * dt;
        fly.vy -= GRAVITY * dt;
        fly.roll += fly.spin * dt;
        const nx = w.x + fly.vx * dt, nz = w.z + fly.vz * dt;
        if (api.walkable(nx, w.z)) w.x = nx; else fly.vx *= -0.4;
        if (api.walkable(w.x, nz)) w.z = nz; else fly.vz *= -0.4;
        if (fly.lift <= 0 && fly.vy < 0) {
          // 바닥에 엎어진다: 옆으로 누운 그림(몸 가운데가 바닥에서 반 칸).
          fly.phase = 'down'; fly.left = 1.1;
          fly.roll = Math.sign(fly.spin) * Math.PI / 2;
          fly.lift = -0.25;
          if (!api.reduce && actor === api.me) api.shake(0.12, 0.15);
        }
        actor.lift = Math.max(0, fly.lift);
        actor.roll = fly.roll;
      } else {
        fly.left -= dt;
        actor.roll = fly.roll;
        actor.lift = fly.lift;
        if (fly.left <= 0) land(actor);
      }
    }
    for (const [actor, left] of hops) {
      const next = left - dt;
      if (next <= 0 || flights.has(actor) || isDown(actor)) { hops.delete(actor); if (!flights.has(actor) && !isDown(actor)) actor.lift = 0; continue; }
      hops.set(actor, next);
      actor.lift = officeHopLift(next);
    }
    // 공기 100% 로 쓰러진 사람: 옆으로 누웠다가 2초 뒤 일어난다(사무실의 모습과 같다).
    const t = api.time - downSince;
    for (const actor of resting) {
      if (flights.has(actor)) continue;
      if (t >= DOWN_SECONDS) { actor.lift = 0; actor.roll = 0; continue; }
      const k = api.reduce ? 1 : smooth(t / 0.25) * smooth((DOWN_SECONDS - t) / 0.24);
      actor.lift = -0.25 * k; actor.roll = Math.PI * 0.5 * k;
    }
    if (t >= DOWN_SECONDS && resting.size) resting.clear();
    api.setControls(!flights.has(api.me) && !isDown(api.me));
    // 짙은 가스 속에 서 있으면 가끔 기침한다(사무실과 같은 진하기 · 간격).
    if (gas.live) {
      coughT += dt;
      if (coughT >= 0.7) {
        coughT = 0;
        for (const actor of api.actors()) {
          if (actor.hidden || flights.has(actor) || isDown(actor)) continue;
          if (gas.densityAt(actor.walker.x, actor.walker.z) > OFFICE_COUGH_AT) actor.say('콜록', OFFICE_QUIP_SECONDS);
        }
      }
    }
    // 그을음: 까맣게 탔다가 천천히 돌아온다.
    for (const [actor, left] of soot) {
      const next = left - dt;
      const material = bodyMaterial(actor);
      const k = clamp(next / 1.5, 0, 1);
      if (material) material.color.setRGB(lerp(1, 0.52, k), lerp(1, 0.46, k), lerp(1, 0.42, k), LinearSRGBColorSpace);
      if (next <= 0) soot.delete(actor); else soot.set(actor, next);
    }
  }

  function draw(dt: number, now: number): void {
    const sky = ambience.sky;
    const light = clamp(0.45 + sky.ambient * 1.3, 0.45, 1);
    soft.begin();
    flame.begin();
    // 가스 구름은 사무실의 구름 그림(gasLayer)이 그린다. 여기는 불똥 · 연기 · 불길 · 쓰러진 사람 머리 위의 별.
    // 알갱이(불똥 · 연기).
    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i];
      bit.age += dt;
      if (bit.age >= bit.life) { bits.splice(i, 1); continue; }
      if (bit.age < 0) continue;
      const u = bit.age / bit.life;
      if (bit.kind === 'spark') {
        bit.vy -= 5 * dt;
        bit.x += bit.vx * dt; bit.y = Math.max(0.05, bit.y + bit.vy * dt); bit.z += bit.vz * dt;
        flame.push(bit.x, bit.y, bit.z, bit.size * (1 - u * 0.5), 1, lerp(0.75, 0.35, u), lerp(0.35, 0.08, u), 1 - u, bit.seed);
      } else if (bit.kind === 'smoke') {
        bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.z += bit.vz * dt;
        bit.vx *= 0.99; bit.vz *= 0.99;
        const fade = Math.min(1, u * 5) * (1 - u);
        const grey = lerp(0.2, 0.32, u) * light;
        soft.push(bit.x, bit.y, bit.z, bit.size * (1 + u * 1.4), grey, grey * 0.97, grey * 0.95, 0.55 * fade, bit.seed);
      } else {
        bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.z += bit.vz * dt;
        bit.vx *= 0.9; bit.vz *= 0.9;
        soft.push(bit.x, bit.y, bit.z, bit.size * (1 + u), 0.72 * light, 0.85 * light, 0.3 * light, 0.6 * (1 - u), bit.seed);
      }
    }
    // 타는 칸: 가스 칸(1/4칸)마다 불혀 하나가 아래에서 위로 오르며 사라진다(넓이당 예전의 1/2칸에 셋과 비슷한 수).
    const fire = front;
    if (fire) for (const k of fire.active) {
      const age = now - fire.ignitedAt[k], T = fire.burnTime(k), fuel = Math.min(1.2, fire.fuel[k]);
      const e = age < 0.08 ? 1.25 : Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, age / T))));
      const s = fire.seed[k], x = fire.centerX(k), z = fire.centerZ(k);
      if (age < 0.14 && fire.coarse(k)) flame.push(x + 0.125, 0.55, z + 0.125, 1.0 + fuel * 0.4, 1, 0.5, 0.15, 0.3 * (1 - age / 0.14), s);
      const phase = (now * 2.3 + s) % 1;
      const tongueX = x + (((s * 7.1) % 1) - 0.5) * 0.2;
      const tongueZ = z + (((s * 3.7) % 1) - 0.5) * 0.2;
      const y = 0.12 + phase * (0.55 + fuel * 1.1);
      const size = (0.42 + fuel * 0.4) * (1 - phase * 0.6) * e;
      // 겹치면 밝아지므로 하나하나는 옅게, 초록 · 파랑 성분은 낮게 — 여럿이 겹쳐도 하얗게 타지 않고 가운데는 노랑, 둘레는 주황 ·
      // 빨강으로 남는다(한솔 2026-12-19).
      flame.push(tongueX, y, tongueZ, size, lerp(1, 0.85, phase), lerp(0.56, 0.18, phase), lerp(0.16, 0.03, phase), 0.42 * (1 - phase) * Math.min(1, e), s);
    }
    // 쓰러진 사람 머리 위에 노란 별 셋이 돈다(사무실과 같은 모습).
    const downT = now - downSince;
    if (downT < DOWN_SECONDS) for (const actor of resting) {
      if (flights.has(actor) || actor.hidden) continue;
      const w = actor.walker;
      for (let i = 0; i < 3; i++) {
        const angle = (api.reduce ? 0 : now * 4) + i * 2.094;
        const sx = w.x + Math.cos(angle) * 0.3, sy = 0.95 + Math.sin(angle) * 0.06, sz = w.z + Math.sin(angle) * 0.3;
        flame.push(sx, sy, sz, 0.22, 1, 0.77, 0.28, 1, 0.5);
        flame.push(sx, sy, sz, 0.1, 1, 0.95, 0.65, 1, 0.2);
      }
    }
    // 라이터 불꽃.
    for (const one of lighters) {
      const at = lighterAt(one);
      const wob = api.reduce ? 0 : Math.sin(now * 31) * 0.02;
      flame.push(at.x + wob, at.y, at.z, 0.2, 1, 0.82, 0.42, 0.95, 0.3);
      flame.push(at.x - wob, at.y + 0.09, at.z, 0.14, 1, 0.55, 0.15, 0.8, 0.7);
    }
    soft.end();
    flame.end();
  }

  return {
    id: 'fire',
    enter(next) {
      api = next;
      alive = true;
      ambience = new LabAmbience(api);
      ambience.setHour(20.5);
      // 환기구: 사무실과 같이, 다른 공간(떨어진 테라스)으로 가는 문은 뺀다.
      spaces = officeSpaces(api.grid);
      const doors = new Set(officePortals(api.grid, api.layout.wallItems, spaces).map((way) => way.id));
      ventItems = doors.size ? api.layout.wallItems.filter((item) => !doors.has(item.id)) : api.layout.wallItems;
      makeGas();
      state.vents = gas.vents().length;
      // 내 방구 색: 사무실에서 고른 색(이 PC 의 그림 파일 — 읽기만 한다).
      void loadOfficeArt(window.electronAPI).then((art) => { if (alive && art.library.gas) myColor = art.library.gas; }).catch(() => undefined);
      soft = new FireLayer(9000, 'soft', 2);
      flame = new FireLayer(7000, 'flame', 3);
      api.fx.add(soft.mesh, flame.mesh);
      const me = api.me.walker;
      pals = PAL_NAMES.map((name, i) => {
        const a = (i / PAL_NAMES.length) * Math.PI * 2;
        const actor = api.spawn(name, { x: me.x + Math.cos(a) * 2.2, z: me.z + Math.sin(a) * 1.6 });
        return { actor, wander: 0.5 + i * 0.8, prank: 2.5 + i * 2.2, color: PAL_COLORS[i % PAL_COLORS.length] };
      });
      pals[0]?.actor.say('오늘 점심 콩밥이었어…', 2.4);
      publish();
      api.notice('G 방구 · L 라이터 — 가스가 모인 곳에서 라이터를 켜면 불이 붙어요.');
    },
    update(dt) {
      const now = api.time;
      ambience.update(dt, now);
      // 사무실과 같이: 흐른 시간을 넘기고(계산은 1/30초마다), 걷는 사람들이 지나가며 공기를 휘젓는다.
      gas.reduce = api.reduce;
      gas.tick(dt, api.actors().map((actor) => actor.walker));
      stepPals(dt);
      stepLighters(dt, now);
      stepBlast(dt, now);
      checkGas();
      stepBodies(dt);
      gasLayer.sync(api.reduce);
      syncMask();
      draw(dt, now);
      state.burning = !!front && front.active.length > 0;
      // 타는 동안에는 지금 번진 넓이를 보여 준다(끝나면 endBlast 가 마지막 값으로 정한다).
      if (blast.on) state.last = blastSize();
      clock -= dt;
      if (clock <= 0) {
        clock = 0.15;
        const air = gas.airAt(api.me.walker.x, api.me.walker.z);
        state.air = air.pct;
        state.airName = OFFICE_AIR_NAMES[air.level];
        state.venting = gas.vents().some((vent) => vent.open);
        publish();
      }
    },
    exit() {
      alive = false;
      resting.clear();
      lastFart.clear();
      if (gasLayer) { gasLayer.group.removeFromParent(); gasLayer.dispose(); }
      front = null;
      for (const one of lighters) api.lights.release(one.light);
      lighters.length = 0;
      api.lights.release(blastLight); blastLight = null;
      for (const light of glowLights) api.lights.release(light);
      glowLights.length = 0;
      for (const actor of soot.keys()) bodyMaterial(actor)?.color.setRGB(1, 1, 1, LinearSRGBColorSpace);
      soot.clear();
      for (const actor of flights.keys()) { actor.lift = 0; actor.roll = 0; }
      flights.clear(); hops.clear();
      for (const pal of pals) api.despawn(pal.actor);
      pals = [];
      bits.length = 0;
      soft?.dispose(); flame?.dispose();
      ambience?.dispose();
      api.setControls(true);
    },
    key(code, down, event) {
      if (code !== 'KeyG' && code !== 'KeyL') return false;
      // 누르고 있으면 한 번만(키 반복으로 방구가 쏟아지지 않게).
      if (down && !event.repeat) { if (code === 'KeyG') fart(api.me); else lighter(api.me); }
      return true;
    },
    command(name, value) {
      if (name === 'fart') fart(api.me);
      else if (name === 'lighter') lighter(api.me, typeof value === 'number' && value > 0 ? value : undefined);
      else if (name === 'pals') setPals(!!value);
      else if (name === 'vents') {
        const open = !gas.vents().some((vent) => vent.open);
        setVents(open);
        api.notice(open ? '창문을 모두 열었어요 — 가스가 바깥으로 빠져나가요.' : '창문을 모두 닫았어요.');
      } else if (name === 'clear') { makeGas(); api.notice('가스를 모두 비웠어요(시험용).'); }
      const air = gas.airAt(api.me.walker.x, api.me.walker.z);
      state.air = air.pct; state.airName = OFFICE_AIR_NAMES[air.level];
      state.venting = gas.vents().some((vent) => vent.open);
      publish();
    },
  };
}
