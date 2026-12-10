/**
 * 사무실 무대 — 렌더러, 낮은 해상도 그림판, 카메라, 반복 그리기, 입력을 쥔다. 화면을 떠날 때 dispose() 한 번으로 전부 치운다.
 *
 * 한 장을 그리는 순서:
 *   1. 도트 세계(scene.world)를 낮은 해상도 그림판에 그린다(깊이 24비트).
 *   2. 화면에 선명한 층(scene.sharp, 보드)을 먼저 그린다.
 *   3. 그 위에 그림판을 정수 배로 뚝뚝 끊어 키워 덮는다. 보드 자리는 그림판에 구멍이 나 있어 선명한 층이 비친다.
 *
 * 부하 규칙(설계 6.2): 창이 안 보이면 반복 그리기를 세운다. 움직이는 것이 없으면 다시 그리지 않는다.
 * 창이 보이지만 다른 프로그램에서 일하는 중이면 초당 15장으로 낮춘다.
 *
 * 입력을 받는 자리: 키는 window 의 keydown·keyup(onKeyDown·onKeyUp), 바닥 누르기는 캔버스의 pointerdown(onPointerDown).
 * 규칙(어떤 키를 받고 언제 무시하는지)은 domain/officeInput.ts 에 있다.
 *
 * 배치와 꾸미기 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥔다. 무대는 그것을 지켜보다가(watch) 바뀐 것만
 * 다시 짓고(syncDeco) 한 장 그린다. 꾸미기 모드에서는 마우스가 걷기 대신 가구를 놓고 고르고 끌거나, 바닥을 깔고 걷어 내거나,
 * 벽에 문·창문·보드를 붙인다. 꾸미는 동안에만 휠로 물러나 사무실 전체를 본다(onWheel).
 *
 * 벽 가림: 한 장마다 scene.stepWalls 에 내 자리를 넘긴다 — 나를 가리는 가로 벽이 낮은 턱으로 내려간다.
 *
 * 그림: 내 캐릭터와 직접 그린 그림은 domain/officeArtStore.ts 의 OfficeArtStore 가 쥔다. 무대는 그것을 지켜보다가(watch)
 * 바뀐 그림만 장면에 다시 올리고(onArt) 한 장 그린다 — 도트 편집기에서 점을 찍는 즉시 사무실에 보인다.
 */
