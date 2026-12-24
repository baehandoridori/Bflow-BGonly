/**
 * 치장 창의 거울: 작은 판에서 내 캐릭터가 고른 것을 걸치고 뛰어다니며 풍선을 놓는다. 게임과 같은 규칙(rules/)과 같은 그림(render/CrazyBoard.ts)으로 돌리므로
 * 여기서 본 그대로 판에 나온다. 저 혼자 돌다가 바닥을 누르면 거기로 가서 풍선을 놓는다. 방귀에 닿아도 갇히지 않는다.
 */
import { advanceFixedStep } from '../../playground/arcade/games/loop.ts';
import { underPointer } from './crazyStage.ts';
import { AURA, BALLOON, JET } from './crazyWear.ts';
import type { CrazyPart } from './crazyWear.ts';
import { CrazyBoard, boardLayout } from './render/CrazyBoard.ts';
import type { CrazyLook } from './render/CrazyBoard.ts';
import type { CrazyAngle } from './render/crazyArt.ts';
import { CpuGas } from './render/gasCpu.ts';
import { createCrazyMatch } from './rules/create.ts';
import { stepCrazy } from './rules/step.ts';
import { CRAZY_TUNE } from './rules/tune.ts';
import { BLOCK, CRAZY_TPS, CRAZY_W, cellOf } from './rules/types.ts';
import type { CrazyBalloon, CrazyDir, CrazyEvent, CrazyInput, CrazyMatch, CrazySize } from './rules/types.ts';
import { speedOf } from './rules/walk.ts';

type Cell = readonly [x: number, z: number];

/** 거울 판의 크기(칸). */
export const MIRROR: CrazySize = { w: 9, h: 6 };
/** 가운데의 기둥. 도는 길에서 놓은 풍선의 줄기를 막지 않는다. */
const WALLS: readonly Cell[] = [[4, 2], [4, 3]];
/** 저 혼자 도는 길과, 그 길에서 풍선을 놓는 자리. 터질 때는 맞은편에 가 있다. */
const LOOP: readonly Cell[] = [...Array.from({ length: 9 }, (_, x): Cell => [x, 1]), [8, 2], [8, 3], ...Array.from({ length: 9 }, (_, i): Cell => [8 - i, 4]), [0, 3], [0, 2]];
const DROPS: readonly number[] = [6, 17];
/** 풍선이 터지기까지: 여느 때 · 줄기를 보여 달라고 했을 때(틱). */
const FUSE = 126, SHORT = 26;
/** 몸을 보여 주느라 서 있는 틱 · 누른 곳에 풍선을 놓고 다시 돌기까지의 틱. */
const POSE = 110, BREATH = 40;
const STEP = 1000 / CRAZY_TPS, REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };

const open = ({ blocks, balloons }: CrazyMatch, x: number, z: number): boolean => x >= 0 && z >= 0 && x < MIRROR.w && z < MIRROR.h && blocks[cellOf(x, z)] === BLOCK.none && !balloons.some((b) => b.x === x && b.z === z);

/** 거울의 판. 아이템도 창문 방구도 없고 끝나지 않는다. */
export function mirrorMatch(): CrazyMatch {
  const match = createCrazyMatch({ seed: 1, mode: 'solo', map: 'office', goal: { kind: 'time', count: 600 }, tune: { ...CRAZY_TUNE, fuse: FUSE / CRAZY_TPS, gifts: false, puffs: false }, players: [{ team: 0, kit: 'none', spot: 0 }] });
  Object.assign(match, { ...MIRROR, blocks: match.blocks.map((_, cell) => (cell % CRAZY_W < MIRROR.w && Math.floor(cell / CRAZY_W) < MIRROR.h ? BLOCK.none : BLOCK.wall)), items: match.items.map(() => 0) });
  for (const [x, z] of WALLS) match.blocks[cellOf(x, z)] = BLOCK.wall;
  // 샤샤샥이 보일 만큼 빠르고, 줄기는 판 안에 들어올 만큼 짧다.
  Object.assign(match.players[0], { x: 0, z: 1, face: 4, slippers: 6, cap: 3, reach: 2 });
  return match;
}

