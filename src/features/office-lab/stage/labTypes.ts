/**
 * 실험실 — 모드(놀이 하나)와 무대 사이의 약속. 모드는 무대가 주는 LabApi 만 쓴다.
 *
 * 좌표: 사무실과 같다. 1 = 한 칸, x 는 동쪽, z 는 남쪽(화면 아래), y 는 위. 벽 높이 3칸, 사람 키 1.5칸.
 * 카메라는 기본으로 남쪽에서 북쪽을 내려다보고, 위쪽 줄에서 90도씩 돌릴 수 있다(world.turn). 화면의 위 · 아래를 가정하는 계산은
 * 카메라(api.camera)나 project() 로 한다.
 */
import type { Group, PerspectiveCamera, PlaneGeometry, Scene, Texture } from 'three';
import type { OfficeLayout } from '../../../shared/officeLayout.ts';
import type { OfficeGrid } from '../../office/domain/officeGrid.ts';
import type { OfficeArt } from '../../office/domain/officeSprite.ts';
import type { OfficeWalker } from '../../office/domain/officeMove.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import type { LabLights } from './labLights.ts';
import type { LabLook, LabSprite, LabSpriteOptions } from './labLit.ts';
import type { LabPostLook } from './labPost.ts';
import type { MeshLambertMaterial } from 'three';

export type LabModeId = 'light' | 'seek' | 'fire' | 'cat' | 'plane' | 'lapse';

/** 무대에 선 사람 하나(나 또는 시험용 동료). 자리를 바꾸면 다음 장에 그려진다. */
export interface LabActor {
  readonly id: string;
  readonly name: string;
  readonly art: OfficeArt;
  readonly walker: OfficeWalker;
  /** 바닥에서 뜬 높이(칸). */
  lift: number;
  /** 그림을 화면에서 돌리는 각(라디안). */
  roll: number;
  /** 숨긴다(그림 · 발밑 그림자 모두). */
  hidden: boolean;
  /** 앉은 모습(조금 낮게, 발밑 그림자 없음). */
  seated: boolean;
  /** 머리 위 말풍선(잠깐). */
  say(text: string, seconds?: number): void;
  /** 이 사람을 길로 보낸다(칸 단위 자리). 갈 수 없으면 false. */
  walkTo(x: number, z: number): boolean;
  /** 서서 보는 쪽만 바꾼다. */
  face(dir: OfficeFacing): void;
}

export interface LabPointer {
  /** 화면(캔버스) 위의 CSS 픽셀 자리. */
  sx: number;
  sy: number;
  /** 바닥(y=0)에서 가리키는 세계 자리. 바닥과 만나지 않으면 null. */
  floor: { x: number; z: number } | null;
  /** 마우스가 캔버스 위에 있는지. */
  inside: boolean;
  buttons: number;
}

/** 실험실 위쪽 줄의 공통 조작 — 모든 놀이가 같이 쓴다. 놀이는 읽고, 바꿀 때는 LabApi 의 함수를 쓴다. */
export interface LabWorld {
  /** 형광등(사무실 천장 불)이 켜져 있는지. */
  lightsOn: boolean;
  /** 형광등 세기(0~2, 1 이 기본). */
  lightLevel: number;
  /** 도트 명암의 단 수(0 이면 끊지 않는다). */
  bands: number;
  /** 단 사이 점 섞기(0~1.5). */
  dither: number;
  /** 시각(0~24). */
  hour: number;
  /** 시간이 저절로 흐르는지(1시간에 5초). */
  flow: boolean;
  /** 시각을 바꿀 수 없는 까닭(놀이가 정한다 — 숨바꼭질은 늘 밤). null 이면 바꿀 수 있다. */
  hourLock: string | null;
  /** 카메라 거리(0.5 = 멀리서 다 보기, 3 = 가까이). */
  zoom: number;
  /** 보는 방향(0~3, 90도씩). */
  turn: number;
  /** 실내와 테라스를 한꺼번에 보는지. */
  showAll: boolean;
}

export interface LabHudBus {
  /** 모드의 화면 위 표시(React)가 읽는 값을 바꾼다. 같은 모드 id 의 표시가 다시 그려진다. */
  set(state: unknown): void;
}