import {
  CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import type { Texture } from 'three';
import { OFFICE_TEXEL } from '@/shared/officeLayout';
import type { OfficeFacing, OfficeLayout } from '@/shared/officeLayout';
import type { OfficeArtChange, OfficeArtStore } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import type { OfficePlaceShape } from '../domain/officeDeco';
import { officePropSize, officeSeats } from '../domain/officeFurniture';
import type { OfficeSeat } from '../domain/officeFurniture';
import { readBackgroundActivityState, subscribeBackgroundActivity } from '@/utils/backgroundActivity';
import { createFrameLoop } from '@/utils/frameLoop';
import type { FrameInfo, FrameLoop } from '@/utils/frameLoop';
import {
  easeOfficeFocus, officeCameraFocus, officeCameraPose, officeDeviceDotScale, officeDotScale, officeExpandBounds, officeLowResView,
  officeViewFits, officeZoomMaxStep, officeZoomView,
} from '../domain/officeCamera';
import type { OfficeBounds } from '../domain/officeCamera';
import { officeNearestFree } from '../domain/officeGrid';
import type { OfficeGrid } from '../domain/officeGrid';
import { OFFICE_SEAT_REACH, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTypingTarget, officeDrawPace, officeEditKey, officeKeyDirection } from '../domain/officeInput';
import type { OfficeDrawPace } from '../domain/officeInput';
import { createOfficeWalker, officeWalkerBusy, sendOfficeWalker, stepOfficeWalker } from '../domain/officeMove';
import type { OfficeWalker } from '../domain/officeMove';
import type { OfficeAim } from '../domain/officeRooms';
import { OFFICE_GROUND_MARGIN, OfficeScene } from './OfficeScene';
import type { OfficeBoardKind, OfficePerson } from './OfficeScene';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from './officeColor';

export interface OfficeStageOptions {
  /** 배치와 꾸미기 상태. 무대는 읽고 지켜보기만 한다(마우스로 한 일은 이 store 의 함수로 넘긴다). */
  deco: OfficeDecoStore;
  /** 내 캐릭터 그림과 직접 그린 그림. 무대는 읽고 지켜보기만 한다. */
  art: OfficeArtStore;
  /** 설정 '움직임: 최소' 또는 OS 동작 줄이기. 카메라 이동을 바로 끝난 모습으로 바꾼다(걷는 모습은 정보라서 남긴다). */
  reduceMotion: boolean;
  /** 그래픽 연결이 끊겨 더 그릴 수 없게 됐을 때. */
  onContextLost: () => void;
  /** F 로 할 수 있는 일이 바뀌었다(화면 아래 한 줄 안내). 없으면 ''. */
  onPrompt?: (text: string) => void;
}

/** 점검용 손잡이(개발 실행에서만 window.__bflowOffice 로 열린다). */
export interface OfficeDevHandle {
  stats(): {
    draws: number; scale: number; lowWidth: number; lowHeight: number; deviceWidth: number; deviceHeight: number; depthBits: number;
    me: { x: number; z: number; dir: OfficeFacing; moving: boolean }; busy: boolean; pace: OfficeDrawPace;
    geometries: number; textures: number; live: number;
    /** 놓인 가구 수, 앉아 있는지, 꾸미기 모드인지, F 안내 글. */
    props: number; seated: boolean; editing: boolean; prompt: string;
    /** 방의 수, 내려가 있는 가로 벽의 수, 휠로 물러난 단계와 그때의 축소 배수. */
    rooms: number; wallsDown: number; zoom: number; minify: number;
    /** 직접 그린 그림의 수, 내 캐릭터를 고친 적이 있는지. */
    arts: number; avatarCustom: boolean;
  };
  /** 바닥의 (x, z) 를 누른 것처럼 걸어가게 한다. */
  walkTo(x: number, z: number): boolean;
  /** 사람을 바로 옮겨 놓는다. */
  place(x: number, z: number, dir: OfficeFacing): void;
  /** 바닥의 (x, z) 가 화면의 어디인지(브라우저 좌표). 진짜 마우스로 그 자리를 누를 때 쓴다. */
  toClient(x: number, z: number): { x: number; y: number } | null;
  /** 꾸미기 상태를 쥔 곳. */
  deco: OfficeDecoStore;
  /** 내 캐릭터 그림과 직접 그린 그림을 쥔 곳. */
  art: OfficeArtStore;
  /** 휠을 n 칸 굴린 것처럼 물러나거나(+) 다가간다(-). 꾸미기 모드에서만 먹는다. */
  zoomBy(steps: number): void;
  /** 벽 가림 처리를 끄고 켠다(전후 비교용). */
  setWallDrop(on: boolean): void;
}

declare global {
  interface Window {
    __bflowOffice?: OfficeDevHandle;
    /** 마지막으로 치운 무대가 남긴 것(전부 0 이어야 한다). */
    __bflowOfficeLeft?: { geometries: number; textures: number; live: number };
  }
}

/** minify: 1배 도트에서 더 물러났을 때 같은 그림판에 몇 배 넓은 범위를 담는지(평소 1). */
interface StageView { scale: number; minify: number; lowW: number; lowH: number; offsetX: number; offsetY: number }

/** 휠을 이만큼 굴리면 한 단계다(보통 마우스의 한 칸이 100). */
const WHEEL_STEP = 60;

let liveStages = 0;

/** 보드의 빈 판. 내용은 보드 PR 에서 채운다. 캔버스에 그려 화면 해상도로 선명하게 보인다. */
function paintEmptyBoard(kind: OfficeBoardKind, width: number, height: number, anisotropy: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round(width * 128)); canvas.height = Math.max(8, Math.round(height * 128));
  const g = canvas.getContext('2d');
  if (g) {
    const w = canvas.width, h = canvas.height;
    if (kind === 'notice') {
      g.fillStyle = '#b98a5a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { g.fillStyle = i % 3 ? '#ad7f52' : '#c49867'; g.fillRect((i * 53) % w, (i * 97) % h, 2, 2); }
    } else if (kind === 'calendar') {
      g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    } else {
      g.fillStyle = '#f6f5f1'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e6e3dc'; g.lineWidth = 1;
      for (let x = 32; x < w; x += 32) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
      for (let y = 32; y < h; y += 32) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  return texture;
}

export class OfficeStage {
  private readonly host: HTMLElement;
  private readonly options: OfficeStageOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(30, 1, 1, 500);
  private lowTarget: WebGLRenderTarget | null = null;
  private readonly blitScene = new Scene();
  private readonly blitCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private blitGeometry: PlaneGeometry | null = null;
  private blitMaterial: ShaderMaterial | null = null;
  private scene: OfficeScene | null = null;
  private readonly deco: OfficeDecoStore;
  private offDeco: (() => void) | null = null;
  private readonly art: OfficeArtStore;
  private offArt: (() => void) | null = null;
  /** 지금 화면에 지어 둔 배치·미리 보기·끄는 가구. 달라졌을 때만 다시 짓는다. */
  private shownLayout: OfficeLayout | null = null;
  private shownShape: OfficePlaceShape | null = null;
  private shownDrag: string | null = null;
  private grid!: OfficeGrid;
  private bounds!: OfficeBounds;
  private walker!: OfficeWalker;
  private me: OfficePerson | null = null;
  /** 앉아 있는 의자(가구 id). 서 있으면 null. */
  private seatId: string | null = null;
  private prompt = '';
  private readonly keys = new Set<string>();
  private focus = { x: 0, z: 0 };
  /** 다음 장에서 카메라를 목표에 바로 붙인다(처음 그릴 때). */
  private snapCamera = true;
  private reduce: boolean;
  private view: StageView | null = null;
  private deviceW = 0;
  private deviceH = 0;
  /** 꾸미는 동안 휠로 물러난 단계(0 = 평소). 꾸미기를 끄면 0 으로 돌아간다. */
  private zoomStep = 0;
  private wheelSum = 0;
  private clearColor = officeColor(0x0f1117);
  private loop: FrameLoop | null = null;
  private pace: OfficeDrawPace = { draw: false, maxFps: undefined };
  private busy = true;
  private draws = 0;
  private lost = false;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private offActivity: (() => void) | null = null;
  private devHandle: OfficeDevHandle | null = null;
  private readonly raycaster = new Raycaster();
  private readonly floor = new Plane(new Vector3(0, 1, 0), 0);
  private readonly pointer = new Vector2();
  private readonly hit = new Vector3();

  /** WebGL 을 켤 수 없으면 던진다. 그때는 아무것도 남기지 않는다. */
  constructor(host: HTMLElement, options: OfficeStageOptions) {
    this.host = host; this.options = options; this.reduce = options.reduceMotion; this.deco = options.deco; this.art = options.art;
    // 시작할 때마다 새 캔버스: 치울 때 일부러 끊은 그래픽 연결은 다시 쓸 수 없다.
    const canvas = document.createElement('canvas');
    canvas.className = 'office-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    this.canvas = canvas;
    let renderer: WebGLRenderer;
    try {
      // 저전력 그래픽을 먼저 고른다 — AE·Moho 가 쓰는 그래픽카드를 차지하지 않게.
      renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    } catch (error) {
      canvas.remove();
      throw error;
    }
    if (renderer.getContext().isContextLost()) {
      renderer.dispose();
      canvas.remove();
      throw new Error('WebGL context is not available.');
    }
    this.renderer = renderer;
    liveStages += 1;
    try {
      this.start();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private start(): void {
    const { renderer, canvas, host } = this;
    renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
    renderer.autoClear = false;
    // 화면의 실제 점 단위로 직접 다룬다(도트를 정수 배로 맞추기 위해).
    renderer.setPixelRatio(1);
    // 깊이는 24비트(three 0.186 의 기본). 16비트면 벽과 보드가 겹쳐 줄무늬로 깜빡인다.
    this.lowTarget = new WebGLRenderTarget(4, 4, { minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
    this.blitGeometry = new PlaneGeometry(2, 2);
    this.blitMaterial = new ShaderMaterial({
      uniforms: { map: { value: this.lowTarget.texture } },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv;\nvoid main() { gl_FragColor = texture2D(map, vUv); }',
      transparent: true, depthTest: false, depthWrite: false,
    });
    const blit = new Mesh(this.blitGeometry, this.blitMaterial);
    blit.frustumCulled = false;
    this.blitScene.add(blit);

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.scene = new OfficeScene((kind, width, height) => paintEmptyBoard(kind, width, height, anisotropy));
    this.walker = createOfficeWalker(this.deco.getState().deco.layout.spawn);
    // 직접 그린 그림을 가구보다 먼저 올린다(그 그림으로 놓은 가구가 처음부터 그려지게).
    const drawn = this.art.getState();
    for (const piece of drawn.arts) this.scene.setArt(piece.id, piece.pixels);
    this.me = this.scene.addPerson(drawn.avatar);
    this.offArt = this.art.watch(this.onArt);
    // 서 있는 사람 위에는 가구를 놓지 않는다. 앉아 있으면 의자와 한 몸이라 세지 않는다.
    this.deco.setStanders(() => (this.seatId ? [] : [{ x: this.walker.x, z: this.walker.z }]));
    this.syncDeco();
    this.offDeco = this.deco.watch(this.syncDeco);
    this.scene.placePerson(this.me, this.walker);
    this.refreshClearColor();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.resizeObserver = new ResizeObserver((entries) => this.resize(entries[0]));
    try {
      // 화면의 실제 점 수를 그대로 받는다. 배율이 1.25 같은 값이어도 도트가 고르게 나온다.
      this.resizeObserver.observe(host, { box: 'device-pixel-content-box' });
    } catch {
      this.resizeObserver.observe(host);
    }
    this.themeObserver = new MutationObserver(() => { this.refreshClearColor(); this.loop?.invalidate(); });
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'class', 'style'] });
    this.offActivity = subscribeBackgroundActivity(this.onActivity);
    this.resize();
    this.applyPace();

    if (import.meta.env.DEV) {
      this.devHandle = {
        stats: () => ({
          draws: this.draws, scale: this.view?.scale ?? 0, lowWidth: this.view?.lowW ?? 0, lowHeight: this.view?.lowH ?? 0,
          deviceWidth: this.deviceW, deviceHeight: this.deviceH, depthBits: this.readDepthBits(),
          me: { x: this.walker.x, z: this.walker.z, dir: this.walker.dir, moving: this.walker.moving }, busy: this.busy, pace: this.pace,
          geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, live: liveStages,
          props: this.deco.getState().deco.layout.props.length, seated: this.seatId !== null, editing: this.deco.getState().edit.on, prompt: this.prompt,
          rooms: this.deco.getState().deco.layout.rooms.length, wallsDown: this.scene?.wallsDown() ?? 0, zoom: this.zoomStep, minify: this.view?.minify ?? 1,
          arts: this.art.getState().arts.length, avatarCustom: this.art.getState().custom,
        }),
        walkTo: (x, z) => { if (this.seatId) this.standUp(); return this.walkTo(x, z); },
        place: (x, z, dir) => {
          this.seatId = null;
          this.walker.x = x; this.walker.z = z; this.walker.dir = dir; this.walker.path = []; this.walker.goal = null;
          this.snapCamera = true;
          this.wake();
        },
        toClient: (x, z) => this.toClient(x, z),
        deco: this.deco,
        art: this.art,
        zoomBy: (steps) => this.zoomBy(steps),
        setWallDrop: (on) => { this.scene?.setWallDropEnabled(on); this.wake(); },
      };
      window.__bflowOffice = this.devHandle;
    }
  }

  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
  }

  /** 시작이 중간에 실패했을 때도 불린다. 그래서 무엇이든 아직 없을 수 있다. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    liveStages = Math.max(0, liveStages - 1);
    this.loop?.dispose();
    this.loop = null;
    this.offActivity?.();
    this.offDeco?.();
    this.offDeco = null;
    this.offArt?.();
    this.offArt = null;
    this.deco.setStanders(() => []);
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    const canvas = this.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    // 아래에서 그래픽 연결을 일부러 끊는다. 그 전에 떼어서, 화면을 떠나는 것이 '끊김'으로 보고되지 않게 한다.
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.keys.clear();
    this.scene?.dispose();
    this.scene = null;
    this.blitScene.clear();
    this.blitGeometry?.dispose();
    this.blitMaterial?.dispose();
    this.lowTarget?.dispose();
    if (this.devHandle) {
      window.__bflowOfficeLeft = { geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, live: liveStages };
      if (window.__bflowOffice === this.devHandle) delete window.__bflowOffice;
    }
    this.renderer.dispose();
    // 이미 끊긴 연결에는 끊는 기능이 남아 있지 않다. 다시 요청하면 경고만 찍힌다.
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
    canvas.remove();
  }

  /** 멈춰 있던 반복 그리기를 깨운다(키를 눌렀거나 갈 곳이 생겼을 때). */
  private wake(): void {
    this.busy = true;
    this.loop?.setStill(false);
  }

  private walkTo(x: number, z: number): boolean {
    const target = sendOfficeWalker(this.walker, this.grid, x, z);
    if (!target) return false;
    this.scene?.showMark(target.x, target.z);
    this.wake();
    return true;
  }

  /**
   * 꾸미기 상태가 바뀔 때마다 불린다: 배치가 달라졌으면 방·가구·충돌을 다시 맞추고, 격자·미리 보기·표시 네모를 지금 상태로 놓는다.
   * 그리고 한 장 다시 그리게 깨운다(그 뒤 움직이는 것이 없으면 다시 멈춘다).
   */
  private readonly syncDeco = (): void => {
    const scene = this.scene;
    if (!scene || this.disposed) return;
    const state = this.deco.getState(), layout = state.deco.layout, before = this.shownLayout;
    let rebuilt = false;
    if (layout !== before) {
      this.grid = this.deco.getGrid();
      const bounds = { x0: this.grid.x0, z0: this.grid.z0, x1: this.grid.x0 + this.grid.w, z1: this.grid.z0 + this.grid.d };
      const resized = !before || bounds.x0 !== this.bounds.x0 || bounds.z0 !== this.bounds.z0 || bounds.x1 !== this.bounds.x1 || bounds.z1 !== this.bounds.z1;
      this.bounds = bounds;
      if (!before || before.rooms !== layout.rooms || before.wallItems !== layout.wallItems) scene.setRoom(this.grid, layout);
      if (!before || before.props !== layout.props) { scene.setProps(layout.props); rebuilt = true; }
      this.shownLayout = layout;
      // 찍어 둔 길은 옛 배치로 찾은 것이다. 가구에 끼었으면 다음 장에서 가까운 빈칸으로 빠져나온다(stepOfficeWalker).
      this.walker.path = []; this.walker.goal = null;
      this.syncSeat();
      // 방의 크기가 달라지면 도트 굵기도 다시 고른다.
      if (before && resized) this.applyView();
    }
    const tool = state.edit.tool, flooring = state.edit.on && (tool === 'floor' || tool === 'erase');
    scene.setGridVisible(state.edit.on);
    scene.setGroundVisible(flooring);
    // 꾸미는 동안에는 방 사이의 가로 벽을 내려 둔다(가려진 바닥에도 놓을 수 있게). 벽에 붙일 때는 벽면이 보여야 하니 세운다.
    scene.setWallsAllDown(state.edit.on && tool !== 'wall');
    // 꾸미기를 끄면 물러났던 화면도 제자리로 돌아온다.
    if (!state.edit.on && this.zoomStep !== 0) { this.zoomStep = 0; this.applyView(); }
    const shape = this.deco.getPlaceShape();
    if (shape !== this.shownShape) { scene.setGhost(shape ? shape.parts : null); this.shownShape = shape; }
    const placement = this.deco.getPlacement(), selection = this.deco.getSelection();
    scene.placeGhost(placement ? placement.origin : null);
    // 끄는 동안은 그 가구만 옮겨 보여 준다. 놓지 못하고 끝났으면 원래 자리로 다시 짓는다.
    if (selection?.dragging) {
      const size = officePropSize(selection.prop);
      if (size) scene.movePropTo(selection.prop.id, selection.prop.x + size.w / 2, selection.prop.z + size.d / 2);
      this.shownDrag = selection.prop.id;
    } else if (this.shownDrag) {
      if (!rebuilt) scene.setProps(layout.props);
      this.shownDrag = null;
    }
    // 바닥 도구가 잡은 네모: 깔 자리는 놓을 수 있는 색, 걷어 낼 자리와 깔 수 없는 자리는 빨갛게.
    const area = this.deco.getFloorArea(), wallTarget = this.deco.getWallTarget();
    scene.setHighlight(
      placement ? placement.box : selection ? selection.box : area ? area.box : null,
      placement ? placement.ok : selection ? selection.ok : area ? area.ok && !area.erase : true,
    );
    scene.setWallMark(wallTarget, wallTarget ? wallTarget.ok : true);
    this.wake();
  };

  /** 그림이 바뀌었다: 그 그림만 장면에 다시 올리고 한 장 그린다. */
  private readonly onArt = (change: OfficeArtChange): void => {
    const scene = this.scene;
    if (!scene || this.disposed) return;
    if (change.type === 'avatar') {
      if (this.me) scene.setPersonArt(this.me, this.art.getState().avatar);
    } else if (change.type === 'art') {
      const piece = this.art.piece(change.id);
      if (piece) scene.setArt(piece.id, piece.pixels);
    } else {
      // 지운 그림: 그림을 치우고, 그 그림을 쓰던 미리 보기와 가구를 다시 짓는다(없는 그림으로 놓은 것은 지어지지 않는다).
      scene.dropArt(change.id);
      scene.setGhost(null); this.shownShape = null;
      scene.setProps(this.deco.getState().deco.layout.props);
      this.syncDeco();
    }
    this.wake();
  };

  private seatOf(id: string | null): OfficeSeat | null {
    if (!id) return null;
    return officeSeats(this.deco.getState().deco.layout.props).find((seat) => seat.id === id) ?? null;
  }

  /** 앉아 있는 의자가 옮겨지거나 돌려졌으면 같이 따라가고, 없어졌으면 일어난다. */
  private syncSeat(): void {
    if (!this.seatId) return;
    const seat = this.seatOf(this.seatId);
    if (seat) { this.walker.x = seat.x; this.walker.z = seat.z; this.walker.dir = seat.face; } else this.standUp();
  }

  /** 내 자리에 닿을 만큼 가까운지. */
  private nearMySeat(): OfficeSeat | null {
    const seat = this.seatOf(this.deco.getState().deco.mySeat);
    return seat && Math.hypot(this.walker.x - seat.x, this.walker.z - seat.z) < OFFICE_SEAT_REACH ? seat : null;
  }

  private sit(seat: OfficeSeat): void {
    this.seatId = seat.id;
    const walker = this.walker;
    walker.x = seat.x; walker.z = seat.z; walker.dir = seat.face; walker.path = []; walker.goal = null; walker.moving = false; walker.walkT = 0;
    this.keys.clear();
    this.wake();
  }

  /** 의자 앞(남쪽)의 가장 가까운 빈칸으로 일어난다. */
  private standUp(): void {
    if (!this.seatId) return;
    this.seatId = null;
    const walker = this.walker, free = officeNearestFree(this.grid, walker.x, walker.z + 1);
    if (free) { walker.x = free.x; walker.z = free.z; }
    walker.dir = 'D';
    this.wake();
  }

  /** F: 앉아 있으면 일어나고, 내 자리 가까이에 서 있으면 앉는다. (보드·사람과의 상호작용은 뒤 PR 에서 이 앞뒤에 끼운다.) */
  private interact(): void {
    if (this.seatId) { this.standUp(); return; }
    const seat = this.nearMySeat();
    if (seat) this.sit(seat);
  }

  private toClient(x: number, z: number): { x: number; y: number } | null {
    if (!this.view) return null;
    const rect = this.canvas.getBoundingClientRect(), { scale, lowW, lowH, offsetX, offsetY } = this.view;
    const v = this.hit.set(x, 0, z).project(this.camera);
    const px = (v.x + 1) / 2 * lowW * scale + offsetX, py = (v.y + 1) / 2 * lowH * scale + offsetY;
    return { x: rect.left + px * rect.width / this.deviceW, y: rect.bottom - py * rect.height / this.deviceH };
  }

  private readonly onActivity = (): void => {
    // 다른 프로그램으로 넘어가면 keyup 을 받지 못한다. 눌린 채로 남지 않게 비운다.
    if (!readBackgroundActivityState().focused && this.keys.size) { this.keys.clear(); this.wake(); }
    this.applyPace();
  };

  /** 창 상태에 맞춰 반복 그리기를 세우거나, 속도를 바꿔 다시 건다. */
  private applyPace(): void {
    if (this.disposed || this.lost) return;
    const state = readBackgroundActivityState();
    const pace = officeDrawPace(state);
    if (this.loop && pace.draw && pace.maxFps === this.pace.maxFps) return;
    if (!this.loop && !pace.draw) { this.pace = pace; return; }
    this.pace = pace;
    this.loop?.dispose();
    this.loop = null;
    if (!pace.draw) return;
    // 처음 한 장은 늘 그린다. 그 장에서 움직이는 것이 없으면 스스로 멈춘다.
    // 한 장의 시간 상한을 0.1초로 둔다 — 초당 15장(한 장 0.067초)에서도 걷는 빠르기가 그대로다. 그래도 한 걸음(0.36칸)이
    // 몸의 폭(0.54칸)보다 짧아 벽을 건너뛰지 않는다.
    this.loop = createFrameLoop(this.onFrame, { still: false, maxFps: pace.maxFps, maxDtMs: 100 });
  }

  private readonly onFrame = (_now: number, info: FrameInfo): boolean => {
    if (this.disposed || this.lost || !this.scene || !this.me) return true;
    // 크기가 아직 0(가려진 탭)이면 그리지 않는다. 크기가 생기면 resize 가 다시 그리게 한다.
    if (!this.view) { this.loop?.setStill(true); return true; }
    const dt = info.dtMs / 1000;
    const input = officeKeyDirection(this.keys), seated = this.seatId !== null;
    // 앉아 있는 동안은 걷지 않는다(의자 자리는 길을 막는 곳이라, 걷는 계산에 넣으면 밖으로 밀려난다).
    if (!seated) stepOfficeWalker(this.walker, this.grid, input, dt);
    this.scene.placePerson(this.me, this.walker, seated);
    const prompt = seated ? 'F 일어나기' : this.nearMySeat() ? 'F 내 자리에 앉기' : '';
    if (prompt !== this.prompt) { this.prompt = prompt; this.options.onPrompt?.(prompt); }
    const aspect = this.view.lowW / this.view.lowH, halfHeight = this.viewHalfHeight(this.view), bounds = this.cameraBounds();
    const target = officeCameraFocus(bounds, this.walker, halfHeight, aspect);
    const eased = this.snapCamera ? { ...target, settled: true } : easeOfficeFocus(this.focus, target, dt, this.reduce);
    this.snapCamera = false;
    this.focus = { x: eased.x, z: eased.z };
    const pose = officeCameraPose(this.focus, halfHeight, bounds);
    const camera = this.camera;
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
    camera.updateProjectionMatrix();
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrixWorld();
    this.scene.stretch.value = pose.stretch;
    const marking = this.scene.stepMark(dt, this.reduce);
    // 나를 가리는 가로 벽은 낮은 턱으로 내려간다. 내려가고 올라오는 동안은 계속 그린다.
    const dropping = this.scene.stepWalls(this.walker, dt, this.reduce);
    this.draw();
    this.busy = (!seated && (officeWalkerBusy(this.walker) || input.x !== 0 || input.z !== 0)) || !eased.settled || marking || dropping;
    this.loop?.setStill(!this.busy);
    return true;
  };

  private draw(): void {
    const { renderer, scene, lowTarget } = this;
    if (!scene || !lowTarget) return;
    renderer.setClearColor(this.clearColor, 1);
    renderer.setRenderTarget(lowTarget);
    renderer.clear();
    renderer.render(scene.world, this.camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene.sharp, this.camera);
    renderer.render(this.blitScene, this.blitCamera);
    this.draws += 1;
  }

  private resize(entry?: ResizeObserverEntry): void {
    if (this.disposed) return;
    const ratio = window.devicePixelRatio || 1, exact = entry?.devicePixelContentBoxSize?.[0];
    const deviceW = exact ? Math.round(exact.inlineSize) : Math.round(this.host.clientWidth * ratio);
    const deviceH = exact ? Math.round(exact.blockSize) : Math.round(this.host.clientHeight * ratio);
    if (deviceW === this.deviceW && deviceH === this.deviceH) return;
    this.deviceW = deviceW; this.deviceH = deviceH;
    this.applyView();
  }

  /** 평소의 도트 굵기(화면의 실제 점 몇 개가 도트 하나인지). 사무실 전체가 들어오는 가장 굵은 정수 배다. */
  private baseScale(): number {
    const ratio = window.devicePixelRatio || 1;
    // 도트 굵기는 화면 배율을 뺀 크기로 고르고(맛보기와 같은 크기로 보인다), 화면의 실제 점의 정수 배로 옮긴다.
    return officeDeviceDotScale(officeDotScale(this.deviceW / ratio, this.deviceH / ratio, this.bounds), ratio);
  }

  /** 지금의 화면 크기·사무실 크기·물러난 단계에 맞춰 그림판과 옮겨 그릴 자리를 다시 잡는다. */
  private applyView(): void {
    if (this.disposed) return;
    const { deviceW, deviceH } = this;
    if (deviceW === 0 || deviceH === 0) { this.view = null; return; }
    const base = this.baseScale();
    this.zoomStep = Math.min(this.zoomStep, officeZoomMaxStep(base));
    const zoom = officeZoomView(base, this.zoomStep), scale = zoom.scale;
    const view = { scale, minify: zoom.minify, ...officeLowResView(deviceW, deviceH, scale) };
    this.view = view;
    this.renderer.setSize(deviceW, deviceH, false);
    // 그림판을 정수 배로 옮겨 그릴 자리. 화면이 배수로 나누어떨어지지 않으면 가장자리가 조금 화면 밖으로 나간다.
    this.renderer.setViewport(view.offsetX, view.offsetY, view.lowW * scale, view.lowH * scale);
    this.lowTarget?.setSize(view.lowW, view.lowH);
    this.wake();
    this.loop?.invalidate();
  }

  /** 화면 세로의 절반이 담는 높이(칸). */
  private viewHalfHeight(view: StageView): number {
    return view.lowH / (2 * OFFICE_TEXEL) * view.minify;
  }

  /** 카메라가 담을 범위: 바닥을 깔거나 걷어 내는 동안은 사무실 바깥의 빈 땅(격자가 보이는 데)까지. */
  private cameraBounds(): OfficeBounds {
    const edit = this.deco.getState().edit;
    return edit.on && (edit.tool === 'floor' || edit.tool === 'erase') ? officeExpandBounds(this.bounds, OFFICE_GROUND_MARGIN) : this.bounds;
  }

  /** 휠 한 칸만큼 물러나거나(+) 다가간다(-). 사무실이 이미 통째로 보이면 더 물러나지 않는다. */
  private zoomBy(steps: number): void {
    const view = this.view;
    if (!view || !this.deco.getState().edit.on || !Number.isFinite(steps) || steps === 0) return;
    if (steps > 0 && officeViewFits(this.cameraBounds(), this.viewHalfHeight(view), view.lowW / view.lowH)) return;
    const next = Math.min(officeZoomMaxStep(this.baseScale()), Math.max(0, this.zoomStep + Math.sign(steps)));
    if (next === this.zoomStep) return;
    this.zoomStep = next;
    this.applyView();
  }

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.deco.getState().edit.on) return;
    // 꾸미는 동안의 휠은 화면을 물러나게 한다(본문이 스크롤되지 않게).
    event.preventDefault();
    this.wheelSum += event.deltaY;
    if (Math.abs(this.wheelSum) < WHEEL_STEP) return;
    const steps = Math.sign(this.wheelSum);
    this.wheelSum = 0;
    this.zoomBy(steps);
  };

  private refreshClearColor(): void {
    // 방 바깥은 앱 배경색 그대로(밝은 화면에서도). 읽지 못하면 앞의 색을 둔다.
    try {
      const value = getComputedStyle(this.host).backgroundColor;
      if (/^rgb\(/.test(value)) this.clearColor = officeColor(value);
    } catch { /* 앞의 색을 그대로 쓴다 */ }
  }

  private readDepthBits(): number {
    if (!this.lowTarget || this.lost) return 0;
    // three 0.186 은 WebGL2 만 쓴다.
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.renderer.setRenderTarget(this.lowTarget);
    const bits = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_DEPTH_SIZE) as number;
    this.renderer.setRenderTarget(null);
    return bits;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (isOfficeTypingTarget(document.activeElement as HTMLElement | null)) return;
    if (this.deco.getState().edit.on && this.onEditKey(event)) { event.preventDefault(); return; }
    if (isOfficeShortcutChord(event)) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) this.interact();
      return;
    }
    if (!isOfficeMoveCode(event.code)) return;
    // 방향키로 본문이 스크롤되지 않게. Tab 과 그 밖의 키는 건드리지 않는다.
    event.preventDefault();
    if (this.keys.has(event.code)) return;
    if (this.seatId) this.standUp();
    this.keys.add(event.code);
    this.wake();
  };

  /** 꾸미기 모드의 키. 받은 키면 true. */
  private onEditKey(event: KeyboardEvent): boolean {
    const key = officeEditKey(event);
    if (key === 'undo') this.deco.undo();
    else if (key === 'redo') this.deco.redo();
    else if (key === 'rotate') this.deco.rotate();
    else if (key === 'remove') this.deco.removeSelected();
    else if (key === 'cancel') return this.deco.cancel();
    return key !== null;
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (this.keys.delete(event.code)) this.wake();
  };

  /** 마우스가 가리키는 바닥의 자리와, 마우스에서 뻗은 선(벽면을 가리키는지 볼 때 쓴다). 바닥을 가리키지 않으면 null. */
  private floorPoint(event: PointerEvent): OfficeAim | null {
    if (!this.view || this.lost) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const { scale, lowW, lowH, offsetX, offsetY } = this.view;
    // 누른 자리를 화면의 실제 점으로 바꾼 뒤, 그림판을 옮겨 그린 자리 안에서의 비율로 읽는다(아래가 0).
    const px = (event.clientX - rect.left) * this.deviceW / rect.width, py = (rect.bottom - event.clientY) * this.deviceH / rect.height;
    this.pointer.set((px - offsetX) / (lowW * scale) * 2 - 1, (py - offsetY) / (lowH * scale) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const ray = this.raycaster.ray;
    if (!ray.intersectPlane(this.floor, this.hit)) return null;
    return { x: this.hit.x, z: this.hit.z, ray: { ox: ray.origin.x, oy: ray.origin.y, oz: ray.origin.z, dx: ray.direction.x, dy: ray.direction.y, dz: ray.direction.z } };
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const point = this.floorPoint(event);
    if (!point) return;
    if (this.deco.getState().edit.on) {
      // 가구·바닥 네모·벽붙이를 끌기 시작했으면 캔버스 밖으로 나가도 끝까지 따라오게 붙잡는다.
      if (this.deco.pointerDown(point)) { try { this.canvas.setPointerCapture(event.pointerId); } catch { /* 붙잡기가 막힌 환경 */ } }
      return;
    }
    if (this.seatId) this.standUp();
    this.walkTo(point.x, point.z);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.deco.getState().edit.on) this.deco.pointerMove(this.floorPoint(event));
  };

  private readonly onPointerUp = (): void => {
    this.deco.pointerUp();
  };

  /** 끌기가 끊겼을 때는 놓지도 깔지도 않는다(가던 자리에 놓이면 의도하지 않은 편집이 저장된다). */
  private readonly onPointerCancel = (): void => {
    this.deco.pointerCancel();
  };

  private readonly onPointerLeave = (): void => {
    if (this.deco.getState().edit.on && !this.deco.isDragging()) this.deco.pointerMove(null);
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.lost = true;
    this.loop?.dispose();
    this.loop = null;
    this.options.onContextLost();
  };
}
