/**
 * 아기 고양이를 화면에 놓는다 — 시안과 같은 렌즈와 빛으로 작은 그림판에 그린 뒤, 까만 고양이와 같은 세운 판(render/officeDeskFine.ts 의
 * officeFineCatMaterial)에 붙인다. 그래서 모습은 시안 그대로이고, 무엇의 앞뒤인지는 까만 고양이와 같은 셈으로 가려진다.
 *
 * 그림판은 화면에 보이는 크기만큼의 점으로 그리고(가까이 보면 커진다), 몸짓이 달라졌을 때만 다시 그린다. 그림판에는 화면에 그대로 적을 색을 담는다 —
 * 무대의 렌더러는 색을 바꾸지 않으므로(render/officeColor.ts) 재질의 마지막에서 한 번 바꿔 적는다.
 */
import { AmbientLight, Color, DirectionalLight, Group, Mesh, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderTarget } from 'three';
import type { BufferGeometry, ShaderMaterial, Texture, WebGLRenderer } from 'three';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { OFFICE_FINE_LAYER, officeFineCatMaterial, officeFineCatShadeMaterial, officeFineFace } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { catClamp } from '../catDice.ts';
import type { CatLook } from './catLight.ts';
import { KittenModel } from './KittenModel.ts';
import type { KittenPose } from './KittenModel.ts';

/** 시안의 렌즈(stage.js 의 kitten): 그림의 한 변, 위에서 발까지, 물러선 거리, 내려다보는 각도, 장면에 놓을 때의 크기. */
const BOX = 96, FOOT = 74, FAR = 230, PITCH = 0.36, SCALE = 0.94;
/** 수첩의 사진으로 오려 낼 네모(그림의 눈금): 왼쪽 · 아래에서 · 한 변. */
const CROP = [20, 14, 56] as const;
/** 판의 한 변과, 판의 아래 끝에서 발까지(칸). */
export const KITTEN_CELLS = { size: BOX * SCALE / 64, foot: (BOX - FOOT) * SCALE / 64 } as const;
/** 발밑 그림자의 가로 · 세로 반지름(칸)과 짙기. */
const SHADE = { x: 12 / 64, y: 11 * 0.55 / 64, ink: 0.28 } as const;
/** 밤 · 노을의 테라스에서 등 뒤로 드는 빛(시안 out.js 의 lamp): 해의 세기 · 뒤에서 드는 빛의 세기와 색. */
const LAMP: Readonly<Record<string, readonly [sun: number, rim: number, color: number]>> = { night: [0.2, 1.7, 0xc0a6ff], dusk: [0.9, 1.1, 0xffb877] };

export interface KittenView {
  x: number; y: number; z: number;
  /** 그림자를 놓는 높이. 들려 있거나 누구 위에 있으면 null. */
  ground: number | null;
  alpha: number;
  pose: KittenPose;
  /** 눈을 감았나. */
  shut: boolean;
  /** 화면의 판에서 옮긴 만큼(칸)과 카메라 쪽으로 당긴 만큼(칸). */
  u: number; v: number; lead: number;
  look: CatLook;
  /** 한 칸이 화면의 몇 점인가. */
  dots: number;
  /** 바닥이 화면에서 누운 정도(기본 시점이 1). */
  flat: number;
}

const near = (value: number): number => Math.round(value * 1000);

export class KittenSprite {
  /** 도트 세계(OfficeScene.world) 안에 둔다. 또렷한 층에만 보인다. */
  readonly group = new Group();
  private readonly face: BufferGeometry = officeFineFace();
  private readonly body: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly shade: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly target = new WebGLRenderTarget(64, 64, { samples: 4, generateMipmaps: false });
  /** 수첩에 붙일 사진을 그리는 판. 수첩을 열 때 생긴다. */
  private film: WebGLRenderTarget | null = null;
  private readonly scene = new Scene();
  private readonly lens = new PerspectiveCamera(2 * Math.atan(BOX / 2 / FAR) * 180 / Math.PI, 1, 1, 1000);
  private readonly model: KittenModel;
  private readonly sun = new DirectionalLight(0xfff4e4, 1.7);
  private readonly rim = new DirectionalLight(0xcdd8ff, 5.5);
  private readonly clear = new Color();
  /** 앞 장에 놓은 것 · 그림판에 그린 것의 이름. */
  private last = '';
  private drawn = '';
  /** 그림판을 다시 그린 횟수(점검용). */
  paints = 0;

  constructor(fine: OfficeFineView, fur?: (shut: boolean) => Texture) {
    this.model = new KittenModel(fur);
    this.model.material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', 'gl_FragColor = sRGBTransferOETF(gl_FragColor);'); };
    this.sun.position.set(-0.5, 1, 0.7); this.rim.position.set(0.7, 1, -0.9);
    this.scene.add(new AmbientLight(0xffffff, 2.1), this.sun, this.rim, this.model.root);
    const lift = (FOOT - BOX / 2) / Math.cos(PITCH);
    this.lens.position.set(0, lift + Math.sin(PITCH) * FAR, Math.cos(PITCH) * FAR); this.lens.lookAt(0, lift, 0);
    // 발에서 화면의 어느 쪽으로든 이만큼 안에 그려진다(머리 위에 올라탔을 때까지).
    this.face.boundingSphere = new Sphere(new Vector3(), 3.4);
    this.body = new Mesh(this.face, officeFineCatMaterial(this.target.texture, fine));
    this.body.material.uniforms.size.value.set(KITTEN_CELLS.size, KITTEN_CELLS.size);
    this.shade = new Mesh(this.face, officeFineCatShadeMaterial(fine));
    for (const mesh of [this.body, this.shade]) mesh.layers.set(OFFICE_FINE_LAYER);
    this.group.add(this.body, this.shade);
    this.group.visible = false;
  }

