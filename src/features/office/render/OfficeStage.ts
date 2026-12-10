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
 *
 * 보드와 내 자리: F·숫자키·보드 누르기가 무엇을 여는지는 domain/officeInteract.ts 가 정하고, 무대는 '열어 달라'고 알리기만 한다
 * (onOpenBoard·onOpenDesk — 패널을 띄우는 것은 OfficeView). 무엇이 열려 있는지는 setOpen 으로 듣고, 그동안에는 키를 받지 않는다.
 * 보드의 그림은 render/officeBoardPaint.ts 가 캔버스에 그린다. 내용이 바뀌면 setBoards 로 받아 그 판만 다시 그린다.
 */
import {
  Mesh, NearestFilter, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import { OFFICE_TEXEL } from '@/shared/officeLayout';
import type { OfficeFacing, OfficeLayout, OfficeWallItem } from '@/shared/officeLayout';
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
import { OFFICE_SEAT_REACH, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTextEntry, isOfficeTypingTarget, officeDrawPace, officeEditKey, officeKeyDirection } from '../domain/officeInput';
import type { OfficeDrawPace } from '../domain/officeInput';
import { officeBoardAimed, officeBoardInReach, officeFAction, officeFPrompt, officeQuickBoard, officeQuickTarget } from '../domain/officeInteract';
import type { OfficeFAction, OfficeOpenKind, OfficeQuickTarget } from '../domain/officeInteract';
import { createOfficeWalker, officeWalkerBusy, sendOfficeWalker, stepOfficeWalker } from '../domain/officeMove';
import type { OfficeWalker } from '../domain/officeMove';
import type { OfficeAim } from '../domain/officeRooms';
import { OFFICE_GROUND_MARGIN, OfficeScene } from './OfficeScene';
import type { OfficeBoardKind, OfficePerson } from './OfficeScene';
import { EMPTY_OFFICE_BOARDS, createOfficeBoardFace, paintOfficeBoardFace } from './officeBoardPaint';
import type { OfficeBoardContent, OfficeBoardFace } from './officeBoardPaint';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from './officeColor';

/** 화면 위의 네모(브라우저 좌표). 패널이 여기서부터 커진다. */
export interface OfficeScreenRect { x: number; y: number; w: number; h: number }

/** 열어 달라는 보드. */
export interface OfficeBoardTarget {
  /** 벽붙이의 id. */
  id: string;
  kind: OfficeBoardKind;
  /** 보드 번호(화이트보드 1번 = 기존 공유 화이트보드). id 에서 읽지 못하면 null. */
  number: number | null;
  title: string;
}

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
  /** 보드를 열어 달라(앞에서 F · 보드 누르기 · 숫자키). from 은 그 보드가 화면에 보이는 자리. */
  onOpenBoard?: (board: OfficeBoardTarget, from: OfficeScreenRect | null) => void;
  /** 내 자리 화면을 열어 달라(내 자리에 앉아 F · 숫자키 4). from 은 내 캐릭터가 화면에 보이는 자리. */
  onOpenDesk?: (from: OfficeScreenRect | null) => void;
  /** 열려 있는 것을 닫아 달라(보드 패널이 열린 채로 F). */
  onClose?: () => void;
  /** 한 줄 알림(그 보드가 벽에 없어요 등). */
  onNotice?: (text: string) => void;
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
    /** 열려 있는 것(보드 패널·내 자리 화면), 그려 둔 보드의 수. */
    open: OfficeOpenKind | null; boards: number;
    /** 공지 게시판의 판에 그린 것: 상태, 메모지 수, 새 메모 수. */
    notice: { status: string; notes: number; fresh: number };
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
  /** 그 보드(벽붙이 id)가 화면의 어디에 보이는지(브라우저 좌표). 진짜 마우스로 보드를 누를 때 쓴다. */
  boardRect(id: string): OfficeScreenRect | null;
  /** 숫자키·가장자리 단추처럼 바로 연다. */
  quick(target: OfficeQuickTarget): boolean;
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
  /** 사무실 위에 열려 있는 것(보드 패널·내 자리 화면). 열려 있는 동안에는 키를 받지 않는다. */
  private open: OfficeOpenKind | null = null;
  /** 보드에 그릴 내용과, 지금 벽에 걸려 있는 보드들의 판(벽붙이 id → 판). */
  private boards: OfficeBoardContent = EMPTY_OFFICE_BOARDS;
  private readonly faces = new Map<string, OfficeBoardFace>();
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
    this.scene = new OfficeScene((kind, width, height, id) => {
      const face = createOfficeBoardFace(id, kind, width, height, anisotropy);
      paintOfficeBoardFace(face, this.boards);
      this.faces.set(id, face);
      return face.texture;
    });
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
          open: this.open, boards: this.faces.size,
          notice: { status: this.boards.notice.status, notes: this.boards.notice.notes.length, fresh: this.boards.notice.fresh },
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
        boardRect: (id) => { const item = this.boardItem(id); return item ? this.boardRect(item) : null; },
        quick: (target) => this.quick(target),
      };
      window.__bflowOffice = this.devHandle;
    }
  }

  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
  }

  /** 사무실 위에 무엇이 열렸는지(닫혔으면 null). 열려 있는 동안 무대는 키를 받지 않는다(F 로 보드 패널 닫기만). */
  setOpen(open: OfficeOpenKind | null): void {
    if (this.disposed || this.open === open) return;
    this.open = open;
    // 열리는 순간 누르고 있던 이동키는 keyup 을 받지 못할 수 있다. 눌린 채로 남지 않게 비운다.
    this.keys.clear();
    this.canvas.style.cursor = '';
    this.wake();
  }

  /** 보드에 그릴 내용이 바뀌었다: 벽에 걸린 판을 다시 그리고 한 장 그린다. */
  setBoards(content: OfficeBoardContent): void {
    if (this.disposed) return;
    const before = this.boards;
    this.boards = content;
    let painted = false;
    for (const face of this.faces.values()) {
      // 달라진 판만 다시 그린다(획이 많은 화이트보드를 일정이 바뀔 때마다 다시 그리지 않게).
      if (face.kind === 'notice') { if (before.notice === content.notice) continue; }
      else if (face.kind === 'calendar') { if (before.month === content.month) continue; }
      else {
        const number = officeBoardNumber(face.id);
        if (before.whiteboardBg === content.whiteboardBg && (number === null || before.whiteboards.get(number) === content.whiteboards.get(number))) continue;
      }
      paintOfficeBoardFace(face, content);
      painted = true;
    }
    if (painted) this.wake();
  }

  /** 숫자키와 가장자리 단추: 어디에 서 있든 그 보드나 내 자리 화면을 바로 연다. 열었으면 true. */
  quick(target: OfficeQuickTarget): boolean {
    if (this.disposed || this.lost || this.open || this.deco.getState().edit.on) return false;
    if (target === 'desk') { this.openDesk(true); return true; }
    const item = officeQuickBoard(this.grid, this.deco.getState().deco.layout.wallItems, target);
    if (!item) {
      this.options.onNotice?.(`${officeBoardTitle(target)}: 벽에 붙어 있지 않아요. 꾸미기에서 벽에 붙일 수 있어요.`);
      return false;
    }
    this.openBoard(item);
    return true;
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
    this.faces.clear();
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
      // 방을 다시 지으면 보드의 판도 새로 만든다(옛 판의 그림은 장면이 치운다).
      if (!before || before.rooms !== layout.rooms || before.wallItems !== layout.wallItems) { this.faces.clear(); scene.setRoom(this.grid, layout); }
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

  private boardItem(id: string): OfficeWallItem | null {
    return this.deco.getState().deco.layout.wallItems.find((item) => item.id === id) ?? null;
  }

  /**
   * 지금 F 를 누르면 무엇이 되는지(규칙은 domain/officeInteract.ts). 2단계에 손잡기·들기(holding)와 닿는 사람(person)이 여기로 들어온다.
   * 꾸미는 동안에는 보드와 내 자리 화면을 열지 않는다(패널은 한 번에 하나) — 앉아 있으면 예전처럼 일어난다.
   */
  private fAction(): OfficeFAction | null {
    const state = this.deco.getState(), deco = state.deco, editing = state.edit.on, seated = this.seatId !== null;
    const board = seated || editing ? null : officeBoardInReach(this.grid, deco.layout.wallItems, this.walker);
    return officeFAction({
      open: this.open, holding: null, seated, seatIsMine: seated && !editing && this.seatId === deco.mySeat,
      facing: this.walker.dir, board: board ? board.id : null, person: null, nearMySeat: !seated && !!this.nearMySeat(),
    });
  }

  /** F: 지금 할 수 있는 일 하나를 한다. */
  private interact(): void {
    const action = this.fAction();
    if (!action) return;
    if (action.type === 'close') this.options.onClose?.();
    else if (action.type === 'stand') this.standUp();
    else if (action.type === 'desk') this.openDesk(false);
    else if (action.type === 'board') { const item = this.boardItem(action.id); if (item) this.openBoard(item); }
    else if (action.type === 'sit') { const seat = this.nearMySeat(); if (seat) this.sit(seat); }
  }

  private boardTarget(item: OfficeWallItem): OfficeBoardTarget {
    const kind = item.kind as OfficeBoardKind, number = officeBoardNumber(item.id, kind);
    return { id: item.id, kind, number, title: officeBoardTitle(kind, number) };
  }

  private openBoard(item: OfficeWallItem): void {
    // 누르고 있던 이동키로 계속 걷지 않게 한다(패널이 뜨면 keyup 을 놓칠 수 있다).
    this.keys.clear();
    this.options.onOpenBoard?.(this.boardTarget(item), this.boardRect(item));
  }

  /** 내 자리 화면을 연다. seat 이면(숫자키·단추로 연 것) 내 자리에 앉혀 놓는다 — 닫고 돌아오면 내 자리다. */
  private openDesk(seat: boolean): void {
    if (seat) {
      const mine = this.seatOf(this.deco.getState().deco.mySeat);
      if (mine && this.seatId !== mine.id) this.sit(mine);
    }
    this.keys.clear();
    this.options.onOpenDesk?.(this.seatRect());
  }

  /** 세계의 한 점이 화면의 어디인지(브라우저 좌표). */
  private project(x: number, y: number, z: number): { x: number; y: number } | null {
    if (!this.view) return null;
    const rect = this.canvas.getBoundingClientRect(), { scale, lowW, lowH, offsetX, offsetY } = this.view;
    if (rect.width <= 0 || rect.height <= 0 || this.deviceW <= 0 || this.deviceH <= 0) return null;
    const v = this.hit.set(x, y, z).project(this.camera);
    const px = (v.x + 1) / 2 * lowW * scale + offsetX, py = (v.y + 1) / 2 * lowH * scale + offsetY;
    return { x: rect.left + px * rect.width / this.deviceW, y: rect.bottom - py * rect.height / this.deviceH };
  }

  private toClient(x: number, z: number): { x: number; y: number } | null {
    return this.project(x, 0, z);
  }

  /** 보드의 판이 화면에 보이는 자리. */
  private boardRect(item: OfficeWallItem): OfficeScreenRect | null {
    const a = this.project(item.from, item.y1, item.line), b = this.project(item.to, item.y0, item.line);
    if (!a || !b) return null;
    const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    return rect.w > 1 && rect.h > 1 ? rect : null;
  }

  /** 내 캐릭터가 화면에 보이는 자리(한 칸 남짓). */
  private seatRect(): OfficeScreenRect | null {
    const a = this.project(this.walker.x - 0.6, 1.3, this.walker.z), b = this.project(this.walker.x + 0.6, 0.1, this.walker.z);
    if (!a || !b) return null;
    const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    return rect.w > 1 && rect.h > 1 ? rect : null;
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
    // 화면 아래 한 줄: 지금 F 를 누르면 되는 일. 무엇이 열려 있는 동안에는 비운다(패널이 스스로 알린다).
    const action = this.open ? null : this.fAction(), boardItem = action?.type === 'board' ? this.boardItem(action.id) : null;
    const prompt = officeFPrompt(action, boardItem ? { board: this.boardTarget(boardItem).title } : {});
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
    if (this.open) {
      // 열려 있는 패널과 내 자리 화면이 키를 쓴다. F 만 규칙대로 받는다(보드 패널이면 닫기) — 글자를 치는 칸에서는 받지 않는다.
      if (event.code === 'KeyF' && !event.repeat && !isOfficeShortcutChord(event) && !event.shiftKey && !isOfficeTextEntry(document.activeElement as HTMLElement | null)
        && this.fAction()?.type === 'close') {
        event.preventDefault();
        this.options.onClose?.();
      }
      return;
    }
    if (isOfficeTypingTarget(document.activeElement as HTMLElement | null)) return;
    const editing = this.deco.getState().edit.on;
    if (editing && this.onEditKey(event)) { event.preventDefault(); return; }
    if (isOfficeShortcutChord(event)) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) this.interact();
      return;
    }
    // 숫자키 1~4: 보드와 내 자리 화면을 바로 연다(꾸미는 동안에는 받지 않는다).
    const quick = editing ? null : officeQuickTarget(event);
    if (quick) {
      event.preventDefault();
      if (!event.repeat) this.quick(quick);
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
    // 보드의 판을 누르면 그 보드를 연다(멀리서도, 앉은 채로도). 그 밖의 자리는 걸어간다.
    const board = this.open ? null : officeBoardAimed(this.grid, this.deco.getState().deco.layout.wallItems, point, this.walker);
    if (board) { this.openBoard(board); return; }
    if (this.seatId) this.standUp();
    this.walkTo(point.x, point.z);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.deco.getState().edit.on) { this.canvas.style.cursor = ''; this.deco.pointerMove(this.floorPoint(event)); return; }
    // 누르면 열리는 보드 위에서는 손 모양으로 바꾼다.
    const point = this.open ? null : this.floorPoint(event);
    const over = !!point && !!officeBoardAimed(this.grid, this.deco.getState().deco.layout.wallItems, point, this.walker);
    this.canvas.style.cursor = over ? 'pointer' : '';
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
