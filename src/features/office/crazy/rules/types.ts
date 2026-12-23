/**
 * 미친놈들 아케이드 — 판의 모양. 규칙(rules/) · 연습 상대(bots/) · 화면(render/ · ui/)이 모두 이 모양 하나를 본다.
 *
 * 판(CrazyMatch)은 JSON 으로 그대로 오갈 수 있는 값만 가진다. 시각은 모두 틱(1/60초)이고, 자리는 칸의 가운데가 정수다
 * (가로 0~w-1, 세로 0~h-1). 화면 · 시계 · 밖의 무작위를 모르므로 같은 씨앗과 같은 입력이면 언제나 같은 판이 된다 — 인터넷으로 같이
 * 하는 판(online/)이 누른 키만 나누고 PC 마다 같은 판을 돌리는 것이 이 성질 덕분이다(설계 §9).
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
/**
 * 두 자리 사이 거리의 제곱. 규칙에서는 거듭제곱을 쓰지 않는다 — 엔진마다 끝자리가 다를 수 있는 셈이라, PC 마다 똑같은 판을
 * 돌려야 하는 인터넷 판(online/)이 갈릴 수 있다. 곱하기는 어디에서나 같다.
 */
export const farOf = (dx: number, dz: number): number => dx * dx + dz * dz;
/** 칸에서 그 자리까지 거리의 제곱. */
export const cellFar = (cell: number, x: number, z: number): number => farOf((cell % CRAZY_W) - x, Math.floor(cell / CRAZY_W) - z);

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

/** 블록: 없음 · 택배 상자(부서짐) · 바퀴 달린 서랍장(부서지고 밀림) · 막힌 것 · 응가 · 거대 명훈카와의 몸(줄기를 막지만 부서지지 않는다) · 철조망(사람과 풍선은 막고 방귀는 지나간다). */
export type CrazyBlock = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const BLOCK = { none: 0, box: 1, drawer: 2, wall: 3, poop: 4, boss: 5, fence: 6 } as const;
/** 방귀가 지나가는 칸인지. 사람이 설 수 있는 칸은 여전히 BLOCK.none 뿐이다. */
export const airy = (kind: number): boolean => kind === BLOCK.none || kind === BLOCK.fence;
/** 아이템: 없음 · 비커 · 고구마 · 응가 · 슬리퍼 · 명훈카와 · 해적 명훈카와 · 안전화 · 고무장갑 · 청양고추 · 콜라 · 썩은 달걀 · 바나나 껍질 · 약국 봉투 · 소리 없는 방귀. */
export type CrazyItem = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export const ITEM = {
  none: 0, beaker: 1, potato: 2, poop: 3, slipper: 4, mh: 5, pirate: 6, boot: 7, glove: 8, chili: 9, cola: 10, egg: 11, banana: 12, pharmacy: 13, hush: 14,
} as const;
/** 썩은 달걀의 골탕: 없음 · 방향키가 거꾸로 · 풍선이 저절로 줄줄 · 풍선이 안 나옴. */
export type CrazyCurse = 0 | 1 | 2 | 3;
export const CURSE = { none: 0, turn: 1, leak: 2, clog: 3 } as const;
/** 바닥에 붙은 것: 없음 · 벨트(위 · 아래 · 왼쪽 · 오른쪽 — 방향과 같은 번호) · 덤불 · 변기 · 보물칸. 맵마다 정해져 있고 바뀌지 않는다. */
export const FLOOR = { none: 0, up: 1, down: 2, left: 3, right: 4, bush: 5, toilet: 6, treasure: 7 } as const;
/** 그 바닥이 벨트이면 실어 가는 방향, 아니면 0. */
export const beltOf = (floor: number): CrazyDir => (floor >= FLOOR.up && floor <= FLOOR.right ? (floor as CrazyDir) : 0);
/** 방귀의 종류: 없음 · 풍선 줄기 · 응가 가스 · 조여 온 방귀 · 창문 방구 · 거대 명훈카와가 떨어지며 둘레에 퍼진 것. */
export const GAS = { none: 0, jet: 1, poop: 2, close: 3, puff: 4, slam: 5 } as const;

