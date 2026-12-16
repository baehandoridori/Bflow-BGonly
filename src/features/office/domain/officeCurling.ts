/** 의자와 앉은 사람은 같은 자세를 쓴다. 원래 가구·좌석·충돌 지도는 그대로 둔다. */
import type { OfficeFacing, OfficeSpawn } from '../../../shared/officeLayout.ts';
import { officeHits, officeRoomAt, type OfficeGrid } from './officeGrid.ts';

type Point = Pick<OfficeSpawn, 'x' | 'z'>;
export interface CurlPose extends OfficeSpawn {
  /** 기존 의자의 Y축 회전에 더할 각도(라디안). */
  angle: number;
  lift: number;
  roll: number;
}

// 고정 시간 간격. 가장 빠를 때도 한 번에 0.09칸 미만이라 얇은 벽을 건너뛰지 않는다.
const HZ = 120, RADIUS = 0.22, REACH = 0.72;
const PUSH = 16, SLIDE = 150, STILL = HZ * 3, DISTANCE = 6.2;
const SPIN_END = PUSH + SLIDE, RETURN = SPIN_END + STILL;
const QUARTER = Math.PI / 2;
const FACES: OfficeFacing[] = ['D', 'R', 'U', 'L'];
const FORWARD = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] } as const;
const at = ({ x, z }: Point): Point => ({ x, z });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const ease = (u: number) => u * u * (3 - 2 * u);

/** 구간 중점마다 양 끝까지 덮은 몸으로 검사한다. 대각선으로 되돌아올 때 가구 모서리를 자르지 않는다. */
function clear(grid: OfficeGrid, a: Point, b: Point): boolean {
  const span = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
  const n = Math.max(1, Math.ceil(span / 0.08));
  for (let i = 0.5; i < n; i++) {
    if (officeHits(grid, a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, RADIUS + span / (2 * n))) return false;
  }
  return true;
}

export class CurlChair {
  readonly pose: CurlPose;
  private readonly home: OfficeSpawn;
  private readonly trail: Point[];
  private source?: OfficeGrid;
  private free!: OfficeGrid;
  private ticks = 0;
  private age = 0;
  private shot?: { from: Point; to: Point; spin: number };
  private vx = 0;
  private vz = 0;
  private bump = 0;
  private backLength = 0;
  private backTicks = 0;
  private done = false;

  constructor({ x, z, dir }: OfficeSpawn) {
    this.home = { x, z, dir };
    this.pose = { x, z, dir, angle: 0, lift: 0, roll: 0 };
    this.trail = [{ x, z }];
  }

  get towing(): boolean { return !this.shot; }
  get spinning(): boolean { return !!this.shot && this.age > 0 && this.age < SPIN_END; }

  launch(driver: OfficeSpawn): void {
    if (!this.towing || !Number.isFinite(driver.x) || !Number.isFinite(driver.z)) return;
    [this.vx, this.vz] = FORWARD[driver.dir];
    this.shot = { from: at(this.pose), to: at(driver), spin: this.vx || -this.vz };
    this.ticks = 0;
  }

  /** 초 단위. false면 처음 자리와 각도로 복귀를 마쳤다. */
  step(dt: number, grid: OfficeGrid, driver: OfficeSpawn, reduce: boolean): boolean {
    if (this.done) return false;
    if (!(dt > 0) || !Number.isFinite(dt)) return true;
    if (this.source !== grid) {
      this.source = grid;
      // 좌석의 중심과 일치하는 원래 의자 한 개만 빼고 책상과 옆 의자는 그대로 둔다.
      const i = grid.solids.findIndex(s =>
        Math.abs(s.x0 + s.x1 - 2 * this.home.x) < 1e-6 && Math.abs(s.z0 + s.z1 - 2 * this.home.z) < 1e-6
        && s.x1 - s.x0 <= 1 && s.z1 - s.z0 <= 1);
      this.free = i < 0 ? grid : { ...grid, solids: grid.solids.filter((_, j) => j !== i) };
    }
    this.ticks += dt * HZ;
    while (this.ticks >= 1 - 1e-8) {
      this.ticks -= 1;
      if (!this.shot) {
        this.tow(driver);
        if (!this.vx && !this.vz) { this.ticks %= 1; break; }
      } else if (this.age < RETURN) this.push(this.shot);
      else if (!this.goHome(this.shot.spin)) {
        this.done = true;
        Object.assign(this.pose, this.home, { angle: 0, lift: 0, roll: 0 });
        return false;
      }
    }
    if (reduce) this.pose.angle = this.pose.lift = this.pose.roll = 0;
    const facing = FACES.indexOf(this.home.dir) + Math.round(this.pose.angle / QUARTER);
    this.pose.dir = FACES[(facing % 4 + 4) % 4];
    return true;
  }

