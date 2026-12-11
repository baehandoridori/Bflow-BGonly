/**
 * 독립 검증용 자(2차 2-1) — '어느 칸 경계가 막혀 있어야 하는가'를 구현(domain/officeGrid.ts)을 거치지 않고 배치 자료에서
 * 따로 셈해 두고, 실제로 지어진 장면의 상자(render/OfficeScene.ts) · 걷기(officeMove.ts · officePath.ts) · 가스(officeGas.ts)가
 * 그 셈과 맞는지 잰다.
 *
 * tests/helpers/officeInvariants.ts(만든 쪽의 검사)와 일부러 다른 길이다: 저쪽은 벽 평면도(officeWalls.ts)를 읽고,
 * 이쪽은 장면에 실제로 선 상자를 읽는다. 평면도와 장면 사이에서 조각이 빠지거나 더해지면 이쪽만 잡는다.
 *
 * 약속(문제가 있으면 글로 돌려준다 — 무작위 테스트가 씨앗과 순서를 붙여 찍는다)
 *  ① 막힌 변에는 바닥에서 올라온 상자가 변을 따라 빈틈없이 서 있다(다 올라온 벽이든, 내려 둔 낮은 턱이든).
 *  ② 같은 방 안의 변과 문 자리에는 상자가 없다(보이는 벽을 뚫고 걷는 일이 없다).
 *  ③ 상자는 벽이 설 변 가까이에만 있고(떠 있지 않다) 서로 겹치지 않는다.
 *  ④ 상자가 선 자리에는 몸이 설 수 없다.
 *  ⑤ 한 방 안에서 벽·빈 땅·문에 닿지 않는 자리는 늘 설 수 있다(보이지 않는 막힘이 없다).
 *  ⑥ 벽으로 갈리지 않은 칸끼리는 길이 있고, 벽으로 갈린 칸끼리는 길이 없다.
 *  ⑦ 꾸미는 동안 내려 둔 방 사이 가로 벽에는 띠가 얹혀 있다(문 자리는 비운다).
 *  ⑧ 가스는 벽으로 갈린 곳으로 넘어가지 않는다.
 */
import { DataTexture } from 'three';
import type { BoxGeometry, Mesh, Object3D, PlaneGeometry } from 'three';
import type { OfficeLayout } from '../../src/shared/officeLayout.ts';
import { OfficeGas, officeFart } from '../../src/features/office/domain/officeGas.ts';
import { OFFICE_BODY_RADIUS, OFFICE_NORTH_PAD, buildOfficeGrid, officeHits } from '../../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid } from '../../src/features/office/domain/officeGrid.ts';
import { findOfficePath } from '../../src/features/office/domain/officePath.ts';
import { OFFICE_CURB_HEIGHT, OfficeScene } from '../../src/features/office/render/OfficeScene.ts';

// (wallSkins: 벽의 재질 — 유리도 난간도 '서 있는 벽'이라, 장면이 그것으로 세운 상자를 아래의 검사가 그대로 본다)
type Rooms = Pick<OfficeLayout, 'rooms' | 'wallItems' | 'wallSkins'>;

// ─── 따로 셈한 칸 지도 ───

export interface SpaceModel {
  x0: number; z0: number; w: number; d: number;
  /** 칸마다 방 번호(겹치면 목록에서 앞선 방). 바닥이 없으면 -1. */
  owner: Int16Array;
  /** 문으로 뚫린 변의 이름표. */
  doors: Set<string>;
}

/** 변의 이름표. 세로 변(vertical)은 x = line 선 위, 칸 (line-1, at) 과 (line, at) 사이. 가로 변은 z = line 선 위, 칸 (at, line-1) 과 (at, line) 사이. */
const edgeName = (vertical: boolean, line: number, at: number) => `${vertical ? 'V' : 'H'}${line}:${at}`;

export function ownerAt(model: SpaceModel, cx: number, cz: number): number {
  const x = cx - model.x0, z = cz - model.z0;
  return x < 0 || z < 0 || x >= model.w || z >= model.d ? -1 : model.owner[z * model.w + x];
}

/** 변의 양쪽 칸의 방 번호(세로 변이면 서·동, 가로 변이면 북·남). */
export function edgeSides(model: SpaceModel, vertical: boolean, line: number, at: number): [number, number] {
  return vertical ? [ownerAt(model, line - 1, at), ownerAt(model, line, at)] : [ownerAt(model, at, line - 1), ownerAt(model, at, line)];
}

