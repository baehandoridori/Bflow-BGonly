/**
 * 창틀, 반투명 젖빛 유리, 블라인드는 원래 사무실이 그린다.
 * 유리 뒤를 가리는 검은 판의 색만 바꾸므로 실내 사람과 그 그림자가 벽 너머에 나타나지 않는다.
 */
import { CanvasTexture, MeshBasicMaterial, NearestFilter } from 'three';
import type { BoxGeometry, DataTexture, Material, Mesh } from 'three';
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import { officeTurnPointBack } from '../domain/officeTurn.ts';
import type { OfficeTurn } from '../domain/officeTurn.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { officePersonTexture } from './officeTexture.ts';

const DOT = OFFICE_TEXEL, H = DOT * OFFICE_WALL_HEIGHT;
type Panel = Mesh<BoxGeometry, MeshBasicMaterial>;
type Ctx = CanvasRenderingContext2D;
/** 유리 너머로 비치는 사람 하나: 줄 위의 자리 · 유리에서 떨어진 거리 · 뜬 높이와, 어느 그림(그 그림의 판)으로. */
type Figure = { at: number; depth: number; lift: number; sprite: DataTexture; version: number; mask: HTMLCanvasElement };
type Row = {
  horizontal: boolean; line: number; left: number; right: number;
  parts: { mesh: Panel; base: MeshBasicMaterial; a: number; b: number; alongX: boolean }[];
  // light · shown: 지금 칠해져 있는 그림이 무엇으로 만들어졌는지. 둘 다 같으면 다시 칠하지 않는다. tick: 마지막으로 칠한 1/20초 칸.
  paint?: { frame: Ctx; room: Ctx; map: CanvasTexture; material: MeshBasicMaterial; light: string; shown: Figure[] | null; tick: number };
};

function sameFigures(a: readonly Figure[] | null, b: readonly Figure[]): boolean {
  return !!a && a.length === b.length && a.every((f, i) => {
    const g = b[i];
    return f.at === g.at && f.depth === g.depth && f.lift === g.lift && f.sprite === g.sprite && f.version === g.version;
  });
}

function surface(w: number, h: number): Ctx {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

// three의 DataTexture는 아래에서 위로 들어 있다.
function silhouette(w: number, h: number, rgba: ArrayLike<number>): HTMLCanvasElement {
  const ctx = surface(w, h);
  ctx.fillStyle = '#191829';
  for (let y = 0; y < h; y++) {
    const at = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) if (rgba[(at + x) * 4 + 3] > 127) ctx.fillRect(x, y, 1, 1);
  }
  return ctx.canvas;
}

/** 한 줄을 통으로 칠한 다음 실제 유리 폭만큼 잘라 쓴다. 문은 별도의 판이므로 원래 문짝이 보인다. */
function prepare(row: Row): NonNullable<Row['paint']> {
  const span = row.right - row.left, width = Math.max(1, Math.round(span * DOT));
  const frame = surface(width, H), room = surface(width, H);
  const map = new CanvasTexture(frame.canvas);
  map.minFilter = map.magFilter = NearestFilter; map.generateMipmaps = false;
  const material = new MeshBasicMaterial({ map });
  for (const { mesh, a, b, alongX } of row.parts) {
    const uv = mesh.geometry.getAttribute('uv'), pos = mesh.geometry.getAttribute('position');
    // 벽은 보이는 방향에 맞춰 다시 만들어진다. 모든 면의 u를 세계의 같은 x 또는 z에 고정한다.
    for (let i = 0; i < pos.count; i++) {
      const local = alongX ? pos.getX(i) : pos.getZ(i);
      const world = (a + b) / 2 + local * Math.sign(b - a);
      uv.setX(i, (world - row.left) / span);
    }
    uv.needsUpdate = true;
  }
  return { frame, room, map, material, light: '', shown: null, tick: -1 };
}

/**
 * 유리 너머의 가구 하나(세계의 좌표 — 사람과 같다): 바닥 네모 · 높이 · 고른 색 · 종류 · 모니터 수.
 * 장면(OfficeScene.setProps)이 가구를 다시 지을 때마다 통째로 넘긴다.
 */
export type OfficeWindowPiece = { x0: number; x1: number; z0: number; z1: number; top: number; color: string; kind: string; screens: number };