  private tow(driver: OfficeSpawn) {
    const [dx, dz] = FORWARD[driver.dir], p = this.pose;
    // 좁은 곳에서는 줄을 짧게 잡는다. 처음 집거나 방향을 바꿔도 한 프레임에 끌어오지 않는다.
    let gap = REACH;
    while (gap > 0 && officeHits(this.free, driver.x - gap * dx, driver.z - gap * dz, RADIUS)) gap = Math.max(0, gap - 0.12);
    const ex = driver.x - gap * dx - p.x, ez = driver.z - gap * dz - p.z;
    this.vx += (400 * ex - 40 * this.vx) / HZ;
    this.vz += (400 * ez - 40 * this.vz) / HZ;
    const scale = 1 / Math.max(1, Math.hypot(this.vx, this.vz) / 10);
    this.vx = Math.abs(this.vx) < 0.001 ? 0 : this.vx * scale;
    this.vz = Math.abs(this.vz) < 0.001 ? 0 : this.vz * scale;
    this.move(this.vx / HZ, this.vz / HZ, false);
    p.roll = -this.vx * 0.007;
  }

  private push(shot: { from: Point; to: Point; spin: number }) {
    const t = ++this.age, p = this.pose;
    if (t <= PUSH) {
      // 화면마다 달랐던 끌기 지연을 밀어내는 짧은 구간에서 없앤다. 발사한 사람의 좌표가 기준이다.
      if (t === 1 && officeRoomAt(this.free, Math.floor(shot.to.x), Math.floor(shot.to.z)) < 0) shot.to = shot.from;
      const f = (t / PUSH) ** 2;
      const x = shot.from.x + (shot.to.x - shot.from.x) * f;
      const z = shot.from.z + (shot.to.z - shot.from.z) * f;
      const steps = Math.max(1, Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.08));
      const dx = (x - p.x) / steps, dz = (z - p.z) / steps;
      for (let i = 0; i < steps; i++) this.move(dx, dz, false);
    } else if (t <= SPIN_END) {
      // 일정한 마찰로 속도를 0까지 낮춘다. 각 구간의 평균 속도로 이동하므로 총 거리가 일정하다.
      const stride = DISTANCE / SLIDE * (2 - (2 * (t - PUSH) - 1) / SLIDE);
      this.move(this.vx * stride, this.vz * stride, true);
    }
    const u = Math.min(1, t / SPIN_END);
    p.angle = shot.spin * 9 * QUARTER * u * (2 - u);
    p.lift = t <= PUSH ? 0.045 * Math.sin(Math.PI * t / PUSH) : this.bump;
    p.roll = 0.1 * (1 - u) * Math.sin(p.angle + 0.3);
    this.bump = this.bump < 0.001 ? 0 : this.bump * 0.78;
    if (t === RETURN) {
      this.trail.pop(); // 맨 끝은 지금 서 있는 자리다.
      let prev: Point = p;
      for (let i = this.trail.length - 1; i >= 0; i--) {
        this.backLength += distance(prev, this.trail[i]);
        prev = this.trail[i];
      }
      this.backTicks = Math.ceil(HZ * (0.45 + this.backLength / 9));
    }
  }

  private move(dx: number, dz: number, bounce: boolean) {
    const p = this.pose, ox = p.x, oz = p.z;
    if (dx && !officeHits(this.free, ox + dx, oz, RADIUS)) p.x += dx;
    else if (dx && bounce) { this.vx *= -0.34; this.bump = Math.abs(dx) * 0.55; }
    else if (dx && !this.shot) this.vx = 0;
    if (dz && !officeHits(this.free, p.x, oz + dz, RADIUS)) p.z += dz;
    else if (dz && bounce) { this.vz *= -0.34; this.bump = Math.abs(dz) * 0.55; }
    else if (dz && !this.shot) this.vz = 0;
    if (p.x === ox && p.z === oz) return;
    if (p.x !== ox && p.z !== oz && !clear(this.free, { x: ox, z: oz }, p)) this.remember({ x: p.x, z: oz });
    this.remember(p);
  }

  /** 복귀 경로에는 꼭 필요한 꺾임만 남긴다. 같은 곳을 맴돌면 그 사이의 경로를 지운다. */
  private remember(p: Point) {
    const path = this.trail, a = path[path.length - 2], tail = path[path.length - 1];
    if (a && ((a.x === tail.x && tail.x === p.x) || (a.z === tail.z && tail.z === p.z)
      || (distance(a, p) < 1 && clear(this.free, a, p)))) {
      tail.x = p.x; tail.z = p.z;
      return;
    }
    for (let i = 0; i < path.length - 2; i++) {
      if (distance(path[i], p) < 0.5 && clear(this.free, path[i], p)) {
        path.length = i + 1;
        break;
      }
    }
    path.push(at(p));
  }

  private goHome(spin: number) {
    const t = ++this.age - RETURN, p = this.pose;
    if (t >= this.backTicks) return false;
    const u = ease(t / this.backTicks);
    let left = (u - ease((t - 1) / this.backTicks)) * this.backLength;
    while (this.trail.length && left > 0) {
      const next = this.trail[this.trail.length - 1], d = distance(p, next);
      if (d > left) {
        p.x += (next.x - p.x) * left / d;
        p.z += (next.z - p.z) * left / d;
        break;
      }
      p.x = next.x; p.z = next.z;
      left -= d;
      this.trail.pop();
    }
    p.angle = spin * QUARTER * (9 - u);
    p.roll = p.lift = 0;
    return true;
  }
}
