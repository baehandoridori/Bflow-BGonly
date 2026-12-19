/**
 * 실험실의 '도트 명암'(빛을 몇 단으로 끊을지 · 단 사이를 점으로 얼마나 섞을지)과 형광등 세기 — 이 PC 에 기억한다.
 * 명암 단 · 점 섞기는 설정 화면의 '밤 사무실' 탭(한솔 계정만)에서 고치고, 형광등 세기는 실험실 위쪽 줄에서 고친다.
 * 설정 화면도 이 파일을 읽으므로 그림 엔진(three)을 가져오지 않는다.
 */
import type { LabWorld } from './stage/labTypes';

/** 기본값 — 명암 단 7 · 점 섞기 0.20(한솔 2026-12-19). */
export const LAB_LOOK_DEFAULT = { bands: 7, dither: 0.2 } as const;
export const LAB_BANDS_MAX = 12;
export const LAB_DITHER_MAX = 1.5;

export type LabLookSaved = Pick<LabWorld, 'lightLevel' | 'bands' | 'dither'>;

// v3: 기본값을 명암 단 7 · 점 섞기 0.20 으로 정했다(한솔 2026-12-19). 앞 키들에서는 형광등 세기만 가져온다.
const LOOK_KEY = 'bflow.officeLab.look.v3';
const OLD_KEYS = ['bflow.officeLab.look.v2', 'bflow.officeLab.look.v1'];

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readKey(key: string): Partial<LabLookSaved> | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<LabLookSaved> | null;
    return raw && typeof raw === 'object' ? raw : null;
  } catch { return null; }
}

/** 기억해 둔 형광등 세기 · 도트 명암(없거나 이상한 칸은 빠진다). */
export function loadLabLook(): Partial<LabLookSaved> {
  const out: Partial<LabLookSaved> = {};
  const now = readKey(LOOK_KEY);
  if (now) {
    if (finite(now.lightLevel)) out.lightLevel = Math.min(2, Math.max(0, now.lightLevel));
    if (finite(now.bands)) out.bands = Math.round(Math.min(LAB_BANDS_MAX, Math.max(0, now.bands)));
    if (finite(now.dither)) out.dither = Math.min(LAB_DITHER_MAX, Math.max(0, now.dither));
    return out;
  }
  for (const key of OLD_KEYS) {
    const old = readKey(key);
    if (old && finite(old.lightLevel)) { out.lightLevel = Math.min(2, Math.max(0, old.lightLevel)); break; }
  }
  return out;
}

/** 바뀐 칸만 덮어 기억한다(실험실 위쪽 줄과 설정 화면이 각자 자기 칸만 적는다). */
export function saveLabLook(patch: Partial<LabLookSaved>): void {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ ...loadLabLook(), ...patch }));
  } catch { /* 저장 못 해도 화면은 그대로 */ }
}