/** 개인전 · 팀전 · 재우기(다 같이 한 편이 되어 거대 명훈카와를 방귀로 재운다). */
export type CrazyMode = 'solo' | 'team' | 'boss';
/** 승패: 끝까지 버티기(목숨 count 개. 하나면 한 번에 끝이다) · 점수전(count 분 동안 몇 번이든 다시 나온다). */
export interface CrazyGoal { kind: 'lives' | 'time'; count: number }
export type CrazyMapId = 'office' | 'store' | 'terrace' | 'town' | 'belt' | 'toilet' | 'ship' | 'camp' | 'roof' | 'drill' | 'road' | 'beach' | 'chicken';
/** 비상용(장착): 없음 · 방향제 · 마스크 · 응가 2개 · 산데비스탄(잠깐 나만 그대로고 남들이 느려진다). */
export type CrazyKit = 'none' | 'spray' | 'mask' | 'poop' | 'sande';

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
  /** 상자에서 아이템이 나올 확률(0~1)과, 나온다면 무엇일지의 몫. 몫의 번호는 ITEM 이고 0번은 쓰지 않는다. */
  itemChance: number;
  weights: readonly number[];
  /**
   * 상자가 처음의 giftFrom(0~1)만큼만 남으면 giftGap 초마다 빈 칸에 아이템이 떨어진다. gifts 는 켜고 끄는 것이고, giftMore 는 가장 뒤처진
   * 사람 곁에 더 떨어지는 수(덤)다.
   */
  gifts: boolean;
  giftGap: number;
  giftFrom: number;
  giftMore: number;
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
  /** 소리 없는 방귀: 적에게는 바로 곁에서만 보인다. */
  hush?: boolean;
}

/** 집어 던져 날아가는 풍선. 그동안에는 판 위에 없고(떠난 칸이 ball 의 x · z 다), (x, z) 에 떨어진다. */
export interface CrazyLob {
  ball: CrazyBalloon;
  x: number;
  z: number;
  from: number;
  at: number;
}

/** 바닥에 놓인 바나나 껍질. pass 는 놓을 때 그 칸에 걸쳐 있어, 벗어날 때까지는 밟히지 않는 사람들이다. */
export interface CrazyPeel {
  id: number;
  owner: number;
  x: number;
  z: number;
  pass: number;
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
  /** 그 냄새가 거대 명훈카와를 이미 졸리게 했는지. 한 번만 한다. */
  lulled?: boolean;
}

/** 날아가는 응가. owner 가 -1 이면 거대 명훈카와가 뿌린 것이다. */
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

/** 거대 명훈카와: 몸은 3×3칸이고 (x, z) 가 그 가운데다. 떠 있는 동안에는 (x, z) 가 떨어질 자리이고 판 위에 몸이 없다. */
export interface CrazyBoss {
  /** 뛰어오를 때마다 새로 받는 번호(풍선 · 응가의 번호와 겹치지 않는다). */
  id: number;
  /** 성깔: 순한 맛 · 보통 맛 · 매운맛. */
  temper: 0 | 1 | 2;
  /** 앉아서 쉼 · 뛰어올라 떠 있음 · 힘주는 중(곧 응가를 뿌린다) · 껍질을 밟고 자빠짐 · 잠듦(끝). */
  act: 'sit' | 'leap' | 'strain' | 'flop' | 'sleep';
  x: number;
  z: number;
  /** 뛰어오른 자리. */
  fromX: number;
  fromZ: number;
  /** 지금 하는 일을 시작한 틱과 마칠 틱. 산데비스탄으로 느려지는 동안에는 둘이 함께 뒤로 밀린다. */
  from: number;
  until: number;
  /** 쉬지 않고 이어서 더 뛸 수. */
  hops: number;
  /** 지금까지 졸린 만큼과, 이만큼 졸리면 잠든다. */
  drowsy: number;
  full: number;
  /** 떨어지며 둘레에 퍼진 방귀. */
  slam: { x: number; z: number; from: number; until: number } | null;
}

