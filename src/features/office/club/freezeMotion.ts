import { officeSegmentHits, type OfficeGrid } from '../domain/officeGrid.ts';
import { OFFICE_RUN_SPEED, OFFICE_WALK_SPEED, officeFacingFrom } from '../domain/officeMove.ts';
import { findOfficePath } from '../domain/officePath.ts';
import { body, distance, isIndoor, RUN, type Body, type Player, type Point } from './freezeGame.ts';

export type LiveWalk = Omit<Body,'index'> & {seated:boolean};

/** 게임 소식의 자리가 이만큼(칸) 안에서 걸음의 자취와 만나면 같은 사람의 조금 전 자리로 본다. */
const NEAR = 1.1;
/** 자취를 남겨 두는 시간(ms). 게임 소식은 걷는 사람 → 방장 → 모두로 두 번 건너와 1초 넘게 묵은 자리일 수 있다. */
const TRAIL = 1800;
/** 자취와 어긋난 소식만 이만큼(ms) 이어지면 걸음을 버리고, 버린 뒤 이만큼은 다시 믿지 않는다(둘 사이를 왔다 갔다 하지 않게). */
const DOUBT = 700, COOL = 2000;

/**
 * 사무실의 걷기 소식으로 매 장 계산한 자리(live)를 써도 되는지 가린다(v1.175.0). 게임 소식의 자리는 늘 늦다 — 달리면(초당 6.3칸) 3칸 넘게
 * 뒤처지므로 '두 자리가 가까운가'로 가리면 달리는 사람마다 늦은 자리로 끌려가 순간이동했다. 대신 **게임 소식의 자리가 live 가 지나온 자취 위에
 * 있는가**를 본다: 맞으면 같은 걸음의 앞선 모습이고, 아니면(걷기 소식이 끊겼다 · 다른 자리다) 게임 소식의 자리로 돌아간다.
 */
export class FreezeFollow {
  private trail: Array<Point & { at: number }> = [];
  private trusted = false;
  private nearAt = 0;
  private coolUntil = 0;
  private last: Point | null = null;

  /** 얼거나 들려 옮겨졌다: 앞의 자취로 뒤의 걸음을 믿지 않는다. */
  reset(): void { this.trail = []; this.trusted = false; this.last = null; this.coolUntil = 0; }

  /** told 는 게임 소식이 알린 자리. 믿을 수 있으면 live 를, 아니면 null 을 준다. */
  pick(grid: OfficeGrid, told: Point, live: LiveWalk | undefined, now: number): LiveWalk | null {
    if (!live || live.seated || !isIndoor(grid, live)) { this.trail = []; this.trusted = false; return null; }
    const end = this.trail[this.trail.length - 1];
    if (!end || distance(end, live) > .05) this.trail.push({ x: live.x, z: live.z, at: now });
    else end.at = now;
    while (this.trail.length > 1 && now - this.trail[0].at > TRAIL) this.trail.shift();
    if (!this.trusted && now < this.coolUntil) return null;
    if (!this.trusted || !this.last || this.last.x !== told.x || this.last.z !== told.z) {
      this.last = { x: told.x, z: told.z };
      const near = this.trail.reduce((a, b) => (distance(a, told) <= distance(b, told) ? a : b));
      if (distance(near, told) <= NEAR && !officeSegmentHits(grid, told.x, told.z, near.x, near.z)) { this.trusted = true; this.nearAt = now; }
      else if (this.trusted && now - this.nearAt > DOUBT) { this.trusted = false; this.coolUntil = now + COOL; }
    }
    return this.trusted ? live : null;
  }
}

/** 보이는 위치와 발걸음만 갱신한다. 판정에 쓰는 Player는 방장이 정한 그대로 둔다. */
export class FreezeMotion {
  private x: number;
  private z: number;
  private at: number;
  private speed = OFFICE_WALK_SPEED;
  private readonly follow = new FreezeFollow();
  /** 걸음(live)을 따르는 동안: 그린 자리와 걸음의 남은 차이. 게임 소식을 따르는 동안에는 null. */
  private off: Point | null = null;
  /** 게임 소식을 따르는 동안 가구를 돌아가는 길(거칠 자리들, 마지막은 소식의 자리). 곧게 갈 수 있으면 비어 있다. */
  private route: Point[] = [];

  constructor(p: Player, now: number) {
    this.x = p.x; this.z = p.z; this.at = now;
  }

  private snap(v: Body, p: Player, now: number): void {
    this.x = p.x; this.z = p.z; this.at = now;
    this.off = null; this.route = [];
    Object.assign(v, body(p.index,p));
  }

