import { Euler, MathUtils, Quaternion, Vector2, Vector3 } from 'three';
import { fitPart, type FurniturePart, type OfficeParts } from '../domain/officeParts.ts';
import { snapOn, type PartAxis as Axis, type PartPreview, type PartSnap } from '../domain/officePartsSnap.ts';
import { partRotation } from './officePartsMesh.ts';

export type PartTool = 'all' | 'move' | 'rotate' | 'resize' | 'face' | 'extrude';
export const axes = ['x', 'y', 'z'] as const;
export const angleField = { x: 'rx', y: 'ry', z: 'rz' } as const;
export const tint = { x: '#ff7176', y: '#7ce39c', z: '#70adff' };
type Basis = Record<Axis, Vector2>;
export type Grip = { kind: 'move' | 'resize' | 'rotate' | 'uniform' | 'face' | 'part' | 'orbit'; axis?: Axis; sign?: 1 | -1 };
const cyclic = { x: ['y','z'], y: ['z','x'], z: ['x','y'] } as const;
const tau = 2 * Math.PI;
const unit = (key: Axis) => new Vector3().setComponent(axes.indexOf(key), 1);

export function partCenter(model: OfficeParts, part: FurniturePart) {
  return new Vector3(part.x + (part.w - model.width) / 2, part.y + part.h / 2, part.z + (part.d - 100) / 2).multiplyScalar(.01);
}

export function rotationSnap(n: number, snap: PartSnap, keys: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) {
  const step = snapOn(snap, keys) ? 15 : 1;
  return Math.round(n / step) * step;
}

/** 고리는 세계 축을 나타낸다. 이미 기울어진 부품도 가리킨 축 둘레로 중심을 고정한 채 돌린다. */
export function turnPart(model: OfficeParts, part: FurniturePart, key: Axis, delta: number, snap: PartSnap,
                         keys: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): PartPreview {
  const angle = rotationSnap(delta, snap, keys);
  let next = part;
  if (angle % 360 !== 0) {
    const q = new Quaternion().setFromAxisAngle(unit(key), MathUtils.degToRad(angle)).multiply(partRotation(part));
    const e = new Euler().setFromQuaternion(q, 'XYZ');
    // 같은 자세의 두 각도 표현 중 입력에 가까운 것을 선택해 Y가 90도를 넘을 때 X/Z가 뒤집히지 않게 한다.
    const dist = (a: number[]) => a.reduce((sum, v, i) => {
      const k = axes[i];
      const target = (part[angleField[k]] ?? 0) + (k === key ? angle : 0);
      return sum + (180 - Math.abs(Math.abs(v - target) % 360 - 180)) ** 2;
    }, 0);
    const direct = [e.x, e.y, e.z].map(MathUtils.radToDeg);
    const alternate = [direct[0] + 180, 180 - direct[1], direct[2] + 180];
    const [rx, ry, rz] = dist(direct) <= dist(alternate) ? direct : alternate;
    next = fitPart(model, { ...part, rx, ry, rz });
  }
  return { part: next, match: snapOn(snap, keys) ? '15°' : keys.shiftKey ? '미세' : null };
}

export function axisDelta(delta: Vector2, axis: Vector2, unitPx: number) {
  return axis.length() < unitPx * .13 ? delta.x / unitPx : delta.dot(axis) / axis.lengthSq();
}

/** 화면에서 타원으로 보이는 고리를 원으로 되돌려 각도를 읽는다. 뒤집힌 시점과 ±180° 경계를 처리한다. */
export function ringDelta(start: Vector2, end: Vector2, origin: Vector2, key: Axis, basis: Basis, unitPx: number) {
  const [a,b] = cyclic[key].map(k => basis[k]);
  const det = a.cross(b);
  if (Math.abs(det) < unitPx * unitPx * .12) return (end.x - start.x) - (end.y - start.y);
  function local(p: Vector2) {
    const v = p.clone().sub(origin);
    return new Vector2(v.cross(b), a.cross(v)).divideScalar(det);
  }
  const x = local(start), y = local(end);
  if (Math.min(x.length(), y.length()) * unitPx < 4) return 0;
  return MathUtils.radToDeg(Math.atan2(x.cross(y), x.dot(y)));
}

const segmentDistance = (p: Vector2, a: Vector2, b: Vector2) => {
  const d = b.clone().sub(a);
  const t = MathUtils.clamp(p.clone().sub(a).dot(d) / (d.lengthSq() || 1), 0, 1);
  return a.distanceTo(p.clone().addScaledVector(d, -t));
};
type Ring = { key: Axis; front: Vector2[]; rear: Vector2[] };
type Arm = { key: Axis; dir: Vector2; end: Vector2; knob: Vector2 };