export function spaceModel(layout: Rooms): SpaceModel {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const room of layout.rooms) for (const r of room.rects) {
    minX = Math.min(minX, r.x); minZ = Math.min(minZ, r.z); maxX = Math.max(maxX, r.x + r.w); maxZ = Math.max(maxZ, r.z + r.d);
  }
  if (!Number.isFinite(minX)) { minX = 0; minZ = 0; maxX = 1; maxZ = 1; }
  const w = maxX - minX, d = maxZ - minZ, owner = new Int16Array(w * d).fill(-1);
  layout.rooms.forEach((room, index) => {
    for (const r of room.rects) for (let cz = r.z; cz < r.z + r.d; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
      const i = (cz - minZ) * w + (cx - minX);
      if (owner[i] < 0) owner[i] = index;
    }
  });
  const model: SpaceModel = { x0: minX, z0: minZ, w, d, owner, doors: new Set() };
  // 문: 칸에 딱 맞고, 덮은 변이 모두 '같은 두 방' 사이일 때만 뚫는다(한 벽 구간 안).
  for (const item of layout.wallItems) {
    if (item.kind !== 'door') continue;
    const vertical = item.side === 'W' || item.side === 'E', from = Math.round(item.from), to = Math.round(item.to);
    if (Math.abs(item.from - from) > 1e-6 || Math.abs(item.to - to) > 1e-6 || to <= from) continue;
    let pair: [number, number] | null = null, through = true;
    for (let at = from; at < to; at++) {
      const sides = edgeSides(model, vertical, item.line, at);
      if (sides[0] < 0 || sides[1] < 0 || sides[0] === sides[1] || (pair && (pair[0] !== sides[0] || pair[1] !== sides[1]))) through = false;
      pair = sides;
    }
    // 그 구간의 바로 바깥 변이 같은 두 방 사이여도 한 구간이다 — 구간이 끝나는 곳은 문과 상관없다.
    if (through) for (let at = from; at < to; at++) model.doors.add(edgeName(vertical, item.line, at));
  }
  return model;
}

/** none: 양쪽 다 빈 땅. open: 같은 방(벽 없음). door: 다른 방이지만 문. wall: 막힘(벽이 서야 한다). */
export type EdgeState = 'none' | 'open' | 'door' | 'wall';

export function edgeState(model: SpaceModel, vertical: boolean, line: number, at: number): EdgeState {
  const [a, b] = edgeSides(model, vertical, line, at);
  if (a < 0 && b < 0) return 'none';
  if (a === b) return 'open';
  return model.doors.has(edgeName(vertical, line, at)) ? 'door' : 'wall';
}

export interface Edge { vertical: boolean; line: number; at: number; state: EdgeState }

export function modelEdges(model: SpaceModel): Edge[] {
  const edges: Edge[] = [];
  for (let line = model.x0; line <= model.x0 + model.w; line++) for (let at = model.z0; at < model.z0 + model.d; at++) {
    const state = edgeState(model, true, line, at);
    if (state !== 'none') edges.push({ vertical: true, line, at, state });
  }
  for (let line = model.z0; line <= model.z0 + model.d; line++) for (let at = model.x0; at < model.x0 + model.w; at++) {
    const state = edgeState(model, false, line, at);
    if (state !== 'none') edges.push({ vertical: false, line, at, state });
  }
  return edges;
}

/** 벽으로 갈리지 않은 칸들의 묶음(같은 방이거나 문으로 이어짐). 칸마다 묶음 번호(바닥이 아니면 -1)와 묶음 수. */
export function modelComponents(model: SpaceModel): { of: Int32Array; count: number } {
  const of = new Int32Array(model.w * model.d).fill(-1);
  let count = 0;
  const through = (vertical: boolean, line: number, at: number) => { const s = edgeState(model, vertical, line, at); return s === 'open' || s === 'door'; };
  for (let start = 0; start < of.length; start++) {
    if (model.owner[start] < 0 || of[start] >= 0) continue;
    const stack = [start];
    of[start] = count;
    while (stack.length) {
      const i = stack.pop() as number, x = i % model.w, z = (i - x) / model.w, cx = model.x0 + x, cz = model.z0 + z;
      const go = (j: number, ok: boolean) => { if (ok && model.owner[j] >= 0 && of[j] < 0) { of[j] = count; stack.push(j); } };
      if (x > 0) go(i - 1, through(true, cx, cz));
      if (x + 1 < model.w) go(i + 1, through(true, cx + 1, cz));
      if (z > 0) go(i - model.w, through(false, cz, cx));
      if (z + 1 < model.d) go(i + model.w, through(false, cz + 1, cx));
    }
    count += 1;
  }
  return { of, count };
}