/** 윗면이 있는 탁자류의 윗면 높이(가구 템플릿의 top.y 와 같다). 다리와 판으로 그린다. */
const TABLE_TOPS: Readonly<Record<string, number>> = { desk: 0.77, table: 0.42, lowtable: 0.36, bartable: 1.04, patiotable: 0.73, meetingtable: 0.77 };
const SEATS = new Set(['chair', 'stool', 'meetingchair']);

function mixHex(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) || 0;
  const c = (i: number) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0');
  return '#' + c(0) + c(1) + c(2);
}

/**
 * 유리 너머의 실내(v1.170.0 — 예전에는 실제 방과 상관없는 책상 · 모니터 · 화분 무늬가 4칸마다 되풀이됐다).
 * 실제로 놓인 가구가 유리에서 떨어진 만큼 위로 올라가고 옅어지며 비친다(먼 것부터 그려 가까운 것이 앞에 온다).
 * 유리 너머가 실내가 아닌 곳은 어두운 판, 천장등은 세계의 4칸마다(창이 어디 있든 같은 자리) 실내 위에만 켠다.
 */
function drawRoom(ctx: Ctx, row: Row, night: number, dusk: number, pieces: readonly OfficeWindowPiece[], indoor: (x: number, z: number) => boolean): void {
  const w = ctx.canvas.width;
  const box = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  };
  ctx.globalAlpha = 1;
  box(0, 0, w, H, '#7597b0');
  ctx.globalAlpha = dusk * .79; box(0, 0, w, H, '#de987a');
  ctx.globalAlpha = night * .78; box(0, 0, w, H, '#d9a36b');
  ctx.globalAlpha = 1;
  box(0, 0, w, 10, '#232a4940'); box(0, 73, w, 23, '#37345333');
  // 실내는 줄의 어느 쪽인가(줄을 따라 몇 곳에서 양옆을 재 보고, 실내가 더 많은 쪽).
  const inside = (along: number, off: number) => (row.horizontal ? indoor(along, row.line + off) : indoor(row.line + off, along));
  let lean = 0;
  for (let i = 0; i < 9; i++) { const along = row.left + ((row.right - row.left) * (i + 0.5)) / 9; lean += (inside(along, 0.6) ? 1 : 0) - (inside(along, -0.6) ? 1 : 0); }
  const side = lean >= 0 ? 1 : -1;
  for (let px = 0; px < w; px += 8) if (!inside(row.left + (px + 4) / DOT, side * 0.6)) box(px, 0, 8, H, '#191829');
  for (let k = Math.floor((row.left - 4) / 4) * 4; k < row.right + 1; k += 4) {
    if (!inside(k + 1.5, side * 1.2)) continue;
    const x = (k - row.left) * DOT;
    ctx.globalAlpha = .4 + night * .4;
    box(x + 30, 15, 65, 4, '#ffe9c1');
    box(x + 31, 16, 63, 1, '#fffceb');
    for (let i = 1; i < 6; i++) box(x + 30 - i * 4, 19 + (i - 1) * 4, 65 + i * 8, 4, '#ffecc22b');
  }
  // 가구: 유리에서 가까운 4칸 안의 실내 것만.
  const near = (p: OfficeWindowPiece) => (row.horizontal ? (side > 0 ? p.z0 - row.line : row.line - p.z1) : (side > 0 ? p.x0 - row.line : row.line - p.x1));
  const seen = pieces
    .map((p) => ({ p, depth: near(p), a0: ((row.horizontal ? p.x0 : p.z0) - row.left) * DOT, a1: ((row.horizontal ? p.x1 : p.z1) - row.left) * DOT }))
    .filter(({ p, depth, a0, a1 }) => depth > -0.3 && depth < 4.2 && a1 > 0 && a0 < w && inside(row.horizontal ? (p.x0 + p.x1) / 2 : (p.z0 + p.z1) / 2, side * (Math.max(0, depth) + 0.3)))
    .sort((a, b) => b.depth - a.depth);
  const steel = '#35415c';
  for (const { p, depth, a0, a1 } of seen) {
    const d = Math.max(0, depth), unit = DOT * (1 - d * 0.07), floor = H - 2 - d * 9, y = (h: number) => floor - h * unit;
    const ink = mixHex(p.color, steel, Math.min(0.85, 0.45 + d * 0.08)), c = (a0 + a1) / 2, span = a1 - a0;
    ctx.globalAlpha = Math.max(0.25, 0.62 - d * 0.08);
    const table = TABLE_TOPS[p.kind];
    if (table !== undefined) {
      const top = y(table);
      box(a0 + 2, top, span - 4, 4, ink);
      box(a0 + 5, top + 4, 3, floor - top - 4, ink); box(a1 - 8, top + 4, 3, floor - top - 4, ink);
      for (let i = 0; i < p.screens; i++) {
        const sx = a0 + (span * (i + 0.5)) / p.screens, sy = y(table + 0.6);
        box(sx - 15, sy, 30, 18, steel);
        box(sx - 13, sy + 2, 26, 13, night > .4 ? '#c3f2ff' : '#9bc9e6');
        box(sx - 2, sy + 18, 4, top - sy - 18, steel);
      }
    } else if (SEATS.has(p.kind)) {
      const seat = y(0.48);
      box(c - 12, seat, 24, 4, ink);
      box(c - 1, seat + 4, 3, floor - seat - 4, ink);
      if (p.kind !== 'stool') box(c - 10, y(1.05), 20, seat - y(1.05), ink);
    } else if (p.kind === 'plant' || p.kind === 'tree') {
      const pot = y(0.35), leaf = y(Math.max(0.6, p.top - 0.15));
      box(c - 8, pot, 16, floor - pot, '#5e4856');
      for (const [dx, dy] of [[-10, 6], [-3, -1], [2, 5], [-7, 12], [2, 14]]) { box(c + dx, leaf + dy, 9, 7, '#275253'); box(c + dx + 2, leaf + dy - 2, 5, 2, '#275253'); }
    } else if (p.top > 0.08) {
      const top = y(Math.min(p.top, OFFICE_WALL_HEIGHT - 0.2));
      box(a0 + 2, top, span - 4, floor - top, ink);
      box(a0 + 2, top, span - 4, 2, mixHex(ink, '#ffffff', 0.25));
    }
  }
  ctx.globalAlpha = 1;
}

