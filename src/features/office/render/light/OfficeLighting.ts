/**
 * 사무실 불을 끈 실내(v1.172.0) — 밤 사무실 실험실에서 한솔이 보고 고른 동적 조명을 진짜 사무실에 얹는다.
 *
 * 불이 켜져 있으면(처음 · 보통) **아무것도 하지 않는다**: 재질도 빛도 그림자도 그대로라 불을 끈 적이 없는 사무실과 같은 그림이다.
 * 누가 실내 불을 끄면(같이 있는 모두에게 — officeDeed.ts 의 k:'i'), 지금 보는 곳이 실내인 동안만 세 가지 가운데 하나로 그린다:
 *  - 'lit'  : 이 PC 의 '조명 효과'가 켜져 있다. 장면의 재질을 빛 재질로 바꿔 끼우고(officeLit.ts) 사무실의 시각에 맞는 바깥빛 · 창빛 ·
 *             모니터 불빛 · 사람마다의 손전등(그림자 포함)으로 비춘다.
 *  - 'dim'  : '조명 효과'를 껐다(느린 PC). 재질은 그대로 두고 화면을 방의 밝기만큼 어둡게 곱하기만 한다 — 그림자 · 손전등은 없다.
 *  - 'off'  : 불이 켜져 있거나, 테라스에 있거나, 꾸미는 중이다. 바꿔 끼운 재질을 모두 되돌린다.
 * 불을 켤 때는 형광등처럼 두어 번 깜빡이다 켜지고(움직임 '최소'면 바로), 끌 때는 바로 꺼진다(실험실과 같다).
 *
 * 화면 해상도로 따로 그리는 것(보드 · 또렷한 책상 소품)은 빛 재질로 바꿀 수 없어, 방의 밝기만큼 곱해 어둡게만 한다(dim).
 * 이 파일은 무대(OfficeStage)가 한 장마다 부른다: step → (lit 이면) prepare → 그리기 → dim.
 */
import {
  AddEquation, CustomBlending, EqualStencilFunc, KeepStencilOp, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SrcColorFactor, ZeroFactor,
} from 'three';
import type { Color, Object3D, WebGLRenderer } from 'three';
import { officeColor } from '../officeColor.ts';
import { readOfficeRenderSettings } from '../officeRenderSettings.ts';
import type { OfficeLayout, OfficeProp, OfficeWallItem } from '../../../../shared/officeLayout.ts';
import { OFFICE_HAND_ON, officeGlowOn, officeLightGlows, officeLightOutside, officeMixHex } from '../../domain/officeLightSky.ts';
import type { OfficeGlow, OfficeLightSky } from '../../domain/officeLightSky.ts';
import { OFFICE_FINE_LAYER, OFFICE_FINE_MARK } from '../officeDeskFine.ts';
import { OfficeLitSwap, createOfficeLightLook } from './officeLit.ts';
import { OfficeLights } from './officeLights.ts';
import { officeFlashlightCookie, officeWindowCookie } from './officeLightCookies.ts';

export type OfficeLightMode = 'off' | 'dim' | 'lit';

/** 손전등을 든 사람 하나(무대가 고른다 — 보이는 실내에 서 있고, 손전등을 켜 둔 사람). angle 은 세계의 방향(라디안, 0 이 북(-z), 시계 방향). */
export interface OfficeLightHand { u: string; x: number; z: number; angle: number; lift: number; aim?: { x: number; z: number } | null }

export interface OfficeLightInput {
  /** 실내 불이 꺼져 있다(모두의 것). */
  dark: boolean;
  /** 지금 보는 곳이 실내이고 꾸미는 중이 아니다. */
  indoor: boolean;
  /** 이 PC 의 '조명 효과'. */
  fx: boolean;
  /** 사무실의 시각(분)과 날씨(테라스 날씨 창). */
  minutes: number;
  weather: string;
  /** 블라인드를 모두 내린 것(날씨 창 — 2 면 창빛이 들지 않는다). */
  blind: 0 | 1 | 2;
  /** 나(빛을 고르는 기준 — 가까운 창 · 가구 · 사람부터). */
  me: { x: number; z: number };
  /** 손전등을 든 사람들(첫째가 나라면 나). */
  hands: readonly OfficeLightHand[];
  /** 움직임 '최소'. */
  reduce: boolean;
  /** 방구 불의 불빛(render/OfficeFire.ts — v1.173.0). 빛나는 가구보다 먼저 점광원을 차지한다(그림자는 없다). */
  fires?: readonly OfficeLightFire[];
  /** 얼음땡의 정전(v1.177.0): 시각 · 날씨와 상관없이 윤곽만 남을 만큼 어둡게 곱한다. 이때 fx 는 늘 거짓이다(재질을 새로 짓느라 멈칫하지 않게). */
  gloom?: boolean;
}

