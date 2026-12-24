/**
 * 가구 템플릿 표 — 종류마다 이름, 차지하는 칸, 길을 막는 모양, 고를 수 있는 색. three 도 DOM 도 없다.
 *
 * 가구 하나(OfficeProp)는 종류 이름·자리(x, z = 차지한 네모의 북서쪽 모서리)·돌린 횟수·색만 담는다. 나머지는 여기서 정한다.
 * 템플릿은 자기 자리의 가운데를 원점으로, +z(남쪽)를 '앞'(사람이 다가서는 쪽)으로 그린다. 한 번 돌리면 앞이 동쪽을 본다.
 *
 * 가구를 더하는 법: ① 이 표에 한 줄(OFFICE_FURNITURE)과 목록 순서(OFFICE_FURNITURE_KINDS), ② 그리는 법을
 * render/officeFurnitureMesh.ts 의 OFFICE_FURNITURE_BUILDERS 에 같은 이름으로. tests/officeFurniture.test.ts 가 둘이 짝인지 본다.
 *
 * 직접 그린 그림도 가구다: 종류 이름이 그 그림의 id(`art-s12-3`)이고, 차지하는 칸은 id 에 적힌 종류와 크기에서 나온다
 * (shared/officeArt.ts). 세워 두기는 가로 칸 수 × 1칸을 차지하고 돌릴 수 없으며 지나갈 수 없다. 바닥에 깔기는 러그처럼
 * 밟고 지나가고 돌릴 수 있다. 그림 자체는 장면이 따로 받는다(OfficeScene.setArt) — 받은 적 없는 그림은 그리지 않는다.
 */
import { officeArtShape } from '../../../shared/officeArt.ts';
import { OFFICE_MAX_LOOK_VALUE } from '../../../shared/officeLayout.ts';
import type { OfficeFacing, OfficeProp } from '../../../shared/officeLayout.ts';
import type { OfficeSolid } from './officeGrid.ts';
import { officeShade } from './officePixels.ts';

/**
 * 길을 막는 모양. 'full' 차지한 칸 전부, 'thin' 가운데의 얇은 띠(칸막이), 'slim' 세워 둔 그림의 발밑, 숫자는 가운데에서
 * 그만큼(의자·탁자·화분), null 은 밟고 지나가는 바닥 장식(러그).
 */
export type OfficeFurnitureSolid = 'full' | 'thin' | 'slim' | number | null;

/** 꾸미기의 가구 고르기에서 나누어 보여 주는 묶음. 직접 그린 그림은 묶음이 없다(패널이 따로 보여 준다). */
export type OfficeFurnitureGroup = 'work' | 'rest' | 'pantry' | 'toilet' | 'outdoor' | 'play' | 'meeting' | 'cat';
export const OFFICE_FURNITURE_GROUPS: ReadonlyArray<{ key: OfficeFurnitureGroup; name: string }> = [
  { key: 'work', name: '사무' }, { key: 'rest', name: '휴게' }, { key: 'pantry', name: '탕비' }, { key: 'toilet', name: '화장실' }, { key: 'outdoor', name: '야외' },
];

/**
 * 가구의 모양 옵션 하나(책상의 모니터 수). 고른 값은 가구의 look 칸에 `이름: 값` 으로 적힌다(shared/officeLayout.ts 의 OfficePropLook).
 * base 는 그 칸이 없을 때의 값 — **옵션이 생기기 전에 놓은 가구의 모습이라 바꾸지 않는다.** base 와 같은 값은 파일에 적지 않는다.
 */
export interface OfficeFurnitureOption {
  key: string;
  name: string;
  base: number;
  choices: ReadonlyArray<{ value: number; name: string }>;
}

/** 누구나 F 로 앉는 자리들(소파 · 스툴 · 벤치). spots 는 템플릿 좌표(가운데가 원점, +z 가 앞)의 앉는 자리다. */
export interface OfficeFurnitureRest {
  spots: ReadonlyArray<readonly [x: number, z: number]>;
  /** 앉은 사람이 보는 쪽: front 는 가구의 앞, keep 은 앉기 전에 보던 쪽 그대로(등받이가 없는 스툴). */
  face: 'front' | 'keep';
}

/** 물건을 올려 둘 수 있는 윗면(책상 · 탁자): 바닥에서의 높이와 템플릿 좌표의 넓이(가운데가 원점). */
export interface OfficeFurnitureTop { y: number; w: number; d: number }

