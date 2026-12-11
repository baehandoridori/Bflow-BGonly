/**
 * 자리 이름표를 그리는 층 — 의자 위에 뜨는 작은 이름 딱지들. 무엇을 띄울지는 domain/officeNames.ts 의 officeSeatLabels 가 정한다.
 *
 * 이름표의 자리는 화면의 좌표가 아니라 장면 안의 자리다: 의자의 한가운데에서 화면의 위쪽으로 조금 올린 곳에, 카메라를 보는 판을
 * 세운다(face). 시점을 기울이거나 돌려도 판이 따라 돌아 글자가 늘 바로 보인다.
 *
 * 글자는 선명한 층이다: 도트 세계(낮은 해상도의 그림판)에 넣지 않고, 그 그림을 화면에 옮긴 뒤에 화면 해상도 그대로 한 번 더 그린다
 * (OfficeStage.draw 의 마지막). 깊이를 보지 않아 가구 · 벽 · 사람에 가려지지 않는다 — 읽으라고 띄우는 글자다.
 * 이름표는 캔버스에 그린 그림 한 장씩이다(글자가 바뀐 것만 다시 그린다). 색은 그림의 색이다(officeColor 규칙 — 변환 없이 그대로 나간다).
 *
 * 읽히게 두는 두 가지(face): 붙어 있는 자리의 긴 이름이 옆 이름표를 덮으면 한 단씩 올려 놓고(officeSeatLabelLevels), 꾸미면서 멀리
 * 물러나 글자가 너무 작아지면 읽히는 크기까지만 키운다. 둘 다 카메라가 보는 방향 · 배율 · 이름표가 달라졌을 때만 다시 센다(걷는 동안에는 세지 않는다).
 */
import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Scene, Vector3 } from 'three';
import type { Camera } from 'three';
import { OFFICE_SEAT_LABEL_LEVELS, OFFICE_SEAT_LABEL_LEVELS_FAR, officeSeatLabelGrow, officeSeatLabelLevels } from '../domain/officeNames.ts';
import type { OfficeSeatLabel } from '../domain/officeNames.ts';
import { officeColor } from './officeColor.ts';

