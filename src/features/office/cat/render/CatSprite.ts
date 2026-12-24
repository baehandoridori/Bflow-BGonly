/**
 * 고양이를 또렷한 층(render/officeDeskFine.ts)에 그린다 — 몸 한 장, 발밑의 그림자, 어두운 데서 따로 얹는 눈빛 · 물빛, 곁의 작은 그림들.
 *
 * 무엇을 어디에 그릴지는 모두 CatView 로 받는다(정하는 것은 OfficeCat). 받은 것이 앞 장과 같으면 아무것도 하지 않고 false 를 돌려준다 — 무대는 그때 화면을
 * 다시 그리지 않는다. 몸의 그림은 담아 둔 것(CatFrames)의 줄을 텍스처에 갈아 끼운다.
 */
import { DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, Scene, Sphere, Vector3 } from 'three';
import type { BufferGeometry, ShaderMaterial } from 'three';
import { OFFICE_FINE_LAYER, officeFineCatGlowMaterial, officeFineCatMaterial, officeFineCatShadeMaterial, officeFineFace, officeFineSunMaterial, officeFineTexture } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { catClutter, catEmote, catExtra, catGift } from '../art/catBits.ts';
import type { CatBit as CatPixels, CatEmote } from '../art/catBits.ts';
import { CAT_DOTS, CAT_SIZE } from '../art/catArt.ts';
import type { CatMove } from '../art/catArt.ts';
import { catParcelPaw } from '../art/catParcel.ts';
import { kittenBit } from '../art/kittenBits.ts';
import { catClamp, catLerp } from '../catDice.ts';
import { CatBox } from './CatBox.ts';
import type { CatBoxView } from './CatBox.ts';
import type { CatBit } from './catExtras.ts';
import { CAT_CELLS, CatFrames } from './catFrames.ts';
import type { CatLook } from './catLight.ts';
import type { CatPosed } from './catManner.ts';
import type { CatRay } from './catSunlight.ts';

export interface CatView {
  /** 고양이. 화면에 없으면 null 이고 작은 그림만 그린다. */
  cat: {
    x: number; y: number; z: number;
    /** 그림자를 놓는 높이. 품에 있으면 null(그림자가 없다). */
    ground: number | null;
    /** 사라졌다 나타나는 동안만 1 보다 작다. */
    alpha: number;
    posed: CatPosed; look: CatLook;
  } | null;
  bits: readonly CatBit[];
  /** 고양이의 상자. 없는 날이거나 보이지 않으면 null. */
  box: CatBoxView | null;
  /** 고양이가 누운 볕 조각. 없거나 보이지 않으면 null. */
  ray: CatRay | null;
  /** 바닥이 화면에서 누운 정도(기본 시점이 1). 시점을 눕히면 그림자가 납작해진다. */
  flat: number;
}

/** 몸이 긴 자세: 옆모습의 그림자가 길다(도트). */
const LONG: ReadonlySet<CatMove> = new Set(['walk', 'run', 'stand', 'stretch', 'wiggle', 'leap', 'belly', 'peek', 'dig', 'puff', 'eat', 'stink', 'skid']);
const INK = 0.28;
/** 볕 조각의 짙기. */
const SUNNY = 0.42;

/** 발밑의 그림자: 타원의 가로 · 세로 반지름(칸). up 은 발이 바닥에서 떠 있는 높이. */
export function catShade(move: CatMove, dir: number, up: number, flat: number): { x: number; y: number } {
  const long = LONG.has(move) ? 20 : 15, short = 11, f = catClamp(1 - up * 0.42, 0.35, 1), side = Math.abs(Math.sin(dir * Math.PI / 4));
  return { x: catLerp(short, long, side) * f / CAT_DOTS, y: catLerp(short * 0.8, short * 0.55, side) * f * flat / CAT_DOTS };
}

/** 그림을 90도씩(시계 방향) 돌리고 뒤집는다. */
export function catTurned({ w, h, data }: CatPixels, turn: number, flip: boolean): CatPixels {
  let at: CatPixels = { w, h, data };
  if (flip) at = remap(at, w, h, (x, y) => [w - 1 - x, y]);
  for (let i = 0; i < turn; i++) { const from = at; at = remap(from, from.h, from.w, (x, y) => [y, from.h - 1 - x]); }
  return at;
}
function remap(from: CatPixels, w: number, h: number, of: (x: number, y: number) => readonly [number, number]): CatPixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [sx, sy] = of(x, y), at = (sy * from.w + sx) * 4; data.set(from.data.subarray(at, at + 4), (y * w + x) * 4); }
  return { w, h, data };
}