/** 넓은 동작 그림(64×64 — 몸은 가운데 아래)은 몸이 같은 크기 · 같은 발 자리가 되게 가로 두 배, 세로 4/3 배로 놓는다. */
function figure(ctx: Ctx, mask: HTMLCanvasElement, x: number, depth: number, opacity: number, lift = 0) {
  const body = Math.round((2.12 - depth * .15) * DOT), wide = mask.width > mask.height * .8;
  const h = wide ? Math.round(body * 4 / 3) : body, w = Math.round(body * .56) * (wide ? 2 : 1);
  const left = Math.round(x - w / 2), top = Math.round(H - body - 2 - depth * 9 - lift * DOT) - (h - body);
  ctx.globalAlpha = opacity * .19;
  ctx.drawImage(mask, left - 1, top, w + 2, h);
  ctx.globalAlpha = opacity;
  ctx.drawImage(mask, left, top, w, h);
  ctx.globalAlpha = 1;
}

export class OfficeWindowPreview {
  readonly people = new Set<OfficePerson>();
  private readonly rows = new Map<string, Row>();
  private readonly masks = new WeakMap<DataTexture, { version: number; canvas: HTMLCanvasElement }>();
  private readonly frost: { mesh: Mesh<BoxGeometry, Material[]>; base: Material[]; outside: Material[] }[] = [];
  /** 실내의 가구(장면이 가구를 다시 지을 때마다 통째로 바꾼다). 바뀌면 유리 그림을 다시 칠한다. */
  private furniture: readonly OfficeWindowPiece[] = [];
  private furnitureVersion = 0;

  setFurniture(pieces: readonly OfficeWindowPiece[]) {
    this.furniture = pieces;
    this.furnitureVersion += 1;
  }

  // 실외는 이미 한 차례 흐린 실루엣을 그린다. 짙은 젖빛은 이때만 한도를 두고 창틀·블라인드는 그대로 둔다.
  addFrost(mesh: Mesh<BoxGeometry, Material[]>, pane: MeshBasicMaterial, lighter: MeshBasicMaterial) {
    const base = mesh.material;
    this.frost.push({ mesh, base, outside: base.map(face => face === pane ? lighter : face) });
  }

