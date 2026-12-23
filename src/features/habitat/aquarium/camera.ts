// Tank coordinates stay in [0,1]. Only the camera can go beyond the glass.
export const FAR = .68;
const limit = (z: number, p: number) => {
  const r = Math.min(.5, .5 / z);
  return Math.max(r, Math.min(1-r, p));
};
export class TankCamera {
  zoom = 1;
  x = .5;
  y = .5;
  follow = 0;
  cinema = false;
  labels = false;
  private goal = 1;
  private tx = .5;
  private ty = .5;

  /** 확대 · 이동이 끝나 가만히 있는가. 움직이는 동안에는 화면 주사율대로 그린다. */
  get settled() {
    return this.zoom === this.goal && (this.follow > 0 || Math.abs(this.x-limit(this.zoom,this.tx)) + Math.abs(this.y-limit(this.zoom,this.ty)) < .002);
  }

  reset() {
    this.follow = 0;
    this.goal = 1;
    this.tx = this.ty = .5;
  }

  track(id: number) {
    this.follow = id;
    this.goal = 2.5;
  }

  move(factor: number, u = .5, v = .5) {
    const z = Math.min(4, Math.max(FAR, this.goal * factor));
    const offset = 1 / this.goal - 1 / z;
    this.tx = limit(z, this.tx + (u-.5)*offset);
    this.ty = limit(z, this.ty + (v-.5)*offset);
    this.goal = z;
    this.follow = 0;
  }

  pan(dx: number, dy: number) {
    this.follow = 0;
    this.tx = limit(this.goal, this.tx - dx / this.zoom);
    this.ty = limit(this.goal, this.ty - dy / this.zoom);
  }

  update(dt: number, target?: { x: number; y: number }) {
    if (this.follow && !target) this.reset();
    if (this.follow && target) {
      this.tx = target.x;
      this.ty = target.y;
    }
    const ease = 1 - Math.exp(-Math.max(0, Math.min(dt,.15)) * 12);
    this.zoom += (this.goal - this.zoom) * ease;
    if (Math.abs(this.zoom - this.goal) < .001) this.zoom = this.goal;
    this.x = limit(this.zoom, this.x + (limit(this.goal,this.tx) - this.x) * ease);
    this.y = limit(this.zoom, this.y + (limit(this.goal,this.ty) - this.y) * ease);
  }

  world(u: number, v: number) {
    return { x:(u-.5)/this.zoom + this.x, y:(v-.5)/this.zoom + this.y };
  }
}