/** 몸(반지름 r 의 네모)이 걸친 칸이 모두 바닥이고, 걸친 칸 사이에 벽이 없는지 — 따로 셈한 지도로 본다. */
export function bodyClear(model: SpaceModel, x: number, z: number, r = OFFICE_BODY_RADIUS - 1e-6): boolean {
  const cx0 = Math.floor(x - r), cx1 = Math.floor(x + r), cz0 = Math.floor(z - r), cz1 = Math.floor(z + r);
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) if (ownerAt(model, cx, cz) < 0) return false;
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0 + 1; cx <= cx1; cx++) if (edgeState(model, true, cx, cz) === 'wall') return false;
  for (let cz = cz0 + 1; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) if (edgeState(model, false, cz, cx) === 'wall') return false;
  return true;
}

/** 몸과 그 북쪽 여유까지가 한 방의 바닥 안에만 있는지(벽·빈 땅·문 어느 것에도 닿지 않는다). 그렇다면 늘 설 수 있어야 한다. */
export function roomyAt(model: SpaceModel, x: number, z: number): boolean {
  const r = OFFICE_BODY_RADIUS + 1e-6, room = ownerAt(model, Math.floor(x), Math.floor(z));
  if (room < 0) return false;
  for (let cz = Math.floor(z - r - OFFICE_NORTH_PAD); cz <= Math.floor(z + r); cz++) for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
    if (ownerAt(model, cx, cz) !== room) return false;
  }
  return true;
}

// ─── 장면에 실제로 선 것 ───

export interface WallBox { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }
export interface FlatRect { x0: number; x1: number; z0: number; z1: number }
export interface SceneWalls {
  /** 지금 보이는, 바닥에서 올라온 상자(낮은 턱 높이 이상). */
  boxes: WallBox[];
  /** 지금 보이는, 낮은 턱 위의 띠. */
  caps: FlatRect[];
}

/** 벽이 '보인다'고 칠 가장 낮은 높이: 낮은 턱보다 조금 아래. */
const SEEN_FROM = OFFICE_CURB_HEIGHT - 0.06;

export function createProbeScene(): OfficeScene {
  return new OfficeScene(() => new DataTexture(new Uint8Array(4), 1, 1));
}

/** 장면의 방 묶음에서 지금 보이는 벽 상자와 띠를 읽는다(보드 틀·창문 띠·바닥 받침처럼 바닥에서 올라오지 않은 것은 뺀다). */
export function sceneWalls(scene: OfficeScene): SceneWalls {
  const boxes: WallBox[] = [], caps: FlatRect[] = [];
  // 한 상자를 두 번 건 것(뒤가 그대로 보이지 않는 유리 벽: 틀과 유리 면을 따로 그린다 — 그리는 면이 겹치지 않는다)은 상자 하나로 센다.
  const hung = new Set<string>();
  const visit = (node: Object3D, scaleY: number): void => {
    if (!node.visible) return;
    const mesh = node as Mesh;
    if (mesh.isMesh) {
      const p = mesh.position;
      if (mesh.geometry.type === 'BoxGeometry') {
        const { width, height, depth } = (mesh.geometry as BoxGeometry).parameters;
        const y0 = (p.y - height / 2) * scaleY, y1 = (p.y + height / 2) * scaleY;
        const key = `${mesh.geometry.uuid}|${mesh.parent?.uuid}|${p.x}|${p.y}|${p.z}`, twice = hung.has(key);
        hung.add(key);
        if (!twice && y0 <= 0.01 && y1 >= SEEN_FROM) boxes.push({ x0: p.x - width / 2, x1: p.x + width / 2, z0: p.z - depth / 2, z1: p.z + depth / 2, y0, y1 });
      } else if (mesh.geometry.type === 'PlaneGeometry' && Math.abs(mesh.rotation.x + Math.PI / 2) < 1e-6 && Math.abs(p.y - (OFFICE_CURB_HEIGHT + 0.006)) < 1e-6) {
        const { width, height } = (mesh.geometry as PlaneGeometry).parameters;
        caps.push({ x0: p.x - width / 2, x1: p.x + width / 2, z0: p.z - height / 2, z1: p.z + height / 2 });
      }
    }
    for (const child of node.children) visit(child, scaleY * node.scale.y);
  };
  // world 의 첫 묶음이 방(바닥·벽·벽에 붙인 것)이다. 가구·사람·표시 네모는 다른 묶음에 있다.
  visit(scene.world.children[0], 1);
  return { boxes, caps };
}