  addPane(mesh: Panel, turn: OfficeTurn, alongX: boolean, from: number, to: number, across: number) {
    const start = officeTurnPointBack(turn, alongX ? from : across, alongX ? across : from);
    const end = officeTurnPointBack(turn, alongX ? to : across, alongX ? across : to);
    const horizontal = start.z === end.z;
    const line = Math.round(horizontal ? start.z : start.x), key = (horizontal ? 'x' : 'z') + line;
    const a = horizontal ? start.x : start.z, b = horizontal ? end.x : end.z;
    const row: Row = this.rows.get(key) ?? { horizontal, line, left: a, right: b, parts: [] };
    row.left = Math.min(row.left, a, b); row.right = Math.max(row.right, a, b);
    row.parts.push({ mesh, base: mesh.material, a, b, alongX });
    this.rows.set(key, row);
  }

  clearPanes() {
    this.frost.length = 0;
    for (const { paint } of this.rows.values()) {
      paint?.map.dispose(); paint?.material.dispose();
    }
    this.rows.clear();
  }

  /**
   * 유리의 그림은 시간이 지나도 그대로다: 빛(밤 · 노을)이나 유리 너머로 비치는 사람이 바뀐 장에만 다시 칠한다(예전에는 늘 1초에 20번 칠했다).
   * 사람이 유리 곁을 걷는 동안에도 예전처럼 1초에 20번(seconds 의 1/20초 칸마다 한 번)까지만 칠하고, 빛이 바뀐 것은 바로 칠한다.
   * 그 간격 때문에 미룬 줄이 있으면 true 를 돌려준다 — 부르는 쪽(무대)이 다음 장을 한 번 더 그려, 사람이 멈춘 뒤에도 마지막 자리를 칠한다.
   */
  draw(enabled: boolean, night: number, dusk: number, seconds: number, indoor: (x: number, z: number) => boolean): boolean {
    let behind = false;
    const outdoor = enabled && typeof document !== 'undefined';
    for (const { mesh, base, outside } of this.frost) mesh.material = outdoor ? outside : base;
    for (const row of this.rows.values()) {
      if (!outdoor) {
        for (const part of row.parts) part.mesh.material = part.base;
        continue;
      }
      const tex = row.paint ??= prepare(row);
      for (const part of row.parts) part.mesh.material = tex.material;
      const light = Math.round(night * 48) + '/' + Math.round(dusk * 48) + '/' + this.furnitureVersion;
      const ctx = tex.frame, w = ctx.canvas.width;
      const shown = this.figures(row, w, indoor);
      if (tex.light === light && sameFigures(tex.shown, shown)) continue;
      const tick = Math.floor(seconds * 20);
      if (tex.light === light && tex.tick === tick) { behind = true; continue; }
      tex.shown = shown; tex.tick = tick;
      if (tex.light !== light) { drawRoom(tex.room, row, night, dusk, this.furniture, indoor); tex.light = light; }
      ctx.drawImage(tex.room.canvas, 0, 0);
      for (const { mask, at, depth, lift } of shown) figure(ctx, mask, at, depth, Math.min(.96, (1.85 - depth) * .9), lift);
      // 1~2픽셀 단위로 끊은 반사. 유리창 자체의 프레임과 블라인드가 맨 앞에 놓인다.
      for (let x = -40; x < w; x += 5 * DOT) for (let y = 0; y < H; y += 2) {
        const a = x + Math.round((H - y) * .42);
        ctx.fillStyle = '#fffcf034'; ctx.fillRect(a, y, 13, 2); ctx.fillRect(a + 20, y, 4, 2);
      }
      tex.map.needsUpdate = true;
    }
    return behind;
  }

  /** 이 줄의 유리 너머로 비치는 사람들: 유리 가까이의 실내에 선 사람만, 그 사람의 지금 그림으로. */
  private figures(row: Row, w: number, indoor: (x: number, z: number) => boolean): Figure[] {
    const out: Figure[] = [];
    for (const person of this.people) {
      const { x, y, z } = person.mesh.position;
      const depth = Math.abs((row.horizontal ? z : x) - row.line);
      const at = ((row.horizontal ? x : z) - row.left) * DOT;
      if (depth >= 1.85 || at < -DOT || at > w + DOT || !indoor(x, z)) continue;
      const sprite = officePersonTexture(person);
      let mask = this.masks.get(sprite);
      if (!mask || mask.version !== sprite.version) {
        const { data, width, height } = sprite.image as { data: Uint8Array; width: number; height: number };
        if (!data) continue;
        mask = { version: sprite.version, canvas: silhouette(width, height, data) };
        this.masks.set(sprite, mask);
      }
      out.push({ at, depth, lift: y, sprite, version: sprite.version, mask: mask.canvas });
    }
    return out;
  }
}