export interface OfficeFurnitureTemplate {
  kind: string;
  name: string;
  /** 고르기 화면의 묶음. 직접 그린 그림은 없다. */
  group?: OfficeFurnitureGroup;
  /** 돌리지 않았을 때 차지하는 칸(가로 × 세로). */
  w: number;
  d: number;
  solid: OfficeFurnitureSolid;
  /** 내 자리로 정할 수 있다(의자 · 스툴). */
  seat?: true;
  /** 누구나 앉는 자리(소파 · 스툴 · 벤치 · 변기). */
  rest?: OfficeFurnitureRest;
  /** 세워 둔 도트 그림이라 늘 화면을 본다. 돌릴 수 없다(화분 · 큰 화분). */
  upright?: true;
  /** 고를 수 있는 색. 첫 색이 기본이다. */
  colors: readonly string[];
  /** 모양 옵션(책상의 모니터 수). */
  options?: readonly OfficeFurnitureOption[];
  /** 물건을 올려 둘 수 있는 윗면. */
  top?: OfficeFurnitureTop;
}

/**
 * 고를 수 있는 색. **종류마다 첫 색이 기본색이다** — 색을 고르지 않은 가구(tint 없음)가 그 색으로 그려지니 첫 색은 바꾸지 않는다.
 * 그 뒤의 색은 견본일 뿐이다: 여기에 없는 색도 '직접 고르기'로 고르면 tint 에 그대로 적힌다(#rrggbb 면 무엇이든).
 * 도트 그림과 어울리게 채도를 낮춘 색으로 골랐다. 나무 가구는 나무 톤과 칠한 색 둘, 천 가구는 열 가지.
 */
const WOOD = ['#d8b98f', '#e9e4d8', '#8a6f5a', '#55597a', '#c49a6c', '#a9744f', '#6b4a36', '#3a3d52'] as const;
/** 천 가구에 더하는 색: 파랑 · 겨자 · 장미 · 먹색, 그리고 종류마다 빠진 것. */
const CLOTH = ['#3f6f9a', '#c9a24a', '#b25a6e', '#3a3d52'] as const;

const SOFA = ['#7a70d8', '#b9684a', '#4f8a5b', '#55597a', '#2f8f86', '#bdb5a7', ...CLOTH] as const;
const POT = ['#b9684a', '#e9e4d8', '#55597a', '#c9a24a', '#3f6f9a', '#8a6f5a', '#3a3d52'] as const;
/**
 * 가전의 몸통 색(냉장고 · 복합기 · 정수기): 흰색 · 은색 · 먹색과 옅은 색 몇 가지. 가전과 위생 도기는 통째로 물들이지 않는다 —
 * 고른 색은 몸통(문짝 · 도기)에만 들어가고 손잡이 · 유리 · 수전 · 조리대 상판 같은 쇠와 돌은 제 색 그대로다(render/officeFurnitureMesh.ts).
 */
const APPLIANCE = ['#e9e6df', '#c9ccd4', '#8f93a6', '#3a3d52', '#d9cfa8', '#b9c7c0', '#c98f86', '#6f8fb0'] as const;
/** 쇠로 된 것(쓰레기통 · 재떨이 · 야외 테이블): 쇠 색과 칠한 색. */
const METAL = ['#8f93a6', '#c9ccd4', '#55597a', '#3a3d52', '#4f8a5b', '#3f6f9a', '#b9684a', '#c9a24a'] as const;
/** 조리대 · 서랍장의 몸통: 수납장과 같은 나무 톤. */
const COUNTER = ['#d8b98f', '#e9e4d8', '#8a6f5a', '#c49a6c', '#a9744f', '#6b4a36', '#55597a', '#3a3d52'] as const;

/** 책상의 모니터 수. 옵션이 없던 때의 책상은 모니터가 하나였다 — base 는 1 이다. */
const SCREENS: OfficeFurnitureOption = {
  key: 'screens', name: '모니터', base: 1,
  choices: [{ value: 0, name: '없음' }, { value: 1, name: '하나' }, { value: 2, name: '둘' }, { value: 3, name: '셋' }],
};

