/** 의자와 앉은 사람은 같은 자세를 쓴다. 원래 가구·좌석·충돌 지도는 그대로 둔다. */
import type { OfficeFacing, OfficeSpawn } from '../../../shared/officeLayout.ts';
import { officeHits, officeRoomAt, type OfficeGrid } from './officeGrid.ts';

type Point = Pick<OfficeSpawn, 'x' | 'z'>;
type TrailPoint = Point & { portal?: boolean };
type Shot = {
  start: number; stop: number;
  startAngle: number; endAngle: number;
};
export interface CurlPose extends OfficeSpawn {
  /** 기존 의자의 Y축 회전에 더할 각도(라디안). */
  angle: number;
  lift: number;
  roll: number;
}

// 고정 시간 간격. 충돌로 튕길 때도 이동을 0.08칸 이하로 나눠 얇은 벽을 건너뛰지 않는다.
const HZ = 120, RADIUS = 0.22, REACH = 0.72;
const PUSH = 16, SLIDE = 150, STILL = HZ * 3;
const BASE_SPEED = 2 * 6.2 * HZ / SLIDE, MAX_SPEED = 20;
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
  private readonly trail: TrailPoint[];
  private segmentStart = 0;
  private readonly lead: Point[] = [];
  private source?: OfficeGrid;
  private free!: OfficeGrid;
  private ticks = 0;
  private age = 0;
  private shot?: Shot;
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
  get spinning(): boolean { return !!this.shot && this.age > 0 && this.age < this.shot.stop; }
  get catchable(): boolean { return !!this.shot && this.age >= PUSH && this.age < this.shot.stop + STILL; }
  /** 밀고 나간 뒤의 순간 속도(칸/초). 손잡이를 끌거나 제자리로 돌아갈 때는 충돌을 일으키지 않는다. */
  get velocity(): Point {
    return this.catchable && this.spinning ? { x: this.vx, z: this.vz } : { x: 0, z: 0 };
  }

  launch(driver: OfficeSpawn, strength = 0): void {
    if (!this.towing || !Number.isFinite(driver.x) || !Number.isFinite(driver.z)) return;
    const level = Number.isFinite(strength) ? Math.max(0, Math.min(4, Math.floor(strength))) : 0;
    const [dx, dz] = FORWARD[driver.dir], speed = BASE_SPEED + level * 1.8;
    this.vx = dx * speed;
    this.vz = dz * speed;
    if (this.free && clear(this.free, this.pose, driver)) this.lead.length = 0;
    this.lead.push(at(driver));
    this.spin(0, SLIDE + level * 7, 9 + level);
    this.ticks = 0;
  }

  /** 다른 의자에서 받은 충격 또는 부딪힌 뒤 남은 속도를 곧바로 적용한다. */
  impact(vx: number, vz: number): void {
    const speed = Math.hypot(vx, vz);
    if (this.done || (!this.towing && !this.catchable) || !Number.isFinite(speed)) return;
    const scale = Math.max(1, speed / MAX_SPEED);
    this.vx = vx / scale;
    this.vz = vz / scale;
    const ratio = speed / scale / BASE_SPEED;
    this.lead.length = 0;
    this.spin(PUSH, Math.max(1, Math.min(180, Math.round(SLIDE * ratio))), Math.round(8 * ratio));
    this.bump = Math.min(0.075, 0.04 * ratio);
  }

  private spin(start: number, duration: number, turns: number) {
    const startAngle = this.pose.angle;
    const sense = Math.sign(this.vx || -this.vz);
    this.shot = {
      start, stop: PUSH + duration, startAngle,
      endAngle: (Math.round(startAngle / QUARTER) + sense * turns) * QUARTER,
    };
    this.age = start;
  }

  /** 의자의 원래 자리와 복귀 경로는 유지한다. 다시 밀면 그때부터 대기 시간을 새로 센다. */
  retake(): void {
    if (!this.catchable) return;
    this.shot = undefined;
    this.age = this.vx = this.vz = this.bump = this.pose.lift = this.pose.roll = 0;
  }

  /** 바닥이 끊긴 테라스 문. 되돌아갈 때도 빈 땅을 지나지 않도록 입구와 출구를 한 쌍으로 저장한다. */
  throughDoor(from: Point, to: Point): void {
    if (!this.towing) return;
    const entrance = this.free && clear(this.free, this.pose, from) ? from : this.pose;
    this.trail.push(at(entrance), { ...at(to), portal: true });
    this.segmentStart = this.trail.length - 1;
    this.lead.length = 0;
    this.vx = this.vz = this.pose.roll = 0;
    Object.assign(this.pose, at(to));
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
      } else if (this.age < this.shot.stop + STILL) this.push(this.shot);
      else if (!this.goHome(this.shot)) {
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

  // 문을 통과하자마자 옆으로 꺾으면 의자와 사람 사이에 벽이 걸린다. 그때만 지나온 모서리를 차례로 따라간다.
  private guide(driver: OfficeSpawn): Point {
    const p = this.pose, lead = this.lead;
    if (!lead.length || distance(lead[lead.length - 1], driver) > 0.05) {
      if (lead.length >= 2 && clear(this.free, lead[lead.length - 2], driver)) lead.pop();
      lead.push(at(driver));
    }
    if (!clear(this.free, p, driver)) {
      while (lead.length > 1 && (distance(p, lead[0]) < 0.08 || clear(this.free, p, lead[1]))) lead.shift();
      return lead[0];
    }
    lead.length = 1;
    lead[0] = at(driver);
    const [dx, dz] = FORWARD[driver.dir];
    for (let gap = REACH; gap > 0.01; gap -= 0.12) {
      const goal = { x: driver.x - gap * dx, z: driver.z - gap * dz };
      if (clear(this.free, driver, goal) && clear(this.free, p, goal)) return goal;
    }
    return driver;
  }

  private tow(driver: OfficeSpawn) {
    const p = this.pose, goal = this.guide(driver);
    const ex = goal.x - p.x, ez = goal.z - p.z;
    this.vx += (400 * ex - 40 * this.vx) / HZ;
    this.vz += (400 * ez - 40 * this.vz) / HZ;
    // 최고 속도 버프를 받은 사람(초당 약 13.4칸)도 놓치지 않게 따라간다.
    const scale = 1 / Math.max(1, Math.hypot(this.vx, this.vz) / 15);
    this.vx = Math.abs(this.vx) < 0.001 ? 0 : this.vx * scale;
    this.vz = Math.abs(this.vz) < 0.001 ? 0 : this.vz * scale;
    this.pull(this.vx / HZ, this.vz / HZ);
    p.roll = -this.vx * 0.007;
  }

  private pull(dx: number, dz: number) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let i = 0; i < steps; i++) this.move(dx / steps, dz / steps, false);
  }

  /** 빠르게 문을 나가며 밀어도 방금 지나온 꺾임을 거쳐 발사자의 좌표까지 간다. */
  private windUp(t: number) {
    const lead = this.lead, p = this.pose;
    const to = lead[lead.length - 1];
    if (!to) return;
    if (t === 1 && officeRoomAt(this.free, Math.floor(to.x), Math.floor(to.z)) < 0) {
      lead.length = 0;
      return;
    }
    let length = distance(p, lead[0]);
    for (let i = 1; i < lead.length; i++) length += distance(lead[i - 1], lead[i]);
    // t² 가속 곡선의 이번 걸음만큼 남은 거리를 이동한다.
    let left = length * (2 * t - 1) / (PUSH ** 2 - (t - 1) ** 2);
    while (lead.length) {
      const next = lead[0], d = distance(p, next);
      const f = d <= left || t === PUSH ? 1 : left / d;
      this.pull((next.x - p.x) * f, (next.z - p.z) * f);
      if (f < 1) return;
      left -= d;
      lead.shift();
    }
  }

  private push(shot: Shot) {
    const t = ++this.age, p = this.pose;
    if (t <= PUSH) {
      this.windUp(t);
    } else if (t <= shot.stop) {
      // 감속 구간의 평균 속도로 이동한다. 반사된 축은 그다음 작은 걸음부터 바로 방향이 바뀐다.
      const left = shot.stop - t + 1;
      const steps = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vz) / HZ / 0.08));
      const stride = (1 - 0.5 / left) / HZ / steps;
      for (let i = 0; i < steps; i++) this.move(this.vx * stride, this.vz * stride, true);
      this.vx *= (left - 1) / left;
      this.vz *= (left - 1) / left;
    }
    const u = Math.min(1, (t - shot.start) / (shot.stop - shot.start));
    p.angle = shot.startAngle + (shot.endAngle - shot.startAngle) * u * (2 - u);
    p.lift = t <= PUSH ? 0.045 * Math.sin(Math.PI * t / PUSH) : this.bump;
    p.roll = 0.1 * (1 - u) * Math.sin(p.angle + 0.3);
    this.bump = this.bump < 0.001 ? 0 : this.bump * 0.78;
    if (t === shot.stop + STILL) {
      for (let i = 1; i < this.trail.length; i++) {
        if (!this.trail[i].portal) this.backLength += distance(this.trail[i - 1], this.trail[i]);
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
    const path = this.trail, a = path.length >= this.segmentStart + 2 ? path[path.length - 2] : undefined;
    const tail = path[path.length - 1];
    if (a && ((a.x === tail.x && tail.x === p.x) || (a.z === tail.z && tail.z === p.z)
      || (distance(a, p) < 1 && clear(this.free, a, p)))) {
      tail.x = p.x; tail.z = p.z;
      return;
    }
    for (let i = this.segmentStart; i < path.length - 2; i++) {
      if (distance(path[i], p) < 0.5 && clear(this.free, path[i], p)) {
        path.length = i + 1;
        break;
      }
    }
    path.push(at(p));
  }

  private goHome(shot: Shot) {
    const t = ++this.age - shot.stop - STILL, p = this.pose;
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
      left -= d;
      this.trail.pop();
      const point = next.portal ? this.trail.pop()! : next;
      p.x = point.x; p.z = point.z;
    }
    const whole = Math.round(shot.endAngle / (4 * QUARTER)) * 4 * QUARTER;
    p.angle = shot.endAngle + (whole - shot.endAngle) * u;
    p.roll = p.lift = 0;
    return true;
  }
}
