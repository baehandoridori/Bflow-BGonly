/**
 * 처음 값과 조절판의 범위(설계 §10 · §7.4). 숫자는 모두 여기 한 곳에만 둔다.
 * 한도(비커 8칸 등)와 짧은 연출 시간은 조절판에 없는 규칙이라 아래의 CRAZY_FIXED 에 둔다.
 */
import type { CrazyTune } from './types.ts';

export const CRAZY_TUNE: CrazyTune = {
  fuse: 3, jet: 0.5, trap: 5, saved: 1.2, lost: 1.5, push: 0.3,
  walk: 3.6, slipper: 0.35, mh: 3.9, pirate: 6.4, trapped: 0.5,
  itemChance: 0.45, weights: [0, 23, 21, 7, 17, 5, 2, 4, 4, 1, 4, 3, 4, 3, 2], gifts: true, giftGap: 15, giftFrom: 0.2, giftMore: 1,
  poopStew: 2, poopCreep: 1.2, poopGas: 4, poopFrom: 20, closeAt: 150, closeGap: 6, puffs: true, puffGap: 10,
};

export const CRAZY_FIXED = {
  /** 처음에 들고 있는 것. */
  reach: 1, cap: 2,
  /** 한도. */
  maxReach: 8, maxCap: 8, maxSlippers: 6, maxHand: 3,
  /** 응가: 겨눔 한 칸이 멀어지는 틱 · 가장 먼 칸 · 나는 틱. */
  aimStep: 9, aimFar: 6, flight: 48,
  /** 갇힌 직후 아무도 건드리지 못하는 틱. */
  grace: 18,
  /** 조여 올 칸 · 창문 줄이 깜빡이는 틱, 창문 방구의 길이. */
  closeWarn: 120, puffWarn: 48, puffLen: 6,
  /** 지면 흩어지는 아이템. */
  scatter: 5,
  /** 다시 나오기까지의 틱 · 나온 뒤 안 갇히는 틱 · 목숨이 하나 늘 때마다 조여 오는 때가 늦어지는 초. */
  back: 180, backSafe: 120, closeLate: 40,
  /** 떨어지는 아이템이 그 사람에게서 떨어져 있는 칸(가장 가깝게 · 가장 멀게 · 덤은 가장 멀게). */
  giftNear: 2, giftFar: 6, moreFar: 3,
  /** 풍선 키를 기억하는 틱. */
  want: 8,
  /** 벨트가 한 칸을 실어 가는 틱 · 차인 풍선이 한 칸을 구르는 틱 · 변기에 놓인 풍선이 내려가기까지의 틱 · 보물칸이 다시 차기까지의 틱. */
  belt: 40, kick: 7, gulp: 24, treasure: 2400,
  /** 숨은 것이 보이는 거리(칸): 바로 곁. */
  near: 1.5,
  /** 집어 던진 풍선: 나가는 칸 · 나는 틱. */
  lobFar: 4, lob: 30,
  /** 콜라가 듣는 틱과 그동안의 속도(초당 칸). */
  cola: 480, colaSpeed: 7,
  /** 마스크를 쓰고 걸을 때의 빠르기(제 걸음의 몇 배): 저절로 막아 주는 대신 숨이 차다. */
  maskSlow: 0.86,
  /** 산데비스탄이 듣는 틱과, 그동안 켜지 않은 사람 · 거대 명훈카와의 빠르기(제 빠르기의 몇 배). */
  sande: 180, sandeSlow: 0.4,
  /** 썩은 달걀이 듣는 틱 · 걸린 뒤 남에게 옮기지 못하는 틱. */
  curse: 420, curseHold: 60,
  /** 껍질을 밟고 미끄러지는 속도(초당 칸) · 소리 없는 방귀 하나가 숨겨 주는 풍선. */
  slide: 9, hush: 3,
  /** 거대 명훈카와: 처음 움직이기까지 · 이어 뛸 때 쉬는 틱 · 힘주는 틱 · 자빠져 있는 틱. */
  bossFirst: 300, bossHop: 16, bossStrain: 48, bossFlop: 260,
  /** 잠들기까지의 졸음의 바탕 · 응가를 뿌리는 몫(확률) · 한 번에 뿌리는 수 · 조여 오는 때가 늦어지는 초. */
  bossFull: 10, bossPoop: 0.35, bossPoops: 3, bossLate: 90,
  /** 짜증이 난 뒤 떨어질 때 네 방향으로 뿜는 줄기의 길이(둘레 칸 너머로) · 몇 사람이 늘 때마다 한 번 더 이어 뛰는지. */
  bossJet: 3, bossCrowd: 3,
} as const;

/** 거대 명훈카와의 성깔(순한 맛 · 보통 맛 · 매운맛): 떠 있는 틱 · 쉬는 틱 · 짜증이 난 뒤 쉬는 틱 · 한 사람마다 더 버티는 졸음 · 이어서 더 뛰는 수. */
export const CRAZY_BOSS: readonly { leap: number; rest: number; cross: number; each: number; hops: number }[] = [
  { leap: 96, rest: 250, cross: 140, each: 14, hops: 0 },
  { leap: 84, rest: 190, cross: 90, each: 20, hops: 0 },
  { leap: 68, rest: 110, cross: 50, each: 26, hops: 1 },
];

