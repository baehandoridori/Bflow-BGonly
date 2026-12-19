/**
 * 종이비행기 — 쪽지나 낙서를 종이에 적어 접고, 테라스에 나가서 하늘로 날린다(날리기는 테라스에서만 — 한솔 2026-12-19). 정한 시각이 되면 비행기가 하늘에서 날아와 테라스(없으면 창가)에
 * 툭 내려앉는다. 가까이 가서 F 를 누르거나 비행기를 누르면 펼쳐 읽는다.
 *
 *  - 편지함은 이 PC 에만 있다(planeStore.ts — 서버에 보내지 않는다). 놀이가 열려 있는 동안 1초마다 도착할 것을 본다.
 *  - 접기: 손 앞의 종이 한 장이 모서리 → 반 → 날개 차례로 진짜 접힌다(planeGeometry.ts). 그림도 같이 접힌다.
 *  - 날기: 곡선을 따라 날며, 방향이 바뀌는 만큼 날개를 기울이고, 가끔 공중제비를 돈다. 머리 위 노을빛이 비행기 그림자를 바닥에 떨군다.
 *  - 시험용 동료(이름 앞에 '시험용')가 가끔 따뜻한 쪽지를 날려 보낸다.
 *  - 실험실 무대에는 테라스 문을 지나는 길이 없어, 테라스가 있으면 판의 단추로 나가고 들어온다.
 */
import { CatmullRomCurve3, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { CanvasTexture, MeshLambertMaterial, PointLight, SpotLight, Texture } from 'three';
import { officeSpaceAt, officeSpaces } from '../../../office/domain/officeSpaces.ts';
import type { OfficeSpaces } from '../../../office/domain/officeSpaces.ts';
import type { LabApi, LabMode, LabPointer } from '../../stage/labTypes.ts';
import { LabAmbience } from '../labAmbience.ts';
import { clamp, damp, lerp } from '../labUtil.ts';
import { PaperPlaneGeometry } from './planeGeometry.ts';
import { PAD_H, PAD_W, paperTexture, sparkleTexture, testDoodle } from './planePaper.ts';
import { loadPlaneLetters, newPlaneId, planeClock, planeTimeToday, savePlaneLetters } from './planeStore.ts';
import type { PlaneLetter } from './planeStore.ts';

export type PlaneDue = 'now' | '1m' | '5m' | 'at';

export interface PlaneThrow { memo: string; to: string; due: PlaneDue; at?: string }

export interface PlaneItem { id: string; from: string; to: string; memo: string; when: string; read: boolean; test: boolean; here: boolean }

export interface PlaneReading { id: string; from: string; to: string; memo: string; doodle: string | null; sent: string; arrived: string; test: boolean }

export interface PlaneHudState {
  pad: HTMLCanvasElement;
  padDirty: boolean;
  busy: boolean;
  pending: number;
  next: string | null;
  arrived: PlaneItem[];
  reading: PlaneReading | null;
  /** 날릴 때마다 하나씩 는다(판이 글 칸을 비운다). */
  sent: number;
  terrace: boolean;
  onTerrace: boolean;
}

/** 비행기 크기(종이 1 × 1.4 → 칸). */
const PLANE_SCALE = 0.6;
const HAND_SCALE = 0.7;
const FOLD_SECONDS = 1.15;
const HOLD_SECONDS = 0.25;
const WINDUP_SECONDS = 0.18;
const THROW_SECONDS = 2.4;
const SETTLE_SECONDS = 0.5;
const READ_REACH = 1.5;
/** 내려앉은 비행기가 한쪽 날개로 살짝 기운 각. */
const REST_ROLL = 0.07;

const TEST_FROM = ['시험용 · 도트 선배', '시험용 · 픽셀 막내', '시험용 · 야근 요정', '시험용 · 커피 머신 옆자리'];
const TEST_MEMO = [
  '오늘 점심 같이 먹어요! 1층 국숫집 어때요?',
  '아까 그린 그림 정말 멋졌어요. 나중에 또 보여 주세요.',
  '퇴근길 조심히 가요. 내일 봐요 ~',
  '책상 위에 귤 하나 두고 갔어요. 비타민 충전!',
  '창밖 노을 봤어요? 지금 진짜 예뻐요.',
  '오늘도 고생 많았어요. 따뜻한 거 하나 마시고 가요.',
];

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);

interface Letterish { letter: PlaneLetter; texture: CanvasTexture; material: MeshLambertMaterial }

interface Landed extends Letterish {
  group: Group;
  mesh: Mesh;
  space: number;
  sparkle: Mesh;
  light: PointLight | null;
  phase: number;
}

interface Flight extends Letterish {
  group: Group;
  mesh: Mesh;
  curve: CatmullRomCurve3;
  duration: number;
  t: number;
  q: Quaternion;
  prev: Vector3;
  bank: number;
  end: Vector3;
  dir: Vector3;
  settle: number;
  trail: number;
}

