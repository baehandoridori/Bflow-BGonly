/**
 * 자리 이름표를 그리는 층 — 의자 위에 뜨는 작은 이름 딱지들. 무엇을 띄울지는 domain/officeNames.ts 의 officeSeatLabels 가 정한다.
 *
 * 이름표의 자리는 화면의 좌표가 아니라 장면 안의 자리다: 의자의 한가운데에서 화면의 위쪽으로 조금 올린 곳에, 카메라를 보는 판을
 * 세운다(face). 시점을 기울이거나 돌려도 판이 따라 돌아 글자가 늘 바로 보인다.
 *
 * 글자는 선명한 층이다: 도트 세계(낮은 해상도의 그림판)에 넣지 않고, 그 그림을 화면에 옮긴 뒤에 화면 해상도 그대로 한 번 더 그린다
 * (OfficeStage.draw 의 마지막). 깊이를 보지 않아 가구 · 벽 · 사람에 가려지지 않는다 — 읽으라고 띄우는 글자다.
 * 이름표는 캔버스에 그린 그림 한 장씩이다(글자가 바뀐 것만 다시 그린다). 색은 그림의 색이다(officeColor 규칙 — 변환 없이 그대로 나간다).
 */
import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import type { Camera } from 'three';
import type { OfficeSeatLabel } from '../domain/officeNames.ts';
import { officeColor } from './officeColor.ts';

/** 이름표의 높이(칸). */
const LABEL_H = 0.34;
/** 의자의 바닥 한가운데에서 화면의 위쪽으로, 이름표의 꼬리 끝까지의 높이(칸) — 의자 등받이 바로 위. */
const LABEL_UP = 1.3;
/** 이름표의 폭 상한(칸). 넘으면 통째로 줄인다 — 옆자리의 이름표를 덮지 않게. */
const LABEL_MAX_W = 1.9;
/** 딱지의 높이(점). 가장 굵은 도트 배율(한 칸 192점)에서도 글자가 번지지 않는다. */
const CANVAS_H = 72;
/** 딱지 아래의 꼬리(점) — 어느 의자의 이름표인지 가리킨다. 캔버스는 이만큼 더 높다. */
const TAIL = 14;
const TAIL_HALF = 10;
const FONT_PX = 40;
const PAD_X = 20;

/** 이름표의 색: 어두운 딱지에 밝은 글자(어느 바닥색 위에서도 읽힌다). 내 자리는 강조색 딱지. */
const INK = '#f4f4f8';
const PLATE = 'rgba(18, 20, 28, 0.86)';
const PLATE_MINE = 'rgba(108, 92, 231, 0.94)';
const EDGE = 'rgba(255, 255, 255, 0.22)';

interface Plate {
  mesh: Mesh;
  material: MeshBasicMaterial;
  texture: CanvasTexture;
  canvas: HTMLCanvasElement;
  key: string;
  x: number;
  z: number;
}