export const OFFICE_FURNITURE: Readonly<Record<string, OfficeFurnitureTemplate>> = {
  // ─── 사무 ───
  desk: { kind: 'desk', name: '책상', group: 'work', w: 2, d: 1, solid: 'full', colors: WOOD, options: [SCREENS], top: { y: 0.77, w: 1.92, d: 0.94 } },
  chair: { kind: 'chair', name: '의자', group: 'work', w: 1, d: 1, solid: 0.3, seat: true, colors: ['#55597a', '#7a70d8', '#b9684a', '#2f8f86', '#4f8a5b', '#bdb5a7', ...CLOTH] },
  drawer: { kind: 'drawer', name: '서랍장', group: 'work', w: 1, d: 1, solid: 'full', colors: COUNTER, top: { y: 0.62, w: 0.86, d: 0.84 } },
  shelf: { kind: 'shelf', name: '책장', group: 'work', w: 2, d: 1, solid: 'full', colors: ['#7d6858', '#d8b98f', '#55597a', '#e9e4d8', '#c49a6c', '#a9744f', '#6b4a36', '#3a3d52'] },
  cabinet: { kind: 'cabinet', name: '수납장', group: 'work', w: 2, d: 1, solid: 'full', colors: COUNTER },
  partition: { kind: 'partition', name: '칸막이', group: 'work', w: 2, d: 1, solid: 'thin', colors: ['#bdb5a7', '#7a70d8', '#4b4a6a', '#2f8f86', '#4f8a5b', '#b9684a', ...CLOTH] },
  printer: { kind: 'printer', name: '복합기', group: 'work', w: 1, d: 1, solid: 'full', colors: APPLIANCE },
  // ─── 휴게 ───
  sofa: { kind: 'sofa', name: '소파', group: 'rest', w: 3, d: 1, solid: 'full', rest: { spots: [[-0.9, 0.1], [0, 0.1], [0.9, 0.1]], face: 'front' }, colors: SOFA },
  sofa2: { kind: 'sofa2', name: '2인 소파', group: 'rest', w: 2, d: 1, solid: 'full', rest: { spots: [[-0.45, 0.1], [0.45, 0.1]], face: 'front' }, colors: SOFA },
  armchair: { kind: 'armchair', name: '1인 소파', group: 'rest', w: 1, d: 1, solid: 'full', rest: { spots: [[0, 0.1]], face: 'front' }, colors: SOFA },
  stool: { kind: 'stool', name: '스툴', group: 'rest', w: 1, d: 1, solid: 0.22, seat: true, rest: { spots: [[0, 0]], face: 'keep' }, colors: ['#b9684a', '#55597a', '#7a70d8', '#2f8f86', '#4f8a5b', '#bdb5a7', ...CLOTH] },
  table: { kind: 'table', name: '탁자', group: 'rest', w: 1, d: 1, solid: 0.45, colors: WOOD, top: { y: 0.42, w: 0.9, d: 0.9 } },
  lowtable: { kind: 'lowtable', name: '낮은 탁자', group: 'rest', w: 2, d: 1, solid: 'full', colors: WOOD, top: { y: 0.36, w: 1.7, d: 0.7 } },
  bartable: { kind: 'bartable', name: '바 테이블', group: 'rest', w: 2, d: 1, solid: 'full', colors: WOOD, top: { y: 1.04, w: 1.9, d: 0.6 } },
  plant: { kind: 'plant', name: '화분', group: 'rest', w: 1, d: 1, solid: 0.3, upright: true, colors: POT },
  // 러그는 그림이 고른 색보다 어둡게 깔린다(바닥 장식이라). 견본은 그만큼 눌러 둔 색이다.
  rug: { kind: 'rug', name: '러그', group: 'rest', w: 4, d: 4, solid: null, colors: ['#4b4a6a', '#7b5a4a', '#3c6f49', '#55597a', '#34597a', '#2b7069', '#8a6a2f', '#8f4a3c', '#84485a', '#a89f90'] },
  // ─── 탕비 ─── 색은 몸통이나 아래 장에만 들어간다.
  fridge: { kind: 'fridge', name: '냉장고', group: 'pantry', w: 1, d: 1, solid: 'full', colors: APPLIANCE },
  showcase: { kind: 'showcase', name: '음료 냉장고', group: 'pantry', w: 1, d: 1, solid: 'full', colors: ['#3a3d52', '#e9e6df', '#c9ccd4', '#a8453c', '#3f6f9a', '#4f8a5b', '#c9a24a', '#8f93a6'] },
  sink: { kind: 'sink', name: '싱크대', group: 'pantry', w: 2, d: 1, solid: 'full', colors: COUNTER },
  microwave: { kind: 'microwave', name: '전자레인지', group: 'pantry', w: 1, d: 1, solid: 'full', colors: COUNTER },
  coffee: { kind: 'coffee', name: '커피 머신', group: 'pantry', w: 1, d: 1, solid: 'full', colors: COUNTER },
  water: { kind: 'water', name: '정수기', group: 'pantry', w: 1, d: 1, solid: 0.3, colors: APPLIANCE },
  bin: { kind: 'bin', name: '쓰레기통', group: 'pantry', w: 1, d: 1, solid: 0.22, colors: METAL },
  // ─── 화장실 ───
  toilet: { kind: 'toilet', name: '변기', group: 'toilet', w: 1, d: 1, solid: 'full', rest: { spots: [[0, 0.1]], face: 'front' }, colors: ['#e9e6df', '#d9d3c7', '#c3cbdc', '#b9c7c0', '#e2c9c0', '#d9cfa8', '#8f93a6', '#3a3d52'] },
  washbasin: { kind: 'washbasin', name: '세면대', group: 'toilet', w: 1, d: 1, solid: 'full', colors: ['#e9e4d8', '#d8b98f', '#8a6f5a', '#c49a6c', '#a9744f', '#6b4a36', '#55597a', '#3a3d52'] },
  // ─── 야외(테라스 · 흡연장) ───
  bench: { kind: 'bench', name: '벤치', group: 'outdoor', w: 2, d: 1, solid: 'full', rest: { spots: [[-0.45, 0.08], [0.45, 0.08]], face: 'front' }, colors: ['#a9744f', '#c49a6c', '#d8b98f', '#6b4a36', '#8a6f5a', '#e9e4d8', '#55597a', '#3a3d52'] },
  patiotable: { kind: 'patiotable', name: '야외 테이블', group: 'outdoor', w: 1, d: 1, solid: 0.42, colors: METAL, top: { y: 0.73, w: 0.6, d: 0.6 } },
  // 파라솔은 기둥만 길을 막는다. 지붕은 머리 위에 있어 그 아래를 지나다닌다(옆 칸의 탁자 · 벤치 위로 드리운다).
  parasol: { kind: 'parasol', name: '파라솔', group: 'outdoor', w: 1, d: 1, solid: 0.12, colors: ['#b9684a', '#3f6f9a', '#4f8a5b', '#c9a24a', '#e9e4d8', '#7a70d8', '#b25a6e', '#2f8f86', '#55597a', '#3a3d52'] },
  ashtray: { kind: 'ashtray', name: '재떨이', group: 'outdoor', w: 1, d: 1, solid: 0.14, colors: METAL },
  tree: { kind: 'tree', name: '큰 화분', group: 'outdoor', w: 1, d: 1, solid: 0.3, upright: true, colors: POT },
};