const FAR = { x: 1e6, z: 1e6 };

/** 평소(벽이 다 서 있음)와 꾸미는 중(방 사이 가로 벽을 내려 둠)의 벽 상자를 차례로 읽는다. */
export function sceneWallStates(layout: Rooms, scene: OfficeScene = createProbeScene()): { grid: OfficeGrid; normal: SceneWalls; deco: SceneWalls } {
  const grid = buildOfficeGrid(layout);
  scene.setRoom(grid, layout);
  scene.setWallsAllDown(false);
  scene.stepWalls(FAR, 1, true);
  const normal = sceneWalls(scene);
  scene.setWallsAllDown(true);
  scene.stepWalls(FAR, 1, true);
  const deco = sceneWalls(scene);
  scene.setWallsAllDown(false);
  scene.stepWalls(FAR, 1, true);
  return { grid, normal, deco };
}

const inBox = (box: FlatRect, x: number, z: number) => x > box.x0 + 1e-7 && x < box.x1 - 1e-7 && z > box.z0 + 1e-7 && z < box.z1 - 1e-7;

/** 변 위의 한 점(변을 따라 t, 변에서 across 만큼 비켜난 자리). */
function edgePoint(edge: Edge, t: number, across: number): { x: number; z: number } {
  return edge.vertical ? { x: edge.line + across, z: edge.at + t } : { x: edge.at + t, z: edge.line + across };
}

const showEdge = (edge: Edge, model: SpaceModel) => {
  const [a, b] = edgeSides(model, edge.vertical, edge.line, edge.at);
  return `${edge.vertical ? `x=${edge.line}, z=${edge.at}~${edge.at + 1}` : `z=${edge.line}, x=${edge.at}~${edge.at + 1}`} (방 ${a} | 방 ${b})`;
};

/**
 * 변 하나(길이 1)를 따라, 변에서 across 만큼 비켜난 줄이 상자·띠들로 빈틈없이 덮였는지. 덮였으면 -1, 아니면 처음 비는 자리(0~1).
 * 점을 찍지 않고 구간을 이어 붙여 본다 — 맞닿은 두 조각의 이음매는 빈틈이 아니고, 아무리 가는 틈도 놓치지 않는다.
 */
function firstGap(rects: readonly FlatRect[], edge: Edge, across: number): number {
  const c = edge.line + across, spans: Array<[number, number]> = [];
  for (const rect of rects) {
    if (edge.vertical ? rect.x0 < c - 1e-7 && rect.x1 > c + 1e-7 : rect.z0 < c - 1e-7 && rect.z1 > c + 1e-7) spans.push(edge.vertical ? [rect.z0, rect.z1] : [rect.x0, rect.x1]);
  }
  spans.sort((p, q) => p[0] - q[0]);
  let cursor = edge.at;
  for (const [from, to] of spans) {
    if (from > cursor + 1e-6) break;
    cursor = Math.max(cursor, to);
    if (cursor >= edge.at + 1 - 1e-6) return -1;
  }
  return cursor >= edge.at + 1 - 1e-6 ? -1 : cursor - edge.at;
}

/**
 * 문이 뚫은 자리(벽 두께만큼의 판). 막힌 변의 끝이 문이 난 벽과 만나면, 그 끝의 반 두께는 벽 대신 이 판이 차지한다 —
 * 벽은 문설주에서 끝나는 것이 맞으므로 빈틈으로 치지 않는다(몸이 그 틈으로 못 지나가는지는 ⑤가 따로 잰다).
 */
function doorSlabs(edges: readonly Edge[]): FlatRect[] {
  return edges.filter((edge) => edge.state === 'door').map((edge) => (edge.vertical
    ? { x0: edge.line - 0.15, x1: edge.line + 0.15, z0: edge.at, z1: edge.at + 1 }
    : { x0: edge.at, x1: edge.at + 1, z0: edge.line - 0.15, z1: edge.line + 0.15 }));
}

