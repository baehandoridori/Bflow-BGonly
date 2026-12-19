/**
 * 종이비행기 — 종이 한 장이 진짜로 접히는 모양.
 *
 * 종이(가로 1 × 세로 1.4)를 조각으로 나눠 두고, 조각마다 접는 선을 따라 돌린다(조각 안은 휘지 않는다).
 *  1. 위 두 모서리를 가운데 선으로 접는다(코가 뾰족해진다).
 *  2. 가운데 선을 따라 반으로 접어 올린다(책처럼 닫힌다).
 *  3. 날개 선(코에서 꼬리 쪽으로 조금씩 벌어지는 선) 바깥을 젖혀 수평으로 편다.
 * 종이의 좌표(sx: -0.5~0.5, sz: 0(코)~1.4(꼬리))가 그대로 그림 좌표라, 그려 둔 쪽지 그림도 함께 접힌다.
 * 다 접은 비행기는 코가 +z 를 보고, 가운데 접힌 선(용골)이 y=0 에 닿는다.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

const L = 1.4;
/** 꼬리에서 날개 선까지의 너비(용골 깊이). */
const KEEL = 0.13;
/** 반으로 접어 올리는 각(라디안, 수직보다 조금 덜). */
const BETA = 1.42;
/** 날개를 펴는 각(반 접기보다 조금 덜 — 날개 끝이 살짝 들린다). */
const WING = BETA - 0.3;
/** 접어 덮은 모서리가 종이와 겹쳐 깜빡이지 않게 살짝 띄운다. */
const LAYER = 0.006;

interface Piece { pts: Array<[number, number]>; flap: boolean; wing: boolean; side: 1 | -1 }

// 오른쪽 절반의 조각(왼쪽은 sx 를 뒤집는다). 접힌 모서리 조각은 날개 선의 '접기 전 자리'로 다시 나눈다.
const SPLIT = 0.5 * KEEL / L;
const RIGHT: Array<Omit<Piece, 'side'>> = [
  { pts: [[0, 0], [0.5, 0], [0.5, SPLIT]], flap: true, wing: false },
  { pts: [[0, 0], [0.5, SPLIT], [0.5, 0.5]], flap: true, wing: true },
  { pts: [[0, 0], [KEEL, L], [0, L]], flap: false, wing: false },
  { pts: [[0, 0], [0.5, 0.5], [0.5, L], [KEEL, L]], flap: false, wing: true },
];

const PIECES: Piece[] = [
  ...RIGHT.map((piece) => ({ ...piece, side: 1 as const })),
  ...RIGHT.map((piece) => ({ ...piece, pts: piece.pts.map(([x, z]) => [-x, z] as [number, number]).reverse(), side: -1 as const })),
];

const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

const tmp = new Vector3(), cross = new Vector3();
/** 원점을 지나는 축(단위 벡터) 둘레로 점을 돌린다(로드리게스). */
function rotate(p: Vector3, axis: Vector3, angle: number): void {
  if (angle === 0) return;
  const c = Math.cos(angle), s = Math.sin(angle);
  cross.crossVectors(axis, p);
  const dot = axis.dot(p);
  tmp.copy(p).multiplyScalar(c).addScaledVector(cross, s).addScaledVector(axis, dot * (1 - c));
  p.copy(tmp);
}

const AXIS_Z = new Vector3(0, 0, 1);
const FLAP_AXIS = { 1: new Vector3(0.5, 0, 0.5).normalize(), [-1]: new Vector3(-0.5, 0, 0.5).normalize() } as Record<1 | -1, Vector3>;
const WING_AXIS = { 1: new Vector3(KEEL, 0, L).normalize(), [-1]: new Vector3(-KEEL, 0, L).normalize() } as Record<1 | -1, Vector3>;

export class PaperPlaneGeometry {
  readonly geometry = new BufferGeometry();
  private readonly verts: Array<{ sx: number; sz: number; piece: Piece }> = [];
  private readonly positions: Float32Array;
  private fold = -1;

  constructor(fold = 0) {
    for (const piece of PIECES) {
      for (let i = 1; i < piece.pts.length - 1; i++) {
        for (const [sx, sz] of [piece.pts[0], piece.pts[i], piece.pts[i + 1]]) this.verts.push({ sx, sz, piece });
      }
    }
    this.positions = new Float32Array(this.verts.length * 3);
    const uvs = new Float32Array(this.verts.length * 2);
    // 종이를 위에서 코를 앞(먼 쪽)으로 두고 보면 sx 가 클수록 왼쪽이다 — 그림이 뒤집혀 보이지 않게 u 를 거꾸로 센다.
    this.verts.forEach((v, i) => { uvs[i * 2] = 0.5 - v.sx; uvs[i * 2 + 1] = 1 - v.sz / L; });
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    this.setFold(fold);
  }

  /** 0 = 펼친 종이, 1 = 다 접은 비행기. */
  setFold(t: number): void {
    const fold = Math.min(1, Math.max(0, t));
    if (fold === this.fold) return;
    this.fold = fold;
    // 모서리 접기 → 반으로 접기(책처럼 닫힌다) → 날개 펴기. 날개 돌림은 종이 위에서 먼저 셈하고 반 접기를 그 뒤에 얹는다.
    const tA = smooth(0, 0.34, fold), tB = smooth(0.34, 0.72, fold), tC = smooth(0.62, 1, fold);
    const p = new Vector3();
    this.verts.forEach((v, i) => {
      const { piece } = v, side = piece.side;
      p.set(v.sx, 0, v.sz);
      if (piece.flap) {
        rotate(p, FLAP_AXIS[side], side * Math.PI * tA);
        p.y += LAYER * tA;
      }
      if (piece.wing) rotate(p, WING_AXIS[side], -side * WING * tC);
      rotate(p, AXIS_Z, side * BETA * tB);
      // 코가 +z, 가운데가 원점 근처에 오게.
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = L * 0.5 - p.z;
    });
    const position = this.geometry.getAttribute('position') as BufferAttribute;
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** 종이의 가로 · 세로 비(그림판을 이 비로 만든다). */
export const PAPER_ASPECT = 1 / L;