// 사무실 미리보기의 가구. 기존 카탈로그는 그대로 두고 배치·회전·복제·착석은 같은 규칙을 따른다.
export const OFFICE_ACTIVITY_GROUPS = [
  { key: 'play', name: '운동 · 장난' }, { key: 'meeting', name: '회의실' }, { key: 'cat', name: '고양이' },
] as const;
export const OFFICE_ACTIVITY_FURNITURE: Readonly<Record<string, OfficeFurnitureTemplate>> = {
  aquarium: { kind: 'aquarium', name: '사무실 수족관', group: 'play', w: 2, d: 1, solid: 'full', colors: COUNTER },
  treadmill: { kind: 'treadmill', name: '러닝머신', group: 'play', w: 1, d: 2, solid: 'full', colors: ['#3ca59c', ...METAL] },
  benchpress: { kind: 'benchpress', name: '벤치프레스', group: 'play', w: 2, d: 2, solid: 'full', colors: ['#bc5055', ...SOFA] },
  siren: { kind: 'siren', name: '빨간 사이렌', group: 'play', w: 1, d: 1, solid: 0.25, colors: ['#394259', ...METAL] },
  gameboard: { kind:'gameboard', name:'보드게임 테이블', group:'play', w:3, d:3, solid:'full', colors:['#236d65','#685597','#9d443d','#26517b'],rest:{spots:[[-.56,1.15],[.56,-1.15],[1.15,0],[-1.15,0],[.56,1.15],[-.56,-1.15]],face:'keep'} },
  meetingtable: { kind: 'meetingtable', name: '회의 테이블', group: 'meeting', w: 3, d: 2, solid: 'full', colors: WOOD, top: { y: 0.77, w: 2.72, d: 1.6 } },
  meetingchair: { kind: 'meetingchair', name: '회의 의자', group: 'meeting', w: 1, d: 1, solid: 0.28, colors: ['#49767d', ...SOFA], rest: { spots: [[0, 0.05]], face: 'front' } },
  monitor: { kind: 'monitor', name: '모니터', group: 'meeting', w: 1, d: 1, solid: 0.3, colors: ['#34394b', ...METAL],
    options: [{ key: 'display', name: '화면', base: 0, choices: [{ value: 0, name: '문서' }, { value: 1, name: '코드' }, { value: 2, name: '그래프' }] }] },
  // 고양이의 가구(v1.193.0): 고양이들이 올라앉는 자리는 cat/catLand.ts, 그리는 법은 cat/art/catFurniture.ts. 색은 한솔이 고른 그대로다.
  cattower: { kind: 'cattower', name: '밧줄 캣타워', group: 'cat', w: 2, d: 1, solid: 'full', colors: ['#dccdb4', '#8f93a6', '#7a70d8', '#5a8f68'] },
  catbed: { kind: 'catbed', name: '도넛 방석', group: 'cat', w: 1, d: 1, solid: 0.42, colors: ['#c9604c', '#e4d9c6', '#7a70d8'] },
};