/** 몸의 가운데가 지나갈 수 있는 구간(변의 가운데 쪽). */
const CORRIDOR: readonly number[] = [0.28, 0.4, 0.5, 0.6, 0.72];
/** 변에서 이만큼 비켜난 자리에서 잰다(벽 띠의 안쪽). */
const OFF = 0.07;

/**
 * ① ② ③ — 보이는 상자와 따로 셈한 지도를 견준다. label 은 어느 모습인지(평소 · 꾸미는 중).
 * 다 올라온 벽이든 낮은 턱이든 '바닥에서 올라온 상자'면 보이는 벽으로 친다.
 */
export function probeWallBoxes(model: SpaceModel, walls: SceneWalls, label: string): string[] {
  const problems: string[] = [], edges = modelEdges(model), boxes = walls.boxes;
  const covered = (x: number, z: number) => boxes.some((box) => inBox(box, x, z));
  const cover = [...boxes, ...doorSlabs(edges)];
  for (const edge of edges) {
    const [a, b] = edgeSides(model, edge.vertical, edge.line, edge.at);
    if (edge.state === 'wall') {
      // 방 사이 벽은 선 위에(양쪽으로 걸쳐), 바깥벽은 빈 땅 쪽에 선다.
      const sides = a >= 0 && b >= 0 ? [-OFF, OFF] : a < 0 ? [-OFF] : [OFF];
      for (const across of sides) {
        const gap = firstGap(cover, edge, across);
        if (gap >= 0) { problems.push(`[${label}] 막힌 변에 벽이 안 보인다: ${showEdge(edge, model)} 의 ${gap.toFixed(3)} 자리부터(${across < 0 ? '앞' : '뒤'}쪽 ${OFF})`); break; }
      }
    } else {
      // 같은 방 안의 변과 문 자리: 몸이 지나가는 가운데 구간에 상자가 있으면 안 된다.
      for (const t of CORRIDOR) for (const across of [-OFF, OFF]) {
        const p = edgePoint(edge, t, across);
        if (covered(p.x, p.z)) { problems.push(`[${label}] 지나갈 수 있는 변에 벽이 서 있다(${edge.state}): ${showEdge(edge, model)} 의 ${t.toFixed(2)} 자리`); break; }
      }
    }
  }
  // 떠 있는 상자: 상자의 가운데 줄 어디든, 0.31칸 안에 벽이 설 변(막힌 변 또는 문)이 있어야 한다.
  const near = (x: number, z: number): boolean => {
    const reach = 0.31;
    for (let line = Math.floor(x - reach); line <= Math.ceil(x + reach); line++) {
      if (Math.abs(x - line) > reach) continue;
      for (let at = Math.floor(z - reach); at <= Math.floor(z + reach); at++) {
        const state = edgeState(model, true, line, at);
        if ((state === 'wall' || state === 'door') && z >= at - reach && z <= at + 1 + reach) return true;
      }
    }
    for (let line = Math.floor(z - reach); line <= Math.ceil(z + reach); line++) {
      if (Math.abs(z - line) > reach) continue;
      for (let at = Math.floor(x - reach); at <= Math.floor(x + reach); at++) {
        const state = edgeState(model, false, line, at);
        if ((state === 'wall' || state === 'door') && x >= at - reach && x <= at + 1 + reach) return true;
      }
    }
    return false;
  };
  for (const box of boxes) {
    const alongX = box.x1 - box.x0 >= box.z1 - box.z0, length = alongX ? box.x1 - box.x0 : box.z1 - box.z0, steps = Math.max(1, Math.ceil(length / 0.2));
    for (let i = 0; i <= steps; i++) {
      const s = 0.02 + (length - 0.04) * (i / steps);
      const x = alongX ? box.x0 + s : (box.x0 + box.x1) / 2, z = alongX ? (box.z0 + box.z1) / 2 : box.z0 + s;
      if (!near(x, z)) { problems.push(`[${label}] 벽이 설 변이 없는 곳에 상자가 떠 있다: (${x.toFixed(2)}, ${z.toFixed(2)})`); break; }
    }
  }
  // 겹친 상자: 부피가 겹치면 겹친 면이 깜빡인다. 문틀(벽보다 0.06 도드라진 상자)끼리는 한 색이라 빼고,
  // 문틀의 도드라진 턱(한쪽 0.03)이 옆 벽에 묻히는 것은 그렇게 만든 것이라 뺀다(면이 겹치지 않는다).
  const framed = (box: WallBox) => { const thin = Math.min(box.x1 - box.x0, box.z1 - box.z0); return Math.abs(thin - 0.36) < 1e-6 || Math.abs(thin - 0.08) < 1e-6; };
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const p = boxes[i], q = boxes[j];
    const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), oz = Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0), oy = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
    const lip = (framed(p) || framed(q)) && Math.min(ox, oz) <= 0.03 + 1e-6;
    if (ox > 1e-6 && oz > 1e-6 && oy > 1e-6 && !(framed(p) && framed(q)) && !lip) {
      problems.push(`[${label}] 벽 상자 둘이 겹친다: x ${Math.max(p.x0, q.x0).toFixed(2)}~${Math.min(p.x1, q.x1).toFixed(2)}, z ${Math.max(p.z0, q.z0).toFixed(2)}~${Math.min(p.z1, q.z1).toFixed(2)}`);
    }
  }
  return problems;
}

