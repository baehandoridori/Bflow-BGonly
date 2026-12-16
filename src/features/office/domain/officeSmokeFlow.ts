/**
 * 한 모금 동안 입이 움직이면 그 이동 경로에서 차례로 내뿜는다.
 * 발산한 연기는 사람을 따라가지 않는다. 이미 받은 흡연 박자와 화면에 놓인 몸만 사용한다.
 * 수치는 사무실 칸과 초 기준, up은 인물과 같은 카메라 정면 판에서의 높이다.
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { officeTurnPointBack, type OfficeTurn } from './officeTurn.ts';

export type SmokeSource = {
  x: number; y: number; z: number;
  dir: OfficeFacing; turn: OfficeTurn; roll: number;
  mouth: readonly [number, number];
};
type Particle = {
  x: number; y: number; z: number; up: number;
  dx: number; dz: number; seed: number; phase: number;
  tip: boolean; born: number; life: number; reduced: boolean;
};
export type SmokeMark = {
  x: number; y: number; z: number; up: number;
  radius: number; alpha: number; variant: number; tip: boolean;
};
type Emitter = { tip: number; next: number; start: number; seed: number; last?: number; at?: SmokeSource };
const EXHALE = .88, GAP = .04, WISP_GAP = .079;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };

/** 입과 불씨의 그림상 위치를 월드 좌표로 바꾼다. 입 위치는 캐릭터마다 다르다. */
function emit(at: SmokeSource, born: number, seed: number, phase: number, tip: boolean, reduced: boolean): Particle {
  const { dir, roll, mouth, turn } = at;
  const sign = dir === 'L' ? -1 : 1;
  const x = (mouth[0] - 15.5 + sign * (tip ? dir === 'D' ? 7.5 : dir === 'U' ? 3.5 : 5.5 : .7)) / 32;
  const h = (23.5 - mouth[1] - (tip ? dir === 'D' ? 1.5 : .5 : 1.4)) / 32;
  const c = Math.cos(roll), s = Math.sin(roll);
  const offset = officeTurnPointBack(turn, x * c - h * s, 0);
  // 정면에서는 입의 오른편으로 비스듬히 내뿜어 얼굴을 가리지 않는다.
  const forward = officeTurnPointBack(turn, dir === 'U' || dir === 'D' ? .58 : sign, dir === 'U' ? -.82 : dir === 'D' ? .82 : 0);
  const life = reduced ? 1.25 : tip ? 1.23 : 2.26 + .27 * Math.sin(phase * 9 + seed);
  return { x: at.x + offset.x, z: at.z + offset.z, y: at.y, up: .75 + h * c + x * s,
    dx: forward.x, dz: forward.z, seed, phase, born, tip, life, reduced };
}

/** 불씨는 따뜻한 공기에 얇게 말려 오르고, 입김은 먼저 앞으로 뻗고 속도가 줄 때 부풀며 갈라진다. */
function shape(p: Particle, now: number, curling = false): SmokeMark {
  const age = now - p.born, t = clamp(age / p.life);
  const { seed, phase, dx, dz, tip } = p;
  const variant = Math.floor(phase * 17) % 6;
  if (p.reduced) return {
    x: p.x + dx * .39, z: p.z + dz * .39, up: p.up + .1, y: p.y,
    radius: .19, alpha: .56 * (1 - smooth(t)), variant, tip,
  };
  const swirl = seed + phase * 5.4;
  const separation = curling ? smooth((t - .11) / .3) : 0;
  const open = smooth(t * 2.15);
  const forward = tip
    ? .08 * t + .085 * t * Math.sin(10 * t + phase)
    : (1 - Math.exp(-3.05 * age)) * (1.23 - .74 * phase + .065 * Math.cos(12 * phase + seed))
      + open * (.17 * Math.sin(9 * t + swirl) + .062 * Math.sin(14 * t + phase * 12))
      + separation * (.24 * Math.cos(11 * t + phase * 5) + .16);
  const side = tip ? t * .044 * Math.cos(7 * t + phase) : open * .24 * Math.sin(8 * t + swirl) - .33 * separation;
  const rise = tip
    ? .67 * t
    : .11 * age + .49 * age * smooth(age / 1.7)
      + open * (.16 * Math.sin(phase * 13 + age * 3.1 + seed) + .15 * Math.cos(swirl + age * 2.4))
      + separation * (.19 * Math.sin(11 * t + phase * 5) - .16);
  const radius = tip
    ? .025 + t * .062
    : .04 + (1 - Math.exp(-1.7 * age)) * (.19 + .058 * Math.sin(15 * phase + seed)) + .11 * t;
  const alpha = tip
    ? .59 * (1 - smooth(t))
    : (.57 + .09 * Math.sin(phase * 13)) * (1 - smooth((t - .2) / .8)) * (1 - .47 * phase);
  return { x: p.x + dx * forward - dz * side, z: p.z + dz * forward + dx * side, up: p.up + rise,
    y: p.y, radius: curling ? radius * .59 : radius, alpha: curling ? alpha * separation * .64 : alpha, variant, tip };
}

