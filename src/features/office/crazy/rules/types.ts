/**
 * 미친놈들 아케이드 — 판의 모양. 규칙(rules/) · 연습 상대(bots/) · 화면(render/ · ui/)이 모두 이 모양 하나를 본다.
 *
 * 판(CrazyMatch)은 JSON 으로 그대로 오갈 수 있는 값만 가진다. 시각은 모두 틱(1/60초)이고, 자리는 칸의 가운데가 정수다
 * (가로 0~w-1, 세로 0~h-1). 화면 · 시계 · 밖의 무작위를 모르므로 같은 씨앗과 같은 입력이면 언제나 같은 판이 된다 — 나중에 인터넷으로
 * 같이 하게 되면 이 성질 위에 얹는다(설계 §9).
 */

/**
 * 칸 번호를 매기는 폭과 높이 = 가장 큰 맵의 크기. 맵마다의 크기는 CrazyMatch 의 w · h 이고, 작은 맵은 왼쪽 위에 놓여 그 바깥이 모두
 * 막힌 칸이다. 그래서 걷기 · 줄기 · 던지기는 맵의 크기를 따로 묻지 않아도 판 밖으로 나가지 않는다.
 */
export const CRAZY_W = 23;
export const CRAZY_H = 17;
export const CRAZY_CELLS = CRAZY_W * CRAZY_H;
/** 맵의 크기(칸). 둘 다 홀수다. */
export interface CrazySize { w: number; h: number }
/** 1초의 틱 수. */
export const CRAZY_TPS = 60;
export const cellOf = (x: number, z: number): number => x + z * CRAZY_W;
export const inCrazy = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < CRAZY_W && z < CRAZY_H;

/** 방향: 없음 · 위 · 아래 · 왼쪽 · 오른쪽. */
export type CrazyDir = 0 | 1 | 2 | 3 | 4;
export const CRAZY_STEP: readonly (readonly [number, number])[] = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]];

/**
 * 한 사람의 입력: 지금 누르고 있는가만 담는다(막 눌렀는지는 규칙이 앞 틱과 견줘 안다). alt 는 함께 누르고 있는 앞의 방향이다 —
 * dir 이 막혔을 때 그쪽으로 걸어, 꺾을 방향을 미리 누르고 있어도 멈추지 않는다.
 */
export interface CrazyInput {
  dir: CrazyDir;
  alt: CrazyDir;
  drop: boolean;
  toss: boolean;
  use: boolean;
}

/** 블록: 없음 · 택배 상자(부서짐) · 바퀴 달린 서랍장(부서지고 밀림) · 막힌 것 · 응가. */
export type CrazyBlock = 0 | 1 | 2 | 3 | 4;
export const BLOCK = { none: 0, box: 1, drawer: 2, wall: 3, poop: 4 } as const;
/** 아이템: 없음 · 비커 · 고구마 · 응가 · 슬리퍼 · 명훈카와 · 해적 명훈카와. */
export type CrazyItem = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const ITEM = { none: 0, beaker: 1, potato: 2, poop: 3, slipper: 4, mh: 5, pirate: 6 } as const;
/** 바닥에 붙은 것: 없음 · 벨트(위 · 아래 · 왼쪽 · 오른쪽 — 방향과 같은 번호) · 덤불 · 변기 · 보물칸. 맵마다 정해져 있고 바뀌지 않는다. */
export const FLOOR = { none: 0, up: 1, down: 2, left: 3, right: 4, bush: 5, toilet: 6, treasure: 7 } as const;
/** 그 바닥이 벨트이면 실어 가는 방향, 아니면 0. */
export const beltOf = (floor: number): CrazyDir => (floor >= FLOOR.up && floor <= FLOOR.right ? (floor as CrazyDir) : 0);
/** 방귀의 종류: 없음 · 풍선 줄기 · 응가 가스 · 조여 온 방귀 · 창문 방구. */
export const GAS = { none: 0, jet: 1, poop: 2, close: 3, puff: 4 } as const;

