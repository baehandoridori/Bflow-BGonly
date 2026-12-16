import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { officeSameRoom } from './officeGrid.ts';
import type { OfficeSeat } from './officeFurniture.ts';
import type { OfficePlayPerson, OfficePose } from './officePlayTypes.ts';
import { CurlChair } from './officeCurling.ts';

type Deed = Extract<OfficeLiveDeed, { k: 'j' }>;
type Point = { x: number; z: number; dir: OfficeFacing };
type Ride = { target: string; seat: OfficeSeat; chair: CurlChair; age: number };
type World = {
  me: () => string;
  drivers: () => OfficePlayPerson[];
  seats: () => readonly OfficeSeat[];
  riders: () => Map<string, string>;
  grid: () => OfficeGrid;
  draw: (seat: string, pose: CurlChair['pose'] | null) => void;
  send: (deed: Deed) => void;
};

const distance = (a: Pick<Point, 'x' | 'z'>, b: Pick<Point, 'x' | 'z'>) => Math.hypot(a.x - b.x, a.z - b.z);

/** 자리에 앉은 모습만 잠시 움직인다. 이동 중에는 이미 받는 걸음을 사용하고 잡기·밀기·취소만 방송한다. */
export class OfficeChairGame {
  private readonly world: World;
  private rides = new Map<string, Ride>();
  constructor(world: World) { this.world = world; }

  private heldBy(user: string) {
    for (const [driver, ride] of this.rides) if (ride.target === user) return driver;
    return null;
  }
  get towing() { return this.rides.get(this.world.me())?.chair.towing ?? false; }
  get active() { return this.rides.size > 0; }
  spins() {
    return [...this.rides.values()].flatMap(({ chair }) => chair.spinning ? [chair.pose] : []);
  }
  pose(user: string): OfficePose | null {
    for (const ride of this.rides.values()) if (ride.target === user) {
      const { x, z, dir, lift, roll } = ride.chair.pose;
      return { x, z, dir, lift, roll, moving: false, walkT: 0 };
    }
    return null;
  }

  nearest(origin: Point, reach: number) {
    if (this.rides.has(this.world.me())) return null;
    let found: string | null = null;
    const seats = this.world.seats();
    for (const [user, id] of this.world.riders()) {
      if (user === this.world.me() || this.heldBy(user)) continue;
      const seat = seats.find(s => s.id === id);
      if (!seat || seat.open) continue;
      const far = distance(origin, seat);
      if (far <= reach && officeSameRoom(this.world.grid(), origin, seat)) {
        found = user;
        reach = far;
      }
    }
    return found;
  }

  private end(by: string) {
    const ride = this.rides.get(by);
    if (!ride) return;
    this.world.draw(ride.seat.id, null);
    this.rides.delete(by);
  }
  clear() { for (const by of this.rides.keys()) this.end(by); }
  cancel() {
    const by = this.world.me(), ride = this.rides.get(by);
    if (!ride?.chair.towing) return;
    this.end(by);
    this.world.send({ v: 1, k: 'j', a: 'drop', to: ride.target });
  }
  interact(target: string | null, driver: Point) {
    const by = this.world.me(), ride = this.rides.get(by);
    if (!ride?.chair.towing && !target) return false;
    const deed: Deed = ride?.chair.towing
      ? { v: 1, k: 'j', a: 'push', to: ride.target, x: Math.round(driver.x * 100) / 100, z: Math.round(driver.z * 100) / 100, d: driver.dir }
      : { v: 1, k: 'j', a: 'tow', to: target! };
    if (!this.apply(by, deed)) return false;
    this.world.send(deed);
    return true;
  }
  apply(by: string, deed: Deed) {
    const previous = this.rides.get(by);
    if (deed.a === 'drop') {
      if (previous?.target !== deed.to || !previous.chair.towing) return false;
      this.end(by);
      return true;
    }
    const driver = this.world.drivers().find(p => p.u === by);
    if (!driver?.plays || driver.seated || by === deed.to) return false;
    const seatId = this.world.riders().get(deed.to);
    const seat = this.world.seats().find(s => s.id === seatId);
    if (!seat || seat.open) return false;
    if (deed.a === 'push') {
      // 이미 끌고 있던 본인만 밀 수 있다. 지연이 있어도 보낸 출발점을 기준으로 맞춘다.
      if (!previous?.chair.towing || previous.target !== deed.to || seatId !== previous.seat.id || distance(driver, deed) > 2.5) return false;
      previous.chair.launch({ x: deed.x, z: deed.z, dir: deed.d });
      return true;
    }
    if (previous || distance(driver, seat) > 2.1 || !officeSameRoom(this.world.grid(), driver, seat)) return false;
    const other = this.heldBy(deed.to);
    if (other !== null) {
      // 동시에 잡았을 때 두 화면 모두 같은 한 사람을 고른다.
      const taken = this.rides.get(other)!;
      if (!taken.chair.towing || taken.age > .5 || other <= by) return false;
      this.end(other);
    }
    this.rides.set(by, { seat, target: deed.to, age: 0, chair: new CurlChair({ x: seat.x, z: seat.z, dir: seat.face ?? 'D' }) });
    return true;
  }
  step(dt: number, reduce: boolean) {
    if (!this.active) return false;
    const drivers = this.world.drivers(), riders = this.world.riders(), seats = this.world.seats(), grid = this.world.grid();
    for (const [by, ride] of this.rides) {
      const { chair, target, seat } = ride;
      const driver = drivers.find(p => p.u === by);
      const home = seats.find(s => s.id === seat.id);
      ride.age += dt;
      if (!driver?.plays || driver.seated || riders.get(target) !== seat.id || !home ||
          home.x !== seat.x || home.z !== seat.z || home.face !== seat.face ||
          (chair.towing && (ride.age > 30 || !officeSameRoom(grid, seat, driver))) ||
          !chair.step(dt, grid, driver, reduce)) {
        this.end(by);
        continue;
      }
      this.world.draw(seat.id, chair.pose);
    }
    return true;
  }
}
