import type { LabModeEntry } from '../labModeEntry.ts';
import { PlaneHud } from './PlaneHud.tsx';
import { createPlaneMode } from './planeMode.ts';

export const planeEntry: LabModeEntry = {
  id: 'plane',
  label: '종이비행기',
  blurb: '쪽지를 접어 하늘로 · 정한 시각에 날아와 툭 내려앉아요(이 PC 에만 남아요)',
  create: createPlaneMode,
  Hud: PlaneHud,
};