/** 불빛 하나: 자리 · 색 · 세기 · 닿는 거리 · 줄어드는 빠르기. */
export interface OfficeLightFire { x: number; y: number; z: number; color: number; power: number; reach: number; decay: number }

const FLUOR_FLICKER_SECONDS = 0.42;
/** 조명 효과를 끈 화면(dim)의 가장 어두운 밝기: 모니터 불빛도 손전등도 없으므로, 밤에도 사람과 가구가 보이게 이만큼은 남긴다. */
const DIM_FLOOR = 0.42;
/** 손전등: 실험실의 기본 빛 폭(0.35)의 각 · 세기 · 색. */
const HAND = { angle: 0.38, intensity: 30.5, tint: 0xfff1d0, distance: 18, decay: 1.3, penumbra: 0.35, reach: 4, height: 1.2, ahead: 0.45 } as const;
/** 남의 손전등이 새 방향으로 도는 빠르기(1초에 얼마나 따라가나). */
const HAND_TURN = 9;
/** 정전의 밝기(곱하기 색). 바로 앞의 가구는 알아보고, 멀리 선 사람은 알아보기 어렵다. */
const GLOOM = [0.13, 0.14, 0.21] as const;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const DIM_FRAGMENT = 'uniform vec3 shade;\nvoid main() { gl_FragColor = vec4(shade, 1.0); }';
const DIM_VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

function dimMaterial(stencil: boolean, shade: { value: Color }): ShaderMaterial {
  const material = new ShaderMaterial({
    uniforms: { shade }, vertexShader: DIM_VERTEX, fragmentShader: DIM_FRAGMENT,
    // 밑에 그려진 색에 곱한다: 결과 = 밑의 색 × shade.
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: SrcColorFactor,
    depthTest: false, depthWrite: false, transparent: true,
  });
  if (stencil) {
    material.stencilWrite = true;
    material.stencilFunc = EqualStencilFunc;
    material.stencilRef = OFFICE_FINE_MARK;
    material.stencilFail = KeepStencilOp; material.stencilZFail = KeepStencilOp; material.stencilZPass = KeepStencilOp;
  }
  return material;
}

export class OfficeLighting {
  readonly look = createOfficeLightLook();
  /** 수조 유리(또렷한 층)도 이 빛을 받는 중인가. */
  private lightGlass = false;
  private readonly swap: OfficeLitSwap;
  private readonly lights = new OfficeLights();
  private readonly windowCookie = officeWindowCookie();
  private readonly blindCookie = officeWindowCookie(true);
  private readonly handCookie = officeFlashlightCookie();
  private windows: OfficeWallItem[] = [];
  private glows: OfficeGlow[] = [];
  private chosenWindows: OfficeWallItem[] = [];
  private chosenGlows: OfficeGlow[] = [];
  private pickLeft = 0;
  /** 형광등이 켜진 정도(0~1). 처음은 켜져 있다. */
  private fluor = 1;
  private flick = 0;
  /** 남의 손전등의 지금 방향(돌아가는 중). */
  private readonly turning = new Map<string, number>();
  private sky: OfficeLightSky = officeLightOutside(13 * 60, 'sun');
  private root: Object3D | null = null;
  private swapped = false;
  /** 장면에 빛 묶음을 넣어 두었나. */
  private attached = false;
  mode: OfficeLightMode = 'off';
  /** 이번 장의 방 밝기(곱하기 색). */
  private readonly shade: { value: Color } = { value: officeColor(0xffffff) };
  private readonly dimScene = new Scene();
  private readonly dimStencilScene = new Scene();
  private readonly dimCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly dimGeometry = new PlaneGeometry(2, 2);
  private readonly dimPlain = dimMaterial(false, this.shade);
  private readonly dimStencil = dimMaterial(true, this.shade);
  /** 확인용: 바꿔 끼우지 못한 재질 수. */
  unknown = 0;

  constructor(private readonly renderer: WebGLRenderer, look: { bands: number; dither: number }) {
    this.swap = new OfficeLitSwap(this.look);
    this.setLook(look);
    const plain = new Mesh(this.dimGeometry, this.dimPlain), fenced = new Mesh(this.dimGeometry, this.dimStencil);
    plain.frustumCulled = false; fenced.frustumCulled = false;
    this.dimScene.add(plain); this.dimStencilScene.add(fenced);
  }