export type CrazyMode = 'solo' | 'team';
export type CrazyMapId = 'office' | 'store' | 'terrace' | 'town' | 'belt' | 'toilet' | 'ship' | 'camp' | 'roof';
/** 비상용(장착): 없음 · 방향제 · 마스크 · 응가 2개. */
export type CrazyKit = 'none' | 'spray' | 'mask' | 'poop';

/** 조절판에서 바꾸는 값. 시간은 초, 속도는 초당 칸. */
export interface CrazyTune {
  fuse: number;
  jet: number;
  trap: number;
  saved: number;
  lost: number;
  push: number;
  walk: number;
  slipper: number;
  mh: number;
  pirate: number;
  trapped: number;
  itemChance: number;
  /** 응가: 떨어진 뒤 냄새가 나기까지 부글거리는 시간 · 가운데부터 끝까지 번지는 시간 · 나기 시작한 뒤로 머무는 시간. */
  poopStew: number;
  poopCreep: number;
  poopGas: number;
  /** 판이 시작되고 이만큼은 응가를 던질 수 없다(막힌 시작 구석에 바로 던지면 피할 길이 없다). */
  poopFrom: number;
  closeAt: number;
  closeGap: number;
  puffs: boolean;
  puffGap: number;
}

export interface CrazyBalloon {
  id: number;
  owner: number;
  x: number;
  z: number;
  /** 놓은 틱과 터질 틱. 놓을 때 정하고 조절판을 바꿔도 그대로다. */
  from: number;
  at: number;
  reach: number;
  /** 지나갈 수 있는 사람(자리 번호의 비트). 놓을 때 그 칸에 몸이 걸쳐 있던 사람이 완전히 벗어날 때까지다. */
  pass: number;
  /** 굴러가는 방향(차이면). 0 이면 벨트 · 변기 위에서만 움직인다. */
  roll: CrazyDir;
  /** 다음 칸으로 넘어갈 수 있는 틱(rules/floor.ts). 풍선은 늘 칸 하나에 있고, 화면만 그 사이를 이어 그린다. */
  hop: number;
  /** 변기로 한 번 내려왔는지. 두 번 내려가지는 않는다. */
  flushed?: boolean;
}

/** 터진 줄기 하나: 가운데와 네 방향(위 · 아래 · 왼쪽 · 오른쪽)의 길이. */
export interface CrazyJet {
  id: number;
  owner: number;
  x: number;
  z: number;
  arms: [number, number, number, number];
  from: number;
  until: number;
}

/** 떨어진 응가: stink 까지 부글거리다가 spread 틱에 걸쳐 5×5 로 냄새가 번지고(rules/gas.ts 의 eachStink), until 뒤에는 굳은 블록이다. */
export interface CrazyPoop {
  id: number;
  owner: number;
  x: number;
  z: number;
  /** 떨어진 틱. 아래 셋도 떨어질 때 정하고 조절판을 바꿔도 그대로다. */
  from: number;
  stink: number;
  spread: number;
  until: number;
  cracked: boolean;
  pass: number;
}

/** 날아가는 응가. */
export interface CrazyToss {
  id: number;
  owner: number;
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  from: number;
  at: number;
}

/** 창문 방구: warn 부터 줄이 깜빡이고 from~until 동안 아래로 len 칸. */
export interface CrazyPuff {
  id: number;
  owner: number;
  x: number;
  warn: number;
  from: number;
  until: number;
  len: number;
}

export interface CrazyTally {
  /** 남(적)을 가둔 수 · 내 방귀에 내가 갇힌 수 · 구한 수. */
  caught: number;
  self: number;
  saved: number;
}