/** 그린 선과 잡을 수 있는 선은 같은 좌표를 쓴다. 고리 교차점에서는 정면, 축 끝에서는 손잡이가 먼저다. */
export class PartGizmo {
  readonly rings: Ring[] = [];
  readonly arms: Arm[] = [];
  readonly center: Vector2;
  readonly tool: PartTool;
  readonly radius: number;
  constructor(center: Vector2, basis: Basis, local: Basis, eye: Vector3, scale: number, radius: number, mode: PartTool, locked: Axis | null) {
    this.center = center.clone();
    this.radius = radius;
    this.tool = mode;
    if (mode === 'face' || mode === 'extrude') return;
    for (const key of axes) {
      if (locked && key !== locked) continue;
      if (mode === 'all' || mode === 'rotate') {
        const [a, b] = cyclic[key];
        const t0 = Math.atan2(eye[b], eye[a]) - Math.PI / 2;
        const half = (angle: number) => Array.from({length: 49}, (_,i) => {
          const t = angle + Math.PI * i / 48;
          return center.clone().addScaledVector(basis[a], Math.cos(t)*radius/scale).addScaledVector(basis[b], Math.sin(t)*radius/scale);
        });
        this.rings.push({ key, front: half(t0), rear: half(t0 + Math.PI) });
      }
      const dir = basis[key].clone().normalize();
      const end = center.clone().addScaledVector(dir, radius + 26);
      const knob = center.clone().addScaledVector(local[key].clone().normalize(), mode === 'all' ? radius * .55 : radius + 16);
      if (mode !== 'rotate') this.arms.push({ key, dir, end, knob });
    }
  }
  hit(p: Vector2): Grip | undefined {
    const c = this.center;
    if ((this.tool === 'resize' || this.tool === 'all') && p.distanceTo(c) < 9) return {kind:'uniform'};
    for (const {key, knob, end} of this.arms) {
      if (this.tool !== 'move' && knob.distanceTo(p) <= 9) return {kind:'resize',axis:key};
      if (this.tool !== 'resize' && end.distanceTo(p) <= 12) return {kind:'move',axis:key};
    }
    let result: Grip | undefined, best = 7;
    for (const {key, front, rear} of this.rings) for (const path of [front, rear]) {
      for (let i=1;i<path.length;i++) {
        const score = segmentDistance(p, path[i-1], path[i]) + (path === rear ? 1.6 : 0);
        if (score < best) { result = {kind:'rotate',axis:key}; best = score; }
      }
    }
    if (p.distanceTo(c) > 11) for (const {key, end, knob} of this.arms) {
      const score = segmentDistance(p,c,this.tool === 'resize' ? knob : end);
      if (score < best) { result = {kind:this.tool === 'resize' ? 'resize' : 'move',axis:key}; best = score; }
    }
    return result;
  }

  draw(ctx: CanvasRenderingContext2D, hot?: Grip) {
    if (this.tool === 'face' || this.tool === 'extrude') return;
    const c = this.center;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const stroke = (points: Vector2[], color: string, thickness: number) => {
      ctx.beginPath();
      points.forEach(p => ctx.lineTo(p.x,p.y));
      ctx.strokeStyle = '#0a1020a0'; ctx.lineWidth = thickness+2; ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.stroke();
    };
    const active = (kind: Grip['kind'], k: Axis) => hot?.kind === kind && hot.axis === k;
    for (const back of [true,false]) {
      for (const {key,front,rear} of this.rings) {
        const lit = active('rotate',key);
        ctx.globalAlpha = lit ? 1 : back ? .42 : .92;
        ctx.setLineDash(back && !lit ? [3,4] : []);
        stroke(back ? rear : front, lit ? '#fff2a5' : tint[key], lit ? 3.6 : 1.7);
      }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const {key,dir,end,knob} of this.arms) {
      const color = active('move',key) ? '#fff2a5' : tint[key];
      if (this.tool !== 'resize') {
        const length = active('move',key) ? 14 : 11;
        const base = end.clone().addScaledVector(dir,-length);
        stroke([c,base],color,active('move',key)?3.6:2.3);
        ctx.beginPath(); ctx.moveTo(end.x,end.y);
        ctx.lineTo(base.x + dir.y*length/2,base.y - dir.x*length/2);
        ctx.lineTo(base.x - dir.y*length/2,base.y + dir.x*length/2);
        ctx.closePath(); ctx.lineWidth=2;ctx.strokeStyle='#101424cc';ctx.stroke();
        ctx.fillStyle=color;ctx.fill();
        ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const label = end.clone().addScaledVector(dir,10);
        ctx.lineWidth=3;ctx.strokeText(key.toUpperCase(),label.x,label.y);
        ctx.fillText(key.toUpperCase(),label.x,label.y);
      }
      if (this.tool !== 'move' && segmentDistance(knob,c,end)>1) stroke([c,knob],tint[key],1.6);
      else if (this.tool === 'resize') stroke([c,knob],tint[key],2);
    }
    if (this.tool !== 'move') for (const {key,knob} of this.arms) {
      const lit = active('resize',key), r=lit?6:4.5;
      ctx.lineWidth=2;ctx.strokeStyle='#111827';
      ctx.fillStyle=lit?'#fff2a5':tint[key];
      ctx.fillRect(knob.x-r,knob.y-r,r*2,r*2);
      ctx.strokeRect(knob.x-r,knob.y-r,r*2,r*2);
    }
    const uniform = this.tool === 'all' || this.tool === 'resize';
    ctx.beginPath();ctx.arc(c.x,c.y,uniform?6:3,0,tau);
    ctx.fillStyle = hot?.kind==='uniform'?'#fff2a5':'#182134';
    ctx.fill();ctx.strokeStyle='#f9fbff';ctx.lineWidth=2;ctx.stroke();
    ctx.restore();
  }
}
