/**
 * 실험실 무대 — 사무실(내 PC 에 저장된 배치와 내 캐릭터)을 그대로 지은 뒤, 재질을 빛 재질로 바꿔 끼우고 진짜 광원으로 비춘다.
 * 무엇을 하고 노는지는 모드(놀이 하나 — modes/)가 정한다. 무대는 그리기 · 걷기 · 카메라 · 입력 · 말풍선만 쥔다.
 *
 * 저장하지 않는다: 배치와 그림은 읽기만 하고, 실험실 안에서 옮긴 가구나 더한 것은 화면을 떠나면 사라진다. 서버에도 보내지 않는다.
 *
 * 그리는 차례(한 장):
 *   모드 → 사람 걷기 → 사무실 장면의 벽 · 문 → 카메라 → 재질 맞추기(LabLighting.sync) → 그림자 → 낮은 그림판 → 화면(빛 번짐) → onFrame
 */
import { Group, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, WebGLRenderer, DataTexture, PCFShadowMap } from 'three';
import type { PlaneGeometry, Texture } from 'three';
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeLayout } from '../../../shared/officeLayout.ts';
import { OfficeScene } from '../../office/render/OfficeScene.ts';
import type { OfficePerson } from '../../office/render/OfficeScene.ts';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from '../../office/render/officeColor.ts';
import { buildOfficeGrid, officeHits, officeNearestFree } from '../../office/domain/officeGrid.ts';
import type { OfficeGrid } from '../../office/domain/officeGrid.ts';
import { officeFurnitureSolids } from '../../office/domain/officeFurniture.ts';
import { OFFICE_CAMERA_FOV_DEG, OFFICE_CAMERA_TILT_DEG, officeCameraFocus, officeCameraPose, easeOfficeFocus } from '../../office/domain/officeCamera.ts';
import { createOfficeWalker, sendOfficeWalker, walkOffice, OFFICE_RUN_SPEED, OFFICE_WALK_SPEED } from '../../office/domain/officeMove.ts';
import type { OfficeWalker } from '../../office/domain/officeMove.ts';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette, officeDefaultArt } from '../../office/domain/officeSprite.ts';
import type { OfficeArt } from '../../office/domain/officeSprite.ts';
import { officeSpaceAt, officeSpaces } from '../../office/domain/officeSpaces.ts';
import { OFFICE_TURN_SECONDS, officeTurn, officeTurnPointBack } from '../../office/domain/officeTurn.ts';
import type { OfficeTurn } from '../../office/domain/officeTurn.ts';
import type { OfficeSpaces } from '../../office/domain/officeSpaces.ts';
import { LabLighting, LabSprite, createLabLook, labLitMaterial, labSpriteGeometry } from './labLit.ts';
import type { LabLook, LabSpriteOptions } from './labLit.ts';
import { LabLights } from './labLights.ts';
import { LAB_POST_DEFAULT, LabPost } from './labPost.ts';
import type { LabActor, LabApi, LabMode, LabModeFactory, LabModeId, LabPointer, LabWorld } from './labTypes.ts';
import { LAB_BANDS_MAX, LAB_DITHER_MAX, LAB_LOOK_DEFAULT } from '../labLook.ts';

export interface LabStageOptions {
  layout: OfficeLayout;
  myArt: OfficeArt | null;
  myName: string;
  modes: Readonly<Record<LabModeId, LabModeFactory>>;
  reduce: boolean;
  onHud(mode: LabModeId, state: unknown): void;
  onNotice(text: string): void;
  /** 위쪽 줄의 공통 조작이 바뀌었다(놀이나 시계가 바꾼 것도 — 자주 오면 0.2초에 한 번). */
  onWorld?(world: LabWorld): void;
  /** 처음 값(사람이 맞춰 둔 형광등 세기 · 점 섞기 등). */
  world?: Partial<LabWorld>;
  /** 한 장을 화면에 그린 직후(녹화). 같은 작업 안에서만 캔버스 그림을 읽을 수 있다. */
  onFrame?(canvas: HTMLCanvasElement, now: number): void;
}

interface ActorBody extends LabActor {
  person: OfficePerson;
  bubble: HTMLDivElement | null;
  bubbleUntil: number;
  mine: boolean;
}

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export const LAB_WORLD_DEFAULT: LabWorld = {
  lightsOn: true, lightLevel: 1, bands: LAB_LOOK_DEFAULT.bands, dither: LAB_LOOK_DEFAULT.dither, hour: 13, flow: false, hourLock: null, zoom: 1, turn: 0, showAll: false,
};
const clampNum = (value: number, lo: number, hi: number, fallback: number) => (Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback);

