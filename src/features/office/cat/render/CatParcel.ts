/**
 * 첫 만남의 상자를 또렷한 층에 세운다 — 벽 넷 · 바닥 · 테이프로 붙인 뚜껑 둘과 뒤 날개, 바닥의 그림자. 진짜 입체라 앞벽이 안에 든 고양이를 저절로 가린다.
 * 늘 화면을 보고 서며(turn), 어떤 모습으로 둘지는 CatParcelView 로 받는다(정하는 것은 CatMeeting.ts).
 */
import { Group, Mesh, PlaneGeometry } from 'three';
import type { ShaderMaterial } from 'three';
import { OFFICE_FINE_LAYER, officeFineFloorShadeMaterial } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import { CAT_PARCEL_BOX, CAT_PARCEL_PLAIN, catParcelPictures } from '../art/catParcel.ts';
import type { CatParcelFace } from '../art/catParcel.ts';
import { CatSolid } from './CatSolid.ts';
import type { CatCorner, CatSide } from './CatSolid.ts';

export interface CatParcelView {
  /** 바닥의 가운데(칸)와, 화면이 돌아간 만큼(90도 단위). */
  x: number; z: number; turn: number;
  /** 화면의 옆으로 들썩인 만큼과 바닥에서 들린 높이(칸). */
  shake: number; lift: number;
  /** 뚜껑이 열린 정도(0 이 닫힌 것, 1 이 활짝 — 되튈 때는 조금 넘는다). */
  open: number;
  /** 눌린 정도(1 이 제 높이, 0 이면 납작하다). */
  press: number;
}

type Side = CatSide<CatParcelFace>;
const { half: W, deep: D, high: H, thick: T, flap: L, back: B } = CAT_PARCEL_BOX, D1 = 1 / CAT_DOTS;

const SIDES: readonly Side[] = [
  { at: [[-W, H, D], [W, H, D], [W, 0, D], [-W, 0, D]], art: 'taped' },
  { at: [[W, H, -D], [-W, H, -D], [-W, 0, -D], [W, 0, -D]], art: 'back' },
  { at: [[W, H, D], [W, H, -D], [W, 0, -D], [W, 0, D]], art: 'side' },
  { at: [[-W, H, -D], [-W, H, D], [-W, 0, D], [-W, 0, -D]], art: 'side' },
  { at: [[-W + T, H, -D + T], [W - T, H, -D + T], [W - T, 1, -D + T], [-W + T, 1, -D + T]], art: 'inLong' },
  { at: [[W - T, H, D - T], [-W + T, H, D - T], [-W + T, 1, D - T], [W - T, 1, D - T]], art: 'inLong' },
  { at: [[W - T, H, -D + T], [W - T, H, D - T], [W - T, 1, D - T], [W - T, 1, -D + T]], art: 'inShort' },
  { at: [[-W + T, H, D - T], [-W + T, H, -D + T], [-W + T, 1, -D + T], [-W + T, 1, D - T]], art: 'inShort' },
  { at: [[-W + T, 1, -D + T], [W - T, 1, -D + T], [W - T, 1, D - T], [-W + T, 1, D - T]], color: CAT_PARCEL_PLAIN.floor },
  { at: [[-W, H, D - T], [W, H, D - T], [W, H, D], [-W, H, D]], color: CAT_PARCEL_PLAIN.rim },
  { at: [[-W, H, -D], [W, H, -D], [W, H, -D + T], [-W, H, -D + T]], color: CAT_PARCEL_PLAIN.rim },
  { at: [[-W, H, -D], [-W + T, H, -D], [-W + T, H, D], [-W, H, D]], color: CAT_PARCEL_PLAIN.rim },
  { at: [[W - T, H, -D], [W, H, -D], [W, H, D], [W - T, H, D]], color: CAT_PARCEL_PLAIN.rim },
];

