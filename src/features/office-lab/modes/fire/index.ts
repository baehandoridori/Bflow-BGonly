import type { LabModeEntry } from '../labModeEntry.ts';
import { FireHud } from './FireHud.tsx';
import { createFireMode } from './fireMode.ts';

export const fireEntry: LabModeEntry = {
  id: 'fire',
  label: '방구 점화',
  blurb: '방구로 가스를 모으고 라이터로 불붙이기 — 불길이 가스를 따라 번져요',
  create: createFireMode,
  Hud: FireHud,
};