/** 한 아이템의 몫으로 정할 수 있는 가장 큰 수. 처음 값은 더하면 100 이라 그대로 % 다. */
export const CRAZY_WEIGHT_MAX = 40;
/** 아이템이 나온다면 그것일 확률(0~1). */
export function itemShare(weights: readonly number[], item: number): number {
  const sum = weights.reduce((all, w) => all + w, 0);
  return sum > 0 ? weights[item] / sum : 0;
}

/** 판의 빠르기: 느긋 · 보통 · 미친. */
export const CRAZY_PACES: readonly number[] = [0.8, 1, 1.5];

export type CrazyTuneKey = keyof CrazyTune;
/** 막대 하나로 바꾸는 값. 켜고 끄는 것과 아이템마다의 몫은 따로 보인다. */
export type CrazyKnob = Exclude<CrazyTuneKey, 'puffs' | 'gifts' | 'weights'>;
export interface CrazyTuneRange { label: string; unit: string; min: number; max: number; step: number }

/** 조절판의 막대. 차례대로 보인다. */
export const CRAZY_TUNE_RANGES: Readonly<Record<CrazyKnob, CrazyTuneRange>> = {
  fuse: { label: '풍선이 터지기까지', unit: '초', min: 1, max: 6, step: 0.1 },
  jet: { label: '줄기가 남는 시간', unit: '초', min: 0.2, max: 2, step: 0.1 },
  trap: { label: '갇혀 있는 시간', unit: '초', min: 1, max: 15, step: 0.5 },
  walk: { label: '걷는 속도', unit: '칸/초', min: 2, max: 9, step: 0.1 },
  slipper: { label: '슬리퍼 하나의 효과', unit: '칸/초', min: 0, max: 1.5, step: 0.05 },
  mh: { label: '명훈카와 속도', unit: '칸/초', min: 2, max: 12, step: 0.05 },
  pirate: { label: '해적 명훈카와 속도', unit: '칸/초', min: 2, max: 14, step: 0.1 },
  itemChance: { label: '상자에서 아이템이 나올 확률', unit: '%', min: 0, max: 1, step: 0.05 },
  giftGap: { label: '떨어지는 간격', unit: '초', min: 3, max: 60, step: 1 },
  giftFrom: { label: '상자가 이만큼 남으면 시작', unit: '%', min: 0, max: 1, step: 0.05 },
  giftMore: { label: '뒤처진 사람 덤', unit: '개', min: 0, max: 3, step: 1 },
  poopStew: { label: '응가가 부글거리는 시간', unit: '초', min: 0, max: 6, step: 0.25 },
  poopCreep: { label: '응가 냄새가 번지는 시간', unit: '초', min: 0, max: 5, step: 0.1 },
  poopGas: { label: '응가 냄새가 남는 시간', unit: '초', min: 0.5, max: 12, step: 0.5 },
  poopFrom: { label: '응가를 던질 수 있는 때', unit: '초', min: 0, max: 60, step: 1 },
  closeAt: { label: '방귀가 조여 오는 때', unit: '초', min: 10, max: 600, step: 5 },
  closeGap: { label: '한 겹씩 조여 오는 간격', unit: '초', min: 1, max: 20, step: 0.5 },
  puffGap: { label: '창문 방구 간격', unit: '초', min: 1, max: 30, step: 1 },
  saved: { label: '구출된 뒤 안 갇히는 시간', unit: '초', min: 0, max: 5, step: 0.1 },
  lost: { label: '탈것을 잃은 뒤 안 갇히는 시간', unit: '초', min: 0, max: 5, step: 0.1 },
  push: { label: '블록을 미는 시간', unit: '초', min: 0.05, max: 1.5, step: 0.05 },
  trapped: { label: '갇힌 동안의 속도', unit: '칸/초', min: 0, max: 3, step: 0.1 },
};

/** 저장된 값을 읽는다. 모르는 이름은 버리고, 숫자가 아니거나 범위를 벗어나면 처음 값으로 읽는다. */
export function readCrazyTune(value: unknown): CrazyTune {
  const out: CrazyTune = { ...CRAZY_TUNE };
  if (typeof value !== 'object' || value === null) return out;
  const saved = value as Record<string, unknown>;
  for (const [key, range] of Object.entries(CRAZY_TUNE_RANGES) as [CrazyKnob, CrazyTuneRange][]) {
    const n = saved[key];
    if (typeof n === 'number' && n >= range.min && n <= range.max) out[key] = n;
  }
  for (const key of ['puffs', 'gifts'] as const) { const on = saved[key]; if (typeof on === 'boolean') out[key] = on; }
  const mine: readonly unknown[] = Array.isArray(saved.weights) ? saved.weights : [];
  out.weights = CRAZY_TUNE.weights.map((w, item) => { const n = mine[item]; return item > 0 && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= CRAZY_WEIGHT_MAX ? n as number : w; });
  return out;
}