/** 색의 밝기(0~1). */
function tintLuma(hex: string): number {
  const n = /^#[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** 이보다 어두운 색은 그릴 때 조금 올린다(OFFICE_TINT_FLOOR). 견본의 색은 모두 이보다 밝다. */
export const OFFICE_TINT_FLOOR = 0.2;
/** 검정을 그릴 때의 밝기. 여기서 OFFICE_TINT_FLOOR 까지 곧게 이어진다: 더 어둡게 고른 색은 더 어둡게 그려진다. */
const OFFICE_TINT_BLACK = 0.16;

/**
 * 가구를 그릴 때 쓰는 색. 가구의 옆면 · 앞면은 고른 색을 어둡게 해서 만드는데, 아주 어두운 색(검정에 가까운 색)은 더 어두워질
 * 데가 없어 면이 한 덩어리로 뭉친다. 그런 색만 흰색 쪽으로 조금 올려 그린다 — 윗면 · 앞면 · 옆면이 갈리고, 여전히 검게 보인다.
 * 저장하는 색(tint)은 고른 그대로다. 밝기가 OFFICE_TINT_FLOOR 이상이면 받은 색을 그대로 돌려준다(견본은 모두 그렇다).
 */
export function officeFurnitureInk(hex: string): string {
  const luma = tintLuma(hex);
  if (luma >= OFFICE_TINT_FLOOR) return hex;
  // 그릴 밝기: 검정은 OFFICE_TINT_BLACK, 문턱에서는 제 밝기(이어진다). 그 밝기가 되도록 흰색을 섞는다.
  const target = OFFICE_TINT_BLACK + luma * (1 - OFFICE_TINT_BLACK / OFFICE_TINT_FLOOR);
  const k = (target - luma) / (1 - luma), n = /^#[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  const lift = (v: number) => Math.round(v + (255 - v) * k);
  return '#' + ((1 << 24) | (lift(n >> 16) << 16) | (lift((n >> 8) & 255) << 8) | lift(n & 255)).toString(16).slice(1);
}

/** 이보다 밝은 색은 더 밝아질 데가 거의 없다(OFFICE_TINT_CEIL). 견본의 색은 모두 이보다 어둡다. */
export const OFFICE_TINT_CEIL = 0.92;

/**
 * 고른 색보다 '조금 밝은 면'의 색(소파의 등받이 윗면, 칸막이의 윗면). 흰색에 가까운 색은 더 밝아질 데가 없어 그 면이 옆의 면과
 * 붙어 보인다: 그럴 때는 반만큼 어둡게 내어 면을 가른다. 밝기가 OFFICE_TINT_CEIL 이하면 예전 그대로 밝게 낸다.
 */
export function officeFurnitureRaise(hex: string, k: number): string {
  return tintLuma(hex) > OFFICE_TINT_CEIL ? officeShade(hex, -k / 2) : officeShade(hex, k);
}

/** 꾸미기 목록에 보이는 순서(묶음마다 이어서). */
export const OFFICE_FURNITURE_KINDS: readonly string[] = [
  'desk', 'chair', 'drawer', 'shelf', 'cabinet', 'partition', 'printer',
  'sofa', 'sofa2', 'armchair', 'stool', 'table', 'lowtable', 'bartable', 'plant', 'rug',
  'fridge', 'showcase', 'sink', 'microwave', 'coffee', 'water', 'bin',
  'toilet', 'washbasin',
  'bench', 'patiotable', 'parasol', 'ashtray', 'tree',
];

/** 손님이 그린 그림의 열쇠 `<사람>/<그림 id>`(v1.164.0 — domain/officeGuestDeco.ts). */
const GUEST_ART_KEY = /^[^/]{1,200}\/(art-[sf][12][12]-[1-9][0-9]{0,5})$/;
/** 직접 그린 그림의 열쇠(사무실의 그림 id 또는 손님 그림의 열쇠)에서 그림 id 를 읽는다. 손님 그림의 열쇠가 아니면 받은 그대로다. */
export function officeArtOfKey(key: string): string {
  return GUEST_ART_KEY.exec(key)?.[1] ?? key;
}

/** 직접 그린 그림의 템플릿. 종류·크기마다 하나씩 만들어 두고 돌려 쓴다(여덟 가지뿐이다). 고를 색은 없다. */
const ART_TEMPLATES = new Map<string, OfficeFurnitureTemplate>();
function officeArtFurniture(id: string): OfficeFurnitureTemplate | null {
  const shape = officeArtShape(officeArtOfKey(id));
  if (!shape) return null;
  const key = `${shape.kind}${shape.tw}${shape.th}`;
  let template = ART_TEMPLATES.get(key);
  if (!template) {
    template = shape.kind === 'stand'
      ? { kind: 'art', name: '세운 그림', w: shape.tw, d: 1, solid: 'slim', upright: true, colors: [] }
      : { kind: 'art', name: '바닥 그림', w: shape.tw, d: shape.th, solid: null, colors: [] };
    ART_TEMPLATES.set(key, template);
  }
  return template;
}

/** 종류 이름으로 템플릿을 찾는다. 직접 그린 그림의 id 도 받는다. 모르는 이름('toString' 같은 물려받은 이름 포함)이면 null. */
export function officeFurniture(kind: unknown): OfficeFurnitureTemplate | null {
  if (typeof kind !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(OFFICE_ACTIVITY_FURNITURE, kind)) return OFFICE_ACTIVITY_FURNITURE[kind];
  return Object.prototype.hasOwnProperty.call(OFFICE_FURNITURE, kind) ? OFFICE_FURNITURE[kind] : officeArtFurniture(kind);
}

type PlacedProp = Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>;

// ─── 책상 모니터의 자리 ───

/** 책상 템플릿 좌표(가운데가 원점, +z 앞)에서 모니터 화면의 앞면. 치수는 render/officeFurnitureMesh.ts 의 책상과 같다(테스트가 지어진 상자와 견준다). */
export const OFFICE_SCREEN_FACE_Z = -0.275;

/** 모니터 화면들의 네모(x 는 가운데, y 는 아랫변). 낙서 · 쪽지 · 휴가 팻말이 모두 이것으로 자리를 잡는다. */
export function officeScreenSpots(screens: number): readonly { x: number; y: number; w: number; h: number }[] {
  if (screens <= 0) return [];
  if (screens === 1) return [{ x: 0, y: 0.95, w: 0.86, h: 0.52 }];
  if (screens === 2) return [-0.45, 0.45].map((x) => ({ x, y: 0.95, w: 0.86, h: 0.52 }));
  return [-0.62, 0, 0.62].map((x) => ({ x, y: 0.95, w: 0.6, h: 0.44 }));
}

/** 낙서를 거는 화면의 차례(하나 · 둘이면 첫째, 셋이면 가운데). 모니터가 없으면 null. */
export const officeDoodleScreen = (screens: number): number | null => (screens <= 0 ? null : screens >= 3 ? 1 : 0);

// ─── 모양 옵션 ───

/** 그 가구가 받는 옵션 하나. 없으면 null. */
export function officeFurnitureOption(kind: unknown, key: string): OfficeFurnitureOption | null {
  return officeFurniture(kind)?.options?.find((option) => option.key === key) ?? null;
}

/**
 * 가구의 옵션 값. look 칸에 그 가구가 고를 수 있는 값이 적혀 있으면 그 값, 아니면 base(옵션이 생기기 전의 모습).
 * 그 가구에 없는 옵션이면 0.
 */
export function officePropOption(prop: Pick<OfficeProp, 'kind' | 'look'>, key: string): number {
  const option = officeFurnitureOption(prop.kind, key);
  if (!option) return 0;
  const picked = prop.look && Object.prototype.hasOwnProperty.call(prop.look, key) ? prop.look[key] : undefined;
  return picked !== undefined && option.choices.some((choice) => choice.value === picked) ? picked : option.base;
}

/**
 * 옵션 하나를 고른 뒤의 look 칸. base 와 같은 값은 적지 않고, 남는 것이 없으면 undefined(칸 자체를 두지 않는다).
 * 그 가구가 받지 않는 옵션이나 고를 수 없는 값이면 받은 look 을 그대로 돌려준다. 이름은 가나다순으로 적는다(읽기 규칙과 같게).
 * 이 버전이 모르는 다른 옵션은 건드리지 않고 남긴다.
 */
export function officeLookWith(kind: string, look: OfficeProp['look'], key: string, value: number): OfficeProp['look'] {
  const option = officeFurnitureOption(kind, key);
  if (!option || !Number.isInteger(value) || value < 0 || value > OFFICE_MAX_LOOK_VALUE || !option.choices.some((choice) => choice.value === value)) return look;
  const names = new Set(Object.keys(look ?? {}));
  if (value === option.base) names.delete(key); else names.add(key);
  if (names.size === 0) return undefined;
  const next: Record<string, number> = {};
  for (const name of [...names].sort()) next[name] = name === key ? value : (look as Record<string, number>)[name];
  return next;
}

// ─── 돌린 가구의 자리 ───

/** 가구의 앞(+z)이 돌린 횟수별로 보는 쪽. 한 번 돌리면 동쪽이다. */
export const OFFICE_FRONT_FACES: readonly OfficeFacing[] = ['D', 'R', 'U', 'L'];

/**
 * 템플릿 좌표(자리의 가운데가 원점, +x 오른쪽, +z 앞)의 한 점이 바닥의 어디인지. 돌린 횟수를 반영한다 — 그리는 쪽
 * (render/officeFurnitureMesh.ts 의 group.rotation.y)과 같은 방향이다. 모르는 종류면 null.
 */
export function officePropPoint(prop: PlacedProp, localX: number, localZ: number): { x: number; z: number } | null {
  const rect = officePropRect(prop);
  if (!rect) return null;
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const turned = officeFurniture(prop.kind)?.upright ? 0 : prop.rot;
  if (turned === 1) return { x: cx + localZ, z: cz - localX };
  if (turned === 2) return { x: cx - localX, z: cz - localZ };
  if (turned === 3) return { x: cx - localZ, z: cz + localX };
  return { x: cx + localX, z: cz + localZ };
}

/** 가구의 윗면: 높이와, 바닥 좌표로 본 네모(돌린 것까지 반영), 가구의 앞이 보는 쪽. */
export interface OfficePropTop extends OfficeSolid { y: number; front: OfficeFacing }

/**
 * 물건을 올려 둘 수 있는 윗면(책상 · 탁자 · 서랍장). 책상을 돌리면 네모도 같이 돈다(2×1 책상을 한 번 돌리면 세로로 긴 윗면).
 * 윗면이 없는 가구나 모르는 종류면 null. 책상의 모니터는 윗면의 뒤쪽(템플릿 좌표 z −0.42 ~ −0.2)에 서고 키보드는 가운데 앞
 * (z 0.06 ~ 0.22)에 놓인다 — 소품을 얹을 때는 officePropPoint 로 템플릿 좌표의 자리를 바닥 좌표로 바꾼다.
 */
export function officePropTop(prop: PlacedProp): OfficePropTop | null {
  const top = officeFurniture(prop.kind)?.top;
  const a = top ? officePropPoint(prop, -top.w / 2, -top.d / 2) : null, b = top ? officePropPoint(prop, top.w / 2, top.d / 2) : null;
  if (!top || !a || !b) return null;
  return { y: top.y, x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), front: OFFICE_FRONT_FACES[prop.rot] };
}