export interface LabApi {
  readonly scene: Scene;
  /**
   * 모드가 물체를 넣는 묶음(모드를 바꾸면 비운다 — 넣은 것의 dispose 는 모드가 exit 에서 한다).
   * 이 안의 MeshBasicMaterial 도 장마다 빛 재질로 바뀐다. 빛을 받지 않고 스스로 빛나야 하는 것(불꽃 · 레이저 점 · 연기)은
   * mesh.userData.labSkip = true 로 둔다. 그림자를 드리우지 않을 것은 mesh.userData.labNoCast = true.
   */
  readonly fx: Group;
  readonly camera: PerspectiveCamera;
  readonly lights: LabLights;
  readonly look: LabLook;
  readonly post: LabPostLook;
  readonly layout: OfficeLayout;
  readonly grid: OfficeGrid;
  readonly bounds: { x0: number; z0: number; x1: number; z1: number };
  readonly me: LabActor;
  readonly pointer: LabPointer;
  readonly hud: LabHudBus;
  /** 흐른 시간(초, 모드에 들어온 뒤). */
  readonly time: number;
  /** 동작 줄이기(OS · 앱 설정). 번쩍임 · 흔들림을 줄인다. */
  readonly reduce: boolean;
  /** 키를 누르고 있는지(KeyboardEvent.code). */
  held(code: string): boolean;
  /** 내 캐릭터를 키로 움직일지(기본 켬). */
  setControls(on: boolean): void;
  /** 시험용 동료를 세운다. art 를 주지 않으면 기본 색 묶음에서 고른다. */
  spawn(name: string, at: { x: number; z: number }, art?: OfficeArt): LabActor;
  despawn(actor: LabActor): void;
  /** 지금 무대의 모든 사람(나 포함). */
  actors(): readonly LabActor[];
  /** 그 자리에 설 수 있는지(벽 · 가구). */
  walkable(x: number, z: number): boolean;
  /** 아무 데나 설 수 있는 자리 하나(rand 는 0~1 을 주는 함수). */
  randomSpot(rand?: () => number): { x: number; z: number };
  /** 빛을 받는 재질. 색(숫자 · 글)은 적은 값 그대로 쓴다. */
  litMaterial(params?: ConstructorParameters<typeof MeshLambertMaterial>[0]): MeshLambertMaterial;
  /** 빛을 받는 세워 둔 그림(고양이 · 숨은 사람 등). fx 에 넣어 쓴다. */
  sprite(map: Texture, width: number, height: number, options?: LabSpriteOptions): LabSprite;
  readonly spriteGeometry: PlaneGeometry;
  /** 세계 바깥(빈 곳)의 색. */
  setClearColor(hex: number): void;
  /** 세계의 점이 화면(캔버스 CSS 픽셀)의 어디에 보이는지. 카메라 뒤면 null. */
  project(x: number, y: number, z: number): { sx: number; sy: number } | null;
  /** 화면 흔들림(세기 칸, 시간 초). 동작 줄이기면 무시. */
  shake(power: number, seconds: number): void;
  /** 카메라가 따라갈 곳을 잠깐 바꾼다(null 이면 나). */
  focusOn(at: { x: number; z: number } | null): void;
  /** 카메라 거리(0.5 = 멀리, 1 = 사무실과 같은 거리, 3 = 세 배 크게). 부드럽게 따라가고, 모드를 떠나면 1 로 돌아간다. 사람이 위쪽 줄에서 바꿀 수 있다. */
  zoom(k: number): void;
  /** 카메라를 화면에서 옮긴다(세계 칸 — 끌어서 둘러보기). 모드를 떠나거나 위쪽 줄의 '가운데로' 를 누르면 0 으로 돌아간다. */
  panBy(dx: number, dz: number): void;
  /** 실내와 테라스를 한꺼번에 보이고 카메라 범위를 사무실 전체로(오늘의 하루). 모드를 떠나면 끈다. */
  showAll(on: boolean): void;
  /** 위쪽 줄의 공통 조작(형광등 · 시각 · 줌 · 방향 …). */
  readonly world: Readonly<LabWorld>;
  /** 시각을 정한다(놀이의 처음 시각, 오늘의 하루의 시계). 위쪽 줄에 바로 보인다. LabAmbience.setHour 가 이것을 부른다. */
  setHour(hour: number): void;
  /** 위쪽 줄에서 시각을 못 바꾸게 한다(까닭을 보인다). null 이면 푼다. 모드를 떠나면 풀린다. */
  lockHour(reason: string | null): void;
  /** 형광등을 켜고 끈다(놀이의 처음 상태). 사람이 위쪽 줄에서 바꿀 수 있다. */
  setLights(on: boolean): void;
  /** 가구 하나를 옮긴다(실험실 화면 안에서만 — 저장하지 않는다). */
  moveProp(id: string, x: number, z: number): void;
  /** 실험실에만 있는 가구를 더하거나 뺀다(숨바꼭질의 변장 등). 다시 지으므로 자주 부르지 않는다. */
  setExtraProps(props: OfficeLayout['props']): void;
  /** 가구의 그려진 묶음(빛 재질로 바뀐 것). 없으면 null. */
  propGroup(id: string): Group | null;
  /** 아래 한 줄 안내. */
  notice(text: string): void;
}

export interface LabMode {
  readonly id: LabModeId;
  enter(api: LabApi): void;
  update(dt: number): void;
  exit(): void;
  /** 키(KeyboardEvent.code). true 면 이 모드가 썼다(내 캐릭터 움직임 등에 넘기지 않는다). */
  key?(code: string, down: boolean, event: KeyboardEvent): boolean;
  /** 마우스 누르기 · 떼기 · 움직임 · 휠. true 면 썼다. */
  pointer?(kind: 'down' | 'up' | 'move' | 'wheel', pointer: LabPointer, event: PointerEvent | WheelEvent): boolean;
  /**
   * 화면 위 표시에서 온 명령(단추 등). 위쪽 줄에서 시각을 바꾸면 무대가 world.hour 를 바꾼 뒤 command('hour', 시각) 도 부른다 —
   * 자기 시계가 있는 놀이(오늘의 하루)는 이것으로 그 시각으로 건너뛴다.
   */
  command?(name: string, value?: unknown): void;
}

export type LabModeFactory = () => LabMode;