  /** 도트 명암(명암 단 · 점 섞기). */
  setLook(look: { bands: number; dither: number }): void {
    this.look.bands.value = look.bands;
    this.look.dither.value = look.dither;
  }

  /** 배치가 바뀌었다: 창과 빛나는 가구를 다시 센다. */
  setLayout(layout: Pick<OfficeLayout, 'wallItems' | 'props'>, extraProps: readonly OfficeProp[] = []): void {
    this.windows = layout.wallItems.filter((item) => item.kind === 'window' || item.kind === 'terrace');
    this.glows = officeLightGlows([...layout.props, ...extraProps]);
    this.pickLeft = 0;
  }

  /**
   * 이번 장의 빛을 정한다. 돌려주는 animating 이 참이면 다음 장도 그려야 한다(형광등이 깜빡이는 중 · 남의 손전등이 도는 중).
   */
  step(input: OfficeLightInput, dt: number): { mode: OfficeLightMode; animating: boolean } {
    let animating = false;
    // 형광등: 켤 때는 두어 번 깜빡이다 켜지고, 끌 때는 바로 꺼진다.
    if (input.dark) { this.fluor = 0; this.flick = 0; }
    else if (this.fluor < 1) {
      this.flick += dt;
      const f = this.flick;
      this.fluor = input.reduce || f > FLUOR_FLICKER_SECONDS ? 1 : (f < 0.06 || (f > 0.16 && f < 0.22)) ? 0.85 : 0.08;
      animating = this.fluor < 1;
    }
    const want: OfficeLightMode = !input.indoor || this.fluor >= 1 ? 'off' : input.fx ? 'lit' : 'dim';
    this.mode = want;
    this.sky = officeLightOutside(input.minutes, input.weather);
    const on = this.fluor, sky = this.sky;
    // 주변광: 불이 켜진 만큼 흰빛(원래 사무실의 색 그대로), 꺼진 만큼 바깥빛.
    const ambient = sky.ambient * (1 - on) + on;
    const tint = ambient > 0 ? Math.min(1, on / ambient) : 0;
    const ambientColor = officeMixHex(sky.ambientColor, 0xffffff, tint);
    this.lights.setAmbient(ambientColor, ambient);
    this.lights.setSky(sky.skyColor, 0x2a2420, sky.sky * (1 - on));
    // 따로 그리는 것(보드 · 책상 소품)과 '조명 효과'를 끈 화면을 곱할 색: 주변광 + 하늘빛의 반.
    // 사무실은 적은 색을 그대로 화면에 낸다(officeColor.ts) — 바꾸지 않고 담는다.
    const c = officeColor(ambientColor), top = officeColor(sky.skyColor);
    const level = ambient, up = sky.sky * (1 - on) * 0.5;
    this.shade.value.setRGB(Math.min(1, c.r * level + top.r * up), Math.min(1, c.g * level + top.g * up), Math.min(1, c.b * level + top.b * up));
    if (want === 'dim') {
      const shade = this.shade.value, most = Math.max(shade.r, shade.g, shade.b);
      if (input.gloom) shade.setRGB(...GLOOM);
      else if (most < DIM_FLOOR) shade.multiplyScalar(DIM_FLOOR / Math.max(most, 0.01));
    }
    if (want !== 'lit') return { mode: want, animating };

    const dark = 1 - on, me = input.me;
    this.pickLeft -= dt;
    if (this.pickLeft <= 0) {
      this.pickLeft = 0.5;
      const near = (x: number, z: number) => (x - me.x) ** 2 + (z - me.z) ** 2;
      this.chosenWindows = [...this.windows].sort((a, b) => near(...mid(a)) - near(...mid(b))).slice(0, this.lights.windowSpots.length);
      this.chosenGlows = [...this.glows].filter((glow) => officeGlowOn(glow, sky)).sort((a, b) => near(a.x, a.z) - near(b.x, b.z)).slice(0, this.lights.points.length);
    }
    // 창빛: 창마다 바깥에서 안으로 비추는 스포트라이트(창틀 무늬). 해가 기울면 빛 조각도 비스듬히 들어온다.
    const elev = Math.max(4, sky.elevation) * Math.PI / 180;
    this.lights.windowSpots.forEach((spot, i) => {
      const item = this.chosenWindows[i];
      if (!item || input.blind === 2) { OfficeLights.off(spot); return; }
      const [cx, cz] = mid(item);
      const out = outward(item.side), along: [number, number] = [-out[1], out[0]];
      const height = (item.y0 + item.y1) / 2, back = 6, slide = sky.azimuth * 3, rise = back * Math.tan(elev);
      spot.position.set(cx + out[0] * back + along[0] * slide, height + rise, cz + out[1] * back + along[1] * slide);
      const reach = (height + 0.2) / Math.tan(elev);
      spot.target.position.set(cx - out[0] * reach - along[0] * slide * 0.4, 0, cz - out[1] * reach - along[1] * slide * 0.4);
      const width = Math.abs(item.to - item.from), tall = Math.max(0.6, item.y1 - item.y0);
      const dist = spot.position.distanceTo(spot.target.position);
      spot.angle = Math.min(1.2, Math.atan((Math.max(width, tall) * 0.62) / Math.max(1, dist - reach * 0.2)));
      spot.distance = 0; spot.decay = 0; spot.penumbra = 0.15;
      OfficeLights.on(spot, sky.sunColor, sky.sun * Math.PI * dark, item.blind || input.blind === 1 ? this.blindCookie : this.windowCookie);
    });
    // 빛나는 가구(켜진 모니터 등). 깜빡이지 않는다 — 불 꺼진 사무실이 가만히 있을 때는 다시 그리지 않게.
    // 방구 불이 타는 동안에는 그 불빛이 앞의 점광원을 차지하고, 빛나는 가구는 남은 것을 가까운 순서로 쓴다.
    const fires = input.fires ?? [];
    this.lights.points.forEach((point, i) => {
      const fire = fires[i];
      if (fire) {
        point.position.set(fire.x, fire.y, fire.z);
        point.color.copy(officeColor(fire.color));
        point.distance = fire.reach;
        point.decay = fire.decay;
        point.intensity = fire.power * dark;
        return;
      }
      const glow = this.chosenGlows[i - fires.length];
      if (!glow) { point.intensity = 0; return; }
      point.position.set(glow.x, glow.y, glow.z);
      point.color.copy(officeColor(glow.color));
      point.distance = glow.reach;
      point.decay = 1.5;
      point.intensity = glow.power * lerp(0.35, 1, sky.monitors) * dark;
    });
    // 손전등: 나와 가까운 사람부터 셋은 그림자가 지고, 그다음 둘은 그림자 없이.
    const hands = [...input.hands].sort((a, b) => (a.x - me.x) ** 2 + (a.z - me.z) ** 2 - ((b.x - me.x) ** 2 + (b.z - me.z) ** 2));
    const spots = [...this.lights.shadowSpots, ...this.lights.handSpots];
    const seen = new Set<string>();
    spots.forEach((spot, i) => {
      const hand = hands[i];
      if (!hand) { OfficeLights.off(spot); return; }
      seen.add(hand.u);
      // 남의 손전등은 새 방향으로 부드럽게 돈다(16방위로 오므로). 내 것(aim 이 있다)은 마우스 그대로.
      let angle = hand.angle;
      if (!hand.aim) {
        const was = this.turning.get(hand.u);
        if (was !== undefined && !input.reduce) {
          const gap = wrapAngle(hand.angle - was);
          angle = Math.abs(gap) < 0.01 ? hand.angle : was + gap * Math.min(1, dt * HAND_TURN);
          if (Math.abs(gap) >= 0.01) animating = true;
        }
        this.turning.set(hand.u, angle);
      }
      const dx = Math.sin(angle), dz = -Math.cos(angle);
      const aimX = hand.aim?.x ?? hand.x + dx * HAND.reach, aimZ = hand.aim?.z ?? hand.z + dz * HAND.reach;
      const len = Math.hypot(aimX - hand.x, aimZ - hand.z) || 1;
      // 손전등은 몸보다 조금 앞에서 나온다 — 내 그림이 내 빛을 가리지 않게.
      spot.position.set(hand.x + (aimX - hand.x) / len * HAND.ahead, HAND.height + hand.lift, hand.z + (aimZ - hand.z) / len * HAND.ahead);
      spot.target.position.set(aimX, 0.25, aimZ);
      spot.angle = HAND.angle; spot.penumbra = HAND.penumbra; spot.distance = HAND.distance; spot.decay = HAND.decay;
      OfficeLights.on(spot, HAND.tint, HAND.intensity * dark, this.handCookie);
    });
    for (const u of [...this.turning.keys()]) if (!seen.has(u)) this.turning.delete(u);
    return { mode: want, animating };
  }

