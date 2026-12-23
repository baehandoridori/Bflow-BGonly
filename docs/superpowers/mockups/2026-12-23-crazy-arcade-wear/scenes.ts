// 작은 그림 넷(샤샤샥 · 풍선 · 방귀 줄기 · 몸)과 '입혀 보기' 판. 모두 1초 60틱이고, 도트는 게임과 같은 크기(한 칸 32점)다.
import { Bits, TAU, bake, oval, person, put, rnd } from './kit.ts';
import type { Face, Pen, Pic } from './kit.ts';
import { TRAILS } from './trails.ts';
import type { Trail, Walker } from './trails.ts';
import { BALLS, breathing } from './balls.ts';
import { GasView, JETS, miniMatch } from './jets.ts';
import type { Burst, MiniMatch } from './jets.ts';
import { AURAS } from './auras.ts';
import { crazyBlocks } from '@office/crazy/render/crazyArt.ts';
import { CRAZY_W } from '@office/crazy/rules/types.ts';
import { officeFloorLook, officeFloorSwatch } from '@office/domain/officeFloorArt.ts';

export interface Scene { readonly w: number; readonly h: number; step(): void; draw(g: Pen): void }
export const CELL = 32;

// ── 바닥 ──
export const FLOORS = {
  wood: { name: '나무', floor: '#c8a27a' }, road: { name: '보도', floor: '#bcc2c8', pattern: { kind: 'paver', size: 1 } },
  grass: { name: '풀밭', floor: '#a3cb70', pattern: { kind: 'carpet', size: 3 } }, sand: { name: '모래', floor: '#f0deac', pattern: { kind: 'carpet', size: 2 } },
} as const;
export type FloorId = keyof typeof FLOORS;
const laid = new Map<string, { pic: Pic; loop: number }>();
/** 옆으로 이어지는 바닥. 칸이 보이게 한 칸 걸러 살짝 어둡다. */
export function ground(id: FloorId, w: number, h: number): { pic: Pic; loop: number } {
  const key = `${id}${w}x${h}`; let made = laid.get(key);
  if (!made) {
    const look = officeFloorLook(FLOORS[id] as never); let loop = look.pixels.w; while (loop % 64) loop += look.pixels.w;
    const pic = bake(officeFloorSwatch(look, w + loop, h)), g = pic.getContext('2d')!;
    g.fillStyle = 'rgba(28,18,8,.055)'; for (let y = 0; y < h; y += CELL) for (let x = 0; x < w + loop; x += CELL) if (((x + y) / CELL) % 2) g.fillRect(x, y, CELL, CELL);
    laid.set(key, made = { pic, loop });
  }
  return made;
}
const lay = (g: Pen, id: FloorId, w: number, h: number, cam = 0): void => { const { pic, loop } = ground(id, w, h); g.drawImage(pic, -(((Math.round(cam) % loop) + loop) % loop), 0); };
const shadow = (g: Pen, cx: number, cy: number, rx: number, ry: number): void => oval(g, 'rgba(20,16,30,.24)', cx, cy, rx, ry);

/** 몸의 효과까지 입힌 사람 한 명. */
export function dressed(g: Pen, aura: string, x: number, y: number, face: Face, walked: number, moving: boolean, now: number): Pic {
  const pic = person(face, walked, moving), w = { x, y, face, pic, now }, a = AURAS[aura];
  shadow(g, x, y - 1, 9, 2); a.back?.(g, w);
  if (a.body) a.body(g, w); else g.drawImage(pic, Math.round(x) - 16, Math.round(y) - 46);
  a.front?.(g, w);
  return pic;
}

/** 풍선이 터지는 순간의 고리. */
function pop(g: Pen, x: number, y: number, age: number, hex: string): void {
  if (age > 9) return;
  g.globalAlpha = 1 - age / 11; for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = 6 + age * 2.6; put(g, i % 2 ? '#ffffff' : hex, x + Math.cos(a) * r - 1, y + Math.sin(a) * r * 0.85 - 1, 3, 3); } g.globalAlpha = 1;
}