/** 이름표의 높이(칸). */
const LABEL_H = 0.34;
/** 의자의 바닥 한가운데에서 화면의 위쪽으로, 이름표의 꼬리 끝까지의 높이(칸) — 의자 등받이 바로 위. */
const LABEL_UP = 1.3;
/** 방에 붙이는 표시(꼬리 없는 딱지 — '테라스')를 그 자리의 바닥에서 화면의 위쪽으로 올리는 높이(칸). */
const TAG_UP = 0.3;
/** 이름표의 폭 상한(칸). 넘으면 통째로 줄인다. 그래도 옆자리의 이름표를 덮으면 한 단 올려 놓는다(face). */
const LABEL_MAX_W = 1.9;
/** 겹쳐서 올리는 한 단의 높이(칸): 딱지 하나와 틈. */
const LEVEL_STEP = LABEL_H + 0.04;
/** 글자가 화면에서 이보다 작아지지 않게 한다(화면의 점). 꾸미면서 멀리 물러나도 이름이 읽힌다. */
const MIN_FONT_PX = 9;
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
  /** 평소 크기(칸): 폭, 꼬리까지의 높이. */
  w: number;
  h: number;
  /** 더 올려 띄울 높이(칸) — 누가 앉아 있는 자리. */
  lift: number;
  /** 그림에서 꼬리가 차지하는 비율(방에 붙이는 표시는 꼬리가 없다: 0)과, 꼬리 끝(또는 아랫변)을 올리는 높이(칸). */
  tail: number;
  up: number;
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
  private readonly right = new Vector3();
  /** 마지막으로 판을 세운 때의 카메라 방향과 한 칸의 화면 크기(grown). 같으면 다시 세우지 않는다(판의 자리는 카메라의 자리와 상관없다). */
  private readonly faced = new Quaternion();
  private grown = 0;
  private stale = true;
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
      const key = `${label.tag ? 't' : label.mine ? 'm' : 'o'}:${label.text}`;
      let plate = this.plates.get(label.id);
      if (!plate) {
        const canvas = document.createElement('canvas'), texture = new CanvasTexture(canvas);
        texture.magFilter = LinearFilter; texture.minFilter = LinearFilter; texture.generateMipmaps = false;
        const material = new MeshBasicMaterial({ map: texture, color: officeColor('#ffffff'), transparent: true, depthTest: false, depthWrite: false });
        const mesh = new Mesh(this.geometry, material);
        mesh.frustumCulled = false;
        plate = { mesh, material, texture, canvas, key: '', x: label.x, z: label.z, w: 1, h: 1, lift: 0, tail: 0, up: LABEL_UP };
        this.plates.set(label.id, plate);
        this.scene.add(mesh);
        changed = true;
      }
      if (plate.key !== key) { this.paint(plate, label); plate.key = key; changed = true; }
      if (plate.x !== label.x || plate.z !== label.z) { plate.x = label.x; plate.z = label.z; changed = true; }
      const lift = label.lift ?? 0;
      if (plate.lift !== lift) { plate.lift = lift; changed = true; }
    }
    for (const [id, plate] of this.plates) {
      if (keep.has(id)) continue;
      this.scene.remove(plate.mesh);
      plate.material.dispose(); plate.texture.dispose();
      this.plates.delete(id);
      changed = true;
    }
    if (changed) this.stale = true;
    return changed;
  }

  private paint(plate: Plate, label: OfficeSeatLabel): void {
    const { canvas } = plate, font = `600 ${FONT_PX}px ${fontFamily()}`;
    const probe = canvas.getContext('2d');
    if (!probe) return;
    probe.font = font;
    // 꼬리가 달릴 곧은 아랫변이 남게, 딱지는 높이보다 조금 더 넓다.
    const width = Math.max(CANVAS_H + TAIL_HALF * 2 + 8, Math.ceil(probe.measureText(label.text).width) + PAD_X * 2);
    // 방에 붙이는 표시는 꼬리가 없다(어느 의자를 가리키는 것이 아니다): 모서리도 덜 둥글게 해서 자리 이름표와 다르게 읽힌다.
    const tail = label.tag ? 0 : TAIL;
    // 한 번 올린 그림은 크기를 바꿀 수 없다(three 는 처음 올릴 때의 크기로 자리를 잡아 두고, 그 뒤에는 그 안에 덮어 쓰기만 한다).
    // 이름의 길이가 달라져 폭이 바뀌면 올려 둔 것을 버려, 다음에 새 크기로 다시 올리게 한다 — 안 그러면 앞 이름이 늘어난 채로 남는다.
    if (canvas.width !== width || canvas.height !== CANVAS_H + tail) plate.texture.dispose();
    // 크기를 바꾸면 캔버스가 비워지고 설정도 처음으로 돌아간다.
    canvas.width = width; canvas.height = CANVAS_H + tail;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const r = label.tag ? 12 : CANVAS_H / 2 - 2, bottom = CANVAS_H - 2, mid = width / 2;
    // 딱지와 꼬리를 한 줄로 잇는다(테두리가 사이를 가르지 않게).
    ctx.beginPath();
    ctx.moveTo(2 + r, 2); ctx.arcTo(width - 2, 2, width - 2, bottom, r); ctx.arcTo(width - 2, bottom, 2, bottom, r);
    if (tail) { ctx.lineTo(mid + TAIL_HALF, bottom); ctx.lineTo(mid, bottom + tail - 2); ctx.lineTo(mid - TAIL_HALF, bottom); }
    ctx.arcTo(2, bottom, 2, 2, r); ctx.arcTo(2, 2, width - 2, 2, r); ctx.closePath();
    ctx.fillStyle = label.mine ? PLATE_MINE : PLATE; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = EDGE; ctx.stroke();
    ctx.font = font; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label.text, width / 2, CANVAS_H / 2 + 2);
    plate.texture.needsUpdate = true;
    const w = width / CANVAS_H * LABEL_H, fit = w > LABEL_MAX_W ? LABEL_MAX_W / w : 1;
    plate.w = w * fit; plate.h = (CANVAS_H + tail) / CANVAS_H * LABEL_H * fit;
    plate.tail = tail / (CANVAS_H + tail); plate.up = label.tag ? TAG_UP : LABEL_UP;
  }

  /**
   * 그리기 직전에: 판을 카메라를 보게 세우고, 꼬리 끝이 의자에서 화면의 위쪽으로 올린 자리에 오게 놓는다.
   * cellPx 는 한 칸이 화면에서 몇 점인지(모르면 0 — 키우지 않는다).
   */
  face(camera: Camera, cellPx = 0): void {
    if (!this.shown || this.plates.size === 0) return;
    // 걷는 동안 카메라는 자리만 옮긴다. 방향을 다시 구하면서 생기는 끝자리의 떨림은 같은 방향으로 본다(이름표가 걷는 중에 단을 바꾸지 않게).
    const q = camera.quaternion, f = this.faced;
    const turned = Math.abs(q.x - f.x) + Math.abs(q.y - f.y) + Math.abs(q.z - f.z) + Math.abs(q.w - f.w) > 1e-6;
    if (!this.stale && cellPx === this.grown && !turned) return;
    this.stale = false; this.grown = cellPx; f.copy(q);
    const { up, right } = this, plates = [...this.plates.values()];
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    // 판마다 키울 배율: 그 판의 글자가 화면에서 몇 점인지로 정한다. 폭 상한에 걸려 줄여 둔 긴 이름은 글자가 더 작으니 더 키운다.
    const letter = cellPx * FONT_PX / CANVAS_H;
    const grows = plates.map((plate) => officeSeatLabelGrow(letter * plate.h * (1 - plate.tail), MIN_FONT_PX));
    // 한 단의 높이는 가장 큰 딱지(줄이지 않은 것)에 맞춘다.
    const far = officeSeatLabelGrow(letter * LABEL_H, MIN_FONT_PX), step = LEVEL_STEP * far;
    // 겹침은 딱지만 본다(꼬리는 뺀다). 같은 줄의 자리는 카메라에서 같은 거리라, 원근이 있어도 이 잣대가 화면의 겹침과 같다.
    const levels = officeSeatLabelLevels(plates.map((plate, index) => ({
      u: plate.x * right.x + plate.z * right.z,
      v: plate.x * up.x + plate.z * up.z + plate.up + plate.lift + plate.h * grows[index] * plate.tail,
      w: plate.w * grows[index],
      h: plate.h * grows[index] * (1 - plate.tail),
      // 멀리 물러나 키워 그릴 때는 딱지가 자리보다 훨씬 커진다 — 단을 더 준다(가까이서는 예전 그대로 세 단).
    })), step, undefined, far > 1 ? OFFICE_SEAT_LABEL_LEVELS_FAR : OFFICE_SEAT_LABEL_LEVELS);
    plates.forEach((plate, index) => {
      const grow = grows[index];
      plate.mesh.scale.set(plate.w * grow, plate.h * grow, 1);
      plate.mesh.position.set(plate.x, 0, plate.z).addScaledVector(up, plate.up + plate.lift + levels[index] * step + plate.h * grow / 2);
      plate.mesh.quaternion.copy(camera.quaternion);
    });
  }

  dispose(): void {
    for (const plate of this.plates.values()) { plate.material.dispose(); plate.texture.dispose(); }
    this.plates.clear();
    this.scene.clear();
    this.geometry.dispose();
  }
}