  /** roaming: 스스로 걷는 사람인가(뛰는 도망자 · 술래, 기믹이 있는 판의 유령 — freezeGame.ts 의 roams). */
  draw(grid: OfficeGrid, v: Body, p: Player, now: number, dt: number, live?: LiveWalk, roaming = p.status === RUN) {
    // 얼음·잡힘·들기·던지기에는 중간 걷기를 만들지 않는다. 창이 가려졌다 돌아와도 즉시 복귀한다.
    if (!roaming || dt > .45) {
      this.follow.reset();
      this.snap(v, p, now);
      return;
    }
    // 사무실 이동은 이미 키 입력·목적지로 매 프레임 계산한다. 멈춘 것도 그 걸음이 먼저 안다.
    const real = this.follow.pick(grid, p, live, now);
    if (real) { this.stride(grid, v, p, now, dt, real); return; }
    this.off = null;
    // 연습 상대와 미리보기 등 별도 이동이 없으면 최근 두 경기 좌표의 속도로 다음 좌표까지 걷는다.
    // 다음 소식이 늦어져도 마지막으로 확인한 자리 너머로 뛰지 않는다.
    if (distance(v,p) > 4) { this.snap(v,p,now); return; }
    if (p.x !== this.x || p.z !== this.z) {
      const seconds = Math.min(.45, Math.max(.18, (now-this.at)/1000));
      let far = Math.hypot(p.x-this.x,p.z-this.z);
      this.route = [];
      if (officeSegmentHits(grid,v.x,v.z,p.x,p.z)) {
        // 사이에 가구 모서리가 있으면 뚫지도 순간이동하지도 않고 돌아간다. 돌아갈 길이 너무 멀면 확인된 위치에서 다시 시작한다.
        const path = [...findOfficePath(grid,v.x,v.z,Math.floor(p.x),Math.floor(p.z)) ?? [], { x:p.x, z:p.z }];
        let length = 0, from: Point = v;
        for (const at of path) { length += distance(from,at); from = at; }
        if (path.length < 2 || length > 3.4) { this.snap(v,p,now); return; }
        this.route = path; far = Math.max(far,length);
      }
      this.speed = Math.min(OFFICE_RUN_SPEED * (this.route.length ? 1.4 : 1), Math.max(1, far/seconds));
      this.x = p.x; this.z = p.z; this.at = now;
    }
    const walked = this.route.length ? this.detour(v, dt) : this.straight(v, p, dt);
    // 연속된 두 걸음 사이의 몇 프레임 동안 발이 매번 첫 장으로 돌아가지 않게 한다.
    v.moving = walked > .005 || (p.moving && now-this.at < 500);
    v.walkT = v.moving ? v.walkT + walked/OFFICE_WALK_SPEED : 0;
  }

  /** 걸음을 그대로 그린다. 게임 소식의 자리에서 넘어올 때 생긴 차이는 잠깐에 걸쳐 없앤다. */
  private stride(grid: OfficeGrid, v: Body, p: Player, now: number, dt: number, real: LiveWalk): void {
    const from = this.off ?? (distance(v,real) > 4 ? { x:0, z:0 } : { x:v.x-real.x, z:v.z-real.z });
    const keep = Math.exp(-dt/.1), off = { x:from.x*keep, z:from.z*keep };
    // 남은 차이 때문에 가구 위에 그려지면 차이를 버린다(걸음 자체는 가구를 지나지 않는다).
    if (Math.hypot(off.x,off.z) < .005 || !isIndoor(grid,{ x:real.x+off.x, z:real.z+off.z })) off.x = off.z = 0;
    this.off = off; this.route = [];
    this.x = p.x; this.z = p.z; this.at = now;
    v.x = real.x+off.x; v.z = real.z+off.z; v.dir = real.dir;
    v.moving = real.moving || Math.hypot(off.x,off.z) > .03;
    v.walkT = !v.moving ? 0 : real.moving ? real.walkT : v.walkT+dt;
  }

  private straight(v: Body, p: Player, dt: number): number {
    const gap = distance(v,p), settle = p.moving ? .28 : .09;
    const step = Math.max(this.speed*dt, gap*(1-Math.exp(-dt/settle)));
    const part = gap < .005 ? 1 : Math.min(1,step/gap);
    v.x += (p.x-v.x)*part; v.z += (p.z-v.z)*part; v.dir = p.dir;
    return gap*part;
  }

  private detour(v: Body, dt: number): number {
    let left = this.speed*dt, walked = 0;
    while (left > 1e-6 && this.route.length) {
      const to = this.route[0], gap = distance(v,to), step = Math.min(gap,left);
      if (gap > 1e-6) {
        v.dir = officeFacingFrom(to.x-v.x,to.z-v.z);
        v.x += (to.x-v.x)*step/gap; v.z += (to.z-v.z)*step/gap;
      }
      if (step >= gap-1e-6) { v.x = to.x; v.z = to.z; this.route.shift(); }
      walked += step; left -= step;
    }
    return walked;
  }
}