/** ④ — 상자가 선 자리에 몸의 가운데를 둘 수 없다(가구 없는 칸 지도로 잰다). */
export function probeBoxesBlock(grid: OfficeGrid, walls: SceneWalls, label: string): string[] {
  const problems: string[] = [];
  for (const box of walls.boxes) {
    const nx = Math.max(1, Math.ceil((box.x1 - box.x0) / 0.11)), nz = Math.max(1, Math.ceil((box.z1 - box.z0) / 0.11));
    search: for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = box.x0 + 0.005 + (box.x1 - box.x0 - 0.01) * (i / nx), z = box.z0 + 0.005 + (box.z1 - box.z0 - 0.01) * (j / nz);
      if (!officeHits(grid, x, z)) { problems.push(`[${label}] 보이는 벽 속에 설 수 있다: (${x.toFixed(3)}, ${z.toFixed(3)})`); break search; }
    }
  }
  return problems;
}

/** ⑦ — 꾸미는 동안: 방과 방 사이의 가로로 막힌 변마다 띠가 얹혀 있고, 문 자리와 같은 방 안에는 띠가 없다. */
export function probeDividerCaps(model: SpaceModel, deco: SceneWalls): string[] {
  const problems: string[] = [];
  const capped = (x: number, z: number) => deco.caps.some((cap) => inBox(cap, x, z));
  const edges = modelEdges(model);
  const standing = [...deco.boxes.filter((box) => box.y1 > OFFICE_CURB_HEIGHT + 0.5), ...doorSlabs(edges)];
  for (const edge of edges) {
    if (edge.vertical) continue;
    const [a, b] = edgeSides(model, false, edge.line, edge.at);
    if (edge.state === 'wall' && a >= 0 && b >= 0) {
      // 세로 벽과 만나는 끝은 띠 대신 다 올라온 벽(세로 벽은 내려가지 않는다)이 덮는다.
      for (const across of [-OFF, OFF]) {
        const gap = firstGap([...deco.caps, ...standing], edge, across);
        if (gap >= 0) { problems.push(`[꾸미는 중] 내려 둔 벽에 띠가 없다: ${showEdge(edge, model)} 의 ${gap.toFixed(3)} 자리부터`); break; }
      }
    } else if (edge.state === 'open' || edge.state === 'door') {
      for (const t of CORRIDOR) if (capped(edge.at + t, edge.line)) { problems.push(`[꾸미는 중] 지나갈 수 있는 변에 띠가 있다(${edge.state}): ${showEdge(edge, model)}`); break; }
    }
  }
  return problems;
}

/** ⑤ — 한 방의 바닥 안에만 있는 자리는 늘 설 수 있다(가구 없는 칸 지도). points 는 잴 자리들. */
export function probeNoInvisibleBlock(model: SpaceModel, grid: OfficeGrid, points: ReadonlyArray<{ x: number; z: number }>): string[] {
  const problems: string[] = [];
  for (const p of points) {
    const hit = officeHits(grid, p.x, p.z);
    if (roomyAt(model, p.x, p.z) && hit) problems.push(`한 방 안인데 설 수 없다(보이지 않는 막힘): (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`);
    if (!hit && !bodyClear(model, p.x, p.z)) problems.push(`설 수 있다는데 몸이 벽이나 빈 땅에 걸친다: (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`);
    if (problems.length > 4) break;
  }
  return problems;
}