/** 거울 속의 사람: 다음에 누를 키를 정하며 판을 한 틱씩 돌린다. */
export class MirrorWalker {
  /** 저 혼자 도는 중인지. 움직임을 줄였으면 돌지 않고 서 있는다. */
  still = false;
  private way: Cell[] = [];
  /** 누른 곳에 닿으면 풍선을 놓는다 · 곧 놓는다. */
  private goal = false;
  private want = false;
  private rest = 0;
  private free = true;
  /** 다음에 놓을 풍선이 터지기까지의 틱. */
  private fuse = FUSE;
  /** 소리를 낼 풍선: 다음에 놓을 것인지 · 놓인 것의 번호. */
  private loud = false;
  private readonly heard = new Set<number>();

  /** 그 칸으로 가서 풍선을 놓는다. 갈 수 없는 칸이면 거짓. */
  send(match: CrazyMatch, x: number, z: number): boolean {
    const way = this.route(match, (cx, cz) => cx === x && cz === z);
    if (!way) return false;
    this.way = way; this.goal = true; this.free = false; this.rest = 0; this.loud = true;
    return true;
  }

  /** 방금 고른 조각이 잘 보이게 한다: 풍선은 놓고, 줄기는 금세 터뜨리고, 몸은 서서 앞을 본다. loud 면 터지는 소리도 들려준다. */
  show(match: CrazyMatch, part: CrazyPart, loud = false): void {
    if (part === BALLOON || part === JET) { this.want = true; this.fuse = part === JET ? SHORT : FUSE; this.rest = 0; this.loud = loud; }
    else if (part === AURA) { this.rest = POSE; match.players[0].face = 2; }
    else this.rest = 0;
  }

  /** 한 틱을 돌린다. toot 이면 내가 놓게 한 풍선이 이 틱에 터졌다. */
  step(match: CrazyMatch): { events: CrazyEvent[]; toot: boolean } {
    const [p] = match.players, input = this.input(match);
    // 갇히지 않게 한다. 켜 둔 채로 그리면 깜빡이므로 틱을 돌리는 동안만이다.
    p.safeUntil = match.tick + 2;
    const events = stepCrazy(match, [input]);
    p.safeUntil = 0;
    let toot = false;
    if (events.some((e) => e.t === 'drop')) {
      const laid = this.laid(match);
      if (this.loud && laid) this.heard.add(laid.id); else if (this.loud) toot = true;
      this.loud = false;
    }
    for (const id of this.heard) if (!match.balloons.some((b) => b.id === id)) { this.heard.delete(id); toot = true; }
    return { events, toot };
  }

  /**
   * 풍선을 놓은 틱에 부른다: 방금 놓은 풍선의 때를 맞춘다. 방귀가 남은 칸에 놓은 것은 그 틱에 벌써 터져서 판에 없다(undefined).
   * 서 있기만 할 때는 풍선이 몸에 가리지 않게 옆으로 비켜선다.
   */
  private laid(match: CrazyMatch): CrazyBalloon | undefined {
    const one = match.balloons.find((b) => b.from === match.tick);
    if (one) one.at = one.from + this.fuse;
    this.fuse = FUSE; this.want = false;
    if (this.still && one) { this.way = this.route(match, (x, z) => z === one.z && Math.abs(x - one.x) === 2) ?? []; this.rest = 0; }
    return one;
  }