// ── 작은 그림 ──
/** 달리다가 잠깐 서고, 다시 달린다. 화면이 따라간다. */
class TrailScene implements Scene {
  readonly w = 160; readonly h = 96; private trail: Trail; private x = 0; private walked = 0; private tick = 0; private who: Walker;
  constructor(id: string, readonly floor: FloorId) { this.trail = TRAILS[id](); this.who = this.now(false); for (let i = 0; i < 70; i++) this.step(); }
  private now(moving: boolean): Walker { return { x: this.x, y: 80, dx: moving ? 2.6 : 0, dy: 0, moving, face: moving ? 'R' : 'D', walked: this.walked, tick: this.tick, pic: person(moving ? 'R' : 'D', this.walked, moving) }; }
  step(): void { this.tick++; const run = this.tick % 196 < 162; if (run) { this.x += 2.6; this.walked += 2.6 / CELL; } this.trail.step(this.who = this.now(run)); }
  draw(g: Pen): void {
    const cam = Math.round(this.x) - 114, w = this.who; lay(g, this.floor, this.w, this.h, cam);
    g.save(); g.translate(-cam, 0); this.trail.under(g, w); shadow(g, w.x, w.y - 1, 9, 2); g.drawImage(w.pic, Math.round(w.x) - 16, w.y - 46); this.trail.over(g, w); g.restore();
  }
}
/** 놓이고, 숨 쉬고, 터진다. */
class BallScene implements Scene {
  readonly w = 80; readonly h = 48; private tick = 40;
  constructor(readonly id: string, readonly floor: FloorId, readonly hex: string) {}
  step(): void { this.tick++; }
  draw(g: Pen): void { const t = this.tick % 196; lay(g, this.floor, this.w, this.h); if (t < 176) { const { sw, sh } = breathing(0, 176, t); BALLS[this.id](g, 40, 46, sw, sh, this.tick, 176 - t); } else pop(g, 40, 28, t - 176, this.hex); }
}
const JET_ARMS = [1, 1, 2, 2], FUSE = 40, HOT = 34, ROUND = 136;
/** 풍선이 터져 다섯 칸으로 뻗고, 흩어진다. */
class JetScene implements Scene {
  readonly w = 160; readonly h = 96; private tick = 30; private gas = new GasView(5, 3); private match: MiniMatch = miniMatch(5, 3); private bits = new Bits(); private burst: Burst = { cx: 80, cy: 48, arms: JET_ARMS, born: FUSE, id: 1 };
  constructor(readonly id: string, readonly ball: string, readonly floor: FloorId) { for (let i = 0; i < 26; i++) this.step(); }
  step(): void {
    const t = ++this.tick % ROUND, skin = JETS[this.id], { match, burst } = this;
    if (t === FUSE) { burst.id++; match.jets = [{ id: burst.id, x: 2, z: 1, arms: [...JET_ARMS], owner: 0, from: this.tick, until: this.tick + HOT }]; skin.start?.(this.bits, burst); }
    match.tick = this.tick; match.jets = match.jets.filter((j) => this.tick < j.until);
    if (t >= FUSE) skin.step?.(this.bits, burst, t - FUSE);
    this.bits.step(); this.gas.step(match);
  }
  draw(g: Pen): void {
    const t = this.tick % ROUND, age = t - FUSE, skin = JETS[this.id]; lay(g, this.floor, this.w, this.h);
    if (t < FUSE) { const { sw, sh } = breathing(-120, FUSE, t); BALLS[this.ball](g, 80, 64, sw, sh, this.tick, FUSE - t); }
    if (age >= 0) skin.under?.(g, this.burst, age, this.tick);
    this.gas.draw(g, skin, this.tick); if (age >= 0) skin.over?.(g, this.burst, age, this.tick); this.bits.draw(g);
  }
}
/** 제자리에서 앞 · 옆 · 뒤를 보여 준다. */
class AuraScene implements Scene {
  readonly w = 110; readonly h = 66; private tick = 20;
  constructor(readonly id: string, readonly floor: FloorId) {}
  step(): void { this.tick++; }
  draw(g: Pen): void { const t = this.tick % 300, face: Face = t < 130 ? 'D' : t < 190 ? 'R' : t < 240 ? 'U' : 'L'; lay(g, this.floor, this.w, this.h); dressed(g, this.id, 55, 57, face, this.tick / 13, t >= 70 && t < 270, this.tick); }
}
export const preview = (kind: string, id: string, floor: FloorId, hex: string): Scene => (kind === 'trail' ? new TrailScene(id, floor) : kind === 'ball' ? new BallScene(id, floor, hex) : kind === 'jet' ? new JetScene(id, id, floor) : new AuraScene(id, floor));