/** 방 안의 모든 변 가운데·칸 가운데·꼭짓점(네 칸이 한 방일 때)과 무작위 자리. */
export function probePoints(model: SpaceModel, random: () => number, extra = 200): Array<{ x: number; z: number }> {
  const points: Array<{ x: number; z: number }> = [];
  for (let cz = model.z0; cz < model.z0 + model.d; cz++) for (let cx = model.x0; cx < model.x0 + model.w; cx++) {
    if (ownerAt(model, cx, cz) < 0) continue;
    points.push({ x: cx + 0.5, z: cz + 0.5 }, { x: cx + 1, z: cz + 0.5 }, { x: cx + 0.5, z: cz + 1 }, { x: cx + 1, z: cz + 1 });
  }
  for (let i = 0; i < extra; i++) points.push({ x: model.x0 - 0.5 + random() * (model.w + 1), z: model.z0 - 0.5 + random() * (model.d + 1) });
  return points;
}

/**
 * ⑥ — 벽으로 갈리지 않은 칸끼리는 길이 있고, 갈린 칸끼리는 길이 없다(가구 없는 칸 지도).
 * 칸이 많으면 묶음의 첫 칸에서 무작위로 고른 칸들까지만 잰다. 갈린 쪽은 벽 하나를 사이에 둔 두 칸(가장 새기 쉬운 자리)을 묶음 짝마다 한 번씩.
 */
export function probePaths(model: SpaceModel, grid: OfficeGrid, random: () => number, limit = 160): string[] {
  const problems: string[] = [], { of, count } = modelComponents(model);
  const first: number[] = new Array(count).fill(-1), floor: number[] = [];
  for (let i = 0; i < of.length; i++) if (of[i] >= 0) { floor.push(i); if (first[of[i]] < 0) first[of[i]] = i; }
  const cell = (i: number) => { const x = i % model.w; return { cx: model.x0 + x, cz: model.z0 + (i - x) / model.w }; };
  const targets = floor.length <= limit ? floor : Array.from({ length: limit }, () => floor[Math.floor(random() * floor.length)]);
  for (const i of targets) {
    if (i === first[of[i]]) continue;
    const from = cell(first[of[i]]), to = cell(i);
    if (!findOfficePath(grid, from.cx + 0.5, from.cz + 0.5, to.cx, to.cz)) {
      problems.push(`벽이 없는데 길이 없다: 칸 (${from.cx}, ${from.cz}) → (${to.cx}, ${to.cz})`);
      if (problems.length > 4) return problems;
    }
  }
  const seen = new Set<string>();
  for (const edge of modelEdges(model)) {
    if (edge.state !== 'wall') continue;
    const a = edge.vertical ? { cx: edge.line - 1, cz: edge.at } : { cx: edge.at, cz: edge.line - 1 }, b = edge.vertical ? { cx: edge.line, cz: edge.at } : { cx: edge.at, cz: edge.line };
    if (ownerAt(model, a.cx, a.cz) < 0 || ownerAt(model, b.cx, b.cz) < 0) continue;
    const ca = of[(a.cz - model.z0) * model.w + (a.cx - model.x0)], cb = of[(b.cz - model.z0) * model.w + (b.cx - model.x0)];
    // 벽 건너편이 돌아서 이어진 같은 묶음이면(방 안에 낸 칸막이 같은 모양) 길이 있는 것이 맞다.
    if (ca === cb || seen.has(`${ca}:${cb}`)) continue;
    seen.add(`${ca}:${cb}`);
    if (findOfficePath(grid, a.cx + 0.5, a.cz + 0.5, b.cx, b.cz) || findOfficePath(grid, b.cx + 0.5, b.cz + 0.5, a.cx, a.cz)) {
      problems.push(`벽으로 갈린 칸 사이에 길이 있다: 칸 (${a.cx}, ${a.cz}) ↔ (${b.cx}, ${b.cz})`);
    }
  }
  return problems;
}

/**
 * ⑧ — 한 묶음의, 벽에 붙은 칸에서 벽 쪽으로 가스를 뿜어 seconds 초 흘린 뒤: 다른 묶음에는 가스가 없고 공기도 맑다.
 * 어느 묶음에서 뿜을지는 pick(0~1) 으로 고른다.
 */