/** 가구의 색. 고른 색이 없으면 템플릿의 첫 색. */
export function officePropTint(prop: Pick<OfficeProp, 'kind' | 'tint'>): string {
  return prop.tint ?? officeFurniture(prop.kind)?.colors[0] ?? '#8a8c9a';
}

/** 돌린 횟수를 반영한 차지하는 칸. 홀수 번 돌리면 가로와 세로가 바뀐다(2×1 ↔ 1×2). 모르는 종류면 null. */
export function officePropSize(prop: Pick<OfficeProp, 'kind' | 'rot'>): { w: number; d: number } | null {
  const template = officeFurniture(prop.kind);
  if (!template) return null;
  return prop.rot % 2 ? { w: template.d, d: template.w } : { w: template.w, d: template.d };
}

/** 차지하는 네모(칸 단위). 모르는 종류면 null. */
export function officePropRect(prop: PlacedProp): OfficeSolid | null {
  const size = officePropSize(prop);
  return size ? { x0: prop.x, z0: prop.z, x1: prop.x + size.w, z1: prop.z + size.d } : null;
}

/** 길을 막는 네모. 러그와 모르는 종류는 null(막지 않는다). */
export function officePropSolid(prop: PlacedProp): OfficeSolid | null {
  const template = officeFurniture(prop.kind), rect = officePropRect(prop);
  if (!template || !rect || template.solid === null) return null;
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  if (template.solid === 'full') return { x0: rect.x0 + 0.02, z0: rect.z0 + 0.02, x1: rect.x1 - 0.02, z1: rect.z1 - 0.02 };
  if (template.solid === 'thin') {
    return prop.rot % 2
      ? { x0: cx - 0.1, z0: rect.z0 + 0.02, x1: cx + 0.1, z1: rect.z1 - 0.02 }
      : { x0: rect.x0 + 0.02, z0: cz - 0.1, x1: rect.x1 - 0.02, z1: cz + 0.1 };
  }
  if (template.solid === 'slim') {
    // 같은 형식으로 저장한 3D 가구를 돌리면 길을 막는 방향도 함께 바꾼다.
    const half = Math.max(0.3, template.w / 2 - 0.2);
    return prop.rot % 2
      ? { x0: cx - 0.2, z0: cz - half, x1: cx + 0.2, z1: cz + half }
      : { x0: cx - half, z0: cz - 0.2, x1: cx + half, z1: cz + 0.2 };
  }
  return { x0: cx - template.solid, z0: cz - template.solid, x1: cx + template.solid, z1: cz + template.solid };
}