let uiFont = '';
function fontFamily(): string {
  if (!uiFont) {
    try { uiFont = getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { uiFont = 'sans-serif'; }
  }
  return uiFont;
}

export class OfficeSeatLabels {
  /** 이름표만 든 장면. 도트 세계를 화면에 옮긴 뒤에 같은 카메라로 그린다. */
  readonly scene = new Scene();
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly plates = new Map<string, Plate>();
  private readonly up = new Vector3();
  private shown = false;

  /** 보이는 이름표의 수(보이지 않으면 0). */
  get count(): number {
    return this.shown ? this.plates.size : 0;
  }

  /** 지금 보이는 이름표의 글자(점검용). */
  texts(): string[] {
    return this.shown ? [...this.plates.values()].map((plate) => plate.key.slice(2)) : [];
  }

  /** 띄울 이름표를 통째로 바꾼다. 글자 · 내 자리 여부가 같은 것은 그림을 그대로 쓰고 자리만 옮긴다. 바뀐 것이 있으면 true. */
  set(labels: readonly OfficeSeatLabel[], shown: boolean): boolean {
    let changed = this.shown !== shown;
    this.shown = shown;
    this.scene.visible = shown;
    const keep = new Set<string>();
    // 보이지 않는 동안에는 그림을 만들지 않는다(다시 보일 때 만든다).
    for (const label of shown ? labels : []) {
      keep.add(label.id);
      const key = `${label.mine ? 'm' : 'o'}:${label.text}`;
      let plate = this.plates.get(label.id);
      if (!plate) {
        const canvas = document.createElement('canvas'), texture = new CanvasTexture(canvas);
        texture.magFilter = LinearFilter; texture.minFilter = LinearFilter; texture.generateMipmaps = false;
        const material = new MeshBasicMaterial({ map: texture, color: officeColor('#ffffff'), transparent: true, depthTest: false, depthWrite: false });
        const mesh = new Mesh(this.geometry, material);
        mesh.frustumCulled = false;
        plate = { mesh, material, texture, canvas, key: '', x: label.x, z: label.z };
        this.plates.set(label.id, plate);
        this.scene.add(mesh);
        changed = true;
      }
      if (plate.key !== key) { this.paint(plate, label); plate.key = key; changed = true; }
      if (plate.x !== label.x || plate.z !== label.z) { plate.x = label.x; plate.z = label.z; changed = true; }
    }
    for (const [id, plate] of this.plates) {
      if (keep.has(id)) continue;
      this.scene.remove(plate.mesh);
      plate.material.dispose(); plate.texture.dispose();
      this.plates.delete(id);
      changed = true;
    }
    return changed;
  }

  private paint(plate: Plate, label: OfficeSeatLabel): void {
    const { canvas } = plate, font = `600 ${FONT_PX}px ${fontFamily()}`;
    const probe = canvas.getContext('2d');
    if (!probe) return;
    probe.font = font;
    // 꼬리가 달릴 곧은 아랫변이 남게, 딱지는 높이보다 조금 더 넓다.
    const width = Math.max(CANVAS_H + TAIL_HALF * 2 + 8, Math.ceil(probe.measureText(label.text).width) + PAD_X * 2);
    // 크기를 바꾸면 캔버스가 비워지고 설정도 처음으로 돌아간다.
    canvas.width = width; canvas.height = CANVAS_H + TAIL;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const r = CANVAS_H / 2 - 2, bottom = CANVAS_H - 2, mid = width / 2;
    // 딱지와 꼬리를 한 줄로 잇는다(테두리가 사이를 가르지 않게).
    ctx.beginPath();
    ctx.moveTo(2 + r, 2); ctx.arcTo(width - 2, 2, width - 2, bottom, r); ctx.arcTo(width - 2, bottom, 2, bottom, r);
    ctx.lineTo(mid + TAIL_HALF, bottom); ctx.lineTo(mid, bottom + TAIL - 2); ctx.lineTo(mid - TAIL_HALF, bottom);
    ctx.arcTo(2, bottom, 2, 2, r); ctx.arcTo(2, 2, width - 2, 2, r); ctx.closePath();
    ctx.fillStyle = label.mine ? PLATE_MINE : PLATE; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = EDGE; ctx.stroke();
    ctx.font = font; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label.text, width / 2, CANVAS_H / 2 + 2);
    plate.texture.needsUpdate = true;
    const w = width / CANVAS_H * LABEL_H, fit = w > LABEL_MAX_W ? LABEL_MAX_W / w : 1;
    plate.mesh.scale.set(w * fit, (CANVAS_H + TAIL) / CANVAS_H * LABEL_H * fit, 1);
  }

  /** 그리기 직전에: 판을 카메라를 보게 세우고, 꼬리 끝이 의자에서 화면의 위쪽으로 올린 자리에 오게 놓는다. */
  face(camera: Camera): void {
    if (!this.shown || this.plates.size === 0) return;
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    for (const plate of this.plates.values()) {
      plate.mesh.position.set(plate.x, 0, plate.z).addScaledVector(this.up, LABEL_UP + plate.mesh.scale.y / 2);
      plate.mesh.quaternion.copy(camera.quaternion);
    }
  }

  dispose(): void {
    for (const plate of this.plates.values()) { plate.material.dispose(); plate.texture.dispose(); }
    this.plates.clear();
    this.scene.clear();
    this.geometry.dispose();
  }
}
