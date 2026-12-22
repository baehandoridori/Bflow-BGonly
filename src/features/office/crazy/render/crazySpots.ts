/**
 * 화면에 그릴 자리의 셈: 칸에서 칸으로 넘어가는 풍선이 그 사이 어디에 보이는지, 숨은 것이 이 화면에 보이는지, 어느 덤불이 흔들리는지, 빠르게 지나온
 * 자리가 어디인지. 규칙에서 풍선은 늘 칸 하나에 있다 — 여기서는 그것을 부드럽게 이어 보여 줄 뿐이다.
 */
import { hopBalloon } from '../rules/floor.ts';
import type { CrazyGround } from '../rules/floor.ts';
import { seesBalloon } from '../rules/hide.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { CRAZY_STEP, CRAZY_TPS, CRAZY_W, FLOOR, beltOf, cellOf } from '../rules/types.ts';
import type { CrazyBalloon, CrazyMatch, CrazyPlayer } from '../rules/types.ts';

/** 그려질 자리. sink 는 변기 물에 얼마나 잠겼는지(0 떠 있음 ~ 1 다 잠김). */
export interface BalloonSpot { x: number; z: number; sink: number }

/** 변기에서 떠오르는 틱. 다음 변기가 막혀 못 내려갈 때 잠겨 있는 만큼. */
const RISE = 12, DIP = 0.3;

/** 풍선마다 어디로 들어왔고 마지막에 어디에 그렸는지를 적어 두고 이어 간다. */
export class BalloonPath {
  private readonly kept = new Map<number, { cell: number; fromX: number; fromZ: number; since: number; x: number; z: number; now: number }>();

  clear(): void { this.kept.clear(); }

  /** 사라진 풍선의 것을 버린다. */
  sweep(balloons: readonly CrazyBalloon[]): void { if (this.kept.size > balloons.length) for (const id of [...this.kept.keys()]) if (!balloons.some((b) => b.id === id)) this.kept.delete(id); }

  at(ground: CrazyGround, b: CrazyBalloon, now: number): BalloonSpot {
    const cell = cellOf(b.x, b.z), floor = ground.floor[cell];
    let kept = this.kept.get(b.id);
    if (!kept) this.kept.set(b.id, kept = { cell, fromX: 0, fromZ: 0, since: -Infinity, x: b.x, z: b.z, now });
    if (kept.cell !== cell) {
      const dx = b.x - (kept.cell % CRAZY_W), dz = b.z - Math.floor(kept.cell / CRAZY_W), near = Math.abs(dx) + Math.abs(dz) === 1;
      Object.assign(kept, near ? { cell, fromX: dx, fromZ: dz, since: -Infinity } : { cell, fromX: 0, fromZ: 0, since: now, x: b.x, z: b.z });
    }
    const free = () => hopBalloon(ground, { ...b }, Math.max(b.hop, now));
    if (b.roll === 0 && floor === FLOOR.toilet) {
      kept.x = b.x; kept.z = b.z; kept.now = now;
      if (b.flushed) return { x: b.x, z: b.z, sink: Math.max(0, 1 - (now - kept.since) / RISE) };
      return { x: b.x, z: b.z, sink: Math.min(free() ? 1 : DIP, Math.max(0, 1 - (b.hop - now) / CRAZY_FIXED.gulp)) };
    }
    const [sx, sz] = CRAZY_STEP[b.roll || beltOf(floor)];
    let x = b.x, z = b.z;
    if (sx !== 0 || sz !== 0) {
      // -0.5 는 들어온 가장자리, 0 은 가운데, 0.5 는 나갈 가장자리.
      const ahead = Math.min(0.5, Math.max(-0.5, (now - b.hop) / (b.roll ? CRAZY_FIXED.kick : CRAZY_FIXED.belt) + 0.5));
      if (ahead < 0) { const straight = kept.fromX === 0 && kept.fromZ === 0; x += (straight ? sx : kept.fromX) * ahead; z += (straight ? sz : kept.fromZ) * ahead; }
      else if (free()) { x += sx * ahead; z += sz * ahead; }
    }
    // 멈췄다가 다시 떠나는 때에도 튀지 않게 천천히 따라간다.
    const gap = Math.hypot(x - kept.x, z - kept.z), step = Math.max(0, now - kept.now) * (b.roll ? 0.26 : 0.07), part = gap > step ? step / gap : 1;
    kept.x += (x - kept.x) * part; kept.z += (z - kept.z) * part; kept.now = now;
    if (part === 1) { kept.x = x; kept.z = z; }
    return { x: kept.x, z: kept.z, sink: 0 };
  }
}