/** 가구 목록 → 칸 지도에 넘길 '길을 막는 네모' 목록(buildOfficeGrid 의 solids). */
export function officeFurnitureSolids(props: readonly PlacedProp[]): OfficeSolid[] {
  const solids: OfficeSolid[] = [];
  for (const prop of props) {
    const solid = officePropSolid(prop);
    if (solid) solids.push(solid);
  }
  return solids;
}

/** 의자를 돌린 횟수별로 앉은 사람이 보는 쪽. 돌리지 않은 의자는 등받이가 남쪽이라 북쪽(책상 쪽)을 본다. */
export const OFFICE_SEAT_FACES: readonly OfficeFacing[] = ['U', 'L', 'D', 'R'];

export interface OfficeSeat {
  /** 자리의 id. 한 자리짜리 가구(의자 · 스툴 · 1인 소파)는 가구 id 그대로, 여러 자리(소파 · 벤치)는 `가구 id#번호`(1부터). */
  id: string;
  /** 앉는 자리. */
  x: number;
  z: number;
  /** 앉은 사람이 보는 쪽. 없으면(스툴) 앉기 전에 보던 쪽 그대로다. */
  face?: OfficeFacing;
  /** 누구나 F 로 앉는 자리(소파 · 스툴 · 벤치). 없으면 의자다 — 내 자리로 정한 것만 앉는다. */
  open?: true;
}