export class OfficeSmokeFlow {
  private readonly sources = new WeakMap<object, Emitter>();
  private particles: Particle[] = [];
  get active() { return this.particles.length > 0; }

  /** 같은 사람의 박자를 유지하되 모금마다 소용돌이의 방향을 조금 바꾼다. */
  begin(owner: object, now: number) {
    this.sources.set(owner, { tip: this.sources.get(owner)?.tip ?? now, next: now, start: now, seed: (now * 1.31) % 6.28 });
  }

  sample(owner: object, at: SmokeSource, now: number, reduced: boolean) {
    let one = this.sources.get(owner);
    if (!one) {
      if (reduced) return;
      one = { tip: now, next: Infinity, start: now, seed: 0 };
      this.sources.set(owner, one);
    }
    // 낮은 프레임률에서도 입김의 간격을 유지한다. 절전·순간 이동 뒤에는 건너뛴 연기를 만들지 않는다.
    const before = one.at, dt = now - (one.last ?? now);
    const follow = before && dt > 0 && dt <= .22 && before.dir === at.dir && before.turn === at.turn
      && Math.hypot(before.x - at.x, before.z - at.z) <= 1.5;
    const position = (time: number) => {
      if (!follow) return at;
      const k = clamp((now - time) / dt);
      return { ...at, x: at.x + k * (before.x - at.x), y: at.y + k * (before.y - at.y), z: at.z + k * (before.z - at.z) };
    };
    if (!follow) {
      one.next = Math.max(now, one.next);
      one.tip = Math.max(now, one.tip);
    }
    while (now >= one.next && one.next < one.start + EXHALE) {
      const phase = (one.next - one.start) / EXHALE;
      this.particles.push(emit(position(one.next), one.next, one.seed, phase, false, reduced));
      one.next = reduced ? Infinity : one.next + GAP;
    }
    if (reduced) one.tip = now;
    while (!reduced && now >= one.tip) {
      this.particles.push(emit(position(one.tip), one.tip, 0, one.tip % 6.28, true, false));
      one.tip += WISP_GAP;
    }
    one.at = at;
    one.last = now;
  }

  advance(now: number, reduced: boolean) {
    let count = 0;
    for (const p of this.particles) {
      if (p.reduced === reduced && now - p.born < p.life) this.particles[count++] = p;
    }
    this.particles.length = count;
  }

  draw(now: number, visible: (x: number, z: number) => boolean, paint: (mark: SmokeMark) => void) {
    for (const p of this.particles) {
      if (!visible(p.x, p.z)) continue;
      const mark = shape(p, now);
      if (mark.alpha >= .012) paint(mark);
      if (!p.tip && !p.reduced && p.phase < .52 && now - p.born > .32) {
        const curl = shape(p, now, true);
        if (curl.alpha >= .012) paint(curl);
      }
    }
  }
}