const WHITE: CatPixels = { w: 1, h: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) };
/** 흰 점을 가로로 늘여 쓰는 것: 점 둘 · 속도 줄. */
const WIDE: Readonly<Record<string, number>> = { dot2: 2, dash: 9 };
/** 이름(emote.heart · gift.3 · clutter.paper · extra.bird · kit.ball · dot · dash · 상자 구멍의 앞발 paw|길이|쏠린 쪽)의 그림. 모르는 이름이면 흰 점이다. */
function pixelsOf(art: string): CatPixels {
  const [paw, long, wag] = art.split('|'), [kind, name] = art.split('.');
  if (paw === 'paw') return catParcelPaw(Number(long), Number(wag));
  return kind === 'emote' ? catEmote(name as CatEmote) : kind === 'gift' ? catGift(Number(name)) : kind === 'clutter' ? catClutter(name) : (kind === 'extra' && catExtra(name)) || (kind === 'kit' && kittenBit(name)) || WHITE;
}

interface Small { mesh: Mesh<BufferGeometry, ShaderMaterial>; shade: Mesh<BufferGeometry, ShaderMaterial> | null }

export class CatSprite {
  /** 도트 세계(OfficeScene.world) 안에 둔다. 또렷한 층에만 보인다. */
  readonly group = new Group();
  /** 눈빛과 물빛: 방의 어둠을 곱한 뒤에 무대가 이 장면만 따로 그린다. */
  readonly glow = new Scene();
  readonly frames = new CatFrames();
  private readonly fine: OfficeFineView;
  private readonly face: BufferGeometry;
  private readonly body: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly shine: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly shade: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly bodyMap = pane();
  private readonly glowMap = pane();
  private readonly small: Small[] = [];
  /** 상자와 볕 조각은 처음 보일 때 짓는다. */
  private box: CatBox | null = null;
  private sun: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  private readonly maps = new Map<string, { map: DataTexture; w: number; h: number }>();
  /** 앞 장에 그린 것의 이름. */
  private last = '';

  constructor(fine: OfficeFineView) {
    this.fine = fine;
    this.face = officeFineFace();
    // 발에서 화면의 어느 쪽으로든 이만큼 안에 그려진다(품에 안겼을 때 · 머리 위의 하트까지).
    this.face.boundingSphere = new Sphere(new Vector3(), 1.9);
    this.body = this.mesh(officeFineCatMaterial(this.bodyMap, fine));
    this.body.material.uniforms.size.value.set(CAT_CELLS.w, CAT_CELLS.h);
    this.shade = this.mesh(officeFineCatShadeMaterial(fine));
    this.shine = new Mesh(this.face, officeFineCatGlowMaterial(this.glowMap, this.body.material, fine));
    this.shine.visible = false;
    this.glow.add(this.shine);
    this.group.add(this.body, this.shade);
    this.group.visible = false;
  }

  private mesh(material: ShaderMaterial): Mesh<BufferGeometry, ShaderMaterial> {
    const mesh = new Mesh(this.face, material);
    mesh.layers.set(OFFICE_FINE_LAYER);
    return mesh;
  }

  /** 또렷한 층에 그릴 것이 있나 · 어둠 위에 따로 얹을 것이 있나. */
  get visible(): boolean { return this.group.visible; }
  get glowing(): boolean { return this.group.visible && this.shine.visible; }

  /** 지금 그린 몸의 그 점(그림의 왼쪽 · 아래에서 잰 도트) 둘레 r 안에 꽉 찬 점이 있나: 마우스가 고양이를 가리키는지 볼 때. */
  solid(col: number, row: number, r: number): boolean {
    const { w, h } = CAT_SIZE, rows = (this.bodyMap.image as unknown as { data: Uint8Array }).data;
    for (let y = Math.max(0, Math.floor(row - r)); y <= Math.min(h - 1, row + r); y++) for (let x = Math.max(0, Math.floor(col - r)); x <= Math.min(w - 1, col + r); x++) {
      if ((x + 0.5 - col) ** 2 + (y + 0.5 - row) ** 2 <= r * r && rows[(y * w + x) * 4 + 3]) return true;
    }
    return false;
  }