/** 이 화면(이 키보드의 사람들)에 그 자리의 것이 보이는지. 구경만 하거나, 모두 졌거나, 판이 끝났으면 다 보인다. */
export function watching(match: CrazyMatch, mine: readonly number[], { x, z, seat, hush }: { x: number; z: number; seat: number; hush?: boolean }): boolean {
  const eyes = mine.filter((one) => match.players[one].state !== 'out');
  return match.over !== null || eyes.length === 0 || eyes.some((eye) => seesBalloon(match, eye, { x, z, owner: seat, hush }));
}

/** 빠르게 지나온 자리에 남는 모습. fade 는 얼마나 또렷한지(1 막 남은 것 ~ 0 사라짐). */
export interface CrazyGhost { x: number; z: number; pose: Pick<CrazyPlayer, 'seat' | 'face' | 'moving' | 'walked' | 'state' | 'ride'>; fade: number }

/** 이보다 빠르면(초당 칸) 잔상이 남는다. 몇 틱마다 하나씩이다. */
const FAST = 5.5, EVERY = 3;

/** 샤샤샥: 빠를수록 잔상이 오래 남아 길게 이어진다. */
export class SpeedTrail {
  private kept: { x: number; z: number; pose: CrazyGhost['pose']; born: number; life: number }[] = [];

  clear(): void { this.kept = []; }

  /** 틱을 돌린 뒤에 부른다. before 는 돌리기 앞의 자리다. */
  note(match: CrazyMatch, before: readonly { x: number; z: number }[]): void {
    this.kept = this.kept.filter((one) => match.tick < one.born + one.life);
    if (match.tick % EVERY !== 0) return;
    for (const { seat, x, z, face, walked, state, ride } of match.players) {
      const from = before[seat], gone = from ? Math.abs(x - from.x) + Math.abs(z - from.z) : 0, speed = gone * CRAZY_TPS;
      if (state !== 'on' || speed < FAST || gone > 1) continue; // 한 칸 넘게 건너뛴 것은 변기로 내려간 것이다
      this.kept.push({ x, z, pose: { seat, face, moving: true, walked, state, ride }, born: match.tick, life: Math.min(26, 9 + (speed - FAST) * 4) });
    }
  }

  ghosts(now: number): CrazyGhost[] {
    return this.kept.flatMap(({ x, z, pose, born, life }) => (now < born + life ? [{ x, z, pose, fade: 1 - Math.max(0, now - born) / life }] : []));
  }
}

/** 흔들리는 덤불: 칸마다 얼마나(0~1). 안에서 누가 걷거나 풍선이 숨 쉬고 있다. */
export function rustling(match: CrazyMatch): Map<number, number> {
  const { floor } = CRAZY_MAPS[match.map], out = new Map<number, number>();
  for (const b of match.balloons) { const cell = cellOf(b.x, b.z); if (floor[cell] === FLOOR.bush) out.set(cell, 0.5); }
  for (const p of match.players) { const cell = cellOf(Math.round(p.x), Math.round(p.z)); if (p.state === 'on' && p.moving && floor[cell] === FLOOR.bush) out.set(cell, 1); }
  return out;
}