  /** 현재 손전등의 그림자를 받는 물체가 있다면 화면에서 보이지 않는 물체도 빛을 가릴 수 있다. */
  get activeShadows(): boolean {
    return this.mode === 'lit' && this.lights.shadowSpots.some(spot => spot.shadow.autoUpdate && spot.intensity > 0);
  }

  /** 그리기 바로 앞(lit 일 때): 빛 묶음을 장면에 넣고 재질을 빛 재질로 맞춘다. 그림자는 이번 장에 한 번만 다시 그린다. */
  prepare(root: Object3D, glass = false): void {
    if (this.root && this.root !== root) this.release();
    this.root = root;
    if (glass !== this.lightGlass) {
      // 실제 광원을 두 층에서 함께 쓴다. 그림자 지도는 첫 번째(사무실) 층에서만 갱신한다.
      for (const node of this.lights.group.children) {
        if (glass) node.layers.enable(OFFICE_FINE_LAYER);
        else node.layers.disable(OFFICE_FINE_LAYER);
      }
      this.lightGlass = glass;
    }
    if (!this.attached) { root.add(this.lights.group); this.attached = true; }
    // 손전등 기능 자체가 꺼진 버전에서는 빛이 0인 손전등 다섯 개와 빈 그림자 지도 세 장을
    // 셰이더에서 뺀다. 기능을 다시 켠 버전에서는 사람이 드나들 때마다 재질을 새로 짓지 않도록
    // 같은 수를 유지한다. 실제 손전등 입력이 들어오면 기능 설정과 관계없이 빛을 보존한다.
    const optimized = readOfficeRenderSettings().optimized;
    const active = this.activeShadows;
    const includeHands = !optimized || OFFICE_HAND_ON || active || this.lights.handSpots.some(s => s.intensity > 0);
    for (const spot of this.lights.shadowSpots) spot.visible = includeHands;
    for (const spot of this.lights.handSpots) spot.visible = includeHands;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = !optimized || active ||
      (includeHands && this.lights.shadowSpots.some(spot => spot.shadow.needsUpdate));
    this.swap.sync(root);
    this.swapped = true;
    this.unknown = this.swap.unknown;
  }