const blankBoard = (): Texture => {
  const texture = new DataTexture(new Uint8Array([235, 236, 238, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
};

export class LabStage {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly overlay: HTMLDivElement;
  private readonly office: OfficeScene;
  private readonly grid: OfficeGrid;
  private readonly spaces: OfficeSpaces;
  private readonly look: LabLook = createLabLook();
  private readonly lighting: LabLighting;
  private readonly lights = new LabLights();
  private readonly post = new LabPost();
  private readonly fx = new Group();
  private readonly camera = new PerspectiveCamera(30, 1, 1, 500);
  private readonly spriteGeometry: PlaneGeometry = labSpriteGeometry();
  private readonly raycaster = new Raycaster();
  private readonly floorPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly actorList: ActorBody[] = [];
  private readonly keys = new Set<string>();
  private readonly resizeObserver: ResizeObserver;
  private readonly allBounds: { x0: number; z0: number; x1: number; z1: number };
  private view = { cssW: 1, cssH: 1, dpr: 1, deviceW: 1, deviceH: 1, scale: 2, lowW: 1, lowH: 1, offsetX: 0, offsetY: 0 };
  private me!: ActorBody;
  private mode: LabMode | null = null;
  private modeId: LabModeId | null = null;
  private modeTime = 0;
  private controls = true;
  private focus = { x: 0, z: 0 };
  private focusOverride: { x: number; z: number } | null = null;
  private zoomNow = 1;
  private pan = { x: 0, z: 0 };
  private panning: { sx: number; sy: number; id: number } | null = null;
  private snapFocus = false;
  /** 위쪽 줄의 공통 조작. */
  readonly world: LabWorld;
  private worldSent = 0;
  private worldDirty = false;
  // 보는 방향: yaw 는 돌아가는 동안의 각(90도 = 1), builtTurn 은 벽을 지어 둔 방향.
  private yaw = 0;
  private yawGoal = 0;
  private swingFrom = 0;
  private swingT = 1;
  private builtTurn: OfficeTurn = 0;
  private shakePower = 0;
  private shakeLeft = 0;
  private shownSpace: number | null = null;
  private raf = 0;
  private last = 0;
  /** 참이면 한 장도 움직이거나 그리지 않는다(다시보기 창). */
  paused = false;
  private disposed = false;
  private extraProps: OfficeLayout['props'] = [];
  private spawnCount = 0;
  readonly pointer: LabPointer = { sx: 0, sy: 0, floor: null, inside: false, buttons: 0 };
  private api!: LabApi;
  /** 확인용: 바꿔 끼우지 못한 재질 수 · 장 수 · 그리는 데 든 시간. */
  readonly stats = { unknown: 0, frames: 0, ms: 0, calls: 0 };

  constructor(private readonly host: HTMLElement, private readonly options: LabStageOptions) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'lab-canvas';
    this.canvas.tabIndex = 0;
    host.appendChild(this.canvas);
    this.overlay = document.createElement('div');
    this.overlay.className = 'lab-bubbles';
    host.appendChild(this.overlay);
    const renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('WebGL context is not available.');
    this.renderer = renderer;
    renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
    renderer.setPixelRatio(1);
    renderer.autoClear = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.setClearColor(officeColor(0x0b0d14), 1);

    const layout = options.layout;
    this.grid = buildOfficeGrid(layout, officeFurnitureSolids(layout.props));
    this.spaces = officeSpaces(this.grid);
    this.allBounds = boundsOf(layout.rooms.map((room) => room.rects).flat());
    this.office = new OfficeScene(() => blankBoard());
    this.world = { ...LAB_WORLD_DEFAULT, ...options.world, hourLock: null, zoom: 1, turn: 0, showAll: false };
    this.applyLook();
    this.office.setTurn(0);
    this.office.setRoom(this.grid, { wallItems: layout.wallItems, wallSkins: layout.wallSkins });
    this.office.setProps(layout.props);
    this.lighting = new LabLighting(this.look);
    this.office.world.add(this.lights.group, this.fx);

    this.me = this.addActor(options.myName, layout.spawn, options.myArt ?? officeDefaultArt(), true);
    this.focus = { x: this.me.walker.x, z: this.me.walker.z };
    this.buildApi();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContext);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ─── 모드 ──────────────────────────────────────────────────────────────────────────────────

  setMode(id: LabModeId): void {
    if (this.disposed || id === this.modeId) return;
    this.leaveMode();
    this.modeId = id;
    this.modeTime = 0;
    const mode = this.options.modes[id]();
    this.mode = mode;
    try { mode.enter(this.api); } catch (error) { console.error('[lab] mode enter failed', error); this.options.onNotice('이 놀이를 여는 중에 문제가 생겼어요.'); }
  }

  command(name: string, value?: unknown): void {
    try { this.mode?.command?.(name, value); } catch (error) { console.error('[lab] command failed', error); }
  }

  // ─── 위쪽 줄(공통 조작) ─────────────────────────────────────────────────────────────────────

  /** 위쪽 줄에서 온 바꾸기. 시각은 놀이에도 알린다(command('hour')). */
  setWorld(patch: Partial<Omit<LabWorld, 'hourLock' | 'turn'>>): void {
    const w = this.world;
    if (patch.lightsOn !== undefined) w.lightsOn = !!patch.lightsOn;
    if (patch.lightLevel !== undefined) w.lightLevel = clampNum(patch.lightLevel, 0, 2, 1);
    if (patch.bands !== undefined) w.bands = Math.round(clampNum(patch.bands, 0, LAB_BANDS_MAX, LAB_LOOK_DEFAULT.bands));
    if (patch.dither !== undefined) w.dither = clampNum(patch.dither, 0, LAB_DITHER_MAX, LAB_LOOK_DEFAULT.dither);
    if (patch.flow !== undefined) w.flow = !!patch.flow && !w.hourLock;
    if (patch.zoom !== undefined) w.zoom = clampNum(patch.zoom, 0.5, 3, 1);
    if (patch.showAll !== undefined) this.setShowAll(!!patch.showAll);
    if (patch.hour !== undefined && !w.hourLock) {
      w.hour = ((clampNum(patch.hour, 0, 24, 13) % 24) + 24) % 24;
      this.command('hour', w.hour);
    }
    this.applyLook();
    this.sendWorld(true);
  }

  /** 보는 방향을 90도 돌린다(-1 왼쪽, 1 오른쪽). */
  turnBy(step: -1 | 1): void {
    this.world.turn = officeTurn(this.world.turn + step);
    this.swingFrom = this.yaw;
    this.yawGoal = (this.swingT >= 1 ? this.yaw : this.yawGoal) + step;
    this.swingT = 0;
    this.sendWorld(true);
  }

  /** 끌어서 옮긴 카메라를 다시 나(또는 놀이가 정한 곳)에게. */
  recenter(): void { this.pan = { x: 0, z: 0 }; }

  private setShowAll(on: boolean): void {
    this.world.showAll = on;
    this.shownSpace = null;
    if (on) this.office.setSpace(null);
  }

  private applyLook(): void {
    this.look.bands.value = this.world.bands;
    this.look.dither.value = this.world.dither;
  }

  private sendWorld(now = false): void {
    if (!now) { this.worldDirty = true; return; }
    this.worldDirty = false;
    this.worldSent = performance.now();
    this.options.onWorld?.({ ...this.world });
  }

  private leaveMode(): void {
    if (this.mode) { try { this.mode.exit(); } catch (error) { console.error('[lab] mode exit failed', error); } }
    this.mode = null;
    this.lights.releaseAll();
    for (const child of [...this.fx.children]) this.fx.remove(child);
    for (const actor of [...this.actorList]) if (!actor.mine) this.removeActor(actor);
    const me = this.me;
    me.hidden = false; me.lift = 0; me.roll = 0; me.seated = false;
    this.controls = true;
    this.focusOverride = null;
    this.pan = { x: 0, z: 0 };
    this.world.zoom = 1;
    this.world.hourLock = null;
    this.world.lightsOn = true;
    if (this.world.showAll) this.setShowAll(false);
    this.post.look = { ...LAB_POST_DEFAULT, lift: [...LAB_POST_DEFAULT.lift] };
    this.applyLook();
    this.sendWorld(true);
    this.lights.setAmbient(0xffffff, 1);
    this.lights.setSky(0xbfd4ff, 0x40362e, 0);
    this.renderer.setClearColor(officeColor(0x0b0d14), 1);
    if (this.extraProps.length) { this.extraProps = []; this.office.setProps(this.options.layout.props); }
  }

  // ─── 사람 ──────────────────────────────────────────────────────────────────────────────────

  private addActor(name: string, at: { x: number; z: number; dir?: OfficeFacing }, art: OfficeArt, mine = false): ActorBody {
    const person = this.office.addPerson(art);
    const walker = createOfficeWalker({ x: at.x, z: at.z, dir: at.dir ?? 'D' });
    const grid = this.grid;
    const stage = this;
    const actor: ActorBody = {
      id: mine ? 'me' : `lab-${++this.spawnCount}`, name, art, walker, person, mine,
      lift: 0, roll: 0, hidden: false, seated: false, bubble: null, bubbleUntil: 0,
      say(text: string, seconds = 2.6) { stage.say(actor, text, seconds); },
      walkTo(x: number, z: number) { return sendOfficeWalker(walker, grid, x, z) !== null; },
      face(dir: OfficeFacing) { walker.dir = dir; },
    };
    this.actorList.push(actor);
    return actor;
  }

  private removeActor(actor: ActorBody): void {
    const index = this.actorList.indexOf(actor);
    if (index < 0 || actor.mine) return;
    this.actorList.splice(index, 1);
    this.office.removePerson(actor.person);
    actor.bubble?.remove();
  }

  private say(actor: ActorBody, text: string, seconds: number): void {
    if (!actor.bubble) {
      actor.bubble = document.createElement('div');
      actor.bubble.className = 'lab-bubble';
      this.overlay.appendChild(actor.bubble);
    }
    actor.bubble.textContent = text;
    actor.bubbleUntil = performance.now() + seconds * 1000;
    actor.bubble.style.display = '';
  }

  // ─── 모드에게 주는 것 ────────────────────────────────────────────────────────────────────────

  private buildApi(): void {
    const stage = this;
    const layout = this.options.layout;
    this.api = {
      scene: this.office.world,
      fx: this.fx,
      camera: this.camera,
      lights: this.lights,
      look: this.look,
      get post() { return stage.post.look; },
      layout,
      grid: this.grid,
      get bounds() { return stage.allBounds; },
      get me() { return stage.me; },
      pointer: this.pointer,
      hud: { set: (state: unknown) => { if (stage.modeId) stage.options.onHud(stage.modeId, state); } },
      get time() { return stage.modeTime; },
      reduce: this.options.reduce,
      held: (code: string) => stage.keys.has(code),
      setControls: (on: boolean) => { stage.controls = on; },
      spawn: (name: string, at: { x: number; z: number }, art?: OfficeArt) => {
        const free = officeNearestFree(stage.grid, at.x, at.z, 3) ?? at;
        const pick = art ?? officeArtFromPalette(OFFICE_DEFAULT_PALETTES[(stage.spawnCount + 1) % OFFICE_DEFAULT_PALETTES.length]);
        return stage.addActor(name, free, pick);
      },
      despawn: (actor: LabActor) => stage.removeActor(actor as ActorBody),
      actors: () => stage.actorList,
      walkable: (x: number, z: number) => !officeHits(stage.grid, x, z),
      randomSpot: (rand: () => number = Math.random) => {
        const g = stage.grid;
        for (let tries = 0; tries < 400; tries++) {
          const cx = g.x0 + Math.floor(rand() * g.w), cz = g.z0 + Math.floor(rand() * g.d);
          if (g.walkable[(cz - g.z0) * g.w + (cx - g.x0)]) return { x: cx + 0.5, z: cz + 0.5 };
        }
        return { x: stage.me.walker.x, z: stage.me.walker.z };
      },
      litMaterial: (params = {}) => {
        const color = params.color;
        return labLitMaterial(stage.look, typeof color === 'number' || typeof color === 'string' ? { ...params, color: officeColor(color) } : params);
      },
      setClearColor: (hex: number) => stage.renderer.setClearColor(officeColor(hex), 1),
      sprite: (map: Texture, width: number, height: number, options?: LabSpriteOptions) =>
        new LabSprite(stage.look, stage.lighting.normals, stage.spriteGeometry, map, width, height, options),
      spriteGeometry: this.spriteGeometry,
      project: (x: number, y: number, z: number) => stage.project(x, y, z),
      shake: (power: number, seconds: number) => {
        if (stage.options.reduce) return;
        stage.shakePower = Math.max(stage.shakePower, power); stage.shakeLeft = Math.max(stage.shakeLeft, seconds);
      },
      focusOn: (at) => { stage.focusOverride = at ? { ...at } : null; },
      zoom: (k) => { stage.world.zoom = clampNum(k, 0.5, 3, 1); stage.sendWorld(); },
      panBy: (dx: number, dz: number) => { stage.pan = { x: stage.pan.x + dx, z: stage.pan.z + dz }; stage.snapFocus = true; },
      showAll: (on: boolean) => { stage.setShowAll(on); stage.sendWorld(); },
      get world() { return stage.world; },
      setHour: (hour: number) => { stage.world.hour = ((clampNum(hour, 0, 24, 13) % 24) + 24) % 24; stage.sendWorld(); },
      lockHour: (reason: string | null) => { stage.world.hourLock = reason; if (reason) stage.world.flow = false; stage.sendWorld(true); },
      setLights: (on: boolean) => { stage.world.lightsOn = on; stage.sendWorld(true); },
      moveProp: (id: string, x: number, z: number) => stage.office.movePropTo(id, x, z),
      setExtraProps: (props) => {
        stage.extraProps = [...props];
        stage.office.setProps([...layout.props, ...stage.extraProps]);
      },
      propGroup: (id: string) => stage.office.propGroup(id),
      notice: (text: string) => stage.options.onNotice(text),
    };
  }

  // ─── 크기 · 좌표 ──────────────────────────────────────────────────────────────────────────

  private resize(): void {
    if (this.disposed) return;
    const rect = this.host.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width)), cssH = Math.max(1, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;
    const deviceW = Math.max(1, Math.round(cssW * dpr)), deviceH = Math.max(1, Math.round(cssH * dpr));
    const dot = Math.min(4, Math.max(2, Math.round(cssH / 340)));
    const scale = Math.max(1, Math.round(dot * dpr));
    const lowW = Math.max(1, Math.ceil(deviceW / scale)), lowH = Math.max(1, Math.ceil(deviceH / scale));
    const offsetX = 0 - Math.floor((lowW * scale - deviceW) / 2), offsetY = 0 - Math.floor((lowH * scale - deviceH) / 2);
    this.view = { cssW, cssH, dpr, deviceW, deviceH, scale, lowW, lowH, offsetX, offsetY };
    this.canvas.width = deviceW; this.canvas.height = deviceH;
    this.canvas.style.width = `${cssW}px`; this.canvas.style.height = `${cssH}px`;
    this.renderer.setSize(deviceW, deviceH, false);
    this.post.resize(lowW, lowH);
  }

  private halfHeight(): number {
    return this.view.lowH / (2 * OFFICE_TEXEL) / this.zoomNow;
  }

  /** 화면에서 끈 만큼(CSS 픽셀) 카메라를 옮긴다 — 잡은 바닥이 마우스를 따라오게. */
  private dragPan(dxPx: number, dyPx: number): void {
    // 낮은 그림판의 세로 lowH 점이 세계의 2·half 칸이고, 화면에서는 lowH·scale/dpr CSS 픽셀이다.
    const perPx = (2 * this.halfHeight() * this.view.dpr) / Math.max(1, this.view.lowH * this.view.scale);
    const angle = this.yaw * Math.PI / 2, rx = Math.cos(angle), rz = -Math.sin(angle), fx = -Math.sin(angle), fz = -Math.cos(angle);
    const tilt = Math.sin(OFFICE_CAMERA_TILT_DEG * Math.PI / 180) || 1;
    this.pan = { x: this.pan.x - rx * dxPx * perPx + fx * dyPx * perPx / tilt, z: this.pan.z - rz * dxPx * perPx + fz * dyPx * perPx / tilt };
    this.snapFocus = true;
  }

  /** 세계의 점 → 캔버스 CSS 픽셀. */
  project(x: number, y: number, z: number): { sx: number; sy: number } | null {
    const v = new Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const { lowW, lowH, scale, offsetX, offsetY, deviceH, dpr } = this.view;
    const dx = offsetX + (v.x + 1) / 2 * lowW * scale, dy = offsetY + (v.y + 1) / 2 * lowH * scale;
    return { sx: dx / dpr, sy: (deviceH - dy) / dpr };
  }

  private pick(sx: number, sy: number): { x: number; z: number } | null {
    const { lowW, lowH, scale, offsetX, offsetY, deviceH, dpr } = this.view;
    const dx = sx * dpr, dy = deviceH - sy * dpr;
    const nx = ((dx - offsetX) / (lowW * scale)) * 2 - 1, ny = ((dy - offsetY) / (lowH * scale)) * 2 - 1;
    this.raycaster.setFromCamera(new Vector2(nx, ny), this.camera);
    const hit = new Vector3();
    return this.raycaster.ray.intersectPlane(this.floorPlane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  // ─── 입력 ──────────────────────────────────────────────────────────────────────────────────

  private typing(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.tagName === 'SELECT');
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!this.host.isConnected || this.host.offsetParent === null) return;
    const used = this.mode?.key?.(event.code, true, event) ?? false;
    if (used) { event.preventDefault(); return; }
    // Q · E: 보는 방향을 돌린다(사무실과 같은 키). 놀이가 먼저 쓰면 놀이의 것이다.
    if ((event.code === 'KeyQ' || event.code === 'KeyE') && !event.repeat) { event.preventDefault(); this.turnBy(event.code === 'KeyQ' ? -1 : 1); return; }
    this.keys.add(event.code);
    if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
    if (this.typing(event)) return;
    this.mode?.key?.(event.code, false, event);
  };

  private readonly onBlur = (): void => { this.keys.clear(); };

  private updatePointer(event: PointerEvent | WheelEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.sx = event.clientX - rect.left; this.pointer.sy = event.clientY - rect.top;
    this.pointer.inside = this.pointer.sx >= 0 && this.pointer.sy >= 0 && this.pointer.sx <= rect.width && this.pointer.sy <= rect.height;
    this.pointer.floor = this.pick(this.pointer.sx, this.pointer.sy);
    this.pointer.buttons = event.buttons;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.canvas.focus({ preventScroll: true });
    this.updatePointer(event);
    // 가운데 단추로 끌면 둘러보기(모든 놀이).
    if (event.button === 1) { event.preventDefault(); this.panning = { sx: event.clientX, sy: event.clientY, id: event.pointerId }; return; }
    if (this.mode?.pointer?.('down', this.pointer, event)) { event.preventDefault(); return; }
    // 모드가 쓰지 않은 왼쪽 누르기: 그 자리로 걸어간다.
    if (event.button === 0 && this.controls && this.pointer.floor) sendOfficeWalker(this.me.walker, this.grid, this.pointer.floor.x, this.pointer.floor.z);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.panning && event.pointerId === this.panning.id) { this.panning = null; return; }
    if (event.target !== this.canvas && !this.pointer.inside) return;
    this.updatePointer(event);
    this.mode?.pointer?.('up', this.pointer, event);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.panning && event.pointerId === this.panning.id) {
      this.dragPan(event.clientX - this.panning.sx, event.clientY - this.panning.sy);
      this.panning.sx = event.clientX; this.panning.sy = event.clientY;
    }
    this.updatePointer(event);
    this.mode?.pointer?.('move', this.pointer, event);
  };

  private readonly onPointerLeave = (): void => { this.pointer.inside = false; };

  private readonly onWheel = (event: WheelEvent): void => {
    this.updatePointer(event);
    // Ctrl + 휠: 줌(모든 놀이). 그냥 휠은 놀이의 것(손전등 빛 폭 등).
    if (event.ctrlKey) {
      event.preventDefault();
      this.world.zoom = clampNum(this.world.zoom * (event.deltaY > 0 ? 0.9 : 1.1), 0.5, 3, 1);
      this.sendWorld(true);
      return;
    }
    if (this.mode?.pointer?.('wheel', this.pointer, event)) event.preventDefault();
  };

  private readonly onContext = (event: Event): void => { event.preventDefault(); };

  // ─── 한 장 ─────────────────────────────────────────────────────────────────────────────────

  private readonly frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    // 다시보기 창이 열린 동안은 무대를 멈춘다(시계 · 사람 · 그리기 모두) — 창을 닫으면 그 자리에서 이어 간다.
    if (this.paused) return;
    this.modeTime += dt;
    try {
      this.step(dt, now);
      this.draw(now);
    } catch (error) {
      console.error('[lab] frame failed', error);
    }
  };

  private step(dt: number, now: number): void {
    // 흐르는 시간: 1시간에 5초.
    if (this.world.flow && !this.world.hourLock) { this.world.hour = (this.world.hour + dt / 5) % 24; this.worldDirty = true; }
    try { this.mode?.update(dt); } catch (error) { console.error('[lab] mode update failed', error); }
    if (this.worldDirty && now - this.worldSent > 200) this.sendWorld(true);
    const me = this.me;
    // 내 걷기: 키(모드가 막지 않았으면). 돌린 화면에서는 화면의 위가 앞이다.
    let ix = 0, iz = 0;
    if (this.controls) for (const code of this.keys) { const move = MOVE_KEYS[code]; if (move) { ix += move[0]; iz += move[1]; } }
    const input = this.builtTurn === 0 ? { x: Math.sign(ix), z: Math.sign(iz) } : officeTurnPointBack(this.builtTurn, Math.sign(ix), Math.sign(iz));
    me.walker.speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED;
    walkOffice(me.walker, this.grid, { x: this.controls ? input.x : 0, z: this.controls ? input.z : 0 }, dt);
    for (const actor of this.actorList) if (!actor.mine) walkOffice(actor.walker, this.grid, { x: 0, z: 0 }, dt);

    // 보이는 공간(실내 · 테라스). 전체 보기면 모두.
    const space = officeSpaceAt(this.grid, this.spaces, me.walker.x, me.walker.z);
    if (!this.world.showAll && space >= 0 && space !== this.shownSpace) { this.shownSpace = space; this.office.setSpace(space); }

    // 보는 방향: 처음에 빠르고 끝에 느리게 돈다. 가까운 방향이 바뀌면 벽을 그 방향의 것으로 다시 짓는다.
    if (this.swingT < 1) {
      this.swingT = this.options.reduce ? 1 : Math.min(1, this.swingT + dt / OFFICE_TURN_SECONDS);
      this.yaw = this.swingT >= 1 ? this.yawGoal : this.swingFrom + (this.yawGoal - this.swingFrom) * (1 - (1 - this.swingT) ** 3);
      if (this.swingT >= 1) this.yaw = this.yawGoal = officeTurn(this.yawGoal);
    }
    const nearTurn = officeTurn(Math.round(this.yaw));
    if (nearTurn !== this.builtTurn) this.buildTurn(nearTurn);

    for (const actor of this.actorList) {
      this.office.placePerson(actor.person, actor.walker, actor.seated, actor.lift, actor.roll);
      if (actor.hidden) { actor.person.mesh.visible = false; actor.person.shadow.visible = false; }
      // 숨긴 사람의 그림자도 그리지 않는다.
      actor.person.mesh.castShadow = actor.person.mesh.visible;
    }

    // 카메라: 줌 · 끌어 옮긴 만큼 · 방향.
    const zoomWant = this.world.zoom;
    this.zoomNow = this.options.reduce ? zoomWant : this.zoomNow + (zoomWant - this.zoomNow) * Math.min(1, dt * 4);
    const aspect = this.view.lowW / this.view.lowH, half = this.halfHeight();
    const bounds = this.spaceBounds();
    const base = this.focusOverride ?? { x: me.walker.x, z: me.walker.z };
    const want = { x: base.x + this.pan.x, z: base.z + this.pan.z };
    const quarter = Math.floor(this.yaw), part = this.yaw - quarter;
    const settledAt = officeCameraFocus(bounds, want, half, aspect, OFFICE_CAMERA_TILT_DEG, OFFICE_CAMERA_FOV_DEG, officeTurn(quarter));
    const ahead = part === 0 ? settledAt : officeCameraFocus(bounds, want, half, aspect, OFFICE_CAMERA_TILT_DEG, OFFICE_CAMERA_FOV_DEG, officeTurn(quarter + 1));
    const target = part === 0 ? settledAt : { x: settledAt.x + (ahead.x - settledAt.x) * part, z: settledAt.z + (ahead.z - settledAt.z) * part };
    const eased = this.snapFocus || part !== 0 ? target : easeOfficeFocus(this.focus, target, dt, this.options.reduce);
    this.snapFocus = false;
    this.focus = { x: eased.x, z: eased.z };
    const pose = officeCameraPose(this.focus, half, bounds, OFFICE_CAMERA_TILT_DEG, OFFICE_CAMERA_FOV_DEG, this.yaw);
    let sx = 0, sz = 0;
    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      const k = this.shakePower * Math.min(1, this.shakeLeft * 3);
      sx = (Math.random() - 0.5) * k; sz = (Math.random() - 0.5) * k;
      if (this.shakeLeft === 0) this.shakePower = 0;
    }
    const camera = this.camera;
    camera.position.set(pose.position.x + sx, pose.position.y, pose.position.z + sz);
    camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far + 20;
    camera.updateProjectionMatrix();
    camera.lookAt(pose.target.x + sx, pose.target.y, pose.target.z + sz);
    camera.updateMatrixWorld();

    // 벽: 나를 가리는 가로 벽은 낮은 턱으로 내려간다. 문은 지나가는 사람에게 열린다.
    this.office.stepWalls({ x: me.walker.x, z: me.walker.z }, dt, false, pose.position);
    this.office.stepDoors(this.actorList.map((a) => ({ x: a.walker.x, z: a.walker.z })), dt, false, { me: { x: me.walker.x, z: me.walker.z }, eye: pose.position });

    // 말풍선.
    for (const actor of this.actorList) {
      const bubble = actor.bubble;
      if (!bubble) continue;
      if (now > actor.bubbleUntil || actor.hidden || !actor.person.mesh.visible) { bubble.style.display = 'none'; continue; }
      const at = this.project(actor.walker.x, 1.75 + actor.lift, actor.walker.z);
      if (!at) { bubble.style.display = 'none'; continue; }
      bubble.style.display = '';
      bubble.style.transform = `translate(${Math.round(at.sx)}px, ${Math.round(at.sy)}px) translate(-50%, -100%)`;
    }
    // 마우스가 가리키는 바닥은 카메라가 움직이면 바뀐다.
    if (this.pointer.inside) this.pointer.floor = this.pick(this.pointer.sx, this.pointer.sy);
  }

  /** 벽과 벽붙이를 이 방향에서 본 틀로 다시 짓는다(사무실의 buildTurn 과 같다). 가구 · 사람은 세계의 자리 그대로다. */
  private buildTurn(turn: OfficeTurn): void {
    this.builtTurn = turn;
    if (!this.office.setTurn(turn)) return;
    const layout = this.options.layout;
    this.office.setRoom(this.grid, { wallItems: layout.wallItems, wallSkins: layout.wallSkins });
  }

  private spaceBounds(): { x0: number; z0: number; x1: number; z1: number } {
    if (this.world.showAll || this.shownSpace === null || this.spaces.count <= 1) return this.allBounds;
    const rects = this.options.layout.rooms.filter((_, index) => this.spaces.ofRoom[index] === this.shownSpace).flatMap((room) => room.rects);
    return rects.length ? boundsOf(rects) : this.allBounds;
  }

  private draw(now: number): void {
    const began = performance.now();
    this.lighting.sync(this.office.world);
    this.stats.unknown = this.lighting.unknown;
    const renderer = this.renderer;
    renderer.setRenderTarget(null);
    renderer.clear(true, true, false);
    this.post.renderWorld(renderer, this.office.world, this.camera);
    const { offsetX, offsetY, lowW, lowH, scale } = this.view;
    this.post.present(renderer, { x: offsetX, y: offsetY, w: lowW * scale, h: lowH * scale });
    this.stats.frames += 1;
    this.stats.ms = this.stats.ms * 0.95 + (performance.now() - began) * 0.05;
    this.stats.calls = renderer.info.render.calls;
    this.options.onFrame?.(this.canvas, now);
  }

  dispose(): void {
    if (this.disposed) return;
    this.leaveMode();
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    this.office.dispose();
    this.lighting.dispose();
    this.lights.dispose();
    this.post.dispose();
    this.spriteGeometry.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.overlay.remove();
  }
}

function boundsOf(rects: ReadonlyArray<{ x: number; z: number; w: number; d: number }>): { x0: number; z0: number; x1: number; z1: number } {
  if (!rects.length) return { x0: 0, z0: 0, x1: 16, z1: 11 };
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of rects) { x0 = Math.min(x0, r.x); z0 = Math.min(z0, r.z); x1 = Math.max(x1, r.x + r.w); z1 = Math.max(z1, r.z + r.d); }
  return { x0, z0, x1, z1 };
}