/**
 * 가구 목록에서 앉을 수 있는 자리들. 의자는 가운데 한 자리(예전 그대로), 소파 · 벤치는 자리 수만큼, 스툴은 한 자리.
 * 내 자리로 정할 수 있는 것은 템플릿의 seat(의자 · 스툴)뿐이다 — 그 자리의 id 는 가구 id 와 같다.
 */
export function officeSeats(props: readonly OfficeProp[]): OfficeSeat[] {
  const seats: OfficeSeat[] = [];
  for (const prop of props) {
    const template = officeFurniture(prop.kind), rect = officePropRect(prop);
    if (!template || !rect) continue;
    const rest = template.rest;
    if (rest) {
      rest.spots.forEach(([localX, localZ], index) => {
        const at = officePropPoint(prop, localX, localZ);
        if (!at) return;
        const seat: OfficeSeat = { id: rest.spots.length > 1 ? `${prop.id}#${index + 1}` : prop.id, x: at.x, z: at.z };
        if (prop.kind === 'gameboard') seat.face = OFFICE_FRONT_FACES[([2,0,3,1,2,0][index]+prop.rot)%4];
        if (rest.face === 'front') seat.face = OFFICE_FRONT_FACES[prop.rot];
        seat.open = true;
        seats.push(seat);
      });
    } else if (template.seat) {
      seats.push({ id: prop.id, x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, face: OFFICE_SEAT_FACES[prop.rot] });
    }
  }
  return seats;
}

/** 서 있는 자리에서 닿는 '누구나 앉는 자리' 가운데 가장 가까운 것. skip 은 빼고 본다(이미 누가 앉은 자리 — 2단계). 없으면 null. */
export function officeNearestOpenSeat(seats: readonly OfficeSeat[], x: number, z: number, reach: number, skip?: (seat: OfficeSeat) => boolean): OfficeSeat | null {
  let best: OfficeSeat | null = null, bestD = reach;
  for (const seat of seats) {
    if (!seat.open || skip?.(seat)) continue;
    const d = Math.hypot(seat.x - x, seat.z - z);
    if (d < bestD) { best = seat; bestD = d; }
  }
  return best;
}