  /** 이 모습으로 맞춘다. 화면이 달라졌으면 true. */
  show(view: CatView | null): boolean {
    const name = view && (view.cat || view.bits.length || view.box || view.ray) ? nameOf(view) : '';
    if (name === this.last) return false;
    this.last = name;
    this.group.visible = name !== '';
    if (!view || !name) { this.shine.visible = false; return true; }
    const { cat } = view;
    this.body.visible = this.shade.visible = !!cat;
    this.shine.visible = false;
    if (cat) {
      const { posed: { frame, dx, dz, u, v, lead }, look } = cat, kept = this.frames.take(frame, look.eyes && look.glow > 0, look.glow > 0 ? look.rim : null), { uniforms } = this.body.material;
      swap(this.bodyMap, kept.rows);
      this.body.position.set(cat.x + dx, cat.y, cat.z + dz);
      uniforms.shift.value.set(u / CAT_DOTS, v / CAT_DOTS - CAT_CELLS.foot);
      uniforms.lead.value = lead; uniforms.fade.value = cat.alpha;
      uniforms.light.value.set(...look.mul); uniforms.lift.value.set(...look.add);
      if (kept.glow && look.glow > 0) {
        swap(this.glowMap, kept.glow);
        this.shine.visible = true;
        this.shine.position.copy(this.body.position);
        this.shine.material.uniforms.power.value = look.glow;
      }
      if (cat.ground === null) this.shade.visible = false;
      else this.under(this.shade, cat.x + dx, cat.ground, cat.z + dz, catShade(frame.move, frame.dir, cat.y - cat.ground, view.flat), cat.alpha);
    }
    if (view.box && !this.box) { this.box = new CatBox(this.fine); this.group.add(this.box.group); }
    this.box?.show(view.box);
    this.shineOn(view.ray);
    view.bits.forEach((bit, i) => this.put(i, bit, cat?.look ?? null, view.flat));
    for (let i = view.bits.length; i < this.small.length; i++) { this.small[i].mesh.visible = false; if (this.small[i].shade) this.small[i].shade!.visible = false; }
    // 무대가 화면만 다시 얹을 때는 도트 세계의 자리 계산을 건너뛴다: 여기서 맞춰 둔다.
    this.group.updateMatrixWorld(true);
    return true;
  }

