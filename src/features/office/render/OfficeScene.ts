/**
 * 사무실의 그리는 물체 전부 — 이 클래스 하나가 쥐고, dispose() 한 번으로 전부 치운다.
 *
 * 장면이 둘이다.
 *  - world: 낮은 해상도 그림판에 그리는 도트 세계(바닥, 벽, 창문, 사람).
 *  - sharp: 화면 해상도 그대로 그리는 선명한 층(보드). world 는 보드 자리에 '구멍'(투명)을 내고, 화면에는 sharp 를 먼저
 *    그린 뒤 구멍 난 world 를 덮는다. 사람이 보드 앞에 서면 world 쪽이 가리므로 앞뒤가 자연스럽게 맞는다.
 *
 * 물체를 더하는 법: world 나 sharp(또는 사람·던진 물건을 담는 actors)에 add 하고, 새로 만든 geometry·material·texture 는
 * own() 에 맡긴다. 방과 함께 다시 지어야 하는 것은 setRoom 안에서 만든다.
 * DOM 을 쓰지 않아 node 테스트가 그대로 가져온다. 보드 그림(캔버스)은 밖에서 만들어 준다(paintBoard).
 *
 * 벽: 벽 조각의 평면도(domain/officeWalls.ts 의 officeWallPlan)대로 상자를 세운다 — 어디에 서고, 벽끼리 만나는 자리에서
 * 어디를 끊고 메우는지, 문 자리가 어디인지는 모두 그쪽이 정한다(걷는 규칙과 같은 칸 지도·같은 문 규칙이라, 막힌 곳에는 벽이
 * 보이고 벽이 보이는 곳은 막혀 있다). 문 자리는 비우고 그 위에 문틀을 얹는다. 안이 가려지지 않게 하는 규칙이 둘이다.
 *  - 카메라 쪽(남쪽) 바깥벽은 낮은 턱으로만 그린다.
 *  - 가로 벽(북쪽 벽)은 내 캐릭터가 그 뒤에 가려질 자리에 서면 낮은 턱으로 내려간다(stepWalls — 언제 내려가는지는
 *    domain/officeCamera.ts 의 officeWallHides 가 정한다). 그 벽에 건 보드와 창문은 벽이 다 올라와 있을 때만 보인다.
 *  - 꾸미는 동안에는 방 사이의 가로 벽을 모두 내려 두는데, 그때는 낮은 턱 위에 액센트색 띠를 얹는다(바닥이 이어져 보여도
 *    거기가 벽임이 보이게).
 *  - **문은 벽이 내려가도 서 있다**(4차): 문틀과 문짝은 내려가는 묶음에 넣지 않는다 — 내려간 벽에서 문 자리만 뚫린 채 비어 보이지
 *    않고, 문이 열리고 닫히는 것도 그대로 보인다. 뒤가 비치지 않는 문짝(나무 · 젖빛)은 나를 가리는 동안 열어 두고(stepDoors),
 *    꾸미느라 내려 둔 벽의 문짝은 접어 둔다. 벽면의 그림인 테라스 문도 서 있되, 그 문이 나를 가릴 때만 벽과 함께 숨는다(stepWalls).
 *
 * 가구: setProps 가 목록을 통째로 다시 짓는다(모양·재질은 OfficeFurnitureKit 이 기억해 두고 돌려 쓴다). 길을 막는 가구는
 * world 에, 세워 둔 그림(화분)은 사람과 같은 actors 에 들어간다. 꾸미기 모드의 격자·놓일 자리 미리 보기(ghost)·표시 네모
 * (highlight)도 여기서 쥔다.
 *
 * 도트 편집기로 그린 것: 내 캐릭터는 setPersonArt 로 걷는 그림 열두 장을 그 자리에서 다시 담고, 직접 그린 그림은 setArt 로
 * 받아 가구처럼 짓는다(종류 이름이 그림의 id 인 가구). 둘 다 물체를 다시 짓지 않고 그림만 바꾼다.
 *
 * 책상 소품의 또렷한 층(render/officeDeskFine.ts): 미리 그려 둔 소품과 64 · 128점으로 그린 소품은 책상의 묶음 안에 있되 따로 된 층에
 * 산다 — world 를 그림판에 그릴 때 빠지고, 무대가 화면에 바로 그린다. 소품을 덮을 수 있는 반투명한 것(유리 · 가스 · 꾸미기 표시)을 새로
 * 더하면 over() 로 표시한다: 그 소품 위에 한 번 더 그려진다.
 *
 * 방구와 환기: 가스는 setGas 로 받은 계산(domain/officeGas.ts)을 두 겹의 판(render/officeGasLayer.ts)으로 그린다 — 방과 따로
 * 쥐고, 한 장마다 syncGas 로 그림을 옮긴다. 창문·테라스 문은 닫힌 그림과 열린 그림을 둘 다 만들어 두고 setVentOpen 으로 바꾼다
 * (방을 다시 지으면 모두 닫힌 그림으로 돌아가므로, 무대가 열려 있는 것을 다시 알려 준다).
 */
