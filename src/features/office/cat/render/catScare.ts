/**
 * 털 세우기 — 빨간 사이렌이 울리면 펄쩍 뛰어올라 꼬리가 병솔이 된 채 옆걸음으로 물러나고, 조용해지면 아무 일 없던 척 세수한다.
 *
 * 사이렌은 모두가 이미 듣고 있으므로 고양이의 일로 따로 알리지 않는다: 화면의 고양이에게만 덧씌우고, 그동안에도 계획은 제 갈 길을 간다. 끝나면 화면의
 * 고양이가 걸어가 계획을 따라잡는다(CatFollow.stay). 그래서 어느 쪽으로 물러나는지는 보는 방향에 따라 PC 마다 다를 수 있고, 그래도 된다.
 */
import type { CatAnchor } from '../catAnchor.ts';
import type { CatShown } from '../catFollow.ts';
import { catClamp, catHop, catSoft } from '../catDice.ts';
import { CAT_STEP } from '../catLand.ts';
import type { CatDir, CatLand } from '../catLand.ts';
import type { CatStep } from '../catPlan.ts';

/** 펄쩍: 시간(ms)과 높이(칸). 옆걸음: 걸음 수 · 한 걸음의 길이 · 시간 · 그 가운데 떠 있는 몫 · 솟는 높이. */
const JUMP = { ms: 500, up: 0.7 } as const, SIDLE = { most: 3, far: 0.3, ms: 830, go: 0.62, up: 0.2 } as const;
/** 조용해진 뒤 숨을 고르는 시간과 세수하는 시간(ms). 이만큼(ms) 만에 다시 그리면(창이 가려졌다 돌아왔다) 놀란 것은 지난 일이다. */
const CALM = 500, WASH = 5200, SLEPT = 1200;

export interface CatScareSense {
  /** 사이렌이 울리고 있나. */
  ring: boolean;
  /** 놀라지 않는 때: 품 · 무릎 · 상자 안. */
  safe: boolean;
  /** 지금 하고 있는 반응. 놀란 동안 새 반응이 오면(만졌다 · 불렀다) 그만 놀란다. */
  anchor: CatAnchor | null;
  /** 고양이의 시계(ms) · 화면이 돌아간 만큼(90도 단위). */
  now: number; yaw: number;
  land: CatLand; reduce: boolean;
}

interface Fright {
  t0: number; x: number; z: number; y: number; ground: number;
  dir: CatDir;
  /** 물러날 수 있는 걸음 수 · 세수를 시작하는 때(아직 울리고 있으면 null). */
  steps: number; wash: number | null;
  anchor: CatAnchor | null;
  puff: CatStep; groom: CatStep | null;
}

const LINE = { t1: Infinity } as const;

export class CatScare {
  private on: Fright | null = null;
  private rang = false;
  private at = 0;

  get busy(): boolean { return this.on !== null; }
  /** 뛰고 있거나 옆걸음을 치는 중인가(그동안은 장마다 그린다). */
  get moving(): boolean { return this.on !== null && this.on.groom === null; }
  /** 지금의 줄(수첩이 읽는다). */
  get step(): CatStep | null { return this.on && (this.on.groom ?? this.on.puff); }

  /** 놀란 고양이의 이번 장. 놀라 있지 않으면 null 이고, 그때는 계획대로 그린다. shown 은 앞 장의 고양이다. */
  frame(shown: CatShown | null, { ring, safe, anchor, now, yaw, land, reduce }: CatScareSense): CatShown | null {
    const start = ring && !this.rang, slept = now - this.at > SLEPT;
    this.rang = ring;
    this.at = now;
    if (!shown || safe) { this.on = null; return null; }
    if (slept) this.on = null;
    if (start && shown.alpha === 1) this.on = begin(shown, anchor, now, yaw, land, reduce);
    const { on } = this;
    if (!on) return null;
    // 새 반응이 왔다 · 시계가 뒤로 맞춰졌다.
    if ((anchor && anchor !== on.anchor) || now < on.t0) { this.on = null; return null; }

    const t = now - on.t0, n = Math.max(0, (t - JUMP.ms) / SIDLE.ms);
    if (!ring && on.wash === null) {
      // 떠 있던 걸음은 마저 딛고 멈춘다.
      if (n > 0) on.steps = Math.min(on.steps, Math.floor(n) + 1);
      on.wash = Math.max(now + CALM, on.t0 + JUMP.ms + (n > 0 && on.steps ? on.steps * SIDLE.ms : 0));
    }
    const i = Math.min(on.steps, Math.floor(n)), k = i < on.steps ? catClamp((n - i) / SIDLE.go, 0, 1) : 0, [fx, fz] = CAT_STEP[on.dir], back = (i + catSoft(k)) * SIDLE.far;
    const at = { x: on.x - fx * back, z: on.z - fz * back }, up = reduce ? 0 : t < JUMP.ms ? catHop(catClamp(t / JUMP.ms, 0, 1)) * JUMP.up : catHop(k) * SIDLE.up;
    if (on.wash !== null && now >= on.wash) {
      if (now >= on.wash + WASH) { this.on = null; return null; }
      const dir = turned(1, yaw);
      on.groom ??= { ...LINE, t0: on.wash, move: 'groom', ...at, y: on.y, dir };
      return { ...at, y: on.y, ground: on.ground, dir, move: 'groom', t: (now - on.wash) / 1000, alpha: 1, step: on.groom };
    }
    return { ...at, y: on.y + up, ground: on.ground, dir: on.dir, move: 'puff', t: t / 1000, alpha: 1, step: on.puff };
  }
}

/** 화면의 그 방향이 세계의 어느 쪽인가. */
const turned = (dir: number, yaw: number): CatDir => ((((dir + 2 * Math.round(yaw)) % 8) + 8) % 8) as CatDir;

/** 옆모습이 보이게 서서, 뒤로 더 멀리 물러날 수 있는 쪽을 고른다. 책상처럼 높은 데서는 그 자리에서 놀란다. */
function begin(shown: CatShown, anchor: CatAnchor | null, now: number, yaw: number, land: CatLand, reduce: boolean): Fright {
  const { x, z } = shown, y = Math.min(shown.y, shown.ground), room = (dir: CatDir): number => {
    const [fx, fz] = CAT_STEP[dir];
    let n = 0;
    while (n < SIDLE.most && [0.5, 1].every((half) => { const far = (n + half) * SIDLE.far, bx = x - fx * far, bz = z - fz * far; return land.clear(bx, bz) && land.ground(Math.floor(bx), Math.floor(bz)); })) n++;
    return n;
  };
  const left = turned(6, yaw), right = turned(2, yaw), low = y < 0.05 && !reduce, [a, b] = low ? [room(left), room(right)] : [0, 0], dir = b > a ? right : left;
  return { t0: now, x, z, y, ground: y, dir, steps: Math.max(a, b), wash: null, anchor, puff: { ...LINE, t0: now, move: 'puff', x, z, y, dir, emotes: [['bang', 60]], voice: [['hiss', 460]] }, groom: null };
}