export interface CrazyPlayer {
  seat: number;
  /** 팀 번호. 개인전이면 자리 번호와 같다(모두가 적). */
  team: number;
  x: number;
  z: number;
  face: 1 | 2 | 3 | 4;
  moving: boolean;
  /** 걸은 거리(걷는 그림의 박자). */
  walked: number;
  state: 'on' | 'caught' | 'out';
  /** 이 틱 앞까지는 갇히지 않는다. */
  safeUntil: number;
  caughtAt: number;
  popAt: number;
  outAt: number;
  reach: number;
  cap: number;
  slippers: number;
  poops: number;
  ride: 0 | 1 | 2;
  kit: CrazyKit;
  /** 먹은 아이템(지면 몇 개가 흩어진다). */
  taken: number[];
  /** 풍선 키를 누른 것을 잠깐 기억한다(남은 틱). */
  want: number;
  /** 응가를 겨눈 틱. 0 이면 겨누지 않는다. */
  aim: number;
  /** 블록을 민 틱과 방향. */
  push: number;
  pushDir: CrazyDir;
  /** 솟아나고 아직 벗어나지 않은 변기의 칸. 없으면 -1. 벗어나야 다시 내려갈 수 있다. */
  flushed: number;
  /** 앞 틱의 입력. */
  held: CrazyInput;
  /** 진 뒤: 서 있는 창문의 번호와 다음에 뀔 수 있는 틱. */
  window: number;
  puffAt: number;
  tally: CrazyTally;
}

export interface CrazyOver {
  at: number;
  /** 이긴 팀 번호(개인전은 자리 번호). 비기면 -1. */
  winner: number;
}

export interface CrazyMatch extends CrazySize {
  tick: number;
  rng: number;
  nextId: number;
  mode: CrazyMode;
  map: CrazyMapId;
  tune: CrazyTune;
  blocks: number[];
  items: number[];
  balloons: CrazyBalloon[];
  jets: CrazyJet[];
  poops: CrazyPoop[];
  tosses: CrazyToss[];
  puffs: CrazyPuff[];
  /** 보물칸이 다시 차는 틱(보물칸이 있는 맵만 쓴다). */
  treasureAt: number;
  /** 조여 오기: 예고가 뜨면 시작 틱과 간격(틱)을 굳힌다. 그 전에는 null 이라 조절판을 따른다. */
  closing: { from: number; gap: number } | null;
  players: CrazyPlayer[];
  over: CrazyOver | null;
}

/** 이번 틱에 일어난 일. 화면 · 소리만 읽는다. */
export type CrazyEvent =
  | { t: 'push'; x: number; z: number; dir: CrazyDir; block: number }
  | { t: 'flush'; seat: number; x: number; z: number; toX: number; toZ: number }
  | { t: 'gulp'; id: number; x: number; z: number; toX: number; toZ: number }
  | { t: 'treasure'; x: number; z: number }
  | { t: 'drop'; seat: number; x: number; z: number }
  | { t: 'boom'; seat: number; x: number; z: number; reach: number; arms: [number, number, number, number] }
  | { t: 'break'; x: number; z: number; block: number; item: number }
  | { t: 'crack'; x: number; z: number }
  | { t: 'burn'; x: number; z: number; item: number }
  | { t: 'pick'; seat: number; x: number; z: number; item: number }
  | { t: 'caught'; seat: number; by: number; gas: number }
  | { t: 'saved'; seat: number; by: number }
  | { t: 'popped'; seat: number; by: number }
  | { t: 'ride-off'; seat: number; ride: number }
  | { t: 'mask'; seat: number }
  | { t: 'spray'; seat: number }
  | { t: 'scatter'; seat: number; cells: number[] }
  | { t: 'toss'; seat: number; fromX: number; fromZ: number; x: number; z: number }
  | { t: 'splat'; seat: number; x: number; z: number }
  | { t: 'stink'; x: number; z: number }
  | { t: 'harden'; x: number; z: number }
  | { t: 'close-warn'; ring: number }
  | { t: 'close'; ring: number }
  | { t: 'puff-warn'; seat: number; x: number }
  | { t: 'puff'; seat: number; x: number; len: number }
  | { t: 'over'; winner: number };