  /** lit 이 아닌 장: 바꿔 끼운 것을 되돌리고 빛 묶음을 뺀다(불이 켜진 사무실은 원래 그대로). */
  release(): void {
    const root = this.root;
    if (!root) return;
    if (this.swapped) { this.swap.restore(root); this.swapped = false; }
    if (this.attached) { root.remove(this.lights.group); this.attached = false; }
    this.lights.allOff();
  }

  /** 이번 장의 방 밝기(곱하기 색의 가장 밝은 성분, 0~1). 방구 불빛이 뒤의 곱하기만큼 미리 키울 때 쓴다(officeFireGlow.ts). */
  get dimLevel(): number {
    const shade = this.shade.value;
    return Math.max(0.05, shade.r, shade.g, shade.b);
  }

  /** 이번 장의 곱하기 색(얼음땡의 정전은 옮겨 그리는 칸이 먼저 곱한다 — officeFireGlow.ts 의 fireGlowNight). */
  get tone(): Color { return this.shade.value; }

  /** 지금 그림판(또는 화면)에 그려진 것을 방의 밝기만큼 곱한다. fenced 면 또렷한 책상 소품이 그려진 점(스텐실)에만. */
  dim(fenced = false): void {
    const renderer = this.renderer;
    if (fenced) {
      const gl = renderer.getContext();
      if (!gl.getContextAttributes()?.stencil) return;
      renderer.render(this.dimStencilScene, this.dimCamera);
      return;
    }
    renderer.render(this.dimScene, this.dimCamera);
  }

  dispose(): void {
    this.release();
    this.swap.dispose();
    this.lights.dispose();
    this.windowCookie.dispose(); this.blindCookie.dispose(); this.handCookie.dispose();
    this.dimGeometry.dispose(); this.dimPlain.dispose(); this.dimStencil.dispose();
  }
}

function mid(item: OfficeWallItem): [number, number] {
  const c = (item.from + item.to) / 2;
  return item.side === 'N' || item.side === 'S' ? [c, item.line] : [item.line, c];
}

/** 방에서 본 벽의 바깥쪽(x, z). */
function outward(side: OfficeWallItem['side']): [number, number] {
  return side === 'N' ? [0, -1] : side === 'S' ? [0, 1] : side === 'W' ? [-1, 0] : [1, 0];
}
