import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import type { OfficeSpawn } from '../../../shared/officeLayout.ts';
import { officeHits, officeRoomAt, officeSameRoom, type OfficeGrid } from './officeGrid.ts';
import type { OfficeSeat } from './officeFurniture.ts';
import type { OfficePlayPerson, OfficePose } from './officePlayTypes.ts';
import { officePortalWay, type OfficePortal, type OfficePortalWay } from './officeSpaces.ts';
import { CurlChair } from './officeCurling.ts';

type Deed = Extract<OfficeLiveDeed, { k: 'j' }>;
type Point = Pick<OfficeSpawn, 'x' | 'z'>;
type Ride = {
  by: string; seat: OfficeSeat; chair: CurlChair; age: number; last: Point;
  hit: Set<string>;
};
type World = {
  me: () => string;
  drivers: () => OfficePlayPerson[];
  seats: () => readonly OfficeSeat[];
  riders: () => Map<string, string>;
  grid: () => OfficeGrid;
  ways: () => readonly OfficePortal[];
  strength: () => number;
  knock: (by: string, who: string, vx: number, vz: number) => boolean;
  draw: (seat: string, pose: CurlChair['pose'] | null) => void;
  send: (deed: Deed) => void;
};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const room = (grid: OfficeGrid, p: Point) => officeRoomAt(grid, Math.floor(p.x), Math.floor(p.z));
const TICK = 1 / 120;
const at = ({ x, z }: Point) => ({ x, z });
const freshChair = (seat: OfficeSeat) => new CurlChair({ x: seat.x, z: seat.z, dir: seat.face ?? 'D' });

/** 탑승자별로 의자를 보관한다. 한 번의 밀기로 여러 의자가 굴러도 끄는 사람의 손은 하나만 쓴다. */
export class OfficeChairGame {
  private readonly world: World;
  private readonly rides = new Map<string, Ride>();
  private readonly maps = new Map<'tow' | 'slide', { source: OfficeGrid; ids: string; grid: OfficeGrid }>();
  private remaining = 0;
  constructor(world: World) { this.world = world; }

  private held(by: string) {
    for (const [id, ride] of this.rides) if (ride.by === by && ride.chair.towing) return id;
    return null;
  }
  get towing() { return this.held(this.world.me()) !== null; }
  get active() { return this.rides.size > 0; }
  poses() { return Array.from(this.rides.values(), ride => ride.chair.pose); }
  spins() {
    return [...this.rides.values()].flatMap(({ chair }) => chair.spinning
      ? [{ ...chair.pose, speed: Math.hypot(chair.velocity.x, chair.velocity.z) }] : []);
  }
  pose(user: string): OfficePose | null {
    const ride = this.rides.get(user);
    if (!ride) return null;
    const { x, z, dir, lift, roll } = ride.chair.pose;
    return { x, z, dir, lift, roll, moving: false, walkT: 0 };
  }

  /** 닿는 가장 가까운 의자의 주인. riders 를 주면 그 사람들 가운데서 고른다(장난을 받지 않아 끌 수 없는 사람을 안내할 때 — 규칙은 같다). */
  nearest(origin: Point, reach: number, riders = this.world.riders()) {
    if (this.towing) return null;
    let found: string | null = null;
    const seats = this.world.seats();
    for (const [user, id] of riders) {
      const ride = this.rides.get(user);
      if (user === this.world.me() || (ride && !ride.chair.catchable)) continue;
      const seat = seats.find(s => s.id === id);
      if (!seat || seat.open) continue;
      const spot = ride?.chair.pose ?? seat;
      const far = distance(origin, spot);
      if (far <= reach && officeSameRoom(this.world.grid(), origin, spot)) {
        found = user;
        reach = far;
      }
    }
    return found;
  }

  private end(user: string) {
    const ride = this.rides.get(user);
    if (!ride) return;
    this.world.draw(ride.seat.id, null);
    this.rides.delete(user);
    if (!this.active) { this.remaining = 0; this.maps.clear(); }
  }
  clear() { for (const user of this.rides.keys()) this.end(user); }
  cancel() {
    const to = this.held(this.world.me());
    if (!to) return;
    this.end(to);
    this.world.send({ v: 1, k: 'j', a: 'drop', to });
  }
  interact(target: string | null, driver: OfficeSpawn) {
    const by = this.world.me(), held = this.held(by);
    const to = held ?? target;
    if (!to) return false;
    const power = this.world.strength();
    const deed: Deed = held
      ? { v: 1, k: 'j', a: 'push', to, x: Math.round(driver.x * 100) / 100, z: Math.round(driver.z * 100) / 100, d: driver.dir, ...(power ? { power } : {}) }
      : { v: 1, k: 'j', a: 'tow', to };
    if (!this.apply(by, deed)) return false;
    this.world.send(deed);
    return true;
  }

