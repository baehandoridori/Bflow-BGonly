import type { LabModeEntry } from '../labModeEntry.ts';
import { CatHud } from './CatHud.tsx';
import { createCatMode } from './catMode.ts';

export const catEntry: LabModeEntry = {
  id: 'cat',
  label: '고양이',
  blurb: '고양이 도트와 레이저 포인터 — 마우스로 빨간 점을 비춰 놀아 주세요',
  create: createCatMode,
  Hud: CatHud,
};
