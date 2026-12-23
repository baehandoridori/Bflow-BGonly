/**
 * 세부 규칙: 조절판에서 바꾼 것만 추리고, 무엇이 무엇으로 바뀌었는지 말로 적는다. 방(crazyRoom.ts)이 이것을 들고 있고 판도 그것으로 열리므로, 방 화면에
 * 보이는 규칙과 판의 규칙이 늘 같다 — 방장이 조절판에 남겨 둔 값을 동료도 시작하기 전에 안다.
 */
import { CRAZY_ITEMS } from './crazyItems.ts';
import { CRAZY_TUNE, CRAZY_TUNE_RANGES } from './rules/tune.ts';
import type { CrazyKnob, CrazyTuneKey } from './rules/tune.ts';
import type { CrazyTune } from './rules/types.ts';

/** 처음 값에서 바꾼 것만. 바꾼 것이 없으면 이것 자체가 없다. */
export type CrazyTuned = Readonly<Partial<CrazyTune>>;

const KEYS = Object.keys(CRAZY_TUNE) as CrazyTuneKey[];
/** 나오는 아이템이 이만큼까지면 이름을 적는다. */
const FEW = 3;

/** 처음 값과 달라진 것의 이름. */
export const crazyMoved = (tune: CrazyTune, keys: readonly CrazyTuneKey[] = KEYS): CrazyTuneKey[] => keys.filter((key) => JSON.stringify(tune[key]) !== JSON.stringify(CRAZY_TUNE[key]));

export function crazyTuned(tune: CrazyTune): CrazyTuned | undefined {
  const moved = crazyMoved(tune);
  return moved.length > 0 ? Object.fromEntries(moved.map((key) => [key, tune[key]])) : undefined;
}

export const percentText = (share: number): string => `${share > 0 && share < 0.01 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;
/** 막대 하나의 값에 단위를 붙인 것. */
export function knobText(key: CrazyKnob, value: number): string {
  const { unit } = CRAZY_TUNE_RANGES[key];
  return unit === '%' ? percentText(value) : `${Number(value.toFixed(2))}${unit}`;
}

function oddsText(weights: readonly number[]): string {
  const names = [...CRAZY_ITEMS].filter(([item]) => weights[item] > 0).map(([, { name }]) => name);
  return names.length === 0 ? '없음' : names.length <= FEW ? `${names.join(', ')}만` : '확률 바꿈';
}

/** 바꾼 것 하나. from 은 처음 값이고, 켜고 끄는 것과 아이템에는 없다. */
export interface CrazyChange { label: string; from?: string; to: string }

/** 바꾼 것마다 무엇이 무엇으로. */
export function tunedChanges(tuned: CrazyTuned): CrazyChange[] {
  return KEYS.flatMap((key): CrazyChange[] => {
    if (tuned[key] === undefined) return [];
    if (key === 'weights') return [{ label: '나오는 아이템', to: oddsText(tuned.weights!) }];
    if (key === 'gifts' || key === 'puffs') return [{ label: key === 'gifts' ? '빈 곳에 뿌리기' : '진 사람의 창문 방구', to: tuned[key] ? '켬' : '끔' }];
    return [{ label: CRAZY_TUNE_RANGES[key].label, from: knobText(key, CRAZY_TUNE[key]), to: knobText(key, tuned[key]!) }];
  });
}

/** 한 줄로. most 가지를 넘으면 나머지는 수로 적는다. */
export function tunedLine(tuned: CrazyTuned, most: number): string {
  const all = tunedChanges(tuned), more = all.length - most;
  return `${all.slice(0, most).map(({ label, from, to }) => `${label} ${from ? `${from} → ` : ''}${to}`).join(' · ')}${more > 0 ? ` 외 ${more}가지` : ''}`;
}