interface Toss {
  texture: CanvasTexture;
  material: MeshLambertMaterial;
  geometry: PaperPlaneGeometry;
  group: Group;
  mesh: Mesh;
  t: number;
  memo: string;
  to: string;
  due: number | 'now';
  doodle: string | null;
  curve: CatmullRomCurve3 | null;
  fly: number;
  q: Quaternion;
  prev: Vector3;
  bank: number;
  trail: number;
}

interface Particle { mesh: Mesh; material: MeshBasicMaterial; age: number; life: number; vel: Vector3; grow: number; fade: number; size: number }

export function createPlaneMode(): LabMode {
  let api: LabApi;
  let ambience: LabAmbience;
  let spaces: OfficeSpaces;
  let mySpace = 0;
  let letters: PlaneLetter[] = [];
  const landed = new Map<string, Landed>();
  const flights: Flight[] = [];
  let toss: Toss | null = null;
  const particles: Particle[] = [];
  let sun: SpotLight | null = null;
  const sunAt = new Vector3();
  let folded: PaperPlaneGeometry;
  let quad: PlaneGeometry;
  let sparkleMap: Texture;
  let checkClock = 0;
  let flightGap = 0;
  let testClock = 18;
  let pendingOpen: string | null = null;
  let followClock = 0;
  let dirty = true;
  let hudClock = 0;
  let disposed = false;

  const pad = document.createElement('canvas');
  pad.width = PAD_W; pad.height = PAD_H;
  const state: PlaneHudState = {
    pad, padDirty: false, busy: false, pending: 0, next: null, arrived: [], reading: null, sent: 0, terrace: false, onTerrace: false,
  };

  // ─── 편지함 ──────────────────────────────────────────────────────────────────────────────────

  function save() { savePlaneLetters(letters); dirty = true; }

  function spaceOf(x: number, z: number): number { return officeSpaceAt(api.grid, spaces, x, z); }

  function publish() {
    const now = Date.now();
    const waiting = letters.filter((one) => one.arrivedAt === null);
    const next = waiting.reduce<number | null>((min, one) => (min === null || one.dueAt < min ? one.dueAt : min), null);
    state.pending = waiting.length;
    state.next = next === null ? null : planeClock(next, now);
    state.arrived = letters.filter((one) => one.arrivedAt !== null && landed.has(one.id))
      .sort((a, b) => (b.arrivedAt ?? 0) - (a.arrivedAt ?? 0))
      .map((one) => ({
        id: one.id, from: one.from, to: one.to, memo: one.memo, when: planeClock(one.arrivedAt ?? now, now), read: one.readAt !== null, test: one.test,
        here: landed.get(one.id)?.space === mySpace,
      }));
    state.busy = toss !== null;
    state.onTerrace = onTerraceNow();
    api.hud.set({ ...state });
    dirty = false;
  }

  function onTerraceNow(): boolean {
    return state.terrace && api.layout.rooms[roomIndexAt(api.me.walker.x, api.me.walker.z)]?.kind === 'terrace';
  }

  function roomIndexAt(x: number, z: number): number {
    const g = api.grid, cx = Math.floor(x) - g.x0, cz = Math.floor(z) - g.z0;
    if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.d) return -1;
    return g.cells[cz * g.w + cx];
  }

  // ─── 내려앉을 자리 ────────────────────────────────────────────────────────────────────────────

  function taken(): Array<{ x: number; z: number }> {
    return [...[...landed.values()].map((one) => one.letter.spot!), ...flights.map((one) => ({ x: one.end.x, z: one.end.z }))].filter(Boolean);
  }

  /** 지금 화면에서 보이는 곳인지(오른쪽 판 · 아래 줄에 가리지 않는지). 화면을 모르면 보인다고 친다. */
  function inView(x: number, z: number): boolean {
    const at = api.project(x, 0.1, z);
    const stage = document.querySelector('.lab-stage')?.getBoundingClientRect();
    if (!at || !stage || stage.width < 10) return true;
    if (at.sx < 30 || at.sy < 90 || at.sx > stage.width - 30 || at.sy > stage.height - 70) return false;
    const side = document.querySelector('.lab-side')?.getBoundingClientRect();
    if (!side) return true;
    const px = stage.left + at.sx, py = stage.top + at.sy;
    return !(px > side.left - 30 && px < side.right + 10 && py > side.top - 10 && py < side.bottom + 30);
  }

  function pickSpot(): { x: number; z: number } {
    const busy = taken();
    const roomy = (x: number, z: number) => api.walkable(x, z) && busy.every((one) => Math.hypot(one.x - x, one.z - z) > 0.9);
    const terraces = api.layout.rooms.filter((room) => room.kind === 'terrace');
    if (terraces.length) {
      for (let tries = 0; tries < 80; tries++) {
        const room = terraces[Math.floor(Math.random() * terraces.length)];
        const rect = room.rects[Math.floor(Math.random() * room.rects.length)];
        const x = rect.x + 0.5 + Math.floor(Math.random() * rect.w) + (Math.random() - 0.5) * 0.4;
        const z = rect.z + 0.5 + Math.floor(Math.random() * rect.d) + (Math.random() - 0.5) * 0.4;
        if (roomy(x, z)) return { x, z };
      }
    }
    // 테라스가 없으면 창가(창 · 테라스 문) 안쪽. 창 바로 앞 → 같은 벽 쪽 넓게, 화면에 보이는 곳 → 아무 데나 차례로.
    const openings = api.layout.wallItems.filter((item) => item.kind === 'window' || item.kind === 'terrace');
    const nearWindow = (wide: boolean) => {
      const item = openings[Math.floor(Math.random() * openings.length)];
      const along = lerp(item.from, item.to, 0.15 + Math.random() * 0.7) + (wide ? (Math.random() - 0.5) * 9 : 0);
      const deep = 1.1 + Math.random() * (wide ? 2.6 : 1.8);
      const [ix, iz] = item.side === 'N' ? [0, 1] : item.side === 'S' ? [0, -1] : item.side === 'W' ? [1, 0] : [-1, 0];
      return item.side === 'N' || item.side === 'S' ? { x: along, z: item.line + iz * deep } : { x: item.line + ix * deep, z: along };
    };
    if (openings.length) {
      for (const [wide, seen] of [[false, true], [true, true], [false, false], [true, false]] as const) {
        for (let tries = 0; tries < 50; tries++) {
          const at = nearWindow(wide);
          if (roomy(at.x, at.z) && (!seen || inView(at.x, at.z))) return at;
        }
      }
    }
    return api.randomSpot();
  }

  // ─── 물체 ────────────────────────────────────────────────────────────────────────────────────

  function paperMaterial(texture: Texture): MeshLambertMaterial {
    // 흰 종이가 노을빛 · 번짐에 하얗게 날아가지 않게 바탕을 조금 낮춘다.
    const material = api.litMaterial({ map: texture, side: DoubleSide, color: 0xd9d2c2 });
    material.shadowSide = DoubleSide;
    return material;
  }

  function planeMesh(geometry: PaperPlaneGeometry['geometry'], material: MeshLambertMaterial, scale: number): { group: Group; mesh: Mesh } {
    const group = new Group();
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.scale.setScalar(scale);
    group.add(mesh);
    api.fx.add(group);
    return { group, mesh };
  }

  function particle(at: Vector3, color: number, size: number, life: number, vel: Vector3, grow = 0, opacity = 0.85): void {
    if (particles.length > 160) return;
    const material = new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const mesh = new Mesh(quad, material);
    mesh.userData.labSkip = true; mesh.userData.labNoCast = true;
    mesh.castShadow = false;
    mesh.position.copy(at);
    mesh.scale.setScalar(size);
    mesh.frustumCulled = false;
    api.fx.add(mesh);
    particles.push({ mesh, material, age: 0, life, vel, grow, fade: opacity, size });
  }

  function dust(at: Vector3): void {
    const count = api.reduce ? 5 : 11;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 0.5 + Math.random() * 0.5;
      particle(new Vector3(at.x, 0.05, at.z), 0xd9ccb2, 0.07, 0.55 + Math.random() * 0.2, new Vector3(Math.cos(a) * speed, 0.25 + Math.random() * 0.25, Math.sin(a) * speed), 0.16, 0.6);
    }
  }

  /** 비행기 꼬리에 남는 하얀 자국. */
  function trailAt(group: Group, q: Quaternion): void {
    const tail = new Vector3(0, 0.03, -0.32).applyQuaternion(q).add(group.position);
    particle(tail, 0xffffff, api.reduce ? 0.04 : 0.05, 0.6, new Vector3(0, -0.15, 0), -0.02, 0.8);
  }

  // ─── 도착한 비행기 ────────────────────────────────────────────────────────────────────────────

  function rest(letter: PlaneLetter, texture: CanvasTexture, material: MeshLambertMaterial, dir?: Vector3): Landed {
    const spot = letter.spot ?? pickSpot();
    letter.spot = spot;
    const { group, mesh } = planeMesh(folded.geometry, material, PLANE_SCALE);
    const yaw = dir ? Math.atan2(dir.x, dir.z) : hash(letter.id) * Math.PI * 2;
    group.position.set(spot.x, 0.005, spot.z);
    group.quaternion.setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(FORWARD, REST_ROLL));
    const sparkle = new Mesh(quad, new MeshBasicMaterial({ map: sparkleMap, transparent: true, depthWrite: false, alphaTest: 0.05 }));
    sparkle.userData.labSkip = true; sparkle.userData.labNoCast = true;
    sparkle.scale.setScalar(0.2);
    sparkle.frustumCulled = false;
    api.fx.add(sparkle);
    const one: Landed = { letter, texture, material, group, mesh, space: spaceOf(spot.x, spot.z), sparkle, light: null, phase: hash(letter.id) * 6 };
    landed.set(letter.id, one);
    dirty = true;
    return one;
  }

  function removeLanded(id: string): void {
    const one = landed.get(id);
    if (!one) return;
    landed.delete(id);
    api.fx.remove(one.group, one.sparkle);
    if (one.light) api.lights.release(one.light);
    (one.sparkle.material as MeshBasicMaterial).dispose();
    one.material.dispose();
    one.texture.dispose();
  }

  // ─── 날아오기 ────────────────────────────────────────────────────────────────────────────────

  function arrive(letter: PlaneLetter): void {
    const spot = pickSpot();
    letter.spot = spot;
    const texture = paperTexture(letter.memo, letter.doodle);
    const material = paperMaterial(texture);
    const space = spaceOf(spot.x, spot.z);
    // 날아올 방향: 대체로 북쪽 하늘(화면 위)에서 내려온다.
    const heading = (Math.random() - 0.5) * 1.6;
    const dir = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    const side = new Vector3(dir.z, 0, -dir.x);
    if (space !== mySpace) {
      // 지금 보이지 않는 곳(테라스)에 내려앉으면 비행은 건너뛰고 알리기만 한다.
      letter.arrivedAt = Date.now();
      rest(letter, texture, material, dir);
      save();
      api.notice(`${letter.from} 의 종이비행기가 테라스에 내려앉았어요. 테라스로 나가 보세요.`);
      return;
    }
    const end = new Vector3(spot.x, 0.02, spot.z);
    const sway = () => (Math.random() - 0.5) * 3;
    const points = [
      end.clone().addScaledVector(dir, -15).addScaledVector(side, sway()).add(new Vector3(0, 10, 0)),
      end.clone().addScaledVector(dir, -9).addScaledVector(side, sway()).add(new Vector3(0, 6, 0)),
    ];
    if (!api.reduce && Math.random() < 0.45) {
      // 공중제비: 앞으로 가다 위로 크게 돌아 다시 앞으로.
      const m = end.clone().addScaledVector(dir, -5.2).addScaledVector(side, sway() * 0.4).add(new Vector3(0, 3.2, 0));
      points.push(m, m.clone().addScaledVector(dir, 1).add(new Vector3(0, 1.1, 0)), m.clone().add(new Vector3(0, 2.1, 0)),
        m.clone().addScaledVector(dir, -1).add(new Vector3(0, 1.1, 0)), m.clone().addScaledVector(dir, 0.9).add(new Vector3(0, -0.25, 0)));
    } else {
      points.push(end.clone().addScaledVector(dir, -5).addScaledVector(side, sway()).add(new Vector3(0, 3, 0)));
    }
    points.push(end.clone().addScaledVector(dir, -2).addScaledVector(side, (Math.random() - 0.5) * 0.6).add(new Vector3(0, 0.75, 0)), end);
    const curve = new CatmullRomCurve3(points, false, 'centripetal');
    const { group, mesh } = planeMesh(folded.geometry, material, PLANE_SCALE);
    const start = curve.getPointAt(0), tangent = curve.getTangentAt(0);
    group.position.copy(start);
    const q = new Quaternion().setFromUnitVectors(FORWARD, tangent);
    group.quaternion.copy(q);
    flights.push({ letter, texture, material, group, mesh, curve, duration: clamp(curve.getLength() / 4.2, 3.2, 7.5), t: 0, q, prev: tangent.clone(), bank: 0, end, dir, settle: -1, trail: 0 });
    dirty = true;
  }

  /** 곡선을 따라 돌린다: 앞 방향이 바뀐 만큼만 돌려(공중제비에서 자연스럽게 뒤집힌다), 옆으로 꺾이는 만큼 날개를 기울인다. */
  function steer(q: Quaternion, prev: Vector3, tangent: Vector3, bank: number, dt: number, group: Group): number {
    const turn = new Quaternion().setFromUnitVectors(prev, tangent);
    q.premultiply(turn).normalize();
    const yawPrev = Math.atan2(prev.x, prev.z), yawNow = Math.atan2(tangent.x, tangent.z);
    let dYaw = yawNow - yawPrev;
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const flat = Math.hypot(tangent.x, tangent.z);
    const want = flat > 0.3 && dt > 0 ? clamp((-dYaw / dt) * (api.reduce ? 0.12 : 0.3), -0.9, 0.9) : 0;
    const next = damp(bank, want, 6, dt);
    group.quaternion.copy(q).multiply(new Quaternion().setFromAxisAngle(FORWARD, next));
    prev.copy(tangent);
    return next;
  }

  function stepFlights(dt: number): void {
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      if (f.settle < 0) {
        f.t = Math.min(1, f.t + dt / f.duration);
        // 끝으로 갈수록 느려진다(내려앉기 전에 속도를 줄인다).
        const s = 1 - (1 - f.t) ** 1.7;
        f.group.position.copy(f.curve.getPointAt(s));
        f.bank = steer(f.q, f.prev, f.curve.getTangentAt(Math.min(0.999, s)), f.bank, dt, f.group);
        f.trail -= dt;
        if (f.trail <= 0) { f.trail = api.reduce ? 0.09 : 0.045; trailAt(f.group, f.q); }
        if (f.t >= 1) {
          f.settle = 0;
          dust(f.end);
          if (!api.reduce) api.shake(0.035, 0.12);
          const me = api.me.walker;
          if (Math.hypot(me.x - f.end.x, me.z - f.end.z) < 7) api.me.say('툭! 종이비행기다', 1.8);
          api.notice(`툭! ${f.letter.from} 의 종이비행기가 내려앉았어요. 가까이 가서 F 로 펼쳐 보세요.`);
        }
      } else {
        // 툭 — 작게 한 번 튀고 조금 미끄러지며 눕는다.
        f.settle = Math.min(1, f.settle + dt / SETTLE_SECONDS);
        const k = f.settle;
        const bounce = Math.abs(Math.sin(k * Math.PI * 2)) * 0.07 * (1 - k);
        f.group.position.set(f.end.x + f.dir.x * 0.3 * Math.sin(k * Math.PI / 2), 0.005 + bounce, f.end.z + f.dir.z * 0.3 * Math.sin(k * Math.PI / 2));
        const restQ = new Quaternion().setFromAxisAngle(UP, Math.atan2(f.dir.x, f.dir.z)).multiply(new Quaternion().setFromAxisAngle(FORWARD, REST_ROLL));
        f.group.quaternion.slerp(restQ, clamp(dt * 9, 0, 1));
        if (f.settle >= 1) {
          flights.splice(i, 1);
          api.fx.remove(f.group);
          f.letter.spot = { x: f.group.position.x, z: f.group.position.z };
          f.letter.arrivedAt = Date.now();
          rest(f.letter, f.texture, f.material, f.dir);
          save();
        }
      }
    }
  }

  // ─── 접어서 날리기 ────────────────────────────────────────────────────────────────────────────

  function startToss(payload: PlaneThrow): void {
    if (toss) return;
    // 종이비행기는 테라스에서만 날린다(한솔 2026-12-19). 쪽지는 어디서나 쓰고, 날리기만 테라스에 나가서.
    if (!onTerraceNow()) {
      api.notice(state.terrace ? '종이비행기는 테라스에서만 날릴 수 있어요. 테라스로 나가서 날려 보세요.' : '종이비행기는 테라스에서만 날릴 수 있어요. 이 사무실에는 아직 테라스가 없어요.');
      return;
    }
    const memo = (payload.memo ?? '').slice(0, 80).trim();
    if (!memo && !state.padDirty) { api.notice('쪽지에 글을 적거나 낙서를 그려 주세요.'); return; }
    const to = (payload.to ?? '').trim().slice(0, 20) || '아무나';
    let due: number | 'now' = 'now';
    if (payload.due === '1m') due = Date.now() + 60_000;
    else if (payload.due === '5m') due = Date.now() + 300_000;
    else if (payload.due === 'at') {
      const at = planeTimeToday(payload.at ?? '');
      if (at === null) { api.notice('도착 시각을 시:분(예 18:30)으로 골라 주세요.'); return; }
      due = at;
    }
    const doodle = state.padDirty ? pad.toDataURL('image/png') : null;
    const texture = paperTexture(memo, state.padDirty ? pad : null);
    const material = paperMaterial(texture);
    const geometry = new PaperPlaneGeometry(0);
    const { group, mesh } = planeMesh(geometry.geometry, material, HAND_SCALE);
    api.me.face('U');
    toss = { texture, material, geometry, group, mesh, t: 0, memo, to, due, doodle, curve: null, fly: 0, q: new Quaternion(), prev: new Vector3(), bank: 0, trail: 0 };
    placeInHands(toss, 0);
    // 그림판과 글 칸을 비운다.
    const g = pad.getContext('2d');
    g?.clearRect(0, 0, PAD_W, PAD_H);
    state.padDirty = false;
    state.sent += 1;
    dirty = true;
  }

  function placeInHands(t: Toss, pull: number): void {
    const me = api.me.walker;
    // 몸 조금 앞(화면 쪽), 가슴 높이. 코는 북쪽(던질 쪽).
    t.group.position.set(me.x, 1.0 + pull * 0.15, me.z + 0.42 + pull * 0.2);
    t.group.quaternion.setFromAxisAngle(UP, Math.PI).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.12 - pull * 0.35));
  }

  function stepToss(dt: number): void {
    const t = toss;
    if (!t) return;
    if (!t.curve) {
      t.t += dt;
      const fold = clamp(t.t / FOLD_SECONDS, 0, 1);
      t.geometry.setFold(fold);
      const pull = clamp((t.t - FOLD_SECONDS - HOLD_SECONDS) / WINDUP_SECONDS, 0, 1);
      placeInHands(t, pull);
      if (t.t >= FOLD_SECONDS + HOLD_SECONDS + WINDUP_SECONDS) launch(t);
      return;
    }
    t.fly = Math.min(1, t.fly + dt / THROW_SECONDS);
    const s = t.fly ** 1.45;
    t.group.position.copy(t.curve.getPointAt(s));
    t.bank = steer(t.q, t.prev, t.curve.getTangentAt(Math.min(0.999, s)), t.bank, dt, t.group);
    // 접는 동안 크게 보이던 종이를 날아가며 원래 크기로.
    t.mesh.scale.setScalar(lerp(HAND_SCALE, PLANE_SCALE, Math.min(1, t.fly * 4)));
    t.trail -= dt;
    if (t.trail <= 0) { t.trail = api.reduce ? 0.08 : 0.035; trailAt(t.group, t.q); }
    if (t.fly < 0.6) api.focusOn({ x: t.group.position.x, z: t.group.position.z + 1.5 });
    else if (followClock <= 0) { followClock = 1; api.focusOn(null); }
    if (t.fly >= 1) {
      api.fx.remove(t.group);
      t.material.dispose(); t.texture.dispose();
      toss = null;
      api.focusOn(null);
      dirty = true;
    }
  }

  function launch(t: Toss): void {
    const h = t.group.position.clone();
    const r = (Math.random() - 0.5) * 2;
    t.curve = new CatmullRomCurve3([
      h,
      h.clone().add(new Vector3(r * 0.4, 0.8, -1.3)),
      h.clone().add(new Vector3(r * 1.2, 2.7, -3.4)),
      h.clone().add(new Vector3(r * 2.4, 6.2, -7.2)),
      h.clone().add(new Vector3(r * 3.8, 11.5, -12.5)),
    ], false, 'centripetal');
    const tangent = t.curve.getTangentAt(0);
    t.q.setFromUnitVectors(FORWARD, tangent);
    t.prev.copy(tangent);
    t.mesh.geometry = folded.geometry;
    t.geometry.dispose();
    followClock = 0;
    // 손을 떠나는 순간 편지함에 넣는다('지금'은 날아간 뒤 몇 초 만에 어디선가 다시 날아온다).
    const now = Date.now();
    const letter: PlaneLetter = {
      id: newPlaneId(), memo: t.memo, doodle: t.doodle, to: t.to, from: api.me.name || '나',
      sentAt: now, dueAt: t.due === 'now' ? now + 4200 + Math.random() * 3800 : t.due, arrivedAt: null, readAt: null, spot: null, test: false,
    };
    letters.push(letter);
    save();
    api.me.say('슝 ~', 1.2);
    api.notice(t.due === 'now' ? '종이비행기를 날렸어요. 곧 어디선가 날아올 거예요.' : `종이비행기를 날렸어요. ${planeClock(letter.dueAt)} 에 도착해요.`);
  }

  // ─── 읽기 ────────────────────────────────────────────────────────────────────────────────────

  function open(id: string): void {
    const one = landed.get(id);
    if (!one) return;
    const letter = one.letter;
    if (letter.readAt === null) { letter.readAt = Date.now(); save(); }
    state.reading = {
      id, from: letter.from, to: letter.to, memo: letter.memo, doodle: letter.doodle, test: letter.test,
      sent: planeClock(letter.sentAt), arrived: planeClock(letter.arrivedAt ?? Date.now()),
    };
    pendingOpen = null;
    dirty = true;
  }

  function nearestHere(): Landed | null {
    const me = api.me.walker;
    let best: Landed | null = null, bestD = READ_REACH;
    for (const one of landed.values()) {
      if (one.space !== mySpace || !one.letter.spot) continue;
      const d = Math.hypot(one.letter.spot.x - me.x, one.letter.spot.z - me.z);
      if (d < bestD) { best = one; bestD = d; }
    }
    return best;
  }

  function goTo(id: string): void {
    const one = landed.get(id);
    if (!one?.letter.spot) return;
    const spot = one.letter.spot;
    if (one.space !== mySpace) {
      // 테라스(따로 보이는 곳)는 바로 곁으로 옮겨 준다 — 실험실에는 테라스 문을 지나는 길이 없다.
      teleportNear(spot.x, spot.z);
      pendingOpen = id;
      return;
    }
    const me = api.me.walker;
    if (Math.hypot(spot.x - me.x, spot.z - me.z) < READ_REACH) { open(id); return; }
    if (api.me.walkTo(spot.x, spot.z + 0.6) || api.me.walkTo(spot.x, spot.z)) pendingOpen = id;
    else open(id);
  }

  function teleportNear(x: number, z: number): void {
    const walker = api.me.walker;
    for (const [dx, dz] of [[0, 0.9], [0.9, 0], [-0.9, 0], [0, -0.9], [0.9, 0.9], [-0.9, 0.9], [0, 1.6]]) {
      if (api.walkable(x + dx, z + dz)) {
        walker.x = x + dx; walker.z = z + dz; walker.path = []; walker.goal = null; walker.moving = false;
        return;
      }
    }
  }

  function toTerrace(out: boolean): void {
    const walker = api.me.walker;
    if (!out) {
      const spawn = api.layout.spawn;
      walker.x = spawn.x; walker.z = spawn.z; walker.path = []; walker.goal = null; walker.moving = false;
      return;
    }
    const plane = [...landed.values()].find((one) => api.layout.rooms[roomIndexAt(one.letter.spot!.x, one.letter.spot!.z)]?.kind === 'terrace');
    if (plane?.letter.spot) { teleportNear(plane.letter.spot.x, plane.letter.spot.z); return; }
    for (const room of api.layout.rooms) {
      if (room.kind !== 'terrace') continue;
      for (const rect of room.rects) for (let z = rect.z; z < rect.z + rect.d; z++) for (let x = rect.x; x < rect.x + rect.w; x++) {
        if (api.walkable(x + 0.5, z + 0.5)) { walker.x = x + 0.5; walker.z = z + 0.5; walker.path = []; walker.goal = null; walker.moving = false; return; }
      }
    }
  }

  // ─── 시험용 동료 ──────────────────────────────────────────────────────────────────────────────

  function testLetter(): void {
    const pick = Math.floor(Math.random() * 1000);
    const now = Date.now();
    letters.push({
      id: newPlaneId(), memo: TEST_MEMO[pick % TEST_MEMO.length], doodle: Math.random() < 0.7 ? testDoodle(pick) : null,
      to: api.me.name || '나', from: TEST_FROM[pick % TEST_FROM.length], sentAt: now - 30_000 - Math.random() * 600_000, dueAt: now,
      arrivedAt: null, readAt: null, spot: null, test: true,
    });
    save();
  }

  // ─── 장마다 ──────────────────────────────────────────────────────────────────────────────────

  function stepLanded(dt: number): void {
    const camera = api.camera;
    const me = api.me.walker;
    // 가까운 안 읽은 비행기 셋에만 작은 불빛을 단다.
    const glowing = [...landed.values()].filter((one) => one.letter.readAt === null && one.space === mySpace)
      .sort((a, b) => dist2(a, me) - dist2(b, me)).slice(0, 3);
    for (const one of landed.values()) {
      const shown = one.space === mySpace;
      one.group.visible = shown;
      const unread = one.letter.readAt === null;
      one.phase += dt;
      const spot = one.letter.spot!;
      one.sparkle.visible = shown && unread;
      if (one.sparkle.visible) {
        const blink = Math.max(0, Math.sin(one.phase * 2.2)) ** 3;
        one.sparkle.position.set(spot.x + 0.08, 0.32 + Math.sin(one.phase * 1.3) * 0.04, spot.z);
        one.sparkle.quaternion.copy(camera.quaternion);
        one.sparkle.scale.setScalar(0.08 + 0.16 * blink);
        (one.sparkle.material as MeshBasicMaterial).opacity = 0.25 + 0.75 * blink;
      }
      const want = glowing.includes(one);
      if (want && !one.light) one.light = api.lights.point({ color: 0xfff0c8, intensity: 0, distance: 2.4, decay: 1.4 });
      if (!want && one.light) { api.lights.release(one.light); one.light = null; }
      if (one.light) {
        one.light.position.set(spot.x, 0.9, spot.z);
        one.light.intensity = 0.08 + 0.08 * Math.max(0, Math.sin(one.phase * 2.2)) ** 2;
      }
    }
  }

  function dist2(one: Landed, me: { x: number; z: number }): number {
    const s = one.letter.spot!;
    return (s.x - me.x) ** 2 + (s.z - me.z) ** 2;
  }

  function stepParticles(dt: number): void {
    const camera = api.camera;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        particles.splice(i, 1);
        api.fx.remove(p.mesh);
        p.material.dispose();
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-3 * dt));
      p.mesh.scale.setScalar(Math.max(0.01, p.size + p.grow * k));
      p.mesh.quaternion.copy(camera.quaternion);
      p.material.opacity = p.fade * (1 - k);
    }
  }

  function stepSun(dt: number): void {
    if (!sun) return;
    const fly = flights.find((one) => one.settle < 0);
    const target = toss ? toss.group.position : fly ? fly.group.position : null;
    const me = api.me.walker;
    const fx = target ? target.x : me.x, fz = target ? target.z : me.z;
    sunAt.set(damp(sunAt.x, fx, 3, dt), 0, damp(sunAt.z, fz, 3, dt));
    // 서쪽 낮은 해가 위에서 비스듬히 — 지붕 틈으로 드는 노을빛처럼, 하는 일 둘레를 비춘다.
    sun.position.set(sunAt.x - 2.6, 7.5, sunAt.z + 1.4);
    sun.target.position.copy(sunAt);
    // 형광등이 켜져 있으면 끈다 — 불이 켜진 사무실은 어디나 고르게 밝다(내 둘레만 밝아지지 않게).
    const lit = api.world.lightsOn ? Math.min(1, api.world.lightLevel) : 0;
    sun.intensity = Math.PI * 0.2 * (1 - lit);
  }

  return {
    id: 'plane',
    enter(next) {
      api = next;
      spaces = officeSpaces(api.grid);
      mySpace = Math.max(0, spaceOf(api.me.walker.x, api.me.walker.z));
      folded = new PaperPlaneGeometry(1);
      quad = new PlaneGeometry(1, 1);
      sparkleMap = sparkleTexture();
      ambience = new LabAmbience(api);
      ambience.setHour(17.8);
      // 나를 따라다니는 노을빛은 두지 않는다(한솔 2026-12-19 — 내 둘레만 밝아진다).
      sunAt.set(api.me.walker.x, 0, api.me.walker.z);
      state.terrace = api.layout.rooms.some((room) => room.kind === 'terrace');
      letters = loadPlaneLetters();
      // 이미 내려앉아 있던 것은 그 자리에 다시 놓는다. 자리가 막혔으면 새 자리를 고른다.
      for (const letter of letters) {
        if (letter.arrivedAt === null) continue;
        if (letter.spot && !api.walkable(letter.spot.x, letter.spot.z)) letter.spot = null;
        const texture = paperTexture(letter.memo, letter.doodle);
        rest(letter, texture, paperMaterial(texture));
      }
      savePlaneLetters(letters);
      checkClock = 0.5;
      publish();
      const waiting = letters.filter((one) => one.arrivedAt === null && one.dueAt <= Date.now()).length;
      api.notice(waiting ? `없는 동안 종이비행기 ${waiting}개가 오고 있어요. 하늘을 보세요!` : '쪽지를 적고 테라스에 나가서 "접어서 날리기". 내려앉은 비행기는 가까이 가서 F 또는 눌러서 펼쳐요.');
    },
    update(dt) {
      if (disposed) return;
      ambience.update(dt, api.time);
      const s = spaceOf(api.me.walker.x, api.me.walker.z);
      if (s >= 0 && s !== mySpace) { mySpace = s; dirty = true; }
      // 테라스를 드나들면 판의 '날리기' 단추가 바로 바뀌게.
      if (onTerraceNow() !== state.onTerrace) dirty = true;
      checkClock -= dt; flightGap -= dt; followClock -= dt;
      if (checkClock <= 0) {
        checkClock = 1;
        const now = Date.now();
        const flying = new Set(flights.map((one) => one.letter.id));
        const due = letters.filter((one) => one.arrivedAt === null && one.dueAt <= now && !flying.has(one.id)).sort((a, b) => a.dueAt - b.dueAt);
        // 한꺼번에 오면 1.4초씩 사이를 두고 하나씩.
        if (due.length && flightGap <= 0) { flightGap = 1.4; arrive(due[0]); checkClock = 0.2; }
      }
      testClock -= dt;
      if (testClock <= 0) { testClock = 40 + Math.random() * 50; testLetter(); }
      stepToss(dt);
      stepFlights(dt);
      stepLanded(dt);
      stepParticles(dt);
      stepSun(dt);
      if (pendingOpen) {
        const one = landed.get(pendingOpen);
        const me = api.me.walker;
        if (!one?.letter.spot) pendingOpen = null;
        else if (Math.hypot(one.letter.spot.x - me.x, one.letter.spot.z - me.z) < READ_REACH) open(pendingOpen);
        else if (!me.moving && me.path.length === 0 && !me.goal) pendingOpen = null;
      }
      hudClock -= dt;
      if (dirty || hudClock <= 0) { hudClock = 1; publish(); }
    },
    exit() {
      disposed = true;
      for (const id of [...landed.keys()]) removeLanded(id);
      for (const f of flights) { api.fx.remove(f.group); f.material.dispose(); f.texture.dispose(); }
      flights.length = 0;
      if (toss) {
        api.fx.remove(toss.group);
        toss.geometry.dispose(); toss.material.dispose(); toss.texture.dispose();
        toss = null;
      }
      for (const p of particles) { api.fx.remove(p.mesh); p.material.dispose(); }
      particles.length = 0;
      if (sun) api.lights.release(sun);
      sun = null;
      ambience?.dispose();
      folded?.dispose();
      quad?.dispose();
      sparkleMap?.dispose();
      api.focusOn(null);
    },
    key(code, down) {
      if (!down) return false;
      if (code === 'Escape' && state.reading) { state.reading = null; dirty = true; return true; }
      if (code === 'KeyF') {
        if (state.reading) { state.reading = null; dirty = true; return true; }
        const one = nearestHere();
        if (one) { open(one.letter.id); return true; }
        return false;
      }
      return false;
    },
    pointer(kind, pointer: LabPointer, event) {
      if (kind !== 'down' || (event as PointerEvent).button !== 0) return false;
      let best: Landed | null = null, bestD = 30;
      for (const one of landed.values()) {
        if (one.space !== mySpace || !one.letter.spot) continue;
        const at = api.project(one.letter.spot.x, 0.12, one.letter.spot.z);
        if (!at) continue;
        const d = Math.hypot(at.sx - pointer.sx, at.sy - pointer.sy);
        if (d < bestD) { best = one; bestD = d; }
      }
      if (!best) return false;
      const me = api.me.walker, spot = best.letter.spot!;
      if (Math.hypot(spot.x - me.x, spot.z - me.z) < 2.6) open(best.letter.id);
      else goTo(best.letter.id);
      return true;
    },
    command(name, value) {
      if (name === 'pad') { if (!state.padDirty) { state.padDirty = true; dirty = true; } return; }
      if (name === 'pad-clear') { pad.getContext('2d')?.clearRect(0, 0, PAD_W, PAD_H); state.padDirty = false; dirty = true; return; }
      if (name === 'throw') startToss(value as PlaneThrow);
      else if (name === 'open') open(String(value));
      else if (name === 'goto') goTo(String(value));
      else if (name === 'close') state.reading = null;
      else if (name === 'clear') {
        const id = String(value);
        removeLanded(id);
        letters = letters.filter((one) => one.id !== id);
        if (state.reading?.id === id) state.reading = null;
        save();
      } else if (name === 'terrace') toTerrace(!!value);
      else if (name === 'test') testClock = 0;
      dirty = true;
    },
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