import {
  Box3, BoxGeometry, BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, NoBlending, PlaneGeometry,
  Matrix4, PerspectiveCamera, Quaternion, RingGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { OfficeFurnitureBatches } from './OfficeFurnitureBatches.ts';
import { BoxFaceCuller } from './BoxFaceCuller.ts';
import type { Camera, DataTexture, Material, Object3D, Texture } from 'three';
import { OFFICE_MAX_EXTENT, OFFICE_WALL_HEIGHT, isOfficeFloorArtId } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeLayout, OfficeProp, OfficeRoom, OfficeWallItem, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { OFFICE_WALL_DROP_SECONDS, OFFICE_WALL_HIDE_SIDE, officeWallHides } from '../domain/officeCamera.ts';
import type { OfficeEye } from '../domain/officeCamera.ts';
import { OFFICE_DESK_ART_CELLS, officeDeskArtKind } from '../domain/officeDeskTop.ts';
import type { OfficeDeskPlaced } from '../domain/officeDeskTop.ts';
import { officeFurniture, officePropRect } from '../domain/officeFurniture.ts';
import { officeDeskPaperMark } from '../domain/officeSpot.ts';
import type { OfficeDeskPaper } from '../domain/officeSpot.ts';
import { officeGasCellShown, officeSpaceAt, officeSpaceOfRoom, officeSpaceShown, officeSpaces } from '../domain/officeSpaces.ts';
import type { OfficeSpaces } from '../domain/officeSpaces.ts';
import type { OfficeGas } from '../domain/officeGas.ts';
import { officeGridPixels } from '../domain/officeFurnitureArt.ts';
import { officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid, OfficeSolid, OfficeWallRun } from '../domain/officeGrid.ts';
import { officeTerraceDoorHides } from '../domain/officeInteract.ts';
import { officeWalkerFrame } from '../domain/officeMove.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import { officeShade } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officeFloorLook, officeFloorLookKey } from '../domain/officeFloorArt.ts';
import {
  OFFICE_GLASS_TINT, officeDoorLeafPixels, officeGlassAlpha, officeGlassPixels, officeRailPixels, officeVentPixels, officeWallPixels, officeWallTones,
} from '../domain/officeRoomArt.ts';
import { officeWallItemRun } from '../domain/officeRooms.ts';
import { OFFICE_DOOR_OPEN_REACH, OFFICE_RAIL_HEIGHT, officeWallLookClear } from '../domain/officeWallSkins.ts';
import type { OfficeWallLook } from '../domain/officeWallSkins.ts';
import { OFFICE_SEE_THROUGH_ALPHA, officeBodyCover, officeSeeThroughShown } from '../domain/officeSeeThrough.ts';
import type { OfficeWallBox } from '../domain/officeSeeThrough.ts';
import { officeTurnEye, officeTurnFacing, officeTurnPoint, officeTurnPointBack, officeTurnWallItem, officeTurnWallSkins, officeTurnedRoom } from '../domain/officeTurn.ts';
import type { OfficeTurn } from '../domain/officeTurn.ts';
import { OFFICE_WALL_THICKNESS, officeWallPlan } from '../domain/officeWalls.ts';
import type { OfficeWallSkinSpan } from '../domain/officeWalls.ts';
import { OFFICE_FRAME_KEYS, buildOfficeFrames, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import { isOfficeWide } from '../domain/officeWide.ts';
import { officeColor } from './officeColor.ts';
import { OFFICE_FINE_LAYER, OFFICE_OVER_LAYER, createOfficeFineView } from './officeDeskFine.ts';
import { buildOfficeDeskItems } from './officeDeskItemMesh.ts';
import { buildOfficeSpot } from './officeSpotMesh.ts';
import { OFFICE_TANK_BOX, OfficeFurnitureKit, buildOfficeProp } from './officeFurnitureMesh.ts';
import type { OfficeArtFacesGiven, OfficeTankPane } from './officeFurnitureMesh.ts';
import type { OfficeLightLook } from './light/officeLit.ts';
import { OfficeGasLayer } from './officeGasLayer.ts';
import { OfficeWindowPreview } from './OfficeWindowPreview.ts';
import type { OfficeWindowPiece } from './OfficeWindowPreview.ts';
import { OfficeDaylight } from './OfficeDaylight.ts';
import { OFFICE_CIGARETTE_WIDE, officeCigaretteMaterial, officeCigarettePixels, officeCigaretteShift, officeMouths } from './officeCigarette.ts';
import type { OfficeMouths } from './officeCigarette.ts';
import { officePersonTexture, officePixelTexture, officeSpriteMaterial, officeSpriteOverGlassMaterial, officeSpriteThroughMaterial, writeOfficePixelTexture } from './officeTexture.ts';

export { officePixelTexture };

export interface OfficeDisposable { dispose(): void }

export type OfficeBoardKind = 'whiteboard' | 'notice' | 'calendar';
/** 보드 한 장의 그림을 만든다. width·height 는 칸 단위, id 는 그 벽붙이의 id(어느 보드인지). 돌려준 그림은 장면이 맡아 치운다. */
export type OfficeBoardPainter = (kind: OfficeBoardKind, width: number, height: number, id: string) => Texture;

export interface OfficePerson {
  mesh: Mesh;
  shadow: Mesh;
  /** 해 · 달이 드리우는 그림자(테라스에서 빛이 있을 때만 보인다 — castLight). 지금 그림의 모양 그대로 빛 반대쪽 바닥에 눕는다. */
  cast: Mesh;
  /** 지금 그림자의 크기(바닥에 서 있으면 1). */
  shade: number;
  /** 몸이 줄어든 만큼(변기로 빨려 들어갈 때 — 보통은 1). */
  small: number;
  textures: Record<OfficeFrameKey, DataTexture>;
  /** 지금 걸려 있는 걷는 그림의 이름. */
  frame: string;
  /**
   * 걷는 그림 대신 걸친 동작 · 시선의 그림(없으면 null — showPerson). 몸만 그린 것은 32×48, 몸 밖까지 그린 것은 64×64(domain/officeWide.ts)이고
   * 크기마다 텍스처 하나를 두고 다시 쓴다. 걷는 그림 열두 장은 덮어쓰지 않는다.
   */
  acting: { pixels: OfficePixels; texture: DataTexture } | null;
  boards: { body?: DataTexture; wide?: DataTexture };
  /** 벽 너머로 비춰 보이는 같은 그림(내 캐릭터만 — 없으면 null). 몸이 벽에 절반 넘게 가려졌을 때만 보인다(stepSeeThrough). */
  through: Mesh | null;
  /** 유리 면 너머로 비춰 보이는 같은 그림(through 와 함께 켜지고 꺼진다). 유리 면은 깊이를 적지 않아 따로 그린다. */
  throughGlass: Mesh | null;
  /** 입의 자리(그림에서 읽은 것)와, 입에 문 담배(피우는 동안만 — smokePerson). */
  mouths: OfficeMouths;
  cigarette: Mesh | null;
}

/** 발밑 그림자의 크기(칸): 화면에서 가로로 긴 타원. */
const SHADOW_WIDE = 0.3, SHADOW_DEEP = 0.3 * 0.75;
/** 뜬 높이에 따른 그림자의 크기: 들썩이는 정도(0.2칸)까지는 그대로, 그 위로는 조금씩 작아진다. */
const officeLiftShade = (lift: number) => (lift > 0.2 ? Math.max(0.45, 1 - (lift - 0.2) * 0.35) : 1);

const WALL_THICKNESS = OFFICE_WALL_THICKNESS;
/** 낮은 턱의 높이(칸). 남쪽 바깥벽과, 내려간 가로 벽이 이 높이다. */
export const OFFICE_CURB_HEIGHT = 0.35;
/** 꾸미는 동안 내려 둔 방 사이 벽의 윗면에 얹는 띠의 색(Bflow 액센트). */
const DIVIDER_MARK = '#6c5ce7';
/** 빈 땅의 격자를 사무실 둘레로 이만큼 더 보여 준다(칸). 그 안에 바닥을 새로 깔 수 있다. */
export const OFFICE_GROUND_MARGIN = 6;
/** 창과 테라스 문으로 든 햇빛이 바닥에 닿는 길이(칸). */
const SUN_LENGTH = 2.4;
const DOOR_FRAME = 0.08;
const GLASS = '#9fd3e6';
/** 열어 둔 남쪽 유리 띠 너머로 보이는 하늘. */
const OPEN_SKY = '#dff3fb';
/** 꾸미기 격자의 높이. 햇빛 조각(0.008)과 러그(0.011~)보다 위다. */
const GRID_Y = 0.026;
/** 앉은 사람을 낮추는 높이(칸). 말풍선도 같은 만큼 내려간다(OfficeStage). */
export const SEATED_DROP = -0.2;
const BOARD_FRAME = '#8a8c9a';
const MARK_SECONDS = 0.6;
/** 유리(벽 · 문짝)를 그리는 차례: 바닥의 그림자 · 햇빛 뒤, 가스 앞. 유리는 깊이를 적지 않으므로 차례로 앞뒤를 맞춘다. */
const GLASS_ORDER = 2;
/**
 * 벽 상자(와 벽 높이의 기둥)를 그리는 차례와, 벽 너머로 비춰 보이는 내 캐릭터의 차례. 벽을 가장 먼저 그리고, 비친 몸을 그 위에
 * 섞은 다음, 나머지(바닥 · 가구 · 사람)를 제 깊이대로 그린다 — 벽보다 앞에 놓인 가구는 비친 몸을 덮고, 가구에 가린 다리는 비치지
 * 않는다. 불투명한 것끼리는 깊이로 가리므로 벽을 먼저 그려도 그림은 한 점도 달라지지 않는다.
 * 뒤가 그대로 보이지 않는 유리 벽은 둘로 나뉜다: 틀(윗면 · 끝)은 벽과 같은 차례라 위의 그림이 그 위에 비치고, 유리 면은 깊이를
 * 적지 않으므로 유리를 다 그린 다음(가스보다는 먼저)에 한 번 더 비춘다(THROUGH_GLASS_ORDER) — 짙은 젖빛 유리나 내린 블라인드
 * 뒤에서도 몸이 묻히지 않는다.
 */
const WALL_ORDER = -2, THROUGH_ORDER = -1, THROUGH_GLASS_ORDER = GLASS_ORDER + 0.5;
/** 원근(화각)이 이 아래면 '원근이 거의 없는 시점'이다: 옆벽의 안쪽 면이 화면에 몇 점으로만 선다. 기본 시점은 26 이다. */
export const OFFICE_FLAT_FOV_DEG = 6;
/** 문짝의 두께(칸)와, 바닥에서 띄우는 높이(바닥에서 올라온 '벽 상자'가 아니다 — 걷기를 막지 않는 그림이다). */
const LEAF_THICK = 0.06, LEAF_LIFT = 0.03;
/** 문짝이 열리고 닫히는 데 걸리는 시간(초)과, 다 열렸을 때 남는 폭의 비율(문틀 옆에 접혀 선 모습). */
const DOOR_SECONDS = 0.2, DOOR_FOLD = 0.14;
/** 문이 열리는 자리: 문의 양 끝에서 벽을 따라 이만큼 더(칸). */
const DOOR_SIDE_REACH = 0.45;

/** 놓을 수 있는 자리의 표시색과 놓을 수 없는 자리의 표시색. */
const HIGHLIGHT_OK = '#a29bfe', HIGHLIGHT_BAD = '#e0675a';
/** 놓으려는 것(미리 보기)을 바닥에서 살짝 띄우는 높이. */
const GHOST_LIFT = 0.02;

/**
 * 책상 위에 올릴 것: 어느 책상(가구 id)의 윗면(높이 y)에 무엇을 어디에. 자리는 그 책상의 템플릿 좌표다(domain/officeDeskTop.ts).
 * 아래 넷은 그 책상에 걸린 것이다(v1.162.0 — 짓는 곳은 render/officeSpotMesh.ts). 없으면 예전과 똑같이 짓는다.
 */
export interface OfficeDeskTop {
  id: string; y: number; items: readonly OfficeDeskPlaced[];
  /** 그려진 모니터의 수(아래 셋의 자리를 정한다 — domain/officeFurniture.ts 의 officeScreenSpots). */
  screens?: number;
  /** 모니터의 낙서. 열쇠가 같으면 같은 그림이다. */
  doodle?: { key: string; pixels: OfficePixels; dark?: boolean } | null;
  /** 붙은 쪽지들(차례대로): 색과, 있으면 모니터 화면 위의 자리 · 크기(v1.163.0). */
  papers?: readonly OfficeDeskPaper[];
  /** 휴가 팻말의 글. 있으면 모니터가 꺼진 모습이다. */
  sign?: string;
}

/** 책상 하나의 위에 지어 둔 것: 올릴 것과, 그것을 지어 넣은 묶음 · 그것이 쓰는 재질의 이름 · 지은 소품의 수 · 그 가운데 또렷한 층의 것. */
interface DeskBuilt { top: OfficeDeskTop; group: Group | null; readonly paints: Set<string>; built: number; fine: number }

/** 책상을 떠나 있는 소품 하나: 이름(무대가 정한다) · 종류(책상 소품의 열쇠) · 발밑의 자리(세계의 칸)와 높이 · 화면에서 돈 각. */
export interface OfficeLooseItem { readonly id: string; readonly kind: string; readonly x: number; readonly y: number; readonly z: number; readonly roll: number }
interface LooseBuilt { readonly kind: string; readonly group: Group; readonly paints: Set<string>; fine: boolean; at: OfficeLooseItem }
/** 구르는 소품이 도는 축의 높이(칸): 작은 소품들의 한가운데쯤. */
const LOOSE_MIDDLE = 0.11;
const LOOSE_AXIS = new Vector3(), LOOSE_FACE = new Quaternion();

/** 올릴 것이 같은지(같은 높이에 같은 소품이 같은 자리에, 걸린 것도 같은 것). 같으면 그 책상은 다시 짓지 않는다. */
const sameDeskTop = (a: OfficeDeskTop, b: OfficeDeskTop) => a === b || (a.y === b.y && a.screens === b.screens && a.sign === b.sign
  && (a.doodle?.key ?? '') === (b.doodle?.key ?? '') && (a.papers ?? []).map(officeDeskPaperMark).join() === (b.papers ?? []).map(officeDeskPaperMark).join() && a.items.length === b.items.length
  && a.items.every((item, at) => item.kind === b.items[at].kind && item.x === b.items[at].x && item.z === b.items[at].z));

/** 벽 위의 한 자리(벽에 붙일 것의 미리 보기·고른 것 표시). */
export interface OfficeWallMark { side: OfficeWallSide; line: number; from: number; to: number; y0: number; y1: number }

/** 내려갈 수 있는 가로 벽 하나. */
interface DropWall {
  line: number;
  from: number;
  to: number;
  /** 방과 방 사이의 벽인지(꾸미는 동안 한꺼번에 내리는 것은 이것뿐이다). */
  interior: boolean;
  /** 다 올라온 벽과 낮은 턱. 이 벽에 난 문의 문틀과 문짝은 어느 쪽에도 들지 않는다(벽이 내려가도 서 있다). */
  up: Group;
  low: Group;
  /** 이 벽에 난 문의 문틀(기둥 · 윗막이 — 세계의 칸). 벽이 내려가 있는 동안 이것에 가려진 내 몸은 조금이라도 비춘다(stepSeeThrough). */
  frames: readonly OfficeWallBox[];
  /** 이 벽에 건 것(보드·창문). 벽이 다 올라와 있을 때만 보인다. */
  hung: Object3D[];
  /**
   * 이 벽에 붙은 테라스 문(벽면의 그림). 문은 벽이 내려가도 서 있다 — 그 문이 나를 가릴 자리에 내가 서 있는 동안만 벽과 함께 숨는다
   * (stepWalls. 가리는지는 domain/officeInteract.ts 의 officeTerraceDoorHides — 누르기와 같은 잣대다). item 은 화면에서 본 틀의 것.
   */
  doors: Array<{ item: OfficeWallItem; things: Object3D[]; on: boolean }>;
  /** 방 사이 벽의 낮은 턱 위에 얹은 띠. 꾸미는 동안에만 보인다(low 안에 들어 있어 벽이 내려갔을 때만). */
  caps: Object3D[];
  /** 뒤가 그대로 보이는 벽인지(통째로 난간이거나 맑은 유리). 그런 벽은 나를 가려도 내려가지 않는다 — 유리 너머로 보인다. */
  clear: boolean;
  /** 0 = 다 올라옴, 1 = 다 내려감. */
  t: number;
}

/** 문짝 하나: 사람이 가까이 오면 문틀 쪽으로 접히고(열림), 멀어지면 펴진다(닫힘). 걷기와는 상관없는 그림이다. */
interface DoorLeaf {
  /** 경첩 자리에 놓인 묶음. 벽을 따라 줄어들며 접힌다. */
  pivot: Group;
  alongX: boolean;
  /** 문 자리의 가운데(벽을 따라 잰 값)와 반 폭, 벽 선의 자리. */
  mid: number;
  half: number;
  line: number;
  /**
   * 닫혀 있으면 뒤에 선 나를 가리는 문짝인지(카메라를 마주 보는 벽의 나무 · 젖빛 문짝)와, 그 문의 위 끝 높이.
   * 그런 문짝은 가까이 가지 않아도 나를 가리는 동안 열어 둔다 — 문짝은 벽이 내려가도 서 있어서, 닫힌 문짝 뒤에 서면 몸이 묻힌다.
   */
  solid: boolean;
  top: number;
  /**
   * 내려갈 수 있는 가로 벽(방 사이)의 문짝인지. 그 벽이 내려가도 문틀과 문짝은 서 있다. 꾸미는 동안 그 벽을 모두 내려 둘 때는
   * (setWallsAllDown) 문짝을 접어 둔다 — 닫힌 문짝이 그 뒤의 바닥을 가리면 벽을 내려 둔 보람이 없다.
   */
  drops: boolean;
  /** 0 = 닫힘, 1 = 다 열림. */
  t: number;
}

/** 화면에서 본 틀의 그 자리에 선 사람(고양이) 앞에서 이 문이 열리는가. */
function besideDoor(door: DoorLeaf, at: { x: number; z: number }): boolean {
  const along = door.alongX ? at.x : at.z, cross = door.alongX ? at.z : at.x;
  return Math.abs(along - door.mid) <= door.half + DOOR_SIDE_REACH && Math.abs(cross - door.line) <= OFFICE_DOOR_OPEN_REACH;
}

/** 방 하나의 바닥: 꼭짓점의 칸 자리와, 지금 깔려 있는 그림(방마다 한 장). */
interface RoomFloor {
  /** 방의 번호(칸 지도의 순서). */
  index: number;
  /** 꼭짓점마다의 칸 자리 [x, z, x, z, …]. 그림 좌표는 여기서 계산한다. */
  cells: number[];
  uv: Float32BufferAttribute;
  material: MeshBasicMaterial;
  texture: DataTexture | null;
  /** 깔려 있는 그림의 이름표(officeFloorLookKey). */
  key: string;
  /** 이어 깐 직접 그린 그림의 id(그림 무늬가 아니면 ''). 그 그림이 바뀌면 이 바닥을 다시 그린다. */
  art: string;
  room: Pick<OfficeRoom, 'floor' | 'pattern'>;
}

/** 깊이를 적지 않는 반투명한 것: 책상 소품을 화면에 그린 뒤 그 위에 한 번 더 그려지게 표시한다(officeDeskFine.ts). */
const over = <T extends Object3D>(thing: T): T => { thing.layers.enable(OFFICE_OVER_LAYER); return thing; };

const horizontal = (side: OfficeWallSide) => side === 'N' || side === 'S';
const NO_WAYS: ReadonlySet<string> = new Set();

export class OfficeScene {
  /** 그림자용 카메라는 눈과 반대 방향도 본다. 그림자가 켜진 장면은 재질 교체를 하지 않는다. */
  restoreBoxFaces(): void {
    if (!this.cullBoxFaces) return;
    this.cullBoxFaces = false;
    this.roomFaces.restore();
    this.propFaces.restore();
    this.furniture.restore();
  }

  /** 낮은 해상도로 그리는 도트 세계. */
  readonly world = new Scene();
  cullBoxFaces = false;
  private readonly furniture = new OfficeFurnitureBatches();
  private readonly roomFaces = new BoxFaceCuller();
  private readonly propFaces = new BoxFaceCuller();
  /** 같은 물체를 가림 처리용으로 그릴 때 쓰는 루트. Three가 장면별로 기록하는 광원 목록을 방의 것과 분리한다. */
  readonly overlay = new Scene();
  /** 화면 해상도 그대로 그리는 선명한 층(보드). */
  readonly sharp = new Scene();
  /** 사람처럼 움직이는 것들. world 안에 있다. */
  readonly actors = new Group();
  /** 책상 소품의 또렷한 층이 보는 값(무대가 그림판의 깊이와 화면에 놓인 자리를 채운다). */
  readonly fine = createOfficeFineView();

  private readonly paintBoard: OfficeBoardPainter;
  private readonly owned = new Set<OfficeDisposable>();
  private readonly roomWorld = new Group();
  private readonly roomSharp = new Group();
  private roomOwned: OfficeDisposable[] = [];
  private readonly spriteGeometry: PlaneGeometry;
  /** 해 · 달 그림자가 나눠 쓰는 값: 바닥에서 그림자가 뻗는 쪽(세계 x · z), 길이(사람 키 1.5 기준), 짙기, 잘라 낼 테라스 바닥(x0 · z0 · 폭 · 깊이). */
  private readonly castShared = {
    castDir: { value: new Vector2(0, 1) }, castLen: { value: 1 }, castStrength: { value: 0 }, castClip: { value: new Vector4() },
    /** 건물 그림자 지도(테라스 바깥의 것을 그대로 — 이미 그늘인 바닥에는 사람 그림자를 겹쳐 그리지 않는다). */
    castMap: { value: null as Texture | null }, castMatrix: { value: new Matrix4() }, castShade: { value: new Vector4() },
  };
  /** 모든 사람의 해 · 달 그림자(빛이 없으면 통째로 감춘다). */
  private readonly casts = new Group();
  private readonly shadowGeometry: CircleGeometry;
  private readonly shadowMaterial: MeshBasicMaterial;
  private readonly punchMaterial: ShaderMaterial;
  private readonly mark: Mesh;
  private readonly markMaterial: MeshBasicMaterial;
  private markLeft = 0;
  private readonly kit: OfficeFurnitureKit;
  /** 길을 막는 가구와 러그. */
  private readonly propWorld = new Group();
  /** 세워 둔 그림인 가구(화분). 사람과 같은 방식으로 가려진다. */
  private readonly propActors = new Group();
  private readonly propGroups = new Map<string, Group>();
  private readonly tankPanes: OfficeTankPane[] = [];
  private tankFine = false;
  private tankLit = false;
  private readonly rolling = new Map<string, number>();

  /** 실제 배치와 소유권은 건드리지 않고, 의자와 탄 동료만 함께 옮긴다. */
  rollChair(id: string, pose: { x: number; z: number; angle: number; lift: number } | null): void {
    const group = this.propGroups.get(id), spot = this.propSpots.get(id);
    if (!group || !spot) return;
    const home = this.rolling.get(id) ?? group.rotation.y;
    if (pose) this.rolling.set(id, home); else this.rolling.delete(id);
    const { x, z } = pose ?? spot;
    group.position.set(x, pose?.lift ?? 0, z);
    group.rotation.y = home + (pose?.angle ?? 0);
    group.visible = this.spaceShows(x, z);
  }
  /**
   * 공간(실내 · 테라스 — domain/officeSpaces.ts)마다의 묶음. 방을 지을 때 바닥 · 벽 · 벽에 붙인 것을 그것이 속한 공간의 묶음에 담아 두고,
   * 보는 공간이 바뀌면 묶음째 켜고 끈다(setSpace) — 방을 다시 짓지 않는다. 두 공간 사이의 벽은 두 공간 모두에 속한다.
   * 공간이 하나뿐이면(테라스가 없다) 묶음을 두지 않고 roomWorld · roomSharp 에 바로 담는다(예전과 같은 나무).
   */
  private spaceParts: Array<{ spaces: readonly number[]; world: Group; sharp: Group }> = [];
  /** 지금 짓는 것이 담길 곳(setRoom 이 조각마다 바꾼다). */
  private home: Object3D = this.roomWorld;
  private homeSharp: Object3D = this.roomSharp;
  /** 두 공간 사이의 문 자리를 가리는 어두운 판(문 너머의 그리지 않는 공간이 비쳐 보이지 않게). 꾸미는 중에는 걷는다. */
  private veils: Object3D[] = [];
  private readonly windows = new OfficeWindowPreview();
  daylight: OfficeDaylight | null = null;
  enableDaylight() { this.daylight ??= new OfficeDaylight(this.world); }
  private spaces: OfficeSpaces = { ofRoom: [], count: 1 };
  /** 세계의 칸 지도(돌리지 않은 것). 가구와 사람이 어느 공간에 있는지는 세계의 자리로 본다. */
  private roomGrid: OfficeGrid | null = null;
  /** 보는 공간. null 이면 모두 보인다(꾸미는 중, 또는 아직 정하지 않았다). */
  private viewSpace: number | null = null;
  /** 가구마다의 자리(차지한 네모의 가운데). 어느 공간의 것인지 정할 때 쓴다. */
  private readonly propSpots = new Map<string, { x: number; z: number }>();
  /** 다른 공간으로 가는 문(벽붙이)의 id 들. */
  private wayIds: ReadonlySet<string> = NO_WAYS;
  /** 놓으려는 것의 미리 보기. */
  private readonly ghost = new Group();
  private readonly highlight: Mesh;
  private readonly highlightMaterial: MeshBasicMaterial;
  /** 여럿을 고른 가구들을 덮는 네모들(한 물체에 모아 그린다 — 수백 개여도 그리는 부름은 하나). */
  private readonly picks: Mesh;
  private readonly picksMaterial: MeshBasicMaterial;
  private picksRoom = 0;
  /** 끌어 잡는 고르기 네모: 옅은 면과 테두리. */
  private readonly band: Group;
  private gridMesh: Mesh | null = null;
  private gridOn = false;
  /** 바닥이 없는 땅의 격자(바닥을 깔거나 걷어 내는 동안만 보인다). */
  private groundMesh: Mesh | null = null;
  private groundOn = false;
  private readonly wallMark: Mesh;
  private readonly wallMarkMaterial: MeshBasicMaterial;
  private dropWalls: DropWall[] = [];
  /** 뒤가 비치지 않는 벽 조각들(세계의 칸). host 는 그 조각이 담긴 묶음 — 그 묶음이 보이고 다 서 있을 때만 센다(stepSeeThrough). */
  private wallSolids: Array<{ host: Object3D; box: OfficeWallBox }> = [];
  private readonly solidsNow: OfficeWallBox[] = [];
  private seeThroughOn = true;
  /** 원근이 거의 없는 시점에서만 보이는 것(옆벽 창의 윗면 유리 띠)과, 지금 그런 시점인지. */
  private flatOnly: Mesh[] = [];
  private flatView = false;
  /** 방을 막 다시 지었다: 다음 stepWalls 는 움직임 없이 바로 제자리에 놓는다. */
  private wallsFresh = false;
  private wallsAllDown = false;
  private wallDropOn = true;
  /** 문짝들(방을 다시 지으면 새로 채운다). */
  private doorLeaves: DoorLeaf[] = [];
  /** 방을 막 다시 지었다: 다음 stepDoors 는 움직임 없이 바로 제 모습으로 놓는다(문 앞에 선 채로 꾸며도 문이 펄럭이지 않게). */
  private doorsFresh = false;
  /** 창문·테라스 문의 그림을 열린 모습·닫힌 모습으로 바꾸는 손잡이(벽붙이 id → 바꾸기). 방을 다시 지으면 새로 채운다. */
  private readonly vents = new Map<string, (open: boolean) => void>();
  private gasLayer: OfficeGasLayer | null = null;
  /** 담배의 그림(보는 쪽마다 한 장 — 누가 처음 피울 때 만들고, 모두가 같이 쓴다). */
  private readonly cigarettes = new Map<OfficeFacing, DataTexture>();
  /** 방마다의 바닥(방을 다시 지으면 새로 채운다). 바닥의 색 · 무늬만 바뀌면 setFloorLooks 가 그림만 바꾼다. */
  private floors: RoomFloor[] = [];
  /** 받아 둔 바닥 그림(직접 그린 것, 바닥에 깔기). 방의 무늬로 이어 깔 때 쓴다 — 편집기가 고치는 바로 그 그림판이다. */
  private readonly floorArts = new Map<string, OfficePixels>();
  /** 놓인 가구들이 쓰는 색 · 그림 재질의 이름과, 미리 보기가 쓰는 것. 어느 쪽도 쓰지 않는 것은 치운다(sweepPaints). */
  private readonly propPaints = new Set<string>();
  private readonly ghostPaints = new Set<string>();
  /** 책상 위에 올려 둔 소품: 책상의 가구 id → 그 책상의 한 벌(내 책상과 남의 책상들). */
  private readonly desks = new Map<string, DeskBuilt>();
  /** 책상을 떠난 소품들(들려 있거나 · 날거나 · 바닥에 있다). 이름 → 묶음 하나에 소품 하나. */
  private readonly loose = new Map<string, LooseBuilt>();
  private readonly looseWorld = new Group();
  /**
   * 보는 방향(오른쪽으로 90도씩 돌린 횟수 — domain/officeTurn.ts). 방(바닥 · 벽 · 벽붙이)은 그 방향에서 '화면에서 본 틀'로 지어
   * roomWorld · roomSharp 를 통째로 거꾸로 돌려 세계의 제자리에 놓는다: 어느 벽이 낮은 턱이고 어느 벽이 내려가는지, 어느 벽의
   * 보드가 그려지는지를 정하는 아래의 코드는 늘 '카메라가 남쪽에 있다'로 읽으면 된다. 가구 · 사람 · 가스 · 표시는 세계의 자리 그대로다.
   */
  private turn: OfficeTurn = 0;
  /** 카메라 쪽 바깥벽(낮은 턱)의 구간들 — 화면에서 본 틀의 값. 벽 표시가 턱 높이로 줄어드는 자리다(setWallMark). */
  private curbs: Array<{ line: number; from: number; to: number }> = [];
  private disposed = false;

  constructor(paintBoard: OfficeBoardPainter) {
    this.paintBoard = paintBoard;
    // 도트 세계에서 계산한 행렬을 그대로 쓴다. 조명 없는 덧칠 층을 그려도 다음 장의
    // 조명 구성은 바뀌지 않아, 모든 가구의 셰이더를 장마다 다시 찾지 않는다.
    this.overlay.matrixWorldAutoUpdate = false;
    this.overlay.add(this.world);
    // Three가 월드 행렬을 갱신한 다음, 그리기 목록을 만들기 직전에만 뒷면을 제외한다.
    this.world.onBeforeRender = (_renderer, _scene, camera) => {
      if (!this.cullBoxFaces || !(camera instanceof PerspectiveCamera)) return;
      if (this.viewSpace === 0) this.furniture.apply(this.world, camera);
      this.roomFaces.apply(camera);
      this.propFaces.apply(camera);
    };
    this.world.add(this.roomWorld, this.casts, this.actors);
    this.casts.visible = false;
    this.sharp.add(this.roomSharp);
    this.spriteGeometry = this.own(new PlaneGeometry(1, 1));
    this.spriteGeometry.translate(0, 0.5, 0);
    this.shadowGeometry = this.own(new CircleGeometry(1, 16));
    this.shadowMaterial = this.own(new MeshBasicMaterial({ color: officeColor(0x000000), transparent: true, opacity: 0.22, depthWrite: false }));
    // 보드 자리를 투명하게 뚫는다. 섞지 않고 덮어써야 구멍이 된다.
    this.punchMaterial = this.own(new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      blending: NoBlending,
    }));
    // 바닥을 눌러 정한 갈 곳 표시.
    this.markMaterial = this.own(new MeshBasicMaterial({ color: officeColor('#a29bfe'), transparent: true, opacity: 0, depthWrite: false }));
    this.mark = new Mesh(this.own(new RingGeometry(0.26, 0.4, 4, 1, Math.PI / 4)), this.markMaterial);
    this.mark.rotation.x = -Math.PI / 2; this.mark.visible = false;
    this.world.add(this.mark);
    this.kit = new OfficeFurnitureKit({
      own: (thing) => this.own(thing), release: (thing) => { if (this.owned.delete(thing)) thing.dispose(); },
      spriteGeometry: this.spriteGeometry, shadowGeometry: this.shadowGeometry,
      shadowMaterial: this.shadowMaterial, fine: this.fine,
    });
    this.ghost.visible = false;
    this.world.add(this.propWorld, this.looseWorld, this.ghost);
    this.actors.add(this.propActors);
    // 꾸미기 모드에서 고른 가구·놓일 자리를 덮는 반투명한 네모. 늘 맨 위에 보인다.
    this.highlightMaterial = this.own(new MeshBasicMaterial({ color: officeColor(HIGHLIGHT_OK), transparent: true, opacity: 0.38, depthWrite: false, depthTest: false }));
    this.highlight = new Mesh(this.own(new PlaneGeometry(1, 1)), this.highlightMaterial);
    this.highlight.rotation.x = -Math.PI / 2; this.highlight.visible = false; this.highlight.renderOrder = 5;
    this.world.add(over(this.highlight));
    // 여럿을 고른 가구들의 표시: 한 개를 골랐을 때와 같은 네모를 가구마다. 자리는 setPicks 가 채운다.
    this.picksMaterial = this.own(new MeshBasicMaterial({ color: officeColor(HIGHLIGHT_OK), transparent: true, opacity: 0.38, depthWrite: false, depthTest: false, side: DoubleSide }));
    this.picks = new Mesh(this.own(new BufferGeometry()), this.picksMaterial);
    this.picks.visible = false; this.picks.renderOrder = 5; this.picks.frustumCulled = false;
    this.world.add(over(this.picks));
    // 고르기 네모: 옅은 면 위에 한 점 굵기의 테두리(도트 세계의 한 점).
    const bandFill = new Mesh(this.highlight.geometry, this.own(new MeshBasicMaterial({ color: officeColor(HIGHLIGHT_OK), transparent: true, opacity: 0.14, depthWrite: false, depthTest: false })));
    bandFill.rotation.x = -Math.PI / 2; bandFill.renderOrder = 6;
    const bandEdge = new LineLoop(
      this.own(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3))),
      this.own(new LineBasicMaterial({ color: officeColor(HIGHLIGHT_OK), depthWrite: false, depthTest: false })),
    );
    bandEdge.renderOrder = 7;
    this.band = new Group();
    this.band.add(over(bandFill), over(bandEdge)); this.band.visible = false;
    this.world.add(this.band);
    // 벽에 붙일 것이 놓일 자리·고른 벽붙이를 덮는 반투명한 상자.
    this.wallMarkMaterial = this.own(new MeshBasicMaterial({ color: officeColor(HIGHLIGHT_OK), transparent: true, opacity: 0.45, depthWrite: false, depthTest: false }));
    this.wallMark = new Mesh(this.own(new BoxGeometry(1, 1, 1)), this.wallMarkMaterial);
    this.wallMark.visible = false; this.wallMark.renderOrder = 6;
    this.world.add(over(this.wallMark));
  }

  /** 새로 만든 geometry·material·texture 를 맡긴다. dispose() 때 함께 치운다. */
  own<T extends OfficeDisposable>(thing: T): T {
    this.owned.add(thing);
    return thing;
  }

  /**
   * 보는 방향을 바꾼다. 방은 그 방향에서 본 틀로 짓는 것이라, 바꾼 뒤에는 방을 다시 지어야 한다(setRoom — 무대가 한다).
   * 달라졌으면 true.
   */
  setTurn(turn: OfficeTurn): boolean {
    if (turn === this.turn) return false;
    this.turn = turn;
    // 화면에서 본 틀에서 지은 것을 세계의 제자리로: y 축으로 90도의 배수. 딱 떨어지는 값(0 · ±1)만 적어 자리가 조금도 흐트러지지 않게 한다.
    const c = turn === 0 ? 1 : turn === 2 ? -1 : 0, s = turn === 1 ? 1 : turn === 3 ? -1 : 0;
    for (const group of [this.roomWorld, this.roomSharp]) {
      group.matrixAutoUpdate = false;
      group.matrix.set(c, 0, s, 0, 0, 1, 0, 0, 0 - s, 0, c, 0, 0, 0, 0, 1);
      group.matrixWorldNeedsUpdate = true;
    }
    this.layShadows(this.actors);
    this.layShadows(this.ghost);
    // 세운 그림의 옆면 · 뒷면(v1.164.0): 방향이 바뀔 때만 보일 면의 재질을 바꿔 끼운다(그린 면이 없는 그림은 그대로다).
    this.kit.setTurn(turn);
    this.kit.relayArt(this.propActors);
    this.kit.relayArt(this.ghost);
    for (const one of this.loose.values()) this.placeLoose(one, one.at);
    return true;
  }

  /**
   * 발밑 그림자(사람 · 화분 · 세워 둔 그림 · 그 미리 보기)는 화면에서 가로로 긴 타원이다. 바닥에 눕힌 것이라 옆에서 보는 방향(1 · 3)에서는
   * 그대로 두면 좁고 깊게 보인다 — 그때는 두 축을 바꿔 눕힌다. 방향 0 · 2 에서는 지은 값 그대로다(숫자 하나 달라지지 않는다).
   */
  private layShadow(blob: Object3D): void {
    const wide = Math.max(blob.scale.x, blob.scale.y), deep = Math.min(blob.scale.x, blob.scale.y);
    if (this.turn % 2 === 1) blob.scale.set(deep, wide, 1); else blob.scale.set(wide, deep, 1);
  }

  /** root 아래의 발밑 그림자를 모두 지금 방향에 맞게 눕힌다. 그림자는 모두 같은 원 하나(shadowGeometry)를 쓴다. */
  private layShadows(root: Object3D): void {
    root.traverse((child) => { if ((child as Mesh).geometry === this.shadowGeometry) this.layShadow(child); });
  }

  /**
   * 해 · 달이 사람에게 드리우는 그림자(테라스): dirX · dirZ 는 그림자가 뻗는 쪽(빛의 반대, 세계), length 는 키 1.5 인 사람의 그림자 길이,
   * strength 는 짙기(0~1), clip 은 그림자를 남길 바닥(x0 · z0 · 폭 · 깊이 — 난간 밖 허공에 눕지 않게). null 이면 모두 감춘다(실내 · 빛이 없을 때).
   */
  castLight(light: { dirX: number; dirZ: number; length: number; strength: number; clip: Vector4; map: Texture | null; matrix: Matrix4; shade: Vector4 } | null): void {
    this.casts.visible = !!light && light.strength > 0.01;
    if (!light) return;
    const u = this.castShared;
    u.castDir.value.set(light.dirX, light.dirZ);
    u.castLen.value = light.length;
    u.castStrength.value = light.strength;
    u.castClip.value.copy(light.clip);
    u.castMap.value = light.map;
    u.castMatrix.value.copy(light.matrix);
    u.castShade.value.copy(light.shade);
  }

  /** 지금 방을 지어 둔 방향. */
  viewTurn(): OfficeTurn {
    return this.turn;
  }

  /**
   * 방(바닥·벽·벽에 붙인 것)을 통째로 다시 짓는다. 앞서 지은 것은 치운다.
   * 받는 것은 세계의 칸 지도와 벽붙이 · 벽의 재질이다. 짓는 것은 보는 방향만큼 돌려 놓은 것(grid · layout — 화면 위가 -z)이고, 방향 0 이면 받은 그대로다.
   * ways 는 다른 공간으로 가는 문(테라스 문과 그 짝 — domain/officeSpaces.ts 의 officePortals)의 id 들: 카메라 쪽 낮은 턱에 붙은 것도
   * 문으로 보이게 허리 높이의 유리문을 세운다.
   */
  setRoom(world: OfficeGrid, placed: { wallItems: readonly OfficeWallItem[]; wallSkins?: OfficeLayout['wallSkins'] }, ways: ReadonlySet<string> = NO_WAYS): void {
    this.clearRoom();
    if (this.disposed) return;
    const turn = this.turn, seen = officeTurnedRoom(world, placed.wallItems, turn), grid = seen.grid;
    const layout = { wallItems: seen.wallItems, wallSkins: officeTurnWallSkins(turn, placed.wallSkins) };
    this.curbs = grid.walls.filter((run) => run.side === 'S' && run.other < 0).map((run) => ({ line: run.line, from: run.from, to: run.to }));
    /** 화면에서 본 틀의 꼭짓점이 세계에서는 어느 칸 자리인지: 바닥 무늬는 세계의 자리에 맞춰 깐다(돌려 봐도 널의 방향이 방을 따라 돈다). */
    const cell = (x: number, z: number): [number, number] => { const at = officeTurnPointBack(turn, x, z); return [at.x, at.z]; };
    const own = <T extends OfficeDisposable>(thing: T): T => { this.roomOwned.push(thing); return thing; };
    const flat = new Map<string, MeshBasicMaterial>();
    const paint = (hex: string) => {
      let material = flat.get(hex);
      if (!material) { material = own(new MeshBasicMaterial({ color: officeColor(hex) })); flat.set(hex, material); }
      return material;
    };
    const x1 = grid.x0 + grid.w, z1 = grid.z0 + grid.d;
    const gridPositions: number[] = [], gridUvs: number[] = [];
    // 공간(실내 · 테라스): 방의 순서는 돌려도 그대로라 방 번호 → 공간은 세계와 같다.
    const spaces = officeSpaces(grid), spaceMap = new Map<string, { spaces: readonly number[]; world: Group; sharp: Group }>();
    this.spaces = spaces; this.roomGrid = world; this.wayIds = ways;
    /** 이제부터 짓는 것을 이 방들이 속한 공간의 묶음에 담는다. 공간이 하나뿐이면 예전처럼 방 묶음에 바로 담는다. */
    const enter = (...rooms: number[]) => {
      if (spaces.count < 2) return;
      const list = [...new Set(rooms.filter((room) => room >= 0).map((room) => officeSpaceOfRoom(spaces, room)))].sort((a, b) => a - b);
      const key = list.join(',');
      let part = spaceMap.get(key);
      if (!part) {
        part = { spaces: list, world: new Group(), sharp: new Group() };
        spaceMap.set(key, part); this.spaceParts.push(part);
        this.roomWorld.add(part.world); this.roomSharp.add(part.sharp);
      }
      this.home = part.world; this.homeSharp = part.sharp;
    };
    const apart = (a: number, b: number) => a >= 0 && b >= 0 && officeSpaceOfRoom(spaces, a) !== officeSpaceOfRoom(spaces, b);

    grid.rooms.forEach((room, index) => {
      enter(index);
      // 바닥: 이 방의 칸을 줄마다 이어 붙인 네모들. 무늬는 사무실 전체 좌표에 맞춰 깔아서 네모가 나뉘어도 이어진다.
      const positions: number[] = [], cells: number[] = [], indices: number[] = [];
      const lines: number[] = [], lineUvs: number[] = [];
      for (let cz = grid.z0; cz < z1; cz++) {
        for (let cx = grid.x0; cx < x1; cx++) {
          if (officeRoomAt(grid, cx, cz) !== index) continue;
          let end = cx + 1;
          while (end < x1 && officeRoomAt(grid, end, cz) === index) end++;
          const base = positions.length / 3;
          positions.push(cx, 0, cz, end, 0, cz, cx, 0, cz + 1, end, 0, cz + 1);
          // 꼭짓점의 칸 자리(x, z). 무늬 그림이 몇 칸을 덮는지는 무늬마다 달라, 그림 좌표는 paintFloor 가 여기서 계산한다.
          cells.push(...cell(cx, cz), ...cell(end, cz), ...cell(cx, cz + 1), ...cell(end, cz + 1));
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          // 꾸미기 격자: 같은 네모를 바닥 바로 위에. 무늬 한 장이 한 칸이다.
          lines.push(cx, GRID_Y, cz, end, GRID_Y, cz, cx, GRID_Y, cz + 1, end, GRID_Y, cz + 1);
          lineUvs.push(cx, 1 - cz, end, 1 - cz, cx, -cz, end, -cz);
          cx = end - 1;
        }
      }
      if (positions.length) {
        const geometry = own(new BufferGeometry()), uv = new Float32BufferAttribute(new Float32Array(cells.length), 2);
        geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', uv);
        geometry.setIndex(indices);
        const material = own(new MeshBasicMaterial());
        const floor: RoomFloor = { index, cells, uv, material, texture: null, key: '', art: '', room };
        this.floors.push(floor);
        this.paintFloor(floor, room);
        const floorMesh = new Mesh(geometry, material);
        floorMesh.userData.terraceFloor = index;
        this.home.add(floorMesh);
        gridPositions.push(...lines); gridUvs.push(...lineUvs);
      }
    });
    if (gridPositions.length) {
      const geometry = own(new BufferGeometry()), indices: number[] = [];
      geometry.setAttribute('position', new Float32BufferAttribute(gridPositions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(gridUvs, 2));
      for (let base = 0; base < gridPositions.length / 3; base += 4) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      geometry.setIndex(indices);
      const material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeGridPixels(), true)), transparent: true, depthWrite: false }));
      this.gridMesh = new Mesh(geometry, material);
      this.gridMesh.visible = this.gridOn;
      this.roomWorld.add(this.gridMesh);
    }

    // 빈 땅의 격자: 사무실 둘레로 조금 더, 다만 넓힐 수 있는 한계(가로세로 64칸) 안에서만. 바닥보다 살짝 아래라 바닥이 덮는다.
    {
      const m = OFFICE_GROUND_MARGIN;
      const gx0 = Math.max(grid.x0 - m, x1 - OFFICE_MAX_EXTENT), gx1 = Math.min(x1 + m, grid.x0 + OFFICE_MAX_EXTENT);
      const gz0 = Math.max(grid.z0 - m, z1 - OFFICE_MAX_EXTENT), gz1 = Math.min(z1 + m, grid.z0 + OFFICE_MAX_EXTENT);
      const geometry = own(new BufferGeometry());
      geometry.setAttribute('position', new Float32BufferAttribute([gx0, -0.004, gz0, gx1, -0.004, gz0, gx0, -0.004, gz1, gx1, -0.004, gz1], 3));
      geometry.setAttribute('uv', new Float32BufferAttribute([gx0, 1 - gz0, gx1, 1 - gz0, gx0, 1 - gz1, gx1, 1 - gz1], 2));
      geometry.setIndex([0, 2, 1, 1, 2, 3]);
      const material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeGridPixels(), true)), transparent: true, opacity: 0.55, depthWrite: false }));
      this.groundMesh = new Mesh(geometry, material);
      this.groundMesh.visible = this.groundOn;
      this.roomWorld.add(this.groundMesh);
    }

    // ─── 벽 ─── 어디에 세우고, 만나는 자리에서 어디를 끊고 메울지, 문 자리가 어디인지는 평면도(domain/officeWalls.ts)가 정한다.
    const t = WALL_THICKNESS, H = OFFICE_WALL_HEIGHT, CURB = OFFICE_CURB_HEIGHT;
    const bare = (cx: number, cz: number) => officeRoomAt(grid, cx, cz) < 0;
    const plan = officeWallPlan(grid, layout.wallItems, layout.wallSkins);
    const RAIL = OFFICE_RAIL_HEIGHT;
    const wallFront = new Map<number, MeshBasicMaterial>();
    const frontOf = (room: number) => {
      let material = wallFront.get(room);
      if (!material) {
        material = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeWallPixels(grid.rooms[room].wall))) }));
        wallFront.set(room, material);
      }
      return material;
    };
    /** 뒤가 비치지 않는 벽 조각을 적어 둔다(화면에서 본 틀의 네모 → 세계의 칸). 내 캐릭터가 벽에 얼마나 가려졌는지 잴 때 쓴다. */
    const markSolid = (host: Object3D, sx0: number, sx1: number, sz0: number, sz1: number, y0: number, y1: number): OfficeWallBox => {
      const p = cell(sx0, sz0), q = cell(sx1, sz1);
      const box = { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0, y1, z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) };
      this.wallSolids.push({ host, box });
      return box;
    };
    /** 벽을 따라 a~b 를 덮는 상자. across 는 벽 선에 수직인 쪽의 가운데 자리. 그 상자의 자리(세계의 칸)를 돌려준다. */
    const wallBox = (parent: Object3D, alongX: boolean, a: number, b: number, across: number, thick: number, y0: number, h: number, faces: Material[]) => {
      const mesh = new Mesh(own(new BoxGeometry(alongX ? b - a : thick, h, alongX ? thick : b - a)), faces);
      mesh.position.set(alongX ? (a + b) / 2 : across, y0 + h / 2, alongX ? across : (a + b) / 2);
      mesh.renderOrder = WALL_ORDER;
      parent.add(mesh);
      return markSolid(parent, alongX ? a : across - thick / 2, alongX ? b : across + thick / 2, alongX ? across - thick / 2 : a, alongX ? across + thick / 2 : b, y0, y0 + h);
    };
    /** 문턱: 문 자리의 바닥에 까는 어두운 띠. 벽이 내려가도 문이 어디인지 보인다. */
    const sill = (alongX: boolean, from: number, to: number, across: number, hex: string) => {
      const length = to - from, mesh = new Mesh(own(new PlaneGeometry(alongX ? length : t, alongX ? t : length)), paint(hex));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(alongX ? (from + to) / 2 : across, 0.006, alongX ? across : (from + to) / 2);
      this.home.add(mesh);
    };
    const baseSide = paint('#1c1822'), baseFaces = [baseSide, baseSide, paint('#2a2430'), baseSide, paint('#221d28'), baseSide];
    const divider = paint(DIVIDER_MARK);

    // ─── 재질(유리 · 난간) ─── 상자의 자리와 두께는 보통 벽과 같다. 달라지는 것은 큰 면(벽면)의 그림뿐이다.
    /** 상자의 벽면 둘의 그림 좌표를 '벽을 따라 잰 자리'와 '바닥에서의 높이'로 바꾼다: 그림이 칸마다 이어지고 세로 틀이 칸 경계에 선다. */
    const tileFaces = (geometry: BoxGeometry, alongX: boolean, mid: number, y0: number, h: number, span: number) => {
      const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
      // 상자의 꼭짓점은 면마다 넷씩이다: +x, -x, +y, -y, +z, -z. 가로 벽의 벽면은 ±z, 세로 벽의 벽면은 ±x.
      const start = alongX ? 16 : 0;
      for (let i = start; i < start + 8; i++) uv.setXY(i, (alongX ? position.getX(i) : position.getZ(i)) + mid, (position.getY(i) + y0 + h / 2) / span);
      uv.needsUpdate = true;
    };
    const panes = new Map<string, MeshBasicMaterial>();
    /** 유리 면의 재질. 점마다 투명도가 다른 그림이라 섞어 그리고, 깊이는 적지 않는다(뒤의 것을 가리지 않는다). */
    const paneOf = (wallHex: string, look: OfficeWallLook) => {
      const key = `${wallHex}|${look.kind}|${look.dim}|${look.blind}`;
      let material = panes.get(key);
      if (!material) {
        const pixels = officeGlassPixels(wallHex, look.kind === 'frost' ? 'frost' : 'glass', look.dim, look.blind);
        material = own(new MeshBasicMaterial({ map: own(officePixelTexture(pixels, true)), transparent: true, depthWrite: false }));
        panes.set(key, material);
      }
      return material;
    };
    const shades = new Map<MeshBasicMaterial, MeshBasicMaterial>();
    /** 블라인드의 비치지 않는 점을 책상 소품에게만 알리는 재질: 색은 칠하지 않고, 소품을 그리는 화면에 깊이만 적는다. */
    const shadeOf = (pane: MeshBasicMaterial) => {
      let material = shades.get(pane);
      if (!material) { material = own(new MeshBasicMaterial({ map: pane.map, alphaTest: 0.99, colorWrite: false })); shades.set(pane, material); }
      return material;
    };
    /** 그리지 않는 면(유리 벽의 상자를 틀과 유리 면으로 나눠 걸 때, 제 몫이 아닌 면에 건다). */
    const unseen = own(new MeshBasicMaterial({ visible: false }));
    /**
     * 유리 벽 한 구간. 윗면과 끝은 틀의 색(그 방의 벽색에서 만든다).
     * 뒤가 그대로 보이는 유리(맑은 · 옅은 투명, 블라인드 걷음 — officeWallLookClear)는 상자 하나를 유리의 차례에 그린다.
     * 그 밖의 유리(젖빛 · 짙은 투명 · 블라인드)는 몸을 묻는다 — 가장 짙은 젖빛은 열에 하나만 비치고 내린 블라인드는 비치지 않는다.
     * 그런 유리는 몸을 가리는 벽으로 세고(stepSeeThrough), 같은 상자를 두 번 건다: 틀은 벽의 차례에(비친 몸이 그 위에 섞인다),
     * 유리 면은 유리의 차례에 그린다. 두 번 건 상자가 그리는 면은 서로 겹치지 않는다(그림은 한 점도 달라지지 않는다).
     */
    const glassBox = (parent: Object3D, alongX: boolean, a: number, b: number, across: number, thick: number, y0: number, h: number, wallHex: string, look: OfficeWallLook, between = false) => {
      const geometry = own(new BoxGeometry(alongX ? b - a : thick, h, alongX ? thick : b - a));
      tileFaces(geometry, alongX, (a + b) / 2, y0, h, H);
      const pane = paneOf(wallHex, look), frame = paint(officeShade(wallHex, -0.5)), cap = paint(officeShade(wallHex, -0.4));
      const hang = (faces: Material[], order: number) => {
        const mesh = new Mesh(geometry, faces);
        mesh.position.set(alongX ? (a + b) / 2 : across, y0 + h / 2, alongX ? across : (a + b) / 2);
        mesh.renderOrder = order;
        parent.add(order === GLASS_ORDER ? over(mesh) : mesh);
        return mesh;
      };
      if (officeWallLookClear(look)) { hang(alongX ? [frame, frame, cap, frame, pane, pane] : [pane, pane, cap, frame, frame, frame], GLASS_ORDER); return; }
      hang(alongX ? [frame, frame, cap, frame, unseen, unseen] : [unseen, unseen, cap, frame, frame, frame], WALL_ORDER);
      const glass = hang(alongX ? [unseen, unseen, unseen, unseen, pane, pane] : [pane, pane, unseen, unseen, unseen, unseen], GLASS_ORDER);
      if (this.daylight && between && look.kind === 'frost' && look.dim > 2) {
        this.windows.addFrost(glass, pane, paneOf(wallHex, { ...look, dim: 2 }));
      }
      // 블라인드 뒤의 소품: 그리고 나서 블라인드를 덮으면 살의 줄이 화면의 점으로 다시 놓여 소품의 모양이 비친다. 소품보다 먼저 깊이를 적어 아예 막는다.
      if (look.blind) { const shade = shadeOf(pane); hang(alongX ? [unseen, unseen, unseen, unseen, shade, shade] : [shade, shade, unseen, unseen, unseen, unseen], -1).layers.set(OFFICE_FINE_LAYER); }
      markSolid(parent, alongX ? a : across - thick / 2, alongX ? b : across + thick / 2, alongX ? across - thick / 2 : a, alongX ? across + thick / 2 : b, y0, y0 + h);
    };
    const rails = new Map<string, MeshBasicMaterial>();
    /** 난간 한 구간: 허리 높이의 낮은 벽. 살 사이로 뒤가 보인다(그림의 빈 점은 그리지 않는다). 늘 서 있다(내려가지 않는다). */
    const railBox = (alongX: boolean, a: number, b: number, across: number, thick: number, wallHex: string) => {
      if (b <= a + 1e-6) return;
      let bars = rails.get(wallHex);
      if (!bars) { bars = own(new MeshBasicMaterial({ map: own(officePixelTexture(officeRailPixels(wallHex), true)), alphaTest: 0.5 })); rails.set(wallHex, bars); }
      const geometry = own(new BoxGeometry(alongX ? b - a : thick, RAIL, alongX ? thick : b - a));
      tileFaces(geometry, alongX, (a + b) / 2, 0, RAIL, RAIL);
      const frame = paint(officeShade(wallHex, -0.5)), cap = paint(officeShade(wallHex, -0.42));
      const mesh = new Mesh(geometry, alongX ? [frame, frame, cap, frame, bars, bars] : [bars, bars, cap, frame, frame, frame]);
      mesh.userData.terraceRail = true;
      mesh.position.set(alongX ? (a + b) / 2 : across, RAIL / 2, alongX ? across : (a + b) / 2);
      this.home.add(mesh);
    };
    const strips = new Map<string, MeshBasicMaterial>();
    /** 남쪽 낮은 턱 위의 유리 난간(안이 가려지지 않게 허리 높이까지만). */
    const glassStrip = (a: number, b: number, across: number, wallHex: string, look: OfficeWallLook) => {
      const kind = look.kind === 'frost' ? 'frost' : 'glass', key = `${kind}|${look.dim}`;
      let pane = strips.get(key);
      if (!pane) {
        pane = own(new MeshBasicMaterial({ color: officeColor(OFFICE_GLASS_TINT[kind]), transparent: true, opacity: Math.min(1, officeGlassAlpha(kind, look.dim) / 255 + 0.12), depthWrite: false }));
        strips.set(key, pane);
      }
      const frame = paint(officeShade(wallHex, -0.5));
      const mesh = new Mesh(own(new BoxGeometry(b - a, RAIL - CURB, 0.1)), [frame, frame, frame, frame, pane, pane]);
      mesh.position.set((a + b) / 2, (RAIL + CURB) / 2, across);
      mesh.renderOrder = GLASS_ORDER;
      this.home.add(over(mesh));
    };
    /** from~to 를 재질이 바뀌는 자리에서 자른다(재질이 없는 구간은 look 이 null). */
    const parts = (skins: readonly OfficeWallSkinSpan[], from: number, to: number) => {
      const out: Array<{ from: number; to: number; look: OfficeWallSkinSpan | null }> = [];
      let at = from;
      for (const skin of skins) {
        const s = Math.max(skin.from, from), e = Math.min(skin.to, to);
        if (e <= s + 1e-6) continue;
        if (s > at + 1e-6) out.push({ from: at, to: s, look: null });
        out.push({ from: s, to: e, look: skin });
        at = e;
      }
      if (to > at + 1e-6) out.push({ from: at, to, look: null });
      return out;
    };
    const lookAt = (skins: readonly OfficeWallSkinSpan[], along: number) => skins.find((skin) => along > skin.from && along < skin.to) ?? null;
    /** 나란히 붙은 문들이 이루는 넓은 문 하나의 자리. 문짝은 이 자리 앞에 사람이 오면 같이 열린다. */
    const doorway = (doors: ReadonlyArray<{ from: number; to: number }>, index: number) => {
      let a = index, b = index;
      while (a > 0 && doors[a - 1].to >= doors[a].from - 1e-6) a--;
      while (b < doors.length - 1 && doors[b + 1].from <= doors[b].to + 1e-6) b++;
      return { from: doors[a].from, to: doors[b].to };
    };
    const leafArt = new Map<string, { face: MeshBasicMaterial; edge: MeshBasicMaterial }>();
    /**
     * 문짝 한 장을 문틀 사이(from~to)에 세운다. 상자지만 바닥에서 띄워 둔 그림이다(걷기는 문 자리가 정한다).
     * 접히는 곳은 그 문이 든 넓은 문(door — 나란히 붙은 문들)의 **가까운 바깥 문틀**이다(inset 은 문틀 기둥의 폭). 문이 셋 이상
     * 나란하면 가운데 문짝도 제 자리의 끝이 아니라 바깥 문틀로 가서 옆 문짝 곁에 겹쳐 선다 — 제 끝으로 접으면 열린 문짝이
     * 지나다니는 길 한가운데에 서고 사람이 그것을 뚫고 지나간다. 문이 하나 · 둘이면 예전과 같은 자리다.
     */
    const leaf = (parent: Object3D, alongX: boolean, from: number, to: number, across: number, top: number, kind: 'wood' | 'glass' | 'frost', wallHex: string, door: { from: number; to: number }, inset: number, line: number, drops = false) => {
      const length = to - from, h = top - LEAF_LIFT;
      if (length <= 0.05 || h <= 0.1) return;
      const hingeAtFrom = (from + to) / 2 <= (door.from + door.to) / 2 + 1e-6;
      const key = `${wallHex}|${kind}|${length.toFixed(3)}|${h.toFixed(3)}`;
      let art = leafArt.get(key);
      if (!art) {
        const map = own(officePixelTexture(officeDoorLeafPixels(wallHex, kind, length, h)));
        const face = own(kind === 'wood' ? new MeshBasicMaterial({ map }) : new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
        art = { face, edge: paint(kind === 'wood' ? '#74502f' : officeShade(wallHex, -0.5)) };
        leafArt.set(key, art);
      }
      const { face, edge } = art;
      const geometry = own(new BoxGeometry(alongX ? length : LEAF_THICK, h, alongX ? LEAF_THICK : length));
      // 손잡이는 늘 경첩 반대쪽에 온다: 그림의 가로를 '경첩에서 벽을 따라 잰 자리'로 놓는다(앞에서 봐도 뒤에서 봐도, 나란한 문의 오른쪽 짝도).
      const spot = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), first = alongX ? 16 : 0;
      for (let i = first; i < first + 8; i++) {
        const along = ((alongX ? spot.getX(i) : spot.getZ(i)) + length / 2) / length;
        uv.setX(i, hingeAtFrom ? along : 1 - along);
      }
      uv.needsUpdate = true;
      const mesh = new Mesh(geometry, alongX ? [edge, edge, edge, edge, face, face] : [face, face, edge, edge, edge, edge]);
      // 경첩은 넓은 문의 바깥 문틀이고, 문짝은 거기서 제 자리만큼 떨어져 있다: 묶음을 벽을 따라 줄이면 문틀 쪽으로 차례로 겹친다.
      const hinge = hingeAtFrom ? door.from + inset : door.to - inset, off = (from + to) / 2 - hinge;
      mesh.position.set(alongX ? off : 0, LEAF_LIFT + h / 2, alongX ? 0 : off);
      if (kind !== 'wood') over(mesh).renderOrder = GLASS_ORDER;
      const pivot = new Group();
      pivot.position.set(alongX ? hinge : across, 0, alongX ? across : hinge);
      pivot.add(mesh);
      parent.add(pivot);
      this.doorLeaves.push({ pivot, alongX, mid: (door.from + door.to) / 2, half: (door.to - door.from) / 2, line, solid: alongX && kind !== 'glass', top, drops, t: 0 });
    };

    const veilPaint = this.daylight ? own(new MeshBasicMaterial({color:officeColor('#15121a')})) : paint('#15121a');
    this.daylight?.layout(world,placed,veilPaint);
    /**
     * 두 공간 사이의 문 자리 · 유리 벽을 가리는 어두운 판(y0~top): 그 너머(그리지 않는 공간)가 하늘이나 빈 바탕으로 비쳐 보이지 않게.
     * 꾸미는 동안에는 두 공간을 다 그리므로 감춘다(applySpace).
     */
    const veil = (parent: Object3D, alongX: boolean, from: number, to: number, across: number, top: number, y0 = 0, frost = false) => {
      if (to - from <= 0.02 || top - y0 <= 0.02) return;
      const mesh = new Mesh(own(new BoxGeometry(alongX ? to - from : 0.02, top - y0, alongX ? 0.02 : to - from)), veilPaint);
      mesh.position.set(alongX ? (from + to) / 2 : across, (y0 + top) / 2, alongX ? across : (from + to) / 2);
      mesh.visible = this.viewSpace !== null;
      parent.add(mesh); this.veils.push(mesh);
      if (frost) this.windows.addPane(mesh, turn, alongX, from, to, across);
    };

    for (const piece of plan.pieces) {
      const run = piece.run, outer = piece.outer, across = piece.across, thick = piece.thick;
      enter(run.room, run.other);
      const between = apart(run.room, run.other);
      const wallHex = grid.rooms[run.room].wall, tones = officeWallTones(wallHex);
      const top = paint(tones.top), side = paint(tones.side), inner = paint(tones.inner), plain = paint(wallHex), frame = paint(officeShade(wallHex, -0.5));
      const sillHex = officeShade(wallHex, -0.42);
      if (run.side === 'N') {
        // 내려갈 수 있는 가로 벽: 다 올라온 모습(up)과 낮은 턱(low)을 같은 자리에 둘 다 지어 두고 바꿔 보여 준다.
        const up = new Group(), low = new Group(), caps: Mesh[] = [], frames: OfficeWallBox[] = [];
        low.visible = false;
        const full = [side, side, top, side, frontOf(run.room), side], curb = [side, side, top, side, plain, side];
        // 뒤가 그대로 보이지 않는 구간이 하나라도 있으면 이 벽은 나를 가릴 때 내려간다.
        let opaque = false;
        const solid = (start: number, end: number) => {
          for (const { from, to, look } of parts(piece.skins, start, end)) {
            // 난간은 늘 서 있다(뒤를 가리지 않는다): 올라온 모습 · 낮은 턱 · 띠 어느 것도 따로 두지 않는다.
            if (look?.kind === 'rail') { railBox(true, from, to, across, thick, wallHex); continue; }
            if (look) glassBox(up, true, from, to, across, thick, 0, H, wallHex, look, between);
            else wallBox(up, true, from, to, across, thick, 0, H, full);
            if (!officeWallLookClear(look)) opaque = true;
            // 두 공간 사이의 유리는 건너편을 그리지 않으니 비치지 않는다: 어두운 판을 대고, 보통 벽처럼 나를 가리면 내려간다.
            if (between && look) { veil(up, true, from, to, across, H, 0, look.kind === 'frost'); opaque = true; }
            wallBox(low, true, from, to, across, thick, 0, CURB, curb);
            if (outer) continue;
            // 꾸미는 동안 내려 둔 방 사이 벽의 윗면에 얹는 띠: 낮아져도 '여기는 벽'이 한눈에 보인다.
            const cap = new Mesh(own(new PlaneGeometry(to - from, thick)), divider);
            cap.rotation.x = -Math.PI / 2;
            cap.position.set((from + to) / 2, CURB + 0.006, across);
            cap.visible = this.wallsAllDown;
            low.add(cap); caps.push(cap);
          }
        };
        let at = piece.a;
        for (const [index, door] of piece.doors.entries()) {
          solid(at, door.from);
          const look = lookAt(piece.skins, (door.from + door.to) / 2), railed = look?.kind === 'rail';
          // 난간에 난 문은 난간 높이의 문설주만 세운다(문 위의 벽이 없다).
          // **문(문틀과 문짝)은 벽이 내려가도 서 있다**: 올라온 벽의 묶음(up)이 아니라 늘 보이는 묶음(host)에 세운다. 벽과 함께
          // 내려가는 것은 문 위의 벽과, 문 자리를 가리는 어두운 판뿐이다 — 내려간 벽 너머에 선 나는 열린 문 · 유리 문짝 사이로 보인다
          // (뒤가 비치지 않는 문짝은 나를 가리는 동안 열어 둔다 — stepDoors).
          const y1 = railed ? RAIL : door.item.y1, posts = [frame, frame, frame, frame, frame, frame], host = this.home;
          // 문 위의 벽과 문틀(양옆 기둥, 윗막이). 문틀은 벽보다 조금 도드라진다.
          if (look && !railed) glassBox(up, true, door.from, door.to, across, thick, y1, H - y1, wallHex, look);
          else if (!railed) wallBox(up, true, door.from, door.to, across, thick, y1, H - y1, [side, side, top, frame, plain, side]);
          if (!railed && !officeWallLookClear(look)) opaque = true;
          if (between && look && !railed) { veil(up, true, door.from, door.to, across, H, y1); opaque = true; }
          // 문 둘을 나란히 붙여 달았으면 사이의 기둥은 세우지 않는다: 넓은 문 하나가 되고, 걸어 지나가는 길 한가운데에 기둥이 서지 않는다.
          const before = piece.doors[index - 1], after = piece.doors[index + 1];
          const joinedBefore = !!before && before.to >= door.from - 1e-6, joinedAfter = !!after && after.from <= door.to + 1e-6;
          if (!joinedBefore) frames.push(wallBox(host, true, door.from, door.from + DOOR_FRAME, across, thick + 0.06, 0, y1, posts));
          if (!joinedAfter) frames.push(wallBox(host, true, door.to - DOOR_FRAME, door.to, across, thick + 0.06, 0, y1, posts));
          if (!railed) {
            frames.push(wallBox(host, true, door.from, door.to, across, thick + 0.06, y1 - DOOR_FRAME, DOOR_FRAME, posts));
            // 벽이 내려가면 윗막이의 윗면이 드러난다(서 있을 때는 문 위의 벽이 덮는다): 앞면보다 밝게 칠해 서 있는 문틀로 읽히게 한다.
            const lid = new Mesh(own(new PlaneGeometry(door.to - door.from, thick + 0.06)), paint(officeShade(wallHex, -0.36)));
            lid.rotation.x = -Math.PI / 2;
            lid.position.set((door.from + door.to) / 2, y1 + 0.004, across);
            lid.renderOrder = WALL_ORDER;
            low.add(lid);
          }
          if (between && !railed) veil(up, true, door.from + DOOR_FRAME, door.to - DOOR_FRAME, across, y1 - DOOR_FRAME);
          sill(true, door.from, door.to, across, sillHex);
          // 문짝: 나란히 붙은 문은 바깥쪽 문틀로 접힌다(가운데에서 갈라져 열리는 넓은 문 — 셋 이상이면 가운데 문짝도 바깥 문틀로).
          if (door.item.leaf) {
            leaf(host, true, door.from + (joinedBefore ? 0 : DOOR_FRAME), door.to - (joinedAfter ? 0 : DOOR_FRAME), across, railed ? RAIL : y1 - DOOR_FRAME,
              door.item.leaf, wallHex, doorway(piece.doors, index), DOOR_FRAME, run.line, !outer);
          }
          at = door.to;
        }
        solid(at, piece.b);
        this.home.add(up, low);
        this.dropWalls.push({ line: run.line, from: run.from, to: run.to, interior: !outer, up, low, frames, hung: [], doors: [], caps, clear: !opaque, t: 0 });
      } else if (run.side === 'S') {
        // 카메라 쪽 바깥벽: 안이 가려지지 않게 낮은 턱으로만. 그 아래로 바닥 받침의 앞면이 보인다(받침은 바깥 모서리까지 감싼다).
        // 난간이면 난간 높이로, 유리면 턱 위에 허리 높이의 유리를 얹는다.
        for (const { from, to, look } of parts(piece.skins, piece.a, piece.b)) {
          if (look?.kind === 'rail') { railBox(true, from, to, across, thick, wallHex); continue; }
          wallBox(this.home, true, from, to, across, thick, 0, CURB, [side, side, top, side, plain, side]);
          if (look) glassStrip(from, to, across, wallHex, look);
        }
        const a = run.from - (bare(run.from - 1, run.line - 1) && bare(run.from - 1, run.line) ? t : 0);
        const b = run.to + (bare(run.to, run.line - 1) && bare(run.to, run.line) ? t : 0);
        wallBox(this.home, true, a, b, across, t, -0.52, 0.5, baseFaces);
      } else {
        const west = run.side === 'W';
        // 방 사이의 세로 벽은 아주 조금 낮게 둔다(가로 벽과 맞닿는 자리에서 윗면의 높이가 같아 깜빡이는 일이 없게).
        const h = outer ? H : H - 0.004;
        const far = outer ? side : paint(officeWallTones(grid.rooms[run.other].wall).inner);
        const faces = west ? [inner, far, top, side, side, side] : [side, inner, top, side, side, side];
        const solid = (start: number, end: number) => {
          for (const { from, to, look } of parts(piece.skins, start, end)) {
            if (look?.kind === 'rail') railBox(false, from, to, across, thick, wallHex);
            else if (look) { glassBox(this.home, false, from, to, across, thick, 0, h, wallHex, look, between); if (between) veil(this.home, false, from, to, across, h, 0, look.kind === 'frost'); }
            else wallBox(this.home, false, from, to, across, thick, 0, h, faces);
          }
        };
        let at = piece.a;
        for (const [index, door] of piece.doors.entries()) {
          solid(at, door.from);
          const look = lookAt(piece.skins, (door.from + door.to) / 2), railed = look?.kind === 'rail', y1 = door.item.y1;
          if (look && !railed) glassBox(this.home, false, door.from, door.to, across, thick, y1, h - y1, wallHex, look);
          else if (!railed) wallBox(this.home, false, door.from, door.to, across, thick, y1, h - y1, [inner, far, top, frame, side, side]);
          if (between && !railed) veil(this.home, false, door.from, door.to, across, look ? h : y1);
          sill(false, door.from, door.to, across, sillHex);
          // (세로 벽의 문에는 문틀 기둥이 없다: 문짝은 문 자리의 끝에서 끝까지, 접히는 곳은 넓은 문의 바깥 끝이다.)
          if (door.item.leaf) leaf(this.home, false, door.from, door.to, across, railed ? RAIL : y1, door.item.leaf, wallHex, doorway(piece.doors, index), 0, run.line);
          at = door.to;
        }
        solid(at, piece.b);
      }
    }
    // 어느 조각도 채우지 못한 만나는 자리(띠가 서로 다른 벽 셋·넷이 만난 꼭짓점)에는 기둥을 세운다.
    for (const post of plan.posts) {
      // 기둥은 그 꼭짓점에 닿은 방들의 공간 모두에 속한다.
      const vx = Math.round((post.x0 + post.x1) / 2), vz = Math.round((post.z0 + post.z1) / 2);
      enter(post.room, officeRoomAt(grid, vx - 1, vz - 1), officeRoomAt(grid, vx, vz - 1), officeRoomAt(grid, vx - 1, vz), officeRoomAt(grid, vx, vz));
      const wallHex = grid.rooms[post.room].wall, tones = officeWallTones(wallHex);
      // 난간끼리(또는 난간과 낮은 턱이) 만난 자리의 기둥은 난간 높이로, 난간의 틀 색으로 세운다 — 벽 높이의 기둥이 혼자 솟지 않게.
      const side = paint(post.rail ? officeShade(wallHex, -0.5) : tones.side), cap = paint(post.rail ? officeShade(wallHex, -0.42) : tones.top), h = post.rail ? RAIL : H;
      const mesh = new Mesh(own(new BoxGeometry(post.x1 - post.x0, h, post.z1 - post.z0)), [side, side, cap, side, side, side]);
      mesh.position.set((post.x0 + post.x1) / 2, h / 2, (post.z0 + post.z1) / 2);
      // 벽 높이의 기둥은 벽과 같은 차례로 그리고, 가리는 것으로 센다. 난간 높이의 기둥은 난간처럼 둔다.
      if (!post.rail) { mesh.renderOrder = WALL_ORDER; markSolid(this.home, post.x0, post.x1, post.z0, post.z1, 0, h); }
      this.home.add(mesh);
    }
    this.wallsFresh = true;
    this.doorsFresh = true;

    // 벽에 붙인 것(문은 위에서 벽과 함께 지었다). 붙을 수 없는 자리에 적힌 것은 그리지 않는다.
    const sun = own(new MeshBasicMaterial({ color: officeColor(0xfff1c4), transparent: true, opacity: 0.1, depthWrite: false }));
    for (const item of layout.wallItems) {
      if (item.kind === 'door') continue;
      const run = officeWallItemRun(grid, item);
      if (!run) continue;
      // 벽에 붙인 것은 그것이 걸린 방의 공간에 속한다(벽 건너편 공간에서는 보이지 않는다).
      enter(run.room);
      // 방 사이 벽은 경계선 위에 서 있어 앞면이 벽 두께의 절반만큼 방 안쪽이다.
      const front = run.other < 0 ? 0 : t / 2;
      const made = item.kind === 'window' || item.kind === 'terrace'
        ? this.addVent(item, grid, run, front, sun, paint, own)
        : this.addBoard(item, item.kind, front, paint, own);
      if (item.side !== 'N' || !made.length) continue;
      const wall = this.dropWalls.find((candidate) => candidate.line === run.line && candidate.from === run.from && candidate.to === run.to);
      if (!wall) continue;
      // 테라스 문은 문이다: 벽이 내려가도 서 있다(그 문이 나를 가릴 때만 함께 숨는다 — stepWalls). 보드와 창은 벽과 함께 숨는다.
      if (item.kind === 'terrace') wall.doors.push({ item, things: made, on: true });
      else wall.hung.push(...made);
      // 맑은 유리 벽이라도 보드나 창이 붙어 있으면 그것이 뒤를 가린다: 나를 가릴 때 보통 벽처럼 내려가고, 붙은 것도 같이 숨는다.
      wall.clear = false;
    }
    this.home = this.roomWorld; this.homeSharp = this.roomSharp;
    this.roomWorld.traverse(o => { if (o instanceof Mesh) this.roomFaces.add(o); });
    this.applySpace();
  }

  /**
   * 보는 공간을 바꾼다(실내 ↔ 테라스, 꾸미는 중이면 null = 모두). 방을 다시 짓지 않는다 — 공간마다의 묶음과 가구를 켜고 끌 뿐이다.
   * 보이는 것이 달라졌으면 true(다시 그려야 한다).
   */
  setSpace(view: number | null): boolean {
    if (view === this.viewSpace) return false;
    this.viewSpace = view;
    this.applySpace();
    return true;
  }

  /** 지금 보는 공간(null 이면 모두 보인다). */
  shownSpace(): number | null {
    return this.viewSpace;
  }

  /** 테라스의 유리 뒤에만 실루엣을 표시한다. 실내 사람·이름표·그림자의 표시 규칙은 그대로 둔다. 다시 칠하기를 간격 때문에 미뤘으면 true. */
  previewWindows(enabled: boolean, night: number, twilight: number, elapsedSeconds: number): boolean {
    const grid = this.roomGrid;
    return this.windows.draw(enabled && !!grid && this.viewSpace !== null && this.viewSpace > 0, night, twilight, elapsedSeconds,
      (x, z) => !!grid && officeSpaceAt(grid, this.spaces, x, z) === 0);
  }

  /** 공간마다의 묶음의 수와, 지금 켜져 있는 수(점검용). */
  spaceCounts(): { parts: number; shown: number; props: number; propsShown: number } {
    let propsShown = 0;
    for (const group of this.propGroups.values()) if (group.visible) propsShown += 1;
    return { parts: this.spaceParts.length, shown: this.spaceParts.filter((part) => part.world.visible).length, props: this.propGroups.size, propsShown };
  }

  /** 그 자리(세계의 칸, 소수)에 있는 것이 지금 보이는 공간의 것인지. 사람 · 가구 · 이름표가 모두 이 함수로 정한다. */
  spaceShows(x: number, z: number): boolean {
    return !this.roomGrid || officeSpaceShown(this.viewSpace, officeSpaceAt(this.roomGrid, this.spaces, x, z));
  }

  private applySpace(): void {
    const view = this.viewSpace;
    for (const part of this.spaceParts) {
      const on = part.spaces.some((space) => officeSpaceShown(view, space));
      part.world.visible = on; part.sharp.visible = on;
    }
    for (const mesh of this.veils) mesh.visible = view !== null;
    for (const [id, group] of this.propGroups) {
      const spot = this.rolling.has(id) ? group.position : this.propSpots.get(id);
      group.visible = !spot || this.spaceShows(spot.x, spot.z);
    }
    for (const one of this.loose.values()) one.group.visible = this.spaceShows(one.at.x, one.at.z);
    // 가스는 보는 공간의 방 안의 것만 그린다 — 빈 땅의 칸도 가린다(가려진 방의 구름이 가장자리 너머로 번져 비치지 않게).
    const grid = this.roomGrid, spaces = this.spaces;
    this.gasLayer?.setMask(view === null || !grid ? null : (cx, cz) => officeGasCellShown(grid, spaces, view, cx, cz));
  }

  /**
   * 방 하나의 바닥 그림을 그 방의 바탕색 · 무늬로 맞춘다. 같은 그림이면 아무 일도 없다(force 면 다시 그린다 — 직접 그린 그림이 바뀌었을 때).
   * 방마다 그림은 한 장뿐이다: 크기가 같으면 같은 텍스처에 다시 담고, 다르면 옛 것을 치우고 새로 만든다.
   * 무늬 그림이 덮는 칸 수가 달라지면 꼭짓점의 그림 좌표도 다시 적는다(나무 널은 예전과 같은 값이다).
   */
  private paintFloor(floor: RoomFloor, room: Pick<OfficeRoom, 'floor' | 'pattern'>, force = false): boolean {
    const key = officeFloorLookKey(room);
    if (!force && floor.texture && floor.key === key) return false;
    const look = officeFloorLook(room, (id) => this.floorArts.get(id));
    if (!floor.texture || !writeOfficePixelTexture(floor.texture, look.pixels)) {
      if (floor.texture) { const at = this.roomOwned.indexOf(floor.texture); if (at >= 0) this.roomOwned.splice(at, 1); floor.texture.dispose(); }
      floor.texture = officePixelTexture(look.pixels, true);
      this.roomOwned.push(floor.texture);
      floor.material.map = floor.texture;
      floor.material.needsUpdate = true;
    }
    const { cells, uv } = floor, array = uv.array as Float32Array;
    for (let i = 0; i < cells.length; i += 2) {
      array[i] = cells[i] / look.cellsX;
      array[i + 1] = (look.anchorZ - cells[i + 1]) / look.cellsZ;
    }
    uv.needsUpdate = true;
    floor.key = key;
    floor.art = room.pattern?.kind === 'art' ? room.pattern.art ?? '' : '';
    floor.room = room;
    return true;
  }

  /**
   * 방의 모양은 그대로이고 바닥의 색 · 무늬만 바뀌었을 때: 달라진 방의 바닥 그림만 바꾼다(벽 · 보드 · 가스는 건드리지 않는다).
   * rooms 는 setRoom 에 넘긴 칸 지도의 방들과 같은 순서 · 같은 수여야 한다. 바꾼 방의 수를 돌려준다.
   */
  setFloorLooks(rooms: ReadonlyArray<Pick<OfficeRoom, 'floor' | 'pattern'>>): number {
    if (this.disposed) return 0;
    let changed = 0;
    for (const floor of this.floors) {
      const room = rooms[floor.index];
      if (room && this.paintFloor(floor, room)) changed++;
    }
    return changed;
  }

  /** 방마다 지금 깔려 있는 바닥 그림의 이름표(점검용 — officeFloorLookKey). */
  floorLooks(): string[] {
    return this.floors.map((floor) => floor.key);
  }

  /** 창문·테라스 문. 북쪽 벽에서는 벽면의 그림, 옆벽에서는 방 안쪽을 보는 그림, 남쪽 턱에서는 턱 위의 유리 띠다. 벽에 건 것을 돌려준다. */
  private addVent(item: OfficeWallItem, grid: OfficeGrid, run: OfficeWallRun, front: number, sun: MeshBasicMaterial, paint: (hex: string) => MeshBasicMaterial, own: <T extends OfficeDisposable>(thing: T) => T): Object3D[] {
    const wall = grid.rooms[run.room].wall;
    const w = item.to - item.from, h = item.y1 - item.y0, mid = (item.from + item.to) / 2, cy = (item.y0 + item.y1) / 2, kind = item.kind === 'window' ? 'window' : 'terrace';
    if (item.side === 'S') {
      const end = paint(officeShade(wall, -0.5)), glass = paint(GLASS), sky = paint(OPEN_SKY);
      const shut = [end, end, glass, glass, glass, glass], wide = [end, end, sky, sky, sky, sky];
      const strip = new Mesh(own(new BoxGeometry(w, 0.1, WALL_THICKNESS * 0.6)), shut);
      strip.position.set(mid, OFFICE_CURB_HEIGHT + 0.05, item.line + WALL_THICKNESS / 2);
      this.home.add(strip);
      this.vents.set(item.id, (open) => { strip.material = open ? wide : shut; });
      if (this.wayIds.has(item.id)) {
        // 다른 공간으로 가는 문: 낮은 턱 위에 허리 높이의 유리문(문설주 둘 · 윗막이 · 유리)과, 문 앞 바닥의 발판. 안을 가리지 않게 낮고 비친다.
        const z = item.line + WALL_THICKNESS / 2, top = OFFICE_RAIL_HEIGHT + 0.25, post = 0.1;
        const frame = [end, end, end, end, end, end];
        for (const x of [item.from + post / 2, item.to - post / 2]) {
          const mesh = new Mesh(own(new BoxGeometry(post, top, WALL_THICKNESS * 0.8)), frame);
          mesh.position.set(x, top / 2, z);
          this.home.add(mesh);
        }
        const bar = new Mesh(own(new BoxGeometry(w, 0.08, WALL_THICKNESS * 0.8)), frame);
        bar.position.set(mid, top - 0.04, z);
        const pane = new Mesh(own(new BoxGeometry(w - post * 2, top - OFFICE_CURB_HEIGHT - 0.18, 0.04)), own(new MeshBasicMaterial({ color: officeColor(GLASS), transparent: true, opacity: 0.4, depthWrite: false })));
        pane.position.set(mid, (top - 0.08 + OFFICE_CURB_HEIGHT + 0.1) / 2, z);
        over(pane).renderOrder = GLASS_ORDER;
        const mat = new Mesh(own(new PlaneGeometry(w - 0.2, 0.7)), paint(officeShade(wall, -0.55)));
        mat.rotation.x = -Math.PI / 2;
        mat.position.set(mid, 0.007, item.line - 0.45);
        this.home.add(bar, pane, mat);
      }
      return [];
    }
    // 고르는 모습(창의 모양 · 블라인드, 테라스 문의 문짝). 없으면 예전 그림 그대로다.
    const look = kind === 'window' ? { form: item.form, blind: item.blind } : { leaf: item.leaf };
    const shut = own(officePixelTexture(officeVentPixels(kind, wall, w, h, false, look))), wide = own(officePixelTexture(officeVentPixels(kind, wall, w, h, true, look)));
    const material = own(new MeshBasicMaterial({ map: shut }));
    this.daylight?.pane(item,wall,shut,wide);
    this.vents.set(item.id, (open) => { material.map = open ? wide : shut; });
    const mesh = new Mesh(own(new PlaneGeometry(w, h)), material);
    const north = item.side === 'N', sign = item.side === 'W' ? 1 : -1;
    if (north) mesh.position.set(mid, cy, item.line + front + 0.02);
    else { mesh.rotation.y = sign * Math.PI / 2; mesh.position.set(item.line + sign * 0.02, cy, mid); }
    this.home.add(mesh);
    if (!north) {
      // 옆벽의 창은 벽의 안쪽 면에 그린다. 원근 없이 보면 그 면이 화면에 서지 않아(1~2점) 창이 사라진다 — 그런 시점에서만 벽 윗면에
      // 유리 띠를 얹어 창이 난 자리를 알린다(setFlatView. 남쪽 턱 위의 유리 띠와 같은 말이다). 다른 시점에서는 그리지 않는다.
      const glass = paint(GLASS), sky = paint(OPEN_SKY);
      const lid = new Mesh(own(new BoxGeometry(WALL_THICKNESS * 0.6, 0.04, w)), glass);
      lid.position.set(item.line - sign * WALL_THICKNESS / 2, OFFICE_WALL_HEIGHT + 0.02, mid);
      lid.visible = this.flatView;
      this.flatOnly.push(lid);
      this.home.add(lid);
      this.vents.set(item.id, (open) => { material.map = open ? wide : shut; lid.material = open ? sky : glass; });
    }
    // 창과 문 앞 바닥에 드는 옅은 햇빛. 벽에서 조금 떨어져 시작해 이 방의 바닥이 이어지는 데까지만 든다(빈 땅이나 옆방으로 넘치지 않게).
    const near = north && kind === 'window' ? 1.1 : 0.3;
    const a = north && kind === 'terrace' ? Math.max(run.from, mid - 0.7) : item.from, b = north && kind === 'terrace' ? Math.min(run.to, mid + 1.3) : item.to;
    let depth = near + SUN_LENGTH;
    for (let cell = Math.floor(item.from + 1e-6); cell < Math.ceil(item.to - 1e-6); cell++) {
      let d = 0;
      while (d < depth && officeRoomAt(grid, north ? cell : item.side === 'W' ? item.line + d : item.line - 1 - d, north ? item.line + d : cell) === run.room) d++;
      depth = Math.min(depth, d);
    }
    // 블라인드를 다 내린 창으로는 햇빛이 들지 않는다.
    if (depth - near >= 0.5 && item.blind !== 2) {
      const patch = new Mesh(own(new PlaneGeometry(north ? b - a : depth - near, north ? depth - near : b - a)), sun);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(north ? (a + b) / 2 : item.line + sign * (near + depth) / 2, 0.008, north ? item.line + (near + depth) / 2 : (a + b) / 2);
      this.home.add(patch);
      this.daylight?.originalPatch(patch);
    }
    return [mesh];
  }

  private addBoard(item: OfficeWallItem, kind: OfficeBoardKind, front: number, paint: (hex: string) => MeshBasicMaterial, own: <T extends OfficeDisposable>(thing: T) => T): Object3D[] {
    const w = item.to - item.from, h = item.y1 - item.y0, cx = (item.from + item.to) / 2, cy = (item.y0 + item.y1) / 2, z = item.line + front;
    // 도트 세계: 테두리 상자와, 그림 자리의 구멍.
    const frameSide = paint('#6f7180'), frameFront = paint(BOARD_FRAME);
    const frame = new Mesh(own(new BoxGeometry(w + 0.2, h + 0.2, 0.05)), [frameSide, frameSide, paint('#9a9cab'), frameSide, frameFront, frameSide]);
    frame.position.set(cx, cy, z + 0.025);
    const inner = own(new PlaneGeometry(w, h));
    const hole = new Mesh(inner, this.punchMaterial);
    hole.position.set(cx, cy, z + 0.06);
    this.home.add(frame, hole);
    // 선명한 층: 구멍 가장자리의 어긋남을 가리는 한 가지 색의 두꺼운 테두리와, 그 위의 그림.
    const rim = new Mesh(own(new PlaneGeometry(w + 0.2, h + 0.2)), own(new MeshBasicMaterial({ color: officeColor(BOARD_FRAME), depthTest: false })));
    rim.position.set(cx, cy, z + 0.05);
    const picture = new Mesh(inner, own(new MeshBasicMaterial({ map: own(this.paintBoard(kind, w, h, item.id)), depthTest: false })));
    picture.position.set(cx, cy, z + 0.06); picture.renderOrder = 1;
    this.homeSharp.add(rim, picture);
    return [frame, hole, rim, picture];
  }

  /**
   * 가로 벽을 내 캐릭터 자리에 맞춰 내리거나 올린다(한 장마다 부른다). 아직 움직이는 중이면 true — 무대가 계속 그린다.
   * instant(움직임 '최소')이면 바로 끝난 모습으로 바꾼다. eye 는 카메라의 자리 — 벽이 어디까지 가리는지는 시점에 따라 다르다.
   */
  stepWalls(me: { x: number; z: number }, dt: number, instant: boolean, eye?: OfficeEye | null, firstPerson = false): boolean {
    const snap = instant || this.wallsFresh;
    this.wallsFresh = false;
    let moving = false;
    // 벽은 화면에서 본 틀에 지어져 있다: 나와 카메라의 자리도 그 틀로 옮겨 본다(방향 0 이면 받은 값 그대로).
    const at = this.turn === 0 ? me : officeTurnPoint(this.turn, me.x, me.z), from = eye ? officeTurnEye(this.turn, eye) : eye;
    for (const wall of this.dropWalls) {
      // 뒤가 그대로 보이는 벽(난간 · 맑은 유리)은 나를 가려도 내리지 않는다. 꾸미는 동안에는 재질과 상관없이 내려 둔다.
      const down = !firstPerson && this.wallDropOn && ((!wall.clear && officeWallHides(wall, at, from)) || (this.wallsAllDown && wall.interior));
      const target = down ? 1 : 0;
      if (wall.t !== target) {
        const step = Math.max(0, dt) / OFFICE_WALL_DROP_SECONDS;
        wall.t = snap ? target : target > wall.t ? Math.min(1, wall.t + step) : Math.max(0, wall.t - step);
        // 처음에 빠르고 끝에 느리게 내려간다.
        const eased = wall.t * (2 - wall.t);
        wall.up.visible = wall.t < 1;
        wall.up.scale.y = 1 - eased * (1 - OFFICE_CURB_HEIGHT / OFFICE_WALL_HEIGHT);
        wall.low.visible = wall.t >= 1;
        for (const thing of wall.hung) thing.visible = wall.t <= 0;
        if (wall.t !== target) moving = true;
      }
      // 테라스 문은 벽이 내려가 있어도 서 있다. 그 문이 나를 가릴 자리에 서 있는 동안만 벽과 함께 숨는다 — 벽이 다 내려간 뒤에도
      // 내가 움직이면 달라지므로 매 장 본다(켜고 끄는 표시다. 벽이 다 올라와 있으면 볼 것이 없다).
      for (const door of wall.doors) {
        const on = wall.t <= 0 || !officeTerraceDoorHides(door.item, at, from);
        if (on === door.on) continue;
        door.on = on;
        for (const thing of door.things) thing.visible = on;
      }
    }
    return moving;
  }

  /**
   * 문짝을 사람들의 자리에 맞춰 열고 닫는다(한 장마다 부른다). 문 자리 가까이에 누가 있으면 열리고, 없으면 닫힌다.
   * 아직 움직이는 중이면 true — 무대가 계속 그린다. instant(움직임 '최소')이면 바로 끝난 모습으로 바꾼다.
   * 걷기와는 상관없다: 문 자리는 문짝이 있든 없든 늘 지나갈 수 있다.
   *
   * watch(내 자리와 카메라의 자리)를 주면, 뒤가 비치지 않는 문짝(나무 · 젖빛)은 **닫힌 채로 나를 가릴 자리에 내가 서 있는 동안에도** 연다.
   * 벽은 나를 가리면 내려가지만 문짝은 서 있어서(맑은 유리 벽은 벽째 서 있다 — stepWalls), 닫힌 문짝 뒤에 서면 몸이 문짝에 묻힌다.
   * 가리는지는 벽과 같은 잣대(officeWallHides)를 문의 높이로 잰다 — 시점을 바꿔도 돌려 봐도 같은 답이다.
   */
  stepDoors(people: ReadonlyArray<{ x: number; z: number }>, dt: number, instant: boolean, watch?: { me: { x: number; z: number }; eye?: OfficeEye | null }): boolean {
    const snap = instant || this.doorsFresh;
    this.doorsFresh = false;
    let moving = false;
    // 문짝은 화면에서 본 틀에 지어져 있다: 사람의 자리도 그 틀로 옮겨 본다(방향 0 이면 받은 값 그대로).
    const turn = this.turn, seen = turn === 0 ? people : people.map((person) => officeTurnPoint(turn, person.x, person.z));
    const me = !watch ? null : turn === 0 ? watch.me : officeTurnPoint(turn, watch.me.x, watch.me.z);
    const eye = watch?.eye ? officeTurnEye(turn, watch.eye) : null;
    // 옆으로는 '문 가까이'와 같은 폭까지만 본다(벽 가림의 옆 여유는 그보다 넓다): 문 옆 칸의 유리 뒤에 서 있으면 문은 닫혀 있다.
    const trim = OFFICE_WALL_HIDE_SIDE - DOOR_SIDE_REACH;
    // 꾸미는 동안 내려 둔 방 사이 벽의 문짝은 접어 둔다: 문틀은 서 있어 문이 어디인지 보이고, 닫힌 문짝이 그 뒤의 바닥을 가리지 않는다.
    const tucked = this.wallDropOn && this.wallsAllDown;
    for (const door of this.doorLeaves) {
      const near = (tucked && door.drops) || seen.some((person) => besideDoor(door, person)) || (!!me && door.solid && officeWallHides({ line: door.line, from: door.mid - door.half + trim, to: door.mid + door.half - trim }, me, eye, door.top));
      const target = near ? 1 : 0;
      if (door.t === target) continue;
      const step = Math.max(0, dt) / DOOR_SECONDS;
      door.t = snap ? target : target > door.t ? Math.min(1, door.t + step) : Math.max(0, door.t - step);
      const eased = door.t * (2 - door.t), fold = 1 - eased * (1 - DOOR_FOLD);
      if (door.alongX) door.pivot.scale.x = fold; else door.pivot.scale.z = fold;
      if (door.t !== target) moving = true;
    }
    return moving;
  }

  /**
   * 원근이 거의 없는 시점인지 알려 준다(무대가 매 장): 그때만 옆벽 창의 윗면 유리 띠가 보인다. 바뀌었으면 true.
   * 기본 시점에서는 늘 꺼져 있다 — 그리는 것이 하나도 늘지 않는다.
   */
  setFlatView(on: boolean): boolean {
    if (on === this.flatView) return false;
    this.flatView = on;
    for (const mesh of this.flatOnly) mesh.visible = on;
    return true;
  }

  /** 벽 너머로 비춰 보이기를 끄고 켠다(점검용: 끄면 고치기 전의 그림과 같다). */
  setSeeThroughEnabled(on: boolean): void {
    this.seeThroughOn = on;
  }

  /** 그 자리에서 열리는 문들(차례). 고양이만 움직이는 가벼운 장에서, 문이 열리고 닫힐 때가 되면 무대가 온전한 한 장을 그리게 한다. */
  doorsBy(at: { x: number; z: number }): string {
    const seen = this.turn === 0 ? at : officeTurnPoint(this.turn, at.x, at.z);
    return this.doorLeaves.flatMap((door, i) => (besideDoor(door, seen) ? [i] : [])).join();
  }

  /** 문짝마다 얼마나 열려 있는지(0 닫힘 ~ 1 다 열림. 점검용). */
  doorsOpen(): number[] {
    return this.doorLeaves.map((door) => door.t);
  }

  /**
   * 꾸미는 동안 방 사이의 가로 벽을 모두 내려 둔다(가려진 바닥에도 가구를 놓을 수 있게).
   * 내려 둔 벽은 낮은 턱 위에 띠를 얹어 보여 준다 — 바닥이 이어져 보여도 거기가 벽(지나갈 수 없는 곳)임을 알 수 있게.
   */
  setWallsAllDown(on: boolean): void {
    this.wallsAllDown = on;
    for (const wall of this.dropWalls) for (const cap of wall.caps) cap.visible = on;
  }

  /** 벽 가림 처리를 끈다(확인용 — 벽이 늘 서 있다). */
  setWallDropEnabled(on: boolean): void {
    this.wallDropOn = on;
  }

  /** 지금 내려가 있는(또는 내려가는 중인) 가로 벽의 수. */
  wallsDown(): number {
    return this.dropWalls.filter((wall) => wall.t > 0).length;
  }

  /** 창문·테라스 문의 그림을 열린 모습(또는 닫힌 모습)으로 바꾼다. 그런 것이 없으면 false. */
  setVentOpen(id: string, open: boolean): boolean {
    const apply = this.vents.get(id);
    if (!apply) return false;
    apply(open);
    this.daylight?.vent(id,open);
    return true;
  }

  /** 그릴 가스를 바꾼다(방을 다시 지을 때마다 새 계산으로). null 이면 치운다. */
  setGas(gas: OfficeGas | null): void {
    if (this.gasLayer) { this.world.remove(this.gasLayer.group); this.gasLayer.dispose(); this.gasLayer = null; }
    if (!gas || this.disposed) return;
    this.gasLayer = new OfficeGasLayer(gas, this.fine.dots);
    this.world.add(this.gasLayer.group);
    if (this.viewSpace !== null) this.applySpace();
  }

  /** 가스의 지금 모습을 그림에 옮긴다(한 장마다). calm 은 움직임 '최소'. 화면에 보이는 것이 달라졌으면 true. */
  syncGas(calm: boolean): boolean {
    return this.gasLayer ? this.gasLayer.sync(calm) : false;
  }

  private clearRoom(): void {
    this.floors = [];
    this.vents.clear();
    this.daylight?.clear();
    this.roomFaces.clear();
    this.roomWorld.clear();
    this.roomSharp.clear();
    this.spaceParts = []; this.veils = [];
    this.windows.clearPanes();
    this.home = this.roomWorld; this.homeSharp = this.roomSharp;
    this.gridMesh = null;
    this.groundMesh = null;
    this.dropWalls = [];
    this.wallSolids = [];
    this.flatOnly = [];
    this.doorLeaves = [];
    this.curbs = [];
    for (const thing of this.roomOwned) thing.dispose();
    this.roomOwned = [];
  }

  /**
   * 사람 한 명을 세운다. 서 있는 그림 네 장에서 걷는 그림까지 열두 장을 만들어 둔다.
   * seeThrough 면(내 캐릭터) 벽 너머로 비춰 보이는 그림도 함께 만든다 — 평소에는 감춰 둔다(그리지 않는다).
   */
  addPerson(art: OfficeArt, seeThrough = false): OfficePerson {
    // 통째로 빈 방향은 기본 캐릭터의 그 방향으로 대신 그린다(그 방향을 보면 그림자만 남지 않게 — 받은 그림은 고치지 않는다).
    const frames = buildOfficeFrames(officeArtShown(art)), textures = {} as Record<OfficeFrameKey, DataTexture>;
    for (const key of OFFICE_FRAME_KEYS) textures[key] = this.own(officePixelTexture(frames[key]));
    const material = this.own(officeSpriteMaterial(textures.D0, 1, 1.5));
    const mesh = new Mesh(this.spriteGeometry, material);
    mesh.frustumCulled = false;
    const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2; shadow.scale.set(SHADOW_WIDE, SHADOW_DEEP, 1);
    this.layShadow(shadow);
    this.actors.add(shadow, mesh);
    const cast = new Mesh(this.spriteGeometry, this.own(castMaterial(textures.D0, this.castShared)));
    cast.frustumCulled = false;
    this.casts.add(cast);
    let through: Mesh | null = null, throughGlass: Mesh | null = null;
    if (seeThrough) {
      through = new Mesh(this.spriteGeometry, this.own(officeSpriteThroughMaterial(textures.D0, 1, 1.5, OFFICE_SEE_THROUGH_ALPHA)));
      through.frustumCulled = false; through.renderOrder = THROUGH_ORDER; through.visible = false;
      throughGlass = new Mesh(this.spriteGeometry, this.own(officeSpriteOverGlassMaterial(textures.D0, 1, 1.5, OFFICE_SEE_THROUGH_ALPHA)));
      throughGlass.frustumCulled = false; throughGlass.renderOrder = THROUGH_GLASS_ORDER; throughGlass.visible = false;
      this.actors.add(through, throughGlass);
    }
    const person: OfficePerson = { mesh, shadow, cast, shade: 1, small: 1, textures, frame: 'D0', acting: null, boards: {}, through, throughGlass, mouths: officeMouths(officeArtShown(art)), cigarette: null };
    if (!seeThrough) this.windows.people.add(person);
    return person;
  }

  /** 사람의 그림을 바꾼다(도트 편집기로 고친 내 캐릭터). 걷는 그림 열두 장을 다시 만들어 같은 텍스처에 담는다. */
  setPersonArt(person: OfficePerson, art: OfficeArt): void {
    if (this.disposed) return;
    const frames = buildOfficeFrames(officeArtShown(art));
    for (const key of OFFICE_FRAME_KEYS) writeOfficePixelTexture(person.textures[key], frames[key]);
    person.mouths = officeMouths(officeArtShown(art));
  }

  /**
   * 동작 · 시선의 그림을 걸친다(null 이면 벗고 걷는 그림으로). 같은 그림이면 아무 일도 없고 false. 비침 둘과 해 · 달 그림자도 같은 그림이다.
   * 넓은 그림이면 판이 2×2칸으로 커진다: 발의 자리와 도는 축(몸의 가운데)은 그대로다. 누르기 · 걷기 · 부딪힘은 판을 보지 않는다.
   */
  showPerson(person: OfficePerson, pixels: OfficePixels | null): boolean {
    if (this.disposed || pixels === (person.acting?.pixels ?? null)) return false;
    if (!pixels) person.acting = null;
    else {
      const board = isOfficeWide(pixels) ? 'wide' : 'body', held = person.boards[board];
      if (held) writeOfficePixelTexture(held, pixels);
      person.acting = { pixels, texture: held ?? (person.boards[board] = this.own(officePixelTexture(pixels))) };
    }
    this.dressPerson(person);
    return true;
  }

  /** 지금 그림을 몸 · 비침 둘 · 그림자에 걸고, 판의 크기와 도는 축을 그 그림에 맞춘다. */
  private dressPerson(person: OfficePerson): void {
    const map = officePersonTexture(person), wide = !!person.acting && isOfficeWide(person.acting.pixels), { small } = person;
    for (const body of [person.mesh, person.through, person.throughGlass]) if (body) {
      const { uniforms } = body.material as ShaderMaterial;
      uniforms.map.value = map;
      uniforms.size.value.set(wide ? 2 * small : small, (wide ? 2 : 1.5) * small);
      uniforms.axis.value = wide ? 0.25 * small : 0;
    }
    const cast = (person.cast.material as ShaderMaterial).uniforms;
    cast.map.value = map;
    cast.reach.value.set(wide ? 2 : 1, wide ? 4 / 3 : 1);
  }

  /** 세워 둔 사람을 치운다: 장면에서 빼고, 그 사람의 그림 열두 장과 재질을 돌려준다(모두가 같이 쓰는 판과 그림자의 재질은 그대로다). */
  removePerson(person: OfficePerson): void {
    this.windows.people.delete(person);
    this.smokePerson(person, null);
    const ghosts = [person.mesh, person.through, person.throughGlass].filter((mesh): mesh is Mesh => mesh !== null);
    this.actors.remove(person.shadow, ...ghosts);
    this.casts.remove(person.cast);
    const things: OfficeDisposable[] = [...OFFICE_FRAME_KEYS.map((key) => person.textures[key]), ...Object.values(person.boards), ...[...ghosts, person.cast].map((mesh) => mesh.material as ShaderMaterial)];
    for (const thing of things) if (this.owned.delete(thing)) thing.dispose();
  }

  hasModel(id: string): boolean {
    return !this.disposed && this.kit.hasModel(id);
  }

  /**
   * 직접 그린 그림을 받는다(처음이거나, 편집기로 고쳤거나). 그 그림으로 놓아 둔 가구가 함께 바뀐다. 크기가 규격과 다르면 받지 않는다.
   * 이미 놓인 가구를 뒤늦게 그리려면 setProps 를 다시 부른다. faces 는 세운 그림의 그린 옆면 · 뒷면이다(주지 않으면 앞면만 — 예전 그대로).
   */
  setArt(id: string, pixels: OfficePixels, faces?: OfficeArtFacesGiven): boolean {
    const had = this.kit.artFaceSet(id);
    if (this.disposed || !this.kit.setArt(id, pixels, faces)) return false;
    // 세운 그림에 옆면 · 뒷면이 생기거나 없어졌으면 놓아 둔 것(과 미리 보기)이 그릴 면을 다시 고른다. 점만 바뀌었으면 텍스처가 그대로 따라온다.
    if (this.kit.artFaceSet(id) !== had) { this.kit.relayArt(this.propActors, id); this.kit.relayArt(this.ghost, id); }
    // 바닥 그림은 방의 무늬로도 쓰인다: 그 그림을 이어 깐 방의 바닥을 다시 그린다.
    if (isOfficeFloorArtId(id)) {
      this.floorArts.set(id, pixels);
      for (const floor of this.floors) if (floor.art === id) this.paintFloor(floor, floor.room, true);
    }
    return true;
  }

  /** 지운 그림을 치운다. 그 그림으로 놓은 가구는 먼저 setProps 로 치운다. 그 그림을 이어 깐 바닥은 나무 널로 돌아간다. */
  dropArt(id: string): void {
    this.kit.dropArt(id);
    if (this.floorArts.delete(id)) for (const floor of this.floors) if (floor.art === id) this.paintFloor(floor, floor.room, true);
  }

  /**
   * 사람을 계산된 자리에 놓고, 보는 쪽과 걷는 장면에 맞는 그림으로 바꾼다.
   * seated 면 의자에 앉은 모습: 몸을 조금 낮추고 발밑 그림자를 감춘다(앉은 그림은 캐릭터 PR 에서 따로 그린다).
   * lift 는 바닥에서 뜬 높이(방구를 뀔 때의 들썩임 · 들림 · 날아감), roll 은 그림을 화면에서 돌리는 각(라디안 — 몸의 가운데를 축으로
   * 눕히고 굴린다). 그림자는 바닥에 남고, 높이 뜰수록 작아진다.
   */
  placePerson(person: OfficePerson, walker: Pick<OfficeWalker, 'x' | 'z' | 'dir' | 'moving' | 'walkT'> & {streetFall?: boolean; gone?: boolean; small?: number}, seated = false, lift = 0, roll = 0): void {
    // 그림은 화면에서 보이는 쪽으로 고른다: 돌려 본 화면에서 카메라를 등지고 걸으면 등이 보인다.
    const frame = officeWalkerFrame(this.turn === 0 ? walker : { ...walker, dir: officeTurnFacing(this.turn, walker.dir) }) as OfficeFrameKey;
    if (frame !== person.frame) {
      person.frame = frame;
      this.dressPerson(person);
    }
    const small = walker.small ?? 1;
    if (small !== person.small) { person.small = small; this.dressPerson(person); }
    for (const body of [person.mesh, person.through, person.throughGlass]) if (body) (body.material as ShaderMaterial).uniforms.rot.value = roll;
    person.mesh.position.set(walker.x, (seated ? SEATED_DROP : 0) + lift, walker.z);
    person.shadow.position.set(walker.x, 0.02, walker.z);
    const shade = officeLiftShade(lift);
    if (shade !== person.shade) {
      person.shade = shade;
      person.shadow.scale.set(SHADOW_WIDE * shade, SHADOW_DEEP * shade, 1);
      this.layShadow(person.shadow);
    }
    // 사람을 그릴지는 한 곳에서 정한다: 지금 보는 공간(실내 · 테라스)에 서 있는 사람만 그린다(domain/officeSpaces.ts 의 officeSpaceShown).
    // 변기로 다 빨려 내려간 사람(gone)도 그리지 않는다.
    const shown = !walker.gone && this.spaceShows(walker.x, walker.z);
    person.mesh.visible = shown;
    person.shadow.visible = shown && !seated && !walker.streetFall;
    // 해 · 달 그림자: 발밑에서 빛 반대쪽으로. 뜬 만큼 빛 반대쪽으로 밀려난다(높이 뜬 사람의 그림자는 발에서 떨어진다).
    const off = lift * this.castShared.castLen.value / 1.5, dir = this.castShared.castDir.value;
    person.cast.position.set(walker.x + dir.x * off, 0.021, walker.z + dir.y * off);
    person.cast.visible = shown && !walker.streetFall;
    for (const ghost of [person.through, person.throughGlass]) if (ghost) { ghost.position.copy(person.mesh.position); if (!shown) ghost.visible = false; }
  }

  /** 얼음땡의 방구 유령으로 보인다(반투명). 재질의 값 하나만 바꾸므로 그 사람의 그림은 그대로다. */
  ghostPerson(person: OfficePerson, on: boolean): void {
    (person.mesh.material as ShaderMaterial).uniforms.ghost.value = on ? 1 : 0;
  }

  /**
   * 그 사람의 입에 담배를 물린다(placePerson 뒤에 부른다 — 그때의 자리 · 보는 쪽 · 기울기를 따라간다). ember 는 불씨의 밝기(0~1, 음수면 꺼진 재),
   * null 이면 치운다. 물고 있지 않은 사람에게 null 은 아무 일도 아니다. hidden: 손에 든 담배를 그린 동작이 도는 동안 — 치우지 않고 크기만 0 으로 둔다
   * (치웠다 만들면 걷고 설 때마다 재질과 셰이더를 새로 만들어 그 장이 늦는다).
   */
  smokePerson(person: OfficePerson, ember: number | null, hidden = false): void {
    if (ember === null || this.disposed) {
      const gone = person.cigarette;
      if (!gone) return;
      person.cigarette = null;
      this.actors.remove(gone);
      const worn = gone.material as ShaderMaterial;
      if (this.owned.delete(worn)) worn.dispose();
      return;
    }
    const dir = person.frame[0] as OfficeFacing;
    let map = this.cigarettes.get(dir);
    if (!map) { map = this.own(officePixelTexture(officeCigarettePixels(dir))); this.cigarettes.set(dir, map); }
    let mesh = person.cigarette;
    if (!mesh) {
      mesh = new Mesh(this.spriteGeometry, this.own(officeCigaretteMaterial(map)));
      mesh.frustumCulled = false;
      person.cigarette = mesh;
      this.actors.add(mesh);
    }
    const { uniforms } = mesh.material as ShaderMaterial, shift = officeCigaretteShift(person.mouths[dir]);
    uniforms.map.value = map; uniforms.ember.value = ember; uniforms.rot.value = (person.mesh.material as ShaderMaterial).uniforms.rot.value;
    (uniforms.shift.value as Vector2).set(shift.x, shift.y);
    (uniforms.size.value as Vector2).setScalar(hidden ? 0 : OFFICE_CIGARETTE_WIDE);
    mesh.position.copy(person.mesh.position);
    mesh.visible = person.mesh.visible;
  }

  /**
   * 내 캐릭터가 벽에 절반 넘게 가려졌으면 가려진 부분을 벽 위에 옅게 비춘다(한 장마다, 벽을 내리고 올린 뒤에 부른다).
   * 화면에서 세로로 선 벽은 어느 방향에서도 내려가지 않아, 카메라가 사무실 끝에 붙들린 자리에서 그 벽 바로 뒤에 서면 몸이 묻힌다.
   * 벽의 그림은 그대로다 — 비친 몸은 벽이 가린 점에만 섞인다(그리는 쪽이 깊이로 고른다). 뒤가 그대로 보이지 않는 유리(젖빛 ·
   * 짙은 투명 · 블라인드)도 벽으로 센다 — 유리 면 위에는 throughGlass 가 비춘다. 난간 · 맑은 유리 · 가구는 세지 않는다.
   * **내려간 벽에 서 있는 문의 문틀**은 조금만 가려도 비춘다: 벽은 나를 보이려고 내려갔는데 윗막이가 얼굴이나 허리를 가로지른다
   * (몸의 3분의 1쯤 — 절반이 안 돼 위의 잣대로는 묻힌 채로 남는다).
   * 움직임이 아니라 켜고 끄는 표시다. camera 는 이번 장의 카메라(자리와 방향이 정해진 뒤). 비춰 보이는지를 돌려준다.
   */
  stepSeeThrough(person: OfficePerson, camera: { matrixWorld: { elements: ArrayLike<number> } }): boolean {
    const through = person.through;
    if (!through) return false;
    let on = false;
    if (this.seeThroughOn && person.mesh.visible && this.wallSolids.length) {
      const now = this.solidsNow;
      now.length = 0;
      // 보이지 않는 공간의 벽은 그려지지 않는다. 내려가거나 올라오는 중인 벽(묶음째 낮아진다 — scale.y)도 세지 않는다: 나를 가려서
      // 내려가는 벽이 다 내려가기 전의 몇 장 동안 비친 몸이 깜빡 보였다 사라지지 않게. 다 내려가면 낮은 턱의 묶음으로 바뀐다.
      const stands = (host: Object3D) => {
        for (let node: Object3D | null = host; node; node = node.parent) if (!node.visible || node.scale.y !== 1) return false;
        return true;
      };
      for (const wall of this.wallSolids) if (stands(wall.host)) now.push(wall.box);
      const m = camera.matrixWorld.elements, at = person.mesh.position, sight = {
        right: { x: m[0], y: m[1], z: m[2] }, up: { x: m[4], y: m[5], z: m[6] }, back: { x: m[8], y: m[9], z: m[10] }, eye: { x: m[12], y: m[13], z: m[14] },
      };
      on = officeSeeThroughShown(through.visible, officeBodyCover(at, sight, now));
      // 낮은 턱의 묶음이 보이면 그 벽은 다 내려가 있다: 거기 서 있는 문틀이 몸의 한 점이라도 가리면 비춘다.
      for (const wall of this.dropWalls) {
        if (on) break;
        on = wall.frames.length > 0 && stands(wall.low) && officeBodyCover(at, sight, wall.frames) > 0;
      }
    }
    through.visible = on;
    if (person.throughGlass) person.throughGlass.visible = on;
    return on;
  }

  /**
   * 가구를 통째로 다시 짓는다. 모르는 종류는 건너뛴다. 바닥 장식(러그)은 나중에 놓은 것이 위로 오게 조금씩 띄운다.
   * deskTops 를 주면 책상 위의 소품도 그것으로 바꿔 올린다(빈 목록이면 모두 치운다). 주지 않으면 올려 둔 것을 새로 지은 책상에 다시
   * 올린다.
   */
  setProps(props: readonly OfficeProp[], deskTops?: readonly OfficeDeskTop[]): void {
    this.propFaces.clear();
    this.propWorld.clear();
    this.propActors.clear();
    this.rolling.clear();
    this.propGroups.clear();
    this.tankPanes.length = 0;
    this.tankFine = false;
    this.propSpots.clear();
    // 책상 위의 묶음도 책상과 함께 치워졌다: 올릴 것만 남겨 두고, 새로 지은 책상에 아래에서 다시 올린다.
    const tops = deskTops ?? [...this.desks.values()].map((desk) => desk.top);
    this.desks.clear();
    if (this.disposed) return;
    let flats = 0;
    this.propPaints.clear();
    this.kit.collect(this.propPaints);
    for (const prop of props) {
      const template = officeFurniture(prop.kind);
      if (!template) continue;
      // 띄우는 높이는 격자(GRID_Y)보다 낮게 묶는다: 러그가 아주 많아도 바닥에서 떠 보이지 않는다.
      const group = buildOfficeProp(this.kit, prop, template.upright ? this.propActors : this.propWorld, template.solid === null ? Math.min(flats++, 20) * 0.0006 : 0);
      if (!group) continue;
      this.kit.batchBody(group, prop);
      this.propGroups.set(prop.id, group);
      if (prop.kind === 'aquarium') {
        const pane = this.kit.aquariumPane(group);
        if (pane) this.tankPanes.push(pane);
      }
      const rect = officePropRect(prop);
      if (rect) this.propSpots.set(prop.id, { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 });
    }
    this.kit.collect(null);
    this.windows.setFurniture(this.windowPieces(props));
    this.furniture.build(this.propWorld);
    this.propWorld.traverse(o => { if (o instanceof Mesh) this.propFaces.add(o); });
    this.layDeskTops(tops);
    // 옆에서 보는 방향에서 지은 화분 · 세워 둔 그림의 그림자도 화면에서 가로로 눕힌다.
    if (this.turn % 2 === 1) this.layShadows(this.propActors);
    this.sweepPaints();
    if (this.viewSpace !== null) this.applySpace();
  }

  /** 테라스 유리 너머에 비칠 가구(세계 좌표의 바닥 네모와 높이). 러그처럼 바닥에 깐 것은 뺀다. */
  private windowPieces(props: readonly OfficeProp[]): OfficeWindowPiece[] {
    const out: OfficeWindowPiece[] = [], box = new Box3();
    for (const prop of props) {
      const group = this.propGroups.get(prop.id), template = officeFurniture(prop.kind);
      if (!group || !template || template.solid === null) continue;
      group.updateWorldMatrix(true, true);
      box.setFromObject(group);
      if (box.isEmpty() || box.max.y < 0.08) continue;
      const screens = prop.kind === 'desk' ? (prop.look?.screens ?? 1) : 0;
      out.push({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, top: box.max.y, color: prop.tint ?? template.colors[0], kind: prop.kind, screens });
    }
    return out;
  }

  /**
   * 책상들 위의 소품을 이 목록으로 바꿔 올린다(내 책상과 남의 책상들 — domain/officeDeskTop.ts). 가구는 다시 짓지 않는다: 그 책상의
   * 묶음 안에 소품의 묶음만 새로 짓는다 — 책상을 옮기거나(movePropTo) 돌려 놓아도 소품이 함께 간다. **올릴 것이 그대로인 책상은 손대지
   * 않는다**(남의 소품 하나가 바뀌면 그 책상 하나만 새로 짓는다). 목록에 없는 책상의 것은 치운다. 장면에 없는 책상의 것은 그리지 않는다.
   */
  setDeskTops(tops: readonly OfficeDeskTop[]): void {
    if (this.disposed) return;
    this.layDeskTops(tops);
    this.sweepPaints();
  }

  private layDeskTops(tops: readonly OfficeDeskTop[]): void {
    // 한 책상에 둘이 오면 앞의 것이다(부르는 쪽이 책상마다 하나만 준다 — 어긋나도 겹쳐 그리지 않는다).
    const next = new Map<string, OfficeDeskTop>();
    for (const top of tops) if (!next.has(top.id)) next.set(top.id, top);
    for (const [id, desk] of this.desks) if (!next.has(id)) { desk.group?.removeFromParent(); this.desks.delete(id); }
    for (const [id, top] of next) {
      const desk = this.desks.get(id);
      if (desk && sameDeskTop(desk.top, top)) continue;
      const made = desk ?? { top, group: null, paints: new Set<string>(), built: 0, fine: 0 };
      made.top = top;
      this.desks.set(id, made);
      this.buildDeskTop(made);
    }
  }

  private buildDeskTop(desk: DeskBuilt): void {
    desk.group?.removeFromParent();
    desk.group = null;
    desk.paints.clear();
    desk.built = desk.fine = 0;
    const { top } = desk, host = this.propGroups.get(top.id);
    if (!host || (top.items.length === 0 && !top.doodle && !top.papers?.length && !top.sign)) return;
    const group = new Group();
    this.kit.collect(desk.paints);
    desk.built = buildOfficeDeskItems(this.kit, group, top.items, top.y);
    buildOfficeSpot(this.kit, group, top);
    this.kit.collect(null);
    for (const child of group.children) if (child.layers.isEnabled(OFFICE_FINE_LAYER)) desk.fine++;
    host.add(group);
    desk.group = group;
  }

  /** 또렷한 층에 그릴 소품이 하나라도 보이는지(보이지 않는 공간의 책상은 세지 않는다). 없으면 무대는 그 층의 일을 모두 건너뛴다. */
  fineShown(): boolean {
    return this.tankFine || this.finePropsShown();
  }

  /** 직접 빛을 받는 수조 유리와 달리, 방 밝기를 따로 곱해야 하는 책상 소품과 바닥 소품. */
  finePropsShown(): boolean {
    for (const [id, desk] of this.desks) if (desk.fine > 0 && this.propGroups.get(id)?.visible) return true;
    for (const one of this.loose.values()) if (one.fine && one.group.visible) return true;
    return false;
  }

  /**
   * 책상을 떠나 있는 소품들을 이 목록에 맞춘다(무대가 나가 있는 것이 있는 동안 한 장마다 부른다). 책상 위와 같은 그리는 법 · 같은 층이라, 들려
   * 있어도 날아가도 바닥에 있어도 똑같이 또렷하다. 새로 온 것만 짓고 나머지는 옮기기만 한다. kind 는 책상 소품의 열쇠와 같다(남이 그린 것은
   * `사람 id/drawn-N`), roll 은 화면에서 돈 각(왼쪽이 +). 앞 장과 달라진 것이 있으면 true.
   */
  setLoose(list: readonly OfficeLooseItem[]): boolean {
    if (this.disposed || (list.length === 0 && this.loose.size === 0)) return false;
    const ids = new Set(list.map((one) => one.id));
    let changed = false, built = false;
    for (const [id, one] of this.loose) {
      if (ids.has(id)) continue;
      one.group.removeFromParent();
      this.loose.delete(id);
      changed = built = true;
    }
    for (const at of list) {
      let one = this.loose.get(at.id);
      if (!one || one.kind !== at.kind) {
        one?.group.removeFromParent();
        one = { kind: at.kind, group: new Group(), paints: new Set(), fine: false, at };
        this.looseWorld.add(one.group);
        this.loose.set(at.id, one);
        this.buildLoose(one);
        changed = built = true;
      } else if (one.at.x === at.x && one.at.y === at.y && one.at.z === at.z && one.at.roll === at.roll) continue;
      this.placeLoose(one, at);
      changed = true;
    }
    if (built) this.sweepPaints();
    return changed;
  }

  /** 나가 있는 소품의 자리(점검용). shown 은 보이는 공간에 있는지, built 는 그려졌는지(그림을 아직 못 받았으면 거짓), fine 은 또렷한 층인지. */
  looseItems(): Array<OfficeLooseItem & { shown: boolean; built: boolean; fine: boolean }> {
    return [...this.loose.values()].map(({ at, group, fine }) => ({ ...at, shown: group.visible, built: group.children.length > 0, fine }));
  }

  private buildLoose(one: LooseBuilt): void {
    one.group.clear();
    one.paints.clear();
    this.kit.collect(one.paints);
    buildOfficeDeskItems(this.kit, one.group, [{ kind: one.kind, x: 0, z: 0, index: 0 }], 0);
    this.kit.collect(null);
    one.fine = one.group.children.some((child) => child.layers.isEnabled(OFFICE_FINE_LAYER));
    // 그린 소품은 늘 화면을 보는 그림이라 묶음을 돌려도 돌지 않는다: 재질의 rot 으로 돌린다. 같은 그림을 쓰는 책상 위의 것은 돌지 않게, 이것을
    // 그리는 동안만 바꿨다가 되돌린다.
    for (const child of one.group.children) {
      const rot = ((child as Mesh).material as ShaderMaterial).uniforms?.rot as { value: number } | undefined;
      if (!rot) continue;
      const turn = (value: () => number) => () => { const next = value(); if (rot.value !== next) { rot.value = next; ((child as Mesh).material as ShaderMaterial).uniformsNeedUpdate = true; } };
      child.onBeforeRender = turn(() => one.at.roll);
      child.onAfterRender = turn(() => 0);
    }
  }

  private placeLoose(one: LooseBuilt, at: OfficeLooseItem): void {
    const { group } = one, drawn = officeDeskArtKind(one.kind) !== null, roll = drawn ? 0 : at.roll;
    one.at = at;
    // 상자로 지은 것은 묶음을 화면의 면에서 돌린다. 발밑이 원점이라, 몸의 가운데(LOOSE_MIDDLE)를 축으로 돌도록 자리를 같이 옮긴다.
    const across = officeTurnPointBack(this.turn, 1, 0), toward = officeTurnPointBack(this.turn, 0, 1), slide = LOOSE_MIDDLE * Math.sin(roll);
    group.position.set(at.x + across.x * slide, at.y + LOOSE_MIDDLE * (1 - Math.cos(roll)), at.z + across.z * slide);
    // 책상에 놓였을 때처럼 화면을 보고 선다.
    group.quaternion.setFromAxisAngle(LOOSE_AXIS.set(toward.x, 0, toward.z), roll);
    group.quaternion.multiply(LOOSE_FACE.setFromAxisAngle(LOOSE_AXIS.set(0, 1, 0), Math.atan2(toward.x, toward.z)));
    group.visible = this.spaceShows(at.x, at.z);
  }

  /** 책상 위에 지어 둔 소품의 수(점검용): 책상들의 합. 책상의 가구 id 를 주면 그 책상의 것만. */
  deskItems(id?: string): number {
    if (id !== undefined) return this.desks.get(id)?.built ?? 0;
    let sum = 0;
    for (const desk of this.desks.values()) sum += desk.built;
    return sum;
  }

  /**
   * 책상 위의 직접 그린 소품(한 변이 16 · 64 · 128점)을 받는다(처음이거나, 편집기로 고쳤거나). 올려 둔 것이 함께 바뀐다. 처음 받은 그림이거나
   * 점의 수가 달라졌으면 그 그림으로 올려 둔 소품이 이제 그려지게 그 책상 위를 다시 짓는다. id 는 열쇠다 — 내 것은 `drawn-N`, 남의 것은 `사람 id/drawn-N`
   * (domain/officeDeskTop.ts 의 officeDeskArtKey). 올릴 소품의 kind 도 같은 열쇠다.
   */
  setDeskArt(id: string, pixels: OfficePixels): boolean {
    if (this.disposed) return false;
    const made = this.kit.setDeskArt(id, pixels, OFFICE_DESK_ART_CELLS);
    if (made === 'new') {
      for (const desk of this.desks.values()) if (desk.top.items.some((item) => item.kind === id)) this.buildDeskTop(desk);
      for (const one of this.loose.values()) if (one.kind === id) this.buildLoose(one);
      this.sweepPaints();
    }
    return made !== null;
  }

  /** 지운 소품 그림(열쇠)을 치운다. 그 그림으로 올려 둔 소품부터 치운 뒤(그 책상 위를 다시 짓는다) 그림을 버린다. */
  dropDeskArt(id: string): void {
    for (const desk of this.desks.values()) {
      if (!desk.top.items.some((item) => item.kind === id)) continue;
      desk.top = { ...desk.top, items: desk.top.items.filter((item) => item.kind !== id) };
      this.buildDeskTop(desk);
      this.sweepPaints();
    }
    for (const one of this.loose.values()) if (one.kind === id) { one.group.clear(); one.fine = false; }
    this.kit.dropDeskArt(id);
  }

  /** 놓인 가구도 미리 보기도 책상 위의 소품도 쓰지 않는 색 · 그림 재질을 치운다(색 고르기 창에서 끄는 동안 지나간 색들). */
  private sweepPaints(): void {
    const desks = [...this.desks.values(), ...this.loose.values()];
    this.kit.sweep((key) => this.propPaints.has(key) || this.ghostPaints.has(key) || desks.some((desk) => desk.paints.has(key)));
  }

  /** 가구가 쥐고 있는 색 · 그림 재질의 수(점검용). */
  furniturePaints(): number {
    return this.kit.paintCount();
  }

  private readonly tankBounds = new Box3();
  private readonly tankProjection = new Matrix4();

  /** 유리의 여덟 귀퉁이를 화면에 투영한다. 돌리거나 끌고 있을 때도 지금 그려진 가구 자리를 따른다.
   * 같은 수조를 여러 개 놓았다면 한 곳이라도 눈앞에 있을 때만 빠르게 갱신한다. */
  aquariumRate(tanks: readonly {id:string}[], camera: Camera, viewer: {x:number; z:number}, width: number): number {
    let fps = 0;
    const [w, h, d, x, y, z] = OFFICE_TANK_BOX;
    for (const { id } of tanks) {
      const host = this.propGroups.get(id);
      if (!host?.visible) continue;
      host.updateWorldMatrix(true, false);
      this.tankProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(host.matrixWorld);
      const box = this.tankBounds;
      box.min.set(x - w / 2, y, z - d / 2);
      box.max.set(x + w / 2, y + h, z + d / 2);
      box.applyMatrix4(this.tankProjection);
      if (box.max.x <= -1 || box.min.x >= 1 || box.max.y <= -1 || box.min.y >= 1 || box.max.z <= -1 || box.min.z >= 1) continue;
      const pixels = (box.max.x - box.min.x) * width / 2;
      if (pixels >= 150 || (pixels >= 24 && Math.hypot(host.position.x - viewer.x, host.position.z - viewer.z) <= 3.5)) return 15;
      fps = 7.5;
    }
    return fps;
  }

  writeAquarium(front: OfficePixels, side: OfficePixels): boolean {
    return !this.disposed && this.kit.writeAquarium(front, side);
  }

  /** 실내등을 끄면 유리는 소품과 같은 층에서 실제 조명과 방을 그릴 때 만든 그림자를 받는다. */
  setAquariumFine(on: boolean, light?: OfficeLightLook): boolean {
    const active = on && this.tankPanes.length > 0;
    const lit = active && !!light;
    if (active !== this.tankFine || lit !== this.tankLit) {
      for (const pane of this.tankPanes) {
        const { glass, basic, fine } = pane;
        if (active && light) this.kit.lightAquarium(pane, light);
        if (pane.shadow) pane.shadow.visible = lit;
        glass.layers.set(active ? OFFICE_FINE_LAYER : 0);
        glass.material = lit ? pane.lit! : active ? fine : basic;
        glass.userData.labSkip = active;
        glass.receiveShadow = lit;
        glass.castShadow = false;
      }
      this.tankFine = active;
      this.tankLit = lit;
    }
    return active;
  }

  /** 끄는 동안: 가구 하나만 (차지한 네모의 가운데가) 이 자리에 오게 옮긴다. 다시 짓지 않는다. */
  movePropTo(id: string, centerX: number, centerZ: number): void {
    this.propGroups.get(id)?.position.set(centerX, 0, centerZ);
  }

  /** 가구 하나를 제자리에서 sway 만큼 옆으로 흔든다(변기 — domain/officeFlush.ts). 0 이면 제자리다. */
  swayProp(id: string, sway: number): void {
    const group = this.propGroups.get(id), spot = this.propSpots.get(id);
    if (group && spot) group.position.set(spot.x + sway, 0, spot.z);
  }

  /** 가구 하나의 그려진 묶음(실험실이 숨바꼭질 변장 등에 쓴다). 없으면 null. */
  propGroup(id: string): Group | null {
    return this.propGroups.get(id) ?? null;
  }

  /** 놓으려는 것의 미리 보기를 짓는다. parts 의 자리는 묶음의 북서쪽 모서리가 (0, 0) 이다. null 이면 치운다. */
  setGhost(parts: ReadonlyArray<Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot' | 'tint' | 'look'>> | null): void {
    this.ghost.clear();
    this.ghost.visible = false;
    if (this.disposed) return;
    this.ghostPaints.clear();
    if (parts) {
      this.kit.collect(this.ghostPaints);
      for (const part of parts) buildOfficeProp(this.kit, part, this.ghost, GHOST_LIFT);
      this.kit.collect(null);
      if (this.turn % 2 === 1) this.layShadows(this.ghost);
    }
    this.sweepPaints();
  }

  /** 미리 보기를 묶음의 북서쪽 모서리가 이 자리에 오게 놓는다. null 이면 감춘다. */
  placeGhost(origin: { x: number; z: number } | null): void {
    this.ghost.visible = !!origin && this.ghost.children.length > 0;
    if (origin) this.ghost.position.set(origin.x, 0, origin.z);
  }

  /** 고른 가구나 놓일 자리를 덮는 네모. ok 가 아니면 빨갛게(놓을 수 없는 자리). null 이면 감춘다. */
  setHighlight(box: OfficeSolid | null, ok = true): void {
    this.highlight.visible = !!box && !this.disposed;
    if (!box) return;
    this.highlight.scale.set(box.x1 - box.x0, box.z1 - box.z0, 1);
    this.highlight.position.set((box.x0 + box.x1) / 2, 0.04, (box.z0 + box.z1) / 2);
    this.highlightMaterial.color.copy(officeColor(ok ? HIGHLIGHT_OK : HIGHLIGHT_BAD));
  }

  /**
   * 여럿을 고른 가구들을 덮는 네모들. ok 가 아니면 모두 빨갛게(덩어리째 놓을 수 없는 자리). null 이거나 비었으면 감춘다.
   * 네모가 몇 개든 한 물체다: 꼭짓점만 다시 채우고, 모자랄 때만 자리를 두 배로 늘린다.
   */
  setPicks(boxes: readonly OfficeSolid[] | null, ok = true): void {
    const count = boxes?.length ?? 0;
    this.picks.visible = count > 0 && !this.disposed;
    if (!boxes || !this.picks.visible) return;
    let geometry = this.picks.geometry as BufferGeometry;
    if (count > this.picksRoom) {
      this.picksRoom = Math.max(16, this.picksRoom * 2, count);
      this.owned.delete(geometry); geometry.dispose();
      geometry = this.own(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(this.picksRoom * 18), 3)));
      this.picks.geometry = geometry;
    }
    const position = geometry.getAttribute('position') as Float32BufferAttribute, at = position.array as Float32Array, y = 0.04;
    boxes.forEach((box, index) => {
      // 네모 하나 = 세모 둘(위에서 보아 앞면).
      at.set([box.x0, y, box.z0, box.x0, y, box.z1, box.x1, y, box.z1, box.x0, y, box.z0, box.x1, y, box.z1, box.x1, y, box.z0], index * 18);
    });
    position.needsUpdate = true;
    geometry.setDrawRange(0, count * 6);
    this.picksMaterial.color.copy(officeColor(ok ? HIGHLIGHT_OK : HIGHLIGHT_BAD));
  }

  /** 고른 표시 네모의 수(점검용). */
  pickMarks(): number {
    return this.picks.visible ? (this.picks.geometry as BufferGeometry).drawRange.count / 6 : 0;
  }

  /** 끌어 잡는 고르기 네모(바닥의 자리). null 이면 감춘다. */
  setBand(box: OfficeSolid | null): void {
    this.band.visible = !!box && !this.disposed;
    if (!box) return;
    this.band.scale.set(box.x1 - box.x0, 1, box.z1 - box.z0);
    this.band.position.set((box.x0 + box.x1) / 2, 0.05, (box.z0 + box.z1) / 2);
  }

  /** 벽 위의 한 자리를 덮는 상자(벽에 붙일 것이 놓일 자리, 고른 벽붙이). ok 가 아니면 빨갛게. null 이면 감춘다. */
  setWallMark(mark: OfficeWallMark | null, ok = true): void {
    this.wallMark.visible = !!mark && !this.disposed;
    if (!mark) return;
    const length = mark.to - mark.from, mid = (mark.from + mark.to) / 2, thick = WALL_THICKNESS * 2 + 0.1, alongX = horizontal(mark.side);
    // 남쪽 턱(카메라 쪽 바깥벽)에 붙은 것은 턱 높이의 표시로 보여 준다. 돌려 본 화면에서는 그 방향의 카메라 쪽 턱이다.
    const curb = this.turn === 0 ? mark.side === 'S' : this.onCurb(mark);
    const y0 = curb ? 0 : mark.y0, y1 = curb ? OFFICE_CURB_HEIGHT + 0.15 : mark.y1;
    this.wallMark.scale.set(alongX ? length : thick, y1 - y0, alongX ? thick : length);
    this.wallMark.position.set(alongX ? mid : mark.line, (y0 + y1) / 2, alongX ? mark.line : mid);
    this.wallMarkMaterial.color.copy(officeColor(ok ? HIGHLIGHT_OK : HIGHLIGHT_BAD));
  }

  /** 이 벽 자리(세계의 값)가 지금 보는 방향에서 카메라 쪽의 낮은 턱 위인지. */
  private onCurb(mark: OfficeWallMark): boolean {
    const seen = officeTurnWallItem(this.turn, { side: mark.side, line: mark.line, from: mark.from, to: mark.to });
    return seen.side === 'S' && this.curbs.some((run) => run.line === seen.line && seen.from >= run.from - 1e-6 && seen.to <= run.to + 1e-6);
  }

  /** 꾸미기 격자를 보이거나 감춘다. 방을 다시 지어도 그대로 간다. */
  setGridVisible(on: boolean): void {
    this.gridOn = on;
    if (this.gridMesh) this.gridMesh.visible = on;
  }

  /** 바닥이 없는 땅의 격자를 보이거나 감춘다(바닥을 깔거나 걷어 내는 동안). */
  setGroundVisible(on: boolean): void {
    this.groundOn = on;
    if (this.groundMesh) this.groundMesh.visible = on;
  }

  /** 갈 곳 표시를 띄운다. */
  showMark(x: number, z: number): void {
    this.mark.position.set(x, 0.03, z);
    this.mark.visible = true;
    this.markLeft = MARK_SECONDS;
    this.markMaterial.opacity = 1;
  }

  /** 갈 곳 표시를 dt 초만큼 옅게 한다. still 이면 옅어지지 않고 있다가 사라진다. 아직 보이는 중이면 true. */
  stepMark(dt: number, still: boolean): boolean {
    if (this.markLeft <= 0) return false;
    this.markLeft -= dt;
    this.mark.visible = this.markLeft > 0;
    this.markMaterial.opacity = still ? 1 : Math.max(0, this.markLeft / MARK_SECONDS);
    return this.markLeft > 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.setGas(null);
    this.clearRoom();
    this.furniture.clear();
    this.propFaces.clear();
    this.propWorld.clear();
    this.propActors.clear();
    this.propGroups.clear();
    this.tankPanes.length = 0;
    this.tankFine = false;
    this.desks.clear();
    this.loose.clear();
    this.looseWorld.clear();
    this.ghost.clear();
    this.world.clear();
    this.sharp.clear();
    this.actors.clear();
    this.windows.people.clear();
    for (const thing of this.owned) thing.dispose();
    this.owned.clear();
  }
}

