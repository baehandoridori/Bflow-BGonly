import type { LabModeEntry } from '../labModeEntry.ts';
import { LightHud } from './LightHud.tsx';
import { createLightMode } from './lightMode.ts';

export const lightEntry: LabModeEntry = {
  id: 'light',
  label: '빛 놀이',
  blurb: '시각 · 손전등 · 프로젝터 그림자 놀이 · 무대 조명',
  create: createLightMode,
  Hud: LightHud,
};