  get visible(): boolean { return this.group.visible; }

  /** 이 모습으로 맞춘다. 화면이 달라졌으면 true. */
  show(view: KittenView | null, renderer: WebGLRenderer | null): boolean {
    const on = view && renderer && view.alpha > 0 ? view : null, posed = on && `${JSON.stringify(on.pose, (_, value: unknown) => (typeof value === 'number' ? near(value) : value))}${on.shut ? 'z' : ''}${on.look.rim?.id ?? ''}`;
    const name = on ? [posed, near(on.x), near(on.y), near(on.z), on.ground === null ? '' : near(on.ground), near(on.alpha), near(on.u), near(on.v), near(on.lead), Math.round(on.dots), near(on.flat), ...on.look.mul.map(near), ...on.look.add.map(near)].join() : '';
    if (name === this.last) return false;
    this.last = name;
    this.group.visible = !!on;
    if (!on || !renderer) return true;
    const { body, shade } = this, { uniforms } = body.material, want = Math.round(catClamp(on.dots * KITTEN_CELLS.size, 32, 1024)), { width } = this.target;
    if (Math.abs(width - want) > want * 0.06) { this.target.setSize(want, want); this.drawn = ''; }
    if (posed !== this.drawn) { this.drawn = posed as string; this.paint(on.pose, on.shut, on.look.rim?.id, renderer, this.target); this.paints++; }
    body.position.set(on.x, on.y, on.z);
    uniforms.shift.value.set(on.u, on.v - KITTEN_CELLS.foot);
    uniforms.lead.value = on.lead; uniforms.fade.value = on.alpha;
    uniforms.light.value.set(...on.look.mul); uniforms.lift.value.set(...on.look.add);
    shade.visible = on.ground !== null;
    if (on.ground !== null) {
      const f = catClamp(1 - (on.y - on.ground) * 0.42, 0.35, 1), ry = SHADE.y * f * on.flat, own = shade.material.uniforms;
      shade.position.set(on.x, on.ground, on.z);
      own.size.value.set(SHADE.x * f * 2, ry * 2); own.shift.value.set(0, -ry); own.ink.value = SHADE.ink * on.alpha;
    }
    this.group.updateMatrixWorld(true);
    return true;
  }

  /** 수첩에 붙일 사진: 무대의 것과 같은 렌즈와 빛으로 따로 그려 한 변이 side 점인 그림으로 읽어 온다. */
  portrait(pose: KittenPose, shut: boolean, side: number, renderer: WebGLRenderer): OfficePixels {
    const [left, low, wide] = CROP, k = side / wide, size = Math.ceil(BOX * k), film = this.film ??= new WebGLRenderTarget(size, size, { samples: 4, generateMipmaps: false });
    if (film.width !== size) film.setSize(size, size);
    this.paint(pose, shut, undefined, renderer, film);
    const raw = new Uint8Array(side * side * 4), data = new Uint8ClampedArray(raw.length);
    renderer.readRenderTargetPixels(film, Math.round(left * k), Math.round(low * k), side, side, raw);
    // 읽어 온 줄은 아래가 먼저이고, 가장자리의 색에는 투명한 만큼이 곱해져 있다.
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const from = ((side - 1 - y) * side + x) * 4, to = (y * side + x) * 4, a = raw[from + 3];
      for (let i = 0; i < 3; i++) data[to + i] = a ? raw[from + i] * 255 / a : 0;
      data[to + 3] = a;
    }
    return { w: side, h: side, data };
  }

  private paint(pose: KittenPose, shut: boolean, lamp: string | undefined, renderer: WebGLRenderer, target: WebGLRenderTarget): void {
    const { model, sun, rim, clear } = this, was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), [sunny, back, color] = LAMP[lamp ?? ''] ?? [1, 1, 0xcdd8ff];
    sun.intensity = 1.7 * sunny; rim.intensity = 5.5 * back; rim.color.set(color);
    model.eyes(shut); model.pose(pose);
    renderer.getClearColor(clear);
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(this.scene, this.lens);
    renderer.setRenderTarget(was); renderer.setClearColor(clear, alpha);
  }

  /** 화면의 판에서 발을 원점으로 잰 자리(칸)가 몸 위인가: 머리와 몸을 두 타원으로 본다. */
  hit(u: number, v: number, lying: boolean): boolean {
    const inside = (x: number, y: number, rx: number, ry: number) => ((u - x) / rx) ** 2 + ((v - y) / ry) ** 2 <= 1;
    return lying ? inside(0, 0.2, 0.5, 0.26) : inside(0, 0.42, 0.28, 0.26) || inside(0, 0.17, 0.2, 0.22);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.face.dispose(); this.body.material.dispose(); this.shade.material.dispose();
    this.model.dispose(); this.target.dispose(); this.film?.dispose();
  }
}