// ── 입혀 보기 판 ──
export interface Worn { trail: string; ball: string; jet: string; aura: string }
const COLS = 11, ROWS = 5, TOP = 22, SPEED = 5.2 / 60, PLAN = ['B.........B', '...........', '..H..H..H..', '...........', 'B.........B'];
const LOOP = [...Array.from({ length: 10 }, (_, i) => [i, 1]), [10, 1], [10, 2], [10, 3], ...Array.from({ length: 10 }, (_, i) => [9 - i, 3]), [0, 2]] as [number, number][];
const DROPS = [5, 17]; // LOOP 에서 풍선을 놓는 자리: (5, 1)과 (5, 3)
const STEPS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] } as const, SIDES: readonly Face[] = ['U', 'D', 'L', 'R'];
const free = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < COLS && z < ROWS && PLAN[z][x] === '.';
interface Laid { x: number; z: number; from: number; until: number }

export class Stage implements Scene {
  readonly w = COLS * CELL; readonly h = ROWS * CELL + TOP;
  worn: Worn; floor: FloorId = 'wood';
  /** 지금 누르고 있는 방향키들(나중 것이 앞). */ keys: Face[] = [];
  private tick = 0; private x = 0; private z = 1; private from = 0; private lap = 0; private face: Face = 'R'; private walked = 0; private moving = false; private to: [number, number] | null = null;
  private way: [number, number][] = []; private goal = false; private idle = 0; private auto = true; private balls: Laid[] = []; private bursts: Burst[] = []; private n = 0;
  private trail: Trail; private trailId: string; private bits = new Bits(); private gas = new GasView(COLS, ROWS); private match = miniMatch(COLS, ROWS); private blocks: Record<string, Pic>; private who: Walker;
  constructor(worn: Worn) {
    this.worn = { ...worn }; this.trail = TRAILS[worn.trail](); this.trailId = worn.trail; this.who = this.walker(0, 0); const { hard, box } = crazyBlocks('office', 'a'); this.blocks = { H: bake(hard), B: bake(box) };
    PLAN.forEach((row, z) => [...row].forEach((c, x) => { if (c !== '.') this.match.blocks[z * CRAZY_W + x] = 3; }));
  }
  private px = (): [number, number] => [this.x * CELL + 16, (this.z + 1) * CELL - 4];
  private walker(dx: number, dy: number): Walker { const [x, y] = this.px(); return { x, y, dx, dy, moving: this.moving, face: this.face, walked: this.walked, tick: this.tick, pic: person(this.face, this.walked, this.moving) }; }
  wear(worn: Worn): void { this.worn = { ...worn }; if (worn.trail !== this.trailId) { this.trail = TRAILS[worn.trail](); this.trailId = worn.trail; } }
  /** 풍선을 하나 놓는다. */
  drop(): void { const x = Math.round(this.x), z = Math.round(this.z); this.idle = 0; if (this.balls.length < 6 && !this.balls.some((b) => b.x === x && b.z === z)) this.balls.push({ x, z, from: this.tick, until: this.tick + 126 }); }
  /** 판의 그 도트로 가서 풍선을 놓는다. */
  send(px: number, py: number): void { const x = Math.max(0, Math.min(COLS - 1, Math.floor(px / CELL))), z = Math.max(0, Math.min(ROWS - 1, Math.floor((py - TOP) / CELL))); const way = this.route(x, z); if (!way) return; this.auto = false; this.idle = 0; this.way = way; this.goal = true; if (way.length === 0 && !this.to) { this.drop(); this.goal = false; } }
  hold(face: Face, down: boolean): void { this.keys = this.keys.filter((f) => f !== face); if (down) { this.keys.unshift(face); this.auto = false; this.way = []; this.goal = false; } this.idle = 0; }
  /** 지금 칸(걷는 중이면 다음 칸)에서 그 칸까지. */
  private route(tx: number, tz: number): [number, number][] | null {
    if (!free(tx, tz)) return null;
    const [sx, sz] = this.to ?? [Math.round(this.x), Math.round(this.z)], back = new Map<number, number>([[sz * COLS + sx, -1]]), line = [sz * COLS + sx], end = tz * COLS + tx;
    for (let i = 0; i < line.length && !back.has(end); i++) for (const f of SIDES) { const x = (line[i] % COLS) + STEPS[f][0], z = Math.floor(line[i] / COLS) + STEPS[f][1], c = z * COLS + x; if (free(x, z) && !back.has(c)) { back.set(c, line[i]); line.push(c); } }
    if (!back.has(end)) return null;
    const way: [number, number][] = []; for (let c = end; c !== sz * COLS + sx; c = back.get(c)!) way.unshift([c % COLS, Math.floor(c / COLS)]);
    return way;
  }
  /** 칸의 가운데에 섰을 때 다음 칸을 정한다. */
  private next(): [number, number] | null {
    const x = Math.round(this.x), z = Math.round(this.z);
    for (const f of this.keys) { const [dx, dz] = STEPS[f]; if (free(x + dx, z + dz)) return [x + dx, z + dz]; this.face = f; }
    if (this.way.length > 0) return this.way.shift()!;
    if (this.goal) { this.goal = false; this.drop(); }
    if (this.auto) { if (DROPS.includes(this.lap)) this.drop(); this.lap = (this.lap + 1) % LOOP.length; return LOOP[this.lap]; }
    if (this.keys.length === 0 && this.idle > 260) { // 한동안 그냥 두면 정해진 길로 돌아간다
      const near = LOOP.map((p, i) => ({ i, way: this.route(...p) })).filter((o) => o.way).sort((a, b) => a.way!.length - b.way!.length)[0];
      if (near.way!.length === 0) { this.lap = near.i; this.auto = true; return this.next(); }
      this.way = near.way!; return this.way.shift()!;
    }
    return null;
  }
  private blow(b: Laid): void {
    const arms = SIDES.map((f, i) => { let n = 0; while (n < (i < 2 ? 2 : 3) && free(b.x + STEPS[f][0] * (n + 1), b.z + STEPS[f][1] * (n + 1))) n++; return n; }), id = ++this.n;
    const burst: Burst = { cx: b.x * CELL + 16, cy: b.z * CELL + 16, arms, born: this.tick, id };
    this.bursts.push(burst); this.match.jets.push({ id, x: b.x, z: b.z, arms, owner: 0, from: this.tick, until: this.tick + HOT }); JETS[this.worn.jet].start?.(this.bits, burst);
    for (const o of this.balls) if (o !== b && ((o.x === b.x && o.z - b.z <= arms[1] && b.z - o.z <= arms[0]) || (o.z === b.z && o.x - b.x <= arms[3] && b.x - o.x <= arms[2]))) o.until = Math.min(o.until, this.tick + 3);
  }
  step(): void {
    this.tick++; this.idle++;
    let left = SPEED; const [bx, by] = this.px();
    for (let guard = 0; left > 0 && guard < 4; guard++) {
      if (!this.to) { this.to = this.next(); if (!this.to) break; const dx = this.to[0] - Math.round(this.x), dz = this.to[1] - Math.round(this.z); this.face = dx > 0 ? 'R' : dx < 0 ? 'L' : dz > 0 ? 'D' : 'U'; }
      const [tx, tz] = this.to, far = Math.abs(tx - this.x) + Math.abs(tz - this.z), go = Math.min(far, left);
      this.x += Math.sign(tx - this.x) * go; this.z += Math.sign(tz - this.z) * go; this.walked += go; left -= go;
      if (far - go < 1e-6) { this.x = tx; this.z = tz; this.to = null; }
    }
    this.moving = left < SPEED; const [ax, ay] = this.px();
    this.trail.step(this.who = this.walker(ax - bx, ay - by));
    const skin = JETS[this.worn.jet];
    for (const b of this.balls) if (this.tick >= b.until) this.blow(b);
    this.balls = this.balls.filter((b) => this.tick < b.until); this.bursts = this.bursts.filter((b) => this.tick - b.born < 130);
    for (const b of this.bursts) skin.step?.(this.bits, b, this.tick - b.born);
    this.match.tick = this.tick; this.match.jets = this.match.jets.filter((j) => this.tick < j.until); this.gas.step(this.match); this.bits.step();
  }
  draw(g: Pen): void {
    const { worn, tick } = this, skin = JETS[worn.jet], me = this.who, wide = this.w;
    put(g, '#e9e2d6', 0, 0, wide, TOP); put(g, '#d5cdbf', 0, TOP - 9, wide, 5); put(g, '#a89f90', 0, TOP - 4, wide, 4); for (let x = 22; x < wide; x += 88) { put(g, '#4b5a72', x, 0, 44, 11); put(g, '#a9d8ef', x + 2, 0, 19, 9); put(g, '#a9d8ef', x + 23, 0, 19, 9); put(g, '#cfeaf7', x + 4, 0, 4, 9); put(g, '#cfeaf7', x + 25, 0, 4, 9); }
    g.save(); g.translate(0, TOP); lay(g, this.floor, wide, ROWS * CELL);
    g.fillStyle = 'rgba(30,20,10,.16)'; g.fillRect(0, 0, wide, 3);
    for (const b of this.bursts) skin.under?.(g, b, tick - b.born, tick);
    this.gas.draw(g, skin, tick);
    const things: { y: number; draw(): void }[] = [];
    PLAN.forEach((row, z) => [...row].forEach((c, x) => { const pic = this.blocks[c]; if (pic) things.push({ y: (z + 1) * CELL - 1, draw: () => g.drawImage(pic, x * CELL, (z + 1) * CELL - pic.height) }); }));
    for (const b of this.balls) things.push({ y: (b.z + 1) * CELL - 6, draw: () => { const { sw, sh } = breathing(b.from, b.until, tick); BALLS[worn.ball](g, b.x * CELL + 16, (b.z + 1) * CELL, sw, sh, tick, b.until - tick); } });
    for (const b of this.bursts) things.push({ y: 9999, draw: () => skin.over?.(g, b, tick - b.born, tick) }); // 낙관 · 해골 같은 것은 기둥에 가려지지 않는다
    things.push({ y: me.y - 3, draw: () => this.trail.under(g, me) }); // 풍선은 샤샤샥보다 위에 보인다
    things.push({ y: me.y, draw: () => { dressed(g, worn.aura, me.x, me.y, me.face, me.walked, me.moving, tick); this.trail.over(g, me); } });
    things.sort((a, b) => a.y - b.y).forEach((o) => o.draw());
    this.bits.draw(g); g.restore();
  }
}
export { rnd };