  /** 걸어서 넘는 문은 실제 경로를 따른다. 바닥이 끊긴 테라스만 걷기 소식에서 같은 문을 찾아 건넌다. */
  private crossing(ride: Ride, next: Point) {
    const grid = this.world.grid();
    if (officeSameRoom(grid, ride.last, next)) return;
    let best: OfficePortalWay | undefined, gap = Infinity;
    for (const portal of this.world.ways()) {
      const way = officePortalWay(grid, portal, ride.last);
      if (!way || way.toRoom !== room(grid, next) || distance(way.from, ride.last) > 2.8 || distance(way.to, next) > 2.5) continue;
      const d = distance(way.from, ride.last) + distance(way.to, next);
      if (d < gap) { gap = d; best = way; }
    }
    return best;
  }
  throughDoor(way: OfficePortalWay) {
    const held = this.held(this.world.me());
    if (!held) return;
    const ride = this.rides.get(held)!;
    ride.chair.throughDoor(way.from, way.to);
    ride.last = at(way.to);
  }

  apply(by: string, deed: Deed) {
    const previous = this.rides.get(deed.to);
    if (deed.a === 'drop') {
      if (previous?.by !== by || !previous.chair.towing) return false;
      this.end(deed.to);
      return true;
    }
    const driver = this.world.drivers().find(p => p.u === by);
    if (!driver?.plays || driver.seated || by === deed.to) return false;
    const seatId = this.world.riders().get(deed.to);
    const seat = this.world.seats().find(s => s.id === seatId);
    if (!seat || seat.open || (previous && previous.seat.id !== seatId)) return false;
    if (deed.a === 'push') {
      if (previous?.by !== by || !previous.chair.towing) return false;
      const way = this.crossing(previous, deed);
      if (!way && distance(driver, deed) > 2.5) return false;
      if (way) previous.chair.throughDoor(way.from, way.to);
      previous.chair.launch({ x: deed.x, z: deed.z, dir: deed.d }, deed.power);
      return true;
    }
    const spot = previous?.chair.pose ?? seat;
    if (this.held(by) || distance(driver, spot) > 2.1 || !officeSameRoom(this.world.grid(), driver, spot)) return false;
    if (previous) {
      // 돌아가는 중에는 잡지 않는다. 동시에 잡으면 양쪽에서 같은 사람에게 우선권을 준다.
      if (previous.chair.towing) {
        if (previous.age > .5 || previous.by <= by) return false;
      } else if (!previous.chair.catchable) return false;
      previous.chair.retake();
    }
    this.rides.set(deed.to, { by, seat, age: 0, last: at(driver), chair: previous?.chair ?? freshChair(seat), hit: new Set() });
    return true;
  }

  /** 사람이 탄 업무 의자만 동적 물체로 바꾼다. 빈 의자·소파·고정 가구와 벽은 원래대로 막는다. */
  private rink(grid: OfficeGrid, occupied: Map<string, OfficeSeat>, mode: 'tow' | 'slide'): OfficeGrid {
    // 다시 잡은 의자가 다른 의자의 빈 원래 자리에 걸리지 않게 한다.
    const movable = new Set<string>();
    for (const [id, seat] of occupied) {
      if (mode === 'slide' || this.rides.has(id)) movable.add(seat.x + ',' + seat.z);
    }
    const ids = [...movable].join(';'), prior = this.maps.get(mode);
    if (prior?.source === grid && prior.ids === ids) return prior.grid;
    const solids = grid.solids.filter(s => s.x1 - s.x0 > 1 || s.z1 - s.z0 > 1 ||
      !movable.has((s.x0 + s.x1) / 2 + ',' + (s.z0 + s.z1) / 2));
    const result = { ...grid, solids };
    this.maps.set(mode, { source: grid, ids, grid: result });
    return result;
  }

