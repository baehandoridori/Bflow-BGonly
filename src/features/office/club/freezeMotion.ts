import { officeSegmentHits, type OfficeGrid } from '../domain/officeGrid.ts';
import { OFFICE_RUN_SPEED, OFFICE_WALK_SPEED } from '../domain/officeMove.ts';
import { body, distance, isIndoor, RUN, type Body, type Player } from './freezeGame.ts';

type LiveWalk = Omit<Body,'index'> & {seated:boolean};

/** 보이는 위치와 발걸음만 갱신한다. 판정에 쓰는 Player는 방장이 받은 그대로 둔다. */
export class FreezeMotion {
  private x: number;
  private z: number;
  private at: number;
  private speed = OFFICE_WALK_SPEED;

  constructor(p: Player, now: number) {
    this.x = p.x; this.z = p.z; this.at = now;
  }

  draw(grid: OfficeGrid, v: Body, p: Player, now: number, dt: number, live?: LiveWalk) {
    // 얼음·잡힘·들기·던지기에는 중간 걷기를 만들지 않는다. 창이 가려졌다 돌아와도 즉시 복귀한다.
    if (p.status !== RUN || dt > .45 || distance(v,p) > 4) {
      this.x = p.x; this.z = p.z; this.at = now;
      Object.assign(v, body(p.index,p));
      return;
    }
    // 사무실 이동은 이미 키 입력·목적지로 매 프레임 계산한다. 같은 실내의 가까운 걸음만 사용한다.
    const moving = p.moving && live?.moving && !live.seated && distance(live,p) < 2.8
      && isIndoor(grid,live) && !officeSegmentHits(grid,p.x,p.z,live.x,live.z);
    const to = moving ? live : p;
    // 연습 상대와 미리보기 등 별도 이동이 없으면 최근 두 경기 좌표의 속도로 다음 좌표까지 걷는다.
    // 다음 소식이 늦어져도 마지막으로 확인한 자리 너머로 뛰지 않는다.
    if (p.x !== this.x || p.z !== this.z) {
      const seconds = Math.min(.45, Math.max(.18, (now-this.at)/1000));
      this.speed = Math.min(OFFICE_RUN_SPEED, Math.max(1, Math.hypot(p.x-this.x,p.z-this.z)/seconds));
      this.x = p.x; this.z = p.z; this.at = now;
    }
    const gap = distance(v,to);
    const settle = moving ? .055 : p.moving ? .28 : .09;
    const step = Math.max(this.speed*dt, gap*(1-Math.exp(-dt/settle)));
    const part = gap < .005 ? 1 : Math.min(1,step/gap);
    const x = v.x + (to.x-v.x)*part, z = v.z + (to.z-v.z)*part;
    if (gap > 0 && (!isIndoor(grid,{x,z}) || officeSegmentHits(grid,v.x,v.z,x,z))) {
      // 방향 전환 사이에 장애물이 있으면 벽을 뚫고 걷는 대신 확인된 위치에서 다시 시작한다.
      Object.assign(v, body(p.index,p));
      return;
    }
    v.x=x; v.z=z; v.dir=to.dir;
    // 연속된 두 걸음 사이의 몇 프레임 동안 발이 매번 첫 장으로 돌아가지 않게 한다.
    v.moving = gap > .005 || (p.moving && now-this.at < 500);
    v.walkT = v.moving ? v.walkT + gap*part/OFFICE_WALK_SPEED : 0;
  }
}