export function probeGas(model: SpaceModel, layout: Rooms, pick: number, seconds = 6): string[] {
  const { of, count } = modelComponents(model);
  if (count < 2) return [];
  const grid = buildOfficeGrid(layout), gas = new OfficeGas(grid, layout.wallItems);
  const source = Math.min(count - 1, Math.floor(pick * count));
  // 벽을 사이에 두고 다른 묶음과 맞닿은 칸을 먼저 찾는다(가장 새기 쉬운 자리). 없으면 그 묶음의 아무 칸.
  let spot: { x: number; z: number; dir: 'U' | 'D' | 'L' | 'R' } | null = null;
  for (let i = 0; i < of.length && !spot; i++) {
    if (of[i] !== source) continue;
    const x = i % model.w, cx = model.x0 + x, cz = model.z0 + (i - x) / model.w;
    // dir 은 보는 쪽이고 가스는 등 뒤로 나간다 — 벽을 등지게 세운다.
    if (ownerAt(model, cx + 1, cz) >= 0 && edgeState(model, true, cx + 1, cz) === 'wall') spot = { x: cx + 0.8, z: cz + 0.5, dir: 'L' };
    else if (ownerAt(model, cx - 1, cz) >= 0 && edgeState(model, true, cx, cz) === 'wall') spot = { x: cx + 0.2, z: cz + 0.5, dir: 'R' };
    else if (ownerAt(model, cx, cz + 1) >= 0 && edgeState(model, false, cz + 1, cx) === 'wall') spot = { x: cx + 0.5, z: cz + 0.8, dir: 'U' };
    else if (ownerAt(model, cx, cz - 1) >= 0 && edgeState(model, false, cz, cx) === 'wall') spot = { x: cx + 0.5, z: cz + 0.2, dir: 'D' };
  }
  if (!spot) {
    const i = of.indexOf(source), x = i % model.w;
    spot = { x: model.x0 + x + 0.5, z: model.z0 + (i - x) / model.w + 0.5, dir: 'D' };
  }
  const problems: string[] = [];
  for (let n = 0; n < 3; n++) if (!gas.fart(officeFart(spot, '#b5d568', 24))) problems.push(`바닥인데 방구를 받지 않는다: (${spot.x}, ${spot.z})`);
  for (let t = 0; t < seconds; t += 1 / 30) gas.tick(1 / 30);
  let inside = 0;
  for (let i = 0; i < of.length; i++) {
    if (of[i] < 0) continue;
    const x = i % model.w, cx = model.x0 + x, cz = model.z0 + (i - x) / model.w;
    let density = 0;
    for (const dx of [0.125, 0.375, 0.625, 0.875]) for (const dz of [0.125, 0.375, 0.625, 0.875]) density = Math.max(density, gas.densityAt(cx + dx, cz + dz));
    if (of[i] === source) { inside += density; continue; }
    if (density > 0 || gas.airAt(cx + 0.5, cz + 0.5).air > 0) {
      problems.push(`가스가 벽을 넘었다: (${spot.x}, ${spot.z}) 에서 뿜었는데 칸 (${cx}, ${cz}) 에 가스 ${density} · 공기 ${gas.airAt(cx + 0.5, cz + 0.5).air}`);
      if (problems.length > 3) break;
    }
  }
  // 테라스(바깥)에서 뿜은 것은 몇 초면 다 흩어진다 — 남아 있지 않은 것이 맞다(3차 3-2).
  if (!(inside > 0) && !(gas.airAt(spot.x, spot.z).air > 0) && !gas.airAt(spot.x, spot.z).outdoor) problems.push(`뿜은 묶음에 가스가 남아 있지 않다: (${spot.x}, ${spot.z})`);
  return problems;
}

/** 한 배치를 통째로 잰다(①~⑧). heavy 를 끄면 장면을 짓는 것과 가스는 건너뛴다. */
export function probeOffice(layout: Rooms, random: () => number, options: { scene?: OfficeScene; heavy?: boolean } = {}): string[] {
  const model = spaceModel(layout), problems: string[] = [];
  const bare = buildOfficeGrid(layout);
  problems.push(...probeNoInvisibleBlock(model, bare, probePoints(model, random)));
  problems.push(...probePaths(model, bare, random));
  if (options.heavy !== false) {
    const { grid, normal, deco } = sceneWallStates(layout, options.scene);
    problems.push(...probeWallBoxes(model, normal, '평소'), ...probeWallBoxes(model, deco, '꾸미는 중'));
    problems.push(...probeBoxesBlock(grid, normal, '평소'), ...probeBoxesBlock(grid, deco, '꾸미는 중'));
    problems.push(...probeDividerCaps(model, deco));
    problems.push(...probeGas(model, layout, random()));
  }
  return problems;
}
