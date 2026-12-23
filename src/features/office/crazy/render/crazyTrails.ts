/**
 * 사람이 지나온 자리에 남는 꾸밈: 샤샤샥 잔상 · 산데비스탄의 갈라진 모습 · 방귀 추진. 규칙에는 없는 것이라 판을 읽기만 하고, 때는 모두 판의 틱으로 잰다.
 * 어디에 무엇이 얼마나 또렷하게 남았는지만 정하고, 그리는 일은 CrazyBoard 가 한다.
 */
import { CRAZY_FIXED } from '../rules/tune.ts';
import { CRAZY_STEP, CRAZY_TPS } from '../rules/types.ts';
import type { CrazyDir, CrazyMatch, CrazyPlayer } from '../rules/types.ts';

/** 돌리기 앞의 자리. */
export type Before = readonly { x: number; z: number }[];

/** 지나온 자리에 남은 모습. fade 는 얼마나 또렷한지(1 막 남은 것 ~ 0 사라짐). */
export interface CrazyGhost { x: number; z: number; pose: Pick<CrazyPlayer, 'seat' | 'face' | 'moving' | 'walked' | 'state' | 'ride'>; fade: number }

/** 한 틱에 간 거리(칸). 한 칸 넘게 건너뛴 것은 변기로 내려간 것이라 가지 않은 것으로 친다. */
export function gone(p: CrazyPlayer, before: Before): number {
  const from = before[p.seat], far = from ? Math.abs(p.x - from.x) + Math.abs(p.z - from.z) : 0;
  return p.state === 'on' && far <= 1 ? far : 0;
}

/** 남은 모습들. 저마다 사는 틱이 다르다. */
class Ghosts {
  private kept: { x: number; z: number; pose: CrazyGhost['pose']; born: number; life: number }[] = [];

  clear(): void { this.kept = []; }

  protected sweep(tick: number): void { this.kept = this.kept.filter((one) => tick < one.born + one.life); }

  protected keep({ seat, x, z, face, walked, state, ride }: CrazyPlayer, born: number, life: number): void {
    this.kept.push({ x, z, pose: { seat, face, moving: true, walked, state, ride }, born, life });
  }

  ghosts(now: number): CrazyGhost[] {
    return this.kept.flatMap(({ x, z, pose, born, life }) => (now < born + life ? [{ x, z, pose, fade: 1 - Math.max(0, now - born) / life }] : []));
  }
}

/** 이보다 빠르면(초당 칸) 잔상이 남는다. 몇 틱마다 하나씩이다. */
const FAST = 5.5, EVERY = 3;

/** 샤샤샥: 빠를수록 잔상이 오래 남아 길게 이어진다. */
export class SpeedTrail extends Ghosts {
  /** 틱을 돌린 뒤에 부른다. dressed 는 샤샤샥을 입은 사람(render/wear/) — 여느 잔상 대신 입은 것이 남는다. */
  note(match: CrazyMatch, before: Before, dressed: (seat: number) => boolean = () => false): void {
    this.sweep(match.tick);
    if (match.tick % EVERY !== 0) return;
    for (const p of match.players) {
      if (dressed(p.seat)) continue;
      const speed = gone(p, before) * CRAZY_TPS;
      // 산데비스탄을 켠 사람에게는 갈라진 모습이 대신 남는다.
      if (speed >= FAST && match.tick > p.sandeUntil) this.keep(p, match.tick, Math.min(26, 9 + (speed - FAST) * 4));
    }
  }
}

/** 샤샤샥 잔상이 성겨지는 단의 수와, 단마다 4×4 점 가운데 남는 점의 수. */
const KEPT = [12, 8, 5, 2], BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const GHOST_STEPS = KEPT.length;
export const ghostStep = (fade: number): number => Math.min(GHOST_STEPS - 1, Math.floor((1 - fade) * GHOST_STEPS));
export const ghostKeeps = (step: number, x: number, y: number): boolean => BAYER[(y & 3) * 4 + (x & 3)] < KEPT[step];

/** 갈라진 모습은 이만큼(칸) 갈 때마다 하나씩 남아 이만큼(틱) 산다. */
const APART = 0.3, LINGER = 42;

/** 산데비스탄: 켠 사람이 지나온 자리마다 색이 갈라진 제 모습이 남는다. */
export class SandeTrail extends Ghosts {
  private readonly far = new Map<number, number>();

  clear(): void { super.clear(); this.far.clear(); }

  note(match: CrazyMatch, before: Before): void {
    this.sweep(match.tick);
    for (const p of match.players) {
      if (match.tick >= p.sandeUntil) { this.far.delete(p.seat); continue; }
      const far = (this.far.get(p.seat) ?? APART) + gone(p, before);
      this.far.set(p.seat, far >= APART ? 0 : far);
      if (far >= APART) this.keep(p, match.tick, LINGER);
    }
  }
}

/** 켜질 때와 풀릴 때 판의 색이 바뀌는 틱. */
const SINK = 8, RETURN = 20;

