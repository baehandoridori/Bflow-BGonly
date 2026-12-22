/** 이 PC 에 남기는 것: 조절판에서 바꾼 값 · 보는 각도 · 소리. 서버로도 파일로도 가지 않는다. */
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
}

export const CRAZY_PREFS: CrazyPrefs = { tune: CRAZY_TUNE, angle: 'a', volume: 0.35, muted: false, panel: false };
const KEY = 'bflow.officeCrazy.v1';

/** 저장된 글을 읽는다. 없거나 깨져 있으면 처음 값이고, 성한 값만 살린다. */
export function readCrazyPrefs(text: string | null): CrazyPrefs {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value === 'object' && value !== null) saved = value as Record<string, unknown>;
  } catch { /* 깨진 글은 없는 것과 같다 */ }
  const { angle, volume, muted, panel } = saved;
  return {
    tune: readCrazyTune(saved.tune),
    angle: angle === 'b' ? 'b' : CRAZY_PREFS.angle,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : CRAZY_PREFS.volume,
    muted: typeof muted === 'boolean' ? muted : CRAZY_PREFS.muted,
    panel: panel === true,
  };
}

export function loadCrazyPrefs(): CrazyPrefs {
  try { return readCrazyPrefs(localStorage.getItem(KEY)); } catch { return readCrazyPrefs(null); }
}

export function saveCrazyPrefs(prefs: CrazyPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 남기지 못해도 지금 판은 그대로다 */ }
}