/** 거대 명훈카와의 몸이 덮는 아홉 칸. */
export const bossCells = ({ x, z }: { x: number; z: number }): number[] => [-1, 0, 1].flatMap((dz) => [-1, 0, 1].map((dx) => cellOf(x + dx, z + dz)));

export interface CrazyTally {
  /** 남(적)을 가둔 수 · 내 방귀에 내가 갇힌 수 · 구한 수. */
  caught: number;
  self: number;
  saved: number;
  /** 터진 수 · 점수(점수전에서만 센다) · 거대 명훈카와를 졸리게 한 만큼. */
  fell: number;
  score: number;
  lulls: number;
}

export interface CrazyPlayer {
  seat: number;
  /** 팀 번호. 개인전이면 자리 번호와 같다(모두가 적). */
  team: number;
  /** 시작 자리의 번호(rules/maps.ts 의 spawns). 개인전의 색이기도 하다. */
  spot: number;
  x: number;
  z: number;
  face: 1 | 2 | 3 | 4;
  moving: boolean;
  /** 걸은 거리(걷는 그림의 박자). */
  walked: number;
  /** 판 위 · 갇힘 · 터져서 잠깐 떠남(다시 나온다) · 탈락. */
  state: 'on' | 'caught' | 'away' | 'out';
  /** 남은 목숨. 지금 쓰고 있는 것까지 센다. */
  lives: number;
  /** 이 틱 앞까지는 갇히지 않는다. */
  safeUntil: number;
  caughtAt: number;
  /** 가둔 방귀를 뀐 사람. 조여 온 방귀면 -1. */
  caughtBy: number;
  popAt: number;
  outAt: number;
  /** 떠나 있으면 다시 나올 틱. */
  backAt: number;
  reach: number;
  cap: number;
  slippers: number;
  /** 안전화(풍선을 찬다) · 고무장갑(내 풍선을 집어 던진다). */
  boot: boolean;
  glove: boolean;
  /** 손에 든 것(응가 · 바나나 껍질). 앞의 것부터 쓴다. */
  hand: number[];
  /** 적에게 안 보이게 놓을 풍선이 몇 개 남았는지. */
  hush: number;
  /** 이 틱 앞까지 콜라의 힘으로 달린다. */
  colaUntil: number;
  /** 이 틱 앞까지 산데비스탄을 켜고 있다: 켜지 않은 사람은 모두 느려진다. */
  sandeUntil: number;
  /** 썩은 달걀의 골탕과, 걸린 틱 · 풀리는 틱. */
  curse: CrazyCurse;
  curseFrom: number;
  curseUntil: number;
  /** 껍질을 밟고 미끄러지는 방향. 0 이면 제 발로 걷는다. */
  slide: CrazyDir;
  ride: 0 | 1 | 2;
  kit: CrazyKit;
  /** 몸에 밴 아이템(비커 · 고구마 · 슬리퍼 · 안전화 · 고무장갑 · 청양고추). 지면 손에 든 것과 함께 몇 개가 흩어진다. */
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

/** 판 위에 몸이 있는지(걸을 수 있거나 방울에 갇혀 있다). */
export const onBoard = (p: CrazyPlayer): boolean => p.state === 'on' || p.state === 'caught';

export interface CrazyOver {
  at: number;
  /** 이긴 팀 번호(개인전은 자리 번호). 비기면 -1. 재우기는 재웠으면 0, 모두 졌으면 1. */
  winner: number;
}

export interface CrazyMatch extends CrazySize {
  tick: number;
  rng: number;
  nextId: number;
  mode: CrazyMode;
  goal: CrazyGoal;
  /** 판의 빠르기: 실제 1초에 도는 틱이 이만큼 배가 된다(crazyRunner.ts). 규칙에서는 점수전의 시간만 본다. */
  pace: number;
  map: CrazyMapId;
  tune: CrazyTune;
  blocks: number[];
  items: number[];
  balloons: CrazyBalloon[];
  jets: CrazyJet[];
  poops: CrazyPoop[];
  tosses: CrazyToss[];
  puffs: CrazyPuff[];
  lobs: CrazyLob[];
  peels: CrazyPeel[];
  /** 보물칸이 다시 차는 틱(보물칸이 있는 맵만 쓴다). */
  treasureAt: number;
  /** 조여 오기: 예고가 뜨면 시작 틱과 간격(틱)을 굳힌다. 그 전에는 null 이라 조절판을 따른다. */
  closing: { from: number; gap: number } | null;
  /** 재우기에만 있다. */
  boss: CrazyBoss | null;
  players: CrazyPlayer[];
  over: CrazyOver | null;
}

/** 이번 틱에 일어난 일. 화면 · 소리만 읽는다. */
export type CrazyEvent =
  | { t: 'push'; x: number; z: number; dir: CrazyDir; block: number }
  | { t: 'flush'; seat: number; x: number; z: number; toX: number; toZ: number }
  | { t: 'gulp'; id: number; x: number; z: number; toX: number; toZ: number }
  | { t: 'treasure'; x: number; z: number }
  /** 빈 칸에 한 차례 떨어졌다. 끝의 more 개는 가장 뒤처진 사람(자리 to, 없으면 -1)의 덤이다. */
  | { t: 'gift'; cells: number[]; more: number; to: number }
  | { t: 'kick'; seat: number; id: number; x: number; z: number; dir: CrazyDir }
  | { t: 'lob'; seat: number; id: number; fromX: number; fromZ: number; x: number; z: number }
  | { t: 'land'; seat: number; id: number; x: number; z: number }
  | { t: 'burp'; seat: number }
  /** by 는 옮긴 사람. 달걀을 먹어서 걸렸으면 -1. */
  | { t: 'curse'; seat: number; kind: CrazyCurse; by: number }
  | { t: 'peel'; seat: number; x: number; z: number }
  | { t: 'slip'; seat: number; x: number; z: number; dir: CrazyDir }
  | { t: 'drop'; seat: number; x: number; z: number }
  | { t: 'boom'; seat: number; x: number; z: number; reach: number; arms: [number, number, number, number] }
  | { t: 'break'; x: number; z: number; block: number; item: number }
  | { t: 'crack'; x: number; z: number }
  | { t: 'burn'; x: number; z: number; item: number }
  /** got: 얻은 것이 있는지. 가득 찬 손 · 있는 비상용 · 끝까지 오른 것이면 거짓이다. */
  | { t: 'pick'; seat: number; x: number; z: number; item: number; got: boolean }
  | { t: 'caught'; seat: number; by: number; gas: number }
  | { t: 'saved'; seat: number; by: number }
  | { t: 'popped'; seat: number; by: number }
  | { t: 'back'; seat: number; x: number; z: number }
  | { t: 'score'; seat: number; n: number }
  | { t: 'ride-off'; seat: number; ride: number }
  | { t: 'mask'; seat: number }
  | { t: 'spray'; seat: number }
  | { t: 'sande'; seat: number }
  | { t: 'scatter'; seat: number; cells: number[] }
  | { t: 'toss'; seat: number; fromX: number; fromZ: number; x: number; z: number }
  | { t: 'splat'; seat: number; x: number; z: number }
  | { t: 'stink'; x: number; z: number }
  | { t: 'harden'; x: number; z: number }
  | { t: 'close-warn'; ring: number }
  | { t: 'close'; ring: number }
  | { t: 'puff-warn'; seat: number; x: number }
  | { t: 'puff'; seat: number; x: number; len: number }
  /** 거대 명훈카와: (x, z) 로 뛰어오름 · 떨어짐 · 껍질에 자빠짐 · 힘줌 · n 만큼 졸림 · 짜증을 내기 시작함 · 잠듦. */
  | { t: 'leap'; x: number; z: number }
  | { t: 'slam'; x: number; z: number }
  | { t: 'flop'; x: number; z: number }
  | { t: 'strain'; x: number; z: number }
  | { t: 'lull'; seat: number; n: number }
  | { t: 'grumpy'; x: number; z: number }
  | { t: 'sleep'; x: number; z: number }
  | { t: 'over'; winner: number };
