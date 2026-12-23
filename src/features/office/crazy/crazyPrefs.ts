/** 이 PC 에 남기는 것: 조절판에서 바꾼 값 · 보는 각도 · 소리 · 고른 방귀와 치장. 서버로도 파일로도 가지 않는다. */
import { CRAZY_STYLES, readCrazyStyles } from './crazyStyles.ts';
import type { CrazyStyle } from './crazyStyles.ts';
import { crazyTuned } from './crazyTuned.ts';
import type { CrazyAngle } from './render/crazyArt.ts';
import { CRAZY_TUNE, readCrazyTune } from './rules/tune.ts';
import type { CrazyTune } from './rules/types.ts';

export interface CrazyPrefs {
  tune: CrazyTune;
  angle: CrazyAngle;
  /** 0~1. 처음에는 작게 켜져 있다. */
  volume: number;
  muted: boolean;
  /** 조절판을 펴 두었는지. */
  panel: boolean;
  /** 나와 옆 사람의 방귀 색과 소리와 입은 것. */
  styles: readonly CrazyStyle[];
  /** 치장 창에서 본, 열린 조각의 번호(crazyWear.ts 의 crazyPieceId). 여기 없는데 열려 있으면 새로 열린 것이다. */
  closet: readonly number[];
}

export const CRAZY_PREFS: CrazyPrefs = { tune: CRAZY_TUNE, angle: 'a', volume: 0.35, muted: false, panel: false, styles: CRAZY_STYLES, closet: [] };
/** 조절판은 처음 값에서 바꾼 것만 남기므로 처음 값을 고쳐도 열쇠를 올리지 않는다. 앞 열쇠의 글은 그대로 둔다. */
const KEY = 'bflow.officeCrazy.v3', OLD_KEY = 'bflow.officeCrazy.v2';
/** 앞 열쇠의 글에는 손대지 않은 값까지 모두 들어 있다. 그때와 처음 값이 달라진 것은 아이템마다의 몫뿐이다. */
const OLD_WEIGHTS = '0,19,17,8,14,5,3,5,4,1,6,5,6,3,4';

/** 저장된 글을 읽는다. 없거나 깨져 있으면 처음 값이고, 성한 값만 살린다. */
export function readCrazyPrefs(text: string | null): CrazyPrefs {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value === 'object' && value !== null) saved = value as Record<string, unknown>;
  } catch { /* 깨진 글은 없는 것과 같다 */ }
  const { angle, muted, panel, closet } = saved, volume = typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : CRAZY_PREFS.volume;
  return {
    tune: readCrazyTune(saved.tune),
    angle: angle === 'b' ? 'b' : CRAZY_PREFS.angle,
    volume, muted: volume === 0 || (typeof muted === 'boolean' ? muted : CRAZY_PREFS.muted),
    panel: panel === true,
    styles: readCrazyStyles(saved.styles),
    closet: Array.isArray(closet) ? closet.filter((id): id is number => Number.isInteger(id)) : CRAZY_PREFS.closet,
  };
}

/** 소리 단추. 켤 때 크기가 0 이면 처음 크기로 되돌린다 — 켰는데 아무것도 들리지 않는 일이 없게. */
export const flipSound = (prefs: CrazyPrefs): CrazyPrefs => ({ ...prefs, muted: !prefs.muted, volume: prefs.muted && prefs.volume === 0 ? CRAZY_PREFS.volume : prefs.volume });

/** 남길 글. */
export const crazyPrefsText = (prefs: CrazyPrefs): string => JSON.stringify({ ...prefs, tune: crazyTuned(prefs.tune) });

/** 새 열쇠의 글이 없으면 앞 열쇠의 글을 옮긴다. 손대지 않은 아이템 몫이 새 처음 값을 가리지 않게 한다. */
export function moveCrazyPrefs(text: string | null, old: string | null): CrazyPrefs {
  const prefs = readCrazyPrefs(text ?? old), { tune } = prefs;
  return text === null && String(tune.weights) === OLD_WEIGHTS ? { ...prefs, tune: { ...tune, weights: CRAZY_TUNE.weights } } : prefs;
}

export function loadCrazyPrefs(): CrazyPrefs {
  try { return moveCrazyPrefs(localStorage.getItem(KEY), localStorage.getItem(OLD_KEY)); } catch { return readCrazyPrefs(null); }
}

export function saveCrazyPrefs(prefs: CrazyPrefs): void {
  try { localStorage.setItem(KEY, crazyPrefsText(prefs)); } catch { /* 남기지 못해도 지금 판은 그대로다 */ }
}