  /** 볕 조각을 놓는다. 창이 옆벽(동 · 서)이면 판을 90도 돌린다. */
  private shineOn(ray: CatRay | null): void {
    if (!ray) { if (this.sun) this.sun.visible = false; return; }
    if (!this.sun) {
      this.sun = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), officeFineSunMaterial(this.fine));
      this.sun.layers.set(OFFICE_FINE_LAYER);
      this.sun.renderOrder = -1;
      this.group.add(this.sun);
    }
    const { sun } = this, { uniforms } = sun.material, wide = ray.wide + Math.abs(ray.lean) * ray.deep + 0.1, deep = ray.deep + 0.1;
    sun.visible = true;
    sun.position.set(ray.x, ray.y + 0.004, ray.z);
    sun.rotation.y = ray.flat ? 0 : -Math.PI / 2;
    sun.scale.set(wide, 1, deep);
    uniforms.size.value.set(wide, deep); uniforms.ray.value.set(ray.wide, ray.deep);
    // 판의 위쪽(uv 의 +y)은 -z 이고, 90도 돌린 판에서는 +x 다. 벽에서 멀어지는 쪽으로 잰 기울기를 그쪽으로 옮긴다.
    uniforms.lean.value = ray.flat ? -ray.lean * ray.toward : ray.lean * ray.toward;
    uniforms.ink.value = SUNNY * ray.fade;
  }

  /** 그림자를 놓는다. r 은 타원의 반지름(칸). */
  private under(mesh: Mesh<BufferGeometry, ShaderMaterial>, x: number, y: number, z: number, r: { x: number; y: number }, alpha: number): void {
    const { size, shift, ink } = mesh.material.uniforms;
    mesh.position.set(x, y, z);
    size.value.set(r.x * 2, r.y * 2); shift.value.set(0, -r.y); ink.value = INK * alpha;
  }

  /** 작은 그림 하나를 i 번째 자리에 놓는다. */
  private put(i: number, bit: CatBit, look: CatLook | null, flat: number): void {
    let one = this.small[i];
    if (!one) { one = { mesh: this.mesh(officeFineCatMaterial(null, this.fine)), shade: null }; this.small.push(one); this.group.add(one.mesh); }
    const { map, w, h } = this.mapOf(bit), { uniforms } = one.mesh.material, k = (bit.k ?? 1) / CAT_DOTS, { color } = bit;
    one.mesh.visible = true;
    one.mesh.position.set(bit.x, bit.y, bit.z);
    uniforms.map.value = map;
    uniforms.size.value.set(w * k, h * k);
    uniforms.shift.value.set((bit.u ?? 0) / CAT_DOTS, (bit.v ?? 0) / CAT_DOTS);
    uniforms.lead.value = bit.lead ?? 0; uniforms.fade.value = bit.fade ?? 1;
    if (color) uniforms.light.value.set(color[0] / 255, color[1] / 255, color[2] / 255); else if (bit.bright || !look) uniforms.light.value.set(1, 1, 1); else uniforms.light.value.set(...look.mul);
    if (color || bit.bright || !look) uniforms.lift.value.set(0, 0, 0); else uniforms.lift.value.set(...look.add);
    if (bit.shade) {
      if (!one.shade) { one.shade = this.mesh(officeFineCatShadeMaterial(this.fine)); this.group.add(one.shade); }
      one.shade.visible = true;
      this.under(one.shade, bit.x, 0, bit.z, { x: 6 * k, y: 4.8 * k * flat }, bit.fade ?? 1);
    } else if (one.shade) one.shade.visible = false;
  }

  private mapOf({ art, turn = 0, flip = false }: CatBit): { map: DataTexture; w: number; h: number } {
    const key = `${art}|${turn}${flip ? 'f' : ''}`, had = this.maps.get(key);
    if (had) return had;
    const px = catTurned(pixelsOf(art), turn, flip), long = WIDE[art], up = turn % 2 === 1, made = { map: officeFineTexture(px), w: long && !up ? long : px.w, h: long && up ? long : px.h };
    this.maps.set(key, made);
    return made;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.box?.dispose();
    this.sun?.geometry.dispose(); this.sun?.material.dispose();
    this.face.dispose(); this.bodyMap.dispose(); this.glowMap.dispose();
    for (const { map } of this.maps.values()) map.dispose();
    for (const mesh of [this.body, this.shade, this.shine, ...this.small.flatMap(({ mesh: own, shade }) => (shade ? [own, shade] : [own]))]) mesh.material.dispose();
    this.maps.clear(); this.frames.clear(); this.small.length = 0;
  }
}

/** 고양이 한 장의 텍스처. 줄여 볼 때를 위해 작은 그림도 만든다. */
function pane(): DataTexture {
  const map = new DataTexture(new Uint8Array(CAT_SIZE.w * CAT_SIZE.h * 4), CAT_SIZE.w, CAT_SIZE.h);
  map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
/** 담아 둔 줄을 그대로 갈아 끼운다(베끼지 않는다). */
function swap(map: DataTexture, rows: Uint8Array): void {
  const image = map.image as unknown as { data: Uint8Array };
  if (image.data === rows) return;
  image.data = rows;
  map.needsUpdate = true;
}

const at = (value: number): number => Math.round(value * 1000);
/** 화면에 보이는 것이 같으면 같은 이름(자리는 천분의 한 칸까지). */
function nameOf({ cat, bits, box, ray, flat }: CatView): string {
  const own = cat && [at(cat.x + cat.posed.dx), at(cat.y), at(cat.z + cat.posed.dz), cat.ground === null ? '' : at(cat.ground), at(cat.alpha), cat.posed.frame.key, cat.posed.u, cat.posed.v, cat.look.glow, cat.look.rim?.id,
    ...cat.look.mul.map(at), ...cat.look.add.map(at)].join();
  const crate = box && [box.x, box.z, box.lift, box.roll, box.pitch, box.press, ...box.flaps, ...(box.paws ?? []).flatMap(({ x, z, up }) => [x, z, up])].map(at).join();
  const lit = ray && [ray.x, ray.z, ray.y, ray.lean, ray.wide, ray.deep, ray.fade].map(at).join();
  return [own, at(flat), crate, lit, ...bits.map((bit) => [bit.art, bit.turn, bit.flip, at(bit.x), at(bit.y), at(bit.z), at(bit.u ?? 0), at(bit.v ?? 0), bit.k, Math.round((bit.fade ?? 1) * 20), bit.shade].join())].join(';');
}