  /** 접근 중인 두 물체의 법선 속도만 교환한다. 비스듬히 맞으면 옆으로 빗겨 나가고 같은 방향이면 다시 튕기지 않는다. */
  private collide(user: string, ride: Ride, grid: OfficeGrid, occupied: Map<string, OfficeSeat>, drivers: OfficePlayPerson[]) {
    const p = ride.chair.pose, v = ride.chair.velocity;
    if (Math.abs(v.x) + Math.abs(v.z) < .25) return;
    const contact = (q: Point, radius: number, velocity?: Point) => {
      const dx = q.x - p.x, dz = q.z - p.z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius) return;
      const d = Math.hypot(dx, dz);
      if (d > radius || d < 1e-6) return;
      const nx = dx / d, nz = dz / d;
      const closing = (v.x - (velocity?.x ?? 0)) * nx + (v.z - (velocity?.z ?? 0)) * nz;
      if (closing <= .22) return;
      // 서로 다른 방 사이의 얇은 벽도 검사한다. 실제 문이 난 구간만 힘이 넘어간다.
      for (let i = 1; i < 8; i++) {
        if (officeHits(grid, p.x + dx * i / 8, p.z + dz * i / 8, .05)) return;
      }
      return { x: closing * nx, z: closing * nz };
    };
    for (const [id, seat] of occupied) {
      if (user === id) continue;
      const other = this.rides.get(id);
      const w = other?.chair.velocity;
      const force = contact(other?.chair.pose ?? seat, .72, w);
      if (!force) continue;
      if (other && !other.chair.catchable) {
        // 다른 사람이 잡고 있거나 이미 돌아가는 중인 의자의 제어권은 빼앗지 않는다.
        ride.chair.impact(v.x - 1.4 * force.x, v.z - 1.4 * force.z);
      } else {
        const struck = other ?? { by: ride.by, seat, age: 0, last: at(seat), chair: freshChair(seat), hit: ride.hit };
        const ix = force.x * .86, iz = force.z * .86;
        ride.chair.impact(v.x - ix, v.z - iz);
        struck.chair.impact((w?.x ?? 0) + ix, (w?.z ?? 0) + iz);
        if (!other) this.rides.set(id, struck);
      }
      return;
    }
    for (const one of drivers) {
      // 시험용 인물은 관리자 화면에만 있다. 공유되는 의자 경로에 영향을 주지 않게 한다.
      if (one.dummy || !one.plays || one.seated || one.u === ride.by || occupied.has(one.u) || ride.hit.has(one.u)) continue;
      const force = contact(one, .64);
      if (!force || !this.world.knock(ride.by, one.u, force.x * .72, force.z * .72)) continue;
      ride.hit.add(one.u);
      ride.chair.impact(v.x - force.x * .76, v.z - force.z * .76);
      return;
    }
  }

  step(dt: number, reduce: boolean) {
    if (!this.active) return false;
    if (!Number.isFinite(dt) || dt <= 0) return true;
    const drivers = [...this.world.drivers()].sort((a, b) => a.u < b.u ? -1 : a.u > b.u ? 1 : 0);
    const grid = this.world.grid(), seats = new Map(this.world.seats().map(s => [s.id, s]));
    const people = new Map(drivers.map(p => [p.u, p]));
    const occupied = new Map<string, OfficeSeat>();
    for (const [id, seatId] of [...this.world.riders()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
      const seat = seats.get(seatId);
      if (seat && !seat.open) occupied.set(id, seat);
    }
    for (const [id, ride] of this.rides) {
      const { chair, seat } = ride, driver = people.get(ride.by), home = occupied.get(id);
      ride.age += dt;
      if (!driver?.plays || driver.seated || home?.id !== seat.id ||
          home.x !== seat.x || home.z !== seat.z || home.face !== seat.face || (chair.towing && ride.age > 30)) {
        this.end(id);
      } else if (chair.towing && room(grid, driver) >= 0) {
        const way = this.crossing(ride, driver);
        if (way) chair.throughDoor(way.from, way.to);
        ride.last = at(driver);
      }
    }
    if (!this.active) return true;
    const rink = this.rink(grid, occupied, 'slide');
    const tow = this.rink(grid, occupied, 'tow');
    this.remaining += dt;
    // 모든 의자를 같은 시간까지 움직인 뒤 접촉을 계산한다. 화면 주사율이 낮아도 의자 사이를 건너뛰지 않는다.
    while (this.active && this.remaining >= TICK - 1e-9) {
      this.remaining -= TICK;
      for (const [id, { by, chair }] of this.rides) {
        const driver = people.get(by)!;
        if (!chair.step(TICK, chair.towing ? tow : rink, driver, reduce)) this.end(id);
      }
      for (const id of occupied.keys()) {
        const ride = this.rides.get(id);
        if (ride?.chair.spinning) this.collide(id, ride, rink, occupied, drivers);
      }
    }
    for (const { seat, chair } of this.rides.values()) this.world.draw(seat.id, chair.pose);
    return true;
  }
}