/** 닫힌 뚜껑은 위에 누워 있다(0). 활짝 열리면 이만큼(라디안) 돌아 바깥으로 넘어간다. 뒤 날개는 닫혀 있을 때 뚜껑 밑에 있다. */
const OPEN = 2.45, BACK = 2.4;
/** 뚜껑 둘과 뒤 날개. 저마다 겉면과 속면 둘이다. */
function lids(open: number): Side[] {
  const a = OPEN * open, c = Math.cos(a) * L, s = Math.sin(a) * L, b = BACK * Math.min(1, open * 1.6), bz = Math.cos(b) * B, by = Math.sin(b) * B, y = H + 0.4;
  const wing = (m: 1 | -1): Side[] => {
    const tip = m * W - m * c, up = y + s;
    // 겉면은 닫혀 있을 때 위를 본다: 접힌 데가 그림의 아래, 만나는 데(테이프)가 위다.
    const near: CatCorner = [m * W, y, D], far: CatCorner = [m * W, y, -D], nearTip: CatCorner = [tip, up, D], farTip: CatCorner = [tip, up, -D];
    return m > 0 ? [{ at: [nearTip, farTip, far, near], art: 'lidRight' }, { at: [farTip, nearTip, near, far], art: 'under' }] : [{ at: [farTip, nearTip, near, far], art: 'lidLeft' }, { at: [nearTip, farTip, far, near], art: 'under' }];
  };
  const low: CatCorner = [-W, y - 0.8, -D], high: CatCorner = [W, y - 0.8, -D], lowTip: CatCorner = [-W + 2, y - 0.8 + by, -D + bz], highTip: CatCorner = [W - 2, y - 0.8 + by, -D + bz];
  return [...wing(-1), ...wing(1), { at: [highTip, lowTip, low, high], art: 'backFlap' }, { at: [lowTip, highTip, high, low], art: 'backFlap' }];
}

export class CatParcel {
  readonly group = new Group();
  private readonly body: CatSolid<CatParcelFace>;
  private readonly shade: Mesh<PlaneGeometry, ShaderMaterial>;
  private last = '';
  private torn = false;

  constructor(fine: OfficeFineView) {
    this.body = new CatSolid([...SIDES, ...lids(0)], catParcelPictures(), fine, { mid: 0.4, reach: 1.3, wide: 192 });
    this.shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), officeFineFloorShadeMaterial((W * 2 + 8) * D1, (D * 2 + 8) * D1, fine));
    this.shade.scale.set((W * 2 + 8) * D1, 1, (D * 2 + 8) * D1);
    this.shade.layers.set(OFFICE_FINE_LAYER);
    this.group.add(this.body.mesh, this.shade);
    this.group.visible = false;
  }

  /** 이 모습으로 맞춘다. null 이면 치운다. 화면이 달라졌으면 true. */
  show(view: CatParcelView | null): boolean {
    const name = view ? [view.x, view.z, view.turn, view.shake, view.lift, view.open, view.press].map((value) => value.toFixed(3)).join() : '';
    if (name === this.last) return false;
    const { group, body, shade } = this, { mesh } = body, was = this.last.split(',');
    this.last = name;
    group.visible = !!view;
    if (!view) return true;
    group.position.set(view.x, 0, view.z);
    group.rotation.y = view.turn * Math.PI / 2;
    mesh.position.set(view.shake, view.lift + 0.002, 0);
    mesh.scale.set(1, Math.max(0.02, view.press), 1);
    shade.position.y = 0.004;
    shade.material.uniforms.ink.value = 0.3 - Math.min(0.12, view.lift);
    if (was[5] !== view.open.toFixed(3)) body.move(SIDES.length, lids(view.open));
    if (this.torn !== view.open > 0) { this.torn = view.open > 0; body.paint(0, this.torn ? 'torn' : 'taped'); }
    group.updateMatrixWorld(true);
    return true;
  }

  dispose(): void { this.group.removeFromParent(); this.body.dispose(); this.shade.geometry.dispose(); this.shade.material.dispose(); }
}