  private input(match: CrazyMatch): CrazyInput {
    const p = match.players[0], x = Math.round(p.x), z = Math.round(p.z), drop = this.want && !p.held.drop, near = (0.6 * speedOf(match, p)) / CRAZY_TPS;
    if (this.rest > 0) { this.rest -= 1; return { ...REST, drop }; }
    const [next] = this.way;
    if (next && Math.abs(next[0] - p.x) <= near && Math.abs(next[1] - p.z) <= near) {
      this.way.shift();
      const at = LOOP.findIndex(([lx, lz]) => lx === x && lz === z);
      if (this.way.length === 0 && this.goal) { this.goal = false; this.want = true; this.rest = BREATH; this.free = true; } else if (this.free && !this.still && DROPS.includes(at)) this.want = true;
    } else if (!next && this.goal) { this.goal = false; this.want = true; this.rest = BREATH; this.free = true; }
    if (this.way.length === 0 && this.free && !this.still) {
      const at = LOOP.findIndex(([lx, lz]) => lx === x && lz === z);
      this.way = at >= 0 ? [LOOP[(at + 1) % LOOP.length]] : this.route(match, (cx, cz) => LOOP.some(([lx, lz]) => lx === cx && lz === cz)) ?? [];
    }
    const [to] = this.way;
    // 놓여 있는 풍선이 길을 막으면 터질 때까지 기다린다.
    if (!to || ((to[0] !== x || to[1] !== z) && !open(match, ...to))) return { ...REST, drop };
    const dx = to[0] - p.x, dz = to[1] - p.z, dir: CrazyDir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 4 : 3) : dz > 0 ? 2 : 1;
    return { ...REST, dir, drop };
  }

  /** 지금 가려던 칸부터 goal 인 가장 가까운 칸까지. 닿을 수 없으면 null. */
  private route(match: CrazyMatch, goal: (x: number, z: number) => boolean): Cell[] | null {
    const p = match.players[0], here: Cell = [Math.round(p.x), Math.round(p.z)], back = new Map<number, Cell | null>([[cellOf(...here), null]]), line: Cell[] = [here];
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i];
      if (goal(x, z)) {
        const way: Cell[] = [];
        for (let at: Cell | null = line[i]; at; at = back.get(cellOf(...at)) ?? null) way.unshift(at);
        return way;
      }
      for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]] as const) if (open(match, nx, nz) && !back.has(cellOf(nx, nz))) { back.set(cellOf(nx, nz), [x, z]); line.push([nx, nz]); }
    }
    return null;
  }
}

export class CrazyMirror {
  reduce = false;
  /** 내가 놓게 한 풍선이 터졌다. */
  onToot: () => void = () => undefined;
  private readonly board: CrazyBoard;
  private readonly match = mirrorMatch();
  private readonly walker = new MirrorWalker();
  private angle: CrazyAngle = 'a';
  private owed = 0;
  private last = performance.now();
  private handle = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.board = new CrazyBoard(canvas, [], MIRROR, new CpuGas());
    this.board.tags = false; this.board.mine = [0];
    this.handle = requestAnimationFrame(this.frame);
  }

  dispose(): void { cancelAnimationFrame(this.handle); this.board.dispose(); }

  /** 누가 무엇을 입었는지. */
  dress(look: CrazyLook): void { this.board.setPeople([look]); }
  setAngle(angle: CrazyAngle): void { if (angle !== this.angle) { this.angle = angle; this.board.setAngle(angle); } }
  resize(width: number): void { this.board.resize(width, window.devicePixelRatio); }

  /** 그 조각이 잘 보이게 한다. loud 면 터지는 소리도 들려준다. */
  show(part: CrazyPart, loud: boolean): void { this.walker.show(this.match, part, loud); }

  /** 화면에서 누른 자리(놀이판 그림의 몫)로 가서 풍선을 놓는다. */
  send(px: number, py: number): void {
    const { x, z } = underPointer(boardLayout(this.angle, MIRROR), px, py), clamp = (value: number, size: number) => Math.min(size - 1, Math.max(0, Math.round(value)));
    this.walker.send(this.match, clamp(x, MIRROR.w), clamp(z, MIRROR.h));
  }

  private readonly step = (): void => {
    const { match, board, walker } = this;
    walker.still = this.reduce;
    if (this.reduce && match.tick === 0) Object.assign(match.players[0], { x: 4, z: 4, face: 2 }); // 움직임을 줄였으면 가운데에 서서 앞을 본다
    board.beforeStep(match);
    const { events, toot } = walker.step(match);
    if (toot) this.onToot();
    board.afterStep(match, events);
  };

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    const delta = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    this.owed = Math.min(STEP, advanceFixedStep(this.owed, delta, () => STEP, this.step, 6));
    this.board.paint(this.match, this.owed / STEP, this.reduce);
  };
}