/**
 * 사람 한 명의 해 · 달 그림자 재질. 판의 아래 변(발)은 그 자리에 두고, 위 변(머리)을 빛 반대쪽 바닥으로 눕혀 늘인다. 그림은 지금 걸린
 * 사람 그림의 모양(투명한 점은 빼고)이고, 테라스 바닥 밖은 잘라 낸다. reach 는 판이 몸(1×1.5칸)의 몇 배인가다(넓은 동작 그림이면 2 · 4/3). 색은 그늘의 푸르스름한 빛이다(도트처럼 가장자리를 끊는다).
 */
function castMaterial(map: Texture, shared: Record<string, { value: unknown }>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, reach: { value: new Vector2(1, 1) }, ...shared },
    transparent: true, depthWrite: false,
    vertexShader: [
      'uniform vec2 castDir; uniform float castLen; uniform vec2 reach; varying vec2 vUv; varying vec2 vAt;',
      'void main() {',
      '  vUv = uv;',
      '  vec4 foot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      '  vec2 side = vec2(-castDir.y, castDir.x);',
      '  vAt = foot.xz + side * position.x * reach.x + castDir * position.y * reach.y * castLen;',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(vAt.x, foot.y, vAt.y, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D map; uniform float castStrength; uniform vec4 castClip; uniform vec2 reach; varying vec2 vUv; varying vec2 vAt;',
      'uniform sampler2D castMap; uniform mat4 castMatrix; uniform vec4 castShade;',
      'void main() {',
      '  if (vAt.x < castClip.x || vAt.y < castClip.y || vAt.x > castClip.x + castClip.z || vAt.y > castClip.y + castClip.w) discard;',
      '  if (texture2D(map, vUv).a < 0.5) discard;',
      '  if (castShade.x > 0.5) {',
      '    vec4 s = castMatrix * vec4(vAt.x, castShade.z, vAt.y, 1.0);',
      '    vec3 q = s.xyz / s.w * 0.5 + 0.5;',
      '    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 && q.z < 1.0 && texture2D(castMap, q.xy).x + castShade.y < q.z) discard;',
      '  }',
      '  gl_FragColor = vec4(0.07, 0.09, 0.2, castStrength * (0.36 - 0.1 * step(0.6, vUv.y * reach.y)));',
      '}',
    ].join('\n'),
  });
}
