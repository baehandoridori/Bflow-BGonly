/**
 * 고양이 털색 — 고를 수 있는 털(치즈 · 고등어 · 턱시도 · 삼색 · 까망 · 하양 · 회색)과 이 PC 에 기억해 두기.
 * 서버로 보내지 않는다(실험실은 아무것도 저장하지 않지만, 털색만은 다시 열어도 그대로 보이게 이 PC 의 브라우저 저장소에 둔다).
 */
import { CAT_COAT_DEFAULT } from './catPixels.ts';
import type { CatCoat, CatPattern } from './catPixels.ts';

export const CAT_COAT_KEY = 'bflow.officeLab.cat.v1';

export const CAT_COAT_PRESETS: ReadonlyArray<{ id: string; name: string; coat: CatCoat }> = [
  { id: 'cheese', name: '치즈', coat: CAT_COAT_DEFAULT },
  { id: 'mackerel', name: '고등어', coat: { body: 0xa7a195, mark: 0x4d4943, belly: 0xf4f0e6, eyes: 0x3d5a1c, pattern: 'stripes' } },
  { id: 'tuxedo', name: '턱시도', coat: { body: 0x2b2a31, mark: 0x2b2a31, belly: 0xfbfaf6, eyes: 0xd7c443, pattern: 'solid' } },
  { id: 'calico', name: '삼색', coat: { body: 0xe79a52, mark: 0x35302d, belly: 0xfffaf2, eyes: 0x3a2a14, pattern: 'patches' } },
  { id: 'black', name: '까망', coat: { body: 0x2a2830, mark: 0x2a2830, belly: 0x34313a, eyes: 0xe8c840, pattern: 'solid' } },
  { id: 'white', name: '하양', coat: { body: 0xf6f3ee, mark: 0xf6f3ee, belly: 0xffffff, eyes: 0x5b9be0, pattern: 'solid' } },
  { id: 'gray', name: '회색', coat: { body: 0x8f96a0, mark: 0x8f96a0, belly: 0xa9afb8, eyes: 0x6cbf5a, pattern: 'solid' } },
];

export const CAT_PATTERNS: ReadonlyArray<{ id: CatPattern; name: string }> = [
  { id: 'stripes', name: '줄무늬' }, { id: 'solid', name: '단색' }, { id: 'patches', name: '얼룩' },
];

const isColor = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffff;

/** 값이 털색이면 그대로, 아니면 null. */
export function parseCatCoat(value: unknown): CatCoat | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<CatCoat>;
  if (!isColor(v.body) || !isColor(v.mark) || !isColor(v.belly) || !isColor(v.eyes)) return null;
  if (v.pattern !== 'stripes' && v.pattern !== 'solid' && v.pattern !== 'patches') return null;
  return { body: v.body, mark: v.mark, belly: v.belly, eyes: v.eyes, pattern: v.pattern };
}

export function loadCatCoat(): CatCoat {
  try { return parseCatCoat(JSON.parse(localStorage.getItem(CAT_COAT_KEY) ?? 'null')?.coat) ?? CAT_COAT_DEFAULT; } catch { return CAT_COAT_DEFAULT; }
}

export function saveCatCoat(coat: CatCoat): void {
  try { localStorage.setItem(CAT_COAT_KEY, JSON.stringify({ coat })); } catch { /* 기억하지 못해도 지금 화면은 그대로 */ }
}

/** 털색 → 목록의 이름(직접 고른 털이면 null). */
export function catCoatPresetOf(coat: CatCoat): string | null {
  return CAT_COAT_PRESETS.find((one) => one.coat.body === coat.body && one.coat.mark === coat.mark && one.coat.belly === coat.belly
    && one.coat.eyes === coat.eyes && one.coat.pattern === coat.pattern)?.id ?? null;
}

export const hexText = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
export const hexOf = (text: string): number | null => (/^#[0-9a-fA-F]{6}$/.test(text) ? parseInt(text.slice(1), 16) : null);
