/** 이 PC 에 남기는 것: 조절판에서 바꾼 값 · 보는 각도 · 소리 · 고른 방귀. 서버로도 파일로도 가지 않는다. */
import { CRAZY_STYLES, readCrazyStyles } from './crazyStyles.ts';
import type { CrazyStyle } from './crazyStyles.ts';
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
  /** 나와 옆 사람의 방귀 색과 소리. */
  styles: readonly CrazyStyle[];
}

export const CRAZY_PREFS: CrazyPrefs = { tune: CRAZY_TUNE, angle: 'a', volume: 0.35, muted: false, panel: false, styles: CRAZY_STYLES };
/** 처음 값이 바뀌면 열쇠를 하나 올린다 — 예전에 바꿔 둔 조절판 값이 새 처음 값을 가리지 않게. 앞 열쇠의 글은 그대로 둔다. */
const KEY = 'bflow.officeCrazy.v2', OLD_KEY = 'bflow.officeCrazy.v1';

/** 저장된 글을 읽는다. 없거나 깨져 있으면 처음 값이고, 성한 값만 살린다. */
export function readCrazyPrefs(text: string | null): CrazyPrefs {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value === 'object' && value !== null) saved = value as Record<string, unknown>;
  } catch { /* 깨진 글은 없는 것과 같다 */ }
  const { angle, muted, panel } = saved, volume = typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : CRAZY_PREFS.volume;
  return {
    tune: readCrazyTune(saved.tune),
    angle: angle === 'b' ? 'b' : CRAZY_PREFS.angle,
    volume, muted: volume === 0 || (typeof muted === 'boolean' ? muted : CRAZY_PREFS.muted),
    panel: panel === true,
    styles: readCrazyStyles(saved.styles),
  };
}

/** 소리 단추. 켤 때 크기가 0 이면 처음 크기로 되돌린다 — 켰는데 아무것도 들리지 않는 일이 없게. */
export const flipSound = (prefs: CrazyPrefs): CrazyPrefs => ({ ...prefs, muted: !prefs.muted, volume: prefs.muted && prefs.volume === 0 ? CRAZY_PREFS.volume : prefs.volume });

/** 새 열쇠의 글이 없으면 앞 열쇠의 글에서 각도 · 소리 · 펴 둔 것만 옮긴다. 조절판은 새 처음 값이다. */
export function moveCrazyPrefs(text: string | null, old: string | null): CrazyPrefs {
  return text === null ? { ...readCrazyPrefs(old), tune: { ...CRAZY_TUNE } } : readCrazyPrefs(text);
}

export function loadCrazyPrefs(): CrazyPrefs {
  try { return moveCrazyPrefs(localStorage.getItem(KEY), localStorage.getItem(OLD_KEY)); } catch { return readCrazyPrefs(null); }
}

export function saveCrazyPrefs(prefs: CrazyPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 남기지 못해도 지금 판은 그대로다 */ }
}