/** 산데비스탄 때문에 판의 색이 가라앉은 정도(0~1). */
export function sandeGlow(match: CrazyMatch, now: number): number {
  return Math.max(0, ...match.players.map(({ sandeUntil: until }) => Math.min(1, (now - (until - CRAZY_FIXED.sande)) / SINK, (until - now) / RETURN)));
}

/** 걷는 사람의 엉덩이에서 나온 작은 연기. x · z 는 지금의 자리(칸), up 은 바닥에서 뜬 높이와 size 는 반지름(도트), front 면 사람보다 앞에 그린다. */
export interface CrazyWisp { seat: number; x: number; z: number; up: number; size: number; fade: number; front: boolean; /** 무지개라면 어디쯤의 색인지. */ at: number }

/** 이만큼(칸) 걸을 때마다 하나씩 나와 이만큼(틱) 산다. 꺾을 때는 큰 것 하나와 양옆의 작은 것 둘이 한 덩이로 나온다. */
const STRIDE = 0.9, WISP = 24, TURN = [[-1, 1.2], [1, 1.2], [0, 1.8]] as const;

/** 방귀 추진: 걷는 만큼 엉덩이에서 뿡뿡 나오고, 꺾을 때 한 번 더 크게 나온다. 위험한 방귀와 헷갈리지 않게 작고 금세 사라진다. */
export class Thrust {
  /** 나온 자리(x · z)에서 (dx, dz)만큼 밀려나며 size 에서 grow 만큼 부푼다. */
  private kept: { seat: number; x: number; z: number; dx: number; dz: number; up: number; size: number; grow: number; front: boolean; born: number; life: number }[] = [];
  /** 사람마다: 앞의 연기 뒤로 걸은 거리와, 앞 틱에 걷던 쪽(서 있었으면 0). */
  private readonly walks = new Map<number, { far: number; face: CrazyDir | 0 }>();

  clear(): void { this.kept = []; this.walks.clear(); }

  note(match: CrazyMatch, before: Before): void {
    const { tick } = match;
    this.sweep(tick);
    for (const p of match.players) {
      const { seat, face } = p, went = p.ride === 0 && p.slide === 0 ? gone(p, before) : 0, old = this.walks.get(seat);
      if (went === 0) { this.walks.set(seat, { far: STRIDE, face: 0 }); continue; } // 다시 걷기 시작하면 바로 하나
      const far = (old?.far ?? STRIDE) + went, turned = old !== undefined && old.face !== 0 && old.face !== face;
      this.walks.set(seat, { far: turned || far >= STRIDE ? 0 : far, face });
      if (turned) for (const [lean, scale] of TURN) this.puff(p, lean, scale, tick);
      else if (far >= STRIDE) this.puff(p, 0, 1, tick);
    }
  }

  private sweep(tick: number): void { this.kept = this.kept.filter((one) => tick < one.born + one.life); }

  private puff({ seat, x, z, face }: CrazyPlayer, lean: number, scale: number, born: number): void {
    const [sx, sz] = CRAZY_STEP[face], back = 0.34 * scale, side = 0.16 * lean;
    this.kept.push({
      seat, x: x - sx * 0.26 + sz * 0.14 * lean, z: z - sz * 0.16 + sx * 0.14 * lean, dx: sz * side - sx * back, dz: sx * side - sz * back * 0.6,
      up: 11 + 2 * Math.abs(lean), size: 2 * scale, grow: 2.4 * scale, front: face === 1, born, life: WISP,
    });
  }

  /** 그 자리에서 시원하게 한 번 뀐다: 엉덩이에서 부채꼴로 뭉게뭉게 퍼진다. */
  gush(seat: number, x: number, z: number, face: CrazyDir, tick: number): void {
    const [sx, sz] = CRAZY_STEP[face], many = 16;
    this.sweep(tick);
    for (let i = 0; i < many; i++) {
      const turn = ((i + 0.5) / many - 0.5) * 3.3, far = 0.75 + 0.5 * ((i * 5) % 7) / 6, out = Math.cos(turn) * far, side = Math.sin(turn) * far;
      this.kept.push({ seat, x: x - sx * 0.2, z: z - sz * 0.1, dx: sz * side - sx * out, dz: (sx * side - sz * out) * 0.6, up: 9 + (i % 3) * 3, size: 3, grow: 3 + ((i * 3) % 4), front: face === 1, born: tick + (i % 4) * 3, life: 38 });
    }
  }

  /** 뒤로 밀려나며 부풀고 떠오른다. */
  wisps(now: number): CrazyWisp[] {
    return this.kept.flatMap(({ seat, x, z, dx, dz, up, size, grow, front, born, life }) => {
      const t = (now - born) / life, ease = 1 - (1 - t) ** 2;
      return t >= 0 && t < 1 ? [{ seat, x: x + dx * ease, z: z + dz * ease, up: up + 5 * ease, size: size + grow * ease, fade: 1 - t, front, at: born * 0.037 + dx * 0.4 }] : [];
    });
  }
}
